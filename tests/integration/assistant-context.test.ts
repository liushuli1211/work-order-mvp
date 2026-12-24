import {randomBytes} from 'node:crypto'
import {test,expect,beforeAll,afterAll} from 'vitest'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {deepSeek} from '../../apps/api/src/assistant/deepseek.js'
import {seed,seedBulkRecipients} from '../../scripts/seed-bulk.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import type {Model} from '../../apps/api/src/orders/shared.js'

const now=new Date(2026,11,23,14),db=openDatabase(':memory:')
const password=randomBytes(20).toString('hex'),key='sk-'+randomBytes(20).toString('hex')
const sent:string[]=[]
let auth='',other='',fail=false,tool='prepare_reminder'
let toolArgs:object={recipient:'CURRENT'}
const api=makeServer(db,{clock:()=>now.getTime(),analyst:deepSeek(async(_,init)=>{
  sent.push(String(init?.body))
  if(fail)return new Response('',{status:503})
  if(JSON.parse(sent.at(-1)!).tools){
    const call={type:'function',function:{name:tool,arguments:JSON.stringify(toolArgs)}}
    return Response.json({choices:[{finish_reason:'tool_calls',message:{reasoning_content:'internal-only',tool_calls:[call]}}]})
  }
  const content=JSON.stringify({choice:'VERIFY',reason:'先核对接收人，按人合并。'})
  return Response.json({choices:[{message:{content,reasoning_content:'internal-only'}}]})
})})
const post=(path:string,payload:object,authorization=auth)=>api.inject({url:'/api/v1/'+path,method:'POST',headers:{authorization},payload})
const login=async()=>'Bearer '+(await post('auth/login',{username:'ADMIN',password})).json().access_token
const ask=async(input:Model['AssistantRequest'],token=auth)=>{
  const res=await post('assistant/analyze',input,token)
  expect(res.statusCode,res.body).toBe(200)
  expect(res.body).not.toContain('internal-only')
  return res.json<Model['AssistantReport']>()
}
const bulk={category:'BULK' as const,home:true,model:true}
const single={...bulk,category:'SINGLE' as const}
beforeAll(async()=>{
  await initAdmin(db,password)
  insertLocalOrders(db,now)
  await seed(db);seedBulkRecipients(db)
  auth=await login();other=await login()
})
afterAll(async()=>{await api.close();db.close()})

test('首页按当前登录和工单分类复用结果，合并并发、跨时间刷新及同一密钥重复设置',async()=>{
  expect((await ask(bulk)).source).toBe('LOCAL')
  await post('assistant/connection',{key})
  const [a,b,c]=await Promise.all([ask(single),ask(single),ask(bulk)])
  expect([a,b,c].every(r=>r.source==='DEEPSEEK')).toBe(true)
  expect(a.total).toBe(108)
  expect(c.bulk_metrics).toMatchObject({waiting:6,processing:24,completed:6})
  expect(sent.length).toBe(2)
  now.setSeconds(45)
  await post('assistant/connection',{key})
  expect((await ask(single)).cache_hit).toBe(true)
  expect((await ask(bulk)).cache_hit).toBe(true)
  expect((await ask(bulk,other)).source).toBe('LOCAL')
  expect((await ask({...bulk,model:false})).source).toBe('LOCAL')
  expect(sent.length).toBe(2)
  for(const body of sent){
    expect(JSON.parse(body)).toMatchObject({thinking:{type:'enabled'},reasoning_effort:'high'})
    expect(body).not.toMatch(/ORD-|ZQ-|金水区|林珂|邓悦|employee_id|record_id|snapshot|unchanged_before/)
  }
  db.prepare('UPDATE order_revision SET revision=revision+1').run()
  expect((await ask(single)).cache_hit).toBeUndefined()
  expect((await ask(bulk)).cache_hit).toBe(true)
  expect(sent.length).toBe(3)
})

test('读取本次登录模型配置不暴露密钥、不触发分析或跨登录共享',async()=>{
  const before=sent.length
  const state=(authorization:string)=>api.inject({url:'/api/v1/assistant/connection',headers:{authorization}})
  expect((await state('')).statusCode).toBe(401)
  const result=await state(auth)
  expect(result.json()).toEqual({synthetic:true,available:true,temporary:false,configured:true})
  expect(result.body).not.toContain(key)
  expect((await state(other)).json().configured).toBe(false)
  expect(sent.length).toBe(before)
})

test('从首页追问金水区待处理，清单与原状态可切换，序号和后续催办沿用准确范围',async()=>{
  const before=sent.length
  const home=await ask({...single,model:false})
  const turn=(question:string,previous:Model['AssistantReport'],model=false)=>ask({
    category:'SINGLE',question,context_id:previous.context_id,filters:previous.filters,model})
  const preview=await turn('金水区有多少工单待处理',home)
  expect(preview.headline).toBe('你是想看金水区待催办的工单吗？')
  const rows=db.prepare(`SELECT work_order_id id,order_no,status_text FROM work_orders WHERE district=? AND
    julianday(coalesce(last_changed_at,first_seen_at))<=julianday(?) ORDER BY julianday(coalesce(last_changed_at,first_seen_at)),order_no`)
    .all('金水区',home.filters.unchanged_before)
  expect(rows.length).toBeGreaterThan(5)
  expect(preview.total).toBe(rows.length)
  expect(preview.queue?.items.map(r=>r.number)).toEqual(rows.slice(0,5).map(r=>r.order_no))
  expect(preview.queue?.status_count).toBe(rows.filter(r=>r.status_text==='等待处理').length)
  expect(preview.task).toBeUndefined()
  expect(preview.filters).toMatchObject({district:'金水区',unchanged_before:home.filters.unchanged_before})
  const exact=await turn('只看原状态「等待处理」',preview)
  expect(exact.queue?.kind).toBe('STATUS')
  expect(exact.total).toBe(preview.queue?.status_count)
  expect(exact.queue?.items.every(i=>i.status==='等待处理')).toBe(true)
  const again=await turn('帮我列出待催办的工单',exact)
  expect(again.total).toBe(rows.length)
  expect(again.task).toBeUndefined()
  const otherArea=await turn('那中原区呢',again)
  expect(otherArea.filters.district).toBe('中原区')
  expect(otherArea.filters.unchanged_before).toBe(home.filters.unchanged_before)
  const unknown=await turn('那不存在区呢',again)
  expect(unknown.total).toBe(0)
  expect(unknown.task).toBeUndefined()
  const yes=await turn('是的',preview)
  expect(yes.queue?.kind).toBe('CANDIDATES')
  expect(yes.task).toBeUndefined()
  const first=await turn('帮我催第一张',yes)
  expect(first.task?.work_order_ids).toEqual([rows[0].id])
  const review=await turn('帮我催办这批工单',again)
  expect(review.task?.work_order_ids?.sort()).toEqual(rows.map(r=>r.id).sort())
  expect(sent.length).toBe(before)
  const cloud=await turn('帮我列出金水区待催办的工单',home,true)
  expect(cloud.source).toBe('DEEPSEEK')
  expect(sent.at(-1)).not.toMatch(/金水区|ORD-|林珂|items|employee_id|tools/)
  expect(JSON.parse(JSON.parse(sent.at(-1)!).messages[1].content).scope.queue.kind).toBe('CANDIDATES')
  expect(db.prepare('SELECT COUNT(*) n FROM ding_notifications').get()!.n).toBe(0)
})

test('无时间范围时待催办默认两天，原状态独立查询，已有大宗待处理按原值查',async()=>{
  const preview=await ask({category:'SINGLE',question:'还有多少工单待办理？'})
  expect(preview.total).toBe(108)
  const alt=await ask({category:'SINGLE',question:'按原状态看',context_id:preview.context_id})
  expect(alt.filters.unchanged_before).toBeUndefined()
  expect(alt.total).toBe(preview.queue?.status_count)
  const bulkStatus=await ask({category:'BULK',question:'有多少工单待处理'})
  expect(bulkStatus.total).toBe(6)
  expect(bulkStatus.queue?.items).toHaveLength(5)
  expect(bulkStatus.filters.order_status).toBe('待处理')
  expect(bulkStatus.filters.unchanged_before).toBeUndefined()
  const empty=await ask({category:'SINGLE',question:'金水区待处理清单',filters:{order_no:'不存在的订单'}})
  expect(empty.total).toBe(0)
  expect((await ask({category:'SINGLE',question:'帮我催办',context_id:empty.context_id})).task?.kind).toBe('BLOCKED')
})

test('截图原话连续追问，仅针对当前节点的待处理订单，工具不发送，跨会话和分类禁止复用',async()=>{
  const count=sent.length
  const turn=(question:string,context_id?:string)=>ask({category:'BULK',question,context_id,model:true})
  const a=await turn('现在有多少工单')
  expect(a.headline).toContain('36 张大宗工单')
  const b=await turn('哪一个工单该被催办了',a.context_id)
  expect(b.total).toBe(6)
  expect(b.evidence).toHaveLength(6)
  expect(b.filters.order_status).toBe('待处理')
  expect(JSON.parse(sent.at(-1)!)).toMatchObject({reasoning_effort:'max'})
  const cues=JSON.parse(JSON.parse(sent.at(-1)!).messages[1].content).previous
  expect(cues[0].orders).toBe(36)
  const c=await turn('你直接帮我催办吧',b.context_id)
  expect(c.task).toMatchObject({kind:'REVIEW',role:'HANDLER',tool:'prepare_reminder',people:6})
  expect(c.record_ids).toHaveLength(6)
  expect(c.plans).toBeUndefined()
  expect(sent.length).toBe(count+3)
  const action=JSON.parse(sent.at(-1)!)
  expect(action.tools.map((t:{function:{name:string}})=>t.function.name)).toEqual(['prepare_reminder','open_order_list','clarify_scope'])
  expect(JSON.parse(action.messages[1].content)).toMatchObject({category:'BULK',selected:6,question:'你直接帮我催办吧'})
  expect(sent.at(-1)).not.toMatch(/ORD-|ZQ-|金水区|林珂|邓悦|employee_id|record_id|snapshot|unchanged_before/)
  expect((await turn('按受理工号帮我催办第一张',b.context_id)).record_ids).toEqual([c.record_ids![0]])
  expect((await turn('只催第一张',b.context_id)).record_ids).toEqual([c.record_ids![0]])
  expect((await turn('先催前两张',b.context_id)).record_ids).toEqual(c.record_ids!.slice(0,2))
  expect((await turn('那就按你说的办吧',b.context_id)).record_ids).toEqual(c.record_ids)
  expect((await turn('帮我催办这 5 张',b.context_id)).task?.kind).toBe('BLOCKED')
  expect((await turn('帮我催这两张',b.context_id)).task?.kind).toBe('BLOCKED')
  expect((await turn('帮我催第七张',b.context_id)).task?.kind).toBe('BLOCKED')
  expect((await turn('帮我催办 ZQ-DEMO-000',b.context_id)).task?.kind).toBe('BLOCKED')
  expect((await turn('帮我催办 '+b.evidence[1].number,b.context_id)).record_ids).toEqual([c.record_ids![1]])
  expect((await turn('帮我催办',a.context_id)).task?.kind).toBe('CHOOSE')
  expect((await turn('先不要帮我催办',b.context_id)).task?.kind).not.toBe('REVIEW')
  expect((await turn('先别帮我催办',b.context_id)).task?.kind).not.toBe('REVIEW')
  expect((await post('assistant/analyze',{category:'BULK',context_id:b.context_id,question:'帮我催办'},other)).statusCode).toBe(409)
  expect((await post('assistant/analyze',{category:'SINGLE',context_id:b.context_id,question:'帮我催办'})).statusCode).toBe(409)
  expect(db.prepare('SELECT count(*) n FROM bulk_reminder_batches').get()!.n).toBe(0)
})

test('后台执行模型请求的工具，拒绝越权、越界、错误接收人及调用故障，不按规则悄悄继续',async()=>{
  const a=await ask({category:'SINGLE',question:'哪些工单超过两天没有办理？'})
  const command=(question='给这批人提个醒')=>ask({category:'SINGLE',question,model:true,context_id:a.context_id})
  const result=await command()
  expect(result.task).toMatchObject({kind:'REVIEW',tool:'prepare_reminder'})
  expect(result.task?.people).toBeGreaterThan(1)
  expect(result.task?.work_order_ids).toHaveLength(a.total)
  expect(db.prepare('SELECT count(*) n FROM reminder_previews').get()!.n).toBe(0)
  toolArgs={recipient:'CURRENT',record_ids:['invented']}
  expect((await command()).task?.kind).toBe('BLOCKED')
  toolArgs={recipient:'ACCOUNT_MANAGER'}
  expect((await command()).task?.kind).toBe('BLOCKED')
  tool='confirm_reminder';toolArgs={}
  expect((await command()).task?.kind).toBe('BLOCKED')
  tool='open_order_list'
  expect((await command()).task?.kind).toBe('BLOCKED')
  expect((await command('替我打开工单清单')).task?.kind).toBe('LIST')
  tool='clarify_scope'
  expect((await command()).task?.kind).toBe('BLOCKED')
  tool='prepare_reminder';toolArgs={recipient:'CURRENT'}
  fail=true
  expect((await command('替我催办吧')).task?.kind).toBe('BLOCKED')
  fail=false
  expect(db.prepare('SELECT count(*) n FROM ding_notifications').get()!.n).toBe(0)
})

test('公众沿用整批而非前十二条，范围过期、查无订单和模糊指令均不得扩大',async()=>{
  const a=await ask({category:'SINGLE',question:'哪些工单超过两天没有办理？'})
  const follow={category:'SINGLE' as const,question:'替我催办吧',context_id:a.context_id}
  const b=await ask(follow)
  expect(b.task?.work_order_ids).toHaveLength(a.total)
  expect(b.task?.kind).toBe('REVIEW')
  expect(b.total).toBeGreaterThan(12)
  const first=await ask({...follow,question:'帮我催办第一张'})
  expect(first.task?.work_order_ids).toEqual(b.task?.work_order_ids?.slice(0,1))
  expect((await ask({...follow,question:'请你催办这2张'})).task?.kind).toBe('BLOCKED')
  const empty=await ask({category:'SINGLE',question:'现在有多少工单',filters:{district:'不存在的区域'}})
  expect((await ask({...follow,context_id:empty.context_id})).task?.kind).not.toBe('REVIEW')
  db.prepare('UPDATE order_revision SET revision=revision+1').run()
  expect((await post('assistant/analyze',follow)).statusCode).toBe(409)
  expect(db.prepare('SELECT count(*) n FROM ding_notifications').get()!.n).toBe(0)
})

test('云端失败只在明确要求时重试，清除密钥同步失效',async()=>{
  const n=sent.length
  fail=true
  const first=await ask(single)
  expect(first.source).toBe('LOCAL')
  expect(first.retryable).toBe(true)
  expect((await ask(single)).cache_hit).toBe(true)
  expect(sent.length).toBe(n+1)
  fail=false
  expect((await ask({...single,retry:true})).source).toBe('DEEPSEEK')
  expect((await ask({...single,retry:true})).cache_hit).toBe(true)
  await post('assistant/connection',{key:''})
  expect((await ask(single)).source).toBe('LOCAL')
  expect(sent.length).toBe(n+2)
})

test('模型等待期间数据变化或删除密钥时，后台停止操作。带编号的指令不出本机',async()=>{
  const planner=deepSeek(async()=>{throw Error('unexpected analysis')})
  function signal(){
    let resolve!:()=>void
    const promise=new Promise<void>(done=>{resolve=done})
    return {promise,resolve}
  }
  const started=signal(),resume=signal()
  let calls=0
  planner.plan=async()=>{
    calls++
    started.resolve()
    await resume.promise
    if(calls===2)db.prepare('UPDATE order_revision SET revision=revision+1').run()
    return {name:'prepare_reminder',recipient:'CURRENT'}
  }
  const app=makeServer(db,{clock:()=>now.getTime(),analyst:planner})
  const query=(path:string,payload:object)=>app.inject({method:'POST',url:'/api/v1/assistant/'+path,headers:{authorization:auth},payload})
  const command={category:'SINGLE',question:'帮我催办',model:true}
  try{
    await query('connection',{key})
    const request=query('analyze',command).then(response=>response)
    await started.promise
    expect((await query('analyze',command)).statusCode).toBe(409)
    await query('connection',{key:''})
    resume.resolve()
    expect((await request).statusCode).toBe(409)
    await query('connection',{key})
    expect((await query('analyze',command)).statusCode).toBe(409)
    const local=await query('analyze',{...command,question:'帮我催办 ORD-81000060'})
    expect(local.statusCode).toBe(200)
    expect(local.json().source).toBe('LOCAL')
    expect(calls).toBe(2)
    expect(db.prepare('SELECT count(*) n FROM ding_notifications').get()!.n).toBe(0)
  }finally{resume.resolve();await app.close()}
})

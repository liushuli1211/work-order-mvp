import {afterAll,beforeAll,expect,test} from 'vitest'
import {randomBytes,randomUUID} from 'node:crypto'
import ExcelJS from 'exceljs'
import {mime} from '../../apps/api/src/xlsx.js'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {deepSeek} from '../../apps/api/src/assistant/deepseek.js'
import {runDueReminders} from '../../apps/api/src/reminders/feedback.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import {seed,seedBulkRecipients} from '../../scripts/seed-bulk.js'
import type {Model} from '../../apps/api/src/orders/shared.js'

const db=openDatabase(':memory:')
const password=randomBytes(20).toString('hex')
let now=Date.now(),auth=''
const sent:string[]=[]
let choice='ACCOUNT_MANAGER'
const stub:typeof fetch=async(url,init)=>{
  expect(String(url)).toBe('https://api.deepseek.com/chat/completions')
  sent.push(String(init?.body))
  const content=JSON.stringify({choice,reason:'先核对客户经理工号和名单。'})
  return new Response(JSON.stringify({choices:[{message:{content}}]}))
}
const server=()=>makeServer(db,{clock:()=>now,analyst:deepSeek(stub)})
let app=server()
const login=async()=> 'Bearer '+(await app.inject({url:'/api/v1/auth/login',method:'POST',payload:{username:'ADMIN',password}})).json().access_token
const post=(path:string,payload:object,authorization=auth,key:string=randomUUID())=>app.inject({url:'/api/v1/'+path,method:'POST',
  headers:{authorization,'idempotency-key':key},payload})
const get=(path:string)=>app.inject({url:'/api/v1/'+path,headers:{authorization:auth}})
const analyze=async(query:Model['AssistantRequest'],token=auth)=>{
  const res=await post('assistant/analyze',query,token)
  expect(res.statusCode,res.body).toBe(200)
  return res.json<Model['AssistantReport']>()
}
const prompt={category:'BULK' as const,question:'处理中订单按谁催能覆盖全部？',model:true}
const key='sk-'+randomBytes(16).toString('hex')
beforeAll(async()=>{
  await initAdmin(db,password)
  insertLocalOrders(db)
  await seed(db)
  seedBulkRecipients(db)
  auth=await login()
})
afterAll(async()=>{await app.close();db.close()})

test('只读分析按订单去重，复用人员校验，沿用范围追问，不创建催办',async()=>{
  expect((await post('assistant/analyze',prompt,'')).statusCode).toBe(401)
  const a=await analyze(prompt)
  expect(a.total).toBe(24)
  expect(a.plans?.map(p=>[p.role,p.covered,p.people,p.blocked])).toEqual([
    ['HANDLER',22,11,2],['ACCOUNT_MANAGER',24,8,0],['ACCEPTOR',24,9,0]])
  expect(a.evidence.map(e=>e.number)).toEqual(['ZQ-DEMO-0017','ZQ-DEMO-0028'])
  expect(a.filters).toEqual({order_status:'处理中'})
  expect(a.fallback).toEqual({unmatched:2,recovered:2,additional:0})
  const b=await analyze({...prompt,filters:a.filters,question:'缺工号的转给责任客户经理，新增几个人？'})
  expect(b.headline).toContain('新增 0')
  expect(b.total).toBe(24)
  expect(db.prepare('SELECT count(*) n FROM bulk_reminder_batches').get()!.n).toBe(0)
  expect((await analyze({category:'SINGLE',question:'哪些订单换过责任人？'})).public_metrics?.reassigned).toBeGreaterThan(0)
  const never=await analyze({...prompt,question:'哪些订单没催过，谁在负责？'})
  expect(never.unreminded).toEqual({count:36,people:12,multiple:6,missing:3})
  expect(never.evidence.find(e=>e.number==='ZQ-DEMO-0002')?.note).toContain('冯静 007006、林瑶 007007')
  expect((await analyze({...prompt,question:'哪些工单无需催办？'})).knowledge).toBe(true)
  expect((await analyze({...prompt,question:'已撤销工单按谁催？'})).plans).toBeUndefined()
  expect((await analyze({...prompt,question:'超时工单有哪些？'})).headline).toContain('无法认定超时')
  expect((await post('assistant/analyze',{...prompt,filters:{snapshot:'bulk-0'}})).statusCode).toBe(409)
  expect((await post('assistant/analyze',{...prompt,filters:{fake:'1'}})).statusCode).toBe(400)
})

test('模型仅按本次会话手动启用，问题保护、匿名计数、异常降级和退出清除',async()=>{
  const saved=await post('assistant/connection',{key})
  expect(saved.json()).toMatchObject({available:true,configured:true,synthetic:true})
  expect(saved.body).not.toContain(key)
  const other=await login()
  expect((await analyze(prompt,other)).connection.configured).toBe(false)
  await analyze({category:'SINGLE',model:true})
  await analyze({...prompt,question:'客户经理重名怎么办？'})
  expect((await analyze({...prompt,category:'SINGLE',question:'陆晨的订单有多少张'})).source).toBe('LOCAL')
  expect((await analyze({...prompt,question:'ZQ-DEMO-0017 这单谁催？'})).source).toBe('LOCAL')
  expect(sent).toHaveLength(0)
  const result=await analyze(prompt)
  expect(result.source).toBe('DEEPSEEK')
  expect(result.advice).toContain('责任客户经理')
  expect(sent).toHaveLength(1)
  expect(sent[0]).not.toMatch(/ZQ-DEMO|00700|邓悦|金水区|record_id|snapshot|工单文件/)
  expect(sent[0]).not.toContain(key)
  choice='HANDLER'
  expect((await analyze(prompt)).notice).toContain('保留本地')
  await post('auth/logout',{})
  expect((await post('assistant/analyze',prompt)).statusCode).toBe(401)
  auth=other
  expect((await analyze(prompt)).connection.configured).toBe(false)
})

test('公众多单一人共用回执，首小时、重试、恢复、重复点击、其他人隔离，工单和发送状态不变',async()=>{
  const hour=3600000
  const items=(await get('work-orders?page_size=200')).json<Model['WorkOrderPage']>().items
  const own=items.filter(o=>o.owner.employee_id===items[0].owner.employee_id).slice(0,2)
  const other=items.find(o=>o.owner.employee_id!==items[0].owner.employee_id)!
  const selected=[...own,other]
  const preview=(await post('notifications/preview',{work_order_ids:selected.map(o=>o.work_order_id),message:'请尽快办理。'})).json()
  const payload={preview_id:preview.preview_id,preview_version:preview.preview_version,confirm:true}
  const first=await post('notifications/confirm',payload,auth,'verify')
  const notices=first.json<Model['NotificationGroup']>()
  expect(notices.message_count).toBe(2)
  await post('notifications/confirm',payload,auth,'verify')
  expect(db.prepare('SELECT count(*) n FROM mock_feedback').get()!.n).toBe(2)
  const paths=selected.map(o=>'reminder-cards/SINGLE/'+notices.results.find(n=>n.work_order_id===o.work_order_id)!.notification_id)
  const click={action:'MOCK_RECEIVE'}
  expect((await post(paths[0]+'/mock-receive',click,'')).statusCode).toBe(401)
  expect((await post(paths[0]+'/mock-receive',{...click,mode:'REAL'})).statusCode).toBe(400)
  expect((await get(paths[0])).json().feedback).toMatchObject({mode:'MOCK',state:'PENDING',reminder_count:0})
  expect(runDueReminders(db,now+hour-1)).toBe(0)
  now+=hour
  expect(runDueReminders(db,now)).toBe(2)
  expect(runDueReminders(db,now)).toBe(0)
  now+=hour
  expect(runDueReminders(db,now)).toBe(2)
  auth=await login()
  const receipt=(await post(paths[0]+'/mock-receive',click)).json()
  expect(receipt).toMatchObject({mode:'MOCK',state:'RECEIVED',next_at:null,reminder_count:2,received_at:new Date(now).toISOString()})
  now+=1000
  expect((await post(paths[1]+'/mock-receive',click)).json()).toEqual(receipt)
  expect((await get(paths[1])).json().feedback).toEqual(receipt)
  expect((await get('notifications?view=messages&feedback=RECEIVED')).json().total).toBe(1)
  expect((await get('notifications?view=messages&feedback=PENDING')).json().total).toBe(1)
  await app.close()
  now+=5*hour
  app=server()
  auth=await login()
  expect((await get(paths[2])).json().feedback).toMatchObject({state:'PENDING',reminder_count:3,next_at:new Date(now+hour).toISOString()})
  expect((await get(paths[0])).json().feedback).toEqual(receipt)
  const response=await analyze({category:'SINGLE',question:'还有谁没点收到？'})
  expect(response.feedback).toEqual({pending:1,received:1,people:1,reminded:1})
  const never=await analyze({category:'SINGLE',question:'没催过的工单谁负责？'})
  expect(never.unreminded?.count).toBe(items.length-3)
  expect((await post(paths[2]+'/mock-receive',click)).json().state).toBe('RECEIVED')
  expect(runDueReminders(db,now+hour)).toBe(0)
  expect(db.prepare("SELECT count(*) n FROM ding_notifications WHERE status='SIMULATED' AND mode='MOCK' AND receipt_id IS NULL").get()!.n).toBe(3)
  expect((await get('work-orders/'+items[0].work_order_id)).json().fields).toEqual(items[0].fields)
})

test('本机临时密钥允许演示，首页不调用，移除后即时失效，响应不含密钥',async()=>{
  const demo={value:key}
  const local=makeServer(db,{clock:()=>now,analyst:deepSeek(stub),demoKey:demo})
  const ask=(name:string,payload:object)=>local.inject({url:'/api/v1/assistant/'+name,method:'POST',headers:{authorization:auth},payload})
  try{
    choice='ACCOUNT_MANAGER'
    const count=sent.length
    const page=await ask('analyze',{category:'BULK',model:true})
    expect(page.json().connection).toMatchObject({temporary:true,configured:true})
    expect(page.body).not.toContain(key)
    expect(sent).toHaveLength(count)
    expect((await ask('analyze',prompt)).json().source).toBe('DEEPSEEK')
    expect((await ask('connection',{key:''})).json()).toMatchObject({temporary:false,configured:false})
    expect(demo.value).toBe('')
    expect((await ask('analyze',prompt)).json().source).toBe('LOCAL')
    expect(sent).toHaveLength(count+1)
  }finally{await local.close()}
})

test('普通导入关闭模型，离线入口拒绝密钥，外部请求不能伪造虚拟批次',async()=>{
  expect((await post('order-files/BULK/confirm',{preview_id:'demo',confirm:true},auth,'LOCAL-SYNTHETIC-BULK-V1')).statusCode).toBe(400)
  const offline=makeServer(db,{clock:()=>now})
  try{
    expect((await offline.inject({method:'POST',url:'/api/v1/assistant/connection',payload:{key},headers:{authorization:auth}})).statusCode).toBe(400)
  }finally{await offline.close()}
  expect((await post('assistant/connection',{key})).statusCode).toBe(200)
  const count=sent.length
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('测试导入')
  sheet.addRows([['订单号'],['EXTERNAL-TEST-ONLY']])
  const preview=await app.inject({url:'/api/v1/order-files/BULK/preview?file_name=test.xlsx',method:'POST',
    headers:{authorization:auth,'content-type':mime},payload:Buffer.from(await book.xlsx.writeBuffer())})
  expect((await post('order-files/BULK/confirm',{preview_id:preview.json().preview_id,confirm:true})).statusCode).toBe(200)
  expect((await post('assistant/connection',{key})).statusCode).toBe(400)
  const report=await analyze(prompt)
  expect(report.connection.synthetic).toBe(false)
  expect(report.source).toBe('LOCAL')
  expect(sent).toHaveLength(count)
})

import {randomBytes} from 'node:crypto'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {deepSeek} from '../../apps/api/src/assistant/deepseek.js'
import type {Model} from '../../apps/api/src/orders/shared.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

const clock=new Date(2026,11,23,10,30),db=openDatabase(':memory:')
const key=randomBytes(24).toString('hex')
let simulate:typeof fetch=async()=>new Response('',{status:503})
const api=makeServer(db,{clock:()=>clock.getTime(),analyst:deepSeek((url,init)=>simulate(url,init)),demoKey:{value:key}})
let authorization=''
async function analyze(body:Partial<Model['AssistantRequest']>={}){
  const reply=await api.inject({url:'/api/v1/assistant/analyze',method:'POST',headers:{authorization},
    payload:{category:'SINGLE',question:'哪些工单超过两天没有办理？',...body}})
  expect(reply.statusCode).toBe(200)
  return reply.json<Model['AssistantReport']>()
}
beforeAll(async()=>{
  const password=randomBytes(18).toString('hex')
  await initAdmin(db,password)
  insertLocalOrders(db,clock)
  authorization='Bearer '+(await api.inject({url:'/api/v1/auth/login',method:'POST',payload:{username:'ADMIN',password}})).json().access_token
})
afterAll(async()=>{await api.close();db.close()})

test('两天严格边界、变动优先于首次登记、复用相同快照、无业务超时推断',async()=>{
  const strict=await analyze(),inclusive=await analyze({question:'满2天没变化的工单有多少？'})
  expect(strict.total).toBe(86)
  expect(inclusive.total).toBe(108)
  expect(strict.basis).toContain('不能据此认定未办理')
  expect(strict.evidence).toHaveLength(12)
  expect(strict.filters.snapshot).toMatch(/^orders-/)
  const list=await api.inject({url:'/api/v1/work-orders?'+new URLSearchParams({...strict.filters,page_size:'200'}),headers:{authorization}})
  const rows=list.json<Model['WorkOrderPage']>()
  expect(rows.total).toEqual(strict.total)
  const cutoff=clock.getTime()-48*3600000
  for(const row of rows.items)expect(Date.parse(row.last_changed_at||row.first_seen_at)).toBeLessThan(cutoff)
  expect(strict.attention?.by_district).toHaveLength(3)
  for(const g of strict.attention!.by_district)expect(rows.items.filter(r=>r.fields.district===g.district)).toHaveLength(g.count)
  for(const g of strict.attention!.by_owner)expect(rows.items.filter(r=>r.owner.employee_id===g.employee_id)).toHaveLength(g.count)
  const employee_id=strict.attention!.by_owner[0].employee_id
  const scoped=await analyze({filters:{...strict.filters,employee_id,status_code:'Y',summary_status:'1'}})
  expect(scoped.total).toBe(rows.items.filter(o=>o.owner.employee_id===employee_id&&o.fields.status_code==='Y').length)
  expect((await analyze({category:'BULK'})).knowledge).toBe(true)
  expect((await analyze({filters:{district:'没有该区县'}})).total).toBe(0)
  expect(db.prepare('SELECT count(*) n FROM ding_notifications').get()!.n).toBe(0)
})

test('云端只接收匿名统计，重复正确总数可省略，不能假称送达',async()=>{
  let body=''
  simulate=async(_,req)=>{
    body=String(req?.body)
    return Response.json({choices:[{message:{content:JSON.stringify({choice:'VERIFY',reason:'这86张工单可先核对责任人交接情况。'})}}]})
  }
  const result=await analyze({model:true})
  expect(result.source).toBe('DEEPSEEK')
  expect(result.advice).toContain('这批工单')
  expect(body).not.toMatch(/ORD-|0090|林珂|金水区|virtual-employee|employee_id|snapshot|unchanged_before|by_district|owner_no/)
  expect(body).not.toContain(key)
  expect(JSON.parse(JSON.parse(body).messages[1].content).scope.unchanged.largestOwner).toBeGreaterThan(1)
})

test.each([
  ['超时',()=>{throw new DOMException('sensitive','TimeoutError')},true],
  ['余额不足',()=>new Response('sensitive',{status:402}),false],
  ['服务暂不可用',()=>new Response('sensitive',{status:503}),true],
  ['格式不完整',()=>new Response('sensitive'),true],
  ['回答被截断',()=>Response.json({choices:[{finish_reason:'length'}]}),true],
  ['空白内容',()=>Response.json({choices:[{message:{content:' '}}]}),true],
  ['无法核实',()=>Response.json({choices:[{message:{content:'{"choice":"VERIFY","reason":"这87张订单已送达。"}'}}]}),true],
  ['覆盖校验',()=>Response.json({choices:[{message:{content:'{"choice":"HANDLER","reason":"核对名单。"}'}}]}),true]
] as const)('模型失败显示安全原因并保留清单 · %s',async(reason,reply,retry)=>{
  simulate=async()=>reply()
  const result=await analyze({model:true})
  expect(result.source).toBe('LOCAL')
  expect(result.notice).toContain(reason)
  expect(result.notice).not.toMatch(/sensitive|DeepSeek/i)
  expect(result.retryable).toBe(retry)
  expect(result.attention?.by_owner.length).toBe(3)
  expect(result.advice).toBeUndefined()
})

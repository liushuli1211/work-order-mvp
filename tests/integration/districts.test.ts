import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomUUID} from 'node:crypto'
import type {components} from '@orders/contracts'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

type Q=Record<string,string>
const now=new Date(2026,11,23,14).getTime()
const db=openDatabase(':memory:')
const api=makeServer(db,{clock:()=>now})
let headers:Q,admin:string
const get=(query:Q={},path='districts')=>api.inject({url:'/api/v1/'+path,headers,query})
async function report(q:Q={}){
  const res=await get(q)
  expect(res.statusCode,res.body.slice(0,100)).toBe(200)
  return res.json<components['schemas']['DistrictPage']>()
}
async function count(q:Q){
  const res=await get({...q,page_size:'1'},'work-orders')
  expect(res.statusCode).toBe(200)
  return res.json().total
}
beforeAll(async()=>{
  const password=randomUUID()
  admin=await initAdmin(db,password)
  const login=await api.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password}})
  headers={authorization:'Bearer '+login.json().access_token}
  insertLocalOrders(db,new Date(now))
})
afterAll(async()=>{await api.close();db.close()})

test('区域分析仅供 ADMIN，拒绝错误区间和无效参数，空筛选无虚构统计',async()=>{
  expect((await api.inject('/api/v1/districts')).statusCode).toBe(401)
  for(const q of [{owner:'1'},{page_size:'300'},{period_from:new Date(now).toISOString()},
    {unchanged_before:'无效'},{event:'CLOSED'},{unrecognized:'1'}] as Q[]){
    expect((await get(q)).statusCode).toBe(400)
  }
  const page=await report({district:'不存在的区县'})
  expect(page).toMatchObject({total:0,items:[],summary:{total:0,employee_count:0,by_stage:[],by_status:[],unchanged_orders:null}})
})
test('每张工单只计一次，责任人跨区去重，状态和环节的工单数量可逐项核对',async()=>{
  const page=await report()
  expect(page).toMatchObject({total:8,summary:{total:168,synthetic_count:168,district_count:8,employee_count:16,
    new_orders:13,changed_orders:14,status_changed_orders:0,unchanged_orders:null}})
  expect(page.summary.by_stage.reduce((n,b)=>n+b.record_count,0)).toBe(259)
  expect(page.items.reduce((n,d)=>n+d.total,0)).toBe(168)
  const {snapshot,period_from,period_until}=page
  for(const row of page.items){
    const q={snapshot,district:row.district!}
    expect(await count(q)).toBe(row.total)
    expect(row.by_status.reduce((n,b)=>n+b.count,0)).toBe(row.total)
    for(const b of row.by_status)expect(await count({...q,summary_status:'1',status_code:b.value!})).toBe(b.count)
    for(const b of row.by_stage)expect(await count({...q,stage_name:b.stage_name!,stage_only:'1'})).toBe(b.order_count)
    for(const [event,n] of [['NEW',row.new_orders],['CHANGED',row.changed_orders],['STATUS_CHANGED',row.status_changed_orders]] as const){
      expect(await count({...q,event,period_from,period_until})).toBe(n)
    }
  }
  const second=await report({page:'2',page_size:'2',snapshot})
  expect(second.items).toEqual(page.items.slice(2,4))
  expect(second.summary).toEqual(page.summary)
})
test('渠道部门、网格、未变化时间和期间事件与明细交集一致',async()=>{
  const unchanged_before=new Date(2026,11,21,10,30).toISOString()
  const q={channel_dept:'金水区营业部',channel_grid:'第1网格'}
  const {items,summary,channel_grids,snapshot}=await report({...q,unchanged_before})
  expect(items).toHaveLength(1)
  expect(items[0].district).toBe('金水区')
  expect(channel_grids).toContain(q.channel_grid)
  expect(summary.total).toBe(await count(q))
  expect(summary.unchanged_orders).toBe(await count({...q,unchanged_before,snapshot}))
  expect((await report({unchanged_before})).summary).toMatchObject({total:168,unchanged_orders:108})
  const period_from=new Date(2026,11,17,10,30).toISOString(),period_until=new Date(2026,11,23,10,30).toISOString()
  const range={period_from,period_until}
  const week=await report(range)
  expect(week.summary).toMatchObject({total:168,changed_orders:41,new_orders:155})
  const filtered=await report({...range,event:'CHANGED'})
  expect(filtered.summary.total).toBe(41)
  expect(filtered.summary.total).toBe(await count({...range,event:'CHANGED'}))
  expect((await report({stage_name:'资源核查',status_code:'Y'})).summary.total).toBe(await count({stage_name:'资源核查',status_code:'Y'}))
})
test('空区县与空原码可同时下钻，主记录状态变化按单去重，旧快照拒绝混用',async()=>{
  const {snapshot}=await report()
  const created=await api.inject({url:'/api/v1/work-orders',method:'POST',headers:{...headers,'idempotency-key':randomUUID()},
    payload:{fields:{handler_no:'009701',handler_name:'验收甲',district:'  '}}})
  expect(created.statusCode).toBe(201)
  const id=created.json().work_order_id
  const add=db.prepare(`INSERT INTO work_order_change_logs(change_id,work_order_id,version,object_type,field,
    before_value,after_value,observed_at,source,operator_id) VALUES(?,?,?,'ORDER','status_code',?,?,?,'MANUAL',?)`)
  for(const [v,before,after] of [[2,null,'Q'],[3,'Q',null]] as const)add.run(randomUUID(),id,v,before,after,new Date(now).toISOString(),admin)
  const page=await report()
  expect(page.summary).toMatchObject({district_count:8,total:169,status_changed_orders:1})
  expect(page.items.find(d=>d.district===null)).toMatchObject({total:1,status_changed_orders:1,by_status:[{value:null,count:1}],by_stage:[]})
  expect(await count({district_empty:'1',missing:'status_code',event:'STATUS_CHANGED'})).toBe(1)
  expect((await get({snapshot})).statusCode).toBe(409)
  expect((await get({district_empty:'1',district:'金水区'},'work-orders')).statusCode).toBe(400)
})

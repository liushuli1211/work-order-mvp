import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomUUID} from 'node:crypto'
import type {components} from '@orders/contracts'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

type Q=Record<string,string>
const now=new Date(2026,11,23,14).getTime()
const db=openDatabase(':memory:'),api=makeServer(db,{clock:()=>now})
let headers:Q,admin:string
const get=(query:Q={},path='employees')=>api.inject({url:'/api/v1/'+path,headers,query})
async function report(q:Q={}){
  const r=await get(q)
  expect(r.statusCode,r.body.slice(0,100)).toBe(200)
  return r.json<components['schemas']['EmployeePage']>()
}
async function list(q:Q){
  const r=await get({...q,page_size:'200'},'work-orders')
  expect(r.statusCode).toBe(200)
  return r.json<components['schemas']['WorkOrderPage']>()
}
beforeAll(async()=>{
  const password=randomUUID()
  admin=await initAdmin(db,password)
  const login=await api.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password}})
  headers={authorization:'Bearer '+login.json().access_token}
  insertLocalOrders(db,new Date(now))
})
afterAll(async()=>{await api.close();db.close()})
test('责任人分析仅登录 ADMIN 可查，拒绝无效条件和未实现的权限参数',async()=>{
  expect((await api.inject('/api/v1/employees')).statusCode).toBe(401)
  for(const q of [{page_size:'201'},{name:' '},{role:'STAFF'},{period_from:new Date(now).toISOString()},
    {summary_status:'2'},{event:'B'},{district_empty:'1',district:'金水区'}] as Q[]){
    expect((await get(q)).statusCode).toBe(400)
  }
  const empty=await report({employee_no:'9001'})
  expect(empty).toMatchObject({total:0,items:[],summary:{total:0,new_orders:0,changed_orders:0}})
})
test('按当前责任人去重，按原始工号稳定分页，汇总与逐单、原码及环节分别一致',async()=>{
  const all=await report()
  expect(all).toMatchObject({total:16,summary:{total:168,synthetic_count:168,new_orders:13,changed_orders:14,status_changed_orders:0}})
  expect(all.items.reduce((n,r)=>n+r.total,0)).toBe(168)
  expect(all.items.flatMap(r=>r.by_stage).reduce((n,b)=>n+b.record_count,0)).toBe(259)
  const {snapshot,period_from,period_until}=all
  const next=await report({snapshot,page_size:'8',page:'2'})
  expect(next.items).toEqual(all.items.slice(8))
  expect(next.summary).toEqual(all.summary)
  expect((await report({page:'6'})).items).toEqual([])
  for(const row of all.items){
    const q={employee_id:row.employee_id,snapshot}
    const orders=await list(q)
    expect(orders.total).toBe(row.total)
    expect(orders.items.every(r=>r.owner.owner_no===row.employee_no)).toBe(true)
    expect(new Set(row.districts)).toEqual(new Set(orders.items.map(r=>r.fields.district)))
    expect(row.by_status.reduce((n,b)=>n+b.count,0)).toBe(row.total)
    for(const b of row.by_stage)expect((await list({...q,stage_name:b.stage_name!,stage_only:'1'})).total).toBe(b.order_count)
    for(const b of row.by_status)expect((await list({...q,status_code:b.value!,summary_status:'1'})).total).toBe(b.count)
    for(const [event,num] of [['NEW',row.new_orders],['CHANGED',row.changed_orders],['STATUS_CHANGED',row.status_changed_orders]] as const){
      expect((await list({...q,event,period_from,period_until})).total).toBe(num)
    }
  }
})
test('工号保留前导零，姓名和工号片段、区县、渠道、状态可组合。最近变化独立于增量期间',async()=>{
  const first=(await report({employee_no:'009001'})).items[0]
  expect(first).toMatchObject({employee_no:'009001',name:'沈悦',total:11})
  expect((await report({search:'9001'})).items).toEqual([first])
  expect((await report({name:'沈'})).items).toEqual([first])
  const q={district:'金水区',channel_dept:'金水区营业部',summary_status:'1',status_code:'Y'}
  const matched=await report(q)
  expect(matched.summary.total).toBe((await list(q)).total)
  expect(matched.items.every(e=>e.districts.length===1&&e.by_status.length===1)).toBe(true)
  const old=await report({employee_no:'009001',period_from:'2020-01-01T00:00:00Z',period_until:'2020-01-02T00:00:00Z'})
  expect(old.items[0]).toMatchObject({new_orders:0,changed_orders:0,last_changed_at:first.last_changed_at})
  expect(first.last_changed_at).not.toBeNull()
})
test('同名员工独立统计，转交后旧人不再计入，旧快照过期，不创建账号或钉钉映射',async()=>{
  const create=async(no:string)=>{
    const r=await api.inject({url:'/api/v1/work-orders',method:'POST',headers:{...headers,'idempotency-key':randomUUID()},
      payload:{fields:{handler_no:no,handler_name:'验收同名'}}})
    expect(r.statusCode).toBe(201)
    return r.json<components['schemas']['WorkOrder']>()
  }
  const a=await create('00001'),b=await create('00002')
  const same=await report({search:'验收同名'})
  expect(same.total).toBe(2)
  expect(same.items[0]).toMatchObject({total:1,districts:[],last_changed_at:null,by_stage:[],by_status:[{value:null,count:1}]})
  const time=new Date(now+1000).toISOString()
  transaction(db,()=>{
    db.prepare('UPDATE work_order_assignments SET ended_at=? WHERE assignment_id=?').run(time,a.owner.assignment_id)
    db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
      VALUES ('replacement',?,?,?,?, 'MANUAL',?,?)`).run(a.work_order_id,b.owner.employee_id,b.owner.owner_no,b.owner.owner_name,admin,time)
    db.prepare("UPDATE work_orders SET current_assignment_id='replacement',version=version+1,last_changed_at=? WHERE work_order_id=?").run(time,a.work_order_id)
  })
  expect((await get({snapshot:same.snapshot})).statusCode).toBe(409)
  const after=await report({name:'验收同名',district_empty:'1'})
  expect(after.items).toHaveLength(1)
  expect(after.items[0]).toMatchObject({employee_no:'00002',total:2,last_changed_at:time})
  expect((await list({employee_id:a.owner.employee_id})).total).toBe(0)
  expect(db.prepare('SELECT count(*) AS n FROM admin_accounts').get()!.n).toBe(1)
  expect(db.prepare('SELECT count(*) AS n FROM employee_ding_identities').get()!.n).toBe(16)
})

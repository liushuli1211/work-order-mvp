import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomBytes} from 'node:crypto'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import type {components} from '@orders/contracts'

const now=Date.parse('2026-12-23T15:00:00+08:00')
const db=openDatabase(':memory:')
const app=makeServer(db,{clock:()=>now})
const prefix='/api/v1/'
const root='work-orders'
let headers:{authorization:string}
let admin:string
type Models=components['schemas']
const get=(path:string,q:Record<string,string>={})=>app.inject({url:prefix+path,headers,query:q})
const list=async(q:Record<string,string>={})=>{
  const res=await get(root,q)
  expect(res.statusCode,res.body.slice(0,120)).toBe(200)
  return res.json<Models['WorkOrderPage']>()
}
const post=(key:string,fields:object,note='核对备注')=>app.inject({method:'POST',url:prefix+root,
  headers:{...headers,'idempotency-key':key},payload:{fields,note}})
const fields={handler_no:'000701',handler_name:'验收员甲',order_no:'00003000999888777666',period_ym:'202612',district:'测试甲区',status_code:'Y',stage_name:'预约'}
const count=(table:string)=>db.prepare('SELECT count(*) AS n FROM '+table).get()!.n
beforeAll(async()=>{
  const password=randomBytes(18).toString('hex')
  admin=await initAdmin(db,password)
  const login=await app.inject({url:prefix+'auth/login',method:'POST',payload:{username:'ADMIN',password}})
  headers={authorization:'Bearer '+login.json().access_token}
  insertLocalOrders(db,new Date(now))
})
afterAll(async()=>{await app.close();db.close()})
test('工单接口只允许登录 ADMIN 读写，员工与来源行不产生账号',async()=>{
  for(const path of [root,root+'/id',root+'/id/stages',root+'/id/assignments',root+'/id/changes','notifications']){
    expect((await app.inject(prefix+path)).statusCode).toBe(401)
  }
  expect((await app.inject({method:'POST',url:prefix+root,payload:{fields}})).statusCode).toBe(401)
  expect(count('admin_accounts')).toBe(1)
  expect(count('employee_ding_identities')).toBe(16)
  expect(count('ding_notifications')).toBe(0)
  expect((await get(root+'/unknown')).statusCode).toBe(404)
  expect((await get(root+'/unknown/stages')).statusCode).toBe(404)
})
test('T14/T15 区县、状态汇总与工单一致，按员工和环节计数不重复，重复执行虚拟数据脚本无写入',async()=>{
  const summary=(await get('overview')).json<Models['Overview']>()
  const {snapshot}=summary
  expect(summary).toMatchObject({total:168,synthetic_count:168,employee_count:16,district_count:8})
  expect(summary.daily_activity?.reduce((n,x)=>n+x.created,0)).toBe(168)
  expect(summary.daily_activity?.reduce((n,x)=>n+x.changed,0)).toBe(55)
  expect(count('work_order_stages')).toBe(259)
  expect(insertLocalOrders(db)).toBe(0)
  for(const [key,buckets] of [['district',summary.by_district],['employee_id',summary.by_employee_id],
    ['business_type',summary.by_business_type],['status_code',summary.by_status]] as const){
    for(const bucket of buckets){
      const page=await list({[key]:bucket.value!,snapshot,summary_status:'1'})
      expect(page.total).toBe(bucket.count)
      expect((await get(root+'/'+page.items[0].work_order_id)).statusCode).toBe(200)
    }
  }
  for(const step of summary.by_stage)expect((await list({stage_name:step.stage_name!,snapshot,stage_only:'1'})).total).toBe(step.order_count)
  const all=await list({page_size:'200',snapshot})
  expect(all.total).toBe(168)
  expect(new Set(all.items.map(o=>o.fields.order_no)).size).toBe(168)
  expect(all.items.every(o=>Object.keys(o.fields).length===20&&o.synthetic&&o.owner.owner_no===o.fields.handler_no)).toBe(true)
  expect((await list({event:'CHANGED'})).total).toBe(55)
  expect((await list({event:'STATUS_CHANGED'})).total).toBe(0)
})
test('T15 历任责任与变更逐条留存，重复的两个环节保留不同工作表行号',async()=>{
  const {items:[first],snapshot}=await list()
  const path=root+'/'+first.work_order_id
  const stages=(await get(path+'/stages',{snapshot})).json<Models['StagePage']>()
  expect(stages.total).toBe(3)
  const [a,b]=stages.items
  expect(a.fields).toEqual(b.fields)
  expect(a.source.row_number).not.toBe(b.source.row_number)
  expect(a.source_times).toHaveLength(2)
  expect(a.extensions[0].header).toBe('测量室')
  expect(first.fields.stage_name).toBeNull()
  expect(first.ambiguous_fields).toContain('stage_name')
  expect(first.latest_stage).toEqual({stage_record_id:a.stage_record_id,stage_name:a.fields.stage_name,imported_at:a.imported_at})
  expect(a.source.row_number).toBeGreaterThan(b.source.row_number)
  expect((await get(path)).json().latest_stage).toEqual(first.latest_stage)
  const assignments=(await get(path+'/assignments')).json<Models['AssignmentPage']>()
  expect(assignments.items.map(r=>r.is_current)).toEqual([true,false])
  expect(assignments.items[0].owner_no).toBe(first.owner.owner_no)
  const changes=(await get(path+'/changes')).json<Models['ChangePage']>()
  expect(changes.total).toBe(2)
  const change=changes.items.find(r=>r.field==='handler_no')!
  expect([change.after,change.before]).toEqual(assignments.items.map(a=>a.owner_no))
  expect(change.row_ids).toContain(a.source.row_id)
  expect((await list({serial_no:first.fields.serial_no!,owner:assignments.items[1].owner_no})).total).toBe(0)
  expect((await list({serial_no:first.fields.serial_no!,owner:first.owner.owner_name})).total).toBe(1)
})
test('T16 环节、时间、状态原码和说明必须命中同一来源行，稳定分页包含时区与边界',async()=>{
  const {items:[o]}=await list()
  const id=o.work_order_id
  transaction(db,()=>{
    db.prepare(`UPDATE work_orders SET status_code=NULL,accepted_at=NULL,status_text=NULL,
      ambiguous_fields='["stage_name","status_code","status_text","accepted_at"]' WHERE work_order_id=?`).run(id)
    db.prepare(`INSERT INTO work_order_import_rows(row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,classification,target_id)
      VALUES('extra',?,'单测',300,'[]','{}','["stage_name","status_code","status_text","accepted_at"]','[]','STAGE_ROW',?)`).run(o.batch_id,id)
    db.prepare(`INSERT INTO work_order_stages(stage_record_id,work_order_id,batch_id,row_id,stage_name,status_code,status_text,
      accepted_at,source_times,imported_at) VALUES('s-extra',?,?,'extra','其他环节','Z','独立说明','2026-12-01T00:00:00Z','[]','2026-12-02T00:00:00Z')`).run(id,o.batch_id)
  })
  const q={order_no:o.fields.order_no!,stage_name:'其他环节',status_code:'Z',status_text:'独立说明',
    accepted_from:'2026-12-01T08:00:00+08:00',accepted_until:'2026-12-01T09:00:00+08:00'}
  expect((await list(q)).total).toBe(1)
  expect((await list(q)).items[0].latest_stage).toEqual(o.latest_stage)
  expect((await get(root+'/'+id+'/stages')).json().items.at(-1).stage_record_id).toBe('s-extra')
  expect((await list({...q,status_code:o.fields.status_code!})).total).toBe(0)
  expect((await list({...q,accepted_from:'2026-12-01T08:00:01+08:00'})).total).toBe(0)
  expect((await list({...q,created_from:'2026-12-10T00:00:00Z'})).total).toBe(0)
  expect((await list({serial_no:o.fields.serial_no!,status_code:'Z',summary_status:'1'})).total).toBe(0)
  expect((await list({status_code:'Z'})).items[0].fields.status_code).toBeNull()
  expect((await get(root+'/'+id+'/stages',{accepted_until:'2026-12-01T00:00:00Z'})).json().total).toBe(0)
  const a=await list({sort:'-last_changed_at',page_size:'8'})
  const b=await list({sort:'-last_changed_at',page_size:'8',page:'2',snapshot:a.snapshot})
  const all=await list({sort:'-last_changed_at',page_size:'16'})
  expect([...a.items,...b.items]).toEqual(all.items)
  expect(new Set(all.items.map(o=>o.work_order_id)).size).toBe(16)
})
test('T17 补录须提供工号姓名，不接受自编流水号、非法日期、月份或额外字段',async()=>{
  const n=count('work_orders')
  for(const invalid of [{handler_name:' '},{handler_no:701},{handler_no:''},{serial_no:'fake'},
    {accepted_at:'2026-02-29T01:00:00Z'},{period_ym:'202613'},{origin:'EXCEL'},{tracking_state:'done'}]){
    expect((await post('invalid',{...fields,...invalid})).statusCode).toBe(400)
  }
  expect((await post('missing',{})).statusCode).toBe(400)
  expect((await post('',fields)).statusCode).toBe(400)
  expect((await app.inject({method:'POST',url:prefix+root,headers,payload:{fields}})).statusCode).toBe(400)
  expect(count('work_orders')).toBe(n)
})
test('T17 并发重放只写一单，保留前导零，拒绝同键异文和工号冲突，旧快照返回 409',async()=>{
  const prior=await list()
  const [a,b]=await Promise.all([post('manual',fields),post('manual',fields)])
  expect([a.statusCode,b.statusCode]).toEqual([201,201])
  expect(a.json()).toEqual(b.json())
  const order=a.json<Models['WorkOrder']>()
  expect(order).toMatchObject({origin:'MANUAL',fields:{...fields,serial_no:null},batch_id:null,stage_record_count:0,manual_note:'核对备注'})
  expect((await get(root+'/'+order.work_order_id)).json()).toEqual(order)
  expect((await post('manual',fields,'另一条备注')).statusCode).toBe(409)
  const conflict=await post('new-key',{...fields,handler_name:'其他人'})
  expect(conflict.statusCode).toBe(409)
  expect(conflict.body).not.toContain(fields.handler_no)
  expect((await list({owner:'000701',origin:'MANUAL',order_no:'00003',stage_name:'预约',status_code:'Y'})).total).toBe(1)
  expect((await list({stage_name:'预约',stage_only:'1'})).total).toBe(0)
  expect(count('work_orders')).toBe(prior.total+1)
  expect(count('manual_order_receipts')).toBe(1)
  for(const p of [root,root+'/'+order.work_order_id+'/stages'])expect((await get(p,{snapshot:prior.snapshot})).statusCode).toBe(409)
  const again=await post('independent',fields)
  expect(again.statusCode).toBe(409)
  expect(count('work_orders')).toBe(prior.total+1)
})
test('补录后段故障不会留下孤立员工、半张工单、回执或意外快照变化',async()=>{
  const before=await list()
  const totals=['work_orders','employees','work_order_assignments','manual_work_order_notes','manual_order_receipts']
  const counts=totals.map(count)
  db.exec("CREATE TRIGGER simulate_failure BEFORE INSERT ON manual_order_receipts BEGIN SELECT RAISE(ABORT,'test'); END")
  try{
    expect((await post('failure',{...fields,order_no:'interrupted',handler_no:'000702'})).statusCode).toBe(500)
    expect(totals.map(count)).toEqual(counts)
    expect((await list()).snapshot).toEqual(before.snapshot)
  }finally{db.exec('DROP TRIGGER simulate_failure')}
})
test('非法筛选和排序被拒绝，模拟通知仅允许读取且无真实回执',async()=>{
  const bad:Record<string,string>[]=[{sort:'serial_no'},{page_size:'201'},{page:'-1'},{unknown:'1'},
    {period_from:'2026-01-01T00:00:00Z'},{accepted_from:'2026-01-01'},{event:'DONE'},{missing:'handler_no'}]
  for(const q of bad)expect((await get(root,q)).statusCode).toBe(400)
  const {items:[order]}=await list()
  const own=order.owner
  db.prepare(`INSERT INTO ding_notifications(notification_id,group_id,work_order_id,assignment_id,employee_id,recipient_no,recipient_name,
    message,operator_id,mode,status,confirmed_at) VALUES('n','g',?,?,?,?,?,'隔离库',?,'MOCK','SIMULATED','2026-12-23T01:00:00Z')`)
    .run(order.work_order_id,own.assignment_id,own.employee_id,own.owner_no,own.owner_name,admin)
  const records=(await get('notifications',{work_order_id:order.work_order_id,mode:'MOCK'})).json()
  expect(records).toMatchObject({total:1,items:[{status:'SIMULATED',mode:'MOCK',receipt_id:null}]})
  expect(records.items[0]).not.toHaveProperty('employee_id')
  expect((await get('notifications',{mode:'REAL'})).json().total).toBe(0)
  expect((await app.inject({method:'POST',url:prefix+'notifications',headers})).statusCode).toBe(404)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

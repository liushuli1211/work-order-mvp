import {test,expect,beforeAll,afterAll,vi} from 'vitest'
import {randomBytes,randomUUID} from 'node:crypto'
import ExcelJS from 'exceljs'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {commitIntent,finishIntent} from '../../apps/api/src/reminders/service.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import type {components} from '@orders/contracts'

type M=components['schemas']
const db=openDatabase(':memory:')
let now=Date.parse('2026-12-23T08:00:00Z')
const app=makeServer(db,{clock:()=>now})
let auth:string,admin:string,orders:M['WorkOrder'][]
const url='/api/v1/notifications'
const headers=()=>({authorization:auth})
const post=(p:'preview'|'confirm',payload:object,key:string=randomUUID())=>
  app.inject({method:'POST',url:url+'/'+p,payload,headers:{...headers(),'idempotency-key':key}})
const body=(...indexes:number[])=>({work_order_ids:indexes.map(i=>orders[i].work_order_id),message:'请核实进度。'})
const plan=async(...indexes:number[])=>{
  const res=await post('preview',body(...indexes))
  expect(res.statusCode).toBe(200)
  return res.json<M['ReminderPreview']>()
}
const confirm=({preview_id,preview_version}:M['ReminderPreview']):M['ConfirmReminder']=>({preview_id,preview_version,confirm:true})
const count=()=>Number(db.prepare('SELECT count(*) AS n FROM ding_notifications').get()!.n)
beforeAll(async()=>{
  const password=randomBytes(20).toString('hex')
  admin=await initAdmin(db,password)
  insertLocalOrders(db,new Date(now))
  const result=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password}})
  auth='Bearer '+result.json().access_token
  orders=(await app.inject({url:'/api/v1/work-orders',headers:headers()})).json().items
})
afterAll(async()=>{await app.close();db.close()})

test('T18 仅 ADMIN 可操作，禁止伪造真实通道、接收人、正文和回执',async()=>{
  for(const op of ['preview','confirm']){
    expect((await app.inject({method:'POST',url:url+'/'+op,payload:{}})).statusCode).toBe(401)
  }
  expect((await app.inject({method:'POST',url:url+'/preview',payload:body(0),headers:headers()})).statusCode).toBe(400)
  for(const wrong of [{mode:'REAL'},{ding_user_id:'id'},{owner:'other'},{message:' '},{work_order_ids:[]},body(1,1)]){
    expect((await post('preview',{...body(0),...wrong})).statusCode).toBe(400)
  }
  expect((await post('preview',{...body(0),work_order_ids:['unknown']})).statusCode).toBe(404)
  const first=confirm(await plan(0))
  for(const bad of [{confirm:false},{confirm:'true'},{mode:'REAL'},{message:'修改'},{receipt_id:'fake'},{owner_no:'1'}]){
    expect((await post('confirm',{...first,...bad})).statusCode).toBe(400)
  }
  expect((await post('confirm',{...first,preview_version:'other'})).statusCode).toBe(409)
  expect(count()).toBe(0)
})
test('T18 虚拟映射模拟批量，重复预览与并发确认重放相同结果，逐单保留快照且零出站',async()=>{
  const net=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('不允许出站'))
  try{
    const a=await post('preview',body(0,1),'p1')
    expect((await post('preview',body(0,1),'p1')).json()).toEqual(a.json())
    expect((await post('preview',body(0,2),'p1')).statusCode).toBe(409)
    const preview=a.json<M['ReminderPreview']>()
    expect(preview.mode).toBe('MOCK')
    expect(preview.targets.map(t=>t.owner)).toEqual(orders.slice(0,2).map(o=>o.owner))
    expect(preview.targets.every(t=>t.eligible&&!t.duplicate_warning)).toBe(true)
    const overlapping=await plan(0,2)
    expect(count()).toBe(0)
    const request=confirm(preview)
    const results=await Promise.all(['c1','c1','c2'].map(k=>post('confirm',request,k)))
    for(const r of results){expect(r.statusCode).toBe(200);expect(r.json()).toEqual(results[0].json())}
    const group=results[0].json<M['NotificationGroup']>()
    expect(group.results).toHaveLength(2)
    for(const n of group.results){
      expect(n).toMatchObject({status:'SIMULATED',mode:'MOCK',receipt_id:null,operator_id:admin,operator_name:'ADMIN',mapping_version:null})
      expect(n.recipient_no).toBe(orders.find(o=>o.work_order_id===n.work_order_id)?.owner.owner_no)
    }
    expect((await post('confirm',confirm(overlapping))).statusCode).toBe(409)
    const second=await plan(0,2)
    expect(second.targets.map(t=>t.duplicate_warning)).toEqual([true,false])
    expect((await post('confirm',confirm(second),'c1')).statusCode).toBe(409)
    expect(count()).toBe(2)
    const history=await app.inject({url,headers:headers(),query:{search:orders[0].fields.serial_no!,mode:'MOCK'}})
    expect(history.json().total).toBe(1)
    expect(net).not.toHaveBeenCalled()
  }finally{net.mockRestore()}
})
test('一个人多张订单只合并一条消息，多人分开，历史同时支持按人和按订单查询',async()=>{
  const same=orders.findIndex((o,i)=>i>0&&o.owner.employee_id===orders[0].owner.employee_id)
  expect(same).toBeGreaterThan(0)
  const request=confirm(await plan(0,same,1))
  const r=(await post('confirm',request)).json<M['NotificationGroup']>()
  expect(r.message_count).toBe(2)
  expect(r.results).toHaveLength(3)
  expect((await post('confirm',request)).json()).toEqual(r)
  const rows=db.prepare('SELECT * FROM mock_reminder_messages WHERE group_id=?').all(r.group_id)
  expect(rows).toHaveLength(2)
  const entry=rows.find(row=>row.employee_id===orders[0].owner.employee_id)!
  expect(JSON.parse(String(entry.order_numbers))).toEqual([orders[0].fields.order_no,orders[same].fields.order_no])
  expect(String(entry.message).match(/请核实进度/g)).toHaveLength(1)
  expect(entry.message).not.toContain(orders[1].fields.order_no)
  const history=async(search?:string)=>(await app.inject({url,headers:headers(),query:{group_id:r.group_id,view:'messages',...search?{search}:{}}})).json<M['NotificationPage']>()
  expect((await history()).total).toBe(2)
  const byNumber=await history(orders[same].fields.order_no!)
  expect(byNumber.total).toBe(1)
  expect(byNumber.items[0].orders?.map(o=>o.work_order_id)).toEqual([orders[0].work_order_id,orders[same].work_order_id])
  const path='/api/v1/reminder-cards/SINGLE/'+byNumber.items[0].notification_id
  const get=(path:string)=>app.inject({url:path,headers:headers()})
  expect((await app.inject({url:path})).statusCode).toBe(401)
  expect((await app.inject({url:path+'/file'})).statusCode).toBe(401)
  expect((await get(path.replace('SINGLE','BULK'))).statusCode).toBe(404)
  expect((await get(path+'/file?employee_id=other')).statusCode).toBe(400)
  const original=(await get(path)).json<M['ReminderCard']>()
  expect(original).toMatchObject({category:'SINGLE',recipient_role:'最终责任人',recipient_name:orders[0].owner.owner_name,
    message:'请核实进度。',legacy:false,order_count:2})
  expect(original.lines.map(x=>x.number)).toEqual([orders[0].fields.order_no,orders[same].fields.order_no])
  expect(original.lines[0]).toMatchObject({district:orders[0].fields.district,stage:orders[0].latest_stage?.stage_name})
  expect(JSON.stringify(original)).not.toContain('MOCK-')
  const file=await get(path+'/file')
  expect(file.statusCode).toBe(200)
  expect(file.headers['content-type']).toContain('spreadsheetml.sheet')
  const workbook=new ExcelJS.Workbook()
  await workbook.xlsx.load(Uint8Array.from(file.rawPayload).buffer)
  const sheet=workbook.worksheets[0]
  expect(sheet.getCell('A1').value).toBe('工单催办提醒')
  expect(sheet.getCell('A2').text).toContain('请核实进度。')
  expect(sheet.getCell('A4').value).toBe('2 张')
  expect(sheet.getCell('E4').value).toBe(orders[0].owner.owner_name)
  expect([7,8].map(i=>sheet.getCell('A'+i).text)).toEqual([orders[0].fields.order_no,orders[same].fields.order_no])
  expect(JSON.stringify(sheet.getSheetValues())).not.toContain(orders[1].fields.order_no!)
  expect(JSON.stringify(sheet.getSheetValues())).not.toContain('MOCK-')
  expect((await history()).total).toBe(2)
})
function transfer(index:number){
  const {work_order_id,owner}=orders[index]
  const successor=orders[index+1].owner
  const assignment=randomUUID(),at=new Date(now).toISOString()
  transaction(db,()=>{
    db.prepare('UPDATE work_order_assignments SET ended_at=? WHERE assignment_id=?').run(at,owner.assignment_id)
    db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
      VALUES(?,?,?,?,?,'MANUAL',?,?)`).run(assignment,work_order_id,successor.employee_id,successor.owner_no,successor.owner_name,admin,at)
    db.prepare('UPDATE work_orders SET current_assignment_id=?,version=version+1 WHERE work_order_id=?').run(assignment,work_order_id)
  })
}
test('该员工全部工单必须完整。遗漏、混入其他人员或预览后新转入均整批拦截',async()=>{
  const employee=orders[3].owner.employee_id
  const orderIds=db.prepare('SELECT work_order_id FROM work_order_assignments WHERE employee_id=? AND active=1')
    .all(employee).map(o=>String(o.work_order_id))
  const request={all_for_employee_id:employee,message:'请尽快办理。',work_order_ids:orderIds}
  const before=count()
  expect((await post('preview',{...request,work_order_ids:orderIds.slice(1)})).statusCode).toBe(409)
  expect((await post('preview',{...request,work_order_ids:[orders[2].work_order_id,...orderIds.slice(1)]})).statusCode).toBe(409)
  const selection=await post('preview',request)
  expect(selection.statusCode).toBe(200)
  transfer(2)
  expect((await post('confirm',confirm(selection.json()))).statusCode).toBe(409)
  expect(count()).toBe(before)
})
test('T19 预览后换人、映射变更或工单更新，整组失效，已确认历史仍指向原接收人',async()=>{
  const before=count()
  const prior=await plan(0,3)
  transfer(0)
  expect((await post('confirm',confirm(prior))).statusCode).toBe(409)
  expect((await plan(0)).targets[0].owner.owner_no).toBe(orders[1].owner.owner_no)
  const old=await app.inject({url,headers:headers(),query:{work_order_id:orders[0].work_order_id}})
  expect(old.json().items[0].recipient_no).toBe(orders[0].owner.owner_no)
  const original=await app.inject({url:'/api/v1/reminder-cards/SINGLE/'+old.json().items[0].notification_id,headers:headers()})
  expect(original.json().recipient_name).toBe(orders[0].owner.owner_name)
  const mapping=await plan(4)
  db.prepare(`INSERT INTO employee_ding_identities(mapping_id,employee_id,enterprise_id,ding_user_id,verified,version,started_at,operator_id)
    VALUES('isolated',?,'test','private-test-address',1,1,?,?)`).run(orders[4].owner.employee_id,new Date(now).toISOString(),admin)
  expect((await post('confirm',confirm(mapping))).statusCode).toBe(409)
  expect(JSON.stringify(await plan(4))).not.toContain('private-test-address')
  const version=await plan(6)
  db.prepare('UPDATE work_orders SET version=version+1 WHERE work_order_id=?').run(orders[6].work_order_id)
  expect((await post('confirm',confirm(version))).statusCode).toBe(409)
  expect(count()).toBe(before)
})
test('T19 确认后执行前换人时保留失败原因，不调用适配器，重放不会重复写入',async()=>{
  const saved=count()
  const group=commitIntent(db,admin,'deferred',confirm(await plan(7)),now)
  expect(count()).toBe(saved)
  transfer(7)
  const result=finishIntent(db,admin,group,now)
  expect(result.results[0]).toMatchObject({recipient_no:orders[7].owner.owner_no,mode:'MOCK',status:'SIMULATION_FAILED',
    receipt_id:null,attempted_at:null,error_code:'STALE_TARGET'})
  expect(finishIntent(db,admin,group,now)).toEqual(result)
  expect(count()).toBe(saved+1)
})
test('确认后写入中断可安全重放，预览十分钟后失效',async()=>{
  const before=count()
  const request=confirm(await plan(9,10))
  db.exec("CREATE TRIGGER interruption BEFORE INSERT ON ding_notifications BEGIN SELECT RAISE(ABORT,'interruption'); END")
  try{expect((await post('confirm',request,'resume')).statusCode).toBe(500)}
  finally{db.exec('DROP TRIGGER interruption')}
  expect(count()).toBe(before)
  expect((await post('confirm',request,'resume')).statusCode).toBe(200)
  expect(count()).toBe(before+2)
  const expiring=await plan(11)
  now+=600000
  expect((await post('confirm',confirm(expiring))).statusCode).toBe(409)
  expect((await post('confirm',request,'resume')).statusCode).toBe(200)
  expect(count()).toBe(before+2)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

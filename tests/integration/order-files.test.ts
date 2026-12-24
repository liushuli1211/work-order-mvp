import {beforeEach,afterEach,test,expect} from 'vitest'
import ExcelJS from 'exceljs'
import {randomBytes,randomUUID} from 'node:crypto'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {readRegistry,latestVersion,registerHeaders,type Category} from '../../apps/api/src/db/registry.js'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {mime} from '../../apps/api/src/xlsx.js'
import type {components} from '@orders/contracts'
type M=components['schemas']
let db:ReturnType<typeof openDatabase>
let now=Date.now(),auth='',admin=''
let app:ReturnType<typeof makeServer>
const api='/api/v1'
const url=(c:Category)=>api+'/order-files/'+c+'/'
const get=(p:string)=>app.inject({url:api+p,headers:{authorization:auth}})
const post=(url:string,payload:object,key:string=randomUUID())=>app.inject({method:'POST',url,payload,
  headers:{authorization:auth,'idempotency-key':key,...Buffer.isBuffer(payload)?{'content-type':mime}:{}}})
const preview=(c:Category,data:Buffer)=>post(url(c)+'preview?file_name=orders.xlsx',data)
const confirm=(c:Category,id:string|null,key?:string)=>post(url(c)+'confirm',{preview_id:id,confirm:true},key)
const count=(t:string)=>Number(db.prepare('SELECT count(*) n FROM '+t).get()!.n)
const header=['订单号','订单类型','订单来源','订单状态','业务号码','操作类型','订单环节','商品名称','客户名称','客户经理','客户经理电话',
  '责任客户经理','责任客户经理电话','发起方归属','受理部门','受理工号','开始时间','完成时间','是否跨月','当前处理人工号','当前处理人姓名','用户归属地']
const personal=['流水号','订单号','受理工号','受理工号姓名','环节名称','受理时间','区县','状态','业务附加']
async function bytes(headers:string[],rows:ExcelJS.CellValue[][]){
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('本机验收')
  sheet.addRow(headers)
  for(const r of rows)sheet.addRow(r)
  return Buffer.from(await book.xlsx.writeBuffer())
}
async function sheet(b:Buffer){
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(Uint8Array.from(b).buffer)
  return book.worksheets[0]
}
beforeEach(async()=>{
  db=openDatabase(':memory:')
  now=Date.now()
  app=makeServer(db,{clock:()=>now})
  const password=randomBytes(24).toString('hex')
  admin=await initAdmin(db,password)
  auth='Bearer '+(await app.inject({url:api+'/auth/login',method:'POST',payload:{username:'ADMIN',password}})).json().access_token
})
afterEach(async()=>{await app.close();db.close()})

test('分类与鉴权。公众保留原 32 项，大宗按 22 列原序，登记版本互不影响',async()=>{
  for(const p of ['/bulk-orders','/bulk-orders/invalid','/bulk-orders/invalid/nodes','/order-files/history','/order-files/BULK/template','/bulk-reminders']){
    expect((await app.inject({url:api+p})).statusCode).toBe(401)
  }
  for(const p of ['/bulk-orders','/order-files/SINGLE/preview','/order-files/SINGLE/confirm','/order-files/BULK/export','/bulk-reminders/preview','/bulk-reminders/confirm']){
    expect((await app.inject({method:'POST',url:api+p})).statusCode).toBe(401)
  }
  expect((await get('/field-registry')).json()).toMatchObject({category:'SINGLE',total:32})
  expect((await get('/field-registry?category=unknown')).statusCode).toBe(400)
  expect((await get('/order-files/other/template')).statusCode).toBe(400)
  const bulk=(await get('/field-registry?category=BULK')).json<M['RegistryPage']>()
  expect(bulk.items.map(r=>r.header)).toEqual(header)
  for(const c of ['SINGLE','BULK'] as const){
    const response=await get('/order-files/'+c+'/template')
    const label=c==='SINGLE'?'公众工单':'大宗工单'
    expect(decodeURIComponent(String(response.headers['content-disposition']))).toContain(label+'导入样表.xlsx')
    const s=await sheet(response.rawPayload)
    expect(s.name).toBe(label)
    expect(s.actualRowCount).toBe(1)
    expect(s.getRow(1).actualCellCount).toBe(c==='SINGLE'?20:22)
    expect(s.getColumn(1).numFmt).toBe('@')
    if(c==='BULK')expect(s.getRow(1).values).toEqual([undefined,...header])
  }
  expect((await get('/bulk-orders')).json()).toMatchObject({category:'BULK',total:0,items:[]})
  expect((await post(api+'/bulk-orders',{registry_version:'1',fields:{serial_no:'foreign'}})).statusCode).toBe(400)
  expect(count('employees')).toBe(0)
})

test('大宗同号按当前处理人工号分组。缺失不合并、两种电话保留、无公众工单分配、禁止从公众接口催办、筛选导出全部行',async()=>{
  const item=['0000123456789012345678','测试类型','导入源','处理中','00001234567','变更','核实','商品甲','虚拟客户甲','甲经理',
    '00011112222','乙经理','00033334444','发起甲','部门甲','00001',new Date('2026-12-01T03:04:05Z'),null,'原值','00007','甲员工','区域甲']
  const rows=[item,[...item],[...item],[...item],[...item]]
  rows[1][6]='回单';rows[1][15]='00002'
  rows[2][19]='00008';rows[2][20]='乙员工';rows[2][21]='区域乙'
  rows[3][19]=null;rows[4][19]=null
  const file=await bytes(header,rows)
  expect((await preview('SINGLE',file)).statusCode).toBe(400)
  const p=(await preview('BULK',file)).json<M['OrderFilePreview']>()
  expect(p).toMatchObject({category:'BULK',row_count:5,group_count:4,missing_person:2,multi_person:1,invalid:0})
  expect(count('bulk_order_records')).toBe(0)
  expect((await confirm('SINGLE',p.preview_id)).statusCode).toBe(409)
  const key=randomUUID(),success=await confirm('BULK',p.preview_id,key)
  expect(success.statusCode).toBe(200)
  expect((await confirm('BULK',p.preview_id,key)).json()).toEqual(success.json())
  expect((await preview('BULK',file)).json().duplicate).toEqual(success.json())
  expect(count('bulk_order_records')).toBe(5)
  const page=(await get('/bulk-orders')).json<M['BulkPage']>()
  expect(page.summary).toMatchObject({groups:4,handlers:2,departments:1,locations:2})
  expect(page.items[0].group_id).toBe(page.items[1].group_id)
  expect(page.items[0].group_id).not.toBe(page.items[2].group_id)
  expect(page.items[3].group_id).not.toBe(page.items[4].group_id)
  expect(page.items[0].group_rows).toBe(2)
  expect(JSON.stringify(page)).not.toContain('00011112222')
  expect(JSON.stringify(page)).not.toContain('00033334444')
  const id=page.items[0].record_id
  const detail=await get('/bulk-orders/'+id)
  expect(detail.json().fields).toMatchObject({manager_phone:'00011112222',account_manager_phone:'00033334444',
    current_handler_no:'00007',start_time_raw:'2026-12-01 03:04:05',cross_month_raw:'原值'})
  expect((await get('/bulk-orders?group_id='+page.items[0].group_id)).json().total).toBe(2)
  expect((await get('/work-orders/'+id)).statusCode).toBe(404)
  expect((await post(api+'/notifications/preview',{work_order_ids:[id],message:'请办理'})).statusCode).toBe(404)
  expect(count('employees')).toBe(0)
  expect(count('ding_notifications')).toBe(0)
  expect((await get('/overview')).json()).toMatchObject({total:0,bulk_record_count:5})
  const result=await post(url('BULK')+'export',{filters:{user_location:'区域甲',snapshot:page.snapshot}})
  const out=await sheet(result.rawPayload)
  expect(out.actualRowCount).toBe(5)
  expect(out.getRow(1).values).toEqual([undefined,...header])
  expect(out.getCell('A2').value).toBe(item[0])
  expect(out.getCell('M2').value).toBe(item[12])
  expect(out.getCell('T2').value).toBe('00007')
})

test('大宗订单先归单再筛选分页。查看节点和导出保留其他处理人、原始时间及历史批次',async()=>{
  const load=async(rows:string[][])=>{
    const file=await bytes(['订单号','订单环节','订单状态','当前处理人工号','当前处理人姓名','开始时间','完成时间','责任客户经理电话'],rows)
    const p=(await preview('BULK',file)).json()
    expect((await confirm('BULK',p.preview_id)).statusCode).toBe(200)
  }
  const time='2026-12-23 07:38:00'
  await load([['001','资源核查','待处理','007','甲',time,'','00000001234'],['001','方案确认','处理中','007','甲',time,''],
    ['001','另一处理人','处理中','008','乙','不可识别','原文'],['002','旧','原状态','009','丙','2026/12/22 15:30'],
    ['002','新','新状态','009','丙','2026-12-22 16:00'],['003','第一行','原码'],['003','第二行','原码']])
  const path='/bulk-orders?view=ORDERS'
  const first=(await get(path)).json<M['BulkPage']>()
  expect(first.total).toBe(3)
  expect(first.summary).toMatchObject({nodes:7,handlers:3})
  expect(first.items.map(o=>o.fields.order_stage)).toEqual(['资源核查','新','第一行'])
  expect(first.items[0]).toMatchObject({node_count:3,handler_count:2,fields:{order_status:'待处理'}})
  expect(first.by_status.reduce((a,b)=>a+b.count,0)).toBe(3)
  expect((await get('/overview')).json()).toMatchObject({bulk_order_count:3,bulk_record_count:7})
  expect((await get(path+'&order_stage='+encodeURIComponent('方案确认'))).json().total).toBe(0)
  expect((await get(path+'&search=008')).json().items[0].fields.order_stage).toBe('资源核查')
  expect((await get(path+'&page_size=1&page=2')).json().items[0].fields.order_no).toBe('002')
  const details='/bulk-orders/'+first.items[0].record_id+'/nodes'
  const older=(await get(details+'?page_size=1&page=3')).json<M['BulkNodePage']>()
  expect(older).toMatchObject({total:3,items:[{row_number:4,fields:{current_handler_no:'008',start_time_raw:'不可识别',finish_time_raw:'原文'}}]})
  expect((await get(details)).json().items[0].fields.account_manager_phone).toBe('**** 1234')
  now+=1000
  await load([['001','改派','新状态','011','丁','2026-01-01','']])
  expect((await get(details+'?snapshot='+first.snapshot)).statusCode).toBe(409)
  const current=(await get(path+'&search=001')).json<M['BulkPage']>()
  expect(current).toMatchObject({total:1,items:[{node_count:4,handler_count:1,fields:{order_status:'新状态',order_stage:'改派'}}]})
  expect((await get(path+'&search=008')).json().total).toBe(0)
  expect((await get(details)).json<M['BulkNodePage']>().items.map(r=>r.fields.order_stage)).toEqual(['改派','资源核查','方案确认','另一处理人'])
  expect((await get(path+'&group_id='+first.items[0].group_id)).json().items[0].fields.order_stage).toBe('改派')
  expect((await get('/bulk-orders?view=invalid')).statusCode).toBe(400)
  const response=await post(url('BULK')+'export',{filters:{view:'ORDERS',order_stage:'改派',snapshot:current.snapshot}})
  const result=await sheet(response.rawPayload)
  expect(result.actualRowCount).toBe(5)
  expect([2,3,4,5].map(i=>result.getCell('G'+i).value)).toEqual(['改派','资源核查','方案确认','另一处理人'])
  expect(count('bulk_order_records')).toBe(8)
})

test('大宗按最新批次确定人员。三种对象、跨行去重、多订单合并、跨人隔离和离线记录',async()=>{
  const directory=async(no:string,name:string)=>post(api+'/employee-mappings',{employee_no:no,name,ding_user_id:'MOCK-'+no,confirm:true})
  for(const [no,name] of [['01','当前甲'],['02','当前乙'],['03','受理甲'],['04','经理甲']])expect((await directory(no,name)).statusCode).toBeLessThan(300)
  const load=async(rows:string[][])=>{
    const file=await bytes(['订单号','当前处理人工号','当前处理人姓名','受理工号','责任客户经理','订单环节'],rows)
    const p=(await preview('BULK',file)).json()
    expect((await confirm('BULK',p.preview_id)).statusCode).toBe(200)
    return (await get('/bulk-orders')).json<M['BulkPage']>()
  }
  const before=await load([['A','01','当前甲','03','经理甲','历史'],['Z','01','当前甲','03','经理甲','核对']])
  const old=before.items[0].record_id
  now+=1000
  const current=await load([['A','02','当前乙','03','经理甲','最新'],['B','01','当前甲','03','经理甲','初审'],
    ['B','01','当前甲','03','经理甲','复审'],['B','02','当前乙','03','经理甲','审核'],
    ['C','','','03','未登记','审核'],['D','02','其他名','03','经理甲','审核']])
  const ids=current.items.map(o=>o.record_id)
  const base=api+'/bulk-reminders'
  const select=(record_ids:string[],recipient_role='HANDLER',scope='SELECTED')=>post(base+'/preview',{record_ids,snapshot:current.snapshot,recipient_role,scope})
  const plan=async(...args:Parameters<typeof select>)=>(await select(...args)).json<M['BulkReminderPreview']>()
  const submit=(p:M['BulkReminderPreview'],ack=false,key?:string)=>post(base+'/confirm',{preview_id:p.preview_id,confirm:true,
    message:'请尽快办理。',acknowledge_repeats:ack},key)
  expect((await select([ids[1]],'OTHER')).statusCode).toBe(400)
  expect((await select([ids[1],ids[1]])).statusCode).toBe(400)
  expect((await plan([old])).issues[0].reason).toContain('更新批次')
  const mixed=await plan([old,ids[0]])
  expect(mixed).toMatchObject({order_count:1,historical_count:1,recipients:[{recipient_no:'02'}],issues:[]})
  expect(mixed.preview_id).toBeTruthy()
  const blocked=await plan([ids[4],ids[5]])
  expect(blocked.preview_id).toBeNull()
  expect(blocked.issues.map(i=>i.reason)).toEqual(['当前处理人工号缺失或无效','当前处理人姓名与工号不一致'])
  expect((await plan([ids[4]],'ACCOUNT_MANAGER')).issues[0].reason).toContain('未匹配')
  const all=await plan([ids[1]],'HANDLER','EMPLOYEE')
  expect(all.recipients[0].orders.map(o=>o.order_no).sort()).toEqual(['B','Z'])
  const chosen=await plan(ids.slice(0,4))
  const fromOrder=await post(base+'/preview',{selection_unit:'ORDER',snapshot:current.snapshot,record_ids:[ids[1]],recipient_role:'HANDLER',scope:'SELECTED'})
  const byOrder=fromOrder.json<M['BulkReminderPreview']>()
  expect(byOrder.recipients.map(r=>[r.recipient_no,r.orders.length])).toEqual([['01',1],['02',1]])
  expect(byOrder.issues).toHaveLength(0)
  expect(chosen).toMatchObject({order_count:3,mode:'MOCK',recipients:[{recipient_no:'02'},{recipient_no:'01'}]})
  expect(chosen.recipients[0].orders.map(o=>o.order_no)).toEqual(['A','B'])
  expect(JSON.stringify(chosen)).not.toContain('MOCK-')
  const agents=await plan(ids.slice(0,5),'ACCEPTOR')
  expect(agents).toMatchObject({order_count:3,recipients:[{recipient_no:'03',recipient_name:'受理甲'}]})
  const managers=await plan(ids.slice(0,4),'ACCOUNT_MANAGER')
  expect(managers).toMatchObject({order_count:2,recipients:[{recipient_no:'04',recipient_name:'经理甲'}]})
  const key=randomUUID()
  const done=await submit(chosen,false,key)
  expect(done.statusCode).toBe(200)
  expect(done.json()).toMatchObject({order_count:3,message_count:2,mode:'MOCK',status:'SIMULATED',receipt_id:null})
  expect((await submit(chosen,false,key)).json()).toEqual(done.json())
  expect((await submit(all)).statusCode).toBe(409)
  const again=await plan([ids[1],ids[2]])
  expect(again.repeat_count).toBe(1)
  expect((await submit(again)).statusCode).toBe(400)
  expect((await submit(again,true)).statusCode).toBe(200)
  expect((await submit(managers)).json()).toMatchObject({order_count:2,message_count:1})
  expect((await get('/bulk-reminders?search=04')).json()).toMatchObject({total:1,items:[{recipient_role:'ACCOUNT_MANAGER',recipient_no:'04'}]})
  const managerId=(await get('/bulk-reminders?search=04')).json().items[0].message_id
  const card='/reminder-cards/BULK/'+managerId
  expect((await get(card)).json()).toMatchObject({category:'BULK',order_count:2,recipient_name:'经理甲',recipient_role:'责任客户经理',legacy:false})
  const lines=(await get(card)).json().lines
  expect(lines.map((line:{number:string})=>line.number)).toEqual(['A','B'])
  expect(JSON.stringify(lines)).not.toContain('当前乙')
  const managerSheet=await sheet((await get(card+'/file')).rawPayload)
  expect(managerSheet.getCell('A4').value).toBe('2 张')
  expect(managerSheet.getCell('E4').value).toBe('经理甲')
  expect([7,8].map(i=>managerSheet.getCell('A'+i).text)).toEqual(['A','B'])
  expect(JSON.stringify(managerSheet.getSheetValues())).not.toContain('当前乙')
  expect((await get(card.replace('BULK','SINGLE'))).statusCode).toBe(404)
  expect((await get('/bulk-reminders?record_id='+ids[2])).json().total).toBe(4)
  expect(count('bulk_reminder_messages')).toBe(4)
  expect(count('ding_notifications')).toBe(0)
  expect(count('work_orders')).toBe(0)
  const valid=await plan([ids[0]],'ACCOUNT_MANAGER')
  await directory('05','经理甲')
  expect((await submit(valid,true)).statusCode).toBe(409)
  expect((await plan([ids[1]],'ACCOUNT_MANAGER')).issues[0].reason).toContain('重名')
  expect((await get(card)).json().order_count).toBe(2)
  db.exec("UPDATE employee_ding_identities SET ended_at='2027-01-01T00:00:00Z' WHERE ding_user_id='MOCK-03'")
  expect((await submit(agents)).statusCode).toBe(409)
  expect((await plan([ids[0]],'ACCEPTOR')).issues[0].reason).toContain('未配置员工 ID')
  expect(count('bulk_reminder_messages')).toBe(4)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

test('公众订单仅状态变化时保留原订单和流水，汇总与字段历史按一张订单统计',async()=>{
  const initial=await bytes(['订单号','流水号','受理工号','受理工号姓名','状态'],[['00012','F9','008','甲','X']])
  const first=(await preview('SINGLE',initial)).json()
  expect((await confirm('SINGLE',first.preview_id)).statusCode).toBe(200)
  const order=(await get('/work-orders')).json().items[0]
  now+=1000
  const later=await bytes(['订单号','受理工号','状态'],[['00012','008','Y']])
  const next=(await preview('SINGLE',later)).json()
  expect((await confirm('SINGLE',next.preview_id)).statusCode).toBe(200)
  expect((await get('/overview')).json()).toMatchObject({total:1,changed_orders:1,status_changed_orders:1,by_status:[{value:'Y',count:1}]})
  expect((await get('/work-orders')).json().items[0]).toMatchObject({work_order_id:order.work_order_id,version:2,
    stage_record_count:2,fields:{status_code:'Y',serial_no:'F9',order_no:'00012'}})
  expect((await get('/work-orders/'+order.work_order_id+'/changes')).json()).toMatchObject({total:1,items:[{field:'status_code',before:'X',after:'Y'}]})
  expect(count('work_order_assignments')).toBe(1)
})

test('公众按订单号归单，环节全保留，扩展字段与原始时间可回读。同批不重放，跨文件不覆盖',async()=>{
  const rows=[['0011','123','00001','虚拟甲','核验','2026-12-01 10:02:04','区县甲','B','甲'],
    ['0011','123','00001','虚拟甲','处理','2026-12-01 10:05:04','区县甲','A','乙'],
    ['0011','124','00002','虚拟乙','处理','2026-12-01 11:00:00','区县乙','B','丙']]
  const file=await bytes(personal,rows)
  expect((await preview('BULK',file)).statusCode).toBe(400)
  const p=(await preview('SINGLE',file)).json<M['OrderFilePreview']>()
  expect(p).toMatchObject({row_count:3,group_count:2,invalid:0,multi_person:0,new_headers:['业务附加']})
  expect(latestVersion(db)).toBe(1)
  const key=randomUUID(),res=await confirm('SINGLE',p.preview_id,key)
  expect(res.statusCode).toBe(200)
  expect((await confirm('SINGLE',p.preview_id,key)).json()).toEqual(res.json())
  expect((await preview('SINGLE',file)).json().duplicate.batch_id).toBe(res.json().batch_id)
  expect(latestVersion(db)).toBe(2)
  expect(latestVersion(db,'BULK')).toBe(1)
  expect(readRegistry(db,2,1,100)!.items[32].header).toBe('业务附加')
  expect(count('work_orders')).toBe(2)
  expect(count('work_order_import_rows')).toBe(3)
  expect(count('work_order_stages')).toBe(3)
  expect(count('employees')).toBe(2)
  const result=(await get('/work-orders?owner=00001')).json<M['WorkOrderPage']>()
  expect(result.items[0]).toMatchObject({stage_record_count:2,category:'SINGLE',owner:{owner_no:'00001'},fields:{serial_no:'0011',stage_name:null}})
  const out=await sheet((await post(url('SINGLE')+'export',{filters:{owner:'00001',snapshot:result.snapshot}})).rawPayload)
  expect(out.actualRowCount).toBe(3)
  expect(out.getCell('I2').value).toBe(rows[0][5])
  expect(out.getCell('P2').value).toBe('核验')
  expect(out.getCell('P3').value).toBe('处理')
  expect(out.getCell('U2').value).toBe('甲')
  const collision=await preview('SINGLE',await bytes(personal,[rows[0],['0055','123','00002','虚拟乙']]))
  expect(collision.json()).toMatchObject({preview_id:null,invalid:2,group_count:1,multi_person:1})
  expect((await get('/order-files/history')).json().items).toHaveLength(1)
  expect((await get('/order-files/history?category=BULK')).json().items).toHaveLength(0)
  expect((await get('/overview')).json()).toMatchObject({total:2,bulk_record_count:0})
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

test('一张公众订单对应多条流水。跨批次追加环节、转交和回滚，历史流水号可查询',async()=>{
  const upload=async(rows:string[][])=>(await preview('SINGLE',await bytes(personal,rows))).json<M['OrderFilePreview']>()
  const first=await upload([['F1','0001','01','甲','受理','','金水区'],['F2','0001','01','甲','核验'],['F2','0001','01','甲','核验']])
  expect(first).toMatchObject({group_count:1,invalid:0})
  expect((await confirm('SINGLE',first.preview_id)).statusCode).toBe(200)
  const o=(await get('/work-orders?serial_no=F1')).json<M['WorkOrderPage']>().items[0]
  expect(o).toMatchObject({version:1,serial_numbers:['F2','F1'],stage_record_count:3,fields:{order_no:'0001',district:'金水区'}})
  expect((await get('/work-orders?serial_no=F1&stage_name='+encodeURIComponent('核验'))).json().total).toBe(0)
  const next=await upload([['F3','0001','02','乙','转派']])
  const stale=await upload([['F4','0001','01','甲','核验']])
  expect(next.items[0].note).toContain('责任人由 01 变更为 02')
  db.exec("CREATE TRIGGER stop BEFORE INSERT ON work_order_stages BEGIN SELECT RAISE(ABORT,'interrupted'); END")
  expect((await confirm('SINGLE',next.preview_id)).statusCode).toBe(500)
  expect(count('work_order_assignments')).toBe(1)
  expect((await get('/work-orders/'+o.work_order_id)).json()).toEqual(o)
  db.exec('DROP TRIGGER stop')
  expect((await confirm('SINGLE',next.preview_id)).statusCode).toBe(200)
  expect((await confirm('SINGLE',stale.preview_id)).statusCode).toBe(409)
  expect(count('work_orders')).toBe(1)
  const id='/work-orders/'+o.work_order_id
  expect((await get(id)).json()).toMatchObject({version:2,owner:{owner_no:'02'},serial_numbers:['F3','F2','F1'],
    latest_stage:{stage_name:'转派'},stage_record_count:4,fields:{district:'金水区'}})
  expect((await get(id+'/assignments')).json().items).toMatchObject([{owner_no:'02',is_current:true},{owner_no:'01',is_current:false}])
  expect((await get(id+'/changes')).json().items).toContainEqual(expect.objectContaining({field:'handler_no',before:'01',after:'02'}))
  const same=await upload([['','0001','02','','回单']])
  expect((await confirm('SINGLE',same.preview_id)).statusCode).toBe(200)
  expect(count('work_order_assignments')).toBe(2)
  expect((await get('/work-orders?serial_no=F2')).json()).toMatchObject({total:1,items:[{stage_record_count:5,owner:{owner_no:'02'}}]})
  const out=await sheet((await post(url('SINGLE')+'export',{filters:{serial_no:'F1'}})).rawPayload)
  expect(out.actualRowCount).toBe(6)
  expect(out.getCell('A1').text).toBe('订单号')
  expect(out.getCell('B1').text).toBe('流水号')
  expect((await upload([['F5','0***','01','甲']])).invalid).toBe(1)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

test('校验非法表头、公式、编号精度、隐藏数据和姓名冲突。事务回滚后可重试，失效预览禁止提交',async()=>{
  const base=['订单号','受理工号','受理工号姓名']
  for(const bad of [[...base,'订单号'],[...base,'钉钉 UserID'],['订单号']])
    expect((await preview('SINGLE',await bytes(bad,[['A','B','C']]))).statusCode).toBe(400)
  const hidden=new ExcelJS.Workbook(),tab=hidden.addWorksheet('隐藏内容')
  tab.addRow(base)
  tab.addRow(['X','001','甲']).hidden=true
  const invalid=await preview('SINGLE',Buffer.from(await hidden.xlsx.writeBuffer()))
  expect(invalid.json()).toMatchObject({invalid:1,preview_id:null})
  tab.getRow(2).hidden=false
  tab.getColumn(2).hidden=true
  expect((await preview('SINGLE',Buffer.from(await hidden.xlsx.writeBuffer()))).statusCode).toBe(400)
  expect((await preview('SINGLE',await bytes(base,[['A','0**1','甲']]))).json()).toMatchObject({invalid:1,preview_id:null})
  db.prepare('INSERT INTO employees VALUES(?,?,?)').run('e','00001','原姓名')
  const errors=await preview('SINGLE',await bytes(base,[[1234567890123456,'0001','乙'],['x','00001','甲'],['y',{formula:'1+2'},'丙']]))
  expect(errors.json()).toMatchObject({preview_id:null,invalid:3})
  const file=await bytes([...base,'新扩展'],[['甲号','00099','验收','值']])
  const id=async()=>(await preview('SINGLE',file)).json().preview_id
  const expired=await id()
  now+=601000
  expect((await confirm('SINGLE',expired)).statusCode).toBe(409)
  const outdated=await id()
  registerHeaders(db,['新增登记'],admin)
  expect((await confirm('SINGLE',outdated)).statusCode).toBe(409)
  const current=await id()
  db.exec("CREATE TRIGGER stop BEFORE INSERT ON work_order_stages BEGIN SELECT RAISE(ABORT,'interrupted'); END")
  const prior=count('order_file_batches')
  expect((await confirm('SINGLE',current)).statusCode).toBe(500)
  expect(count('order_file_batches')).toBe(prior)
  expect(count('employees')).toBe(1)
  expect(latestVersion(db)).toBe(2)
  db.exec('DROP TRIGGER stop')
  expect((await confirm('SINGLE',current)).statusCode).toBe(200)
  expect(latestVersion(db)).toBe(3)
  expect(db.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok')
})

test('大宗按批次留痕，数字格式补零，脱敏编号不拼组，当前处理人不从受理工号或姓名推断',async()=>{
  const book=new ExcelJS.Workbook(),tab=book.addWorksheet('本地验收')
  tab.addRow(['订单号','受理工号','当前处理人工号','当前处理人姓名','业务补充'])
  tab.addRow(['A','011',17,'甲','原值']).getCell(3).numFmt='00000'
  tab.addRow(['A','012','00017','甲','追加环节'])
  tab.addRow(['A','011','17','甲','编号不同'])
  tab.addRow(['A','012','0**17','甲','脱敏一'])
  tab.addRow(['A','012','0**17','甲','脱敏二'])
  const first=await preview('BULK',Buffer.from(await book.xlsx.writeBuffer()))
  expect(first.json()).toMatchObject({row_count:5,group_count:4,invalid:0,numeric_ids:1,new_headers:['业务补充']})
  expect((await confirm('BULK',first.json().preview_id)).statusCode).toBe(200)
  const page=(await get('/bulk-orders')).json<M['BulkPage']>()
  expect(page.summary).toMatchObject({groups:4,handlers:2})
  expect(page.items[0].fields).toMatchObject({extension_23:'原值',current_handler_no:'00017'})
  expect(page.items[0].group_id).toBe(page.items[1].group_id)
  expect(page.items[2].group_id).not.toBe(page.items[1].group_id)
  expect(page.items[3].group_id).not.toBe(page.items[4].group_id)
  expect(latestVersion(db,'BULK')).toBe(2)
  expect(latestVersion(db)).toBe(1)
  const changed=await preview('BULK',await bytes(['订单号','当前处理人工号'],[['A','00017']]))
  expect((await confirm('BULK',changed.json().preview_id)).statusCode).toBe(200)
  expect((await get('/bulk-orders')).json()).toMatchObject({total:6,summary:{groups:5}})
  expect((await get('/bulk-orders?snapshot='+page.snapshot)).statusCode).toBe(409)
  expect((await post(url('BULK')+'export',{filters:{snapshot:page.snapshot}})).statusCode).toBe(409)
  expect((await get('/order-files/history?category=BULK')).json().items).toHaveLength(2)
  expect(count('employees')).toBe(0)
  expect((await get('/overview')).json()).toMatchObject({total:0,bulk_record_count:6})
})

test('补录大宗保持独立，重试不重复，未填写分布可下钻，导出覆盖所有分页',async()=>{
  const manual={registry_version:'1',fields:{order_no:'MANUAL-1',current_handler_no:'00012'}}
  const key=randomUUID()
  const uri=api+'/bulk-orders'
  expect((await post(uri,{...manual,fields:{acceptor_no:'00001'}})).statusCode).toBe(400)
  const first=await post(uri,manual,key)
  expect(first.statusCode).toBe(200)
  expect((await post(uri,manual,key)).json()).toEqual(first.json())
  expect((await post(uri,{...manual,fields:{order_no:'MANUAL-2'}},key)).statusCode).toBe(409)
  const full=await preview('BULK',await bytes(['订单号','当前处理人工号','用户归属地'],
    Array.from({length:205},(_,i)=>['Z-'+i,'00012',i?'区域':'未填写'])))
  expect((await confirm('BULK',full.json().preview_id)).statusCode).toBe(200)
  const missing=(await get('/bulk-orders?missing=user_location')).json()
  expect(missing).toMatchObject({total:1,items:[{origin:'MANUAL'}],by_location:[{value:null,count:1}]})
  expect((await get('/bulk-orders?missing=unknown')).statusCode).toBe(400)
  const excel=await sheet((await post(url('BULK')+'export',{filters:{user_location:'区域'}})).rawPayload)
  expect(excel.actualRowCount).toBe(205)
  expect(excel.getCell('A205').value).toBe('Z-204')
  expect(count('work_orders')).toBe(0)
  expect(count('work_order_assignments')).toBe(0)
})

test('公众两列即可匹配已有员工。姓名可来自同表后续行，匹配不改写空白原值和缺列历史',async()=>{
  db.prepare('INSERT INTO employees VALUES(?,?,?)').run('existing','00008','已登记员工')
  const file=await bytes(['订单号','受理工号'],[['S1','00008']])
  const p=(await preview('SINGLE',file)).json<M['OrderFilePreview']>()
  expect(p.invalid).toBe(0)
  expect(p.items[0].note).toContain('已登记员工')
  expect((await confirm('SINGLE',p.preview_id)).statusCode).toBe(200)
  const item=(await get('/work-orders?order_no=S1')).json<M['WorkOrderPage']>().items[0]
  expect(item.owner).toMatchObject({owner_no:'00008',owner_name:'已登记员工'})
  const row=(await get('/work-orders/'+item.work_order_id+'/stages')).json<M['StagePage']>().items[0]
  expect(row.present_fields).toEqual(['order_no','handler_no'])
  expect(row.fields.handler_name).toBeNull()
  const later=await bytes(['受理工号','订单号','受理工号姓名','环节名称','受理时间','年份','受理渠道编码'],[
    ['00999','S2',null,'接单','  ','  ','  '],['00999','S2','核验员','派单'],['00999','S3','   ']
  ])
  const next=(await preview('SINGLE',later)).json<M['OrderFilePreview']>()
  expect(next).toMatchObject({row_count:3,group_count:2,invalid:0})
  expect(next.items[0].note).toContain('核验员')
  expect((await confirm('SINGLE',next.preview_id)).statusCode).toBe(200)
  const items=(await get('/work-orders?owner=00999')).json<M['WorkOrderPage']>().items
  expect(items.map(o=>o.owner.owner_name)).toEqual(['核验员','核验员'])
  expect(count('employees')).toBe(2)
  const out=await sheet((await post(url('SINGLE')+'export',{filters:{order_no:'S2'}})).rawPayload)
  expect(out.getCell('M2').value).toBeNull()
  expect(out.getCell('M3').value).toBe('核验员')
  expect(latestVersion(db)).toBe(1)
})

test('按原表行号报告缺失和冲突，不猜工号。确认前员工姓名有变则拒绝写入',async()=>{
  db.prepare('INSERT INTO employees VALUES(?,?,?)').run('known','00008','甲')
  const basic=['订单号','受理工号','受理工号姓名']
  const missing=await preview('SINGLE',await bytes(['受理工号'],[['00008']]))
  expect(missing.statusCode).toBe(400)
  expect(missing.json().message).toContain('第 1 行表头缺少「订单号」')
  const bad=await preview('SINGLE',await bytes(basic,[
    ['W0','00008'],[],[null,'00008'],['W2','  ','甲'],['W3','8'],['W4','002','乙'],['W5','002','丙'],['W6','002']
  ]))
  expect(bad.json()).toMatchObject({invalid:6,preview_id:null,items:[
    {row:2,issue:null},{row:4,issue:'缺订单号'},{row:5,issue:'缺受理工号'},
    {row:6,issue:expect.stringContaining('未匹配到姓名')},...[7,8,9].map(row=>({row,issue:'受理工号对应姓名冲突'}))
  ]})
  const ok=await preview('SINGLE',await bytes(basic,[['W7','00008']]))
  db.prepare("UPDATE employees SET name='已变更' WHERE employee_no='00008'").run()
  expect((await confirm('SINGLE',ok.json().preview_id)).statusCode).toBe(409)
  expect(count('work_orders')).toBe(0)
  expect(count('order_file_batches')).toBe(0)
})

test('大宗只需订单号，未提供当前处理人工号列的同号记录分别保留，空订单号定位原行',async()=>{
  const base=['订单号']
  const bad=(await preview('BULK',await bytes([...base,'订单环节'],[['A'],[],[null,'核对']]))).json()
  expect(bad).toMatchObject({invalid:1,preview_id:null,items:[{row:2},{row:4,issue:'缺订单号'}]})
  const file=await bytes(base,[['0001'],['0001']])
  const p=(await preview('BULK',file)).json()
  expect(p).toMatchObject({row_count:2,group_count:2,invalid:0,missing_person:2})
  expect((await confirm('BULK',p.preview_id)).statusCode).toBe(200)
  expect((await get('/bulk-orders')).json()).toMatchObject({total:2,summary:{groups:2,handlers:0}})
  expect((await preview('BULK',file)).json().duplicate).toBeTruthy()
  expect(count('employees')).toBe(0)
  expect(count('ding_notifications')).toBe(0)
})

test('最近环节取最后一条非空名称，受理及创建时间不作环节时间，详情和分页历史一致',async()=>{
  const headers=['订单号','受理工号','受理工号姓名','环节名称','受理时间','工单创建时间']
  const data=await bytes(headers,[
    ['W01','0001','甲','核实','2026-12-22 17:00','2026-12-22 16:00'],
    ['W03','0002','乙','配单','2026-12-22 18:00','2026-12-22 17:00'],
    ['W01','0001','甲','处理','2026-12-21 11:00','2026-12-21 10:00'],
    ['W01','0001','甲',null,null,null],
    ['W02','0002','乙',null,null,null]
  ])
  const p=(await preview('SINGLE',data)).json()
  expect((await confirm('SINGLE',p.preview_id)).statusCode).toBe(200)
  const result=await get('/work-orders?owner=0001')
  const item=result.json<M['WorkOrderPage']>().items[0]
  expect(item.latest_stage?.stage_name).toBe('处理')
  expect(item.fields.stage_name).toBeNull()
  expect(item.ambiguous_fields).toContain('stage_name')
  const path='/work-orders/'+item.work_order_id
  expect((await get(path)).json().latest_stage).toEqual(item.latest_stage)
  const history=(await get(path+'/stages')).json<M['StagePage']>()
  expect(history.items.map(r=>r.source.row_number)).toEqual([5,4,2])
  expect(history.items[1].stage_record_id).toBe(item.latest_stage?.stage_record_id)
  expect((await get(path+'/stages?page_size=1&page=2')).json().items[0]).toEqual(history.items[1])
  expect((await get('/work-orders?owner=0002&order_no=W03')).json().items[0].latest_stage.stage_name).toBe('配单')
  expect((await get('/work-orders?order_no=W02')).json().items[0].latest_stage).toBeNull()
})

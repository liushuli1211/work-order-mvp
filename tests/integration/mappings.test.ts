import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomBytes,randomUUID} from 'node:crypto'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import {openDatabase,migrate} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import {mime} from '../../apps/api/src/mappings/workbook.js'
import type {components} from '@orders/contracts'

type M=components['schemas']
const db=openDatabase(':memory:')
let now=Date.now(),auth=''
const api=makeServer(db,{clock:()=>now})
const root='/api/v1/employee-mappings'
const count=(table:string)=>Number(db.prepare('SELECT count(*) AS n FROM '+table).get()!.n)
const get=(path='')=>api.inject({url:root+path,headers:{authorization:auth}})
const send=(url:string,payload:object,method:'POST'|'PUT'|'DELETE'='POST',key:string=randomUUID())=>
  api.inject({method,url,payload,headers:{authorization:auth,'idempotency-key':key}})
const post=(payload:object,key?:string)=>send(root,payload,'POST',key)
const header=['员工工号','员工姓名','钉钉 UserID','所属区县','备注']
async function workbook(rows:ExcelJS.CellValue[][],labels=header){
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('映射')
  sheet.addRow(labels)
  for(const row of rows)sheet.addRow(row)
  return Buffer.from(await book.xlsx.writeBuffer())
}
const preview=(payload:Buffer)=>api.inject({url:root+'/import/preview',method:'POST',payload,headers:{authorization:auth,'content-type':mime}})
const confirm=(preview_id:string|null,key?:string)=>send(root+'/import/confirm',{confirm:true,preview_id},'POST',key)
const find=async(no:string)=>(await get('?search='+no)).json<M['MappingPage']>().items[0]
const edit=(row:M['MappingItem'],id:string)=>send('/api/v1/employees/'+row.employee_id+'/ding-identity',
  {enterprise_id:row.enterprise_id,ding_user_id:id,expected_version:row.version,confirm:true},'PUT')
const remove=(id:string)=>send(root+'/'+id,{confirm:true},'DELETE')
beforeAll(async()=>{
  const password=randomBytes(20).toString('hex')
  await initAdmin(db,password)
  insertLocalOrders(db,new Date(now))
  auth='Bearer '+(await api.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password}})).json().access_token
})
afterAll(async()=>{await api.close();db.close()})

test('映射接口仅 ADMIN 可访问，模拟标记、分页与筛选分开统计',async()=>{
  for(const [method,path] of [['GET',''],['GET','/export'],['GET','/template'],['GET','/id/history'],
    ['POST',''],['POST','/import/preview'],['POST','/import/confirm'],['DELETE','/id']] as const)
    expect((await api.inject({method,url:root+path})).statusCode).toBe(401)
  expect((await api.inject({method:'PUT',url:'/api/v1/employees/x/ding-identity'})).statusCode).toBe(401)
  expect((await api.inject({method:'POST',url:root,headers:{authorization:auth},payload:{}})).statusCode).toBe(400)
  for(const q of ['?state=any','?page=0','?page_size=201','?unexpected=1','/export?page=1'])
    expect((await get(q)).statusCode).toBe(400)
  const list=(await get('?page=2&page_size=8')).json<M['MappingPage']>()
  expect(list.summary).toEqual({total:16,mapped:16,missing:0,simulated:16,conflict:0})
  expect(list.items[0]).toMatchObject({employee_no:'009009',ding_user_id:'MOCK-009009',state:'mapped',simulated:true})
  expect((await get('?search=MOCK-009009')).json().total).toBe(1)
  expect((await get('?state=missing')).json().total).toBe(0)
  expect((await get('?state=mapped')).json().items.reduce((n:number,r:M['MappingItem'])=>n+r.order_count,0)).toBe(168)
})

test('单条增删改查、跨版本并发保护、逻辑删除与重启不补种。保留员工、原始责任人和模拟记录',async()=>{
  const row=await find('009001')
  const order=String(db.prepare('SELECT work_order_id FROM work_order_assignments WHERE employee_id=? AND active=1').get(row.employee_id)!.work_order_id)
  const prepare=async()=>(await send('/api/v1/notifications/preview',{work_order_ids:[order],message:'请反馈进度'})).json<M['ReminderPreview']>()
  const remind=(p:M['ReminderPreview'])=>send('/api/v1/notifications/confirm',{preview_id:p.preview_id,preview_version:p.preview_version,confirm:true})
  const original=await prepare()
  expect((await edit(row,'MOCK-009002')).statusCode).toBe(409)
  const updated=await edit(row,'MOCK-edited')
  expect(updated.json()).toMatchObject({verified:false,version:2})
  expect((await edit(row,'MOCK-stale')).statusCode).toBe(409)
  expect((await remind(original)).statusCode).toBe(409)
  expect((await remove(row.mapping_id!)).statusCode).toBe(409)
  const fresh=await prepare()
  expect(JSON.stringify(fresh)).not.toContain('MOCK-edited')
  expect((await remind(fresh)).json().results[0]).toMatchObject({mode:'MOCK',status:'SIMULATED',mapping_version:null,receipt_id:null})
  const pending=await prepare()
  expect((await remove(updated.json().mapping_id)).statusCode).toBe(200)
  expect((await remind(pending)).statusCode).toBe(409)
  migrate(db)
  expect(insertLocalOrders(db)).toBe(0)
  expect((await find('009001')).state).toBe('missing')
  const blocked=await prepare()
  expect(blocked.targets[0]).toMatchObject({eligible:false,block_reason:'未配置员工 ID'})
  expect((await remind(blocked)).statusCode).toBe(409)
  expect(count('ding_notifications')).toBe(1)
  expect(db.prepare('SELECT * FROM mock_notification_routes').get()!.mapping_id).toBe(updated.json().mapping_id)
  expect(count('work_orders')).toBe(168)
  expect(count('employees')).toBe(16)
  const mapping={employee_no:'009001',name:row.name,ding_user_id:'MOCK-restored',confirm:true}
  const key=randomUUID(),added=await post(mapping,key)
  expect(added.json()).toMatchObject({version:3,employee_id:row.employee_id})
  expect((await post(mapping,key)).json()).toEqual(added.json())
  expect((await post({...mapping,ding_user_id:'changed'},key)).statusCode).toBe(409)
  expect((await post(mapping)).statusCode).toBe(409)
  expect((await get('/'+row.employee_id+'/history')).json().items.map((i:M['MappingVersion'])=>i.reason)).toEqual([null,'DELETED','REPLACED'])
  expect((await prepare()).targets[0].eligible).toBe(true)
})

test('五列样表可读，批量写入前预览、长工号文本往返、重复导入无新版本、筛选导出和手工补单精确关联',async()=>{
  const blank=await get('/template')
  expect(blank.headers['content-type']).toBe(mime)
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(Uint8Array.from(blank.rawPayload).buffer)
  const sheet=book.worksheets[0]
  expect(sheet.getRow(1).values).toEqual([undefined,...header])
  expect(sheet.actualRowCount).toBe(1)
  expect(sheet.getCell('A5001').numFmt).toBe('@')
  expect(sheet.getCell('C2').numFmt).toBe('@')
  const value=['00000001234567890123456789','验收同名','0000099876543210987654321','测试区县','=1+2']
  const items=[value,['9001','验收同名','MOCK-9001'],['009002','陆晨','MOCK-009002'],['009003','陈若航','MOCK-update']]
  const data=await workbook(items)
  const before=count('employee_ding_identities')
  const p=(await preview(data)).json<M['MappingPreview']>()
  expect(p.counts).toEqual({create:2,update:1,unchanged:1,invalid:0,new_employees:2})
  expect(count('employee_ding_identities')).toBe(before)
  const key=randomUUID()
  expect((await confirm(p.preview_id,key)).json()).toEqual(p.counts)
  expect((await confirm(p.preview_id,key)).json()).toEqual(p.counts)
  expect((await confirm(p.preview_id)).statusCode).toBe(409)
  const repeated=(await preview(data)).json<M['MappingPreview']>()
  expect(repeated.counts.unchanged).toBe(4)
  expect((await confirm(repeated.preview_id)).statusCode).toBe(200)
  expect(count('employee_ding_identities')).toBe(before+3)
  expect(count('admin_accounts')).toBe(1)
  const result=await get('/export?search='+encodeURIComponent('测试区县'))
  const copy=new ExcelJS.Workbook()
  await copy.xlsx.load(Uint8Array.from(result.rawPayload).buffer)
  const out=copy.worksheets[0]
  expect(out.actualRowCount).toBe(2)
  expect(out.getRow(2).values).toEqual([undefined,...value])
  expect(out.getCell('E2').formula).toBeUndefined()
  expect(out.getCell('A2').numFmt).toBe('@')
  const order=(await send('/api/v1/work-orders',{fields:{handler_no:'9001',handler_name:'验收同名'}})).json<M['WorkOrder']>()
  expect(order.owner.owner_no).toBe('9001')
  expect(order.owner.employee_id).not.toBe((await find('009001')).employee_id)
  expect((await find('MOCK-9001')).order_count).toBe(1)
  const preserve=(await preview(await workbook([[...value.slice(0,3),'','']]))).json()
  expect(preserve.items[0]).toMatchObject({action:'unchanged',district:value[3],remark:value[4]})
})

test('错误行整批拦截，拒绝重复工号、重用 UserID、姓名冲突、数值、公式、空白、超长和错表头',async()=>{
  const data=await workbook([['01','张甲','a'],['01','张甲','b'],['02','张甲','c'],['03','张乙','c'],
    ['009005','不一致','d'],['04','张甲','MOCK-009006'],[5,'张甲','z'],['06','张甲',{formula:'1+2',result:3}],
    ['07','张甲',''],[' 08','张甲','f'],['09','张甲','g'],['10','张甲','k'.repeat(257)]])
  const before=count('employees')
  const p=(await preview(data)).json<M['MappingPreview']>()
  expect(p.preview_id).toBeNull()
  expect(p.counts.invalid).toBe(11)
  expect(p.items.filter(r=>r.issue).map(r=>r.row)).toEqual([2,3,4,5,6,7,8,9,10,11,13])
  expect((await confirm(p.preview_id)).statusCode).toBe(400)
  expect(count('employees')).toBe(before)
  for(const bad of [Buffer.from('invalid'),await workbook([]),await workbook([['a','b','c']],header.slice(1))])
    expect((await preview(bad)).statusCode).toBe(400)
  const macro=await JSZip.loadAsync(data)
  macro.file('xl/vbaProject.bin','placeholder')
  expect((await preview(await macro.generateAsync({type:'nodebuffer'}))).statusCode).toBe(400)
})

test('预览过期、期间换绑、提交中断均不部分写入，事务回滚后可重试',async()=>{
  const data=await workbook([['T-001','验收甲','MOCK-T-001'],['009004','何清禾','MOCK-edited-4']])
  const view=async()=>(await preview(data)).json<M['MappingPreview']>().preview_id
  const expired=await view()
  now+=601000
  expect((await confirm(expired)).statusCode).toBe(409)
  const stale=await view()
  expect((await edit(await find('009004'),'MOCK-4-next')).statusCode).toBe(200)
  expect((await confirm(stale)).statusCode).toBe(409)
  const current=await view(),key=randomUUID()
  db.exec(`CREATE TRIGGER stop_second BEFORE INSERT ON employee_ding_identities WHEN NEW.ding_user_id='MOCK-edited-4'
    BEGIN SELECT RAISE(ABORT,'stop');END`)
  expect((await confirm(current,key)).statusCode).toBe(500)
  expect((await find('T-001'))).toBeUndefined()
  expect((await find('009004')).ding_user_id).toBe('MOCK-4-next')
  db.exec('DROP TRIGGER stop_second')
  expect((await confirm(current,key)).statusCode).toBe(200)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(db.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok')
})

test('旧库只补合成批次下的预定虚拟员工，已维护映射与普通员工不受影响',()=>{
  const old=new DatabaseSync(':memory:')
  try{
    old.exec('PRAGMA foreign_keys=ON')
    const files=readdirSync('db/migrations').filter(f=>f.endsWith('.sql')).sort()
    const sql=(name:string)=>readFileSync('db/migrations/'+name,'utf8')
    for(const name of files.slice(0,4))old.exec(sql(name))
    old.exec("INSERT INTO admin_accounts(admin_id,username,password_hash) VALUES('local','ADMIN','unused')")
    insertLocalOrders(old)
    // Reconstruct the pre-005 demo, retaining one previously configured mapping.
    old.exec(`DELETE FROM employee_ding_identities WHERE employee_id<>'virtual-employee-0';
      UPDATE employee_ding_identities SET ding_user_id='custom-id';
      INSERT INTO employees VALUES ('other','000001','验收甲');`)
    old.exec(sql('005_employee_identities.sql'))
    expect(old.prepare('SELECT count(*) n FROM employee_ding_identities').get()!.n).toBe(16)
    expect(old.prepare("SELECT count(*) n FROM employee_ding_identities WHERE ding_user_id LIKE 'MOCK-%'").get()!.n).toBe(15)
    expect(old.prepare("SELECT ding_user_id FROM employee_ding_identities WHERE employee_id='virtual-employee-0'").get()!.ding_user_id).toBe('custom-id')
    expect(old.prepare("SELECT * FROM employee_ding_identities WHERE employee_id='other'").get()).toBeUndefined()
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  }finally{old.close()}
})

test('单批 5000 条虚拟映射可导入并全部导出，超出 5000 行时整批拒绝',async()=>{
  const many=Array.from({length:5000},(_,index)=>['LOAD-'+String(index).padStart(5,'0'),'员工'+index,'MOCK-BULK-'+index])
  const result=await preview(await workbook(many))
  const p=result.json<M['MappingPreview']>()
  expect(p.counts).toMatchObject({create:5000,invalid:0})
  expect((await confirm(p.preview_id)).json()).toMatchObject({create:5000})
  const page=(await get('?search=LOAD-&page_size=8&page=625')).json<M['MappingPage']>()
  expect(page.total).toBe(5000)
  expect(page.items[7].employee_no).toBe('LOAD-04999')
  const out=await get('/export?search=LOAD-')
  const again=(await preview(out.rawPayload)).json<M['MappingPreview']>()
  expect(again.counts).toMatchObject({create:0,unchanged:5000,invalid:0})
  const extra=await preview(await workbook([...many,['LOAD-05000','员工5000','MOCK-BULK-5000']]))
  expect(extra.statusCode).toBe(400)
  expect((await find('LOAD-05000'))).toBeUndefined()
},30000)

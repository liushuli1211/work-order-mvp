import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomBytes,randomUUID} from 'node:crypto'
import ExcelJS from 'exceljs'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import {mime} from '../../apps/api/src/mappings/workbook.js'
import {dingDirectory,type Contact} from '../../apps/api/src/mappings/directory.js'
import {seed,seedBulkRecipients} from '../../scripts/seed-bulk.js'
import type {components} from '@orders/contracts'

type M=components['schemas']
const db=openDatabase(':memory:')
let now=Date.now(),auth=''
let contacts:Contact[]=[],reads=0
const api=makeServer(db,{clock:()=>now,directory:async()=>{reads++;return contacts}})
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
const preview=(data:Buffer|object,authorization=auth)=>api.inject({url:root+'/sync/preview',method:'POST',payload:data,
  headers:{authorization,...(Buffer.isBuffer(data)?{'content-type':mime}:{})}})
const confirm=(preview_id:string|null,key?:string)=>send(root+'/sync/confirm',{confirm:true,preview_id},'POST',key)
const register=(no:string,name:string)=>db.prepare('INSERT INTO employees VALUES(?,?,?)').run(randomUUID(),no,name)
const login=async(password:string)=>'Bearer '+(await api.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password}})).json().access_token
const password=randomBytes(20).toString('hex')
beforeAll(async()=>{
  await initAdmin(db,password)
  insertLocalOrders(db,new Date(now))
  await seed(db);seedBulkRecipients(db)
  auth=await login(password)
})
afterAll(async()=>{await api.close();db.close()})

test('管理员主动读取，模拟来源与真实来源隔离，预览不写映射，唯一匹配才可补缺',async()=>{
  expect((await preview({source:'DINGTALK'},'')).statusCode).toBe(401)
  expect((await preview({source:'OTHER'})).statusCode).toBe(400)
  expect((await preview({source:'DINGTALK',url:'x'})).statusCode).toBe(400)
  expect((await get()).json().directory_enabled).toBe(true)
  expect(reads).toBe(0)
  const demo=(await preview({source:'DEMO'})).json<M['DirectoryPreview']>()
  expect(demo.counts).toEqual({ready:0,same:37,conflict:0,missing:0})
  expect(demo.preview_id).toBeNull()
  const employee=demo.items[0]
  const old=(await get('?search='+employee.employee_no)).json().items[0]
  await send(root+'/'+old.mapping_id,{confirm:true},'DELETE')
  const removed=count('employee_ding_identities')
  contacts=[{name:employee.name,no:employee.employee_no,id:'not-demo',department:'测试'}]
  const real=(await preview({source:'DINGTALK'})).json<M['DirectoryPreview']>()
  expect(real.preview_id).toBeNull()
  expect(real.items.some(i=>i.ding_user_id==='not-demo')).toBe(false)
  const plan=(await preview({source:'DEMO'})).json<M['DirectoryPreview']>()
  expect(plan.counts.ready).toBe(1)
  expect(count('employee_ding_identities')).toBe(removed)
  expect((await send(root+'/import/confirm',{confirm:true,preview_id:plan.preview_id})).statusCode).toBe(409)
  const key=randomUUID()
  expect((await confirm(plan.preview_id,key)).json().create).toBe(1)
  expect((await confirm(plan.preview_id,key)).json().create).toBe(1)
  expect(count('employee_ding_identities')).toBe(removed+1)
  expect((await get('?search='+employee.employee_no)).json().items[0].ding_user_id).toBe('MOCK-'+employee.employee_no)
})

test('文件核对保留前导零，重名、工号不同、UserID 占用和已有不同映射均隔离',async()=>{
  for(const [no,name] of [['0001','测试同名'],['0002','测试同名'],['0003','测试乙'],['0004','测试丙'],['0005','测试丁'],['0006','测试占用'],['0007','测试未匹配']])register(no,name)
  await post({employee_no:'0008',name:'测试原有',ding_user_id:'00088',confirm:true})
  const before=count('employee_ding_identities')
  const file=await workbook([['测试同名','01','0001'],['测试乙','02','3'],['测试丙','03','0004'],['测试丙','04','0088'],
    ['测试丁','00005','0005','部门甲'],['测试丁','00005','0005','部门乙'],['测试占用','00088'],['测试原有','00123'],
    ['无关姓名','不回传的ID']],['姓名','钉钉 UserID','工号','所属部门'])
  const res=await preview(file)
  expect(res.statusCode,res.body).toBe(200)
  expect(res.body).not.toContain('不回传的ID')
  const result=res.json<M['DirectoryPreview']>(),find=(no:string)=>result.items.find(i=>i.employee_no===no)!
  expect(result.counts.ready).toBe(1)
  expect(find('0005')).toMatchObject({state:'ready',ding_user_id:'00005',department:'部门甲 / 部门乙'})
  for(const no of ['0001','0002','0003','0004','0006','0008'])expect(find(no).state).toBe('conflict')
  expect(find('0007').state).toBe('missing')
  expect(count('employee_ding_identities')).toBe(before)
  expect((await confirm(result.preview_id)).json().create).toBe(1)
  expect((await get('?search=0008')).json().items.find((i:M['MappingItem'])=>i.employee_no==='0008').ding_user_id).toBe('00088')
  expect(count('employee_ding_identities')).toBe(before+1)
  expect((await preview(await workbook([['测试丁',12345]],['姓名','UserID']))).statusCode).toBe(400)
  expect((await preview(await workbook([['测试丁','12345']],['姓名','姓名']))).statusCode).toBe(400)
})

test('大宗处理人取最新批次，经理唯一姓名可带入工号，无法凭受理工号猜姓名',async()=>{
  const record=(fields:object)=>send('/api/v1/bulk-orders',{registry_version:'1',fields:{order_no:'SYNC-ORDER',...fields}})
  expect((await record({current_handler_no:'T1',current_handler_name:'原处理人'})).statusCode).toBe(200)
  expect((await record({current_handler_no:'T2',current_handler_name:'新处理人',account_manager:'新经理',acceptor_no:'T9'})).statusCode).toBe(200)
  contacts=[{name:'新处理人',no:'T2',id:'U002',department:'测试团队'},{name:'新经理',no:'T3',id:'U003',department:'测试团队'},
    {name:'原处理人',no:'T1',id:'U001',department:'测试团队'}]
  const result=(await preview({source:'DINGTALK'})).json<M['DirectoryPreview']>()
  expect(result.items.some(r=>r.name==='原处理人')).toBe(false)
  expect(result.items.filter(r=>r.state==='ready').map(r=>r.employee_no).sort()).toEqual(['T2','T3'])
  expect(result.items.find(r=>r.employee_no==='T9')?.state).toBe('missing')
  const before=count('employee_ding_identities')
  const other=await login(password)
  expect((await api.inject({url:root+'/sync/confirm',method:'POST',payload:{confirm:true,preview_id:result.preview_id},
    headers:{authorization:other,'idempotency-key':randomUUID()}})).statusCode).toBe(409)
  register('T4','新经理')
  expect((await confirm(result.preview_id)).statusCode).toBe(409)
  const next=(await preview({source:'DINGTALK'})).json<M['DirectoryPreview']>()
  now+=601000
  expect((await confirm(next.preview_id)).statusCode).toBe(409)
  expect(count('employee_ding_identities')).toBe(before)
  expect(count('ding_notifications')).toBe(0)
})

test('临时凭据仅本次使用，离线体验服务不接受在线请求',async()=>{
  const app_key=randomBytes(16).toString('hex'),app_secret=randomBytes(24).toString('hex')
  const payload={source:'DINGTALK',app_key,app_secret}
  const options={clock:()=>now}
  const offline=makeServer(db,options)
  let calls=0
  const direct=makeServer(db,{...options,connectDirectory:(id,secret)=>async()=>{
    expect([id,secret]).toEqual([app_key,app_secret])
    calls++;return [{name:'测试未匹配',no:'0007',id:'00017',department:'测试'}]
  }})
  const url=root+'/sync/preview'
  const headers={authorization:auth}
  try{
    expect((await offline.inject({method:'POST',url,headers,payload})).statusCode).toBe(400)
    expect((await direct.inject({method:'POST',url,headers,payload:{source:'DINGTALK'}})).statusCode).toBe(400)
    expect((await direct.inject({method:'POST',url,headers,payload:{...payload,app_secret:' '}})).statusCode).toBe(400)
    expect(calls).toBe(0)
    const r=await direct.inject({method:'POST',url,headers,payload})
    expect(r.statusCode,r.body).toBe(200)
    expect(r.json().counts.ready).toBe(1)
    expect(r.body).not.toContain(app_key)
    expect(r.body).not.toContain(app_secret)
    expect((await direct.inject({method:'POST',url,headers,payload:{source:'DINGTALK'}})).statusCode).toBe(400)
    expect(calls).toBe(1)
  }finally{await direct.close();await offline.close()}
})

test('通讯录按可见部门与分页只读访问，权限失败不采用半份数据，不携带本机人员',async()=>{
  const bodies:string[]=[],paths:string[]=[]
  let fail=false
  const fetcher:typeof fetch=async(url,opts)=>{
    const path=new URL(String(url)).pathname
    paths.push(path)
    const body=String(opts!.body)
    bodies.push(body)
    if(path.endsWith('accessToken'))return Response.json({accessToken:'test'})
    const {dept_id,cursor}=JSON.parse(body)
    if(path.endsWith('listsub'))return Response.json({errcode:0,result:dept_id===1?[{dept_id:2,name:'部门甲'}]:[]})
    if(fail&&dept_id===2)return Response.json({errcode:1,errmsg:'no echo data'})
    return Response.json({errcode:0,result:{list:[{name:'测试',userid:'test'+dept_id+cursor,job_number:'00'+dept_id+cursor}],has_more:dept_id===2&&cursor===0,next_cursor:1}})
  }
  const directory=dingDirectory('testkey','testsecret',fetcher)
  const result=await directory()
  expect(result).toHaveLength(3)
  expect(result[2]).toMatchObject({id:'test21',no:'0021',department:'部门甲'})
  expect(paths).toHaveLength(6)
  expect(bodies.slice(1).join('')).not.toMatch(/姓名|order|测|testsecret/)
  fail=true
  await expect(directory()).rejects.toThrow('读取不完整')
})

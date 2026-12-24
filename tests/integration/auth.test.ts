import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomBytes,createHash} from 'node:crypto'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {readFileSync} from 'node:fs'
import {parse} from 'yaml'

let now=Date.now()
const db=openDatabase(':memory:')
const app=makeServer(db,{clock:()=>now})
const password=randomBytes(20).toString('base64url')
const attempt=(username='ADMIN',secret=password)=>app.inject({
  method:'POST',url:'/api/v1/auth/login',payload:{username,password:secret}
})
async function session() {
  const response=await attempt()
  expect(response.statusCode).toBe(200)
  const {role,access_token,token_type}=response.json()
  expect(role).toBe('ADMIN')
  expect(token_type).toBe('Bearer')
  expect(response.headers['cache-control']).toBe('no-store')
  return {authorization:'Bearer '+access_token}
}
beforeAll(async()=>{
  await initAdmin(db,password)
  db.exec(`INSERT INTO employees VALUES('employee','001','示例甲');
    INSERT INTO employee_ding_identities(mapping_id,employee_id,enterprise_id,ding_user_id,verified,version,started_at,operator_id)
    SELECT 'mapping','employee','example','DING-TEST',1,1,'2026-12-01',admin_id FROM admin_accounts`)
})
afterAll(async()=>{await app.close();db.close()})
test('T13: credentials are hashed, no second login role; reinitialization never overwrites the admin',async()=>{
  expect(String(db.prepare('SELECT password_hash FROM admin_accounts').get()!.password_hash)).not.toContain(password)
  expect(()=>db.exec("UPDATE admin_accounts SET role='EMPLOYEE'")).toThrow()
  await expect(initAdmin(db,password)).rejects.toThrow('已存在')
  expect(db.prepare('SELECT * FROM admin_accounts').all()).toHaveLength(1)
})
test('T13: anonymous, forged, employee and DingTalk identities cannot open an admin session',async()=>{
  for(const url of ['/auth/me','/settings','/field-registry','/overview']){
    expect((await app.inject('/api/v1'+url)).statusCode).toBe(401)
    expect((await app.inject({url:'/api/v1'+url,headers:{authorization:'Bearer fake','x-role':'ADMIN'}})).statusCode).toBe(401)
  }
  expect((await attempt('ADMIN','invalid')).statusCode).toBe(401)
  for (const u of ['001','示例甲','DING-TEST']) expect((await attempt(u)).statusCode).toBe(401)
  const forged=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{username:'ADMIN',password,role:'ADMIN'}})
  expect(forged.statusCode).toBe(400)
  expect(forged.body).not.toContain(password)
})
test('T13: me, registry paging, aggregate settings and revocation are session bound',async()=>{
  const headers=await session()
  const me=await app.inject({url:'/api/v1/auth/me',headers})
  expect(me.json()).toMatchObject({username:'ADMIN',role:'ADMIN'})
  expect(me.body).not.toMatch(/password|token|DING-TEST/i)
  const token=headers.authorization.slice(7)
  const hash=createHash('sha256').update(token).digest('hex')
  expect(db.prepare('SELECT token_hash FROM admin_sessions WHERE token_hash=?').get(hash)).toBeTruthy()
  const get=async(path:string)=>app.inject({url:'/api/v1/'+path,headers})
  const summary=await get('overview')
  expect(summary.statusCode).toBe(200)
  expect(summary.json()).toMatchObject({total:0,district_count:0,employee_count:0,by_stage:[],last_imported_at:null,pending_reminders:null})
  expect((await get('overview?district=test')).statusCode).toBe(400)
  expect((await get('field-registry?page=2')).json()).toMatchObject({total:32,page:2})
  expect((await get('field-registry?page=2')).json().items).toHaveLength(2)
  expect((await get('field-registry?page_size=201')).statusCode).toBe(400)
  expect((await get('field-registry?version=100')).statusCode).toBe(404)
  expect((await get('settings')).json()).toMatchObject({ding_mode:'MOCK',app_authorized:false,login_role:'ADMIN',stage_key_confirmed:false,order_key_confirmed:true})
  expect((await app.inject({method:'POST',url:'/api/v1/imports',headers})).statusCode).toBe(404)
  expect((await app.inject({method:'POST',url:'/api/v1/auth/logout',headers})).statusCode).toBe(204)
  expect((await get('auth/me')).statusCode).toBe(401)
  expect(db.prepare("SELECT count(*) AS n FROM auth_events WHERE event='LOGOUT'").get()!.n).toBe(1)
})
test('T13: disabled admin loses access (403), expired bearer is rejected (401)',async()=>{
  const headers=await session()
  // A temporary read view simulates a mismatched role without creating any other login role.
  db.exec(`CREATE TEMP VIEW admin_accounts AS
    SELECT admin_id,username,password_hash,enabled,'UNAUTHORIZED' AS role FROM main.admin_accounts`)
  try {
    expect((await app.inject({url:'/api/v1/auth/me',headers})).statusCode).toBe(403)
  } finally {
    db.exec('DROP VIEW temp.admin_accounts')
  }
  db.exec('UPDATE admin_accounts SET enabled=0')
  expect((await app.inject({url:'/api/v1/field-registry',headers})).statusCode).toBe(403)
  expect((await attempt()).statusCode).toBe(403)
  db.exec('UPDATE admin_accounts SET enabled=1')
  now+=31*60000
  expect((await app.inject({url:'/api/v1/auth/me',headers})).statusCode).toBe(401)
})
test('W1: reset revokes earlier sessions without granting employee accounts',async()=>{
  const headers=await session()
  await initAdmin(db,randomBytes(20).toString('hex'),true)
  expect((await app.inject({url:'/api/v1/auth/me',headers})).statusCode).toBe(401)
  expect((await attempt()).statusCode).toBe(401)
})
test('W1: approved 23 operations preserved, only login is public',()=>{
  const read=(name:string)=>parse(readFileSync('packages/contracts/'+name,'utf8'))
  const base=read('openapi.v0.2.yaml'),current=read('openapi.yaml')
  const ops=Object.values(current.paths).flatMap(group=>Object.values(group as object))
  expect(ops).toHaveLength(54)
  for(const [path,method] of [['/assistant/connection','get'],['/employee-mappings/sync/preview','post'],['/employee-mappings/sync/confirm','post']])
    expect(current.paths[path][method]).toMatchObject({'x-implemented':true,'x-required-role':'ADMIN'})
  expect(ops.filter(op=>op['x-implemented'])).toHaveLength(45)
  for(const path of ['/assistant/analyze','/assistant/connection','/reminder-cards/{category}/{id}/mock-receive']){
    expect(current.paths[path].post).toMatchObject({'x-implemented':true,'x-required-role':'ADMIN',security:[{adminAuth:[]}]})
  }
  for(const p of ['/reminder-cards/{category}/{id}','/reminder-cards/{category}/{id}/file','/bulk-orders/{id}/nodes','/bulk-reminders','/bulk-reminders/preview','/bulk-reminders/confirm']){
    expect(Object.values(current.paths[p])[0]).toMatchObject({'x-implemented':true,'x-required-role':'ADMIN'})
  }
  expect(current.paths['/field-registry'].get.parameters.pop()).toMatchObject({name:'category',in:'query'})
  const staff=current.paths['/employees'].get
  expect(staff['x-implemented']).toBe(true)
  const staffParams=staff.parameters.splice(base.paths['/employees'].get.parameters.length)
  expect(staffParams.map((p:{name:string})=>p.name)).toEqual(['search','summary_status','district_empty'])
  expect(staffParams.every((p:{required:boolean})=>!p.required)).toBe(true)
  expect(current.paths['/employees/{id}/ding-identity'].put['x-implemented']).toBe(true)
  expect(current.paths['/districts'].get['x-implemented']).toBe(true)
  expect(current.paths['/districts'].get.parameters.pop()).toMatchObject({name:'unchanged_before',required:false})
  expect(ops.filter(op=>op['x-implementation-status']==='partial').map(op=>op.operationId)).toEqual(['overview'])
  expect(ops.filter(op=>op['x-required-role']==='ADMIN')).toHaveLength(53)
  expect(ops.filter(op=>!op.security.length).map(op=>op.operationId)).toEqual(['authLogin'])
  for(const p of ['/notifications','/bulk-reminders'])expect(current.paths[p].get.parameters.pop()).toMatchObject({name:'feedback',in:'query',required:false})
  const search=current.paths['/notifications'].get.parameters.pop()
  expect(search).toMatchObject({name:'search',in:'query',required:false})
  expect(current.paths['/notifications'].get.parameters.pop()).toMatchObject({name:'view',in:'query',required:false,schema:{enum:['messages']}})
  const params=current.paths['/work-orders'].get.parameters
  const additions=params.splice(base.paths['/work-orders'].get.parameters.length)
  expect(additions.map((v:{name:string})=>v.name)).toEqual(['owner','origin','summary_status','stage_only','unchanged_before','district_empty'])
  expect(additions.every((v:{required:boolean})=>!v.required)).toBe(true)
  for (const [path,value] of Object.entries(base.paths)) expect(current.paths[path]).toMatchObject(value as object)
})

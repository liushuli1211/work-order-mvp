import {createHash,randomUUID} from 'node:crypto'
import {transaction,type Db} from '../db/database.js'
import {checkQuery,invalid,OrderError,type Model,type Query} from '../orders/shared.js'

export type Fields=Required<Omit<Model['MappingCreate'],'confirm'>>
export type Source=Fields & {row:number,issue:string}
type Item=Model['MappingItem']
type Context={db:Db,admin:string,at:string}
const scope='LOCAL-MOCK'
const stale='员工映射已变更，请刷新后重试。'
const digest=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
export function conflict(message=stale):never{throw new OrderError(409,'MAPPING_CONFLICT',message)}
export function write<T>(db:Db,admin:string,key:unknown,request:unknown,now:number,save:(ctx:Context)=>T):T{
  if(typeof key!=='string'||!key.trim()||key.length>200)invalid('缺少有效的提交标识。')
  const hash=digest(request),at=new Date(now).toISOString()
  return transaction(db,()=>{
    const prior=db.prepare('SELECT * FROM identity_receipts WHERE admin_id=? AND request_key=?').get(admin,key)
    if(prior){
      if(prior.request_hash!==hash)conflict('提交标识已用于其他操作，请重新核对。')
      return JSON.parse(String(prior.response_json)) as T
    }
    const result=save({db,admin,at})
    db.prepare('INSERT INTO identity_receipts VALUES (?,?,?,?,?)').run(admin,key,hash,JSON.stringify(result),at)
    return result
  })
}

// The roster comes from the same employee records as current order assignments, including unbound employees.
// A legacy multi-tenant conflict is shown as separate rows so an admin can retire one without guessing.
function roster(db:Db):Item[]{
  const rows=db.prepare(`SELECT e.employee_id,e.employee_no,e.name,i.mapping_id,i.started_at updated_at,
    coalesce(i.enterprise_id,?) enterprise_id,coalesce(i.ding_user_id,'') ding_user_id,coalesce(i.version,0) version,
    coalesce(d.district,'') district,coalesce(d.remark,'') remark,
    (SELECT hint FROM mock_test_routes t WHERE t.mapping_id=i.mapping_id) test_hint,
    (SELECT count(*) FROM work_order_assignments a WHERE a.employee_id=e.employee_id AND a.active=1) order_count,
    count(i.mapping_id) OVER(PARTITION BY e.employee_id) bindings
    FROM employees e LEFT JOIN employee_ding_identities i ON i.employee_id=e.employee_id AND i.ended_at IS NULL
    LEFT JOIN identity_details d ON d.mapping_id=i.mapping_id ORDER BY e.employee_no,i.mapping_id`).all(scope)
  return rows.map(({bindings,test_hint,...r})=>({...r,...(test_hint?{test_recipient:String(test_hint)}:{}),
    state:!bindings?'missing':bindings===1?'mapped':'conflict',
    simulated:String(r.ding_user_id).startsWith('MOCK-')
  } as Item))
}
export function listing(db:Db,q:Query,all=false,directory_enabled=false,directory_prompt=false):Model['MappingPage']{
  checkQuery(q,['search','state'])
  if(q.state&&!['mapped','missing','conflict'].includes(q.state))invalid()
  if(all&&(q.page||q.page_size))invalid()
  const rows=roster(db),search=q.search?.trim().toLowerCase()
  const summary={total:0,mapped:0,missing:0,conflict:0,simulated:0}
  let last=''
  for(const r of rows){
    if(last===r.employee_id)continue
    last=r.employee_id
    summary.total++
    summary[r.state]++
    if(r.simulated&&r.state==='mapped')summary.simulated++
  }
  const filtered=rows.filter(r=>(!q.state||q.state===r.state)&&(!search||
    [r.employee_no,r.name,r.ding_user_id,r.district,r.remark].some(s=>s.toLowerCase().includes(search))))
  const page=Number(q.page||1),page_size=Number(q.page_size||30)
  const demo_available=!!db.prepare("SELECT 1 FROM work_order_import_batches WHERE dataset='LOCAL-SYNTHETIC' UNION ALL SELECT 1 FROM order_file_batches WHERE request_key='LOCAL-SYNTHETIC-BULK-V1' LIMIT 1").get()
  return {directory_prompt,directory_enabled,demo_available,summary,total:filtered.length,page,page_size,items:all?filtered:filtered.slice((page-1)*page_size,page*page_size)}
}
export function history(db:Db,employeeId:string):Model['MappingHistory']{
  if(!db.prepare('SELECT 1 FROM employees WHERE employee_id=?').get(employeeId))throw new OrderError(404,'NO_EMPLOYEE','员工不存在。')
  const items=db.prepare(`SELECT i.version,i.ding_user_id,coalesce(d.district,'') district,coalesce(d.remark,'') remark,
    i.started_at,i.ended_at,c.reason,a.username operator,b.username closed_by FROM employee_ding_identities i
    LEFT JOIN identity_details d ON i.mapping_id=d.mapping_id LEFT JOIN identity_closures c ON c.mapping_id=i.mapping_id
    JOIN admin_accounts a ON a.admin_id=i.operator_id LEFT JOIN admin_accounts b ON b.admin_id=c.operator_id
    WHERE i.employee_id=? ORDER BY i.version DESC,i.started_at DESC`).all(employeeId)
  return {items:items as Model['MappingVersion'][]}
}
export function close({db,at,admin}:Context,id:string,reason:'DELETED'|'REPLACED'){
  const ended=db.prepare('UPDATE employee_ding_identities SET ended_at=? WHERE mapping_id=? AND ended_at IS NULL').run(at,id)
  if(!ended.changes)conflict()
  db.prepare('INSERT INTO identity_closures VALUES (?,?,?)').run(id,admin,reason)
  return {mapping_id:id,ended_at:at}
}

function issue(row:Fields,current:Item|undefined,taken:Item|undefined){
  if(!row.employee_no.trim()||!row.name.trim()||!row.ding_user_id.trim())return '员工工号、员工姓名和钉钉 UserID 必填'
  if(row.employee_no.length>128||row.name.length>128||row.ding_user_id.length>256||row.district.length>128||row.remark.length>500)
    return '字段过长，工号、姓名及区县限 128 字，UserID 限 256 字，备注限 500 字'
  if([row.employee_no,row.ding_user_id].some(s=>/\s/.test(s)))return '员工工号及钉钉 UserID 不能含空白字符'
  if(row.name!==row.name.trim())return '员工姓名首尾不能有空格'
  if([row.employee_no,row.name,row.ding_user_id,row.district,row.remark].some(s=>/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)))
    return '请删除不可见控制字符'
  if(current?.state==='conflict')return '有多条有效映射，请先删除多余映射'
  if(current&&current.name!==row.name)return '该工号与已有员工姓名不一致，请核实受理工号'
  if(taken&&taken.employee_no!==row.employee_no)return '钉钉 UserID 已用于其他工号，请先核实原映射'
  return ''
}
function same(r:Fields,old?:Item){
  return !!old?.mapping_id&&old.ding_user_id===r.ding_user_id&&old.district===r.district&&old.remark===r.remark
}
function save(ctx:Context,r:Fields,current?:Item):Model['IdentityReceipt']{
  const {db,at,admin}=ctx
  const employee_id=current?.employee_id??randomUUID(),enterprise_id=current?.enterprise_id??scope
  if(current?.mapping_id&&same(r,current))return {mapping_id:current.mapping_id,employee_id,enterprise_id,
    version:current.version,verified:false,updated_at:current.updated_at!}
  if(!current)db.prepare('INSERT INTO employees VALUES(?,?,?)').run(employee_id,r.employee_no,r.name)
  if(current?.mapping_id)close(ctx,current.mapping_id,'REPLACED')
  const mapping_id=randomUUID()
  const version=Number(db.prepare('SELECT coalesce(max(version),0)+1 v FROM employee_ding_identities WHERE employee_id=?').get(employee_id)!.v)
  db.prepare(`INSERT INTO employee_ding_identities
    (mapping_id,employee_id,enterprise_id,ding_user_id,verified,version,started_at,operator_id) VALUES(?,?,?,?,0,?,?,?)`)
    .run(mapping_id,employee_id,enterprise_id,r.ding_user_id,version,at,admin)
  db.prepare('INSERT INTO identity_details VALUES (?,?,?)').run(mapping_id,r.district,r.remark)
  return {mapping_id,employee_id,enterprise_id,version,verified:false,updated_at:at}
}
export function add(ctx:Context,body:Model['MappingCreate']){
  const rows=roster(ctx.db),current=rows.find(r=>r.employee_no===body.employee_no)
  if(current?.mapping_id)conflict('此员工已有映射，请使用编辑。')
  const row={...body,district:body.district??'',remark:body.remark??''}
  const error=issue(row,current,rows.find(r=>r.ding_user_id===row.ding_user_id))
  if(error)conflict(error)
  return save(ctx,row,current)
}
export function edit(ctx:Context,id:string,body:Model['IdentityUpdate']){
  const rows=roster(ctx.db),current=rows.find(r=>r.employee_id===id)
  if(!current)throw new OrderError(404,'NO_EMPLOYEE','员工不存在。')
  if(current.version!==body.expected_version||current.enterprise_id!==body.enterprise_id)conflict()
  const row={...current,ding_user_id:body.ding_user_id,district:body.district??current.district,remark:body.remark??current.remark}
  const error=issue(row,current,rows.find(r=>r.ding_user_id===row.ding_user_id))
  if(error)conflict(error)
  return save(ctx,row,current)
}
function occurrences(values:string[]){
  const counts=new Map<string,number>()
  for(const s of values)if(s)counts.set(s,(counts.get(s)??0)+1)
  return (s:string)=>(counts.get(s)??0)>1
}
export function plan(db:Db,source:Source[]){
  const rosterRows=roster(db),byNo=new Map(rosterRows.map(r=>[r.employee_no,r])),byId=new Map(rosterRows.map(r=>[r.ding_user_id,r]))
  const repeatedNo=occurrences(source.map(r=>r.employee_no)),repeatedId=occurrences(source.map(r=>r.ding_user_id))
  const counts:Model['MappingTotals']={create:0,update:0,unchanged:0,invalid:0,new_employees:0}
  const items=source.map((raw):Model['MappingImportRow']=>{
    const old=byNo.get(raw.employee_no)
    // An empty optional cell in a batch never wipes a previous value. Clear it explicitly in the editor.
    const row={...raw,district:raw.district||old?.district||'',remark:raw.remark||old?.remark||''}
    const error=raw.issue||(repeatedNo(row.employee_no)?'表内员工工号重复':repeatedId(row.ding_user_id)?'表内钉钉 UserID 重复':
      issue(row,old,byId.get(row.ding_user_id)))
    const action=error?'invalid':!old?.mapping_id?'create':same(row,old)?'unchanged':'update'
    counts[action]++
    if(!old&&!error)counts.new_employees++
    return {...row,action,issue:error,new_employee:!old&&!error,previous_id:old?.ding_user_id||null}
  })
  const signature=digest(items.map(r=>[r,byNo.get(r.employee_no)?.employee_id,byNo.get(r.employee_no)?.mapping_id]))
  return {items,counts,signature,byNo}
}
export function apply(ctx:Context,source:Source[],expected:string){
  const next=plan(ctx.db,source)
  if(next.counts.invalid||next.signature!==expected)conflict('员工或映射已变化，请重新上传并核对预览。')
  for(const row of next.items)if(row.action!=='unchanged')save(ctx,row,next.byNo.get(row.employee_no))
  return next.counts
}

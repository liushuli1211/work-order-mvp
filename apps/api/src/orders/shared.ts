import type {components} from '@orders/contracts'
import type {Db} from '../db/database.js'

export type Model=components['schemas']
export type Row=Record<string,unknown>
export type Query=Record<string,string>
// Only collapse blank values. Similar names and codes are separate groups.
export function raw(column:string){
  return "CASE WHEN trim("+column+")<>'' THEN "+column+" END"
}
export function period(q:Query,now:number):Query{
  if(q.period_from!==undefined||q.period_until!==undefined)return q
  const start=new Date(now)
  start.setHours(0,0,0,0)
  const end=new Date(start)
  end.setDate(end.getDate()+1)
  return {...q,period_from:start.toISOString(),period_until:end.toISOString()}
}
export const fieldKeys=[
  'serial_no','order_no','business_type','order_raw','telecom_type','fee_raw','status_code','status_text',
  'accepted_at','period_ym','created_at_source','district','work_order_type','stage_name','channel_code',
  'channel_name','channel_dept','channel_grid','handler_no','handler_name'
] as const satisfies (keyof Model['OriginalFields'])[]
export function original(row:Row):Model['OriginalFields'] {
  return Object.fromEntries(fieldKeys.map(k=>[k,row[k]??null])) as Model['OriginalFields']
}
export class OrderError extends Error {
  constructor(readonly status:number,readonly code:string,message:string){super(message)}
}
export function invalid(message='请检查查询参数。'):never {throw new OrderError(400,'BAD_REQUEST',message)}
export function missing():never {throw new OrderError(404,'NOT_FOUND','未找到该工单。')}
export function snapshot(db:Db,expected?:string) {
  const id='orders-'+db.prepare('SELECT revision FROM order_revision').get()!.revision
  if (expected && expected!==id) throw new OrderError(409,'STALE_SNAPSHOT','工单数据已变化，请刷新后重试。')
  return id
}
export function read<T>(db:Db,body:()=>T):T {
  db.exec('BEGIN')
  try {const value=body();db.exec('COMMIT');return value}
  catch (err){if(db.isTransaction)db.exec('ROLLBACK');throw err}
}
export function checkTime(value:string){
  if(!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==value.slice(0,10))
    invalid('日期无效，时间应包含时区。')
}
export function checkQuery(q:Query,keys:string[]=[],ranges:string[]=[]){
  const allowed=new Set(['page','page_size',...keys,...ranges.flatMap(p=>[p+'from',p+'until'])])
  for(const [k,v] of Object.entries(q)){
    if(!allowed.has(k)||typeof v!=='string'||!v.trim()||v.length>512)invalid()
    if((k==='page'||k==='page_size')&&!/^[1-9]\d{0,8}$/.test(v))invalid()
  }
  if(Number(q.page_size)>200)invalid()
  for(const prefix of ranges){
    const start=q[prefix+'from'],end=q[prefix+'until']
    if(start)checkTime(start)
    if(end)checkTime(end)
    if(start&&end&&Date.parse(start)>=Date.parse(end))invalid('结束时间应晚于开始时间。')
  }
}
export class Conditions {
  clauses:string[]=[]
  values:string[]=[]
  add(condition:string,...args:string[]){this.clauses.push(condition);this.values.push(...args)}
  range(col:string,q:Query,prefix:string){
    if(q[prefix+'from'])this.add('julianday('+col+')>=julianday(?)',q[prefix+'from'])
    if(q[prefix+'until'])this.add('julianday('+col+')<julianday(?)',q[prefix+'until'])
  }
  get sql(){return this.clauses.join(' AND ')||'1'}
}
export function paged<T>(db:Db,q:Query,columns:string,source:string,filter:Conditions,sort:string,map:(row:Row)=>T){
  const page=Number(q.page??1),page_size=Number(q.page_size??30)
  const from=' FROM '+source+' WHERE '+filter.sql
  const total=Number(db.prepare('SELECT count(*) AS n'+from).get(...filter.values)!.n)
  const items=db.prepare('SELECT '+columns+from+' ORDER BY '+sort+' LIMIT ? OFFSET ?')
    .all(...filter.values,page_size,(page-1)*page_size).map(map)
  return {items,total,page,page_size}
}
export function pageInfo(db:Db,q:Query) {
  const last=db.prepare("SELECT committed_at FROM work_order_import_batches WHERE status='COMMITTED' ORDER BY julianday(committed_at) DESC LIMIT 1").get()
  return {snapshot:snapshot(db,q.snapshot),last_imported_at:last?String(last.committed_at):null}
}

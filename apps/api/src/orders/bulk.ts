import {createHash,randomUUID} from 'node:crypto'
import type {FastifyInstance} from 'fastify'
import {transaction,type Db} from '../db/database.js'
import {latestVersion,readRegistry} from '../db/registry.js'
import {bulkNodes} from './bulkNodes.js'
import {Conditions,OrderError,checkQuery,invalid,paged,raw,read,type Model,type Query,type Row} from './shared.js'

type Fields=Model['BulkFields']
type RecordData=Model['BulkRecord']
const choices=['accepting_department','user_location','cross_month_raw','order_status','order_stage'] as const
const searchable=['order_no','order_type','order_source','service_no','product_name','customer_name','customer_manager','account_manager','initiator_affiliation','accepting_department','acceptor_no','current_handler_no','current_handler_name','user_location'] as const
const cols=`seq,record_id,recorded_at,origin,registry_version,fields_json,group_id,batch_id,row_number,
  (SELECT count(*) FROM bulk_order_records x WHERE x.group_id=bulk_order_records.group_id) group_rows`
const table='bulk_order_records'
const createSchema={body:{type:'object',additionalProperties:false,required:['fields','registry_version'],properties:{
  registry_version:{type:'string',pattern:'^[1-9][0-9]*$'},
  fields:{type:'object',minProperties:1,additionalProperties:{anyOf:[{type:'string',maxLength:512},{type:'null'}]}}
}}}

function present(row:Row,reveal=false):RecordData{
  const fields=JSON.parse(String(row.fields_json)) as Fields
  if(!reveal){
    for(const key of ['manager_phone','account_manager_phone','service_no']){
      const value=fields[key]
      if(value)fields[key]=value.length>=7?'**** '+value.slice(-4):'****'
    }
    if(fields.customer_name)fields.customer_name=fields.customer_name.slice(0,1)+'***'
  }
  return {record_id:String(row.record_id),origin:row.origin as RecordData['origin'],category:'BULK',registry_version:String(row.registry_version),
    group_id:String(row.group_id),group_rows:Number(row.group_rows),batch_id:row.batch_id as string|null,row_number:row.row_number as number|null,
    recorded_at:String(row.recorded_at),fields}
}
function get(db:Db,id:string,reveal=false){
  const row=db.prepare('SELECT '+cols+' FROM '+table+' WHERE record_id=?').get(id)
  if(!row)throw new OrderError(404,'NO_BULK_RECORD','未找到该大宗工单记录。')
  return present(row,reveal)
}
const extract=(key:string)=>"json_extract(fields_json,'$."+key+"')"
export function bulkFilter(db:Db,q:Query){
  checkQuery(q,['snapshot','search','group_id','missing','view',...choices])
  if(q.view&&q.view!=='ORDERS')invalid()
  const snapshot='bulk-'+db.prepare('SELECT coalesce(max(seq),0) v FROM '+table).get()!.v
  if(q.snapshot&&q.snapshot!==snapshot)throw new OrderError(409,'STALE_SNAPSHOT','大宗记录已变化，请刷新后查看。')
  const where=new Conditions()
  const index=q.view==='ORDERS'?bulkNodes(db,snapshot):undefined
  if(index)where.add('seq IN (SELECT value FROM json_each(?))',index.currentIds)
  if(q.search){
    const fields=searchable.map(k=>"instr(json_extract(fields_json,'$."+k+"'),?)>0")
    const args=searchable.map(()=>q.search)
    if(index){
      fields.push(`EXISTS(SELECT 1 FROM bulk_order_records n WHERE n.batch_id=bulk_order_records.batch_id
        AND json_extract(n.fields_json,'$.order_no')=json_extract(bulk_order_records.fields_json,'$.order_no')
        AND (instr(n.current_handler_no,?) OR instr(json_extract(n.fields_json,'$.current_handler_name'),?)
          OR instr(json_extract(n.fields_json,'$.acceptor_no'),?) OR instr(json_extract(n.fields_json,'$.account_manager'),?)))`)
      args.push(q.search,q.search,q.search,q.search)
    }
    where.add('('+fields.join(' OR ')+')',...args)
  }
  if(q.group_id)where.add(index?extract('order_no')+" IN (SELECT json_extract(fields_json,'$.order_no') FROM bulk_order_records WHERE group_id=?)":'group_id=?',q.group_id)
  if(q.missing){
    if(!['order_status','order_stage','user_location'].includes(q.missing)||q[q.missing])invalid()
    where.add(raw(extract(q.missing))+' IS NULL')
  }
  for(const key of choices)if(q[key])where.add(extract(key)+'=?',q[key])
  return {where,snapshot,index}
}
export function bulkList(db:Db,q:Query):Model['BulkPage']{
  const {where,snapshot,index}=bulkFilter(db,q)
  const values=(column:typeof choices[number])=>db.prepare('SELECT DISTINCT '+extract(column)+' v FROM '+table+
    " WHERE trim("+extract(column)+")<>'' "+(index?'AND seq IN (SELECT value FROM json_each(?)) ':'')+'ORDER BY v')
    .all(...index?[index.currentIds]:[]).map(r=>String(r.v))
  const result=paged(db,q,cols,table,where,'recorded_at DESC,seq ASC',row=>{
    const order=index?.current.get(Number(row.seq))
    return {...present(row),...(order?{node_count:order.seqs.length,handler_count:order.handlers.size}:{})}
  })
  const summary=db.prepare(`SELECT count(DISTINCT group_id) groups,count(DISTINCT nullif(trim(accepting_department),'')) departments,
    count(DISTINCT CASE WHEN current_handler_no NOT GLOB '*[*＊]*' THEN nullif(trim(current_handler_no),'') END) handlers,
    count(DISTINCT nullif(trim(user_location),'')) locations,
    count(nullif(trim(json_extract(fields_json,'$.finish_time_raw')),'')) with_finish_time FROM bulk_order_records WHERE `+where.sql)
    .get(...where.values) as Model['BulkPage']['summary']
  if(index){
    const handlers=new Set<string>()
    summary.nodes=0
    for(const row of db.prepare('SELECT seq FROM '+table+' WHERE '+where.sql).iterate(...where.values)){
      const order=index.current.get(Number(row.seq))!
      summary.nodes+=order.seqs.length
      for(const no of order.handlers)handlers.add(no)
    }
    summary.handlers=handlers.size
  }
  function distribution(k:'order_status'|'order_stage'|'user_location'){
    return db.prepare('SELECT '+raw(extract(k))+' value,count(*) count FROM '+table+
      ' WHERE '+where.sql+' GROUP BY 1 ORDER BY count DESC,value LIMIT 5').all(...where.values) as Model['BulkPage']['by_status']
  }
  const last=db.prepare("SELECT max(committed_at) last FROM order_file_batches WHERE category='BULK'").get()!
  return {...result,snapshot,last_imported_at:last.last as string|null,by_status:distribution('order_status'),
    by_stage:distribution('order_stage'),by_location:distribution('user_location'),category:'BULK',summary,choices:{accepting_department:values('accepting_department'),
    cross_month_raw:values('cross_month_raw'),order_status:values('order_status'),order_stage:values('order_stage'),user_location:values('user_location')}}
}

function nodePage(db:Db,id:string,q:Query):Model['BulkNodePage']{
  checkQuery(q,['snapshot'])
  const {snapshot}=bulkFilter(db,q.snapshot?{snapshot:q.snapshot}:{})
  const item=get(db,id)
  const order=bulkNodes(db,snapshot).orders.get(item.fields.order_no!)!
  const page=Number(q.page??1),page_size=Number(q.page_size??20)
  const ids=order.seqs.slice((page-1)*page_size,page*page_size)
  const readNode=db.prepare('SELECT '+cols+' FROM bulk_order_records WHERE seq=?')
  return {snapshot,page,page_size,total:order.seqs.length,items:ids.map(seq=>present(readNode.get(seq)!))}
}

function create(db:Db,admin:string,key:unknown,body:Model['BulkCreate'],at:number){
  if(typeof key!=='string'||!key.trim()||key.length>200)invalid('缺少有效的提交标识。')
  const keys=Object.keys(body.fields).sort()
  const values=Object.values(body.fields)
  if(!body.fields.order_no?.trim())invalid('请填写大宗订单号。')
  for(const k of ['order_no','acceptor_no','current_handler_no','service_no','manager_phone','account_manager_phone']){
    const value=body.fields[k]
    if(value&&value.trim()!==value)invalid('编号、工号或电话首尾不能包含空白字符。')
  }
  if(values.some(v=>v?.includes('\u0000')))invalid('输入包含无效字符。')
  // The key protects retries of one submission. It is never a business identifier.
  const hash=createHash('sha256').update(JSON.stringify([body.registry_version,keys.map(k=>[k,body.fields[k]])])).digest('hex')
  return transaction(db,()=>{
    const prior=db.prepare('SELECT record_id,request_hash FROM bulk_order_records WHERE operator_id=? AND request_key=?').get(admin,key)
    if(prior){
      if(prior.request_hash!==hash)throw new OrderError(409,'KEY_REUSED','提交内容已改变，请核对原大宗记录。')
      return get(db,String(prior.record_id))
    }
    const version=latestVersion(db,'BULK')
    if(body.registry_version!==String(version))throw new OrderError(409,'STALE_REGISTRY','大宗字段已更新，请刷新后重新核对。')
    const allowed=readRegistry(db,version,1,-1,'BULK')!.items.filter(f=>f.layer!=='SYSTEM').map(f=>f.logical_name)
    if(keys.some(k=>!allowed.includes(k)))invalid('包含未登记的大宗工单字段。')
    const id='bulk-'+randomUUID()
    db.prepare(`INSERT INTO bulk_order_records(record_id,group_id,registry_version,origin,operator_id,recorded_at,request_key,request_hash,fields_json)
      VALUES(?,?,?,'MANUAL',?,?,?,?,?)`).run(id,id,version,admin,new Date(at).toISOString(),key,hash,JSON.stringify(body.fields))
    return get(db,id)
  })
}
export function bulkRoutes(api:FastifyInstance,db:Db,now:()=>number){
  api.get<{Querystring:Query}>('/bulk-orders',async req=>read(db,()=>bulkList(db,req.query)))
  api.get<{Params:{id:string},Querystring:Query}>('/bulk-orders/:id/nodes',async req=>read(db,()=>nodePage(db,req.params.id,req.query)))
  api.get<{Params:{id:string}}>('/bulk-orders/:id',async req=>get(db,req.params.id,true))
  api.post<{Body:Model['BulkCreate']}>('/bulk-orders',{bodyLimit:32768,schema:createSchema},async req=>
    create(db,req.admin!.admin_id,req.headers['idempotency-key'],req.body,now()))
}

import type {Db} from '../db/database.js'
import {feedback,filterFeedback} from '../reminders/feedback.js'
import {Conditions,checkQuery,checkTime,invalid,missing,original,pageInfo,paged,type Query,type Model,type Row} from './shared.js'

// This is observation order, independent of acceptance or order creation dates.
// Keep the list projection and the full source history in the same stable order.
const stageSource='work_order_stages s JOIN work_order_import_rows r ON r.row_id=s.row_id'
const stageOrder='julianday(s.imported_at) DESC,s.rowid DESC'
const serialHistory=`SELECT json_extract(r.fields_json,'$.serial_no') AS serial FROM ${stageSource}
  WHERE s.work_order_id=w.work_order_id AND trim(json_extract(r.fields_json,'$.serial_no'))<>''
  GROUP BY json_extract(r.fields_json,'$.serial_no') ORDER BY max(s.rowid) DESC`
const cols=`w.*,a.employee_id,a.owner_no,a.owner_name,a.assignment_id,a.assigned_at,a.recorded_at,
  b.committed_at AS last_imported_at,b.dataset,
  CASE WHEN b.dataset='LOCAL-SYNTHETIC' THEN (
    SELECT t.hint FROM employee_ding_identities i JOIN mock_test_routes t USING(mapping_id)
    WHERE i.employee_id=a.employee_id AND i.ended_at IS NULL AND t.bulk_batch_id IS NULL
  ) END AS test_hint,
  (SELECT count(*) FROM ding_notifications n WHERE n.work_order_id=w.work_order_id) AS reminder_count,
  (SELECT count(*) FROM work_order_assignments own WHERE own.employee_id=a.employee_id AND own.active=1) AS owner_order_count,
  (SELECT json_group_array(serial) FROM (${serialHistory})) AS serial_numbers,
  (SELECT count(*) FROM work_order_stages s WHERE s.work_order_id=w.work_order_id) AS stage_record_count,
  (SELECT json_object('stage_record_id',s.stage_record_id,'stage_name',s.stage_name,'imported_at',s.imported_at)
    FROM ${stageSource} WHERE s.work_order_id=w.work_order_id AND trim(s.stage_name)<>''
    ORDER BY ${stageOrder} LIMIT 1) AS latest_stage,
  (SELECT note FROM manual_work_order_notes n WHERE n.work_order_id=w.work_order_id ORDER BY recorded_at DESC,note_id LIMIT 1) AS manual_note`
export const orderSource=`work_orders w JOIN work_order_assignments a ON a.assignment_id=w.current_assignment_id
  LEFT JOIN work_order_import_batches b ON w.batch_id=b.batch_id`
function present(row:Row):Model['WorkOrder']{
  const r=row as unknown as Model['WorkOrder'] & Model['Owner']
  const {employee_id,owner_no,owner_name,assignment_id,assigned_at,recorded_at}=r
  const {work_order_id,version,origin,tracking_state,first_seen_at,last_imported_at,last_changed_at,batch_id,stage_record_count,manual_note}=r
  const fields=original({...row,handler_no:owner_no,handler_name:owner_name})
  const ambiguous_fields:Model['WorkOrder']['ambiguous_fields']=JSON.parse(String(row.ambiguous_fields))
  for(const k of ambiguous_fields)fields[k]=null
  const latest_stage:Model['WorkOrder']['latest_stage']=row.latest_stage?JSON.parse(String(row.latest_stage)):null
  return {category:'SINGLE',work_order_id,version,origin,tracking_state,first_seen_at,last_imported_at,last_changed_at,batch_id,latest_stage,
    ...(row.test_hint?{test_recipient:String(row.test_hint)}:{}),stage_record_count,manual_note,synthetic:row.dataset==='LOCAL-SYNTHETIC',fields,ambiguous_fields,
    reminder_count:Number(row.reminder_count),
    owner_order_count:Number(row.owner_order_count),
    serial_numbers:[...new Set<string>([...(fields.serial_no?[fields.serial_no]:[]),...JSON.parse(String(row.serial_numbers))])],
    owner:{employee_id,owner_no,owner_name,assignment_id,assigned_at,recorded_at}}
}
export function single(db:Db,id:string) {
  const row=db.prepare('SELECT '+cols+' FROM '+orderSource+' WHERE w.work_order_id=?').get(id)
  return row?present(row):missing()
}
export function exists(db:Db,id:string){
  if(!db.prepare('SELECT 1 FROM work_orders WHERE work_order_id=?').get(id))missing()
}
function stageFilter(q:Query,alias:'s'|'w'){
  const f=new Conditions()
  if(q.serial_no)f.add(alias==='s'?`EXISTS (SELECT 1 FROM work_order_import_rows r WHERE r.row_id=s.row_id
    AND instr(json_extract(r.fields_json,'$.serial_no'),?)>0)`:'instr(w.serial_no,?)>0',q.serial_no)
  if(!q.summary_status)for(const k of ['status_code','status_text']){
    if(q[k])f.add(alias+'.'+k+'=?',q[k])
  }
  if(q.stage_name)f.add(alias+'.stage_name=?',q.stage_name)
  if(q.missing==='stage_name')f.add("nullif(trim("+alias+".stage_name),'') IS NULL")
  f.range(alias+'.accepted_at',q,'accepted_')
  f.range(alias+'.created_at_source',q,'created_')
  return f
}
const exact=['district','work_order_type','business_type','channel_dept','channel_grid']
const ranges=['accepted_','created_']
export const statusChange="c.object_type='ORDER' AND c.field='status_code' AND c.before_value IS NOT c.after_value"
export const unchangedAt='julianday(coalesce(w.last_changed_at,w.first_seen_at))<=julianday(?)'
export function orderFilter(q:Query,mode:'list'|'districts'|'employees'){
  const extra={
    list:['summary_status','owner','origin','stage_only','sort','district_empty','unchanged_before'],
    districts:['unchanged_before'],
    employees:['name','employee_no','search','summary_status','district_empty']
  }
  checkQuery(q,[...exact,...extra[mode],'status_code','status_text','serial_no','order_no','employee_id','stage_name','event','missing','snapshot'],[...ranges,'period_'])
  if(Boolean(q.period_from)!==Boolean(q.period_until))invalid('统计起止时间需要成对提供。')
  if(q.stage_only&&q.stage_only!=='1')invalid()
  const f=new Conditions()
  if(q.district_empty){
    if(q.district_empty!=='1'||q.district)invalid()
    f.add("nullif(trim(w.district),'') IS NULL")
  }
  if(q.unchanged_before){
    checkTime(q.unchanged_before)
    if(mode==='list')f.add(unchangedAt,q.unchanged_before)
  }
  if(q.summary_status){
    if(q.summary_status!=='1')invalid()
    for(const k of ['status_code','status_text'])if(q[k])f.add('w.'+k+'=?',q[k])
  }
  for(const key of exact)if(q[key])f.add('w.'+key+'=?',q[key])
  if(q.order_no)f.add('instr(w.order_no,?)>0',q.order_no)
  if(q.employee_id)f.add('a.employee_id=?',q.employee_id)
  if(q.owner)f.add('(instr(a.owner_no,?)>0 OR instr(a.owner_name,?)>0)',q.owner,q.owner)
  if(q.origin){
    if(!['MANUAL','EXCEL'].includes(q.origin))invalid()
    f.add('w.origin=?',q.origin)
  }
  if(q.missing&&q.missing!=='stage_name'){
    if(!['district','status_code','business_type'].includes(q.missing))invalid()
    f.add("nullif(trim(w."+q.missing+"),'') IS NULL")
  }
  // A single correlated EXISTS is essential. Separate EXISTS clauses would join different observations.
  const stage=stageFilter(q,'s')
  if(stage.clauses.length||q.stage_only){
    const at='SELECT 1 FROM work_order_stages s WHERE s.work_order_id=w.work_order_id'
    const match='EXISTS ('+at+' AND '+stage.sql+')'
    const fallback=stageFilter(q,'w')
    if(q.stage_only)f.add(match,...stage.values)
    else f.add('('+match+' OR (NOT EXISTS ('+at+') AND '+fallback.sql+'))',...stage.values,...fallback.values)
  }
  if(q.event==='NEW')f.range('w.first_seen_at',q,'period_')
  else if(q.event){
    if(!['CHANGED','STATUS_CHANGED'].includes(q.event))invalid()
    const change=new Conditions()
    change.add('c.work_order_id=w.work_order_id')
    if(q.event==='STATUS_CHANGED')change.add(statusChange)
    change.range('c.observed_at',q,'period_')
    f.add('EXISTS (SELECT 1 FROM work_order_change_logs c WHERE '+change.sql+')',...change.values)
  }
  return f
}
export function list(db:Db,q:Query):Model['WorkOrderPage']{
  const f=orderFilter(q,'list')
  const info=pageInfo(db,q)
  // In a follow-up list, show the orders with the earliest observed update first.
  let sort='julianday(coalesce(w.last_changed_at,w.first_seen_at)) '+(q.unchanged_before?'ASC,w.order_no,':'DESC,')+'w.work_order_id'
  if(q.sort){
    const key=q.sort.replace(/^-/,'')
    if(!['accepted_at','created_at_source','last_changed_at'].includes(key))invalid()
    sort='julianday(w.'+key+') '+(q.sort.startsWith('-')?'DESC':'ASC')+' NULLS LAST,w.work_order_id'
  }
  return {...info,...paged(db,q,cols,orderSource,f,sort,present)}
}
export function stages(db:Db,id:string,q:Query):Model['StagePage']{
  checkQuery(q,['stage_name','snapshot'],ranges)
  exists(db,id)
  const f=stageFilter(q,'s')
  f.add('s.work_order_id=?',id)
  return {...pageInfo(db,q),...paged(db,q,
    's.*,r.sheet,r.row_number,r.fields_json,r.present_fields',
    stageSource,f,stageOrder,row=>{
      const stage=row as unknown as Model['StageRecord']
      const fields=JSON.parse(String(row.fields_json))
      for(const key of ['stage_name','accepted_at','created_at_source','status_code','status_text']){
        if(row[key]!=null)fields[key]=row[key]
      }
      return {stage_record_id:stage.stage_record_id,work_order_id:id,imported_at:stage.imported_at,
        fields:original(fields),present_fields:JSON.parse(String(row.present_fields)),
        source_times:JSON.parse(String(row.source_times)),extensions:JSON.parse(String(row.extensions)),
        source:{batch_id:String(row.batch_id),row_id:String(row.row_id),sheet:String(row.sheet),row_number:Number(row.row_number)}}
    })}
}
export function history(db:Db,id:string,q:Query,kind:'changes'|'assignments'){
  checkQuery(q)
  exists(db,id)
  const f=new Conditions()
  f.add('work_order_id=?',id)
  if(kind==='changes')return paged(db,q,
    'change_id,work_order_id,version,object_type,stage_record_id,field,before_value AS "before",after_value AS "after",observed_at,source,operator_id,batch_id,row_ids',
    'work_order_change_logs',f,'version DESC,julianday(observed_at) DESC,change_id',
    r=>({...r,row_ids:JSON.parse(String(r.row_ids))} as Model['Change']))
  return paged(db,q,'*','work_order_assignments',f,'julianday(recorded_at) DESC,rowid DESC',
    ({active,...r})=>({...r,is_current:active===1,row_ids:JSON.parse(String(r.row_ids))} as Model['Assignment']))
}
export function notifications(db:Db,q:Query):Model['NotificationPage']{
  const keys=['work_order_id','group_id','mode','status']
  checkQuery(q,[...keys,'search','view','feedback'],[''])
  if(q.view&&q.view!=='messages')invalid()
  if(q.mode&&!['MOCK','REAL'].includes(q.mode))invalid()
  if(q.status&&!['SIMULATED','SIMULATION_FAILED','QUEUED','ACCEPTED','DELIVERED','FAILED','UNKNOWN'].includes(q.status))invalid()
  const f=new Conditions()
  for(const k of keys)if(q[k])f.add(k+'=?',q[k])
  filterFeedback(f,'SINGLE',q.feedback)
  if(q.search)f.add(`(instr(recipient_no,?)>0 OR instr(recipient_name,?)>0 OR instr(work_order_id,?)>0 OR
    EXISTS (SELECT 1 FROM work_orders w WHERE w.work_order_id=ding_notifications.work_order_id
    AND (instr(w.serial_no,?)>0 OR instr(w.order_no,?)>0 OR EXISTS (SELECT 1 FROM ${stageSource}
      WHERE s.work_order_id=w.work_order_id AND instr(json_extract(r.fields_json,'$.serial_no'),?)>0))))`,
      q.search,q.search,q.search,q.search,q.search,q.search)
  f.range('confirmed_at',q,'')
  const messages=q.view==='messages'
  const filter=messages?new Conditions():f
  if(messages){
    // Legacy rows predate consolidation and represent separate messages.
    filter.add(`rowid IN (SELECT min(rowid) FROM ding_notifications WHERE ${f.sql}
      GROUP BY employee_id,group_id,CASE WHEN NOT EXISTS(SELECT 1 FROM mock_reminder_messages m
        WHERE m.group_id=ding_notifications.group_id AND m.employee_id=ding_notifications.employee_id)
        THEN notification_id END)`,...f.values)
  }
  const members=db.prepare(`SELECT n.work_order_id,w.order_no FROM ding_notifications n
    JOIN work_orders w ON n.work_order_id=w.work_order_id WHERE n.group_id=? AND n.employee_id=? ORDER BY n.rowid`)
  return paged(db,q,`notification_id,group_id,work_order_id,assignment_id,recipient_no,recipient_name,mapping_version,
    channel,message,operator_id,mode,status,confirmed_at,attempted_at,receipt_id,error_code,retry_of,
    employee_id,coalesce((SELECT order_count FROM mock_reminder_messages m
      WHERE m.group_id=ding_notifications.group_id AND m.employee_id=ding_notifications.employee_id),1) AS merged_orders,
    (SELECT order_no FROM work_orders w WHERE w.work_order_id=ding_notifications.work_order_id) AS order_no,
    (SELECT serial_no FROM work_orders w WHERE w.work_order_id=ding_notifications.work_order_id) AS serial_no,
    (SELECT username FROM admin_accounts a WHERE a.admin_id=ding_notifications.operator_id) AS operator_name`,
    'ding_notifications',filter,'julianday(confirmed_at) DESC,notification_id',({employee_id,...r})=>{
      if(messages&&Number(r.merged_orders)>1)r.orders=members.all(String(r.group_id),String(employee_id))
      if(r.status==='SIMULATED')r.feedback=feedback(db,'SINGLE',String(r.notification_id))
      return r as Model['Notification']
    })
}

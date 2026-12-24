import {createHash,randomUUID} from 'node:crypto'
import {transaction,type Db} from '../db/database.js'
import {notifications} from '../orders/queries.js'
import {scheduleFeedback} from './feedback.js'
import {OrderError,invalid,missing,type Model} from '../orders/shared.js'

type Request=Model['ReminderRequest']
type Confirmation=Model['ConfirmReminder']
type Preview=Model['ReminderPreview']
type Recipient=Model['ReminderTarget']
type Intent={group_id:string,admin_id:string,confirmed_at:string,finished:number,preview_id:string}
export type SheetLine=Model['ReminderLine']
type Plan={mode:'MOCK',admin:string,expires:number,message:string,all_for_employee_id?:string,items:{target:Recipient,guard:string,mapping_id:string|null,line?:SheetLine}[]}
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const validity=10*60*1000
function conflict():never {throw new OrderError(409,'STALE_REMINDER','预览已过期，或工单、责任人、映射、催办记录有变化。请重新预览。')}
function reused():never {throw new OrderError(409,'REMINDER_KEY_REUSED','该提交标识已用于其他请求，请核对催办记录。')}

// Prepare once per batch. A large selection does not need full stage and serial histories.
function targets(db:Db,message:string){
  const lookup=db.prepare(`SELECT w.order_no,w.version,a.employee_id,a.owner_no,a.owner_name,a.assignment_id,a.assigned_at,a.recorded_at,
      EXISTS (SELECT 1 FROM work_order_import_batches b WHERE b.batch_id=w.batch_id AND b.dataset='LOCAL-SYNTHETIC') AS virtual,
      w.serial_no,w.accepted_at,w.business_type,w.district,w.work_order_type,w.status_code,w.status_text,w.ambiguous_fields,
      coalesce((SELECT s.stage_name FROM work_order_stages s WHERE s.work_order_id=w.work_order_id
        AND trim(s.stage_name)<>'' ORDER BY julianday(s.imported_at) DESC,s.rowid DESC LIMIT 1),w.stage_name) stage_name,
      EXISTS (SELECT 1 FROM work_orders x WHERE x.order_no=w.order_no AND x.work_order_id<>w.work_order_id) AS collision,
      (SELECT count(*) FROM ding_notifications WHERE work_order_id=w.work_order_id) AS previous
    FROM work_orders w JOIN work_order_assignments a ON a.assignment_id=w.current_assignment_id WHERE w.work_order_id=?`)
  const mapping=db.prepare(`SELECT i.mapping_id,i.version,i.verified,t.hint,t.recipient_key FROM employee_ding_identities i
    LEFT JOIN mock_test_routes t ON t.mapping_id=i.mapping_id AND t.bulk_batch_id IS NULL
    JOIN employees e ON e.employee_id=i.employee_id WHERE e.employee_id=? AND e.employee_no=?
    AND i.ended_at IS NULL AND length(trim(i.ding_user_id))>0 ORDER BY i.mapping_id`)
  return (id:string)=>{
    const row=lookup.get(id)
    if(!row)missing()
    const {order_no,version,collision,previous,virtual,serial_no,accepted_at,business_type,district,work_order_type,status_code,status_text,stage_name,ambiguous_fields,...fields}=row
    const owner=fields as Model['Owner']
    const mappings=mapping.all(owner.employee_id,owner.owner_no)
    const mapping_id=mappings.length===1?String(mappings[0].mapping_id):null
    const block_reason=collision?'历史订单号重复，请核对':mapping_id?null:mappings.length?'存在多条员工 ID 映射':'未配置员工 ID'
    const target:Recipient={work_order_id:id,order_no:order_no==null?null:String(order_no),order_version:Number(version),owner,message,
      ...(virtual&&mapping_id&&mappings[0].hint?{test_recipient:String(mappings[0].hint)}:{}),
      channel:'DINGTALK_PERSONAL',eligible:!block_reason,block_reason,duplicate_warning:Number(previous)>0}
    // Retain the fields as confirmed. A subsequent transfer must never change the original recipient's file.
    const ambiguous:string[]=JSON.parse(String(ambiguous_fields))
    const cell=(key:string,value:unknown)=>ambiguous.includes(key)?'多值':value==null?null:String(value)
    const line:SheetLine={number:target.order_no||'未登记',district:cell('district',district),type:cell('work_order_type',work_order_type),
      status:[cell('status_code',status_code),cell('status_text',status_text)].filter(Boolean).join(' ')||null,
      serial:cell('serial_no',serial_no),business:cell('business_type',business_type),accepted:cell('accepted_at',accepted_at),
      stage:stage_name==null?null:String(stage_name)}
    return {target,mapping_id,line,guard:digest({mode:'MOCK',target,mappings,previous,line})}
  }
}
// Same routing rules as preview, without issuing or storing a confirmation handle.
export function inspectPublicRecipients(db:Db,ids:string[]){
  const lookup=targets(db,'')
  const people=new Map<string,string|undefined>()
  const issues:{number:string,note:string}[]=[]
  for(const id of ids){
    const {target}=lookup(id)
    const person=target.owner.employee_id
    const mixed=people.has(person)&&people.get(person)!==target.test_recipient
    if(target.block_reason||mixed)issues.push({number:target.order_no??'未登记',note:target.block_reason||'测试接收账号不一致'})
    else people.set(person,target.test_recipient)
  }
  return {people:people.size,issues}
}
function present(id:string,version:string,plan:Plan):Preview {
  return {preview_id:id,preview_version:version,mode:plan.mode,expires_at:new Date(plan.expires).toISOString(),
    targets:plan.items.map(({target,line})=>({...target,line}))}
}
export function stored(db:Db,admin:string,id:string){
  const row=db.prepare('SELECT * FROM reminder_previews WHERE preview_id=? AND admin_id=?').get(id,admin)
  if(!row)throw new OrderError(404,'PREVIEW_NOT_FOUND','找不到当前管理员的催办预览。')
  const plan=JSON.parse(String(row.snapshot)) as Plan
  const version=digest([id,plan])
  if(version!==row.preview_version||plan.admin!==admin||plan.mode!=='MOCK'||plan.expires!==row.expires_at)conflict()
  return {plan,version}
}
function completeSelection(db:Db,plan:Plan){
  const employee=plan.all_for_employee_id
  if(!employee)return true
  const count=db.prepare('SELECT count(*) AS n FROM work_order_assignments WHERE employee_id=? AND active=1').get(employee)!.n
  return count===plan.items.length&&plan.items.every(({target})=>target.owner.employee_id===employee)
}
export function preview(db:Db,admin:string,key:string,body:Request,now:number):Preview{
  if(!body.message.trim()||body.work_order_ids.some(id=>!id.trim()))invalid('请勾选工单并填写催办内容。')
  const hash=digest([body.work_order_ids,body.message,...(body.all_for_employee_id?[body.all_for_employee_id]:[])])
  return transaction(db,()=>{
    const existing=db.prepare('SELECT * FROM reminder_previews WHERE admin_id=? AND request_key=?').get(admin,key)
    if(existing){
      if(existing.request_hash!==hash)reused()
      const id=String(existing.preview_id)
      const {version,plan}=stored(db,admin,id)
      if(plan.expires<=now)conflict()
      return present(id,version,plan)
    }
    const id=randomUUID()
    const plan:Plan={mode:'MOCK',admin,expires:now+validity,message:body.message,
      all_for_employee_id:body.all_for_employee_id,items:body.work_order_ids.map(targets(db,body.message))}
    if(!completeSelection(db,plan))conflict()
    const destinations=new Map<string,string|undefined>()
    for(const {target} of plan.items){
      const employee=target.owner.employee_id
      if(destinations.has(employee)&&destinations.get(employee)!==target.test_recipient)invalid('同一员工的虚拟测试工单和其他工单请分开催办。')
      destinations.set(employee,target.test_recipient)
    }
    const version=digest([id,plan])
    db.prepare(`INSERT INTO reminder_previews(preview_id,admin_id,request_key,request_hash,snapshot,preview_version,expires_at)
      VALUES(?,?,?,?,?,?,?)`).run(id,admin,key,hash,JSON.stringify(plan),version,plan.expires)
    return present(id,version,plan)
  })
}
function validate(db:Db,plan:Plan,now:number){
  if(plan.expires<=now||plan.mode!=='MOCK'||!completeSelection(db,plan))return false
  if(!db.prepare("SELECT 1 FROM admin_accounts WHERE admin_id=? AND enabled=1 AND role='ADMIN'").get(plan.admin))return false
  const targetFor=targets(db,plan.message)
  return plan.items.every(({target,guard,mapping_id})=>{
    if(!mapping_id||!target.eligible||target.block_reason||target.message!==plan.message)return false
    const current=targetFor(target.work_order_id)
    return current.mapping_id===mapping_id&&current.guard===guard
  })
}

// An intent is committed before invoking the local adapter. A lost response can resume the same intent.
export function commitIntent(db:Db,admin:string,key:string,body:Confirmation,now:number){
  if(body.confirm!==true)invalid('需要明确确认。')
  return transaction(db,()=>{
    const {plan,version}=stored(db,admin,body.preview_id)
    if(version!==body.preview_version)conflict()
    const existing=db.prepare('SELECT * FROM reminder_intents WHERE admin_id=? AND request_key=?').get(admin,key)
    if(existing&&existing.preview_id!==body.preview_id)reused()
    const prior=db.prepare('SELECT group_id FROM reminder_intents WHERE preview_id=?').get(body.preview_id)
    if(prior)return String(prior.group_id)
    if(!validate(db,plan,now))conflict()
    const group=randomUUID()
    db.prepare(`INSERT INTO reminder_intents(group_id,preview_id,admin_id,request_key,confirmed_at)
      VALUES(?,?,?,?,?)`).run(group,body.preview_id,admin,key,new Date(now).toISOString())
    return group
  })
}

type SimulationResult='SIMULATED'|'SIMULATION_FAILED'
// The adapter has no transport, credentials or runtime switch to a real sender.
function simulate(owner:Recipient['owner'],message:string):SimulationResult {
  return owner.owner_no.trim()&&owner.owner_name.trim()&&message.trim()?'SIMULATED':'SIMULATION_FAILED'
}
export function finishIntent(db:Db,admin:string,group:string,now:number):Model['NotificationGroup']{
  return transaction(db,()=>{
    const intent=db.prepare('SELECT * FROM reminder_intents WHERE group_id=? AND admin_id=?').get(group,admin) as Intent|undefined
    if(!intent)conflict()
    if(!intent.finished){
      const {plan}=stored(db,admin,intent.preview_id)
      const valid=validate(db,plan,now)
      const save=db.prepare(`INSERT INTO ding_notifications(notification_id,group_id,work_order_id,assignment_id,employee_id,
        recipient_no,recipient_name,message,operator_id,mode,status,confirmed_at,attempted_at,error_code)
        VALUES(?,?,?,?,?,?,?,?,?,'MOCK',?,?,?,?)`)
      const route=db.prepare('INSERT INTO mock_notification_routes(notification_id,mapping_id) VALUES(?,?)')
      const envelope=db.prepare('INSERT INTO mock_reminder_messages(group_id,employee_id,order_numbers,message,status) VALUES(?,?,?,?,?)')
      const batches=new Map<string,Plan['items']>()
      for(const item of plan.items){
        const employee=item.target.owner.employee_id
        if(!batches.has(employee))batches.set(employee,[])
        batches.get(employee)!.push(item)
      }
      for(const [employee,items] of batches){
        const numbers=items.map(({target})=>target.order_no||target.work_order_id)
        const message='订单号（'+numbers.length+' 张）\n'+numbers.join('、')+'\n'+plan.message
        const status=valid?simulate(items[0].target.owner,message):'SIMULATION_FAILED'
        envelope.run(group,employee,JSON.stringify(numbers),message,status)
        if(status==='SIMULATED')scheduleFeedback(db,{group,employee},now)
        const error=!valid?'STALE_TARGET':status==='SIMULATION_FAILED'?'INVALID_TARGET':null
        // A message is simulated once. These links retain each order's own assignment and audit trail.
        for(const {target,mapping_id} of items){
          const notification=randomUUID(),owner=target.owner
          save.run(notification,group,target.work_order_id,owner.assignment_id,employee,owner.owner_no,owner.owner_name,
            target.message,admin,status,intent.confirmed_at,valid?new Date(now).toISOString():null,error)
          if(valid&&mapping_id)route.run(notification,mapping_id)
        }
      }
      db.prepare('UPDATE reminder_intents SET finished=1 WHERE group_id=?').run(group)
    }
    const results:Model['Notification'][]=[]
    for(let page=1;;page++){
      const part=notifications(db,{group_id:group,page:String(page),page_size:'200'})
      results.push(...part.items)
      if(results.length>=part.total)break
    }
    const messages=db.prepare('SELECT count(*) AS n FROM mock_reminder_messages WHERE group_id=?').get(group)!
    return {group_id:group,message_count:Number(messages.n)||results.length,results}
  })
}

import {createHash,randomUUID} from 'node:crypto'
import type {FastifyInstance} from 'fastify'
import {transaction,type Db} from '../db/database.js'
import {bulkFilter} from '../orders/bulk.js'
import {bulkNodes} from '../orders/bulkNodes.js'
import {feedback,filterFeedback,scheduleFeedback} from './feedback.js'
import {Conditions,OrderError,checkQuery,invalid,missing,paged,read,type Model,type Query} from '../orders/shared.js'

type Selection=Model['BulkReminderRequest']
type Preview=Model['BulkReminderPreview']
type Confirmation=Model['BulkReminderConfirm']
type Receipt=Model['BulkReminderReceipt']
type Recipient=Preview['recipients'][number]
type Route={employee_id:string,mapping_id:string,version:number,recipient_key?:string}
type Pending={admin:string,selection:Selection,expires:number,guard:string}
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
function stale():never{throw new OrderError(409,'STALE_BULK_REMINDER','大宗记录、员工映射或催办历史已变化，请刷新后重新核对。')}

// The chosen role is resolved on the server. Neither a phone number nor a client-supplied address is a route.
function resolve(db:Db,selection:Selection){
  bulkFilter(db,{snapshot:selection.snapshot})
  const selected=new Set(selection.record_ids)
  if(!selected.size||selected.size!==selection.record_ids.length)invalid('请核对所选大宗记录。')
  const role=selection.recipient_role
  const directory=new Map<string,string[]>()
  if(role==='ACCOUNT_MANAGER'){
    for(const e of db.prepare('SELECT employee_no,name FROM employees').all()){
      const name=String(e.name)
      if(!directory.has(name))directory.set(name,[])
      directory.get(name)!.push(String(e.employee_no))
    }
  }
  const rows=db.prepare(`SELECT seq,record_id,coalesce(batch_id,record_id) batch,group_id,current_handler_no staff,
      json_extract(fields_json,'$.acceptor_no') acceptor,json_extract(fields_json,'$.account_manager') manager,
      json_extract(fields_json,'$.current_handler_name') name,json_extract(fields_json,'$.order_no') number,
      json_extract(fields_json,'$.user_location') district,json_extract(fields_json,'$.order_type') type,
      json_extract(fields_json,'$.order_status') status,json_extract(fields_json,'$.order_stage') stage,
      json_extract(fields_json,'$.accepting_department') department,json_extract(fields_json,'$.start_time_raw') started,
      json_extract(fields_json,'$.cross_month_raw') cross_month
    FROM bulk_order_records ORDER BY seq DESC`).all() as unknown as {
      seq:number,record_id:string,batch:string,group_id:string,staff:string|null,name:string|null,number:string,
      department:string|null,started:string|null,cross_month:string|null,
      acceptor:string|null,manager:string|null,district:string|null,type:string|null,status:string|null,stage:string|null
    }[]
  const latest=new Map<string,string>(),byId=new Map(rows.map(r=>[r.record_id,r]))
  const names=new Map<string,Set<string>>(),counts=new Map<string,Set<string>>()
  const usable=(v:string|null)=>!!v?.trim()&&!/[＊*]/.test(v)
  const key=(r:typeof rows[number])=>JSON.stringify([r.staff,r.number])
  for(const r of rows){
    if(role==='ACCEPTOR'){
      r.staff=r.acceptor
      r.name=null
    }else if(role==='ACCOUNT_MANAGER'){
      const matched=r.manager&&usable(r.manager)?directory.get(r.manager):undefined
      r.staff=matched?.length===1?matched[0]:null
      r.name=r.manager
    }
    if(!latest.has(r.number))latest.set(r.number,r.batch)
    if(latest.get(r.number)!==r.batch||!r.staff||!usable(r.staff)||!usable(r.number))continue
    if(!counts.has(r.staff))counts.set(r.staff,new Set())
    counts.get(r.staff)!.add(r.number)
    if(!names.has(key(r)))names.set(key(r),new Set())
    if(r.name?.trim())names.get(key(r))!.add(r.name)
  }
  const requested=selection.record_ids.map(id=>byId.get(id)??missing())
  // In a cross-page selection drop older copies only if the administrator also
  // selected the newest batch. Never silently redirect a historical row.
  const currentOrders=new Set(requested.filter(r=>latest.get(r.number)===r.batch).map(r=>r.number))
  const kept=requested.filter(r=>!currentOrders.has(r.number)||latest.get(r.number)===r.batch)
  // A single order in the UI may stand for several people in its newest batch.
  // A raw-row request remains limited to the explicitly selected source records.
  const picked=[...kept]
  if(selection.selection_unit==='ORDER'){
    for(const row of rows){
      if(currentOrders.has(row.number)&&latest.get(row.number)===row.batch&&!selected.has(row.record_id))picked.push(row)
    }
  }
  const anchor=picked[0]
  const employeeTotal=anchor.staff&&picked.every(r=>r.staff===anchor.staff&&latest.get(r.number)===r.batch&&usable(r.number))
    ?counts.get(anchor.staff)?.size??0:0
  if(selection.scope==='EMPLOYEE'&&!employeeTotal)invalid('请选择同一位接收人的有效大宗记录。')
  const candidates=selection.scope==='EMPLOYEE'
    ?rows.filter(r=>r.staff===anchor.staff&&latest.get(r.number)===r.batch):picked
  // Reuse the order view's node ordering within each recipient's own rows. The
  // sheet must not switch stages when the user switches to all employee orders.
  const best=new Map<string,typeof rows[number]>()
  const rank=new Map<number,number>()
  const index=bulkNodes(db,selection.snapshot)
  for(const row of candidates){
    if(latest.get(row.number)!==row.batch)continue
    const k=key(row),prior=best.get(k)
    if(!prior){best.set(k,row);continue}
    if(!rank.has(row.seq))index.orders.get(row.number)?.seqs.forEach((seq,i)=>rank.set(seq,i))
    if(rank.get(row.seq)!<rank.get(prior.seq)!)best.set(k,row)
  }
  const lookup=db.prepare(`SELECT e.employee_id,e.name,i.mapping_id,i.version,t.bulk_batch_id,t.hint,t.recipient_key FROM employees e
    LEFT JOIN employee_ding_identities i ON i.employee_id=e.employee_id AND i.ended_at IS NULL AND trim(i.ding_user_id)<>''
    LEFT JOIN mock_test_routes t ON t.mapping_id=i.mapping_id
    WHERE e.employee_no=? ORDER BY i.mapping_id`)
  const previous=db.prepare(`SELECT count(*) n FROM bulk_reminder_orders o JOIN bulk_reminder_messages m USING(message_id)
    WHERE o.order_no=? AND m.employee_id=?`)
  const issues:Preview['issues']=[],seen=new Set<string>()
  const people=new Map<string,Recipient>(),routes=new Map<string,Route>()
  const history:number[]=[]
  for(const r of candidates){
    const issue=(reason:string)=>issues.push({order_no:r.number,staff_no:r.staff??null,reason})
    if(!usable(r.number)){issue('订单号缺失或已脱敏');continue}
    if(latest.get(r.number)!==r.batch){issue('已有更新批次，请选择最新记录');continue}
    if(!r.staff||!usable(r.staff)||/\s/.test(r.staff)){
      if(role==='ACCOUNT_MANAGER'){
        if(!r.manager||!usable(r.manager))issue('责任客户经理姓名缺失或无效')
        else if((directory.get(r.manager)?.length??0)>1)issue('责任客户经理「'+r.manager+'」重名，无法唯一匹配')
        else issue('责任客户经理「'+r.manager+'」未匹配员工 ID')
      }else issue((role==='ACCEPTOR'?'受理工号':'当前处理人工号')+'缺失或无效')
      continue
    }
    if(seen.has(key(r)))continue
    seen.add(key(r))
    const found=lookup.all(r.staff)
    if(!found.length||!found[0].mapping_id){issue('未配置员工 ID');continue}
    if(found.length!==1){issue('存在多条员工 ID 映射');continue}
    const {employee_id,name,mapping_id,version}=found[0] as Route&{name:string}
    const reported=names.get(key(r))!
    if(reported.size&&(!reported.has(name)||reported.size>1)){issue('当前处理人姓名与工号不一致');continue}
    const node=best.get(key(r))!
    const test=found[0].bulk_batch_id===node.batch&&found[0].hint
    if(!people.has(employee_id)){
      people.set(employee_id,{recipient_no:r.staff,recipient_name:name,orders:[],...(test?{test_recipient:String(test)}:{})})
      routes.set(employee_id,{employee_id,mapping_id,version,...(test?{recipient_key:String(found[0].recipient_key)}:{})})
    }else if(!!test!==!!people.get(employee_id)!.test_recipient){
      issue('同一员工的虚拟测试工单和其他工单请分开催办')
      continue
    }
    people.get(employee_id)!.orders.push({record_id:node.record_id,group_id:node.group_id,order_no:r.number,district:node.district,
      type:node.type,status:node.status,stage:node.stage,department:node.department,
      started:node.started,cross_month:node.cross_month})
    history.push(Number(previous.get(r.number,employee_id)!.n))
  }
  const result={mode:'MOCK' as const,order_count:history.length,historical_count:requested.length-kept.length,
    employee_total:employeeTotal,repeat_count:history.filter(n=>n>0).length,
    recipients:[...people.values()],issues}
  return {result,people,routes,guard:hash([result,[...routes],history])}
}

// Read-only check. Does not issue a confirmation handle or persist a notification.
export function inspectBulkRecipients(db:Db,snapshot:string,ids:string[],role:Selection['recipient_role']){
  return resolve(db,{scope:'SELECTED',selection_unit:'ORDER',recipient_role:role,record_ids:ids,snapshot}).result
}

function receipt(db:Db,id:string):Receipt{
  const counts=db.prepare(`SELECT count(DISTINCT m.message_id) message_count,count(*) order_count FROM bulk_reminder_messages m
    JOIN bulk_reminder_orders o USING(message_id) WHERE m.batch_id=?`).get(id)!
  return {batch_id:id,mode:'MOCK',status:'SIMULATED',receipt_id:null,message_count:Number(counts.message_count),order_count:Number(counts.order_count)}
}
function confirm(db:Db,admin:string,key:string,body:Confirmation,plan:Pending|undefined,now:number){
  if(!body.confirm||!body.message.trim())invalid('请填写催办内容并确认。')
  const requestHash=hash([body.preview_id,body.message,body.acknowledge_repeats])
  return transaction(db,()=>{
    const prior=db.prepare(`SELECT batch_id,request_hash FROM bulk_reminder_batches WHERE operator_id=?
      AND (request_key=? OR preview_id=?) ORDER BY request_key=? DESC LIMIT 1`).get(admin,key,body.preview_id,key)
    if(prior){
      if(prior.request_hash!==requestHash)stale()
      return receipt(db,String(prior.batch_id))
    }
    if(!plan||plan.expires<=now||plan.admin!==admin)stale()
    const {result,people,routes,guard}=resolve(db,plan.selection)
    if(guard!==plan.guard||result.issues.length||!people.size)stale()
    if(result.repeat_count&&!body.acknowledge_repeats)invalid('请先核对已有催办记录。')
    const batch=randomUUID()
    db.prepare(`INSERT INTO bulk_reminder_batches(batch_id,operator_id,recipient_role,request_key,request_hash,preview_id,confirmed_at,message)
      VALUES(?,?,?,?,?,?,?,?)`).run(batch,admin,plan.selection.recipient_role,key,requestHash,body.preview_id,new Date(now).toISOString(),body.message.trim())
    const save=db.prepare(`INSERT INTO bulk_reminder_messages(message_id,batch_id,employee_id,recipient_no,recipient_name,mapping_id,mapping_version,test_recipient)
      VALUES(?,?,?,?,?,?,?,?)`)
    const link=db.prepare('INSERT INTO bulk_reminder_orders(message_id,record_id,order_no) VALUES(?,?,?)')
    for(const [employee,person] of people){
      const route=routes.get(employee)!,id=randomUUID()
      save.run(id,batch,employee,person.recipient_no,person.recipient_name,route.mapping_id,route.version,person.test_recipient??null)
      for(const o of person.orders)link.run(id,o.record_id,o.order_no)
      scheduleFeedback(db,{message:id},now)
    }
    return receipt(db,batch)
  })
}

function history(db:Db,q:Query):Model['BulkReminderPage']{
  checkQuery(q,['search','record_id','feedback'])
  const where=new Conditions()
  filterFeedback(where,'BULK',q.feedback)
  if(q.search)where.add(`(instr(m.recipient_no,?)>0 OR instr(m.recipient_name,?)>0 OR EXISTS
    (SELECT 1 FROM bulk_reminder_orders o WHERE o.message_id=m.message_id AND instr(o.order_no,?)>0))`,q.search,q.search,q.search)
  if(q.record_id)where.add(`EXISTS (SELECT 1 FROM bulk_reminder_orders o JOIN bulk_order_records b ON b.record_id=?
    WHERE o.message_id=m.message_id AND o.order_no=json_extract(b.fields_json,'$.order_no'))`,q.record_id)
  const orders=db.prepare(`SELECT o.order_no,o.record_id,r.group_id FROM bulk_reminder_orders o JOIN bulk_order_records r USING(record_id)
    WHERE o.message_id=? ORDER BY o.rowid`)
  return paged(db,q,'m.message_id,m.batch_id,m.recipient_no,m.recipient_name,m.mode,m.status,b.recipient_role,b.message,b.confirmed_at,a.username operator_name',
    'bulk_reminder_messages m JOIN bulk_reminder_batches b USING(batch_id) JOIN admin_accounts a ON b.operator_id=a.admin_id',
    where,'b.confirmed_at DESC,b.rowid DESC,m.rowid',r=>({...r,receipt_id:null,feedback:feedback(db,'BULK',String(r.message_id)),
      orders:orders.all(String(r.message_id))} as Model['BulkReminderMessage']))
}

const text={type:'string',minLength:1}
const schema=(properties:Record<string,object>,optional:string[]=[])=>({body:{type:'object',required:Object.keys(properties).filter(k=>!optional.includes(k)),additionalProperties:false,properties}})
export function bulkReminderRoutes(api:FastifyInstance,db:Db,now:()=>number){
  const pending=new Map<string,Pending>()
  const purge=()=>{for(const [key,plan] of pending)if(plan.expires<=now())pending.delete(key)}
  const timer=setInterval(purge,60000).unref()
  api.addHook('onClose',async()=>{clearInterval(timer);pending.clear()})
  api.get<{Querystring:Query}>('/bulk-reminders',async req=>read(db,()=>history(db,req.query)))
  api.post<{Body:Selection}>('/bulk-reminders/preview',{bodyLimit:1024*1024,schema:schema({
    snapshot:text,recipient_role:{type:'string',enum:['HANDLER','ACCEPTOR','ACCOUNT_MANAGER']},
    record_ids:{type:'array',minItems:1,uniqueItems:true,items:text},scope:{type:'string',enum:['SELECTED','EMPLOYEE']},
    selection_unit:{type:'string',enum:['ORDER','ROW']}
  },['selection_unit'])},async req=>{
    const {result,guard}=read(db,()=>resolve(db,req.body))
    if(result.issues.length||!result.order_count)return {...result,preview_id:null,expires_at:null}
    const id=randomUUID(),expires=now()+600000
    purge()
    while(pending.size>=32)pending.delete(pending.keys().next().value!)
    pending.set(id,{admin:req.admin!.admin_id,selection:req.body,expires,guard})
    return {...result,preview_id:id,expires_at:new Date(expires).toISOString()} satisfies Preview
  })
  api.post<{Body:Confirmation}>('/bulk-reminders/confirm',{schema:schema({
    preview_id:text,confirm:{type:'boolean',const:true},message:{...text,maxLength:1000},acknowledge_repeats:{type:'boolean'}
  })},async req=>{
    const key=req.headers['idempotency-key']
    if(typeof key!=='string'||!key.trim()||key.length>200)invalid('缺少有效的提交标识。')
    const id=req.body.preview_id
    const reply=confirm(db,req.admin!.admin_id,key,req.body,pending.get(id),now())
    pending.delete(id)
    return reply
  })
}

import {createHash, randomUUID} from 'node:crypto'
import type {FastifyInstance} from 'fastify'
import {transaction,type Db} from '../db/database.js'
import {checkTime,fieldKeys,invalid,OrderError,read,type Model,type Query} from './shared.js'
import {history,list,notifications,single,stages} from './queries.js'
import {districts} from './districts.js'
import {employees} from './employees.js'
import {identify} from './identity.js'

const writable=fieldKeys.filter(k=>k!=='serial_no')
const ownerKeys=['handler_no','handler_name']
const manualBody={type:'object',required:['fields'],additionalProperties:false,properties:{
  fields:{type:'object',required:ownerKeys,additionalProperties:false,properties:Object.fromEntries(
    writable.map(key=>[key,ownerKeys.includes(key)?{type:'string',pattern:'\\S',maxLength:128}:
      {anyOf:[{type:'string',maxLength:512},{type:'null'}]}])
  )},note:{type:'string',maxLength:1000}
}}

function create(db:Db,admin:string,key:string,body:Model['ManualCreate'],time:string){
  const fields=body.fields
  for(const value of [fields.accepted_at,fields.created_at_source])if(value!=null)checkTime(value)
  if(fields.period_ym!=null&&!/^\d{4}(0[1-9]|1[0-2])$/.test(fields.period_ym))invalid('年份应为有效年月 YYYYMM。')
  const no=fields.handler_no.trim(),name=fields.handler_name.trim()
  if(!no||!name)invalid('请填写受理工号和姓名。')
  const fingerprint=createHash('sha256').update(JSON.stringify([writable.map(k=>fields[k]??null),body.note??null])).digest('hex')
  return transaction(db,()=>{
    const prior=db.prepare('SELECT request_hash,response_json FROM manual_order_receipts WHERE admin_id=? AND request_key=?').get(admin,key)
    if(prior){
      if(prior.request_hash!==fingerprint)throw new OrderError(409,'KEY_REUSED','提交内容与首次请求不同，请核对已补录的工单。')
      return JSON.parse(String(prior.response_json)) as Model['WorkOrder']
    }
    if(fields.order_no!=null){
      const identity=identify(fields.order_no)
      if(identity.kind==='UNRESOLVED')invalid(identity.reason)
      if(db.prepare('SELECT 1 FROM work_orders WHERE order_no=?').get(identity.key))
        throw new OrderError(409,'DUPLICATE_ORDER','该订单号已存在，请查看已有公众工单。')
    }
    const employee=db.prepare('SELECT employee_id,name FROM employees WHERE employee_no=?').get(no)
    if(employee && employee.name!==name)throw new OrderError(409,'OWNER_CONFLICT','该受理工号对应的姓名不同，请核实后重试。')
    const eid=employee?String(employee.employee_id):randomUUID()
    if(!employee)db.prepare('INSERT INTO employees(employee_id,employee_no,name) VALUES(?,?,?)').run(eid,no,name)
    const order=randomUUID(),assignment=randomUUID()
    const keys=writable.filter(k=>!ownerKeys.includes(k))
    db.prepare(`INSERT INTO work_orders(work_order_id,origin,current_assignment_id,first_seen_at,${keys.join(',')})
      VALUES(?,'MANUAL',?,?,${keys.map(()=>'?').join(',')})`)
      .run(order,assignment,time,...keys.map(k=>fields[k]??null))
    db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,assigned_at,recorded_at)
      VALUES(?,?,?,?,?,'MANUAL',?,?,?)`).run(assignment,order,eid,no,name,admin,time,time)
    if(body.note?.trim())db.prepare(`INSERT INTO manual_work_order_notes(note_id,work_order_id,note,operator_id,recorded_at)
      VALUES(?,?,?,?,?)`).run(randomUUID(),order,body.note,admin,time)
    const receipt=single(db,order)
    db.prepare('INSERT INTO manual_order_receipts(admin_id,request_key,request_hash,order_id,response_json) VALUES(?,?,?,?,?)')
      .run(admin,key,fingerprint,order,JSON.stringify(receipt))
    return receipt
  })
}
export function orderRoutes(api:FastifyInstance,db:Db,now:()=>number){
  type Get={Querystring:Query,Params:{id:string}}
  api.get<Get>('/districts',async req=>read(db,()=>districts(db,req.query,now())))
  api.get<Get>('/employees',async req=>read(db,()=>employees(db,req.query,now())))
  api.get<Get>('/work-orders',async req=>read(db,()=>list(db,req.query)))
  api.post<{Body:Model['ManualCreate']}>('/work-orders',{schema:{body:manualBody},bodyLimit:65536},async(req,res)=>{
    const key=req.headers['idempotency-key']
    if(typeof key!=='string'||!key.trim()||key.length>200)invalid('缺少有效的提交标识。')
    const receipt=create(db,req.admin!.admin_id,key,req.body,new Date(now()).toISOString())
    return res.code(201).send(receipt)
  })
  api.get<Get>('/work-orders/:id',async req=>single(db,req.params.id))
  api.get<Get>('/work-orders/:id/stages',async req=>read(db,()=>stages(db,req.params.id,req.query)))
  for(const kind of ['changes','assignments'] as const){
    api.get<Get>('/work-orders/:id/'+kind,async req=>read(db,()=>history(db,req.params.id,req.query,kind)))
  }
  api.get<Get>('/notifications',async req=>read(db,()=>notifications(db,req.query)))
}

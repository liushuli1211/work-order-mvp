import type {FastifyInstance} from 'fastify'
import type {Db} from '../db/database.js'
import {invalid,type Model} from '../orders/shared.js'
import {preview,commitIntent,finishIntent} from './service.js'

function requestKey(key:string|undefined|string[]){
  if(typeof key!=='string'||!key.trim()||key.length>200)invalid('缺少有效的提交标识。')
  return key
}
const text={type:'string',minLength:1}
const schema=(properties:Record<string,object>)=>({body:{
  type:'object',required:Object.keys(properties),additionalProperties:false,properties
}})
export function reminderRoutes(api:FastifyInstance,db:Db,now:()=>number){
  api.post<{Body:Model['ReminderRequest']}>('/notifications/preview',{
    bodyLimit:1024*1024,schema:{body:{
      type:'object',required:['work_order_ids','message'],additionalProperties:false,properties:{
        work_order_ids:{type:'array',items:text,minItems:1,uniqueItems:true},message:{...text,maxLength:1000},all_for_employee_id:text
      }
    }}
  },async req=>preview(db,req.admin!.admin_id,requestKey(req.headers['idempotency-key']),req.body,now()))
  api.post<{Body:Model['ConfirmReminder']}>('/notifications/confirm',{
    schema:schema({preview_id:text,preview_version:text,confirm:{type:'boolean',const:true}})
  },async req=>{
    const admin=req.admin!.admin_id
    const group=commitIntent(db,admin,requestKey(req.headers['idempotency-key']),req.body,now())
    return finishIntent(db,admin,group,now())
  })
}

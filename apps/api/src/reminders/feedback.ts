import type {FastifyInstance} from 'fastify'
import {transaction,type Db} from '../db/database.js'
import {invalid,OrderError,type Conditions,type Model} from '../orders/shared.js'

const hour=3600000
type Category=Model['OrderCategory']
type Address={group:string,employee:string}|{message:string}

// Called inside the same transaction as the successful MOCK envelope. Neither
// failed attempts, pre-migration history nor retries create additional timers.
export function scheduleFeedback(db:Db,address:Address,now:number){
  const single='group' in address
  db.prepare('INSERT INTO mock_feedback(group_id,employee_id,message_id,created_ms,next_ms) VALUES(?,?,?,?,?)')
    .run(single?address.group:null,single?address.employee:null,single?null:address.message,now,now+hour)
}

export function runDueReminders(db:Db,now:number){
  if(!db.prepare('SELECT 1 FROM mock_feedback WHERE next_ms<=? LIMIT 1').get(now))return 0
  // Recheck while holding the write lock. After downtime, record one reminder
  // per outstanding envelope and start another full hour, never replay a backlog.
  return transaction(db,()=>{
    const saved=db.prepare(`INSERT INTO mock_hourly_reminders(feedback_id,due_ms,recorded_ms)
      SELECT id,next_ms,? FROM mock_feedback WHERE next_ms<=? AND received_ms IS NULL`).run(now,now)
    db.prepare('UPDATE mock_feedback SET next_ms=? WHERE next_ms<=? AND received_ms IS NULL').run(now+hour,now)
    return Number(saved.changes)
  })
}

const lookup={
  SINGLE:`SELECT f.id FROM mock_feedback f JOIN ding_notifications n USING(group_id,employee_id)
    WHERE n.notification_id=? AND n.mode='MOCK' AND n.status='SIMULATED'`,
  BULK:`SELECT id FROM mock_feedback WHERE message_id=?`
}
const iso=(ms:unknown)=>ms===null?null:new Date(Number(ms)).toISOString()
export function feedback(db:Db,category:Category,id:string):Model['MockFeedback']|undefined{
  const row=db.prepare(`SELECT received_ms,next_ms,count(h.feedback_id) n,max(h.recorded_ms) last
    FROM mock_feedback f LEFT JOIN mock_hourly_reminders h ON h.feedback_id=f.id
    WHERE f.id=(`+lookup[category]+') GROUP BY f.id').get(id)
  if(!row)return
  return {mode:'MOCK',state:row.received_ms===null?'PENDING':'RECEIVED',received_at:iso(row.received_ms),
    next_at:iso(row.next_ms),last_at:iso(row.last),reminder_count:Number(row.n)}
}
export function filterFeedback(where:Conditions,category:Category,state?:string){
  if(!state)return
  if(!['PENDING','RECEIVED'].includes(state))invalid()
  const join=category==='BULK'?'f.message_id=m.message_id':
    'f.group_id=ding_notifications.group_id AND f.employee_id=ding_notifications.employee_id'
  where.add('EXISTS (SELECT 1 FROM mock_feedback f WHERE '+join+' AND f.received_ms IS '+(state==='PENDING'?'':'NOT ')+'NULL)')
}

export function feedbackRoutes(api:FastifyInstance,db:Db,now:()=>number){
  // This is explicitly an ADMIN simulator. No unverified public callback endpoint.
  api.post<{Params:{category:Category,id:string}}>('/reminder-cards/:category/:id/mock-receive',{
    schema:{body:{type:'object',required:['action'],additionalProperties:false,properties:{action:{type:'string',const:'MOCK_RECEIVE'}}}}
  },async req=>{
    const {category,id}=req.params
    if(category!=='BULK'&&category!=='SINGLE'||Object.keys(req.query as object).length)invalid()
    return transaction(db,()=>{
      db.prepare('UPDATE mock_feedback SET received_ms=?,next_ms=NULL WHERE received_ms IS NULL AND id=('+lookup[category]+')').run(now(),id)
      const result=feedback(db,category,id)
      if(!result)throw new OrderError(404,'NO_MOCK_FEEDBACK','该通知未启用模拟回执。')
      return result
    })
  })
  let timer:ReturnType<typeof setInterval>|undefined
  const tick=()=>{
    try{runDueReminders(db,now())}
    catch{api.log.error('模拟提醒未写入，下次检查时重试。')}
  }
  api.addHook('onReady',async()=>{tick();timer=setInterval(tick,10000).unref()})
  api.addHook('onClose',async()=>{clearInterval(timer)})
}

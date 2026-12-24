import type {Db} from '../db/database.js'
import type {Model} from './shared.js'

type Timing=Model['EmployeeTiming']
export const emptyTiming=():Timing=>({
  messages:0,received:0,avg_receipt_ms:null,longest_pending_ms:null,
  orders:0,updated:0,avg_update_ms:null,longest_unchanged_ms:null,
  oldest_unchanged_order:null,last_reminded_at:null
})

// Hold the current assignment fixed. A reminder to an earlier owner, even one with the
// same display name, must never start a clock for the new assignment.
export function employeeTiming(db:Db,matched:string,values:string[],from:string,until:string,now:number){
  const rows=db.prepare(`${matched}, linked AS (
    SELECT m.employee_id,m.work_order_id,m.order_no,f.id,f.created_ms,
      CASE WHEN f.received_ms BETWEEN f.created_ms AND ? THEN f.received_ms END AS received_ms
    FROM matched m JOIN ding_notifications n ON n.work_order_id=m.work_order_id
      AND n.assignment_id=m.assignment_id AND n.employee_id=m.employee_id
    JOIN mock_feedback f ON f.group_id=n.group_id AND f.employee_id=n.employee_id
    WHERE n.mode='MOCK' AND n.status='SIMULATED' AND f.created_ms>=? AND f.created_ms<? AND f.created_ms<=?
  ), messages AS (
    SELECT DISTINCT employee_id,id,created_ms,received_ms FROM linked
  ), first_reminders AS (
    SELECT employee_id,work_order_id,order_no,min(created_ms) AS started FROM linked
    GROUP BY employee_id,work_order_id,order_no
  ), changes AS (
    SELECT c.work_order_id,cast(round(unixepoch(c.observed_at,'subsec')*1000) AS integer) AS changed
    FROM work_order_change_logs c
    WHERE c.object_type IN ('ORDER','STAGE') AND c.field IN ('status_code','status_text','stage_name')
      AND c.before_value IS NOT c.after_value AND trim(c.after_value)<>''
  ), orders AS (
    SELECT r.employee_id,r.work_order_id,r.order_no,r.started,min(c.changed) AS changed
    FROM first_reminders r LEFT JOIN changes c ON c.work_order_id=r.work_order_id AND c.changed>r.started AND c.changed<=?
    GROUP BY r.employee_id,r.work_order_id,r.order_no,r.started
  ), events AS (
    SELECT employee_id,'message' AS kind,created_ms AS started,received_ms AS finished,NULL AS number FROM messages
    UNION ALL SELECT employee_id,'order',started,changed,order_no FROM orders
  ), totals AS (
    SELECT employee_id,kind,started,finished,number FROM events
    UNION ALL SELECT NULL,kind,started,finished,number FROM events
  ), ranked AS (
    SELECT *,row_number() OVER(PARTITION BY employee_id,kind,finished IS NULL ORDER BY started,number) AS position FROM totals
  )
  SELECT employee_id,
    count(*) FILTER(WHERE kind='message') AS messages,
    count(*) FILTER(WHERE kind='message' AND finished>=started) AS received,
    round(avg(finished-started) FILTER(WHERE kind='message' AND finished>=started)) AS avg_receipt_ms,
    ?-min(started) FILTER(WHERE kind='message' AND finished IS NULL) AS longest_pending_ms,
    count(*) FILTER(WHERE kind='order') AS orders,
    count(*) FILTER(WHERE kind='order' AND finished IS NOT NULL) AS updated,
    round(avg(finished-started) FILTER(WHERE kind='order')) AS avg_update_ms,
    ?-min(started) FILTER(WHERE kind='order' AND finished IS NULL) AS longest_unchanged_ms,
    max(number) FILTER(WHERE kind='order' AND finished IS NULL AND position=1) AS oldest_unchanged_order,
    strftime('%Y-%m-%dT%H:%M:%fZ',max(started)/1000.0,'unixepoch') AS last_reminded_at
  FROM ranked GROUP BY employee_id`).all(...values,now,Date.parse(from),Date.parse(until),now,now,now,now) as (Timing&{employee_id:string|null})[]
  const results=new Map<string|null,Timing>()
  for(const {employee_id,...metrics} of rows)results.set(employee_id,metrics)
  return results
}

// Compare individual averages so a single high-volume person cannot set the benchmark.
// A relative difference is a conversation starter, never an SLA or a completion verdict.
const rules={min_samples:3,min_people:3,margin_percent:25,min_gap_ms:60000}
type Staff=Pick<Model['Employee'],'name'|'employee_id'|'employee_no'>
export function weeklyFollowUp(db:Db,matched:string,values:string[],now:number,
  restrict:(person:Staff)=>boolean=()=>true):Model['EmployeeFollowUp']{
  const start=new Date(now)
  start.setHours(0,0,0,0)
  start.setDate(start.getDate()-6)
  const period_from=start.toISOString(),period_until=new Date(now+1).toISOString()
  const times=employeeTiming(db,matched,values,period_from,period_until,now)
  const sample=[...times].flatMap(([key,t])=>key===null?[]:[t])
  const benchmark=(values:number[])=>{
    if(values.length<rules.min_people)return null
    values.sort((a,b)=>a-b)
    const mid=Math.floor(values.length/2)
    return values.length%2?values[mid]:Math.round((values[mid]+values[mid-1])/2)
  }
  const receipts=sample.flatMap(t=>t.received>=rules.min_samples&&t.avg_receipt_ms!==null?[t.avg_receipt_ms]:[])
  const updates=sample.flatMap(t=>t.updated>=rules.min_samples&&t.avg_update_ms!==null?[t.avg_update_ms]:[])
  const receipt_median_ms=benchmark(receipts),update_median_ms=benchmark(updates)
  const slower=(n:number,avg:number|null,median:number|null)=>
    n>=rules.min_samples&&avg!==null&&median!==null&&avg-median>=Math.max(rules.min_gap_ms,median*rules.margin_percent/100)
  const result:Model['EmployeeFollowUp']={...rules,period_from,period_until,receipt_median_ms,update_median_ms,
    receipt_people:receipts.length,update_people:updates.length,observed_people:0,slow_people:0,pending:0,unchanged:0,items:[]}
  if(!sample.length)return result
  const people=db.prepare(matched+' SELECT DISTINCT employee_id,employee_no,name FROM matched').all(...values) as Staff[]
  for(const person of people){
    const timing=times.get(person.employee_id)
    if(!timing||!restrict(person))continue
    result.observed_people++
    result.pending+=timing.messages-timing.received
    result.unchanged+=timing.orders-timing.updated
    const slower_receipt=slower(timing.received,timing.avg_receipt_ms,receipt_median_ms)
    const slower_update=slower(timing.updated,timing.avg_update_ms,update_median_ms)
    // Open receipts reach the existing reminder interval. Keep them out of completed averages.
    const waiting=(timing.longest_pending_ms??0)>=3600000
    if(slower_receipt||slower_update)result.slow_people++
    if(slower_receipt||slower_update||waiting)result.items.push({...person,timing,slower_receipt,slower_update,waiting})
  }
  type Entry=typeof result.items[number]
  const delay=(e:Entry)=>Math.max(e.slower_update?e.timing.avg_update_ms!-(update_median_ms??0):0,
    e.slower_receipt?e.timing.avg_receipt_ms!-(receipt_median_ms??0):0)
  result.items.sort((a,b)=>delay(b)-delay(a)||(b.timing.longest_pending_ms??0)-(a.timing.longest_pending_ms??0)
    ||a.employee_no.localeCompare(b.employee_no))
  return result
}

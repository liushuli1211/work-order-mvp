import type { components } from '@orders/contracts'
import {snapshot} from './shared.js'
import type { Db } from '../db/database.js'

type Schemas = components['schemas']
type Change = Omit<Schemas['Change'],'row_ids'> & {row_ids:string}

// Unfiltered, read-only workspace totals. No business day cut-off, status mapping or inferred reminders.
export function workspaceOverview(db:Db, now:number):Schemas['Overview'] {
  db.exec('BEGIN')
  try {
    const until=new Date(now).toISOString()
    const first=db.prepare(`SELECT min(datetime(t)) AS start FROM (
      SELECT first_seen_at AS t FROM work_orders
      UNION ALL SELECT observed_at FROM work_order_change_logs
      UNION ALL SELECT created_at FROM registry_versions
    )`).get()!
    const from=new Date(Math.min(Date.parse(String(first.start).replace(' ','T')+'Z'),now-1)).toISOString()
    const last=db.prepare(`SELECT committed_at FROM work_order_import_batches
      WHERE status='COMMITTED' ORDER BY julianday(committed_at) DESC LIMIT 1`).get()
    const stats=db.prepare(`SELECT count(*) AS total,
      count(DISTINCT CASE WHEN trim(w.district)<>'' THEN w.district END) AS district_count,
      count(DISTINCT a.employee_id) AS employee_count
      FROM work_orders w JOIN work_order_assignments a ON w.current_assignment_id=a.assignment_id`).get()!
    const changes=db.prepare(`SELECT count(DISTINCT work_order_id) AS changed,
      count(DISTINCT CASE WHEN field='status_code' AND object_type='ORDER'
        AND before_value IS NOT after_value THEN work_order_id END) AS status_changed
      FROM work_order_change_logs`).get()!
    const by=(column:'status_code'|'business_type'|'district'|'employee_id')=>{
      const source=column==='employee_id'?'work_order_assignments WHERE active=1':'work_orders'
      return db.prepare(`SELECT ${column} AS value, count(*) AS count FROM ${source}
        GROUP BY ${column} ORDER BY count DESC,value`).all() as Schemas['Bucket'][]
    }
    const stages=db.prepare(`SELECT stage_name, count(DISTINCT work_order_id) AS order_count, count(*) AS record_count
      FROM work_order_stages GROUP BY stage_name ORDER BY record_count DESC,stage_name`).all() as Schemas['StageBucket'][]
    const recent=db.prepare(`SELECT change_id,work_order_id,version,object_type,stage_record_id,field,
      before_value AS "before",after_value AS "after",observed_at,operator_id,source,batch_id,row_ids
      FROM work_order_change_logs ORDER BY julianday(observed_at) DESC,change_id DESC LIMIT 8`).all() as Change[]
    const activity=db.prepare(`WITH RECURSIVE days(day) AS (
      SELECT date(?,'localtime','-6 days') UNION ALL SELECT date(day,'+1 day') FROM days WHERE day<date(?,'localtime')
    ), new_counts AS (
      SELECT date(first_seen_at,'localtime') AS day,count(*) AS created FROM work_orders GROUP BY day
    ), changes AS (
      SELECT date(observed_at,'localtime') AS day,count(DISTINCT work_order_id) AS changed FROM work_order_change_logs GROUP BY day
    ) SELECT day,coalesce(created,0) AS created,coalesce(changed,0) AS changed FROM days
      LEFT JOIN new_counts USING(day) LEFT JOIN changes USING(day) ORDER BY day`).all(until,until) as {day:string,created:number,changed:number}[]
    const synthetic=db.prepare(`SELECT count(*) AS n FROM work_orders w JOIN work_order_import_batches b
      ON w.batch_id=b.batch_id WHERE b.dataset='LOCAL-SYNTHETIC'`).get()!
    const data:Schemas['Overview']={
      category:'SINGLE',bulk_record_count:Number(db.prepare('SELECT count(*) n FROM bulk_order_records').get()!.n),
      bulk_order_count:Number(db.prepare("SELECT count(DISTINCT json_extract(fields_json,'$.order_no')) n FROM bulk_order_records").get()!.n),
      last_imported_at:last ? String(last.committed_at) : null,
      snapshot:snapshot(db),daily_activity:activity,synthetic_count:Number(synthetic.n),period_from:from,period_until:until,
      total:Number(stats.total),employee_count:Number(stats.employee_count),district_count:Number(stats.district_count),
      by_status:by('status_code'),by_district:by('district'),by_business_type:by('business_type'),
      by_employee_id:by('employee_id'),by_stage:stages,
      new_orders:Number(stats.total),changed_orders:Number(changes.changed),
      status_changed_orders:Number(changes.status_changed),pending_reminders:null,
      recent_changes:recent.map(r=>({...r,row_ids:JSON.parse(r.row_ids) as string[]}))
    }
    db.exec('COMMIT')
    return data
  } catch (e) {
    if(db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}

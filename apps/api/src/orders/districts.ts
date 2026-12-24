import type {Db} from '../db/database.js'
import {orderFilter,orderSource,statusChange,unchangedAt} from './queries.js'
import {pageInfo,period,raw,type Model,type Query} from './shared.js'

type District=Model['District']
type Scope={district:string|null,all_districts:number}
type Counts=Omit<Model['DistrictSummary'],'by_status'|'by_stage'>&Scope

export function districts(db:Db,query:Query,now:number):Model['DistrictPage']{
  const q:Query=period(query,now)
  const filter=orderFilter(q,'districts')
  const info=pageInfo(db,q)
  const {period_from,period_until,unchanged_before}=q
  const page=Number(q.page??1),page_size=Number(q.page_size??30)
  // Exactly one row per matched work order. Changes and stage rows never multiply that set.
  const matched=`WITH matched AS (
    SELECT w.work_order_id,${raw('w.district')} AS district,${raw('w.status_code')} AS status_code,
      a.employee_id,w.first_seen_at,w.last_changed_at,b.dataset
    FROM ${orderSource} WHERE ${filter.sql}
  )`
  const totals=`count(*) AS total,count(DISTINCT employee_id) AS employee_count,
    count(DISTINCT district) AS district_count,count(*) FILTER(WHERE dataset='LOCAL-SYNTHETIC') AS synthetic_count,
    count(*) FILTER(WHERE is_new) AS new_orders,count(changed) AS changed_orders,
    count(*) FILTER(WHERE status_changed) AS status_changed_orders,
    ${unchanged_before?'count(*) FILTER(WHERE inactive)':'NULL'} AS unchanged_orders`
  const counts=db.prepare(`${matched}, events AS (
      SELECT c.work_order_id,1 AS changed,max(${statusChange}) AS status_changed
      FROM work_order_change_logs c
      WHERE julianday(c.observed_at)>=julianday(?) AND julianday(c.observed_at)<julianday(?) GROUP BY c.work_order_id
    ), metrics AS (
      SELECT w.*,e.changed,e.status_changed,
        julianday(w.first_seen_at)>=julianday(?) AND julianday(w.first_seen_at)<julianday(?) AS is_new,
        ${unchangedAt} AS inactive
      FROM matched w LEFT JOIN events e USING(work_order_id)
    )
    SELECT 1 AS all_districts,NULL AS district,${totals} FROM metrics
    UNION ALL SELECT 0,district,${totals} FROM metrics GROUP BY district
    ORDER BY all_districts DESC,total DESC,district ASC`)
    .all(...filter.values,period_from,period_until,period_from,period_until,unchanged_before??null) as Counts[]
  const [{all_districts,district,...overall},...groups]=counts
  const summary:Model['DistrictSummary']={...overall,by_status:[],by_stage:[]}
  const byDistrict=new Map<string|null,District>()
  for(const {all_districts,district_count,synthetic_count,...values} of groups.slice((page-1)*page_size,page*page_size)){
    byDistrict.set(values.district,{...values,by_status:[],by_stage:[]})
  }
  // Totals include every page. An empty district is a real bucket, distinct from the total.
  const scope=(row:Scope)=>row.all_districts?summary:byDistrict.get(row.district)
  if(summary.total){
    const statuses=db.prepare(`${matched}
      SELECT 1 AS all_districts,NULL AS district,status_code AS value,count(*) AS count FROM matched GROUP BY status_code
      UNION ALL SELECT 0,district,status_code,count(*) FROM matched GROUP BY district,status_code
      ORDER BY count DESC,value`).all(...filter.values) as (Scope&Model['Bucket'])[]
    for(const row of statuses)scope(row)?.by_status.push({value:row.value,count:row.count})
    const stages=db.prepare(`${matched}, observations AS (
        SELECT m.district,m.work_order_id,${raw('s.stage_name')} AS stage_name
        FROM matched m JOIN work_order_stages s USING(work_order_id)
      )
      SELECT 1 AS all_districts,NULL AS district,stage_name,count(DISTINCT work_order_id) AS order_count,
        count(*) AS record_count FROM observations GROUP BY stage_name
      UNION ALL SELECT 0,district,stage_name,count(DISTINCT work_order_id),count(*) FROM observations
        GROUP BY district,stage_name ORDER BY order_count DESC,stage_name`).all(...filter.values) as (Scope&Model['StageBucket'])[]
    for(const row of stages){
      const {stage_name,order_count,record_count}=row
      scope(row)?.by_stage.push({stage_name,order_count,record_count})
    }
  }
  const channels=(column:'channel_dept'|'channel_grid')=>{
    const limit=column==='channel_grid'&&q.channel_dept
    return db.prepare(`SELECT DISTINCT ${column} AS value FROM work_orders WHERE trim(${column})<>''
      ${limit?'AND channel_dept=?':''} ORDER BY value`).all(...(limit?[limit]:[])).map(r=>String(r.value))
  }
  return {...info,summary,items:Array.from(byDistrict.values()),page,page_size,total:groups.length,period_from,period_until,
    channel_departments:channels('channel_dept'),channel_grids:channels('channel_grid')}
}

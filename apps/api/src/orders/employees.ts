import type {Db} from '../db/database.js'
import {employeeTiming,emptyTiming,weeklyFollowUp} from './employeeTiming.js'
import {orderFilter,orderSource,statusChange} from './queries.js'
import {pageInfo,period,raw,type Model,type Query} from './shared.js'

type Employee=Model['Employee']
type Counts=Omit<Employee,'timing'|'by_stage'|'by_status'|'districts'>
type Summary=Model['EmployeePage']['summary']
type Owner={employee_id:string}

function matching(where:string){
  return `WITH matched AS (
    SELECT w.work_order_id,w.order_no,a.assignment_id,a.employee_id,e.employee_no,e.name,${raw('w.district')} AS district,
      ${raw('w.status_code')} AS status_code,w.first_seen_at,w.last_changed_at,b.dataset
    FROM ${orderSource} JOIN employees e ON e.employee_id=a.employee_id WHERE ${where}
  )`
}

export function followUp(db:Db,q:Query,now:number,mode:'employees'|'list'='employees'){
  const peers={...q}
  delete peers.employee_id
  if(mode==='employees'){
    delete peers.search
    delete peers.employee_no
    delete peers.name
  }else delete peers.owner
  const filter=orderFilter(peers,mode)
  const key=mode==='employees'?q.search:q.owner
  return weeklyFollowUp(db,matching(filter.sql),filter.values,now,p=>
    (!q.employee_id||q.employee_id===p.employee_id)&&(!q.employee_no||q.employee_no===p.employee_no)&&
    (!q.name||p.name.includes(q.name))&&(!key||p.employee_no.includes(key)||p.name.includes(key)))
}

export function employees(db:Db,query:Query,now:number):Model['EmployeePage']{
  const q=period(query,now)
  const filter=orderFilter(q,'employees')
  const info=pageInfo(db,q)
  const page=Number(q.page??1),page_size=Number(q.page_size??30)
  const {period_from,period_until}=q
  if(q.employee_no)filter.add('e.employee_no=?',q.employee_no)
  if(q.name)filter.add('instr(e.name,?)>0',q.name)
  if(q.search)filter.add('(instr(e.name,?)>0 OR instr(e.employee_no,?)>0)',q.search,q.search)

  // Start with the current assignment only. No grouping by display name, order number or import row.
  const matched=matching(filter.sql)
  // One event row per order. The latest change covers all history, independent of the selected period.
  const counts=db.prepare(`${matched}, history AS (
    SELECT c.work_order_id,max(julianday(c.observed_at)) AS last_at,
      max(julianday(c.observed_at)>=julianday(?) AND julianday(c.observed_at)<julianday(?)) AS changed,
      max(${statusChange} AND julianday(c.observed_at)>=julianday(?) AND julianday(c.observed_at)<julianday(?)) AS status_changed
    FROM work_order_change_logs c JOIN matched m USING(work_order_id) GROUP BY c.work_order_id
  ), grouped AS (
    SELECT m.employee_id,m.employee_no,m.name,count(*) AS total,
      count(*) FILTER(WHERE julianday(m.first_seen_at)>=julianday(?) AND julianday(m.first_seen_at)<julianday(?)) AS new_orders,
      count(*) FILTER(WHERE h.changed) AS changed_orders,count(*) FILTER(WHERE h.status_changed) AS status_changed_orders,
      count(*) FILTER(WHERE m.dataset='LOCAL-SYNTHETIC') AS synthetic_count,
      strftime('%Y-%m-%dT%H:%M:%fZ',max(CASE WHEN h.last_at>julianday(m.last_changed_at) THEN h.last_at
        ELSE coalesce(julianday(m.last_changed_at),h.last_at) END)) AS last_changed_at
    FROM matched m LEFT JOIN history h USING(work_order_id) GROUP BY m.employee_id
  ), current_page AS (
    SELECT * FROM grouped ORDER BY employee_no LIMIT ? OFFSET ?
  )
  SELECT NULL AS employee_id,NULL AS employee_no,NULL AS name,coalesce(sum(total),0) AS total,
    coalesce(sum(new_orders),0) AS new_orders,coalesce(sum(changed_orders),0) AS changed_orders,
    coalesce(sum(status_changed_orders),0) AS status_changed_orders,coalesce(sum(synthetic_count),0) AS synthetic_count,
    NULL AS last_changed_at,count(*) AS people FROM grouped
  UNION ALL SELECT *,0 FROM current_page ORDER BY employee_no`).all(...filter.values,
    period_from,period_until,period_from,period_until,period_from,period_until,page_size,(page-1)*page_size)
  const [all,...rows]=counts as (Counts&Summary&{people:number})[]
  const {total,new_orders,changed_orders,status_changed_orders,synthetic_count}=all
  const summary={total,new_orders,changed_orders,status_changed_orders,synthetic_count}
  const timings=employeeTiming(db,matched,filter.values,period_from,period_until,now)
  const people=new Map<string,Employee>()
  for(const {people:unused,synthetic_count:local,...row} of rows){
    people.set(row.employee_id,{...row,timing:timings.get(row.employee_id)??emptyTiming(),districts:[],by_status:[],by_stage:[]})
  }

  // Limit the three distributions to this page, with one query per dimension, not per person.
  if(people.size){
    const ids=Array.from(people.keys())
    const params=[...filter.values,...ids]
    const subset=`${matched}, scoped AS (SELECT * FROM matched WHERE employee_id IN (${ids.map(()=>'?').join(',')}))`
    const districts=db.prepare(`${subset} SELECT DISTINCT employee_id,district FROM scoped
      WHERE district IS NOT NULL ORDER BY district`).all(...params) as (Owner&{district:string})[]
    for(const d of districts)people.get(d.employee_id)!.districts.push(d.district)
    const statuses=db.prepare(`${subset} SELECT employee_id,status_code AS value,count(*) AS count
      FROM scoped GROUP BY employee_id,status_code ORDER BY count DESC,value`).all(...params) as (Owner&Model['Bucket'])[]
    for(const {employee_id,...bucket} of statuses)people.get(employee_id)!.by_status.push(bucket)
    const stages=db.prepare(`${subset} SELECT o.employee_id,${raw('s.stage_name')} AS stage_name,
        count(DISTINCT o.work_order_id) AS order_count,count(*) AS record_count
      FROM scoped o JOIN work_order_stages s USING(work_order_id)
      GROUP BY o.employee_id,${raw('s.stage_name')} ORDER BY order_count DESC,stage_name`).all(...params) as (Owner&Model['StageBucket'])[]
    for(const {employee_id,...bucket} of stages)people.get(employee_id)!.by_stage.push(bucket)
  }
  const options=(key:'district'|'status_code')=>db.prepare(`SELECT ${key} AS value FROM work_orders
    WHERE trim(${key})<>'' GROUP BY ${key} ORDER BY ${key==='district'?'value':'count(*) DESC,value'}`).all().map(r=>String(r.value))
  return {...info,follow_up:followUp(db,q,now),timing:timings.get(null)??emptyTiming(),items:Array.from(people.values()),total:all.people,summary,page,page_size,period_from,period_until,
    available_districts:options('district'),available_statuses:options('status_code')}
}

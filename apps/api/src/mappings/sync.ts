import {createHash} from 'node:crypto'
import type {Db} from '../db/database.js'
import type {Model} from '../orders/shared.js'
import {bulkFilter} from '../orders/bulk.js'
import {listing,plan,type Source} from './service.js'
import type {Contact} from './directory.js'

type Match=Model['DirectoryMatch']
type Origin=Model['DirectoryPreview']['source']
type Target={name:string,no:string,sources:Set<string>,demo:boolean}
const valid=(v:string)=>!!v.trim()&&!/[＊*]/.test(v)
function index<T>(rows:Iterable<T>,value:(r:T)=>string){
  const found=new Map<string,T[]>()
  for(const r of rows){
    const key=value(r)
    if(!key)continue
    if(!found.has(key))found.set(key,[])
    found.get(key)!.push(r)
  }
  return found
}

// Match against the current public assignment and every person in a bulk order's latest batch.
// A manager's name alone never licenses guessing an employee number.
export function targets(db:Db){
  const roster=listing(db,{},true).items
  const people=new Map<string,Target>(),managers=new Map<string,boolean>()
  const synthetic=new Set(db.prepare(`SELECT DISTINCT i.employee_id FROM employee_ding_identities i
    JOIN employees e USING(employee_id) LEFT JOIN identity_details d USING(mapping_id)
    WHERE i.ding_user_id='MOCK-'||e.employee_no AND
    (i.mapping_id='local-map-'||e.employee_id OR d.remark='本机虚拟大宗员工')`).all().map(r=>r.employee_id))
  function add(no:string,name:string,source:string,demo:boolean){
    if(!name&&!no)return
    const key=JSON.stringify([no,name])
    const target=people.get(key)??{no,name,sources:new Set<string>(),demo:false}
    target.sources.add(source)
    target.demo||=demo
    people.set(key,target)
  }
  for(const r of roster)add(r.employee_no,r.name,'员工表',synthetic.has(r.employee_id))
  for(const row of db.prepare(`SELECT DISTINCT a.owner_no no,a.owner_name name,b.dataset FROM work_order_assignments a
    LEFT JOIN work_order_import_batches b ON a.batch_id=b.batch_id WHERE a.active=1`).all())
    add(String(row.no),String(row.name),'公众受理',row.dataset==='LOCAL-SYNTHETIC')
  const {index:latest}=bulkFilter(db,{view:'ORDERS'})
  const rows=db.prepare(`WITH current AS (
      SELECT json_extract(fields_json,'$.order_no') number,coalesce(batch_id,record_id) batch
      FROM bulk_order_records WHERE seq IN (SELECT value FROM json_each(?)))
    SELECT DISTINCT r.current_handler_no no,json_extract(r.fields_json,'$.current_handler_name') name,
      json_extract(r.fields_json,'$.account_manager') manager,json_extract(r.fields_json,'$.acceptor_no') acceptor,b.request_key
    FROM bulk_order_records r JOIN current c ON json_extract(r.fields_json,'$.order_no')=c.number
      AND coalesce(r.batch_id,r.record_id)=c.batch LEFT JOIN order_file_batches b ON r.batch_id=b.batch_id`).all(latest!.currentIds)
  const byNo=index(roster,r=>r.employee_no)
  for(const row of rows){
    const no=String(row.no??''),name=String(row.name??''),manager=String(row.manager??''),demo=row.request_key==='LOCAL-SYNTHETIC-BULK-V1'
    if(name||no)add(no,name||byNo.get(no)?.[0].name||'','大宗处理',demo)
    const acceptor=String(row.acceptor??'')
    if(acceptor)add(acceptor,byNo.get(acceptor)?.[0].name||'','大宗受理',demo)
    if(manager)managers.set(manager,demo||!!managers.get(manager))
  }
  const byName=index(people.values(),r=>r.name)
  for(const [name,demo] of managers){
    const local=byName.get(name)
    if(!local)add('',name,'客户经理',demo)
    else for(const p of local){p.sources.add('客户经理');p.demo||=demo}
  }
  const list=[...people.values()]
  const guard=createHash('sha256').update(JSON.stringify([roster.map(r=>[r.employee_id,r.mapping_id]),
    list.map(t=>[t.no,t.name,t.demo,[...t.sources]])])).digest('hex')
  return {list,byNo,guard,synthetic}
}

export function matchDirectory(db:Db,origin:Origin,contacts:Contact[]){
  const {list,byNo,guard,synthetic}=targets(db)
  // Only previously seeded demo employees can be restored by the offline directory.
  if(origin==='DEMO')contacts=list.filter(t=>t.demo&&synthetic.has(byNo.get(t.no)?.[0].employee_id??'')&&valid(t.no)&&valid(t.name))
    .map(t=>({name:t.name,no:t.no,id:'MOCK-'+t.no,department:'本机模拟'}))
  const byName=index(list,t=>t.name),byStaff=index(list,t=>t.no)
  // A user may belong to several departments. Merge only the same name, number and UserID.
  const distinct=new Map<string,Contact>()
  for(const c of contacts){
    const key=JSON.stringify([c.name,c.no,c.id]),old=distinct.get(key)
    if(!old)distinct.set(key,{...c})
    else if(c.department&&old.department!==c.department)old.department=[old.department,c.department].filter(Boolean).join(' / ')
  }
  const names=index(distinct.values(),c=>c.name),ids=index(distinct.values(),c=>c.id),staff=index(distinct.values(),c=>c.no)
  const items:Match[]=[],proposed:Source[]=[]
  for(const target of list){
    const {name,no,demo,sources}=target
    if(origin==='DEMO'?!demo:demo&&!names.has(name))continue
    const local=byNo.get(no)??[]
    const row:Match={name,employee_no:no,original:local[0]?.ding_user_id??'',ding_user_id:'',department:'',
      state:'conflict',reason:'',source:[...sources].filter(s=>s!=='员工表').join('、')||'员工表'}
    items.push(row)
    const matches=names.get(name)??[]
    if(demo&&origin!=='DEMO'){row.reason='虚拟员工仅使用模拟通讯录';continue}
    if(!valid(name)){row.state='missing';row.reason='缺少可核对的姓名';continue}
    if((byName.get(name)?.length??0)>1){row.reason='工单或员工表有重名';continue}
    if((byStaff.get(no)?.length??0)>1){row.reason='同一工号对应多个姓名';continue}
    if(local.length>1){row.reason='已有多条映射';continue}
    if(!matches.length){row.state='missing';row.reason='通讯录未匹配';continue}
    if(matches.length>1){row.reason='通讯录有重名或工号冲突';continue}
    const person=matches[0]
    row.department=person.department
    row.ding_user_id=person.id
    if(!valid(person.id)||ids.get(person.id)?.length!==1){row.reason='UserID 无效或对应多人';continue}
    if(person.no&&(!valid(person.no)||staff.get(person.no)?.length!==1)){row.reason='通讯录工号无效或重复';continue}
    if(!no&&sources.has('客户经理')&&sources.size===1)row.employee_no=person.no
    if(!valid(row.employee_no)){row.reason='缺少可核对的工号';continue}
    if(person.no&&row.employee_no!==person.no){row.reason='通讯录工号 '+person.no+' 不一致';continue}
    if(!no&&byStaff.has(row.employee_no)){row.reason='该工号已对应其他姓名';continue}
    if(row.original){
      if(row.original===person.id){row.state='same';row.reason='已一致'}
      else row.reason='已有不同 ID，需手动核对'
      continue
    }
    proposed.push({row:items.length,name,employee_no:row.employee_no,ding_user_id:person.id,district:'',remark:'',issue:''})
  }
  const check=plan(db,proposed)
  const source=proposed.filter((s,i)=>{
    const match=items[s.row-1],decision=check.items[i]
    if(decision.action!=='create'){match.reason=decision.issue||'已存在映射';return false}
    match.state='ready'
    match.reason=decision.new_employee?'新增员工并补齐':'补齐空缺'
    return true
  })
  const counts={ready:0,same:0,missing:0,conflict:0}
  for(const item of items)counts[item.state]++
  return {items,counts,guard,source,signature:plan(db,source).signature}
}

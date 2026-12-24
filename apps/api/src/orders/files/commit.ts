import {demoBooks} from './demoBooks.js'
import {randomUUID} from 'node:crypto'
import {transaction,type Db} from '../../db/database.js'
import {appendHeaders,latestVersion,type Category} from '../../db/registry.js'
import {fieldKeys,invalid,OrderError,snapshot,type Model} from '../shared.js'
import {analyze,type FileData,type Source} from './parse.js'

export type Pending={admin:string,id:string,expires:number,file:FileData,hash:string,name:string,ownerNames:Map<string,string>,revision?:string}
type Receipt=Model['OrderFileReceipt']
const projection=`SELECT b.batch_id,b.file_name,b.category,b.registry_version,b.row_count,b.group_count,b.committed_at,
  a.username operator FROM order_file_batches b JOIN admin_accounts a ON a.admin_id=b.operator_id`
export function history(db:Db,category?:Category){
  return {items:db.prepare(projection+(category?' WHERE category=?':'')+' ORDER BY committed_at DESC,b.rowid DESC LIMIT 100')
    .all(...(category?[category]:[])) as Receipt[]}
}
export function prior(db:Db,category:Category,hash:string){
  return db.prepare(projection+' WHERE b.category=? AND b.file_hash=?').get(category,hash) as Receipt|undefined
}
function stale():never{throw new OrderError(409,'STALE_IMPORT','预览已失效或数据已变化，请重新选择文件核对。')}
type Write={db:Db,plan:Pending,batch:string,version:number,at:string,groups:Map<string,Source[]>}

function singleRows({db,plan,batch,version,at,groups}:Write){
  const {file,admin}=plan
  db.prepare(`INSERT INTO work_order_import_batches
    (batch_id,batch_no,dataset,file_name,storage_key,sha256,rule_version,operator_id,created_at,status)
    VALUES(?,?,?,?,?,?,?,?,?,'RECEIVED')`).run(batch,batch,demoBooks.SINGLE.includes(plan.hash)?'LOCAL-SYNTHETIC':'SINGLE',plan.name,'local-rows/'+batch,plan.hash,version,admin,at)
  const master=fieldKeys.filter(k=>k!=='handler_no'&&k!=='handler_name')
  const employee=db.prepare('SELECT employee_id FROM employees WHERE employee_no=?')
  const person=db.prepare('INSERT INTO employees VALUES(?,?,?)')
  const order=db.prepare('INSERT INTO work_orders(work_order_id,origin,current_assignment_id,first_seen_at,batch_id,ambiguous_fields,'+
    master.join(',')+") VALUES(?,'EXCEL',?,?,?,?,"+master.map(()=>'?').join(',')+')')
  const existing=db.prepare(`SELECT w.*,a.owner_no AS handler_no,a.owner_name AS handler_name
    FROM work_orders w JOIN work_order_assignments a ON a.assignment_id=w.current_assignment_id WHERE w.order_no=?`)
  const update=db.prepare(`UPDATE work_orders SET current_assignment_id=?,batch_id=?,version=?,last_changed_at=?,ambiguous_fields=?,
    ${master.map(k=>k+'=?').join(',')} WHERE work_order_id=?`)
  const close=db.prepare('UPDATE work_order_assignments SET ended_at=? WHERE assignment_id=? AND ended_at IS NULL')
  const change=db.prepare(`INSERT INTO work_order_change_logs
    (change_id,work_order_id,version,object_type,field,before_value,after_value,observed_at,source,operator_id,batch_id,row_ids)
    VALUES(?,?,?,?,?,?,?,?,'EXCEL',?,?,?)`)
  const assignment=db.prepare(`INSERT INTO work_order_assignments
    (assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,batch_id,row_ids,operator_id,recorded_at)
    VALUES(?,?,?,?,?,'EXCEL',?,?,?,?)`)
  const source=db.prepare(`INSERT INTO work_order_import_rows
    (row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,extensions,classification,order_action,target_id,target_version,possible_repeat)
    VALUES(?,?,?,?,?,?,?,?,?,'STAGE_ROW',?,?,?,?)`)
  const stage=db.prepare(`INSERT INTO work_order_stages
    (stage_record_id,work_order_id,batch_id,row_id,stage_name,status_code,status_text,accepted_at,created_at_source,source_times,extensions,imported_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
  const present=JSON.stringify(file.columns.map(c=>c.key))
  for(const rows of groups.values()){
    const first=rows[0].values,prior=existing.get(first.order_no!)
    const id=prior?String(prior.work_order_id):randomUUID()
    const nextVersion=Number(prior?.version??0)+1
    const no=first.handler_no!,name=plan.ownerNames.get(no)!
    const reassign=!prior||prior.handler_no!==no
    const owner=reassign?randomUUID():String(prior.current_assignment_id)
    const known=employee.get(no),eid=known?String(known.employee_id):randomUUID()
    if(!known)person.run(eid,no,name)
    // A partial file can contribute stages without clearing existing master data.
    const ambiguous=new Set<string>(JSON.parse(String(prior?.ambiguous_fields??'[]')))
    const values:Record<string,string|null>={handler_no:no,handler_name:name}
    for(const k of master){
      const supplied=rows.map(r=>r.values[k]).filter((v):v is string=>v!=null)
      if(!supplied.length){values[k]=prior?.[k]==null?null:String(prior[k]);continue}
      if(k!=='serial_no'&&new Set(supplied).size>1)ambiguous.add(k)
      else ambiguous.delete(k)
      values[k]=ambiguous.has(k)?null:supplied.at(-1)!
    }
    const fields=master.map(k=>values[k])
    const changed=prior?fieldKeys.filter(k=>prior[k]!==values[k]):[]
    const action=!prior?'NEW':changed.length?'CHANGED':'UNCHANGED'
    if(prior){
      if(reassign)close.run(at,prior.current_assignment_id)
      update.run(owner,batch,nextVersion,changed.length?at:prior.last_changed_at,JSON.stringify([...ambiguous]),...fields,id)
    }else order.run(id,owner,at,batch,JSON.stringify([...ambiguous]),...fields)
    const rowIds:string[]=[],seen=new Set<string>()
    for(const row of rows){
      const rid=randomUUID(),f=row.values,raw=JSON.stringify(row.cells)
      rowIds.push(rid)
      const times:Model['SourceTime'][]=[],extensions:Model['ExtensionValue'][]=[]
      for(const [idx,col] of file.columns.entries()){
        const base={header:col.header,column_number:idx+1,raw_value:row.cells[idx],format:row.formats[idx]}
        if(col.extension)extensions.push({...base,logical_name:col.key,state:'PENDING'})
        if(col.key==='accepted_at'||col.key==='created_at_source')times.push({...base,parsed_at:f[col.key],
          meaning:col.key==='accepted_at'?'ACCEPTED_AT':'CREATED_AT_SOURCE'})
      }
      const ts=JSON.stringify(times),ext=JSON.stringify(extensions)
      source.run(rid,batch,file.sheet,row.n,raw,JSON.stringify(f),present,ts,ext,action,id,nextVersion,seen.has(raw)?1:0)
      seen.add(raw)
      stage.run(randomUUID(),id,batch,rid,f.stage_name??null,f.status_code??null,f.status_text??null,
        f.accepted_at??null,f.created_at_source??null,ts,ext,at)
    }
    const sources=JSON.stringify(rowIds)
    if(reassign)assignment.run(owner,id,eid,no,name,batch,sources,admin,at)
    if(prior)for(const key of changed)change.run(randomUUID(),id,nextVersion,key.startsWith('handler_')?'ASSIGNMENT':'ORDER',
      key,prior[key],values[key],at,admin,batch,sources)
  }
  db.prepare(`UPDATE work_order_import_batches SET status='COMMITTED',committed_at=?,receipt_id=?,counts_json=? WHERE batch_id=?`)
    .run(at,batch,JSON.stringify({orders:groups.size,rows:file.rows.length}),batch)
}
function bulkRows({db,plan,batch,at,groups,version}:Write){
  const insert=db.prepare(`INSERT INTO bulk_order_records
    (record_id,group_id,registry_version,origin,operator_id,recorded_at,batch_id,row_number,raw_cells,fields_json)
    VALUES(?,?,?,'EXCEL',?,?,?,?,?,?)`)
  const membership=new Map<Source,string>()
  for(const rows of groups.values()){
    const group=randomUUID()
    for(const row of rows)membership.set(row,group)
  }
  for(const row of plan.file.rows)insert.run('bulk-'+randomUUID(),membership.get(row)!,version,plan.admin,at,batch,row.n,
    JSON.stringify({values:row.cells,formats:row.formats}),JSON.stringify(row.values))
}
export function confirm(db:Db,category:Category,admin:string,key:unknown,id:string,plan:Pending|undefined,now:number):Receipt{
  if(typeof key!=='string'||!key.trim()||key.length>200)invalid('请提供有效的提交标识。')
  return transaction(db,()=>{
    const existing=db.prepare(`SELECT preview_id,category,file_hash FROM order_file_batches
      WHERE operator_id=? AND (request_key=? OR preview_id=?) ORDER BY request_key=? DESC LIMIT 1`).get(admin,key,id,key)
    if(existing){
      if(existing.preview_id!==id||existing.category!==category)stale()
      return prior(db,category,String(existing.file_hash))!
    }
    if(!plan||plan.admin!==admin||plan.file.category!==category||plan.expires<=now)stale()
    const duplicate=prior(db,category,plan.hash)
    if(duplicate)return duplicate
    const {file}=plan
    if(latestVersion(db,category)!==file.version)stale()
    if(category==='SINGLE'&&snapshot(db)!==plan.revision)stale()
    const {groups,result,ownerNames}=analyze(db,file)
    if(result.invalid||ownerNames.size!==plan.ownerNames.size)stale()
    for(const [no,name] of ownerNames)if(plan.ownerNames.get(no)!==name)stale()
    const headers=file.columns.map(col=>col.header)
    const version=appendHeaders(db,headers,admin,category)
    const at=new Date(now).toISOString()
    const batch=(category==='BULK'?'B-':'S-')+at.slice(0,10).replaceAll('-','')+'-'+randomUUID().slice(0,12)
    db.prepare(`INSERT INTO order_file_batches
      (batch_id,category,file_hash,file_name,sheet,headers_json,registry_version,operator_id,committed_at,row_count,group_count,request_key,preview_id)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(batch,category,plan.hash,plan.name,file.sheet,JSON.stringify(headers),version,admin,at,
      file.rows.length,groups.size,key,id)
    const context={db,plan,batch,version,at,groups}
    if(category==='SINGLE')singleRows(context)
    else bulkRows(context)
    return prior(db,category,plan.hash)!
  })
}

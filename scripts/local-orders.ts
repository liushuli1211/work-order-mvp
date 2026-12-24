import {createHash} from 'node:crypto'
import {transaction,type Db} from '../apps/api/src/db/database.js'
import type {components} from '@orders/contracts'

const districts=['金水区','中原区','二七区','管城回族区','惠济区','郑东新区','高新区','经开区']
const names=['沈悦','陆晨','陈若航','何清禾','李晓宁','叶川','张栩','许知远','孟欣','秦嘉','高扬','杜文清','周一帆','林珂','顾星','曹扬']
const types=[['宽带新装','装机类','光纤宽带'],['融合套餐','变更类','融合业务'],['宽带移机','移机类','光纤宽带'],
  ['家庭组网','装机类','智家业务'],['宽带提速','变更类','固定宽带'],['电视业务','装机类','IPTV']]
const stages=['资源核查','现场勘查','业务处理','资料补充','预约上门','装维派单','施工回单']
const texts=['已登记','等待处理','处理中','等待回单']
const channels=['自有营业厅','线上营业厅','装维服务站','合作营业厅']
const pad=(n:number,len=2)=>String(n).padStart(len,'0')
const owner=(i:number)=>({id:'virtual-employee-'+i,no:'009'+pad(i+1,3),name:names[i]})
const date=(d:Date)=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())
const local=(v:string)=>{const d=new Date(v);return date(d)+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':00'}

// Only called explicitly by demo:orders or in isolated tests. No spreadsheets, real identities or notification jobs.
export function insertLocalOrders(db:Db,clock=new Date()){
  return transaction(db,()=>{
    if(db.prepare("SELECT 1 FROM work_order_import_batches WHERE dataset='LOCAL-SYNTHETIC'").get())return 0
    const account=db.prepare("SELECT admin_id FROM admin_accounts WHERE role='ADMIN' AND enabled=1").get()
    if(!account)throw Error('请先初始化本机 ADMIN')
    const admin=String(account.admin_id)
    const anchor=new Date(clock)
    anchor.setHours(10,30,0,0)
    if(anchor>clock)anchor.setDate(anchor.getDate()-1)
    const days=Array.from({length:7},(_,i)=>{const d=new Date(anchor);d.setDate(d.getDate()-6+i);return d})
    const batches=days.map(d=>'V'+date(d).replaceAll('-',''))
    const positions=days.map(()=>1)
    const totals=[15,24,18,29,22,33,27]
    const headers=db.prepare("SELECT logical_name FROM system_field_registry WHERE version=1 AND layer='ORIGINAL' ORDER BY ordinal").all()
    for(const [i] of names.entries()){
      const person=owner(i)
      db.prepare('INSERT INTO employees VALUES(?,?,?)').run(person.id,person.no,person.name)
      db.prepare(`INSERT INTO employee_ding_identities
        (mapping_id,employee_id,enterprise_id,ding_user_id,verified,version,started_at,operator_id)
        VALUES(?,?,'LOCAL-MOCK',?,0,1,?,?)`)
        .run('local-map-'+person.id,person.id,'MOCK-'+person.no,clock.toISOString(),admin)
    }
    for(const [i,id] of batches.entries()){
      db.prepare(`INSERT INTO work_order_import_batches
        (batch_id,batch_no,dataset,file_name,storage_key,sha256,rule_version,operator_id,created_at,status)
        VALUES(?,?,'LOCAL-SYNTHETIC',?,?,?,1,?,?,'RECEIVED')`)
        .run(id,id,'虚拟工单-'+id,'synthetic/'+id,createHash('sha256').update('synthetic/'+id).digest('hex'),admin,days[i].toISOString())
    }
    let count=0
    for(const [day,total] of totals.entries())for(let j=0;j<total;j++){
      const i=count++,stamp=days[day].toISOString(),current=day>0&&j<([0,5,8,7,12,9,14][day])
      const prev=current?day-1:day
      const created=new Date(days[prev].getTime()-((i*31)%800+32)*60000).toISOString()
      const accepted=new Date(Date.parse(created)+18*60000).toISOString()
      const key=date(days[day]).slice(2).replaceAll('-','')+'-'+pad(j+1,4)
      const id='virtual-'+key,serial='WO-'+key
      const district=districts[Math.floor(8*Math.pow(((i*59+13)%169)/169,1.65))]
      const [business,kind,telecom]=types[(i*7+day)%types.length]
      const person=owner((i*3+day)%names.length),prior=owner((i*3+day+4)%names.length)
      const multi=j%4===0,stage=stages[(i*3+day)%7],before=stages[(i*3+day+2)%7]
      const code=['Y','B','T','X','B','Y','Y','T','Y','B'][i%10]
      const fields:components['schemas']['OriginalFields']={
        serial_no:serial,order_no:'ORD-'+pad(81000000+i,8),business_type:business,
        order_raw:'本地-'+key,telecom_type:telecom,fee_raw:String([0,60,100,120][i%4]),
        status_code:code,status_text:texts[(i*7+day)%4],accepted_at:accepted,period_ym:date(days[prev]).slice(0,7).replace('-',''),
        created_at_source:created,handler_no:person.no,handler_name:person.name,district,work_order_type:kind,
        stage_name:multi?null:stage,channel_code:'00'+pad(i%4+1),channel_name:channels[i%4],channel_dept:district+'营业部',channel_grid:'第'+(i%6+1)+'网格'
      }
      const master=Object.entries(fields).filter(([k])=>!k.startsWith('handler_'))
      db.prepare(`INSERT INTO work_orders(work_order_id,origin,version,current_assignment_id,first_seen_at,last_changed_at,batch_id,ambiguous_fields,
        ${master.map(x=>x[0]).join(',')}) VALUES (?,'EXCEL',?,?,?,?,?,?,${master.map(()=>'?').join(',')})`)
        .run(id,current?2:1,id+'-active',days[prev].toISOString(),current?stamp:null,batches[day],multi?'["stage_name"]':'[]',...master.map(x=>x[1]))
      const addRow=(d:number,step:string,old=false,repeat=false)=>{
        const line=++positions[d],batch=batches[d],row=batch+'-'+line,who=old?prior:person
        const source={...fields,stage_name:step,handler_no:who.no,handler_name:who.name}
        const rawTimes=JSON.stringify([
          {header:'受理时间',column_number:9,raw_value:local(accepted),meaning:'ACCEPTED_AT',parsed_at:accepted,format:'yyyy-mm-dd hh:mm:ss'},
          {header:'工单创建时间',column_number:11,raw_value:local(created),meaning:'CREATED_AT_SOURCE',parsed_at:created,format:'yyyy-mm-dd hh:mm:ss'}])
        const extensions=JSON.stringify([{header:'测量室',column_number:21,logical_name:'measurement_room_raw',raw_value:district+'测量室',state:'PENDING',format:null}])
        const raw=headers.map(h=>source[String(h.logical_name) as keyof typeof source])
        raw[8]=local(accepted);raw[10]=local(created);raw.push(district+'测量室')
        db.prepare(`INSERT INTO work_order_import_rows
          (row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,extensions,classification,order_action,target_id,target_version,possible_repeat)
          VALUES(?,?,'虚拟工单',?,?,?,?,?,?,'STAGE_ROW',?,?,?,?)`)
          .run(row,batch,line,JSON.stringify(raw),JSON.stringify(source),JSON.stringify(Object.keys(source)),rawTimes,extensions,
            current&&!old?'CHANGED':'NEW',id,current&&!old?2:1,repeat?1:0)
        db.prepare(`INSERT INTO work_order_stages(stage_record_id,work_order_id,batch_id,row_id,stage_name,status_code,status_text,
          accepted_at,created_at_source,source_times,extensions,imported_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run('stage-'+row,id,batch,row,step,code,source.status_text,accepted,created,rawTimes,extensions,days[d].toISOString())
        return row
      }
      const assign=(d:number,who:ReturnType<typeof owner>,rows:string[],old=false)=>{
        db.prepare(`INSERT INTO work_order_assignments
          (assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,batch_id,row_ids,operator_id,recorded_at,ended_at)
          VALUES(?,?,?,?,?,'EXCEL',?,?,?,?,?)`)
          .run(id+(old?'-old':'-active'),id,who.id,who.no,who.name,batches[d],JSON.stringify(rows),admin,days[d].toISOString(),old?stamp:null)
      }
      if(current)assign(prev,prior,[addRow(prev,multi?before:stage,true)],true)
      const rows=[addRow(day,stage)]
      if(multi&&!current)rows.push(addRow(day,before))
      if(j===0)rows.push(addRow(day,stage,false,true))
      assign(day,person,rows)
      if(current){
        for(const [field,a,b] of [['handler_no',prior.no,person.no],['handler_name',prior.name,person.name]]){
          db.prepare(`INSERT INTO work_order_change_logs(change_id,work_order_id,version,object_type,field,before_value,after_value,observed_at,source,operator_id,batch_id,row_ids)
            VALUES(?,?,2,'ASSIGNMENT',?,?,?,?,'EXCEL',?,?,?)`).run(id+field,id,field,a,b,stamp,admin,batches[day],JSON.stringify(rows))
        }
      }
    }
    for(const [i,batch] of batches.entries()){
      const stats=db.prepare('SELECT count(DISTINCT target_id) AS orders,count(*) AS rows FROM work_order_import_rows WHERE batch_id=?').get(batch)
      db.prepare(`UPDATE work_order_import_batches SET status='COMMITTED',committed_at=?,receipt_id=?,counts_json=? WHERE batch_id=?`)
        .run(days[i].toISOString(),'synthetic-'+batch,JSON.stringify(stats),batch)
    }
    return count
  })
}

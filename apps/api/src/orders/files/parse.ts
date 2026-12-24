import type ExcelJS from 'exceljs'
import type {Db} from '../../db/database.js'
import {latestVersion,readRegistry,type Category} from '../../db/registry.js'
import {sheetFrom} from '../../xlsx.js'
import {invalid,type Model} from '../shared.js'
import {identify} from '../identity.js'

type Value=string|null
type Column={header:string,key:string,extension:boolean}
export type Source={n:number,cells:Value[],formats:(string|null)[],values:Record<string,Value>,errors:string[],numeric:boolean}
export type FileData={category:Category,version:number,sheet:string,columns:Column[],extra:string[],rows:Source[]}
export function definitions(db:Db,category:Category,version=latestVersion(db,category)){
  return readRegistry(db,version,1,-1,category)!.items.filter(d=>d.layer!=='SYSTEM')
}
function columnsFor(db:Db,category:Category,headers:string[]){
  const version=latestVersion(db,category)
  const fields=readRegistry(db,version,1,-1,category)!.items
  const required=category==='SINGLE'?['订单号','受理工号']:['订单号']
  const missing=required.filter(h=>!headers.includes(h))
  if(missing.length)invalid('第 1 行表头缺少「'+missing.join('、')+'」，请核对工单分类和列名。')
  if(category==='SINGLE'?headers.includes('责任客户经理电话')||headers.includes('当前处理人工号'):
    headers.includes('受理工号姓名')||headers.includes('流水号')&&headers.includes('受理工号'))
    invalid('文件混有其他工单分类的表头，请分开导入。')
  const extra:string[]=[],seen=new Set<string>()
  const columns=headers.map(header=>{
    const field=fields.find(f=>f.header===header||f.aliases.includes(header))
    if(field?.layer==='SYSTEM')invalid('不能通过表格写入系统字段「'+header+'」。')
    if(!field)extra.push(header)
    const key=field?.logical_name??'extension_'+(fields.length+extra.length)
    if(seen.has(key))invalid('表头重复或指向同一字段，请检查「'+header+'」。')
    seen.add(key)
    return {header,key,extension:field?.layer!=='ORIGINAL'}
  })
  if(fields.length+extra.length>160)invalid('登记列数超过上限，请核对表头。')
  return {columns,extra,version}
}
const identifiers=new Set(['serial_no','order_no','service_no','acceptor_no','handler_no','current_handler_no','channel_code','manager_phone','account_manager_phone'])
export function dateValue(value:string){
  const s=value.trim()
  const parts=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?)?(Z|[+-]\d\d:\d\d)?$/)
  if(!parts)return null
  const [,year,m,d,h='0',min='00',sec='00',ms='',zone='+08:00']=parts
  const day=year+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  const stamp=Date.parse(day+'T'+h.padStart(2,'0')+':'+min+':'+sec+ms+zone)
  if(!Number.isFinite(stamp)||Number(h)>23||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day)return null
  return new Date(stamp).toISOString()
}
function readCell(c:ExcelJS.Cell,col:Column,row:Source):Value{
  const v=c.value
  if(v===null||v===undefined||v==='')return null
  const error=(reason:string)=>{row.errors.push(col.header+reason);return null}
  if(v instanceof Date){
    if(!['accepted_at','created_at_source','start_time_raw','finish_time_raw','period_ym'].includes(col.key))return error('不能使用日期格式')
    if(!Number.isFinite(v.getTime()))return error('日期无效')
    const iso=v.toISOString()
    return col.key==='period_ym'?iso.slice(0,7).replace('-',''):iso.slice(0,19).replace('T',' ')
  }
  if(typeof v==='number'){
    if(identifiers.has(col.key)){
      if(!Number.isSafeInteger(v)||v<0||v>=1e15||/[Ee][+-]/.test(c.numFmt??''))return error('可能丢失精度，请改用原始文本')
      row.numeric=true
      return /^0{2,64}$/.test(c.numFmt)?String(v).padStart(c.numFmt.length,'0'):String(v)
    }
    return String(v)
  }
  if(typeof v==='boolean')return identifiers.has(col.key)?error('应为文本编号'):String(v)
  const s=typeof v==='string'?v:'richText' in v?v.richText.map(p=>p.text).join(''):null
  if(s===null)return error('请使用原始值，不能包含公式、错误或链接')
  if(s.length>2048||s.includes('\u0000'))return error('过长或含无效字符')
  if(identifiers.has(col.key)&&s.trim()&&s.trim()!==s)return error('首尾含空白字符')
  return s
}
export async function parse(db:Db,category:Category,bytes:Buffer):Promise<FileData>{
  const sheet=await sheetFrom(bytes,true)
  const top=sheet.getRow(1)
  if(top.hidden||!top.actualCellCount||top.cellCount>160)invalid('第一行必须为可见表头，最多 160 列。')
  const headers=Array.from({length:top.cellCount},(_,i)=>{
    if(sheet.getColumn(i+1).hidden)invalid('第 '+(i+1)+' 列已隐藏，请取消隐藏后核对。')
    const v=top.getCell(i+1).value
    if(typeof v!=='string'||!v.trim()||v.length>100)invalid('第 '+(i+1)+' 列表头缺失或无效。')
    return v.trim()
  })
  const schema=columnsFor(db,category,headers)
  const rows:Source[]=[]
  sheet.eachRow((r,n)=>{
    if(n===1)return
    const row:Source={n,cells:[],formats:[],values:{},errors:[],numeric:false}
    if(r.hidden)row.errors.push('请取消隐藏并核对内容')
    r.eachCell((_,i)=>{if(i>headers.length)row.errors.push('有数据列缺少表头')})
    for(const [i,col] of schema.columns.entries()){
      const cell=r.getCell(i+1)
      const raw=readCell(cell,col,row)
      row.cells.push(raw)
      row.formats.push(cell.numFmt??null)
      row.values[col.key]=raw?.trim()?raw:null
    }
    if(!row.errors.length&&!row.cells.some(v=>v?.trim()))return
    const f=row.values
    if(category==='SINGLE'){
      const identity=identify(f.order_no)
      if(identity.kind==='UNRESOLVED')row.errors.push(identity.reason)
      if(!f.handler_no)row.errors.push('缺受理工号')
      if([f.handler_no,f.handler_name].some(v=>v&&v.length>128))row.errors.push('工号或姓名超过 128 字')
      if(f.handler_no&&/[\s*＊]/.test(f.handler_no))row.errors.push('受理工号含空白或脱敏字符，无法核对责任人')
      if(f.handler_name&&f.handler_name!==f.handler_name.trim())row.errors.push('受理工号姓名首尾含空白字符')
      if(f.period_ym&&!/^\d{4}(0[1-9]|1[0-2])$/.test(f.period_ym))row.errors.push('年份应为六位年月 YYYYMM')
      for(const k of ['accepted_at','created_at_source']){
        if(!f[k])continue
        const date=dateValue(f[k])
        if(!date)row.errors.push((k==='accepted_at'?'受理时间':'工单创建时间')+'格式无效')
        else f[k]=date
      }
    }else if(!f.order_no?.trim())row.errors.push('缺订单号')
    rows.push(row)
  })
  if(!rows.length)invalid('表格中没有可导入的数据行。')
  return {category,...schema,sheet:sheet.name,rows}
}

export function analyze(db:Db,file:FileData){
  const single=file.category==='SINGLE'
  const groups=new Map<string,Source[]>(),people=new Map<string,Set<string>>()
  const names=new Map<string,Set<string>>(),ownerNames=new Map<string,string>()
  const findName=db.prepare('SELECT name FROM employees WHERE employee_no=?')
  const exists=db.prepare(`SELECT a.owner_no,w.origin FROM work_orders w JOIN work_order_assignments a ON w.current_assignment_id=a.assignment_id
    WHERE w.order_no=? LIMIT 2`)
  const ids=(r:Source)=>[r.values.order_no,r.values[single?'handler_no':'current_handler_no']] as const
  const keyOf=(r:Source)=>{
    const [number,no]=ids(r)
    if(single&&number)return JSON.stringify(number)
    return number&&no?.trim()&&!/[*＊]/.test(number+no)?JSON.stringify([number,no]):'row-'+r.n
  }
  for(const row of file.rows){
    const key=keyOf(row),[number,no]=ids(row)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(row)
    if(number&&no&&!/[*＊]/.test(number+no)){
      if(!people.has(number))people.set(number,new Set())
      people.get(number)!.add(no)
    }
    if(single&&no){
      if(!names.has(no))names.set(no,new Set())
      if(row.values.handler_name)names.get(no)!.add(row.values.handler_name)
    }
  }
  // Resolve the assignment separately so a missing Excel name stays missing in the source history.
  for(const [no,candidates] of names){
    const employee=findName.get(no)
    if(employee)candidates.add(String(employee.name))
    if(candidates.size===1)ownerNames.set(no,[...candidates][0])
  }
  let missing_person=0,numeric_ids=0
  const items=file.rows.map((row):Model['OrderFilePreview']['items'][number]=>{
    const [number,staff_no]=ids(row),f=row.values,errors=[...row.errors],notes:string[]=[]
    if(single&&staff_no){
      const name=ownerNames.get(staff_no)
      if(names.get(staff_no)!.size>1)errors.push('受理工号对应姓名冲突')
      else if(!name)errors.push('工号未匹配到姓名，请补充受理工号姓名')
      else if(!f.handler_name)notes.push('按工号匹配姓名「'+name+'」')
      if(number&&identify(number).kind==='ORDER'){
        const previous=exists.all(number)
        if(previous.length>1)errors.push('历史数据中该订单号对应多张工单，请先核对')
        else if(previous.length){
          if(previous[0].origin==='MANUAL')errors.push('该订单号已存在于历史补录记录，请先核对')
          else notes.push(previous[0].owner_no===staff_no?'追加环节历史':'追加环节，责任人由 '+previous[0].owner_no+' 变更为 '+staff_no)
        }
      }
    }
    if(!staff_no?.trim()){missing_person++;if(!single)notes.push('缺工号，单独保留')}
    if(number&&(people.get(number)?.size??0)>1){
      if(single)errors.push('同一订单号有多个受理工号，请核对最终责任人')
      else notes.push('同号分人')
    }
    if(!single&&number&&/[*＊]/.test(number+(staff_no??'')))notes.push('脱敏编号不合并')
    if(groups.get(keyOf(row))!.length>1)notes.push('同组保留各行')
    if(row.numeric){numeric_ids++;notes.push('数值编号请核对前导零')}
    return {row:row.n,number:number??null,serial_no:single?f.serial_no??null:null,staff_no:staff_no??null,stage:f[single?'stage_name':'order_stage']??null,
      issue:errors.join('，')||null,note:notes.join('，')||null}
  })
  const result={category:file.category,row_count:items.length,group_count:groups.size,invalid:items.filter(i=>i.issue).length,
    multi_person:[...people.values()].filter(p=>p.size>1).length,missing_person,numeric_ids,new_headers:file.extra,items}
  return {groups,result,ownerNames}
}

import ExcelJS from 'exceljs'
import type {Db} from '../../db/database.js'
import type {Category} from '../../db/registry.js'
import {invalid,read,type Model,type Query} from '../shared.js'
import {list} from '../queries.js'
import {bulkFilter} from '../bulk.js'
import {definitions} from './parse.js'

type Values=Record<string,string|null|undefined>
function values(db:Db,category:Category,q:Query){
  if('page' in q||'page_size' in q)invalid('导出不支持指定页码。')
  const rows:Values[]=[]
  if(category==='BULK'){
    const {where,index}=bulkFilter(db,q)
    const clause=index?`json_extract(fields_json,'$.order_no') IN (
      SELECT json_extract(fields_json,'$.order_no') FROM bulk_order_records WHERE ${where.sql})`:where.sql
    const records=db.prepare('SELECT fields_json FROM bulk_order_records WHERE '+clause+' ORDER BY recorded_at DESC,seq ASC')
    for(const record of records.iterate(...where.values))rows.push(JSON.parse(String(record.fields_json)) as Values)
    return rows
  }
  // A selected order may have source stages in older batches under a previous owner.
  const raw=db.prepare(`SELECT r.fields_json,r.source_times,r.extensions FROM work_order_stages s
    JOIN work_order_import_rows r ON r.row_id=s.row_id
    WHERE s.work_order_id=? ORDER BY s.imported_at DESC,r.batch_id,r.sheet,r.row_number`)
  for(let page=1;;page++){
    const params={...q,page:String(page),page_size:'200'}
    const part=list(db,params)
    for(const item of part.items){
      const source=raw.all(item.work_order_id)
      if(!source.length)rows.push(item.fields)
      for(const r of source){
        const fields=JSON.parse(String(r.fields_json)) as Values
        if(item.synthetic)fields.order_no=item.fields.order_no
        for(const t of JSON.parse(String(r.source_times)) as Model['SourceTime'][]){
          if(t.meaning==='ACCEPTED_AT')fields.accepted_at=t.raw_value
          if(t.meaning==='CREATED_AT_SOURCE')fields.created_at_source=t.raw_value
        }
        for(const x of JSON.parse(String(r.extensions)) as Model['ExtensionValue'][]){
          if(x.logical_name)fields[x.logical_name]=x.raw_value
        }
        rows.push(fields)
      }
    }
    if(page*200>=part.total)break
  }
  return rows
}
export async function download(db:Db,category:Category,filters?:Query){
  const {rows,cols}=read(db,()=>{
    const rows=filters?values(db,category,filters):[]
    const cols=definitions(db,category).filter(c=>c.layer==='ORIGINAL'||rows.some(r=>r[c.logical_name]!=null))
    if(category==='SINGLE')cols.sort((a,b)=>Number(b.logical_name==='order_no')-Number(a.logical_name==='order_no'))
    return {rows,cols}
  })
  const book=new ExcelJS.Workbook()
  const sheet=book.addWorksheet(category==='SINGLE'?'公众工单':'大宗工单',{views:[{state:'frozen',xSplit:1,ySplit:1}]})
  sheet.columns=cols.map(c=>({header:c.header,key:c.logical_name,width:/号|时间|电话|名称/.test(c.header)?26:20,style:{numFmt:'@'}}))
  const head=sheet.getRow(1)
  head.height=28
  head.eachCell(cell=>{
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF126676'}}
    cell.font={bold:true,color:{argb:'FFFFFFFF'}}
    cell.alignment={horizontal:'center',vertical:'middle'}
  })
  for(const v of rows){
    const row=sheet.addRow(cols.map(c=>v[c.logical_name]==null?null:String(v[c.logical_name])))
    row.height=21
    row.eachCell(cell=>{cell.numFmt='@';cell.alignment={vertical:'middle',horizontal:'left'}})
  }
  sheet.autoFilter={from:{row:1,column:1},to:{row:rows.length+1,column:cols.length}}
  return Buffer.from(await book.xlsx.writeBuffer())
}

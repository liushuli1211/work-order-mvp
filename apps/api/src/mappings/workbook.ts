import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import ExcelJS from 'exceljs'
import {dataOnly,sheetFrom} from '../xlsx.js'
export {mime,bytesLimit} from '../xlsx.js'
import {root} from '../paths.js'
import {invalid} from '../orders/shared.js'
import type {Fields,Source} from './service.js'

const headers=['员工工号','员工姓名','钉钉 UserID','所属区县','备注']
const columns=['employee_no','name','ding_user_id','district','remark'] as const

let blank:Promise<Buffer>|undefined
export function template(){
  blank??=dataOnly(readFileSync(join(root,'apps/api/templates/employee-id-template.xlsx')),true)
  return blank
}
export async function parseWorkbook(data:Buffer):Promise<Source[]>{
  const sheet=await sheetFrom(data)
  const first=sheet.getRow(1)
  if(headers.some((h,i)=>first.getCell(i+1).value!==h)||first.actualCellCount!==5)invalid('表头或列顺序错误，请使用样表中的五列。')
  const source:Source[]=[]
  sheet.eachRow((row,n)=>{
    if(n===1)return
    let issue=row.hidden?'请先取消隐藏此行并检查内容':''
    const fields:Fields={employee_no:'',name:'',ding_user_id:'',district:'',remark:''}
    row.eachCell((cell,i)=>{
      if(i>5){issue='超出样表的五列范围';return}
      const v=cell.value
      if(v==null)return
      if(typeof v!=='string'){
        issue=headers[i-1]+'须使用文本格式，不能使用数值或公式'
        return
      }
      if(v.length>500)issue=headers[i-1]+'超过长度限制'
      fields[columns[i-1]]=v.slice(0,500)
    })
    if(issue||Object.values(fields).some(v=>v!==''))source.push({...fields,row:n,issue})
  })
  if(!source.length)invalid('样表中没有员工数据，请填写后再导入。')
  return source
}
export async function exportWorkbook(items:Fields[]){
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('员工ID映射',{views:[{state:'frozen',ySplit:1,showGridLines:false}]})
  sheet.columns=headers.map((header,i)=>({header,key:columns[i],width:[23,22,36,20,40][i],style:{numFmt:'@'}}))
  const head=sheet.getRow(1)
  head.height=27
  head.eachCell((cell,i)=>{
    cell.font={bold:true,color:{argb:'FFFFFFFF'},size:11}
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i>3?'FF54768A':'FF155469'}}
    cell.alignment={horizontal:'center',vertical:'middle'}
  })
  for(const item of items){
    const row=sheet.addRow(columns.map(k=>item[k]))
    row.height=21
    row.eachCell((cell,i)=>{
      cell.numFmt='@'
      cell.alignment={horizontal:'left',vertical:'middle'}
      if(i===1||i===3)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF4F9FC'}}
    })
  }
  sheet.autoFilter='A1:E'+(items.length+1)
  return Buffer.from(await book.xlsx.writeBuffer())
}

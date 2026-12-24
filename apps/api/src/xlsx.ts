import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import {invalid,OrderError} from './orders/shared.js'

export const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const bytesLimit=5*1024*1024
export const maxRows=5000
// Keep only the sheet, strings and formatting needed for a local workbook.
// Limit the actual expanded bytes, including on files with misleading ZIP metadata.
export async function dataOnly(data:Buffer,isTemplate=false,orders=false){
  if(!data.length||data.length>bytesLimit)invalid('请选择不超过 5 MB 的 .xlsx 文件。')
  const zip=await JSZip.loadAsync(data),clean=new JSZip()
  const entries=Object.values(zip.files).filter(f=>!f.dir)
  if(entries.length>100||entries.filter(f=>/^xl\/worksheets\/[^/]+\.xml$/i.test(f.name)).length!==1)
    invalid('请按样表只保留一张工作表。')
  let size=0
  for(const f of entries){
    if(/vbaProject|externalLinks|embeddings|activeX|macrosheets/i.test(f.name))invalid('文件含宏、外部链接或嵌入对象，请使用空白样表。')
    if(!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/(?:workbook\.xml|styles\.xml|theme\/theme\d+\.xml|sharedStrings\.xml|_rels\/workbook.xml.rels|worksheets\/sheet\d+\.xml|worksheets\/_rels\/sheet\d+\.xml.rels))$/.test(f.name))continue
    const chunks:Buffer[]=[]
    await new Promise<void>((resolve,reject)=>{
      const stream=f.nodeStream()
      stream.on('error',reject).on('end',resolve).on('data',(chunk:Buffer)=>{
        size+=chunk.length
        if(size>16*1024*1024){
          stream.pause()
          reject(new OrderError(400,'TOO_LARGE','文件解压后过大，请分批导入。'))
        }else chunks.push(chunk)
      })
    })
    let xml=Buffer.concat(chunks).toString('utf8')
    if(/<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']External/i.test(xml))invalid('请移除外部链接并使用纯文本。')
    // Standard SpreadsheetML may use an explicit x: prefix. ExcelJS expects the default namespace.
    if(xml.includes('xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'))
      xml=xml.replace('xmlns:x=','xmlns=').replace(/<(\/?)x:/g,'<$1')
    if(f.name.startsWith('xl/worksheets/')){
      if(/<(?:mergeCell|hyperlink|conditionalFormatting)\b/i.test(xml))invalid('请移除合并单元格、超链接和条件格式。')
      for(const match of xml.matchAll(/<(?:row|c)\s[^>]*?\br=["']([A-Z]*)(\d+)["']/g)){
        if(Number(match[2])>maxRows+1||match[1].length>(orders?2:1))invalid('请按样表填写，每次最多 5000 行。')
      }
    }
    clean.file(f.name,xml)
  }
  return clean.generateAsync({type:'nodebuffer',compression:isTemplate?'DEFLATE':'STORE'})
}

export async function sheetFrom(data:Buffer,orders=false){
  const book=new ExcelJS.Workbook()
  try{
    const bytes=await dataOnly(data,false,orders)
    await book.xlsx.load(Uint8Array.from(bytes).buffer)
  }catch(e){
    if(e instanceof OrderError)throw e
    invalid('无法读取 Excel，请使用未加密的 .xlsx 文件。')
  }
  const sheet=book.worksheets[0]
  if(!sheet||sheet.state==='hidden'||sheet.state==='veryHidden'||sheet.rowCount>maxRows+1)invalid('请只保留一张可见工作表，且数据不超过 5000 行。')
  return sheet
}

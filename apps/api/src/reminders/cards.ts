import ExcelJS from 'exceljs'
import type {FastifyInstance} from 'fastify'
import type {Db} from '../db/database.js'
import {invalid,OrderError,read,type Model,type Query} from '../orders/shared.js'
import {mime} from '../xlsx.js'
import {stored,type SheetLine} from './service.js'
import {feedback} from './feedback.js'

type Card=Model['ReminderCard']
const roles={HANDLER:'当前处理人',ACCEPTOR:'受理人',ACCOUNT_MANAGER:'责任客户经理'}
function missing():never{throw new OrderError(404,'NO_REMINDER_CARD','找不到这条模拟催办通知。')}
function packet(meta:Omit<Card,'districts'|'order_count'|'lines'>,lines:SheetLine[]):Card{
  if(!lines.length)missing()
  const districts=[...new Set(lines.map(row=>row.district?.trim()||'未填写'))]
  return {...meta,districts,order_count:lines.length,lines}
}

// Work orders and active assignments can change. Only read the recipient and the details
// that belong to this confirmed message. Never expand a historical file from today's roster.
function publicCard(db:Db,id:string):Card{
  const n=db.prepare(`SELECT n.employee_id,n.recipient_name,n.message,n.work_order_id,n.confirmed_at,
      i.preview_id,i.admin_id,m.order_count
    FROM ding_notifications n LEFT JOIN reminder_intents i ON i.group_id=n.group_id AND i.finished=1
    LEFT JOIN mock_reminder_messages m ON m.group_id=n.group_id AND m.employee_id=n.employee_id
    WHERE n.notification_id=? AND n.mode='MOCK' AND n.status='SIMULATED'`).get(id)
  if(!n)missing()
  const items=n.preview_id?stored(db,String(n.admin_id),String(n.preview_id)).plan.items.filter(i=>
    i.target.owner.employee_id===n.employee_id&&(n.order_count||i.target.work_order_id===n.work_order_id)):[]
  if(n.order_count&&items.length!==n.order_count)missing()
  // Legacy notices have no sheet snapshot. Leave missing fields blank instead of inventing them.
  const blank={number:'未留存',district:null,type:null,status:null,stage:null}
  const lines=items.length?items.map(i=>i.line??{...blank,number:i.target.order_no||blank.number}):[blank]
  const hint=items[0]?.target.test_recipient
  return packet({...(hint&&items.every(i=>i.target.test_recipient===hint)?{test_recipient:hint}:{}),category:'SINGLE',recipient_role:'最终责任人',recipient_name:String(n.recipient_name),
    message:String(n.message),confirmed_at:String(n.confirmed_at),legacy:!items.length||items.some(i=>!i.line)},lines)
}

function bulkCard(db:Db,id:string):Card{
  const n=db.prepare(`SELECT m.recipient_name,m.test_recipient,b.recipient_role,b.message,b.confirmed_at
    FROM bulk_reminder_messages m JOIN bulk_reminder_batches b USING(batch_id)
    WHERE m.message_id=? AND m.mode='MOCK' AND m.status='SIMULATED'`).get(id)
  if(!n)missing()
  // Bulk rows are immutable. The order link identifies the selected source row even after reimport.
  const lines=db.prepare(`SELECT o.order_no number,r.user_location district,json_extract(r.fields_json,'$.order_type') type,
    json_extract(r.fields_json,'$.order_status') status,json_extract(r.fields_json,'$.order_stage') stage,
    json_extract(r.fields_json,'$.accepting_department') department,json_extract(r.fields_json,'$.start_time_raw') started,
    json_extract(r.fields_json,'$.cross_month_raw') cross_month
    FROM bulk_reminder_orders o JOIN bulk_order_records r USING(record_id) WHERE o.message_id=? ORDER BY o.rowid`)
    .all(id) as unknown as SheetLine[]
  return packet({...(n.test_recipient?{test_recipient:String(n.test_recipient)}:{}),category:'BULK',recipient_role:roles[n.recipient_role as keyof typeof roles],recipient_name:String(n.recipient_name),
    message:String(n.message),confirmed_at:String(n.confirmed_at),legacy:false},lines)
}

async function workbook(card:Card){
  const {lines}=card
  const book=new ExcelJS.Workbook()
  const s=book.addWorksheet('工单催办清单',{views:[{state:'frozen',ySplit:6,showGridLines:false}]})
  const kind=card.category==='BULK'?'大宗工单':'公众工单'
  s.columns=[26,19,18,24,24,20].map(width=>({width}))
  function paint(cell:ExcelJS.Cell,text:string,bg:string,color:string,size=11,bold=false,left=false){
    // All source values are literal strings including numbers with leading zeroes and Excel metacharacters.
    cell.value=text
    cell.numFmt='@'
    cell.font={name:'Microsoft YaHei',size,bold,color:{argb:'FF'+color}}
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+bg}}
    cell.alignment={horizontal:left?'left':'center',vertical:'middle',wrapText:true,indent:left?1:0}
  }
  function band(address:string,text:string,bg:string,color:string,size:number,bold=false,left=false){
    s.mergeCells(address)
    paint(s.getCell(address.split(':')[0]),text,bg,color,size,bold,left)
  }
  band('A1:D1','工单催办提醒','09364D','FFFFFF',16,true,true)
  band('E1:F1',kind+' · 本机模拟','007682','FFFFFF',11,true)
  const text=card.recipient_name+'，您好！本次涉及 '+lines.length+' 张'+kind+'。\n'+card.message
  band('A2:F2',text,'F2F7FA','244963',11,false,true)
  s.getRow(1).height=36
  s.getRow(2).height=Math.min(405,18+text.split('\n').reduce((n,p)=>n+Math.max(1,Math.ceil(p.length/52)),0)*18)
  const summary=[['A','B','涉及工单',lines.length+' 张'],['C','D','所属区域',card.legacy?'未留存':card.districts.length>3?card.districts.length+' 个区域，详见明细':card.districts.join('、')],['E','F',card.recipient_role,card.recipient_name]]
  for(const [a,b,label,value] of summary){
    band(a+'3:'+b+'3',label,'E7F4F5','44657D',10)
    band(a+'4:'+b+'4',value,'E7F4F5','046D78',13,true)
  }
  s.getRow(3).height=23
  s.getRow(4).height=Math.min(400,Math.max(32,...summary.map(row=>Math.ceil(row[3].length/14)*20)))
  s.getRow(5).height=9
  const columns=['订单号','工单类型','所属区域','订单状态','当前节点',card.recipient_role]
  columns.forEach((label,i)=>paint(s.getCell(6,i+1),label,'146775','FFFFFF',11,true))
  s.getRow(6).height=28
  lines.forEach((row,i)=>{
    const cells=[row.number,row.type,row.district,row.status,row.stage,card.recipient_name]
    cells.forEach((value,j)=>paint(s.getCell(i+7,j+1),value||'—',i%2?'FFFFFF':'F1F6FA',j?'163B55':'065B83',11,!j))
    s.getRow(i+7).height=Math.min(400,Math.max(30,...cells.map(v=>Math.ceil((v?.length??0)/10)*18)))
  })
  s.autoFilter='A6:F'+(6+lines.length)
  const end=lines.length+8
  band('A'+end+':F'+end,card.legacy?'历史记录未保存节点等明细，仅展示当时留存的信息。':'在途工单全流程跟踪与智能督办平台 · 本机模拟，未发送钉钉消息','F2F7FA','4E677B',10,false,true)
  s.getRow(end).height=26
  return Buffer.from(await book.xlsx.writeBuffer())
}

type Route={Params:{category:string,id:string},Querystring:Query}
export function reminderCardRoutes(api:FastifyInstance,db:Db){
  const path='/reminder-cards/:category/:id'
  function select({params:{category,id},query}:{params:Route['Params'],query:Query}){
    if(Object.keys(query).length)invalid()
    if(category!=='SINGLE'&&category!=='BULK')invalid()
    return read(db,()=>({...(category==='BULK'?bulkCard(db,id):publicCard(db,id)),feedback:feedback(db,category,id)}))
  }
  api.get<Route>(path,async req=>select(req))
  api.get<Route>(path+'/file',async(req,res)=>{
    const data=await workbook(select(req))
    return res.header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent('工单催办清单.xlsx')).type(mime).send(data)
  })
}

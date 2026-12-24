import ExcelJS from 'exceljs'
import {createHash,randomUUID} from 'node:crypto'
import {openDatabase,transaction,type Db} from '../apps/api/src/db/database.js'
import {add as addMapping} from '../apps/api/src/mappings/service.js'
import {analyze,definitions,parse} from '../apps/api/src/orders/files/parse.js'
import {confirm} from '../apps/api/src/orders/files/commit.js'

// Explicit, local-only fixture. The Windows experience build never imports this script.
const key='LOCAL-SYNTHETIC-BULK-V1'
const districts=['金水区','中原区','二七区','管城回族区','惠济区','郑东新区','高新区','经开区']
const products=[['集团专线','互联网专线'],['企业宽带','商务宽带'],['云网融合','云联网'],['物联网','物联网卡'],['组网专线','数据专线']]
const handlers=['邓悦','赵文超','郑可','何航','张若云','冯静','林瑶','刘书远','杜一诺','姚新','段志伟','程璐']
const stages=['资源核查','方案确认','现场勘查','施工调度','开通测试','业务回单']
const departments=['政企客户部','行业客户中心','政企运营部','集团客户中心']
const pad=(n:number,len=2)=>String(n).padStart(len,'0')
function time(d:Date){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':00'}

export async function seed(db:Db){
  const account=db.prepare("SELECT admin_id FROM admin_accounts WHERE enabled=1 AND role='ADMIN'").get()
  if(!account||!db.prepare("SELECT 1 FROM work_order_import_batches WHERE dataset='LOCAL-SYNTHETIC'").get())
    throw Error('仅允许在已有本机虚拟工单的演示库中运行')
  if(db.prepare('SELECT 1 FROM order_file_batches WHERE request_key=?').get(key))return 0
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('本机虚拟大宗工单')
  sheet.addRow(definitions(db,'BULK').filter(c=>c.layer==='ORIGINAL').map(c=>c.header))
  const now=Date.now()
  for(let i=0;i<36;i++){
    const area=districts[(i*5+Math.floor(i/8))%8],product=products[i%5]
    const start=new Date(now-(i*19+8)*3600000)
    const add=(person:number|null,step:number,finished=false)=>{
      const end=finished?new Date(+start+4*3600000):null
      const manager=(i+4)%12,responsible=(i+6)%12
      sheet.addRow(['ZQ-DEMO-'+pad(i+1,4),product[0],'本机虚拟工单',finished?'已完成':step===0?'待处理':'处理中',
        '0000000'+pad(i+1,4),['新装','变更','提速'][i%3],stages[step],product[1],'虚拟政企客户'+pad(i+1),
        handlers[manager],'0000001'+pad(manager,4),handlers[responsible],'0000002'+pad(responsible,4),
        area+'政企中心',departments[i%4],'008'+pad(i%9+1,3),time(start),end?time(end):null,
        start.getMonth()!==(end??new Date(now)).getMonth()?'是':'否',person===null?null:'007'+pad(person+1,3),
        person===null?null:handlers[person],i===27?null:area])
    }
    const p=(i*5+Math.floor(i/6))%12
    add(i%11===5?null:p,i%6,i%6===5)
    if(i%6===0)add(p,1)
    if(i%6===1)add((p+1)%12,2)
  }
  const bytes=Buffer.from(await book.xlsx.writeBuffer()),file=await parse(db,'BULK',bytes)
  const {result,ownerNames}=analyze(db,file)
  if(result.invalid||result.new_headers.length||result.row_count!==48||result.group_count!==42)throw Error('虚拟数据校验失败')
  const admin=String(account.admin_id),id=randomUUID()
  return confirm(db,'BULK',admin,key,id,{id,admin,file,ownerNames,name:'大宗工单（本机虚拟）.xlsx',
    hash:createHash('sha256').update(bytes).digest('hex'),expires:now+600000},Date.now())
}
export function seedBulkRecipients(db:Db){
  const admin=db.prepare("SELECT admin_id FROM admin_accounts WHERE enabled=1 AND role='ADMIN'").get()
  const source=db.prepare(`SELECT current_handler_no no,json_extract(fields_json,'$.current_handler_name') name,
    json_extract(fields_json,'$.acceptor_no') acceptor,json_extract(fields_json,'$.account_manager') manager
    FROM bulk_order_records r JOIN order_file_batches b USING(batch_id)
    WHERE b.request_key=? AND b.category='BULK' AND json_extract(fields_json,'$.order_source')='本机虚拟工单'`).all(key)
  if(!admin||source.length!==48)throw Error('未找到完整的本机虚拟大宗工单')
  const ctx={db,admin:String(admin.admin_id),at:new Date().toISOString()}
  return transaction(db,()=>{
    let count=0
    const insert=(employee_no:string,name:string)=>{
      const ding_user_id='MOCK-'+employee_no
      // Existing employees may have been edited or deliberately unlinked. Never restore those mappings.
      if(db.prepare('SELECT 1 FROM employees WHERE employee_no=? OR name=?').get(employee_no,name)||
         db.prepare('SELECT 1 FROM employee_ding_identities WHERE ding_user_id=?').get(ding_user_id))return
      addMapping(ctx,{employee_no,name,ding_user_id,remark:'本机虚拟大宗员工',confirm:true})
      count++
    }
    handlers.forEach((name,i)=>{
      const no='007'+pad(i+1,3)
      if(source.some(r=>(r.no===no&&r.name===name)||r.manager===name))insert(no,name)
    })
    for(let i=1;i<=9;i++){
      const no='008'+pad(i,3)
      if(source.some(r=>r.acceptor===no))insert(no,'虚拟受理员'+pad(i))
    }
    return count
  })
}
if(import.meta.main){
  if((process.env.ORDER_PROFILE||'demo')!=='demo')throw Error('只允许本机演示库')
  const db=openDatabase()
  try{
    console.log('本机大宗虚拟工单',await seed(db))
    console.log('新增大宗模拟映射',seedBulkRecipients(db))
  }
  finally{db.close()}
}

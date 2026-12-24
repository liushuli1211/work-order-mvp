import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {employees} from '../../apps/api/src/orders/employees.js'
import {commitIntent,finishIntent,preview} from '../../apps/api/src/reminders/service.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'
import {anonymousScope} from '../../apps/api/src/assistant/deepseek.js'
import {answerTurn,remember} from '../../apps/api/src/assistant/conversation.js'

const min=60000,at=new Date(2026,11,24,9).getTime(),now=at+90*min
async function scenario(){
  const db=openDatabase(':memory:'),admin=await initAdmin(db,randomUUID())
  insertLocalOrders(db,new Date(at-8*86400000))
  const orders=(no:string)=>db.prepare(`SELECT work_order_id id,assignment_id FROM work_order_assignments
    WHERE active=1 AND owner_no=? ORDER BY work_order_id`).all(no).map(o=>String(o.id))
  function send(ids:string[],when=at){
    const {preview_id,preview_version}=preview(db,admin,randomUUID(),{work_order_ids:ids,message:'请尽快办理以下工单。'},when)
    const group=commitIntent(db,admin,randomUUID(),{preview_id,preview_version,confirm:true},when)
    const result=finishIntent(db,admin,group,when)
    expect(result.results.every(n=>n.status==='SIMULATED')).toBe(true)
    return group
  }
  function change(id:string,time:number,field='stage_name',before='初始',after='更新'){
    db.prepare(`INSERT INTO work_order_change_logs
      (change_id,work_order_id,version,object_type,field,before_value,after_value,observed_at,source,operator_id)
      VALUES(?,?,2,'ORDER',?,?,?,?,'MANUAL',?)`).run(randomUUID(),id,field,before,after,new Date(time).toISOString(),admin)
  }
  function receive(group:string,delay:number){
    db.prepare('UPDATE mock_feedback SET received_ms=created_ms+?,next_ms=NULL WHERE group_id=?').run(delay,group)
  }
  return {db,admin,orders,send,change,receive}
}
test('一人多单只计一次确认，重催不重置进展，排除无效变化、未来和已转交的催办',async()=>{
  const {db,admin,orders,send,change,receive}=await scenario()
  try{
    const [a,b,c]=orders('009001')
    const id=send([a,b,c])
    receive(id,2*min)
    send([a],at+3*min)
    change(a,at-min);change(a,at+min,'district')
    change(a,at+min*2,'stage_name','A','A')
    change(a,at+10*min,'status_text')
    change(a,at+30*min,'stage_name')
    change(b,now+1)
    const page=employees(db,{},now)
    expect(page.timing).toMatchObject({messages:2,received:1,avg_receipt_ms:2*min,longest_pending_ms:87*min,
      orders:3,updated:1,avg_update_ms:10*min,longest_unchanged_ms:90*min})
    expect(page.follow_up).toMatchObject({pending:1,slow_people:0,unchanged:2,items:[{employee_no:'009001',waiting:true,slower_receipt:false}]})
    expect(employees(db,{period_from:new Date(at-1).toISOString(),period_until:new Date(at).toISOString()},now).timing.messages).toBe(0)
    const other=page.items[1],time=new Date(now).toISOString()
    transaction(db,()=>{
      db.prepare('UPDATE work_order_assignments SET ended_at=? WHERE work_order_id=? AND active=1').run(time,a)
      db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
        VALUES ('replaced',?,?,?,?, 'MANUAL',?,?)`).run(a,other.employee_id,other.employee_no,other.name,admin,time)
      db.prepare("UPDATE work_orders SET current_assignment_id='replaced',version=version+1,last_changed_at=? WHERE work_order_id=?").run(time,a)
    })
    const after=employees(db,{},now)
    expect(after.timing).toMatchObject({messages:1,received:1,orders:2,updated:0,avg_update_ms:null})
    expect(after.items[1].timing.messages).toBe(0)
    expect(after.follow_up.items).toEqual([])
  }finally{db.close()}
})

test('近七日个人均值和同组中位数跨页比较，忽略样本不足，姓名搜索不改变基准，助手仅分析',async()=>{
  const {db,orders,send,change,receive}=await scenario()
  try{
    const start=new Date(now)
    start.setHours(0,0,0,0);start.setDate(start.getDate()-6)
    send([orders('009004')[0]],start.getTime()-1)
    for(const [index,no] of ['009001','009002','009014','009005'].entries()){
      const ids=orders(no)
      const n=index===3?2:3
      for(let i=0;i<n;i++){
        const when=i===0?start.getTime():at
        receive(send([ids[i]],when),[2,4,8,29][index]*min)
        change(ids[i],when+[3,6,22,54][index]*min)
      }
    }
    const page=employees(db,{page_size:'2'},now)
    expect(page.items).toHaveLength(2)
    expect(page.follow_up).toMatchObject({receipt_people:3,update_people:3,observed_people:4,
      receipt_median_ms:4*min,update_median_ms:6*min,slow_people:1,items:[{employee_no:'009014',slower_receipt:true,slower_update:true}]})
    expect(employees(db,{search:'009014'},now).follow_up).toMatchObject({receipt_people:3,observed_people:1,slow_people:1})
    expect(employees(db,{search:'009001'},now).follow_up.items).toHaveLength(0)
    const first=answerTurn(db,{category:'SINGLE',question:'近七天哪些责任人的办理时效偏慢，建议跟进谁？'},now)
    expect(first.follow_up).toEqual(page.follow_up)
    expect(first.selection).toBeUndefined()
    const summary=anonymousScope(first)
    expect(summary.timing).toEqual({observed:4,slow:1,slowReceipt:1,slowUpdate:1,waiting:0,unconfirmed:0,unchanged:0})
    expect(JSON.stringify(summary)).not.toMatch(/009014|林珂|employee_id|virtual-employee|ORD-/)
    const then=answerTurn(db,{category:'SINGLE',question:'帮我催办他们'},now,remember(db,first,'谁比较慢？'))
    expect(then.task?.kind).not.toEqual('REVIEW')
    expect(answerTurn(db,{category:'BULK',question:'谁催办时效比较慢'},now).knowledge).toBe(true)
  }finally{db.close()}
})

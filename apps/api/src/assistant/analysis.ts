import type {Db} from '../db/database.js'
import {bulkFilter} from '../orders/bulk.js'
import {orderFilter,orderSource} from '../orders/queries.js'
import {invalid,snapshot,type Model} from '../orders/shared.js'
import {inspectBulkRecipients} from '../reminders/bulk.js'

export type Request=Model['AssistantRequest']
// Exact matches stay on the server. Evidence shown to the user is capped at twelve.
export type Selection={ids:string[],label:string,queue?:{kind:NonNullable<Report['queue']>['kind'],base:Filters,cutoff:string,locked:string}}
export type Report=Omit<Model['AssistantReport'],'connection'>&{selection?:Selection}
type Filters=NonNullable<Request['filters']>
type Evidence=Report['evidence']
const limit=12
const counting=/(多少|几)(张|个|条)?(公众|大宗)?(订单|工单|单)|(?:订单|工单)(?:一共|总共|有|总数|数量)*(?:多少|几张|几单)|总单量/
const unreminded=/未(?:被|模拟)?催|没(?:有)?(?:被|模拟)?催|不催|无催办记录|从未.*催|没有催办记录/
const rules:[RegExp,string,string,string][]=[
  [/无需催|不用催|不需要催|不用再催|免催|不应.*催/,'目前没有「无需催办」的业务标记','订单状态和催办历史分别保存。可以查哪些订单未催过、当前由谁负责，是否需要催办仍由管理员判断。','工单管理 · 未设定自动催办规则'],
  [/收到.*(办结|办理|代表|什么意思|等于|完成)|回执.*(定义|规则)|多久.*提醒/,'「收到」仅代表这条通知已确认','每人每条合并消息独立计时，点击收到后停止每小时提醒。查看清单不会确认，也不会改变工单状态。当前为本机模拟。','催办中心 · 反馈响应'],
  [/重名|同名|客户经理.*(匹配|姓名|工号)/,'责任客户经理必须按姓名唯一匹配','姓名完全一致且只有一人时才展示工号供确认。重名、未匹配或没有有效员工 ID 时整批暂停，不按手机号猜测。','员工 ID 映射 · 大宗催办校验'],
  [/当前节点.*(取|算|定|选|判断)|多个节点|哪个节点|节点.*(顺序|排序)/,'先看最近导入批次，再看开始时间','大宗同批按有效开始时间倒序。时间相同或不可识别时，暂取原表靠上的一行，节点和状态取自同一行。','大宗工单 · 节点排序'],
  [/必填|表头|导入.*(字段|填|列)|缺列|留空/,'公众必填订单号和受理工号，大宗必填订单号','其他列可省略。公众姓名缺失时按工号匹配员工名单或同表记录，无法唯一确认时需要核对。','导入预览 · 校验规则'],
  [/最终责任人.*(谁|确定|判断|哪一列)|公众.*(归谁|谁负责)|流水号.*(唯一|多个)/,'公众工单按订单号识别','一个订单可有多个流水号。受理工号和受理工号姓名确定最终责任人，同一批次出现冲突时暂停导入。','公众工单 · 责任关系'],
  [/超时|逾期|在途时长|停留多久|平均时长|卡了几天|超期/,'当前数据无法认定超时','尚未约定环节进入时间和超时标准。受理时间、导入时间都不能代表进入某个节点的时刻。','字段登记 · 时效口径未确认'],
  [/同一?个人.*(多|条)|一人多单|合并规则|怎么合并/,'同一批次、同一接收人合并一条','按接收人归集订单。大宗取订单最近批次的人员，同单同人只列一次，多名处理人分别核对。','催办中心 · 按人合并']
]
function base(category:Request['category'],filters:Filters,total:number,headline:string,detail:string,basis:string,evidence:Evidence=[]):Report{
  return {category,filters,total,headline,detail,basis,evidence:evidence.slice(0,limit),source:'LOCAL'}
}
function note(category:Request['category'],headline:string,detail:string,basis='本地查询范围'){
  return {...base(category,{},0,headline,detail,basis),knowledge:true}
}
function empty(category:Request['category'],filters:Filters){
  return base(category,filters,0,'当前范围没有匹配的订单','请核对状态、节点或查询条件。没有订单时不会生成催办方案。','当前分类 · 本地订单')
}

type Observation={id:string,number:string|null,district:string|null,owner:string,staff:string,employee_id:string,
  previous:string|null,mappings:number,reminders:number,observed:string}
// Only the three busiest groups are rendered. The cohort and its counts span all pages.
function summarizeAttention(rows:Observation[]):NonNullable<Report['attention']>{
  const districts=new Map<string|null,number>(),owners=new Map<string,Observation&{count:number}>()
  for(const row of rows){
    const district=row.district?.trim()?row.district:null
    districts.set(district,(districts.get(district)??0)+1)
    const owner=owners.get(row.employee_id)
    if(owner)owner.count++
    else owners.set(row.employee_id,{...row,count:1})
  }
  const by_district=Array.from(districts,([district,count])=>({district,count})).sort((a,b)=>b.count-a.count).slice(0,3)
  const by_owner=[...owners.values()].sort((a,b)=>b.count-a.count||a.staff.localeCompare(b.staff)).slice(0,3)
    .map(({employee_id,owner,staff,count})=>({employee_id,name:owner,employee_no:staff,count}))
  return {districts:districts.size-Number(districts.has(null)),largest_district:by_district.find(g=>g.district!==null)?.count??0,
    largest_owner:by_owner[0]?.count??0,by_district,by_owner}
}

function singleAnalysis(db:Db,f:Filters,q:string):Report {
  const where=orderFilter(f,'list')
  const version=snapshot(db,f.snapshot)
  const rows=db.prepare(`SELECT w.work_order_id id,w.order_no number,w.district,a.owner_name owner,a.owner_no staff,a.employee_id,
    coalesce(w.last_changed_at,w.first_seen_at) observed,
    (SELECT h.owner_name FROM work_order_assignments h WHERE h.work_order_id=w.work_order_id
      AND h.owner_no<>a.owner_no ORDER BY h.rowid DESC LIMIT 1) previous,
    (SELECT count(*) FROM employee_ding_identities i WHERE i.employee_id=a.employee_id
      AND i.ended_at IS NULL AND trim(i.ding_user_id)<>'') mappings,
    (SELECT count(*) FROM ding_notifications n WHERE n.work_order_id=w.work_order_id
      AND n.employee_id=a.employee_id AND n.mode='MOCK' AND n.status='SIMULATED') reminders
    FROM `+orderSource+' WHERE '+where.sql+' ORDER BY '+(f.unchanged_before?'julianday(observed) ASC':'a.recorded_at DESC')+',w.order_no')
      .all(...where.values) as unknown as Observation[]
  if(!rows.length)return empty('SINGLE',f)
  const moved=rows.filter(o=>o.previous!==null),missing=rows.filter(o=>o.mappings!==1)
  let details=moved,headline=moved.length+' 张公众工单曾更换责任人'
  let detail='按最近一次不同的受理工号与当前责任人比对。'+(missing.length?'另有 '+missing.length+' 张订单需核对员工 ID 映射。':'当前范围每张订单均有唯一有效的本地映射。')
  let evidence=(o:typeof rows[number])=>o.previous+' → '+o.owner
  let basis='责任人历史 · 按订单去重'
  if(unreminded.test(q)){
    const prior=new Set(db.prepare(`SELECT DISTINCT w.order_no FROM work_orders w JOIN ding_notifications n USING(work_order_id)
      WHERE n.mode='MOCK' AND n.status='SIMULATED'`).all().map(r=>r.order_no))
    const untracked=rows.filter(o=>!prior.has(o.number))
    const people=new Set(untracked.map(o=>o.staff)).size
    return {...base('SINGLE',f,rows.length,untracked.length+' 张公众订单没有模拟催办记录',
      '当前由 '+people+' 名最终责任人负责。受理工号确定责任人，是否催办不改变归属。',
      '全部模拟历史 · 按订单核对，换人前的记录也计入。未催过不代表无需催办。',
      untracked.filter(o=>o.number).slice(0,limit).map(o=>({number:o.number!,note:o.owner+' · '+o.staff}))),
      unreminded:{count:untracked.length,people,multiple:0,missing:0},
      selection:{ids:untracked.map(o=>o.id),label:'未模拟催办的公众工单'}}
  }
  if(/映射|工号缺|缺工号|缺少工号|找不到人|没配/.test(q)){
    details=missing;headline=missing.length+' 张订单需核对员工 ID 映射'
    detail='当前受理工号需要且只能对应一条有效映射。此处不代表钉钉账号已验证。'
    evidence=o=>o.owner+' · '+(o.mappings?'映射不唯一':'缺少映射')
    basis='当前责任关系 · 员工 ID 映射'
  }else if(/催过|已催|催办记录|重复催/.test(q)){
    details=rows.filter(o=>o.reminders)
    headline=details.length+' 张订单对当前责任人有模拟催办记录'
    detail='按订单和当前责任人匹配，模拟记录不能证明员工收到或办理。'
    evidence=o=>o.owner+' · 本机模拟 '+o.reminders+' 次'
    basis='催办中心 · 全部模拟历史'
  }else if(counting.test(q)||f.order_no||f.owner||!moved.length&&!/换人|更换|变更|换过|转交|变化/.test(q)||/多少人|多少张|几人|人数|多少条|分布/.test(q)){
    details=rows;headline=rows.length+' 张公众订单涉及 '+new Set(rows.map(o=>o.staff)).size+' 名最终责任人'
    detail='其中 '+moved.length+' 张曾变更责任人，'+missing.length+' 张需核对映射。'
    evidence=o=>(o.previous?o.previous+' → ':'')+o.owner+' · '+(o.district||'未填区县')
    basis='订单主记录 · 当前责任关系'
  }
  const public_metrics={owners:new Set(rows.map(o=>o.employee_id)).size,reassigned:moved.length,unmapped:missing.length,reminded:rows.filter(o=>o.reminders).length}
  const attention=f.unchanged_before&&(!q||/核对顺序|未见更新|未见变化|未见记录变化/.test(q))?summarizeAttention(rows):undefined
  if(attention){
    headline=rows.length+' 张工单未见变化，涉及 '+public_metrics.owners+' 位责任人'
    detail=missing.length?'先核对 '+missing.length+' 张工单的员工 ID 映射，再按当前责任人分组。':
      public_metrics.reminded?'其中 '+public_metrics.reminded+' 张已对当前责任人模拟催办，请先核对历史，避免重复提醒。':
      moved.length?'其中 '+moved.length+' 张曾更换责任人，建议先确认交接情况，再按当前责任人合并催办。':
      '先核对最近导入和工单办理情况，再按当前责任人合并催办。'
    basis='按最后变化时间升序，无变化记录取首次登记。导入可能滞后，不能据此认定未办理或超时。'
    details=rows
    evidence=o=>o.owner+' · '+(o.district||'未填区县')+' · '+(o.mappings!==1?'核对映射':o.reminders?'已模拟催办':o.previous?'曾换人':'未对本人催办')
  }
  return {...base('SINGLE',f,rows.length,headline,detail,basis,details.filter(o=>o.number).slice(0,limit).map(o=>({number:o.number!,note:evidence(o)}))),
    snapshot:version,public_metrics,attention,selection:{ids:details.map(o=>o.id),label:attention?'未见变化的公众工单':headline}}
}

function bulkAnalysis(db:Db,f:Filters,q:string):Report{
  const {snapshot,where,index}=bulkFilter(db,{...f,view:'ORDERS'})
  const rows=db.prepare(`SELECT seq,record_id id,json_extract(fields_json,'$.order_no') number,
    json_extract(fields_json,'$.order_stage') stage,json_extract(fields_json,'$.order_status') status
    FROM bulk_order_records WHERE `+where.sql+' ORDER BY seq').all(...where.values) as unknown as {
    id:string,seq:number,number:string,stage:string|null,status:string|null}[]
  const n=rows.length
  if(!n)return empty('BULK',f)
  const people=(row:typeof rows[number])=>index!.current.get(row.seq)!.handlers.size
  const missing=rows.filter(r=>!people(r)),multi=rows.filter(r=>people(r)>1)
  const scope='大宗 · 最近导入批次 · 同一订单只计一次'
  if(unreminded.test(q)){
    const prior=new Set(db.prepare(`SELECT DISTINCT o.order_no FROM bulk_reminder_orders o JOIN bulk_reminder_messages m USING(message_id)
      WHERE m.mode='MOCK' AND m.status='SIMULATED'`).all().map(r=>r.order_no))
    const remaining=rows.filter(o=>!prior.has(o.number))
    const count=remaining.length,multiple=remaining.filter(o=>people(o)>1).length,missing=remaining.filter(o=>!people(o)).length
    const staff=new Set(remaining.flatMap(o=>[...index!.current.get(o.seq)!.handlers]))
    // Resolve labels from the observed batch, not today's directory or the last notification recipient.
    const labels=db.prepare(`SELECT current_handler_no no,json_extract(fields_json,'$.current_handler_name') name
      FROM bulk_order_records WHERE seq IN (SELECT value FROM json_each(?))
      AND coalesce(batch_id,record_id)=(SELECT coalesce(batch_id,record_id) FROM bulk_order_records WHERE seq=?)`)
    const priority=(r:typeof rows[number])=>!people(r)?0:people(r)>1?1:2
    const evidence=remaining.sort((a,b)=>priority(a)-priority(b)).slice(0,limit).map(r=>{
      const group=index!.current.get(r.seq)!
      const names=labels.all(JSON.stringify(group.seqs),r.seq)
      const assigned=[...group.handlers].map(no=>{
        const values=new Set(names.filter(x=>x.no===no&&x.name).map(x=>x.name))
        return values.size===1?[...values][0]+' '+no:no
      })
      return {number:r.number,note:assigned.length?assigned.join('、'):(r.status||'状态未填')+' · 缺处理人工号，待核对'}
    })
    return {...base('BULK',f,n,count+' 张大宗订单没有模拟催办记录',
      (count-multiple-missing)+' 张有一名处理人，'+multiple+' 张有多人，共涉及 '+staff.size+' 名处理人。'+
      (missing?missing+' 张缺有效工号，需核对归属。':'')+'催办对象不会替换当前处理人。',
      scope+' · 全部模拟历史。未催过不代表无需催办。',evidence),
      unreminded:{count,people:staff.size,multiple,missing},selection:{ids:remaining.map(r=>r.id),label:'未模拟催办的大宗工单'}}
  }
  if(!q||/多人|多个处理人|多人处理/.test(q)){
    const show=/多人|多个处理人/.test(q)?multi:missing.length?missing:multi
    const evidence=show.map(r=>({number:r.number,note:(r.stage||'未填节点')+' · '+(people(r)?people(r)+' 名处理人':'未找到有效处理人工号')}))
    return {...base('BULK',f,n,q?multi.length+' 张订单涉及多名处理人':n+' 张大宗订单中，'+missing.length+' 张未找到有效处理人工号',
      q?'展开订单查看同批人员，同一人同一单只列一次。':multi.length+' 张有多名处理人。催办前可对比三种接收人的覆盖范围。',scope,evidence),
      snapshot,bulk_metrics:bulkCounts(),
      selection:q?{ids:multi.map(r=>r.id),label:'多名处理人的订单'}:undefined}
  }
  function bulkCounts(){
    const count=(status:string)=>rows.filter(o=>o.status===status).length
    return {missing:missing.length,multiple:multi.length,waiting:count('待处理'),processing:count('处理中'),completed:count('已完成')}
  }
  if(counting.test(q)&&!/催|覆盖|对比|方案/.test(q)){
    const counts=bulkCounts()
    const groups=new Map<string,number>()
    for(const r of rows){const key=r.status||'未填状态';groups.set(key,(groups.get(key)??0)+1)}
    return {...base('BULK',f,n,'当前有 '+n+' 张大宗工单',
      [...groups].slice(0,8).map(([status,count])=>status+' '+count+' 张').join('，')+'。',scope),
      snapshot,bulk_metrics:counts,selection:{ids:rows.map(o=>o.id),label:'当前范围的大宗工单'}}
  }
  if(n>5000)return base('BULK',f,n,'当前范围超过 5,000 张订单','请先按当前节点、订单状态或归属地缩小范围后再比较。',scope)
  const ids=rows.map(r=>r.id)
  const check=(role:Model['BulkReminderRequest']['recipient_role'],selection=ids)=>inspectBulkRecipients(db,snapshot,selection,role)
  const names={HANDLER:'当前处理人',ACCOUNT_MANAGER:'责任客户经理',ACCEPTOR:'受理工号'}
  const inspect=(role:keyof typeof names)=>{
    const result=check(role)
    const issues=new Map(result.issues.map(issue=>[issue.order_no,issue.reason]))
    const covered=new Set(result.recipients.flatMap(person=>person.orders.map(o=>o.order_no)).filter(no=>!issues.has(no)))
    const plan={role,covered:covered.size,people:result.recipients.length,blocked:n-covered.size,repeats:result.repeat_count}
    return {plan,issues,recipients:result.recipients}
  }
  const handler=inspect('HANDLER'),manager=inspect('ACCOUNT_MANAGER'),acceptor=inspect('ACCEPTOR')
  const plans=[handler.plan,manager.plan,acceptor.plan]
  const target=/责任客户经理|按客户经理/.test(q)&&!/对比|比较|优先|补|转|换成/.test(q)?manager:/按受理工号/.test(q)?acceptor:handler
  const evidence=Array.from(target.issues,([number,note])=>({number,note}))
  const valid=plans.filter(p=>!p.blocked).sort((a,b)=>a.people-b.people)
  const best=valid[0],roleName=names[target.plan.role]
  const specified=/按受理工号|只按|只用|只能|按责任客户经理|按客户经理/.test(q)
  let headline=n+' 张订单，'+roleName+(target.plan.blocked?'有 '+target.plan.blocked+' 张需核对':'均可匹配')
  let detail=best?'若业务允许，按'+names[best.role]+'可覆盖 '+n+' 张，合并为 '+best.people+' 条模拟通知。':'三种方案均有异常，请先核对。'
  if(specified)detail=target.plan.blocked?'该方案存在异常，整批暂停。':'按'+roleName+'合并为 '+target.plan.people+' 条模拟通知。'
  if(f.search&&n===1)headline=rows[0].number+' · '+(rows[0].stage||'未填节点')+' · '+(rows[0].status||'未填状态')
  if(!evidence.length)for(const r of rows.slice(0,limit))evidence.push({number:r.number,note:(r.stage||'未填节点')+' · '+(r.status||'未填状态')})
  const report:Report={...base('BULK',f,n,headline,detail,scope,evidence),plans,snapshot,record_ids:ids,bulk_metrics:bulkCounts()}
  // A mixed policy is a comparison only. Never silently change anyone's recipient.
  if(handler.issues.size){
    const safe=rows.filter(o=>!handler.issues.has(o.number)),blocked=rows.filter(o=>handler.issues.has(o.number))
    const prior=new Set(safe.length?check('HANDLER',safe.map(o=>o.id)).recipients.map(p=>p.recipient_no):[])
    const fallback=check('ACCOUNT_MANAGER',blocked.map(o=>o.id))
    if(!fallback.issues.length){
      const additional=fallback.recipients.filter(p=>!prior.has(p.recipient_no)).length
      report.fallback={unmatched:blocked.length,recovered:blocked.length,additional}
      if(/补|转给|额外|增加|新增|优先/.test(q)){
        report.headline='异常单改由责任客户经理跟进，新增 '+additional+' 名接收人'
        report.detail='可补齐 '+blocked.length+' 张订单。这是分组测算，原催办窗口每次只选一种角色。'
      }
    }
  }
  if(!f.order_status)report.basis+=' · 未限定状态，请核对是否需要催办'
  return report
}

function feedbackAnalysis(db:Db,category:Request['category']):Report{
  const source=category==='BULK'?
    'SELECT f.id,f.received_ms,m.employee_id,m.recipient_name FROM mock_feedback f JOIN bulk_reminder_messages m USING(message_id)':
    'SELECT f.id,f.received_ms,f.employee_id,n.recipient_name FROM mock_feedback f JOIN ding_notifications n USING(group_id,employee_id) GROUP BY f.id'
  const rows=db.prepare(`SELECT employee_id,recipient_name,count(*) total,count(*) FILTER (WHERE received_ms IS NULL) pending,
    count(*) FILTER (WHERE received_ms IS NULL AND EXISTS(SELECT 1 FROM mock_hourly_reminders h WHERE h.feedback_id=r.id)) reminded
    FROM (`+source+') r GROUP BY employee_id ORDER BY reminded DESC,pending DESC,employee_id').all()
  const outstanding=rows.filter(r=>Number(r.pending)>0)
  const count=(key:string)=>rows.reduce((sum,r)=>sum+Number(r[key]),0)
  const pending=count('pending'),received=count('total')-pending,reminded=count('reminded'),people=outstanding.length
  const names=outstanding.slice(0,6).map(r=>r.recipient_name+'（'+r.pending+' 条）').join('、')
  const title=pending?people+' 人还有 '+pending+' 条模拟通知待确认':'当前没有待确认的模拟通知'
  return {...base(category,{},0,title,(names?names+(people>6?'等':'')+'。':'')+
    '已收到 '+received+' 条。仍待确认的通知中，已有 '+reminded+' 条触发过小时提醒。',
    '催办中心 · 当前分类全部已启用回执的通知 · 按消息计数，不代表办结'),feedback:{pending,received,people,reminded}}
}

export function analyze(db:Db,input:Request,now=Date.now()):Report{
  let q=(input.question??'').trim()
  if(q.includes('大宗')&&q.includes('公众'))return note(input.category,'请分别核对两类工单','公众按受理工号确定责任人，大宗可比较三种接收对象。')
  const category=q.includes('大宗')?'BULK':q.includes('公众')?'SINGLE':input.category
  for(const [test,title,answer,basis] of rules)if(test.test(q))return note(category,title,answer,basis)
  const bulk=category==='BULK'
  const f:Filters=category===input.category?{...input.filters}:{}
  const inactive=q.match(/(?<![\d.])(超过|至少|已满|满)?\s*(两|二|[1-9]\d{0,5})\s*天(以上)?\s*(?:都|一直)?(?:未见|没有|没|未|无)(?:记录)?(?:变化|变动|更新|办理|处理|进展)/)
  if(inactive){
    if(bulk)return note(category,'大宗工单暂不按未变化天数判断','节点开始时间不能证明最后一次变化时间。可核对当前节点及处理人。')
    const days=Number(inactive[2])||2
    const before=now-days*86400000-Number(inactive[1]==='超过')
    if(!f.unchanged_before||Date.parse(f.unchanged_before)>before)f.unchanged_before=new Date(before).toISOString()
    f.snapshot=snapshot(db,f.snapshot)
    q=q.replace(inactive[0],'未见变化')
  }
  if(q&&/昨天|昨日|今日|今天|上周|本周|最近.*天|排除|去掉|除了|不要|不含|大于|小于|超过|催办后/.test(q))
    return note(category,'请先在工单列表限定范围','当前支持按列表筛选结果分析。时间段、排除条件和催办后成效不能直接推断，未生成通知。')
  if(/收到|回执|未响应|没响应|反馈响应|待确认|没确认/.test(q)){
    if(!q.includes('催办中心')&&(Object.keys(f).some(k=>k!=='snapshot')||/这批|本批|这个订单/.test(q)))
      return note(category,'回执按整条消息记录','当前查询范围有筛选条件。请点击「催办中心还有谁没点收到？」查看该分类全部通知。')
    return feedbackAnalysis(db,category)
  }
  const match=q.match(/(?:ZQ-|ORD-)[A-Za-z0-9-]+/i)
  const searchKey=bulk?'search':'order_no'
  if(match){
    if(f[searchKey]&&f[searchKey]!==match[0].toUpperCase())
      return note(category,'订单号与原筛选条件不同','请先清除筛选条件后再查询。')
    f[searchKey]=match[0].toUpperCase()
  }
  if(q){
    const named=db.prepare('SELECT name FROM employees WHERE length(name)>=2 AND instr(?,name)>0').all(q)
    if(named.length){
      if(bulk||named.length!==1||match||f.owner||f.employee_id)
        return note(category,'请先在列表中核对人员身份','工单可能涉及多个角色或重名员工，请按工号筛选后再分析该列表。')
      f.owner=String(named[0].name)
    }
    const source=bulk?'bulk_order_records':'work_orders'
    for(const [key,column] of (bulk?[['order_status',"json_extract(fields_json,'$.order_status')"],['order_stage',"json_extract(fields_json,'$.order_stage')"],['user_location','user_location']]:
      [['status_text','status_text'],['stage_name','stage_name'],['district','district']])){
      const values=db.prepare('SELECT DISTINCT '+column+' v FROM '+source+' WHERE length(trim('+column+'))>=2').all()
        .map(r=>String(r.v)).filter(v=>q.includes(v)).sort((a,b)=>b.length-a.length)
      if(values.some(v=>!values[0].includes(v)))return note(category,'识别到同一字段有多个筛选值','请一次选择一个条件，避免扩大范围。')
      if(values.length){
        if(f[key]&&f[key]!==values[0])return note(category,'新条件与当前范围冲突','请清除原来的筛选条件或调整列表后再分析。')
        f[key]=values[0]
        if(!bulk&&key==='status_text')f.summary_status='1'
      }
    }
    if(!f[bulk?'user_location':'district']&&/[\u4e00-\u9fa5]{2,}[区县](?:的|有|工单|订单|[，。？]|$)/.test(q))
      return note(category,'没有匹配到对应的区县','请在列表中选择原始区县名称后再次分析。')
    const stated=q.match(/待处理|处理中|已完成|已办结|已撤销|未完成|已取消|未处理|待跟进/)
    if(stated&&!f[bulk?'order_status':'status_text']?.includes(stated[0]))
      return note(category,'当前没有识别到「'+stated[0]+'」这一原始状态','请在列表选定状态后再分析，系统不推断原码含义。')
    if(!match&&!/订单|工单|覆盖|处理人|客户经理|受理工号|催|映射|核对|人数|方案|归集|谁|换人|换过|变更|变化|转交|情况|通知|多少|异常|几张|补齐|新增|额外|按人|漏掉|漏单|几单/.test(q)&&!Object.keys(f).some(k=>q.includes(f[k]))){
      return note(category,'未识别出可核对的业务问题','可查询责任人变更、按人合并、催办对象对比，或输入订单号。')
    }
  }
  if(Object.keys(f).some(k=>!/^\w+$/.test(k)||['page','page_size','view','constructor','__proto__'].includes(k)))invalid()
  return bulk?bulkAnalysis(db,f,q):singleAnalysis(db,f,q)
}

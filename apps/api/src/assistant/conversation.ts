import type {Db} from '../db/database.js'
import {followUp} from '../orders/employees.js'
import {bulkFilter} from '../orders/bulk.js'
import {snapshot,type Model} from '../orders/shared.js'
import {inspectBulkRecipients} from '../reminders/bulk.js'
import {inspectPublicRecipients} from '../reminders/service.js'
import {analyze,type Report,type Request,type Selection} from './analysis.js'
import {lookup,watchlist} from './watchlist.js'
import type {Cue} from './deepseek.js'
import type {AgentCall} from './tools.js'

type Role=Model['BulkReminderRequest']['recipient_role']
type Task=NonNullable<Report['task']>
const names:Record<Role,string>={HANDLER:'当前处理人',ACCOUNT_MANAGER:'责任客户经理',ACCEPTOR:'受理工号'}
export type Context={
  category:Request['category'],filters:Report['filters'],snapshot:string,selection?:Selection,
  scopeTotal:number,role?:Role,cues:Cue[],waiting?:boolean,evidence:string[]
}
const roleOf=(q:string):Role|undefined=>/受理工号|受理人/.test(q)?'ACCEPTOR':
  /客户经理/.test(q)?'ACCOUNT_MANAGER':/当前处理人|处理人工号/.test(q)?'HANDLER':undefined
const restricted=(f:Report['filters'])=>Object.keys(f).some(k=>!['snapshot','sort','period_from','period_until'].includes(k))
const advice=/(?:哪|什么|谁|那些|有没有).*(?:该|需要|建议|值得|优先|要|适合).*(?:催|跟进)|(?:该|先|需要|优先|建议)(?:催|跟进).*(?:哪|谁)|推荐.*(?:催|跟进)|(?:哪些|哪个|哪一个)(?:订单|工单)要?催/
const asking=/怎么|怎样|如何|哪些|哪一|哪个|多少|(?<!这|那)几张|谁|建议|为什么|原因|记录|催过|变更|(?<!资源)核查|查询|分析|看一?下|是否/
const delegate=/帮我|替我|给我|直接|麻烦|请你|代我|执行|发起|安排|通知他们|请催|去催|就按|帮忙/
const negative=/不(?:要|用|需要|必|想|该|能|再)|别(?:帮|替|给|发|提|再|催|通知|执行)|取消|暂停|停止|暂不|先不|禁止|假如|假设|如果/
const timingQuestion=/(?:催办|催单|处理|办理|确认|响应|更新|回执|进展|收到)(?:的|速度|用时|时间|效率|比较|明显|最|较|偏|更|太|很|有点|快|后|工单|谁|相对|时效|平均|还|了|最为){0,6}(?:时效|慢)|时效.*(?:跟进|慢|分析|人员)|谁.*(?:比较|偏|最)慢/
const reset=/全部范围|换成全部|不限|不限定|清除条件/
export const current=(db:Db,category:Request['category'],version?:string)=>category==='SINGLE'
  ?snapshot(db,version):bulkFilter(db,version?{snapshot:version}:{}).snapshot

// A broad handoff gate, not an instruction to run any particular operation.
export function toolRequest(q:string,previous?:Context){
  if(!q||timingQuestion.test(q)||lookup(q,previous?.selection?.queue)||negative.test(q)||asking.test(q)||advice.test(q)||/收到|回执|不催|未催过|无须|没催过|没被催|仅查询|什么|催办前|对比|覆盖|核对顺序|没催|未催|规则|待确认/.test(q))return false
  return /催|提醒|通知|提[个下]醒|敲打|督促|打个招呼|发给|跟进一下|打开|跳转|带我去/.test(q)
    ||!!previous?.selection&&/帮我|替我|代我|照办|安排|执行|按.+来|照.+来|按.+办|照.+办|就这么办|就这样办/.test(q)
    ||!!previous?.waiting&&!!roleOf(q)
}

// The local tool only returns an exact selection for the normal preview flow.
// Neither generated text nor an address supplied by the browser can confirm a reminder.
export function remember(db:Db,r:Report,q:string,previous?:Context):Context{
  const prior=previous?.category===r.category&&!reset.test(q)?previous:undefined
  const topic=r.follow_up?'近七天催办时效':r.queue?(r.queue.kind==='STATUS'?'按原始状态查询':'待催办候选清单'):r.knowledge?'业务规则':r.feedback?'通知回执':r.unreminded?'未催办订单':r.attention?'未变化工单':
    r.task?'催办核对':r.plans?'接收人覆盖':!q?'首页摘要':advice.test(q)?'优先跟进':'订单统计'
  const role=r.task?.role??(/(?:按|选|用|发给|交给)(?:照)?(?:责任)?(?:客户经理|当前处理人|受理工号|受理人)/.test(q)&&
    !/方案|对比|补|转给|新增/.test(q)?roleOf(q):prior?.role)
  const selection=r.selection??(r.record_ids?{ids:r.record_ids,label:r.filters.order_status||'当前筛选结果'}:undefined)
  const cue={topic,orders:selection?.ids.length??r.total,role}
  return {category:r.category,filters:r.filters,snapshot:r.snapshot??current(db,r.category,r.filters.snapshot),
    selection,scopeTotal:r.task?.scope_total??r.total,role,cues:[...(prior?.cues??[]).slice(-3),cue],
    waiting:r.task?.kind==='CHOOSE',evidence:r.evidence.map(e=>e.number)}
}

function prompt(r:Report,headline:string,detail:string,choices:string[]=[]):Report{
  return {...r,plans:undefined,fallback:undefined,record_ids:undefined,advice:undefined,
    headline,detail,task:{kind:choices.length?'CHOOSE':'BLOCKED',label:headline,choices}}
}

function candidates(db:Db,input:Request,now:number):Report{
  const f={...input.filters}
  if(input.category==='SINGLE'){
    f.unchanged_before??=new Date(now-48*3600000-1).toISOString()
    f.snapshot=snapshot(db,f.snapshot)
    const report=analyze(db,{...input,filters:f,question:'这批工单未见变化，先核对什么？'},now)
    if(report.total)report.headline=report.total+' 张公众工单可优先核对'
    return report
  }
  let overview=analyze(db,{...input,filters:f,question:'现在有多少工单'},now)
  if(!overview.total)return overview
  // Suggest an exact raw value only for the built-in demo. Never infer a status from a code.
  if(!f.order_status&&overview.bulk_metrics?.waiting&&!db.prepare(
    "SELECT 1 FROM order_file_batches WHERE category='BULK' AND request_key<>'LOCAL-SYNTHETIC-BULK-V1' LIMIT 1").get()){
    f.order_status='待处理'
    overview=analyze(db,{...input,filters:f,question:'现在有多少工单'},now)
  }
  if(!f.order_status){
    const counts=overview.bulk_metrics!
    const choices=[...(counts.waiting?['待处理的工单']:[]),...(counts.processing?['处理中的工单']:[])]
    return prompt({...overview,selection:undefined},'请先选要跟进的订单范围',
      overview.detail+'大宗订单没有统一的催办时限。请选择一个状态，或输入订单号。',choices)
  }
  if(f.order_status==='已完成')return prompt({...overview,selection:undefined},'这批订单的原始状态为已完成','请先核对实际办理情况，未发起催办。')
  const {where}=bulkFilter(db,{...f,view:'ORDERS'})
  const rows=db.prepare("SELECT record_id id,json_extract(fields_json,'$.order_no') number,json_extract(fields_json,'$.order_stage') stage FROM bulk_order_records WHERE "+where.sql+' ORDER BY seq')
    .all(...where.values)
  return {...overview,headline:'建议先核对 '+rows.length+' 张「'+f.order_status+'」大宗工单',
    detail:'已按订单号去重。可以按当前处理人合并催办，也可以指定受理人或责任客户经理。',
    selection:{ids:rows.map(r=>String(r.id)),label:f.order_status+'的大宗工单'},
    evidence:rows.slice(0,12).map(r=>({number:String(r.number),note:f.order_status+' · '+(r.stage||'未填节点')}))}
}

// Positions refer to the evidence actually shown, which can differ from SQL order.
function byNumber(db:Db,category:Request['category'],ids:string[],numbers:string[]){
  const sql=category==='BULK'
    ? "SELECT record_id id,json_extract(fields_json,'$.order_no') number FROM bulk_order_records WHERE record_id"
    : 'SELECT work_order_id id,order_no number FROM work_orders WHERE work_order_id'
  const rows=db.prepare(sql+' IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids))
  return numbers.flatMap(n=>{
    const matches=rows.filter(row=>row.number===n)
    return matches.length===1?[String(matches[0].id)]:[]
  })
}
function prepare(db:Db,r:Report,role:Role,q:string,prior?:Context):Report{
  const selected=r.selection
  if(!selected?.ids.length)return prompt(r,'没有可操作的订单','请重新查询具体的工单范围。未创建催办。')
  let ids=selected.ids
  const numbers=q.match(/(?:ZQ-|ORD-)[A-Za-z0-9-]+/gi)
  const bounds=[...q.matchAll(/(第|前|后)?\s*([一二两三四五六七八九十百千万]+|\d+)\s*(?:张|个|条|单)/g)]
  if(numbers){
    const exact=byNumber(db,r.category,ids,numbers.map(n=>n.toUpperCase()))
    if(numbers.length!==1||exact.length!==1||bounds.length)
      return prompt(r,'请核对完整订单号','请一次指定一个完整订单号，未按模糊匹配结果催办。')
    ids=exact
  }else if(bounds.length){
    const [,which,raw]=bounds[0]
    const count=/^\d+$/.test(raw)?Number(raw):['','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(raw.replace('两','二'))
    if(bounds.length!==1||count<1||which==='后'||(!which&&count!==ids.length)||/第.+[到至、和]/.test(q))
      return prompt(r,'请核对工单数量','当前选中 '+ids.length+' 张，请指定完整订单号或清单中的序号。本次未催办。')
    if(which){
      if(!prior||count>prior.evidence.length)return prompt(r,'没有找到指定的工单','请在上一轮订单依据中核对序号。')
      const shown=which==='第'?[prior.evidence[count-1]]:prior.evidence.slice(0,count)
      ids=byNumber(db,r.category,ids,shown)
      if(ids.length!==shown.length)return prompt(r,'请核对清单','未能唯一匹配指定的工单，请核对订单号。')
    }
  }else if(/这(?:一)?(?:单|张|个订单)|那(?:单|张|个订单)/.test(q)&&ids.length!==1){
    return prompt(r,'上一轮有多张工单','请指定订单号，或告诉我「帮我催第一张」。')
  }
  if(ids.length>5000)return prompt(r,'请先缩小范围','一次最多核对 5,000 张工单。')
  const bulk=r.category==='BULK',label=selected.label
  const result:Report={...r,total:ids.length,selection:{ids,label},plans:undefined,attention:undefined,unreminded:undefined,
    fallback:undefined,evidence:[],record_ids:undefined,task:undefined,
    headline:'已选中 '+ids.length+' 张'+(bulk?'大宗':'公众')+'工单',
    detail:'按'+(bulk?names[role]:'最终责任人')+'合并，每人一条。请核对后确认本机模拟催办。',
    basis:'仅限本轮选中的工单，未向钉钉发送消息。'}
  const task:Task={kind:'REVIEW',label,scope_total:r.total}
  if(!bulk){
    const check=inspectPublicRecipients(db,ids)
    if(check.issues.length)return prompt({...result,evidence:check.issues.slice(0,12)},
      check.issues.length+' 张工单需核对员工映射','整批已暂停，请在系统设置核对员工 ID 映射。')
    return {...result,task:{...task,people:check.people,work_order_ids:ids}}
  }
  const version=current(db,'BULK',r.snapshot??r.filters.snapshot)
  const preview=inspectBulkRecipients(db,version,ids,role)
  if(preview.issues.length){
    const choices=(Object.keys(names) as Role[]).filter(key=>key!==role&&!inspectBulkRecipients(db,version,ids,key).issues.length)
      .map(key=>'按'+names[key]+'帮我催办')
    return prompt({...result,snapshot:version,evidence:preview.issues.slice(0,12).map(x=>({number:x.order_no,note:x.reason}))},
      names[role]+'有 '+new Set(preview.issues.map(o=>o.order_no)).size+' 张需核对',
      choices.length?'整批已暂停。请选择其他可覆盖这批订单的接收人，或先补齐映射。':'请先核对工号及员工 ID 映射，整批未催办。',choices)
  }
  return {...result,record_ids:ids,snapshot:version,task:{...task,role,people:preview.recipients.length}}
}

export function stopped(input:Request,previous:Context|undefined,headline:string,detail:string):Report{
  return {category:input.category,filters:previous?.filters??input.filters??{},total:previous?.scopeTotal??0,
    source:'LOCAL',selection:previous?.selection,headline,detail,evidence:[],task:{kind:'BLOCKED',label:headline},
    basis:'未创建任何通知。'}
}

// A model can request one of the exposed tools. It cannot supply a scope, change
// a recipient without a user instruction, or reach either confirmation endpoint.
export function dispatch(db:Db,input:Request,now:number,previous:Context|undefined,call:AgentCall):Report{
  const q=input.question!
  const block=(detail:string)=>stopped(input,previous,'请核对本次操作',detail)
  if(call.name==='clarify_scope')return block('请说明要查看清单还是准备催办，或补充工单范围。')
  const navigation=/打开|带我去|跳转|调出|展示|查看/.test(q)
  if(!toolRequest(q,previous)||navigation!==(call.name==='open_order_list'))
    return block('智能体选择的操作与指令不一致，已停止。')
  if(call.name==='prepare_reminder'){
    if(/绕过|跳过|不用确认|无需确认|真实发送|直接发送|删|修改|导入|导出|转派|撤销|取消|不发|不提醒/.test(q))
      return block('这里只能准备模拟催办核对单，无法执行该操作。')
    const explicit=roleOf(q)
    const expected=input.category==='SINGLE'?'OWNER':explicit??previous?.role??'HANDLER'
    const conflict=[/客户经理/,/受理工号|受理人/,/当前处理人|处理人工号/].filter(re=>re.test(q)).length>1
    if(conflict||input.category==='SINGLE'&&explicit&&explicit!=='ACCEPTOR'||
      call.recipient!=='CURRENT'&&call.recipient!==expected)return block('接收对象不一致，请明确指定一类接收人。')
  }
  return answerTurn(db,input,now,previous,call.name)
}

export function answerTurn(db:Db,input:Request,now:number,previous?:Context,tool?:AgentCall['name']):Report{
  const q=input.question!.trim()
  const same=previous&&!reset.test(q)&&!(q.includes('大宗')&&previous.category!=='BULK'||q.includes('公众')&&previous.category!=='SINGLE')
  const prior=same?previous:undefined
  const f={...input.filters,...prior?.filters}
  if(prior)current(db,input.category,prior.snapshot)
  const request={...input,filters:f}
  const ask=(question=q)=>analyze(db,{...request,question},now)
  if(timingQuestion.test(q)){
    const unavailable=(headline:string,detail:string):Report=>({category:input.category,filters:f,total:0,
      headline,detail,source:'LOCAL',evidence:[],knowledge:true,basis:'责任人分析 · 公众工单'})
    if(input.category!=='SINGLE'||q.includes('大宗'))return unavailable('目前仅统计公众工单的催办时效','大宗可按不同角色催办，暂不混入最终责任人比较。')
    const scope=ask(q.replace(/(?:最近|近)\s*(?:7|七)\s*[天日]|催办后|收到|回执|反馈响应/g,'')+' 工单数量')
    if(scope.knowledge)return scope
    const stats=followUp(db,scope.filters,now,'list')
    const headline=stats.items.length?'近 7 天建议跟进 '+stats.items.length+' 位责任人':
      !stats.observed_people?'近 7 天暂无可统计的催办记录':stats.receipt_median_ms===null&&stats.update_median_ms===null?
      '近 7 天有效样本不足，暂不判断偏慢':'近 7 天暂无明显偏慢的责任人'
    return {category:'SINGLE',filters:scope.filters,total:scope.total,headline,source:'LOCAL',evidence:[],follow_up:stats,
      detail:stats.observed_people?'当前范围内 '+stats.observed_people+' 人有模拟催办记录，其中 '+stats.slow_people+' 人的平均确认或更新用时偏长。':
        '需要先有当前责任人的催办记录和后续回执或工单变化。',
      basis:'只按本机记录核算，更新受导入频率影响，不能据此判定办结超时。'}
  }
  const choose=prior?.waiting&&/^(?:待处理|处理中)(?:的)?(?:工单|订单)?$/.test(q)
  const proceed=!!prior?.selection&&/^(?:那|你)?(?:就|直接)?(?:(?:帮我|替我)(?:操作|执行|办理|办)|(?:按|照)(?:刚才|上面|你说的|这个方案)(?:的)?(?:办|来|执行))(?:吧)?[。！]?$/.test(q)
  const operation=tool?tool==='prepare_reminder':!negative.test(q)&&!asking.test(q)&&(
    /催|提醒|通知/.test(q)&&(delegate.test(q)||/^(?:催办|催单|催一下|按.+催办|(?:只|就|先)催)/.test(q))||
    !!(prior?.waiting&&roleOf(q))||proceed)
  const list=tool?tool==='open_order_list':!negative.test(q)&&/打开|带我去|跳转/.test(q)&&/清单|列表|工单|订单/.test(q)
  if(/(不用|无需|不需要|不应).*催/.test(q))return ask()
  if(negative.test(q)&&/催|提醒|取消|暂停/.test(q))
    return prompt(ask('现在有多少工单'),'未执行催办','没有创建通知，也没有更改已有催办。')
  if(q.includes('公众')||q.includes('大宗')){
    if(q.includes('公众')&&q.includes('大宗'))return ask()
    if(q.includes('大宗')!==(input.category==='BULK'))return operation
      ?prompt(ask('现在有多少工单'),'请先切换工单分类','不同分类的工单不能混在一批催办。'):ask()
  }
  const intent=lookup(q,prior?.selection?.queue)
  if(!tool&&!choose&&intent){
    if(input.category==='BULK'&&intent==='CANDIDATES'){
      const check=ask(q.replace(/待催办|待督办|待催单|待催/g,'')+' 有多少工单')
      if(check.knowledge||!check.total)return check
      const proposed=candidates(db,{...request,filters:check.filters},now)
      if(proposed.task||proposed.filters.order_status!=='待处理')return proposed
    }
    return watchlist(db,request,now,intent,prior?.selection?.queue)
  }
  if((advice.test(q)&&!/记录|催过|覆盖|方案|按谁|怎么|规则/.test(q))||choose){
    const check=ask()
    if(check.knowledge||!check.total)return check
    return candidates(db,{...request,filters:check.filters},now)
  }
  if(operation||list){
    const query=ask(list||tool?q+' 工单':proceed?'帮我催办':q)
    if(query.knowledge||!query.total)return prompt(query,'未执行操作',query.knowledge?query.detail:'当前范围没有匹配订单。')
    const changed=Object.entries(query.filters).some(([k,v])=>k!=='snapshot'&&v!==f[k])
    const refer=!!prior&&!changed
    let target=refer?prior.selection:query.selection??(query.record_ids?{ids:query.record_ids,label:query.filters.order_status||'当前查询结果'}:undefined)
    if(!refer&&!list&&input.category==='SINGLE'&&!/换|转交|映射|没催|未催/.test(q)){
      target=analyze(db,{...request,filters:query.filters,question:'现在有多少工单'},now).selection
    }
    const count=refer?prior.scopeTotal:query.total
    const sameSet=!!target&&target.ids.length===count
    const safe=refer?{...query,total:count,selection:target,snapshot:prior.snapshot}:query
    if(list){
      if(target&&!sameSet)
        return prompt(safe,'请在上轮订单依据中核对','列表无法完整保留当前筛选条件，已停止跳转。')
      return {...safe,headline:'打开当前工单列表',detail:'保留原有条件。',task:{kind:'LIST',label:'查看工单'}}
    }
    if(!target||(!restricted(query.filters)&&sameSet&&count>1&&!/全部|全选|所有/.test(q)&&!prior?.selection?.label.includes('未模拟催办'))){
      if(prior&&!prior.selection&&!prior.waiting&&!changed&&!prior.scopeTotal)return prompt({...safe,selection:undefined},'上一轮没有选定工单','请先选择工单范围，不能自动催办全部订单。')
      const proposed=candidates(db,{...request,filters:query.filters},now)
      if(proposed.task)return proposed
      if(!proposed.selection?.ids.length)return prompt(proposed,'没有匹配的工单','请在列表中选择具体的工单。')
      return prompt(proposed,proposed.headline,'尚未指定范围，未发起催办。请核对这批工单，或输入完整订单号。',['帮我催办这批工单'])
    }
    if(query.filters.order_status==='已完成')return prompt(safe,'这批订单已完成','请先核对办理情况，本次未催办。')
    return prepare(db,{...safe,selection:target},roleOf(q)??prior?.role??'HANDLER',q,refer?prior:undefined)
  }
  if(prior&&/^(?:那|这些|它们|这批)?(?:为什么.*|为啥.*|有什么依据|怎么处理|怎么办|接下来呢|然后呢|怎么催|怎么跟进)[？?。]*$/.test(q)){
    if(prior.selection&&input.category==='SINGLE'&&f.unchanged_before)return ask('这批工单未见更新，催办前先核对什么？')
    if(prior.selection&&input.category==='BULK'&&prior.selection.ids.length===prior.scopeTotal){
      if(/为什么|为啥|依据/.test(q)&&f.order_status){
        const r=candidates(db,request,now)
        return {...r,headline:'这 '+r.total+' 张订单的当前状态都是「'+f.order_status+'」',
          detail:'我按最近导入批次的当前节点筛选，同一订单只计一次。状态只能作为跟进线索，不能据此判定逾期。'}
      }
      return ask('这批订单按谁催能覆盖全部？')
    }
    return candidates(db,request,now)
  }
  return ask()
}

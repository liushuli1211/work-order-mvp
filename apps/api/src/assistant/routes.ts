import {createHash,randomUUID} from 'node:crypto'
import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Db} from '../db/database.js'
import {invalid,read,OrderError,type Model} from '../orders/shared.js'
import {demoBooks} from '../orders/files/demoBooks.js'
import {analyze,type Request,type Report} from './analysis.js'
import {validModelKey,type ModelVault} from './localKey.js'
import {anonymousScope,type Analyst} from './deepseek.js'
import {answerTurn,current,dispatch,remember,stopped,toolRequest,type Context} from './conversation.js'
import type {AgentCall} from './tools.js'

// Only return known, actionable diagnoses. Never echo a provider body, exception or key.
function modelFailure(error:unknown) {
  const message=error instanceof Error?error.message:''
  const http=/^HTTP (\d{3})$/.exec(message)?.[1]
  const fail=(why:string,retryable=true)=>({notice:why+'，已保留本地核算结果。',retryable})
  if(http==='401')return fail('云端密钥验证失败，请检查模型设置',false)
  if(http==='402')return fail('云端账户余额不足',false)
  if(http==='403')return fail('云端访问被拒绝，请检查服务权限',false)
  if(http==='429')return fail('云端请求过于频繁，请稍后重试')
  if(http==='408'||http==='504'||(error instanceof Error&&['AbortError','TimeoutError'].includes(error.name)))
    return fail('云端响应超时，请稍后重试')
  if(http?.startsWith('5'))return fail('云端服务暂不可用（HTTP '+http+'）')
  if(http)return fail('云端拒绝了请求（HTTP '+http+'），请检查接口配置',false)
  if(message==='empty')return fail('云端返回了空白内容')
  if(message==='truncated')return fail('云端回答被截断')
  if(message==='malformed'||error instanceof SyntaxError)return fail('云端回答格式不完整，无法解析')
  if(message==='unsafe')return fail('云端建议包含无法核实的数字或办理结论')
  if(message==='unsupported route')return fail('云端建议的接收方式未通过本地覆盖校验')
  if(message==='invalid tool')return fail('智能体没有返回可安全执行的工具指令')
  if(error instanceof TypeError)return fail('无法连接云端服务，请检查网络')
  return fail('云端分析出现异常，请稍后重试')
}

function demoOnly(db:Db){
  // Every imported batch must be a built-in seed or a byte-identical demonstration file.
  // Reject even one unrecognised batch, regardless of later updates to the same orders.
  return !db.prepare(`SELECT 1 FROM work_order_import_batches b WHERE b.dataset<>'LOCAL-SYNTHETIC'
      AND NOT EXISTS (SELECT 1 FROM order_file_batches f WHERE f.batch_id=b.batch_id
        AND f.category='SINGLE' AND f.file_hash=b.sha256 AND f.file_hash IN (SELECT value FROM json_each(?)))
    UNION ALL SELECT 1 FROM work_orders WHERE origin<>'EXCEL' OR batch_id IS NULL
    UNION ALL SELECT 1 FROM order_file_batches WHERE request_key<>'LOCAL-SYNTHETIC-BULK-V1'
      AND NOT (category='SINGLE' AND file_hash IN (SELECT value FROM json_each(?))
        OR category='BULK' AND file_hash IN (SELECT value FROM json_each(?)))
    UNION ALL SELECT 1 FROM bulk_order_records WHERE origin<>'EXCEL' OR batch_id IS NULL LIMIT 1`)
    .get(JSON.stringify(demoBooks.SINGLE),JSON.stringify(demoBooks.SINGLE),JSON.stringify(demoBooks.BULK))
}
function isPrivate(db:Db,q:string){
  if(/[\r\n\t@]|[a-zA-Z]+-|\d{4}|电话|工号为|姓名|客户名|住址|身份证|密码|密钥|[a-zA-Z0-9_]{12}/.test(q))return true
  return !!db.prepare("SELECT 1 FROM employees WHERE (length(name)>0 AND instr(?,name)>0) OR instr(?,employee_no)>0 LIMIT 1").get(q,q)
}
const session=(req:FastifyRequest)=>createHash('sha256').update(req.headers.authorization!).digest('hex')
const homePrompt={
  SINGLE:'首页督办提示。核对超过两天未见记录变化的公众工单，结合责任人变更、人员映射和历史催办，给出最优先的一步，限四十字。',
  BULK:'首页督办提示。结合大宗订单的当前状态、缺处理人工号和多人处理情况，给出一条优先核对建议，限四十字。'
}
type Suggestion={advice:string}|ReturnType<typeof modelFailure>
type Entry={fingerprint:string,result:Promise<Suggestion>,failed?:boolean}
type Settings={key:string,until:number,digests:Map<Request['category'],Entry>}
function fingerprint(report:Report){
  // Exclude the rolling timestamp itself. The set crossing 48 hours and its metrics matter.
  return JSON.stringify([report.snapshot??report.filters.snapshot,anonymousScope(report),report.selection?.ids])
}
export function assistantRoutes(api:FastifyInstance,db:Db,now:()=>number,analyst?:Analyst,demo={value:''},vault?:ModelVault){
  let saved='',unreadable=false
  if(analyst&&vault){
    try{saved=vault.load()}
    catch{unreadable=true}
    if(saved||unreadable)demo.value=''
  }
  const storage=(req:FastifyRequest)=>analyst&&vault?.adminId===req.admin!.admin_id?vault:undefined
  const keys=new Map<string,Settings>()
  const pending=new Set<string>()
  const chats=new Map<string,{until:number,turns:Map<string,Context>}>()
  const purge=()=>{
    for(const [id,v] of keys)if(v.until<=now())keys.delete(id)
    for(const [id,v] of chats)if(v.until<=now())chats.delete(id)
  }
  const timer=setInterval(purge,60000).unref()
  api.addHook('onClose',async()=>{clearInterval(timer);keys.clear();chats.clear();demo.value='';saved=''})
  function status(req:FastifyRequest){
    purge()
    const synthetic=demoOnly(db)
    if(!synthetic){demo.value='';keys.clear()}
    const local=storage(req),id=session(req)
    if(synthetic&&local&&saved&&!keys.has(id)){
      keys.set(id,{key:saved,until:Date.parse(req.admin!.expires_at),digests:new Map()})
    }
    const temporary=!!analyst&&!!demo.value
    const state:Model['AssistantStatus']={available:!!analyst,configured:keys.has(id)||temporary,synthetic,temporary}
    if(local)state.local_state=unreadable?'ERROR':saved?'SAVED':'EMPTY'
    return state
  }
  const body=(properties:Record<string,object>,required:string[])=>({body:{type:'object',required,properties,additionalProperties:false}})
  api.get('/assistant/connection',async req=>status(req))
  api.post<{Body:Model['AssistantConnection']}>('/assistant/connection',{
    schema:body({key:{type:'string',maxLength:256},persist:{type:'boolean'}},['key'])
  },async req=>{
    const id=session(req),key=req.body.key.trim(),local=storage(req)
    req.body.key=''
    if(key){
      if(!analyst||!demoOnly(db))invalid('仅本机虚拟工单环境可以使用云端模型。')
      if(!validModelKey(key))invalid('请检查 API Key 格式。')
    }
    if(req.body.persist){
      if(!local)invalid('当前服务不支持在本机保存密钥。')
      try{
        if(key)local.save(key)
        else local.clear()
      }catch{invalid('无法更新本机加密配置，请检查 Windows 用户和本机写入权限。')}
      // Rotate only after the encrypted replacement is safely in place.
      for(const [token,v] of keys)if(!key||v.key!==key)keys.delete(token)
      saved=key
      unreadable=false
    }else{
      if(local&&(saved||unreadable))invalid('已启用本机保存，请在模型设置中更新或移除本机密钥。')
      if(!key)keys.delete(id)
      else if(keys.get(id)?.key!==key)keys.set(id,{key,until:Date.parse(req.admin!.expires_at),digests:new Map()})
    }
    demo.value=''
    return status(req)
  })
  api.post<{Body:Request}>('/assistant/analyze',{schema:body({
    category:{type:'string',enum:['SINGLE','BULK']},question:{type:'string',maxLength:240},
    model:{type:'boolean'},home:{type:'boolean'},retry:{type:'boolean'},context_id:{type:'string',format:'uuid'},
    filters:{type:'object',maxProperties:32,additionalProperties:{type:'string',maxLength:512}}
  },['category'])},async req=>{
    const payload=req.body,q=payload.question?.trim()??'',id=session(req)
    const until=Date.parse(req.admin!.expires_at)
    if(payload.home&&(q||payload.context_id||Object.keys(payload.filters??{}).some(k=>k!=='snapshot'&&
      !(payload.category==='SINGLE'&&k==='unchanged_before'))))invalid()
    const {connection,previous,planning}=read(db,()=>{
      const connection=status(req)
      const previous=payload.context_id?chats.get(id)?.turns.get(payload.context_id):undefined
      if(payload.context_id&&(!previous||previous.category!==payload.category))
        throw new OrderError(409,'STALE_CONTEXT','上轮分析已失效，请新建对话后重新选择工单。')
      if(payload.home&&payload.category==='SINGLE'&&!payload.filters?.unchanged_before)
        payload.filters={...payload.filters,unchanged_before:new Date(now()-48*3600000-1).toISOString()}
      const key=keys.get(id)?.key??demo.value
      const planning=payload.model&&key&&connection.synthetic&&analyst?.plan&&toolRequest(q,previous)
        &&!isPrivate(db,q)&&!/订单号|手机号/.test(q)
        ?{key,plan:analyst.plan,version:current(db,payload.category,previous?.snapshot??payload.filters?.snapshot)}:undefined
      return {connection,previous,planning}
    })
    let call:AgentCall|undefined,failed:Report|undefined
    if(planning){
      if(pending.has(id))throw new OrderError(409,'AGENT_BUSY','已有任务正在处理。请等本次操作结束后再试。')
      pending.add(id)
      try{
        call=await planning.plan(planning.key,{category:payload.category,question:q,
          previous:previous?.cues??[],selected:previous?.selection?.ids.length??0,role:previous?.role})
      }catch(e){
        const {notice,retryable}=modelFailure(e)
        failed={...stopped(payload,previous,'智能体调用失败',notice.replace('，已保留本地核算结果。','。请核对后再试。')),retryable}
      }finally{pending.delete(id)}
      if(!status(req).synthetic||(keys.get(id)?.key??demo.value)!==planning.key||until<=now()||
        (payload.context_id&&chats.get(id)?.turns.get(payload.context_id)!==previous))
        throw new OrderError(409,'STALE_CONTEXT','模型设置或会话已变化，本次未操作。请刷新后重试。')
    }
    const {report,context}=read(db,()=>{
      if(planning)current(db,payload.category,planning.version)
      const report=failed??(call?dispatch(db,payload,now(),previous,call):q?answerTurn(db,payload,now(),previous):analyze(db,payload,now()))
      if(call&&report.task){report.source='DEEPSEEK';report.task.tool=call.name}
      const context=q||payload.home?remember(db,report,q,previous):undefined
      return {report,context}
    })
    const {selection,...visible}=report
    const local:Model['AssistantReport']={...visible,connection}
    if(context){
      const chat=chats.get(id)??{until,turns:new Map<string,Context>()}
      local.context_id=randomUUID()
      chat.turns.set(local.context_id,context)
      if(chat.turns.size>32)chat.turns.delete(chat.turns.keys().next().value!)
      chats.set(id,chat)
    }
    if(planning||!payload.model||report.knowledge||report.task||!report.total||(report.follow_up&&!report.follow_up.items.length))return local
    const v=keys.get(id)
    if(payload.home){
      // Only session or explicitly persisted keys authorize automatic requests.
      if(!v||!analyst||!connection.synthetic)return local
      const category=report.category,signature=fingerprint(report)
      let entry=v.digests.get(category)
      if(!entry||entry.fingerprint!==signature||(entry.failed&&payload.retry)){
        const result=Promise.resolve().then(()=>analyst(v.key,homePrompt[category],visible)).then(advice=>({advice})).catch(modelFailure)
        entry={fingerprint:signature,result}
        v.digests.set(category,entry)
      }else local.cache_hit=true
      // Concurrent tabs and rapid refreshes share this same pending request.
      const outcome=await entry.result
      entry.failed='notice' in outcome
      if(keys.get(id)!==v||until<=now()||!demoOnly(db))return {...local,connection:status(req)}
      if(v.digests.get(category)!==entry||read(db,()=>fingerprint(analyze(db,payload,now())))!==signature)
        throw new OrderError(409,'STALE_DIGEST','工单或催办记录已变化，请刷新督办提示。')
      return {...local,...outcome,source:'advice' in outcome?'DEEPSEEK' as const:'LOCAL' as const}
    }
    if(!q)return local
    const key=v?.key??demo.value
    if(!analyst||!key||!connection.synthetic)return {...local,notice:'当前未开启模型，仅展示本地分析。'}
    if(isPrivate(db,q)||/订单号|手机号/.test(q))return {...local,notice:'问题可能包含人员或标识信息，已切换本地查询。'}
    if(pending.has(id))return {...local,notice:'已有问题正在分析，仅展示本地结果。',retryable:true}
    pending.add(id)
    try{
      const area=report.filters.district||report.filters.user_location
      const question=report.follow_up?'根据近七天模拟催办汇总，管理员应当怎样沟通跟进？':
        report.queue&&area?q.replaceAll(area,'当前区县'):q
      const advice=await analyst(key,question,visible,previous?.category===report.category?previous.cues:undefined)
      if((keys.get(id)?.key??demo.value)!==key||Date.parse(req.admin!.expires_at)<=now()||!demoOnly(db))return {...local,connection:status(req)}
      return {...local,source:'DEEPSEEK' as const,advice}
    }catch(e){
      return {...local,...modelFailure(e)}
    }finally{pending.delete(id)}
  })
  return (req:FastifyRequest)=>{keys.delete(session(req));chats.delete(session(req))}
}

import { categoryContracts } from './category-contracts.mjs'
import { assistantContracts } from './assistant-contracts.mjs'
import { mappingContracts } from './mapping-contracts.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { parse, stringify } from 'yaml'
import openapiTS, { astToString } from 'openapi-typescript'

const path = 'packages/contracts/'
const original = await readFile(path + 'openapi.v0.2.yaml')
if (createHash('sha256').update(original).digest('hex') !== '077cff47123791d44d22bf3f26cb80eb111a46e5a81679f539d80179a1d3da4c') {
  throw Error('V0.2 契约已变化，请检查原件和行尾格式。')
}
const doc = parse(original.toString())
const text = { type: 'string', minLength: 1 }
const object = properties => ({ type:'object', required:Object.keys(properties), additionalProperties:false, properties })
const json = name => ({'application/json':{schema:{ $ref:'#/components/schemas/'+name }}})
const me = { admin_id:text, username:text, role:{type:'string',const:'ADMIN'}, expires_at:{type:'string',format:'date-time'} }
Object.assign(doc.components.schemas, {
  LoginRequest: object({username:{ ...text,maxLength:64 },password:{...text,maxLength:256,writeOnly:true}}),
  AdminSession: object(me),
  LoginResult: object({...me,token_type:{ type:'string', const:'Bearer'},access_token:text})
})
doc.info.version = '0.2.12'
doc.info.description = '对 V0.2 的增量。仅登录允许未认证调用，其余均校验 ADMIN。W1 开放认证、字段登记查询、系统设置摘要及工单总览的无参数只读查询。开放区域分析、责任人分析、工单查询、人工补录、环节及历史查询。两类工单开放按人合并的本机 MOCK 催办。大宗可按当前处理人、受理工号或姓名唯一的责任客户经理预览，确认前重新校验，按分类查询历史。开放员工 ID 映射管理与五列 Excel 导入导出。工单分类支持公众工单和大宗工单，独立登记字段。开放两类本机 Excel 导入预览、确认、历史与导出。其他接口仅供契约评审。'
doc.components.responses.Error429 = {description:'登录尝试过多，请稍后再试。',content:json('Problem')}
const ready = new Set(['mapIdentity','listFields','settings','districts','employees','listOrders','createManualOrder','getOrder',
  'orderChanges','orderAssignments','listOrderStages','notificationHistory','previewReminder','confirmReminder'])
for(const operation of ['preview','confirm']){
  doc.paths['/notifications/'+operation].post['x-implementation-scope']='本机 MOCK，十分钟预览有效期。一次确认全批，按责任人合并消息，逐单仅返回模拟完成或模拟失败，不提供真实发送。'
}
doc.components.schemas.ReminderRequest.properties.message.maxLength=1000
doc.components.schemas.ReminderRequest.properties.all_for_employee_id={...text,description:'选择该员工全部公众工单时提供。只核对范围，接收人仍由当前责任关系和员工映射决定。'}
doc.components.schemas.ReminderTarget.properties.order_no={type:['string','null'],description:'公众订单号'}
doc.components.schemas.NotificationGroup.properties.message_count={type:'integer',minimum:0,description:'本批按最终责任人合并的模拟消息数，results 逐订单留痕。'}
doc.components.schemas.Notification.properties.merged_orders={type:'integer',minimum:1,description:'同一条模拟消息涵盖的订单数'}
doc.components.schemas.Notification.properties.orders={type:'array',items:object({work_order_id:text,order_no:{type:['string','null']}}),description:'消息视图中同一接收人的订单列表'}
doc.paths['/notifications'].get.parameters.push({in:'query',name:'view',required:false,schema:{type:'string',enum:['messages']},description:'按本批实际模拟消息分页。省略时逐订单返回记录。'})
doc.components.schemas.Notification.properties.order_no={type:['string','null'],description:'公众订单号'}
doc.components.schemas.Notification.properties.serial_no={type:['string','null'],description:'当前原始流水号'}
doc.components.schemas.Notification.properties.operator_name={type:['string','null'],description:'操作管理员账号'}
doc.paths['/notifications'].get.parameters.push({in:'query',name:'search',required:false,schema:text,description:'流水号、订单号、内部编号或历史接收人工号和姓名片段'})
const {WorkOrder,Overview,ManualCreate} = doc.components.schemas
doc.components.schemas.Owner.description='每单恰好一人。按受理工号和受理工号姓名保存当前分配快照。导入时若未提供姓名，按完整工号匹配已有员工或同一文件中的唯一姓名，保留来源行原值。不依赖钉钉映射。'
for(const [key,value] of Object.entries(ManualCreate.properties.fields.properties)){
  if(key==='handler_no'||key==='handler_name')value.maxLength=128
  else value.anyOf[0].maxLength=512
}
ManualCreate.properties.note.maxLength=1000
doc.components.parameters.Key.schema.maxLength=200
WorkOrder.properties.manual_note={type:['string','null'],description:'人工补录备注'}
WorkOrder.properties.reminder_count={type:'integer',minimum:0,description:'该订单已有的催办记录数'}
WorkOrder.properties.owner_order_count={type:'integer',minimum:1,description:'当前最终责任人名下的全部公众工单数，跨页且不受列表筛选影响。'}
WorkOrder.properties.serial_numbers={type:'array',items:text,uniqueItems:true,description:'该公众订单下全部非空流水号，按最近导入优先去重。流水号筛选匹配任一来源行。'}
WorkOrder.properties.synthetic={type:'boolean',description:'本机合成工单'}
WorkOrder.properties.latest_stage={
  anyOf:[object({stage_record_id:text,stage_name:text,imported_at:{type:'string',format:'date-time'}}),{type:'null'}],
  description:'最近导入的非空环节记录。同一批次按来源行号倒序。导入时间只表示系统记录时间，原始环节名称及多值标记不变。'
}
Overview.properties.synthetic_count={type:'integer',minimum:0,description:'当前库的合成工单数量'}
Overview.properties.daily_activity={type:'array',items:object({day:text,created:{type:'integer'},changed:{type:'integer'}}),
  description:'最近七个本机自然日的首次登记、变更工单数，分别按工单去重。'}
doc.paths['/work-orders'].get.parameters.push(
  {in:'query',name:'owner',required:false,schema:text,description:'按当前受理工号或姓名片段匹配'},
  {in:'query',name:'origin',required:false,schema:{type:'string',enum:['EXCEL','MANUAL']},description:'按来源筛选'},
  {in:'query',name:'summary_status',required:false,schema:{type:'string',enum:['1']},description:'状态汇总下钻时仅匹配主记录。日常搜索按同一环节来源行匹配原码、说明和时间，无来源行时使用主记录。'},
  {in:'query',name:'stage_only',required:false,schema:{type:'string',enum:['1']},description:'环节汇总下钻时只统计有环节记录的工单'}
)
const cutoff={in:'query',name:'unchanged_before',required:false,schema:{type:'string',format:'date-time'},
  description:'最后变化时间（无变化时取首次登记）早于或等于该时点。区域分析仅增加未变化计数，工单列表按该时点过滤。'}
doc.paths['/districts'].get.parameters.push(cutoff)
doc.paths['/districts'].get['x-implementation-scope']='区域分析。默认统计本机今日增量。主记录状态保留原码，环节按来源行分组。未填区县单列，汇总指标覆盖全部匹配结果。'
doc.paths['/work-orders'].get.parameters.push(cutoff,
  {in:'query',name:'district_empty',required:false,schema:{type:'string',enum:['1']},description:'限定未填写区县，允许同时查询空状态或空环节。'})
const {District,DistrictPage}=doc.components.schemas
const integer={type:'integer',minimum:0}
District.properties.unchanged_orders={type:['integer','null'],minimum:0,description:'未指定截止时点时为 null。'}
District.required.push('unchanged_orders')
const {district,...metrics}=District.properties
doc.components.schemas.DistrictSummary=object({...metrics,district_count:integer,synthetic_count:integer})
const channelList={type:'array',items:text}
const districtFields={
  summary:{$ref:'#/components/schemas/DistrictSummary'},
  period_from:{type:'string',format:'date-time'},period_until:{type:'string',format:'date-time'},
  channel_departments:channelList,channel_grids:channelList
}
Object.assign(DistrictPage.properties,districtFields)
DistrictPage.required.push(...Object.keys(districtFields))
const staff=doc.paths['/employees'].get
staff['x-implementation-scope']='责任人分析。按当前责任关系汇总有匹配工单的员工，工号升序。按本机自然日统计增量，状态分布使用工单主记录原码，最近变化不包含初次登记。'
staff.parameters.push({in:'query',name:'search',required:false,schema:{...text,maxLength:512},description:'当前员工姓名或工号片段'},
  ...doc.paths['/work-orders'].get.parameters.filter(p=>['summary_status','district_empty'].includes(p.name)))
const {EmployeePage}=doc.components.schemas
const duration={type:['integer','null'],minimum:0,description:'毫秒，无有效样本时为空。'}
doc.components.schemas.EmployeeTiming=object({
  messages:integer,received:integer,avg_receipt_ms:duration,longest_pending_ms:duration,
  orders:integer,updated:integer,avg_update_ms:duration,longest_unchanged_ms:duration,
  oldest_unchanged_order:{type:['string','null']},last_reminded_at:{type:['string','null'],format:'date-time'}
})
const timing={$ref:'#/components/schemas/EmployeeTiming'}
const followFlag={type:'boolean'}
doc.components.schemas.EmployeeFollowUp=object({
  period_from:districtFields.period_from,period_until:districtFields.period_until,
  min_samples:integer,min_people:integer,margin_percent:integer,min_gap_ms:integer,
  receipt_people:integer,update_people:integer,receipt_median_ms:duration,update_median_ms:duration,
  observed_people:integer,slow_people:integer,pending:integer,unchanged:integer,
  items:{type:'array',items:object({
    employee_id:text,employee_no:text,name:text,timing,
    slower_receipt:followFlag,slower_update:followFlag,waiting:followFlag
  })}
})
doc.components.schemas.Employee.properties.timing=timing
doc.components.schemas.Employee.required.push('timing')
staff['x-implementation-scope']+=' 催办时效限当前责任关系和所选期间内有回执机制的模拟消息。确认按合并消息计，工单按期间内首次催办到首次状态或环节变化计，观察截至查询时。'
staff['x-implementation-scope']+=' 跟进建议固定近 7 个自然日，按同范围内达到样本数的个人均值取中位数，搜索姓名和工号只缩小展示范围。'
const employeeFields={
  timing,follow_up:{$ref:'#/components/schemas/EmployeeFollowUp'},
  summary:object({total:integer,new_orders:integer,changed_orders:integer,status_changed_orders:integer,synthetic_count:integer}),
  period_from:districtFields.period_from,period_until:districtFields.period_until,
  available_districts:channelList,available_statuses:channelList
}
Object.assign(EmployeePage.properties,employeeFields)
EmployeePage.required.push(...Object.keys(employeeFields))
doc.paths['/overview'].get['x-implementation-status'] = 'partial'
doc.paths['/overview'].get['x-implementation-scope'] = 'W1 仅开放无参数全库汇总。区间为库内全部记录至读取时点，快照使用工单数据版本。携带筛选或快照参数返回 400。完整统计和下钻另行验收。'
for (const group of Object.values(doc.paths)) {
  for (const op of Object.values(group)) op['x-implemented'] = ready.has(op.operationId)
}
for (const [name,method,summary,result] of [
  ['login','post','管理员登录','LoginResult'],
  ['me','get','获取当前登录身份','AdminSession'],
  ['logout','post','撤销当前会话',null]
]) {
  const login = name === 'login'
  const errors = login ? [400,401,403,429,500] : [401,403,500]
  const responses = Object.fromEntries(errors.map(code => [code,{$ref:'#/components/responses/Error'+code}]))
  if (result) responses[200] = { description:summary+'成功',content:json(result) }
  else responses[204] = { description:'会话已撤销，无响应体' }
  doc.paths['/auth/'+name] = { [method]:{
    operationId:'auth'+name[0].toUpperCase()+name.slice(1),tags:['认证'],summary,
    'x-implemented':true, security: login ? [] : [{adminAuth:[]}],
    ...(login ? {requestBody:{required:true,content:json('LoginRequest')}} : {'x-required-role':'ADMIN'}),
    responses
  }}
}
mappingContracts(doc,{object,json,text,integer})
categoryContracts(doc,{object,json,text,integer})
assistantContracts(doc,{object,json,text,integer})
const files = {
  'openapi.yaml': stringify(doc,{aliasDuplicateObjects:false,lineWidth:125}),
  'schema.d.ts': astToString(await openapiTS(doc))
}
for (const [name, content] of Object.entries(files)) {
  if (process.argv.includes('--check')) {
    if (await readFile(path+name,'utf8') !== content) throw Error('契约或类型不同步，请运行 npm run contracts')
  } else await writeFile(path+name,content)
}
const operationCount=Object.values(doc.paths).reduce((total,path)=>total+Object.keys(path).length,0)
console.log('OpenAPI 3.1 · '+doc.info.version+' · '+operationCount+' operations')

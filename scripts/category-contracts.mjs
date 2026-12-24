export function categoryContracts(doc,{object,json,text,integer}){
  const schemas=doc.components.schemas
  const ref=name=>({$ref:'#/components/schemas/'+name})
  const parameter=name=>({$ref:'#/components/parameters/'+name})
  schemas.OrderCategory={type:'string',enum:['SINGLE','BULK'],description:'Excel 公众工单必填订单号与受理工号。订单号唯一，允许多个流水号，同批责任人冲突阻止导入。跨批次按订单号追加环节，保留责任变更历史。姓名缺失时按完整工号匹配已登记员工和本表中的唯一姓名，无法匹配或冲突时按原行号提示核对。大宗仅必填订单号，与当前处理人工号一起分组，缺当前处理人工号时单行成组，可另选受理工号或按唯一姓名匹配责任客户经理。其他列可省略或留空。大宗分组限于同一文件，两类均保留全部原始行。'}
  const single={type:'string',const:'SINGLE'},bulk={type:'string',const:'BULK'}
  schemas.WorkOrder.properties.category=single
  schemas.Overview.properties.category=single
  schemas.Overview.properties.bulk_record_count={...integer,description:'大宗原始记录数，不计入公众工单或状态汇总。'}
  schemas.Overview.properties.bulk_order_count={...integer,description:'大宗订单号去重后的订单数。'}
  schemas.Settings.properties.bulk_rule_version=text
  schemas.RegistryPage.properties.category=ref('OrderCategory')
  schemas.RegistryPage.required.push('category')
  doc.paths['/field-registry'].get.parameters.push({name:'category',in:'query',schema:{...ref('OrderCategory'),default:'SINGLE'},
    description:'缺省查询公众工单，各类别字段登记单独编号。'})
  const labels={
    "order_no": "订单号",
    "order_type": "订单类型",
    "order_source": "订单来源",
    "order_status": "订单状态",
    "service_no": "业务号码",
    "operation_type": "操作类型",
    "order_stage": "订单环节",
    "product_name": "商品名称",
    "customer_name": "客户名称",
    "customer_manager": "客户经理",
    "manager_phone": "客户经理电话",
    "account_manager": "责任客户经理",
    "account_manager_phone": "责任客户经理电话",
    "initiator_affiliation": "发起方归属",
    "accepting_department": "受理部门",
    "acceptor_no": "受理工号",
    "start_time_raw": "开始时间",
    "finish_time_raw": "完成时间",
    "cross_month_raw": "是否跨月",
    "current_handler_no": "当前处理人工号",
    "current_handler_name": "当前处理人姓名",
    "user_location": "用户归属地"
  }
  const fieldMap=maxLength=>({type:'object',properties:Object.fromEntries(Object.entries(labels).map(([key,title])=>[key,{type:['string','null'],maxLength,title}])),
    additionalProperties:{type:['string','null'],maxLength},
    description:'以本类登记版本的逻辑字段名为准，仅接受该版本已登记的原始字段和扩展字段。'})
  const manualFields=fieldMap(512)
  manualFields.properties.order_no={type:'string',title:'订单号',minLength:1,maxLength:512,pattern:'\\S'}
  const item={record_id:text,category:bulk,origin:{type:'string',enum:['MANUAL','EXCEL']},registry_version:text,
    group_id:text,group_rows:integer,batch_id:{type:['string','null']},row_number:{type:['integer','null']},
    recorded_at:{type:'string',format:'date-time'},fields:ref('BulkFields')}
  const strings={type:'array',items:text}
  const buckets={type:'array',items:object({value:{type:['string','null']},count:integer})}
  Object.assign(schemas,{
    BulkFields:{...fieldMap(2048),description:'原始字段保留文本。列表和补录回执中的电话已脱敏，详情仅供 ADMIN 查看。'},
    BulkCreate:object({registry_version:text,fields:{...manualFields,required:['order_no'],minProperties:1,
      description:'订单号必填。时间和跨月标记按原文保存，不自行生成业务状态。'}}),
    BulkRecord:object(item),
    BulkNodePage:object({snapshot:text,page:integer,page_size:integer,total:integer,items:{type:'array',items:ref('BulkRecord')}}),
    BulkPage:object({category:bulk,items:{type:'array',items:ref('BulkRecord')},snapshot:text,total:integer,page:integer,page_size:integer,
      by_status:buckets,by_stage:buckets,by_location:buckets,last_imported_at:{type:['string','null']},
      summary:object({groups:integer,departments:integer,handlers:integer,locations:integer,with_finish_time:integer}),
      choices:object({accepting_department:strings,user_location:strings,cross_month_raw:strings,order_status:strings,order_stage:strings})})
  })
  schemas.BulkRecord.properties.node_count={...integer,description:'订单视图中，该订单跨批次留存的原始节点行数。'}
  schemas.BulkRecord.properties.handler_count={...integer,description:'订单最近导入批次中不同当前处理人工号数。'}
  schemas.BulkPage.properties.summary.properties.nodes={...integer,description:'订单视图中符合条件的订单所含全部节点记录数。'}
  const query=name=>({name,in:'query',schema:{...text,maxLength:512}})
  const list=[parameter('Page'),parameter('Size'),query('snapshot'),query('search'),query('accepting_department'),query('user_location'),query('cross_month_raw'),query('order_status'),query('order_stage'),query('group_id'),
    {name:'missing',in:'query',schema:{type:'string',enum:['order_status','order_stage','user_location']}},
    {name:'view',in:'query',schema:{type:'string',enum:['ORDERS']},description:'默认保留原始行。ORDERS 按订单号取最近批次的当前节点后再筛选、汇总、分页。同批按开始时间倒序，同时间或均不可识别时按原行号升序。'}]
  for(const [id,path,method,summary,parameters,result] of [
    ['listBulkRecords','/bulk-orders','get','查询大宗订单或原始行及筛选范围内汇总',list,'BulkPage'],
    ['getBulkNodes','/bulk-orders/{id}/nodes','get','按记录 ID 查询同订单全部节点，当前节点在首位，其余按批次和原始开始时间排列',[parameter('Id'),parameter('Page'),parameter('Size'),query('snapshot')],'BulkNodePage'],
    ['createBulkRecord','/bulk-orders','post','补录一条大宗工单记录，不按业务字段合并',[parameter('Key')],'BulkRecord'],
    ['getBulkRecord','/bulk-orders/{id}','get','按大宗记录内部 ID 查询原始详情',[parameter('Id')],'BulkRecord']
  ]){
    const responses={200:{description:summary,content:json(result)}}
    for(const code of [400,401,403,404,409,500])responses[code]={$ref:'#/components/responses/Error'+code}
    const route=doc.paths[path]??={}
    route[method]={operationId:id,summary,tags:['大宗工单'],security:[{adminAuth:[]}],'x-required-role':'ADMIN','x-implemented':true,
      parameters,...(method==='post'?{requestBody:{required:true,content:json('BulkCreate')}}:{}),responses}
  }
  const category=ref('OrderCategory')
  const optional={type:['string','null']}
  const bulkOrder=object({record_id:text,order_no:text,group_id:text})
  const bulkDetails={department:optional,started:optional,cross_month:optional}
  Object.assign(bulkOrder.properties,{district:optional,type:optional,status:optional,stage:optional,...bulkDetails})
  const testRecipient={type:'string',pattern:'^\\*{4}.{4}$',description:'本机虚拟工单共用的测试接收账号掩码，仅模拟。'}
  schemas.WorkOrder.properties.test_recipient=testRecipient
  schemas.MappingItem.properties.test_recipient=testRecipient
  schemas.ReminderTarget.properties.test_recipient=testRecipient
  const recipientRole={type:'string',enum:['HANDLER','ACCEPTOR','ACCOUNT_MANAGER']}
  const bulkPerson=object({recipient_no:text,recipient_name:text,orders:{type:'array',items:bulkOrder}})
  bulkPerson.properties.test_recipient=testRecipient
  const simulated={mode:{type:'string',const:'MOCK'},status:{type:'string',const:'SIMULATED'},receipt_id:{type:'null'}}
  Object.assign(schemas,{
    BulkReminderRequest:object({snapshot:text,recipient_role:recipientRole,record_ids:{type:'array',minItems:1,uniqueItems:true,items:text},
      scope:{type:'string',enum:['SELECTED','EMPLOYEE'],description:'选中记录或单个员工的全部大宗订单。接收人由服务端查员工工号和有效映射确定。'}}),
    BulkReminderPreview:object({preview_id:optional,expires_at:optional,mode:simulated.mode,order_count:integer,
      historical_count:{...integer,description:'同一订单也已选中最新批次时，从催办中排除的旧行数。仅选旧行须重新选择。'},
      employee_total:integer,repeat_count:integer,recipients:{type:'array',items:bulkPerson},
      issues:{type:'array',items:object({order_no:text,staff_no:optional,reason:text})}}),
    BulkReminderConfirm:object({preview_id:text,confirm:{type:'boolean',const:true},message:{...text,maxLength:1000},
      acknowledge_repeats:{type:'boolean'}}),
    BulkReminderReceipt:object({batch_id:text,...simulated,order_count:integer,message_count:integer}),
    BulkReminderMessage:object({...bulkPerson.properties,...simulated,recipient_role:recipientRole,message_id:text,batch_id:text,message:text,operator_name:text,confirmed_at:text}),
    BulkReminderPage:object({page:integer,page_size:integer,total:integer,items:{type:'array',items:ref('BulkReminderMessage')}})
  })
  schemas.BulkReminderRequest.properties.selection_unit={type:'string',enum:['ORDER','ROW'],default:'ROW',
    description:'ORDER 覆盖订单最新批次全部人员。ROW 仅处理指定原始行。均按人员与订单去重。'}
  for(const [path,operationId,summary,body,result,parameters] of [
    ['/bulk-reminders/preview','previewBulkReminder','预览大宗催办对象和去重订单，10 分钟有效','BulkReminderRequest','BulkReminderPreview',[]],
    ['/bulk-reminders/confirm','confirmBulkReminder','按人合并并记录本机模拟结果','BulkReminderConfirm','BulkReminderReceipt',[parameter('Key')]],
    ['/bulk-reminders','bulkReminderHistory','查询大宗模拟催办消息',null,'BulkReminderPage',[parameter('Page'),parameter('Size'),query('search'),query('record_id')]]
  ]){
    const responses={200:{description:summary,content:json(result)}}
    for(const code of [400,401,403,404,409,500])responses[code]={$ref:'#/components/responses/Error'+code}
    doc.paths[path]={[body?'post':'get']:{operationId,summary,tags:['大宗工单'],security:[{adminAuth:[]}],
      'x-required-role':'ADMIN','x-implemented':true,parameters,...(body?{requestBody:{required:true,content:json(body)}}:{}),responses}}
  }
  Object.assign(schemas,{
    OrderFileReceipt:object({batch_id:text,category,file_name:text,registry_version:integer,row_count:integer,group_count:integer,
      committed_at:text,operator:text}),
    OrderFileHistory:object({items:{type:'array',items:ref('OrderFileReceipt')}}),
    OrderFilePreview:object({category,preview_id:optional,expires_at:optional,row_count:integer,group_count:integer,
      invalid:integer,multi_person:integer,missing_person:integer,numeric_ids:integer,new_headers:strings,
      duplicate:{anyOf:[ref('OrderFileReceipt'),{type:'null'}]},
      items:{type:'array',items:object({row:integer,number:optional,serial_no:optional,staff_no:optional,stage:optional,issue:optional,note:optional})}}),
    OrderFileConfirm:object({preview_id:text,confirm:{type:'boolean',const:true}}),
    OrderFileExport:object({filters:{type:'object',additionalProperties:{type:'string',maxLength:512},
      description:'当前类别列表的查询条件。空对象导出全部，不接受分页参数。'}})
  })
  const xlsx={'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':{schema:{type:'string',format:'binary'}}}
  const content=name=>name==='xlsx'?xlsx:json(name)
  schemas.ReminderLine=object({number:text,district:optional,type:optional,status:optional,stage:optional})
  Object.assign(schemas.ReminderLine.properties,{serial:optional,accepted:optional,business:optional,...bulkDetails})
  schemas.ReminderTarget.properties.line=ref('ReminderLine')
  schemas.ReminderCard=object({lines:{type:'array',items:ref('ReminderLine'),description:'仅含当前接收人的催办订单，按确认时内容展示。'},category:ref('OrderCategory'),recipient_name:text,recipient_role:text,message:text,
    confirmed_at:{type:'string',format:'date-time'},order_count:integer,districts:strings,legacy:{type:'boolean'}})
  schemas.ReminderCard.properties.test_recipient=testRecipient
  const feedbackState={type:'string',enum:['PENDING','RECEIVED']}
  const nullableTime={type:['string','null'],format:'date-time'}
  schemas.MockFeedback=object({mode:{type:'string',const:'MOCK'},state:feedbackState,
    received_at:nullableTime,next_at:nullableTime,last_at:nullableTime,reminder_count:integer})
  for(const name of ['ReminderCard','Notification','BulkReminderMessage'])schemas[name].properties.feedback=ref('MockFeedback')
  for(const path of ['/notifications','/bulk-reminders'])doc.paths[path].get.parameters.push(
    {name:'feedback',in:'query',required:false,schema:feedbackState,description:'只查询已启用模拟回执的新消息。'})
  const path='/reminder-cards/{category}/{id}/mock-receive'
  const receiptResponses={200:{description:'首次点击的本机模拟回执，重复点击时间不变。',content:json('MockFeedback')}}
  for(const code of [400,401,403,404,500])receiptResponses[code]={$ref:'#/components/responses/Error'+code}
  doc.paths[path]={post:{operationId:'mockReceiveReminder',summary:'模拟收件人点击收到，仅停止这条合并通知的本机模拟提醒',tags:['模拟催办'],
    security:[{adminAuth:[]}],'x-implemented':true,'x-required-role':'ADMIN',
    parameters:[{name:'category',in:'path',required:true,schema:category},parameter('Id')],
    requestBody:{required:true,content:{'application/json':{schema:object({action:{type:'string',const:'MOCK_RECEIVE'}})}}},responses:receiptResponses}}
  for(const [suffix,operationId,summary,result] of [
    ['','reminderCard','查看单一收件人的模拟催办图片数据和订单清单','ReminderCard'],
    ['/file','downloadReminderSheet','下载该收件人确认时的催办清单，不含联系方式','xlsx']
  ]){
    const responses={200:{description:summary,content:content(result)}}
    for(const code of [400,401,403,404,409,500])responses[code]={$ref:'#/components/responses/Error'+code}
    doc.paths['/reminder-cards/{category}/{id}'+suffix]={get:{operationId,summary,tags:['模拟催办'],security:[{adminAuth:[]}],
      'x-required-role':'ADMIN','x-implemented':true,parameters:[{name:'category',in:'path',required:true,schema:category},parameter('Id')],responses}}
  }
  for(const [path,method,operationId,summary,body,result] of [
    ['history','get','orderFileHistory','最近 100 个已提交工单批次',null,'OrderFileHistory'],
    ['{category}/template','get','orderTemplate','下载当前分类 Excel 空白样表',null,'xlsx'],
    ['{category}/preview','post','previewOrderFile','本地校验并按编号和工号预览，10 分钟有效','xlsx','OrderFilePreview'],
    ['{category}/confirm','post','confirmOrderFile','确认写入同类文件，原始行保留，整批提交','OrderFileConfirm','OrderFileReceipt'],
    ['{category}/export','post','exportOrderFile','导出筛选结果的所有原始环节行，含原始联系方式','OrderFileExport','xlsx']
  ]){
    const responses={200:{description:summary,content:content(result)}}
    for(const code of [400,401,403,404,409,500])responses[code]={$ref:'#/components/responses/Error'+code}
    const parameters=path==='history'?[{name:'category',in:'query',schema:category}]:[{name:'category',in:'path',required:true,schema:category}]
    if(body==='OrderFileConfirm')parameters.push(parameter('Key'))
    if(body==='xlsx')parameters.push({name:'file_name',in:'query',required:true,schema:text})
    doc.paths['/order-files/'+path]={[method]:{operationId,summary,tags:['工单文件'],security:[{adminAuth:[]}],
      'x-required-role':'ADMIN','x-implemented':true,parameters,...(body?{requestBody:{required:true,content:content(body)}}:{}),responses}}
  }
}

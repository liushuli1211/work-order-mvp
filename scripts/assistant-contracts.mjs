export function assistantContracts(doc,{object,json,text,integer}){
  const category={type:'string',enum:['SINGLE','BULK']}
  const role={type:'string',enum:['HANDLER','ACCEPTOR','ACCOUNT_MANAGER']}
  const fields={type:'object',additionalProperties:{type:'string',maxLength:512},maxProperties:32}
  const array=items=>({type:'array',items})
  const optional=(required,extra)=>({...object(required),properties:{...required,...extra}})
  const flag={type:'boolean'}
  Object.assign(doc.components.schemas,{
    AssistantConnection:optional({key:{type:'string',maxLength:256,writeOnly:true,description:'空字符串移除所选范围的密钥。'}},
      {persist:{type:'boolean',description:'显式选择在当前 Windows 用户下加密保存，默认仅本次登录。'}}),
    AssistantStatus:optional({available:flag,configured:flag,synthetic:flag,temporary:flag},
      {local_state:{type:'string',enum:['EMPTY','SAVED','ERROR'],description:'仅支持本机加密配置时返回，不返回密钥。'}}),
    AssistantRequest:optional({category},{
      question:{type:'string',maxLength:240},filters:fields,model:flag,
      home:{type:'boolean',description:'当前首页分类的匿名分析，已配置密钥时按数据复用。'},
      retry:flag,context_id:{type:'string',format:'uuid',description:'同一登录会话、同一工单分类的上一轮分析。'}
    }),
    AssistantReport:optional({
      category,headline:text,detail:text,basis:text,total:integer,
      evidence:array(object({number:text,note:text})),
      connection:{$ref:'#/components/schemas/AssistantStatus'},
      source:{type:'string',enum:['LOCAL','DEEPSEEK']},filters:fields
    },{
      follow_up:{$ref:'#/components/schemas/EmployeeFollowUp'},
      plans:array(object({role,covered:integer,people:integer,blocked:integer,repeats:integer})),
      record_ids:array(text),snapshot:text,advice:text,notice:text,retryable:flag,
      context_id:text,cache_hit:flag,
      queue:optional({kind:{type:'string',enum:['SUGGEST','CANDIDATES','STATUS']},
        items:array(object({number:text,stage:text,status:text,owner:text}))},{status:text,status_count:integer}),
      bulk_metrics:object({missing:integer,multiple:integer,waiting:integer,processing:integer,completed:integer}),
      task:optional({kind:{type:'string',enum:['REVIEW','CHOOSE','BLOCKED','LIST']},label:text},{
        role,choices:array(text),work_order_ids:array(text),scope_total:integer,people:integer,
        tool:{type:'string',enum:['prepare_reminder','open_order_list','clarify_scope'],description:'仅在云端模型返回有效工具调用后标记，由本机后台执行。'}
      }),
      fallback:object({unmatched:integer,recovered:integer,additional:integer}),
      public_metrics:object({owners:integer,reassigned:integer,unmapped:integer,reminded:integer}),
      attention:object({
        districts:integer,largest_district:integer,largest_owner:integer,
        by_district:array(object({district:{type:['string','null']},count:integer})),
        by_owner:array(object({employee_id:text,name:text,employee_no:text,count:integer}))
      }),
      feedback:object({pending:integer,received:integer,reminded:integer,people:integer}),
      unreminded:object({count:integer,people:integer,multiple:integer,missing:integer}),
      knowledge:flag
    })
  })
  for(const [path,name,summary,input,output] of [
    ['analyze','analyzeOrders','首页匿名分析、带上下文的业务问答及操作规划。分析本身不发送通知。','AssistantRequest','AssistantReport'],
    ['connection','setAssistantConnection','设置或清除本次会话或本机的模型密钥，仅本机演示服务可用','AssistantConnection','AssistantStatus']
  ]){
    const responses={200:{description:summary,content:json(output)}}
    for(const code of [400,401,403,409,500])responses[code]={$ref:'#/components/responses/Error'+code}
    doc.paths['/assistant/'+path]={post:{operationId:name,tags:['督办助手'],summary,security:[{adminAuth:[]}],
      'x-implemented':true,'x-required-role':'ADMIN',requestBody:{required:true,content:json(input)},responses}}
  }
  doc.paths['/assistant/connection'].get={operationId:'getAssistantConnection',tags:['督办助手'],
    summary:'读取本次登录的模型设置状态，不返回密钥或调用模型',security:[{adminAuth:[]}],
    'x-implemented':true,'x-required-role':'ADMIN',responses:{
      200:{description:'当前会话状态',content:json('AssistantStatus')},
      401:{$ref:'#/components/responses/Error401'},403:{$ref:'#/components/responses/Error403'},500:{$ref:'#/components/responses/Error500'}
    }}
}

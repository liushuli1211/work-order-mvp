export function mappingContracts(doc,{object,json,text,integer}) {
  const string={type:'string'},nullable={type:['string','null']}
  const ref=name=>({$ref:'#/components/schemas/'+name})
  const list=name=>({type:'array',items:ref(name)})
  const param=name=>({$ref:'#/components/parameters/'+name})
  const confirm={type:'boolean',const:true}
  const fields={employee_no:{...text,maxLength:128,description:'与工单的受理工号或当前处理人工号逐字一致。前导零、大小写必须保留。'},
    name:{...text,maxLength:128},ding_user_id:{...text,maxLength:256},
    district:{...string,maxLength:128},remark:{...string,maxLength:500}}
  const state={type:'string',enum:['mapped','missing','conflict']}
  const input=object({...fields,confirm})
  input.required=['employee_no','name','ding_user_id','confirm']
  const schemas=doc.components.schemas
  Object.assign(schemas.IdentityUpdate.properties,{district:fields.district,remark:fields.remark,ding_user_id:fields.ding_user_id})
  schemas.IdentityUpdate.description='本机模拟，企业范围由服务端管理。编辑传当前版本，首次添加或已删除后重新绑定传 0。'
  Object.assign(schemas,{
    DirectorySource:{oneOf:[
      object({source:{type:'string',enum:['DINGTALK','DEMO']}}),
      object({source:{type:'string',const:'DINGTALK'},app_key:{...text,maxLength:256,writeOnly:true},
        app_secret:{...text,maxLength:512,writeOnly:true,description:'仅供本次读取，不写入本机数据库或预览缓存。'}})
    ]},
    DirectoryMatch:object({name:string,employee_no:string,original:string,ding_user_id:string,department:string,
      source:string,state:{type:'string',enum:['ready','same','missing','conflict']},reason:string}),
    DirectoryPreview:object({preview_id:nullable,expires_at:nullable,items:list('DirectoryMatch'),
      source:{type:'string',enum:['DINGTALK','FILE','DEMO']},counts:object({ready:integer,same:integer,missing:integer,conflict:integer})}),
    MappingCreate:input,
    MappingItem:object({...fields,ding_user_id:string,employee_id:text,enterprise_id:text,mapping_id:nullable,
      state,version:integer,updated_at:nullable,simulated:{type:'boolean'},order_count:integer}),
    MappingPage:object({directory_prompt:{type:'boolean'},directory_enabled:{type:'boolean'},demo_available:{type:'boolean'},items:list('MappingItem'),total:integer,page:integer,page_size:integer,
      summary:object({total:integer,mapped:integer,missing:integer,conflict:integer,simulated:integer})}),
    MappingVersion:object({version:integer,ding_user_id:text,district:string,remark:string,started_at:text,ended_at:nullable,
      reason:nullable,operator:text,closed_by:nullable}),
    MappingHistory:object({items:list('MappingVersion')}),
    MappingDelete:object({confirm}),MappingDeleted:object({mapping_id:text,ended_at:text}),
    MappingImportRow:object({employee_no:string,name:string,ding_user_id:string,district:string,remark:string,
      row:integer,action:{type:'string',enum:['create','update','unchanged','invalid']},issue:string,new_employee:{type:'boolean'},previous_id:nullable}),
    MappingTotals:object({create:integer,update:integer,unchanged:integer,invalid:integer,new_employees:integer}),
    MappingPreview:object({preview_id:nullable,expires_at:nullable,items:list('MappingImportRow'),counts:ref('MappingTotals')}),
    MappingConfirm:object({preview_id:text,confirm})
  })
  const xlsx={'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':{schema:{type:'string',format:'binary'}}}
  const content=type=>type==='xlsx'?xlsx:json(type)
  const filters=[{in:'query',name:'search',schema:{...text,maxLength:512}},{in:'query',name:'state',schema:state}]
  const add=(path,method,operationId,summary,parameters,result,body)=>{
    const responses={200:{description:summary,content:content(result)}}
    for(const code of [400,401,403,404,409,422,500])responses[code]={$ref:'#/components/responses/Error'+code}
    const route=doc.paths['/employee-mappings'+path]??={}
    route[method]={operationId,summary,tags:['系统'],security:[{adminAuth:[]}],'x-required-role':'ADMIN','x-implemented':true,
      parameters,...(body?{requestBody:{required:true,content:content(body)}}:{}),responses}
  }
  add('','get','listMappings','员工 ID 映射和全员汇总，含未映射员工',[...filters,param('Page'),param('Size')],'MappingPage')
  add('','post','addMapping','按受理工号新增映射，不创建登录账号',[param('Key')],'IdentityReceipt','MappingCreate')
  add('/{id}','delete','deleteMapping','终止指定映射版本并保留历史',[param('Id'),param('Key')],'MappingDeleted','MappingDelete')
  add('/{id}/history','get','mappingHistory','按员工内部 ID 查看历次映射',[param('Id')],'MappingHistory')
  add('/template','get','mappingTemplate','下载五列空白样表',[],'xlsx')
  add('/export','get','exportMappings','导出筛选范围的全部员工',filters,'xlsx')
  add('/import/preview','post','previewMappings','本机校验 Excel，最多 5 MiB、5000 行，有效期 10 分钟',[],'MappingPreview','xlsx')
  add('/import/confirm','post','confirmMappings','按预览原子提交，不覆盖工单责任关系',[param('Key')],'MappingTotals','MappingConfirm')
  add('/sync/preview','post','previewDirectorySync','按姓名核对通讯录，仅返回本机员工及工单涉及的人员，不写入',[],'DirectoryPreview','DirectorySource')
  Object.assign(doc.paths['/employee-mappings/sync/preview'].post.requestBody.content,xlsx)
  add('/sync/confirm','post','confirmDirectorySync','只补齐预览中匹配唯一且无冲突的空缺，忽略例外并保留原映射',[param('Key')],'MappingTotals','MappingConfirm')
  doc.paths['/employees/{id}/ding-identity'].put['x-implementation-scope']='仅本地维护映射，不开通真实钉钉发送。'
}

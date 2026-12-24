import {authorize} from '../auth/session.js'
import {directoryFile,type Directory,type ConnectDirectory} from './directory.js'
import {matchDirectory,targets} from './sync.js'
import {createHash,randomUUID} from 'node:crypto'
import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify'
import type {Db} from '../db/database.js'
import {invalid,read,OrderError,type Model,type Query} from '../orders/shared.js'
import {add,apply,close,conflict,edit,history,listing,plan,write,type Source} from './service.js'
import {bytesLimit,exportWorkbook,mime,parseWorkbook,template} from './workbook.js'

const text={type:'string',minLength:1,maxLength:128}
const confirm={type:'boolean',const:true}
const common={ding_user_id:{...text,maxLength:256},district:{type:'string',maxLength:128},
  remark:{type:'string',maxLength:500},confirm}
const schema=(properties:Record<string,object>)=>({body:{type:'object',additionalProperties:false,properties,
  required:Object.keys(properties).filter(k=>k!=='district'&&k!=='remark')}})
const file=(res:FastifyReply,name:string,data:Buffer)=>res.type(mime)
  .header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(name+'.xlsx')).send(data)
type Id={Params:{id:string}}
type Pending={source:Source[],admin:string,expires:number,signature:string,guard?:string,session?:string}
export function mappingRoutes(api:FastifyInstance,db:Db,now:()=>number,directory?:Directory,connect?:ConnectDirectory){
  const base='/employee-mappings'
  const batch=new Map<string,Pending>()
  const discardExpired=()=>{for(const [id,p] of batch)if(p.expires<=now())batch.delete(id)}
  const timer=setInterval(discardExpired,60000).unref()
  api.addHook('onClose',async()=>{clearInterval(timer);batch.clear()})
  function change<T>(req:FastifyRequest,fn:Parameters<typeof write<T>>[5]){
    return write(db,req.admin!.admin_id,req.headers['idempotency-key'],[req.method,req.url,req.body],now(),fn)
  }
  api.get<{Querystring:Query}>(base,async req=>read(db,()=>listing(db,req.query,false,!!directory,!!connect&&!directory)))
  api.get<Id>(base+'/:id/history',async req=>read(db,()=>history(db,req.params.id)))
  api.post<{Body:Model['MappingCreate']}>(base,{schema:schema({...common,employee_no:text,name:text})},async req=>
    change(req,ctx=>add(ctx,req.body)))
  api.put<Id&{Body:Model['IdentityUpdate']}>('/employees/:id/ding-identity',{
    schema:schema({...common,enterprise_id:text,expected_version:{type:'integer',minimum:0}})
  },async req=>change(req,ctx=>edit(ctx,req.params.id,req.body)))
  api.delete<Id&{Body:Model['MappingDelete']}>(base+'/:id',{schema:schema({confirm})},async req=>
    change(req,ctx=>close(ctx,req.params.id,'DELETED')))
  api.get(base+'/template',async(_req,res)=>file(res,'员工ID映射导入样表',await template()))
  api.get<{Querystring:Query}>(base+'/export',async(req,res)=>{
    const rows=read(db,()=>listing(db,req.query,true).items)
    return file(res,'员工ID映射',await exportWorkbook(rows))
  })
  const login=(req:FastifyRequest)=>createHash('sha256').update(req.headers.authorization!).digest('hex')
  api.post<{Body:Buffer|Model['DirectorySource']}>(base+'/sync/preview',{bodyLimit:bytesLimit},async req=>{
    const data=req.body
    const source=Buffer.isBuffer(data)?'FILE':data?.source
    let provider=directory
    if(!Buffer.isBuffer(data)){
      if(!data||!['DEMO','DINGTALK'].includes(data.source))invalid()
      if('app_key' in data){
        if(Object.keys(data).length!==3||data.source!=='DINGTALK'||!connect||directory||
          typeof data.app_key!=='string'||!/^\S{1,256}$/.test(data.app_key)||
          typeof data.app_secret!=='string'||!/^\S{1,512}$/.test(data.app_secret))invalid('请核对钉钉应用凭据。')
        provider=connect(data.app_key,data.app_secret)
        data.app_key='';data.app_secret=''
      }else if(Object.keys(data).length!==1)invalid()
      if(source==='DINGTALK'&&!provider)invalid('当前未启用钉钉通讯录。可选择授权导出的通讯录文件。')
    }
    const contacts=Buffer.isBuffer(data)?await directoryFile(data):data.source==='DINGTALK'?await provider!():[]
    if(typeof authorize(db,req.headers.authorization,now())==='number')throw new OrderError(401,'UNAUTHORIZED','登录已失效，请重新登录。')
    const result=read(db,()=>matchDirectory(db,source,contacts))
    const {items,counts,guard,signature}=result
    const expires=now()+10*60*1000,preview_id=counts.ready?randomUUID():null
    if(preview_id){
      discardExpired()
      while(batch.size>=8)batch.delete(batch.keys().next().value!)
      batch.set(preview_id,{source:result.source,admin:req.admin!.admin_id,session:login(req),expires,signature,guard})
    }
    return {source,counts,items,preview_id,expires_at:preview_id?new Date(expires).toISOString():null} satisfies Model['DirectoryPreview']
  })
  api.post<{Body:Model['MappingConfirm']}>(base+'/sync/confirm',{schema:schema({preview_id:text,confirm})},async req=>{
    const id=req.body.preview_id
    const result=change(req,ctx=>{
      const p=batch.get(id)
      if(!p?.guard||p.session!==login(req)||p.expires<=now()||p.admin!==ctx.admin)conflict('同步预览已失效，请重新核对。')
      if(p.guard!==targets(db).guard)conflict('工单人员或映射已变化，请重新同步并核对。')
      return apply(ctx,p.source,p.signature)
    })
    batch.delete(id)
    return result
  })
  api.post<{Body:Buffer}>(base+'/import/preview',{bodyLimit:bytesLimit},async req=>{
    if(!Buffer.isBuffer(req.body))invalid('请上传 .xlsx 样表。')
    const source=await parseWorkbook(req.body)
    const {signature,items,counts}=read(db,()=>plan(db,source))
    let preview_id:string|null=null,expires_at:string|null=null
    if(!counts.invalid){
      discardExpired()
      while(batch.size>=8)batch.delete(batch.keys().next().value!)
      const expires=now()+10*60*1000
      preview_id=randomUUID()
      expires_at=new Date(expires).toISOString()
      batch.set(preview_id,{source,admin:req.admin!.admin_id,expires,signature})
    }
    return {items,counts,preview_id,expires_at} satisfies Model['MappingPreview']
  })
  api.post<{Body:Model['MappingConfirm']}>(base+'/import/confirm',{schema:schema({preview_id:text,confirm})},async req=>{
    const id=req.body.preview_id
    const result=change(req,ctx=>{
      const p=batch.get(id)
      if(!p||p.guard||p.expires<=now()||p.admin!==ctx.admin)conflict('预览无效或已过期，请重新选择文件。')
      return apply(ctx,p.source,p.signature)
    })
    batch.delete(id)
    return result
  })
}

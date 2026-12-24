import {createHash,randomUUID} from 'node:crypto'
import type {FastifyInstance,FastifyReply} from 'fastify'
import type {Db} from '../../db/database.js'
import type {Category} from '../../db/registry.js'
import {bytesLimit,mime} from '../../xlsx.js'
import {invalid,read,snapshot,type Model,type Query} from '../shared.js'
import {analyze,parse} from './parse.js'
import {confirm,history,prior,type Pending} from './commit.js'
import {download} from './export.js'

type Params={Params:{category:string}}
function kind(value:string):Category{
  if(value!=='SINGLE'&&value!=='BULK')invalid('请选择公众工单或大宗工单。')
  return value
}
async function send(res:FastifyReply,db:Db,category:Category,q?:Query){
  const name=(category==='SINGLE'?'公众工单':'大宗工单')+(q?'导出':'导入样表')+'.xlsx'
  const bytes=await download(db,category,q)
  return res.header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(name)).type(mime).send(bytes)
}
export function fileRoutes(api:FastifyInstance,db:Db,now:()=>number){
  const cache=new Map<string,Pending>()
  const purge=()=>{for(const [id,p] of cache)if(p.expires<=now())cache.delete(id)}
  const timer=setInterval(purge,60000).unref()
  api.addHook('onClose',async()=>{clearInterval(timer);cache.clear()})
  api.get<{Querystring:Query}>('/order-files/history',async req=>history(db,req.query.category===undefined?undefined:kind(req.query.category)))
  const base='/order-files/:category/'
  api.get<Params>(base+'template',async(req,res)=>send(res,db,kind(req.params.category)))
  api.post<Params&{Body:Model['OrderFileExport']}>(base+'export',{schema:{body:{
    type:'object',additionalProperties:false,required:['filters'],properties:{filters:{type:'object',additionalProperties:{type:'string',maxLength:512}}}
  }}},async(req,res)=>send(res,db,kind(req.params.category),req.body.filters))
  api.post<Params&{Body:Buffer,Querystring:Query}>(base+'preview',{bodyLimit:bytesLimit},async req=>{
    const category=kind(req.params.category),name=req.query.file_name
    if(!Buffer.isBuffer(req.body)||typeof name!=='string'||!name.toLowerCase().endsWith('.xlsx')||
      name.length>200||/[\\/\u0000-\u001f]/.test(name))invalid('请选择有效的 .xlsx 文件。')
    const hash=createHash('sha256').update(req.body).digest('hex')
    const duplicate=prior(db,category,hash)
    if(duplicate)return {category,preview_id:null,expires_at:null,row_count:duplicate.row_count,group_count:duplicate.group_count,
      invalid:0,missing_person:0,multi_person:0,numeric_ids:0,new_headers:[],items:[],duplicate} satisfies Model['OrderFilePreview']
    const file=await parse(db,category,req.body)
    const {result,ownerNames,revision}=read(db,()=>({...analyze(db,file),revision:snapshot(db)}))
    const id=randomUUID(),expires=now()+600000
    if(!result.invalid){
      purge()
      while(cache.size>=4)cache.delete(cache.keys().next().value!)
      cache.set(id,{id,file,admin:req.admin!.admin_id,name,hash,expires,ownerNames,revision})
    }
    return {...result,preview_id:result.invalid?null:id,expires_at:result.invalid?null:new Date(expires).toISOString(),
      duplicate:null} satisfies Model['OrderFilePreview']
  })
  api.post<Params&{Body:Model['OrderFileConfirm']}>(base+'confirm',{schema:{body:{
    type:'object',additionalProperties:false,required:['preview_id','confirm'],properties:{
      preview_id:{type:'string',minLength:1},confirm:{type:'boolean',const:true}}
  }}},async req=>{
    const id=req.body.preview_id
    // Only the local seed script can use the synthetic dataset marker.
    if(req.headers['idempotency-key']==='LOCAL-SYNTHETIC-BULK-V1')invalid('请使用新的导入标识。')
    const receipt=confirm(db,kind(req.params.category),req.admin!.admin_id,req.headers['idempotency-key'],id,cache.get(id),now())
    cache.delete(id)
    return receipt
  })
}

import Fastify, {type FastifyReply, type FastifyRequest} from 'fastify'
import fastifyStatic from '@fastify/static'
import type { components } from '@orders/contracts'
import { join } from 'node:path'
import { root } from './paths.js'
import type { Db } from './db/database.js'
import { latestVersion, readRegistry } from './db/registry.js'
import {OrderError} from './orders/shared.js'
import {reminderRoutes} from './reminders/routes.js'
import {bulkReminderRoutes} from './reminders/bulk.js'
import {reminderCardRoutes} from './reminders/cards.js'
import {feedbackRoutes} from './reminders/feedback.js'
import type {ModelVault} from './assistant/localKey.js'
import type {Directory,ConnectDirectory} from './mappings/directory.js'
import {mappingRoutes} from './mappings/routes.js'
import {orderRoutes} from './orders/routes.js'
import {bulkRoutes} from './orders/bulk.js'
import {fileRoutes} from './orders/files/routes.js'
import {bytesLimit,mime} from './xlsx.js'
import { workspaceOverview } from './orders/overview.js'
import { assistantRoutes } from './assistant/routes.js'
import type { Analyst } from './assistant/deepseek.js'
import { authorize, login, logout, type Session } from './auth/session.js'

declare module 'fastify' {
  interface FastifyRequest { admin: Session | null }
}

function problem(req: FastifyRequest,res: FastifyReply, status: number) {
  const errors: Record<number,[string,string]> = {
    400:['BAD_REQUEST','请求内容或参数不符合要求。'],
    401:['UNAUTHORIZED',req.routeOptions.url==='/api/v1/auth/login'?'账号或密码错误，请重新输入。':'登录已失效，请重新登录。'],
    403:['FORBIDDEN','当前身份无权访问。'],
    404:['NOT_FOUND','资源不存在。'],
    429:['TOO_MANY_ATTEMPTS','登录尝试过于频繁，请稍后再试。'],
    500:['INTERNAL_ERROR','本地服务暂时无法处理请求。']
  }
  const [code,message]=errors[status] ?? errors[500]
  return res.code(status).send({code,message,request_id:req.id} satisfies components['schemas']['Problem'])
}

export function makeServer(db: Db, options:{clock?:()=>number;web?:boolean;directory?:Directory;connectDirectory?:ConnectDirectory;analyst?:Analyst;demoKey?:{value:string};modelVault?:ModelVault}={}) {
  const now = options.clock ?? Date.now
  const app=Fastify({logger:false, bodyLimit:8192, ajv:{customOptions:{removeAdditional:false,coerceTypes:false}}})
  app.setErrorHandler((err,req,res) => {
    if(err instanceof OrderError)return res.code(err.status).send({code:err.code,message:err.message,request_id:req.id})
    const status = (err as {statusCode?:number}).statusCode
    return problem(req,res,status && status<500?400:500)
  })
  app.addHook('onRequest',async (_req,res) => {
    res.header('X-Content-Type-Options','nosniff').header('Referrer-Policy','no-referrer')
      .header('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  })
  app.register(async api => {
    api.decorateRequest('admin',null)
    api.addHook('onRequest',async (req,res)=>{
      res.header('Cache-Control','no-store')
      if (req.method==='POST' && req.routeOptions.url==='/api/v1/auth/login') return
      const user = authorize(db,req.headers.authorization,now())
      if (typeof user==='number') return problem(req,res,user)
      req.admin = user
    })
    // Only a local peer is allowed. Cap concurrent password checks and failed attempts.
    let pending=0
    let failures:number[]=[]
    api.post<{Body:components['schemas']['LoginRequest']}>('/auth/login',{
      schema:{body:{type:'object',required:['username','password'],additionalProperties:false,properties:{
        username:{type:'string',minLength:1,maxLength:64},password:{type:'string',minLength:1,maxLength:256}
      }}}
    }, async (req,res)=>{
      failures=failures.filter(t=>now()-t<60000)
      if(pending>=2 || failures.length>=8) return problem(req,res.header('Retry-After','60'),429)
      pending++
      try {
        const result=await login(db,req.body.username,req.body.password,now())
        if (typeof result==='number') {
          failures.push(now())
          return problem(req,res,result)
        }
        failures=[]
        return result
      } finally { pending-- }
    })
    api.addContentTypeParser(mime,{parseAs:'buffer',bodyLimit:bytesLimit},(_req,data,done)=>done(null,data))
    fileRoutes(api,db,now)
    orderRoutes(api,db,now)
    bulkRoutes(api,db,now)
    reminderRoutes(api,db,now)
    bulkReminderRoutes(api,db,now)
    reminderCardRoutes(api,db)
    feedbackRoutes(api,db,now)
    mappingRoutes(api,db,now,options.directory,options.connectDirectory)
    const clearAssistant=assistantRoutes(api,db,now,options.analyst,options.demoKey,options.modelVault)
    api.get('/auth/me',async req => req.admin!)
    api.get('/overview',async(req,res)=>{
      if (Object.keys(req.query as object).length) return problem(req,res,400)
      return workspaceOverview(db,now())
    })
    api.post('/auth/logout',async(req,res)=>{
      logout(db,req.headers.authorization!,req.admin!,now())
      clearAssistant(req)
      return res.code(204).send()
    })
    api.get('/settings',async ()=>({
      login_role:'ADMIN',rule_version:String(latestVersion(db)),bulk_rule_version:String(latestVersion(db,'BULK')),
      order_key_confirmed:true,stage_key_confirmed:false,
      ding_mode:'MOCK',app_authorized:false,robot_enabled:false,personal_message_allowed:false
    } satisfies components['schemas']['Settings']))
    api.get<{Querystring:{page?:string;page_size?:string;version?:string;category?:string}}>('/field-registry',async(req,res)=>{
      const category=req.query.category??'SINGLE'
      if(category!=='SINGLE'&&category!=='BULK')return problem(req,res,400)
      const {page='1',page_size='30',version=String(latestVersion(db,category))}=req.query
      if (![page,page_size,version].every(v=>typeof v==='string' && /^[1-9]\d{0,8}$/.test(v)) || Number(page_size)>200) {
        return problem(req,res,400)
      }
      return readRegistry(db,Number(version),Number(page),Number(page_size),category) ?? problem(req,res,404)
    })
    api.setNotFoundHandler((req,res)=>problem(req,res,404))
  }, {prefix:'/api/v1'})
  if (options.web) app.register(fastifyStatic,{root:join(root,'apps/web/dist'),prefix:'/'})
  return app
}

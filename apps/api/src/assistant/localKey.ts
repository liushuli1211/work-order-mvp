import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Db} from '../db/database.js'
import {dataDir} from '../paths.js'
import {windowsVault} from '../windowsVault.js'

export type ModelVault={
  adminId:string
  load:()=>string
  save:(key:string)=>void
  clear:()=>void
}
export const validModelKey=(key:string)=>/^sk-[a-zA-Z0-9_-]{12,250}$/.test(key)

// This adapter is only wired into the local Windows entry point, never the trial server.
export function windowsModelVault(folder:string,adminId:string):ModelVault{
  const file=join(folder,'model-key.dpapi')
  return {
    adminId,
    load(){
      let sealed:string
      try{sealed=readFileSync(file,'utf8')}
      catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return '';throw e}
      if(!sealed||sealed.length>16384)throw Error('模型密钥文件无效')
      const key=windowsVault('reveal',sealed)
      if(!validModelKey(key))throw Error('无法读取本机模型密钥')
      return key
    },
    save(key){
      if(!validModelKey(key))throw Error('模型密钥格式无效')
      const sealed=windowsVault('protect',key)
      if(!sealed||sealed.includes(key)||windowsVault('reveal',sealed)!==key)throw Error('密钥加密校验失败')
      mkdirSync(folder,{recursive:true})
      const temp=join(folder,randomUUID()+'.tmp')
      try{
        writeFileSync(temp,sealed,{flag:'wx',mode:0o600})
        renameSync(temp,file)
      }finally{rmSync(temp,{force:true})}
    },
    clear(){rmSync(file,{force:true})}
  }
}
export function localModelVault(db:Db){
  if(process.platform!=='win32'||!process.env.LOCALAPPDATA||(process.env.ORDER_PROFILE||'demo')!=='demo')return
  const admins=db.prepare("SELECT admin_id FROM admin_accounts WHERE role='ADMIN'").all()
  if(admins.length!==1)return
  const adminId=String(admins[0].admin_id)
  const scope=createHash('sha256').update(JSON.stringify([dataDir().toLowerCase(),adminId])).digest('hex').slice(0,24)
  return windowsModelVault(join(process.env.LOCALAPPDATA,'WorkOrderMVP',scope),adminId)
}

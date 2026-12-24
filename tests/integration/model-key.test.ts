import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test,expect} from 'vitest'
import {makeServer} from '../../apps/api/src/server.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {windowsModelVault,type ModelVault} from '../../apps/api/src/assistant/localKey.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

const makeKey=()=>'sk-'+randomBytes(24).toString('hex')
test.runIf(process.platform==='win32')('当前 Windows 用户密文可重新载入、替换和移除，文件内容不包含明文',()=>{
  const folder=mkdtempSync(join(tmpdir(),'orders-vault-'))
  const vault=windowsModelVault(folder,'test')
  try{
    expect(vault.load()).toBe('')
    const first=makeKey(),second=makeKey()
    vault.save(first)
    expect(readdirSync(folder)).toEqual(['model-key.dpapi'])
    expect(readFileSync(join(folder,'model-key.dpapi'),'utf8').includes(first)).toBe(false)
    expect(windowsModelVault(folder,'test').load()===first).toBe(true)
    expect(()=>vault.save('bad')).toThrow()
    expect(vault.load()===first).toBe(true)
    vault.save(second)
    expect(vault.load()===second).toBe(true)
    vault.clear()
    expect(vault.load()).toBe('')
  }finally{vault.clear();rmdirSync(folder)}
},30000)

test('本机配置跨登录和重启生效，自动分析复用结果，清除后其他会话立即停用',async()=>{
  const db=openDatabase(':memory:'),now=new Date(2026,11,23,14),password=randomBytes(18).toString('hex')
  await initAdmin(db,password)
  insertLocalOrders(db,now)
  const adminId=String(db.prepare('SELECT admin_id FROM admin_accounts').get()!.admin_id)
  let saved='',calls=0,broken=false
  const key=makeKey()
  const vault:ModelVault={adminId,load:()=>{if(broken)throw Error();return saved},
    save:k=>{if(broken)throw Error();saved=k},clear:()=>{saved=''}}
  const start=(modelVault:ModelVault|undefined=vault)=>makeServer(db,{clock:()=>now.getTime(),modelVault,
    analyst:async k=>{calls++;if(k!==key)throw Error();return '先核对最近变更。'}})
  let api=start()
  const login=async()=>'Bearer '+(await api.inject({url:'/api/v1/auth/login',method:'POST',payload:{username:'ADMIN',password}})).json().access_token
  const call=async(authorization:string,path:string,payload?:object)=>{
    const r=await api.inject({url:'/api/v1/'+path,method:payload?'POST':'GET',headers:{authorization},payload})
    expect(r.body.includes(key)).toBe(false)
    return r
  }
  const status='assistant/connection',home=(auth:string)=>call(auth,'assistant/analyze',{category:'SINGLE',model:true,home:true})
  try{
    const first=await login()
    expect((await call(first,status)).json().local_state).toBe('EMPTY')
    await call(first,status,{key})
    expect(saved).toBe('')
    expect((await call(first,status,{key,persist:true})).json().local_state).toBe('SAVED')
    expect(saved===key).toBe(true)
    await call(first,'auth/logout',{})
    await api.close()
    api=start()
    const second=await login(),other=await login()
    expect((await call(second,status)).json()).toMatchObject({local_state:'SAVED',configured:true,temporary:false})
    expect(calls).toBe(0)
    expect((await home(second)).json().source).toBe('DEEPSEEK')
    expect((await home(second)).json().cache_hit).toBe(true)
    expect(calls).toBe(1)
    expect((await call(other,status)).json().configured).toBe(true)
    broken=true
    expect((await call(other,status,{key:makeKey(),persist:true})).statusCode).toBe(400)
    expect(saved===key).toBe(true)
    expect((await call(second,status,{key:'',persist:true})).json().local_state).toBe('EMPTY')
    expect((await home(other)).json().source).toBe('LOCAL')
    expect(calls).toBe(1)
    await api.close()
    api=start()
    expect((await call(other,status)).json()).toMatchObject({local_state:'ERROR',configured:false})
    expect((await home(other)).json().source).toBe('LOCAL')
    broken=false
    await api.close()
    api=start({...vault,adminId:'other-account',load:()=>key})
    expect((await call(other,status)).json().configured).toBe(false)
    expect((await call(other,status,{key,persist:true})).statusCode).toBe(400)
    expect(calls).toBe(1)
  }finally{await api.close();db.close()}
})

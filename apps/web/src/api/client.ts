import type { components } from '@orders/contracts'
import { ref } from 'vue'
type Models=components['schemas']
export type Field=Models['FieldDefinition']
export type Overview=Models['Overview']
export type Settings=Models['Settings']
export const identity=ref<Models['AdminSession']>()
export const loginNote=ref('')
const sessionKey='orders.session'
let expiry:number|undefined
export function clearSession(message='') {
  sessionStorage.removeItem(sessionKey)
  window.clearTimeout(expiry)
  identity.value=undefined
  loginNote.value=message
}

function watchSession(data:Models['AdminSession']) {
  const {username,role,admin_id,expires_at}=data
  identity.value={username,role,admin_id,expires_at}
  window.clearTimeout(expiry)
  expiry=window.setTimeout(()=>{
    clearSession('登录已过期，请重新登录。')
    window.location.hash='/login'
  }, Math.max(0,Date.parse(expires_at)-Date.now()))
}

export class HttpError extends Error {
  constructor(readonly status:number,readonly code:string,message:string){super(message)}
}
export async function request<T>(path:string,method='GET',data?:object,key?:string):Promise<T>{
  const login=path==='/auth/login'
  const headers=new Headers()
  const token=sessionStorage.getItem(sessionKey)
  if (!login && token) headers.set('Authorization','Bearer '+token)
  if (key) headers.set('Idempotency-Key',key)
  const xlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if(data)headers.set('Content-Type',data instanceof Blob?xlsx:'application/json')
  const response=await fetch('/api/v1'+path,{method,headers,body:data instanceof Blob?data:data?JSON.stringify(data):undefined,
    cache:'no-store',signal:AbortSignal.timeout(path==='/assistant/analyze'?95000:(path.startsWith('/employee-mappings')||path.startsWith('/order-files/')||path.startsWith('/reminder-cards/'))?60000:12000)}).catch(()=>{throw Error('暂时无法连接本地服务，请重试。')})
  if (!response.ok){
    const err:Models['Problem']=await response.json()
    if(!login && (response.status===401||response.status===403)) {
      clearSession(err.message)
      window.location.hash='/login'
    }
    throw new HttpError(response.status,err.code,err.message||'服务请求失败')
  }
  if(response.headers.get('content-type')?.startsWith(xlsx))return await response.blob() as T
  return response.status===204?undefined as T:response.json()
}

export async function signin(data:Models['LoginRequest']){
  const res=await request<Models['LoginResult']>('/auth/login','POST',data)
  sessionStorage.setItem(sessionKey,res.access_token)
  watchSession(res)
  loginNote.value=''
}
export async function restore(){
  if(!sessionStorage.getItem(sessionKey)) return false
  try {
    watchSession(await request<Models['AdminSession']>('/auth/me'))
    return true
  } catch(e) {
    clearSession((e as Error).message)
    return false
  }
}
export async function signout(){
  try {
    await request('/auth/logout','POST')
    clearSession('已安全退出。')
  } catch {
    clearSession('已清除本机登录信息，服务端撤销结果未确认。')
  }
}
export const settings=()=>request<Models['Settings']>('/settings')
export const overview=()=>request<Overview>('/overview')
export async function registry(version:string,category:Models['OrderCategory']='SINGLE') {
  const items:Field[]=[]
  for(let page=1;;page++){
    const result=await request<Models['RegistryPage']>('/field-registry?category='+category+'&version='+encodeURIComponent(version)+'&page_size=200&page='+page)
    items.push(...result.items)
    if(items.length>=result.total || result.items.length===0) return items
  }
}

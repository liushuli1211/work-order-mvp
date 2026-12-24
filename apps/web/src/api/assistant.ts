import {inject,provide,ref,shallowRef,watch,type InjectionKey} from 'vue'
import {useRoute} from 'vue-router'
import {identity,request} from './client'
import type {Models,OrderParams} from './orders'

export type Report=Models['AssistantReport']
export type Category=Report['category']
export type Scope=Record<string,string>&{snapshot:string}
export type Focus={
  label:string,filters:Scope,question:string,connection:Report['connection'],period?:string,
  result?:Report,
  review:(params:Scope,label:string)=>void,view:(params:Scope)=>void,refresh:()=>void
}
export const modelMessage=(message:string)=>message.replace(/deepseek\s*/gi,'云端模型')
export const analyze=(input:Models['AssistantRequest'])=>request<Report>('/assistant/analyze','POST',input)
export function scopeOf(params:OrderParams,snapshot:string):Scope{
  const filters:Scope={snapshot}
  for(const [k,val] of Object.entries(params))if(val!==undefined&&val!=='')filters[k]=String(val)
  return filters
}
function controller(){
  const route=useRoute()
  const open=ref(false),scope=shallowRef<Record<string,string>>({})
  const focus=shallowRef<Focus>(),scopeName=ref('')
  const reminderRevision=ref(0),homeRevision=ref(0),connection=ref<Report['connection']>()
  const online=ref(sessionStorage.getItem('orders.cloud.paused')!==identity.value?.expires_at)
  watch(online,enabled=>{
    if(enabled)sessionStorage.removeItem('orders.cloud.paused')
    else if(identity.value)sessionStorage.setItem('orders.cloud.paused',identity.value.expires_at)
  })
  function context(params:OrderParams,snapshot:string,name=''){
    scopeName.value=name
    scope.value=scopeOf(params,snapshot)
  }
  function inspect(item:Focus){focus.value=item;open.value=true}
  watch(()=>route.fullPath,()=>{open.value=false;scope.value={};scopeName.value='';focus.value=undefined},{flush:'sync'})
  return {open,scope,scopeName,focus,inspect,context,reminderRevision,homeRevision,online,connection}
}
const key:InjectionKey<ReturnType<typeof controller>>=Symbol('assistant')
export function provideAssistant(){const state=controller();provide(key,state);return state}
export const useAssistant=()=>inject(key)!

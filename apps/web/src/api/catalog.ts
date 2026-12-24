import {computed,inject,provide,ref,shallowRef,type InjectionKey} from 'vue'
import {registry,settings,type Field,type Settings} from './client'

function createCatalog(){
  const info=shallowRef<Settings>()
  const fields=shallowRef<Field[]>([])
  const pending=computed(()=>fields.value.filter(r=>r.state==='PENDING'))
  const busy=ref(false)
  const error=ref('')
  let request:Promise<void>|undefined
  function load(){
    if(request)return request
    busy.value=true
    error.value=''
    request=(async()=>{
      const s=await settings()
      const rows=await registry(s.rule_version)
      info.value=s
      fields.value=rows
    })().catch((e:Error)=>{ error.value=e.message })
      .finally(()=>{busy.value=false;request=undefined})
    return request
  }
  return {info,fields,pending,busy,error,load}
}

// Per authenticated workspace. No user data survives logout in a global cache.
const catalogKey:InjectionKey<ReturnType<typeof createCatalog>>=Symbol('catalog')
export function provideCatalog(){
  const catalog=createCatalog()
  provide(catalogKey,catalog)
  void catalog.load()
  return catalog
}
export function useCatalog(){
  const state=inject(catalogKey)
  if(!state)throw Error('工作区未初始化')
  return state
}

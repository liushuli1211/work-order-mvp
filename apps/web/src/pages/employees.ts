import {computed,onMounted,ref,shallowRef} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import dayjs from 'dayjs'
import {allOrders,query,type EmployeeScope,type Models,type Order} from '../api/orders'

export type Employee=Models['Employee']
type Page=Models['EmployeePage']
type Filters={span:number,search?:string,district?:string,status_code?:string,employee_id?:string,
  district_empty?:string,channel_dept?:string,channel_grid?:string}
type View={timing?:boolean,filters:Filters,page:number,focused?:string,snapshot:string,from:string,until:string,scroll:number}
export function elapsed(ms:number|null){
  if(ms===null)return '—'
  if(ms<1000)return '不足1秒'
  if(ms<60000)return Math.floor(ms/1000)+'秒'
  const minutes=Math.floor(ms/60000)
  const seconds=Math.floor(ms%60000/1000)
  if(minutes<60)return seconds?minutes+'分'+seconds+'秒':minutes+'分钟'
  const hours=Math.floor(minutes/60)
  if(hours<24)return hours+'时'+(minutes%60?minutes%60+'分':'')
  return Math.floor(hours/24)+'天'+(hours%24?hours%24+'时':'')
}
export const periods=[{value:1,label:'今日'},{value:7,label:'近 7 日'},{value:30,label:'近 30 日'}]
export function useEmployees(){
  const route=useRoute(),router=useRouter()
  const saved=window.history.state?.employeeView as View|undefined
  const param=(key:string)=>typeof route.query[key]==='string'?route.query[key]:undefined
  const source=param('source')==='districts'?'/districts':param('source')==='orders'?'/work-orders':undefined
  const initial:Filters={span:[7,30].includes(Number(param('span')))?Number(param('span')):1,
    district:param('district'),district_empty:param('district_empty'),employee_id:param('employee_id'),
    channel_dept:param('channel_dept'),channel_grid:param('channel_grid'),status_code:param('status_code')}
  const filters=ref<Filters>(saved?.filters??initial)
  const timing=ref(saved?.timing??false)
  const input=ref(filters.value.search??'')
  const data=shallowRef<Page>(),busy=ref(false),error=ref('')
  const focused=ref(saved?.focused),reminder=shallowRef<EmployeeScope>()
  const chosen=shallowRef<Order[]>([])
  const current=computed(()=>data.value?.items.find(row=>row.employee_id===focused.value))
  const span=computed(()=>periods.find(p=>p.value===filters.value.span)?.label)
  const size=8
  function scope(){
    const {district,district_empty,status_code,channel_dept,channel_grid}=filters.value
    return {district,district_empty,status_code,summary_status:status_code?'1':undefined,channel_dept,channel_grid}
  }
  const analysisFilters=computed(()=>({...scope(),employee_id:current.value?.employee_id}))
  async function load(page=1,mode:'initial'|'refresh'|'page'|'filter'='filter'){
    if(busy.value)return
    const first=mode==='initial'
    const now=dayjs().startOf('day')
    const snapshot=first?saved?.snapshot??param('snapshot'):mode==='page'?data.value?.snapshot:undefined
    const from=first?saved?.from??param('period_from'):mode==='page'?data.value?.period_from:undefined
    const until=first?saved?.until??param('period_until'):mode==='page'?data.value?.period_until:undefined
    error.value='';busy.value=true
    try{
      const result=await query<Page>('/employees',{...scope(),search:filters.value.search,employee_id:filters.value.employee_id,
        period_from:from??now.subtract(filters.value.span-1,'day').toISOString(),
        period_until:until??now.add(1,'day').toISOString(),snapshot,page,page_size:size})
      data.value=result
      if(!current.value)focused.value=result.items[0]?.employee_id
      if(first&&saved)requestAnimationFrame(()=>window.scrollTo(0,saved.scroll))
    }catch(e){error.value=(e as Error).message;data.value=undefined}
    finally{busy.value=false}
  }
  function apply(update:Partial<Filters>={}){
    if(busy.value)return
    const search=input.value.trim()
    filters.value={...filters.value,...update,search:search||undefined}
    if(search)filters.value.employee_id=undefined
    void load()
  }
  function reset(){
    filters.value={span:1};input.value='';focused.value=undefined
    void load()
  }
  function drill(person:Employee,extra:Record<string,string>={}){
    if(!data.value||busy.value)return
    focused.value=person.employee_id
    const {snapshot,period_from,period_until,page}=data.value
    const employeeView:View={timing:timing.value,filters:{...filters.value},snapshot,page,from:period_from,until:period_until,
      focused:person.employee_id,scroll:window.scrollY}
    window.history.replaceState({...window.history.state,employeeView},'')
    void router.push({path:'/work-orders',query:{source:'employees',...scope(),snapshot,employee_id:person.employee_id,
      ...(extra.event?{period_from,period_until}:{}),...extra}})
  }
  async function remind(person:Employee,all=false){
    if(!data.value||busy.value)return
    focused.value=person.employee_id
    const params={...scope(),employee_id:person.employee_id,snapshot:data.value.snapshot}
    busy.value=true
    try{
      chosen.value=all?await allOrders(params,person.total):[]
      reminder.value={label:person.name+' · '+person.employee_no,params}
    }catch(e){error.value=(e as Error).message}
    finally{busy.value=false}
  }
  function goBack(){
    if(source&&window.history.state?.back?.split('?')[0]===source)router.back()
    else void router.push(source??'/overview')
  }
  onMounted(()=>load(saved?.page??1,'initial'))
  return {source,timing,filters,input,data,busy,error,focused,reminder,chosen,current,span,load,apply,reset,drill,remind,goBack,analysisFilters}
}

import {computed,onMounted,ref,shallowRef} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import dayjs from 'dayjs'
import {query,type Models,type OrderParams} from '../api/orders'

export type District=Models['District']
type Page=Models['DistrictPage']
type Filters={span:number,department?:string,grid?:string,days?:number}
type ReturnView=Filters&{snapshot:string,from:string,until:string,cutoff?:string,focus?:string|null,
  sort:string,page:number,scroll:number}
export const districtLabel=(name:string|null)=>name??'区县未填写'
export const average=(row:District|Models['DistrictSummary'])=>row.employee_count?row.total/row.employee_count:0
export const sortOptions=[
  {value:'total',label:'工单量'},{value:'average',label:'人均工单'},{value:'employee_count',label:'责任人数'},
  {value:'new_orders',label:'新增工单'},{value:'changed_orders',label:'变更工单'},{value:'status_changed_orders',label:'状态变化'}
]
export const spanOptions=[{value:1,label:'今日'},{value:7,label:'近 7 日'},{value:30,label:'近 30 日'}]
export function useDistricts(){
  const router=useRouter(),route=useRoute()
  const previous=window.history.state?.districtView as ReturnView|undefined
  const filters=ref<Filters>({span:previous?.span??1,department:previous?.department,grid:previous?.grid,days:previous?.days})
  const sort=ref(previous?.sort??'total'),page=ref(previous?.page??1)
  const focus=ref<string|null|undefined>(previous?.focus)
  const data=shallowRef<Page>(),busy=ref(false),error=ref('')
  const summary=computed(()=>data.value?.summary)
  const current=computed(()=>data.value?.items.find(row=>row.district===focus.value))
  const distribution=computed(()=>current.value??summary.value)
  const choices=computed(()=>filters.value.days?[...sortOptions,{value:'unchanged_orders',label:'未变化工单'}]:sortOptions)
  const sorted=computed(()=>{
    const k=sort.value
    const score=(row:District)=>k==='average'?average(row):Number(row[k as keyof District])
    return [...(data.value?.items??[])].sort((a,b)=>score(b)-score(a)||b.total-a.total)
  })
  const limit=10
  const rows=computed(()=>sorted.value.slice((page.value-1)*limit,page.value*limit))
  const spanLabel=computed(()=>spanOptions.find(o=>o.value===filters.value.span)?.label)
  const channels=()=>({channel_dept:filters.value.department,channel_grid:filters.value.grid})
  const location=(row?:District)=>row?.district===null?{district_empty:'1'}:{district:row?.district}
  const analysisFilters=computed(()=>({...channels(),...location(current.value)}))
  let cutoff:string|undefined
  async function load(restore=false){
    if(busy.value)return
    const saved=restore?previous:undefined
    const {days,span}=filters.value
    const now=dayjs()
    cutoff=days?saved?.cutoff??now.subtract(days*24,'hour').toISOString():undefined
    const params:OrderParams={...channels(),page_size:200,unchanged_before:cutoff,
      period_from:saved?.from??now.startOf('day').subtract(span-1,'day').toISOString(),
      period_until:saved?.until??now.startOf('day').add(1,'day').toISOString(),
      snapshot:saved?.snapshot??(restore&&typeof route.query.snapshot==='string'?route.query.snapshot:undefined)}
    error.value='';busy.value=true
    try{
      const result=await query<Page>('/districts',params)
      // Sorting and comparing districts must include those after the first API page.
      for(let i=2;result.items.length<result.total;i++){
        const next=await query<Page>('/districts',{...params,snapshot:result.snapshot,page:i})
        if(!next.items.length)throw Error('区县数据不完整，请刷新。')
        result.items.push(...next.items)
      }
      data.value=result
      if(!current.value)focus.value=undefined
      if(!saved)page.value=1
      if(saved)requestAnimationFrame(()=>window.scrollTo(0,saved.scroll))
    }catch(e){data.value=undefined;error.value=(e as Error).message}
    finally{busy.value=false}
  }
  function apply(next:Partial<Filters>){
    if(busy.value)return
    filters.value={...filters.value,...next}
    if(!choices.value.some(c=>c.value===sort.value))sort.value='total'
    void load()
  }
  function reset(){
    focus.value=undefined;sort.value='total'
    apply({span:1,days:undefined,department:undefined,grid:undefined})
  }
  function drill(row?:District,extra:Record<string,string>={},staff=false){
    const result=data.value
    if(!result||busy.value)return
    const {snapshot,period_from,period_until}=result
    // Keep the comparison on its history entry, so Back and 返回区域分析 restore the same view.
    const districtView:ReturnView={...filters.value,snapshot,from:period_from,until:period_until,cutoff,
      focus:focus.value,sort:sort.value,page:page.value,scroll:window.scrollY}
    window.history.replaceState({...window.history.state,districtView},'')
    const district=location(row)
    void router.push({path:staff?'/employees':'/work-orders',query:{source:'districts',snapshot,...channels(),...district,
      ...(staff?{span:filters.value.span}:{}),...(extra.event||staff?{period_from,period_until}:{}),...extra}})
  }
  function metric(key:string,row?:District){
    if(key==='employee_count'){drill(row,{},true);return}
    if(key==='unchanged_orders'){
      if(cutoff)drill(row,{unchanged_before:cutoff})
      return
    }
    const types:Record<string,string>={new_orders:'NEW',changed_orders:'CHANGED',status_changed_orders:'STATUS_CHANGED'}
    drill(row,types[key]?{event:types[key]}:{})
  }
  onMounted(()=>load(true))
  return {filters,sort,choices,page,limit,focus,current,data,summary,busy,error,distribution,sorted,rows,spanLabel,apply,reset,load,drill,metric,
    analysisFilters,cutoffTime:()=>cutoff}
}

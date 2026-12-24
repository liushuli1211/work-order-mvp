import type {components} from '@orders/contracts'
import dayjs from 'dayjs'
import {request} from './client'

export type Models=components['schemas']
export type Order=Models['WorkOrder']
export type Stage=Models['StageRecord']
export type FieldName=keyof Models['OriginalFields']
export type OrderParams=Record<string,string|number|undefined>
export type FileAction='import'|'export'
export const bulkRoles={HANDLER:'当前处理人',ACCEPTOR:'受理工号',ACCOUNT_MANAGER:'责任客户经理'} as const
export type ReminderScope={label?:string,restriction?:string,params:OrderParams&{snapshot:string}}
export type EmployeeScope=ReminderScope&{label:string,params:{employee_id:string}}
export const dateText=(value?:string|null,seconds=false)=>value?dayjs(value).format(seconds?'YYYY-MM-DD HH:mm:ss':'YYYY-MM-DD HH:mm'):'—'
export const orderName=(order:Order)=>order.fields.order_no||((order.origin==='MANUAL'?'补录':'内部编号')+' · '+order.work_order_id.slice(0,8))
export const sourceName=(order:Order)=>order.synthetic?'虚拟工单':order.origin==='MANUAL'?'人工补录':'Excel 导入'
export const shown=(order:Order,key:FieldName)=>{
  if(key==='stage_name')return order.latest_stage?.stage_name||order.fields.stage_name||'—'
  return order.ambiguous_fields.includes(key)?'多值':order.fields[key]||'—'
}
export function query<T>(path:string,params:OrderParams={}){
  const search=new URLSearchParams()
  for(const [key,value] of Object.entries(params))if(value!==undefined&&value!=='')search.set(key,String(value))
  return request<T>(path+(search.size?'?'+search:''))
}
export const orderPath=(id:string)=>'/work-orders/'+encodeURIComponent(id)
export const getOrders=(params:OrderParams)=>query<Models['WorkOrderPage']>('/work-orders',params)
export async function allOrders(params:OrderParams,total:number){
  if(!total)throw Error('请刷新工单后再选择。')
  const items=new Map<string,Order>()
  let snapshot=params.snapshot
  for(let page=1;(page-1)*200<total;page++){
    const result=await getOrders({...params,snapshot,page,page_size:200})
    snapshot??=result.snapshot
    if(result.total!==total||result.snapshot!==snapshot)throw Error('筛选结果已变化，请刷新后重试。')
    for(const item of result.items){
      if(params.employee_id&&params.employee_id!==item.owner.employee_id)throw Error('责任人已变化，请重新核对。')
      items.set(item.work_order_id,item)
    }
  }
  if(items.size!==total)throw Error('工单未全部加载，请刷新后重试。')
  return [...items.values()]
}
export const getStages=(id:string,params:OrderParams)=>query<Models['StagePage']>(orderPath(id)+'/stages',params)
export function fieldText(field:FieldName,value?:string|null) {
  if(field==='created_at_source'||field==='accepted_at')return dateText(value,true)
  return value||'—'
}

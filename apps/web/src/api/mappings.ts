import type {components} from '@orders/contracts'
import {request} from './client'

export type M=components['schemas']
export type Mapping=M['MappingItem']
export const endpoint='/employee-mappings'
export async function downloadMappings(kind:'template'|'export',params=''){
  const data=await request<Blob>(endpoint+'/'+kind+params)
  const url=URL.createObjectURL(data)
  const link=document.createElement('a')
  link.href=url
  link.download=kind==='template'?'员工ID映射导入样表.xlsx':'员工ID映射.xlsx'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),30000)
}

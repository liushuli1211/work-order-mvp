<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import type {Dayjs} from 'dayjs'
import dayjs from 'dayjs'
import {Button as AButton,Input as AInput,AutoComplete as AAutoComplete,RangePicker as ARangePicker,
  Select as ASelect,Tag as ATag} from 'ant-design-vue'
import {SearchOutlined,DownOutlined,UpOutlined} from '@ant-design/icons-vue'
import type {Overview} from '../api/client'
import {dateText,type OrderParams} from '../api/orders'

const props=defineProps<{initial:Record<string,string>,overview?:Overview,busy:boolean,employeeLabel?:string}>()
const emit=defineEmits<{search:[params:OrderParams],reset:[]}>()
const values=ref({...props.initial})
const accepted=ref<[Dayjs,Dayjs]>(),created=ref<[Dayjs,Dayjs]>()
const primary=[
  ['order_no','订单号','输入订单号'],['serial_no','流水号','输入流水号'],
  ['district','区县','全部区县'],['owner','最终责任人','姓名或工号']
] as const
const extra=[
  ['status_code','状态原码','全部原码'],['status_text','状态说明','订单状态说明'],['business_type','业务类型','全部业务类型'],
  ['work_order_type','工单类型','全部工单类型'],['stage_name','涉及环节','含历史环节'],['channel_dept','渠道部门','受理渠道部门'],
  ['channel_grid','渠道网格','受理渠道网格']
] as const
const expanded=ref(extra.some(([k])=>props.initial[k]))
const count=computed(()=>extra.filter(([k])=>values.value[k]).length+Number(!!accepted.value)+Number(!!created.value)+Number(!!values.value.origin))
const options=computed<Partial<Record<string,{value:string}[]>>>(()=>{
  const source=props.overview
  if(!source)return {}
  const items=(list:(string|null)[])=>list.filter((v):v is string=>Boolean(v)).map(value=>({value}))
  return {district:items(source.by_district.map(b=>b.value)),status_code:items(source.by_status.map(b=>b.value)),
    business_type:items(source.by_business_type.map(b=>b.value)),stage_name:items(source.by_stage.map(b=>b.stage_name))}
})
const missing:Record<string,string>={district:'区县',business_type:'业务类型',status_code:'状态原码',stage_name:'环节名称'}
const events:Record<string,string>={NEW:'新增工单',CHANGED:'变更工单',STATUS_CHANGED:'状态变化'}
const eventLabel=computed(()=>{
  const {event,period_from,period_until}=values.value
  if(!event||!events[event])return ''
  if(!period_from||!period_until)return events[event]
  const first=dayjs(period_from).format('YYYY-MM-DD'),last=dayjs(period_until).subtract(1,'ms').format('YYYY-MM-DD')
  return events[event]+' · '+first+(first===last?'':' 至 '+last)
})
function removeFilter(...keys:string[]){
  for(const key of keys)delete values.value[key]
  submit()
}
const matches=(input:string,opt:any)=>String(opt.value).includes(input)
function clear(){values.value={};accepted.value=undefined;created.value=undefined;expanded.value=false}
watch(()=>props.initial,()=>{clear();values.value={...props.initial}})
function submit(){
  const params:OrderParams={}
  for(const [k,v] of Object.entries(values.value))if(v?.trim())params[k]=v.trim()
  for(const [prefix,range] of [['accepted',accepted.value],['created',created.value]] as const){
    if(!range?.[0]||!range?.[1])continue
    params[prefix+'_from']=range[0].startOf('day').toISOString()
    params[prefix+'_until']=range[1].add(1,'day').startOf('day').toISOString()
  }
  if(!params.status_code&&!params.status_text&&params.missing!=='status_code')delete params.summary_status
  if(params.district){
    delete values.value.district_empty
    delete params.district_empty
  }
  if(!params.stage_name&&params.missing!=='stage_name')delete params.stage_only
  emit('search',params)
}
</script>
<template>
  <form class="order-search" autocomplete="off" @submit.prevent="submit">
    <div class="search-grid" :class="{expanded}">
      <div v-for="[k,label,hint] in (expanded?[...primary,...extra]:primary)" :key="k" class="search-item">
        <label :for="'filter-'+k">{{label}}</label>
        <ATag v-if="k==='owner'&&values.employee_id" color="cyan" class="employee-filter" closable @close="removeFilter('employee_id')">{{employeeLabel||'已指定责任人'}}</ATag>
        <AAutoComplete v-else-if="options[k]?.length" v-model:value="values[k]" :id="'filter-'+k" :placeholder="hint"
          :options="options[k]" :filter-option="matches" allow-clear/>
        <AInput v-else v-model:value="values[k]" :id="'filter-'+k" :placeholder="hint" :maxlength="512" allow-clear/>
      </div>
      <template v-if="expanded">
        <div class="search-item">
          <label for="filter-origin">数据来源</label>
          <ASelect v-model:value="values.origin" id="filter-origin" allow-clear placeholder="全部来源"
            :options="[{value:'EXCEL',label:'Excel 来源'},{value:'MANUAL',label:'人工补录'}]"/>
        </div>
        <div class="search-item range"><label>受理时间</label><ARangePicker v-model:value="accepted" :input-read-only="true"/></div>
        <div class="search-item range"><label>创建时间</label><ARangePicker v-model:value="created" :input-read-only="true"/></div>
      </template>
      <div class="search-ops">
        <AButton type="primary" html-type="submit" aria-label="查询" :loading="busy"><template #icon><SearchOutlined/></template>查询</AButton>
        <AButton :disabled="busy" @click="clear();emit('reset')">重置</AButton>
        <AButton type="link" :aria-label="expanded?'收起':'展开'" :aria-expanded="expanded" @click="expanded=!expanded">
          {{expanded?'收起':count?'展开 ('+count+')':'展开'}}<UpOutlined v-if="expanded"/><DownOutlined v-else/>
        </AButton>
      </div>
    </div>
    <div class="inherited">
      <ATag v-if="values.missing" closable @close="removeFilter('missing')">{{missing[values.missing]}}未填写</ATag>
      <ATag v-if="values.district_empty" closable @close="removeFilter('district_empty')">区县未填写</ATag>
      <ATag v-if="eventLabel" color="cyan" closable @close="removeFilter('event','period_from','period_until')">{{eventLabel}}</ATag>
      <ATag v-if="values.unchanged_before" color="cyan" closable @close="removeFilter('unchanged_before')">最后变化或首次登记 ≤ {{dateText(values.unchanged_before,true)}}</ATag>
    </div>
  </form>
</template>
<style scoped>
.inherited:not(:empty){display:flex;flex-wrap:wrap;row-gap:6px;margin-top:12px}
.inherited .ant-tag{white-space:normal;overflow-wrap:anywhere}
.employee-filter.ant-tag{display:flex;align-items:center;justify-content:space-between;min-height:32px;white-space:normal;overflow-wrap:anywhere;margin:0;font-size:13px}
.search-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto;gap:15px 18px;align-items:center}
.search-grid.expanded{grid-template-columns:repeat(4,minmax(0,1fr))}
.search-item,.search-ops{display:flex;align-items:center;gap:10px;min-width:0}
.search-item label{white-space:nowrap;font-weight:500;color:#304964}
.search-grid.expanded label{min-width:70px}
.search-item>*:last-child{min-width:0;flex:1}
.search-ops{justify-content:flex-end}
.search-ops .ant-btn-link{padding-inline:2px}
.expanded .search-ops{grid-column:1/-1}
.range{grid-column:span 2}
@media(max-width:1300px){.search-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.search-ops{grid-column:1/-1}.search-item label{font-size:13px}}
@media(max-width:1080px){.search-grid,.search-grid.expanded{grid-template-columns:repeat(2,minmax(0,1fr))}.search-item label{min-width:68px}}
@media(max-width:640px){.search-item{display:block}.search-item>*:last-child{width:100%}.search-item label{display:block;margin-bottom:4px}.search-ops{justify-content:flex-start}}
</style>

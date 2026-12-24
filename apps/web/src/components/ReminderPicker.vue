<script setup lang="ts">
import {ref,computed,onMounted,shallowRef} from 'vue'
import {Button as AButton,Table as ATable,Input as AInput,Pagination as APagination,Select as ASelect,Alert as AAlert} from 'ant-design-vue'
import {SearchOutlined} from '@ant-design/icons-vue'
import {HttpError} from '../api/client'
import {allOrders,getOrders,orderName,dateText,shown,type Order,type Models,type ReminderScope} from '../api/orders'
import SerialNumbers from './SerialNumbers.vue'

const props=defineProps<{scope?:ReminderScope}>()
const emit=defineEmits<{choose:[orders:Order[]],refresh:[]}>()
const searchFields=[{value:'order_no',label:'订单号'},{value:'serial_no',label:'流水号'},...(props.scope?.label||props.scope?.params.employee_id?[]:[{value:'owner',label:'责任人'}])]
  .filter(f=>!props.scope?.params[f.value])
const data=shallowRef<Models['WorkOrderPage']>()
const query=ref(''),filter=ref(searchFields[0]?.value)
const applied=ref<Record<string,string>>({})
const error=ref(''),busy=ref(false),stale=ref(false)
const selected=ref(new Map<string,Order>())
async function selectAll(){
  if(!data.value||busy.value)return
  busy.value=true
  try{
    const rows=await allOrders({...props.scope?.params,...applied.value,snapshot:data.value.snapshot},data.value.total)
    selected.value=new Map(rows.map(row=>[row.work_order_id,row]))
  }catch(e){
    error.value=(e as Error).message
    stale.value=!!props.scope&&e instanceof HttpError&&e.code==='STALE_SNAPSHOT'
    data.value=undefined
    selected.value.clear()
  }finally{busy.value=false}
}
const restricted=!!props.scope?.restriction
const columns=restricted?[
  {title:'订单号 / 区县',key:'number',width:147},{title:'最近环节 / 状态',key:'progress',width:140},
  {title:'记录时间',key:'observed',width:150},{title:'最终责任人',key:'person',width:112},
  {title:'操作',key:'action',width:62,fixed:'right' as const}
]:[
  {title:'订单号',key:'order',width:158},{title:'工单流水号',key:'serial',width:145},
  {title:'区县',key:'district',width:90},{title:'最终责任人',key:'owner',width:151},
  {title:'操作',key:'action',width:68,fixed:'right' as const}
]
const selection=computed(()=>({
  columnWidth:40,selectedRowKeys:Array.from(selected.value.keys()),preserveSelectedRowKeys:true,
  onChange:(keys:(number|string)[])=>{
    for(const row of data.value?.items||[]){
      if(keys.includes(row.work_order_id))selected.value.set(row.work_order_id,row)
      else selected.value.delete(row.work_order_id)
    }
  }
}))
async function load(page=1){
  if(busy.value)return
  error.value='';busy.value=true;stale.value=false
  try{data.value=await getOrders({...applied.value,...props.scope?.params,page,page_size:6,snapshot:props.scope?.params.snapshot??data.value?.snapshot})}
  catch(e){
    stale.value=!!props.scope&&e instanceof HttpError&&e.code==='STALE_SNAPSHOT'
    error.value=(e as Error).message;data.value=undefined;selected.value.clear()
  }
  finally{busy.value=false}
}
function search(){
  if(busy.value||!filter.value)return
  selected.value.clear()
  applied.value={[filter.value]:query.value.trim()}
  void load()
}
onMounted(()=>load())
</script>
<template>
  <div class="reminder-picker">
    <p v-if="scope?.label" class="pick-person">最终责任人　<strong>{{scope.label}}</strong></p>
    <form class="pick-search" @submit.prevent="search">
      <template v-if="searchFields.length">
        <ASelect v-model:value="filter" aria-label="搜索类型" :options="searchFields"/>
        <AInput v-model:value="query" allow-clear placeholder="输入关键词" aria-label="查找工单"/>
        <AButton html-type="submit" aria-label="查找工单" :loading="busy"><SearchOutlined/>查询</AButton>
      </template>
      <AButton v-if="selected.size" type="link" @click="selected.clear()">清空</AButton>
      <AButton type="primary" :disabled="!selected.size||busy" class="pick-submit" @click="emit('choose',Array.from(selected.values()))">下一步（{{selected.size}}）</AButton>
    </form>
    <AAlert v-if="error" :message="error" show-icon type="warning">
      <template #action>
        <AButton v-if="stale" @click="emit('refresh')">刷新后重新选择</AButton>
        <AButton v-else @click="load()">刷新</AButton>
      </template>
    </AAlert>
    <ATable v-else class="pick-list" :columns="columns" :row-selection="selection" :data-source="data?.items||[]"
      :loading="busy" row-key="work_order_id" :pagination="false" size="small" :scroll="{x:652}">
      <template #bodyCell="{column,record}">
        <template v-if="column.key==='number'">{{orderName(record as Order)}}<small>{{record.fields.district||'区县未填写'}}</small></template>
        <template v-else-if="column.key==='progress'">{{shown(record as Order,'stage_name')}}<small>{{shown(record as Order,'status_text')}} · {{shown(record as Order,'status_code')}}</small></template>
        <template v-else-if="column.key==='observed'">{{dateText(record.last_changed_at||record.first_seen_at)}}<small>{{record.last_changed_at?'最后变化':'首次登记'}}</small></template>
        <template v-else-if="column.key==='person'">{{record.owner.owner_name}}<small>{{record.owner.owner_no}}</small></template>
        <template v-else-if="column.key==='order'">{{orderName(record as Order)}}</template>
        <template v-else-if="column.key==='district'">{{record.fields.district||'—'}}</template>
        <template v-else-if="column.key==='owner'">{{record.owner.owner_no}}　{{record.owner.owner_name}}</template>
        <SerialNumbers v-else-if="column.key==='serial'" :order="record as Order"/>
        <button v-else class="pick-one" @click="emit('choose',[record as Order])">催办</button>
      </template>
    </ATable>
    <div v-if="data" class="pick-page">
      <span>共 {{data.total}} 张工单 <AButton v-if="data.total" size="small" type="link" :disabled="busy||selected.size===data.total" @click="selectAll">全选筛选结果</AButton></span>
      <APagination size="small" :disabled="busy" :show-size-changer="false" :current="data.page" :total="data.total" :page-size="6" @change="load"/>
    </div>
  </div>
</template>
<style scoped>
.pick-search,.pick-page{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pick-person{margin:0 0 14px;color:#42637f;overflow-wrap:anywhere}.pick-person strong{color:#143958}
.pick-search{margin:4px 0 14px}.pick-page{justify-content:space-between;margin:12px 0 4px;color:#5a7289;font-size:13px}
.pick-search .ant-input-affix-wrapper{width:auto;flex:1;min-width:86px;max-width:320px}
.pick-search .ant-select{width:94px}.pick-submit{margin-left:auto}
.pick-one{font-weight:600;color:#007889}
.pick-list :deep(.ant-table-cell){overflow-wrap:anywhere;font-size:13px}
.pick-list small{display:block;color:#61788d;font-size:12px;margin-top:2px}
.pick-list :deep(.ant-table-tbody>tr.ant-table-row-selected>td.ant-table-cell){background:#eaf8f6}
</style>

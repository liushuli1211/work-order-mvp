<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {computed,inject,onMounted,ref,shallowRef} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {useAssistant} from '../api/assistant'
import {Button as AButton,Table as ATable,Tooltip as ATooltip,Alert as AAlert,Empty as AEmpty,
  Checkbox as ACheckbox,Popover as APopover,Pagination as APagination,Tag as ATag,Spin as ASpin,
  Grid,Modal as AModal,message,type TableColumnsType} from 'ant-design-vue'
import {ReloadOutlined,SettingOutlined,SendOutlined,LeftOutlined} from '@ant-design/icons-vue'
import {overview,HttpError,type Overview} from '../api/client'
import {query,getOrders,allOrders,orderPath,orderName,sourceName,shown,dateText,type Models,type Order,type OrderParams,type FieldName,type FileAction} from '../api/orders'
import ReminderDialog from '../components/ReminderDialog.vue'
import OrderSearch from '../components/OrderSearch.vue'
import OrderDetail from '../components/OrderDetail.vue'
import OrderFiles from '../components/OrderFiles.vue'
import {useCatalog} from '../api/catalog'
import OrderFileMenu from '../components/OrderFileMenu.vue'
import OrderTableScroll from '../components/OrderTableScroll.vue'
import SerialNumbers from '../components/SerialNumbers.vue'

const files=inject('orderFiles',ref<FileAction>()),catalog=useCatalog()
const route=useRoute(),router=useRouter()
const assistant=useAssistant()
const overviewData=shallowRef<Overview>()
const initial=ref<Record<string,string>>({})
for(const key of ['district','stage_name','stage_only','summary_status','status_text','owner','work_order_type','accepted_from','accepted_until','created_from','created_until','origin','sort','status_code','business_type','missing','serial_no','order_no',
  'channel_dept','channel_grid','district_empty','event','period_from','period_until','unchanged_before','employee_id']){
  const value=route.query[key]
  if(typeof value==='string')initial.value[key]=value
}
const origin=route.query.source==='employees'?'/employees':route.query.source==='districts'?'/districts':'/overview'
const returnLabel=origin==='/employees'?'返回责任人分析':origin==='/districts'?'返回区域分析':'返回首页'
function returnToAnalysis(){
  if(origin!=='/overview'&&window.history.state?.back?.split('?')[0]===origin)router.back()
  else void router.push(origin)
}
const params=ref<OrderParams>({...initial.value})
const data=shallowRef<Models['WorkOrderPage']>()
const snapshot=ref(String(route.query.snapshot??''))
const staffScope=computed(()=>{
  const employee_id=params.value.employee_id
  if(typeof employee_id!=='string')return
  const person=data.value?.items[0]?.owner
  const label=person?.employee_id===employee_id?person.owner_name+' · '+person.owner_no:'已指定责任人'
  return {label,params:{...params.value,employee_id,snapshot:snapshot.value}}
})
function showEmployee(order:Order){
  const {district,channel_dept,channel_grid,district_empty}=params.value
  void router.push({path:'/employees',query:{source:'orders',employee_id:order.owner.employee_id,
    snapshot:snapshot.value,district,channel_dept,channel_grid,district_empty}})
}
const busy=ref(false),error=ref(''),stale=ref(false),sort=ref('')
const pageSize=ref(10)
const reminding=shallowRef<Order[]>()
const selected=shallowRef(new Map<string,Order>())
const selecting=ref(false)
const reminderScope=computed(()=>staffScope.value??{params:{...params.value,snapshot:snapshot.value}})
async function selectAll(){
  if(!data.value||busy.value||selecting.value)return
  const ticket=revision
  selecting.value=true
  try{
    const rows=await allOrders(reminderScope.value.params,data.value.total)
    if(ticket===revision)selected.value=new Map(rows.map(row=>[row.work_order_id,row]))
  }catch(e){message.error((e as Error).message)}
  finally{selecting.value=false}
}
const reviewing=ref(false)
const focus=shallowRef<Order>()
const opening=ref('')
const screens=Grid.useBreakpoint()
const mobile=computed(()=>!screens.value.md)
const options=[
  ['serial_no','工单流水号',155],['district','区县',96],['business_type','业务类型',87],['work_order_type','工单类型',86],
  ['stage_name','最近环节',106],['status','状态原码 / 说明',134],['owner','最终责任人',136],
  ['accepted_at','受理时间',150],['created_at_source','工单创建时间',150],
  ['last_changed_at','最后变化时间',167],['origin','数据来源',106],['channel_dept','受理渠道部门',146],['channel_grid','受理渠道网格',141]
] as const
const defaults=options.slice(0,9).map(x=>x[0]) as string[]
const prefKey='orders.columns.v1'
function preferences(){
  try{
    const stored=JSON.parse(localStorage.getItem(prefKey)||'null')
    if(Array.isArray(stored)&&stored.length)return options.filter(([k])=>stored.includes(k)||(k==='serial_no'&&stored.includes('order_no'))).map(([k])=>k)
  }catch{/* 浏览器可能已禁用本地存储 */}
  return [...defaults]
}
const visible=ref<string[]>(preferences())
function setColumns(keys:string[]){
  visible.value=keys
  try{localStorage.setItem(prefKey,JSON.stringify(keys))}catch{/* 本次会话内有效 */}
}
function toggle(key:string){setColumns(visible.value.includes(key)?visible.value.filter(v=>v!==key):[...visible.value,key])}
const timeKeys=['accepted_at','created_at_source','last_changed_at']
const columns=computed<TableColumnsType<Order>>(()=>[
  {title:'订单号',key:'order_no',fixed:'left',width:132},
  ...options.filter(([key])=>visible.value.includes(key)).map(([key,title,width])=>({
    title,key,width,ellipsis:true,sorter:timeKeys.includes(key),
    sortOrder:sort.value===key?'ascend' as const:sort.value==='-'+key?'descend' as const:null
  })),
  {title:'操作',key:'actions',width:104,align:'center',fixed:'right'}
])
const selectionWidth=44
const tableWidth=computed(()=>columns.value.reduce((n,c)=>n+Number(c.width||0),selectionWidth))
function resetSelection(){selected.value=new Map();reviewing.value=false}
function select(rows:Order[],checked:boolean){
  const next=new Map(selected.value)
  for(const row of rows)if(checked)next.set(row.work_order_id,row);else next.delete(row.work_order_id)
  selected.value=next
  if(!next.size)reviewing.value=false
}
const selection=computed(()=>({
  fixed:true,columnWidth:selectionWidth,preserveSelectedRowKeys:true,selectedRowKeys:Array.from(selected.value.keys()),
  onChange:(keys:(string|number)[])=>{
    const next=new Map(selected.value)
    for(const row of data.value?.items||[])if(keys.includes(row.work_order_id))next.set(row.work_order_id,row);else next.delete(row.work_order_id)
    selected.value=next
  }
}))
let revision=0
async function load(page=1,fresh=false){
  const ticket=++revision
  if(fresh){
    snapshot.value=''
    focus.value=undefined
    resetSelection()
    opening.value=''
  }
  busy.value=true;error.value='';stale.value=false
  try{
    const result=await getOrders({...params.value,page,page_size:pageSize.value,sort:sort.value,snapshot:snapshot.value})
    if(ticket!==revision)return
    data.value=result
    assistant.context(params.value,result.snapshot)
    snapshot.value=result.snapshot
    if(fresh||!overviewData.value)void overview().then(o=>{if(ticket===revision)overviewData.value=o}).catch(()=>{})
  }catch(e){
    if(ticket!==revision)return
    stale.value=e instanceof HttpError&&e.code==='STALE_SNAPSHOT'
    error.value=(e as Error).message
    data.value=undefined
    resetSelection()
  }finally{if(ticket===revision)busy.value=false}
}
function search(next:OrderParams){
  params.value=next
  resetSelection()
  void load()
}
function reset(){
  initial.value={};params.value={};sort.value=''
  void load(1,true)
}
function sortTable(_p:unknown,_f:unknown,sorter:any){
  sort.value=sorter.order?(sorter.order==='ascend'?'':'-')+sorter.columnKey:''
  void load()
}
function changePage(page:number,size:number){
  const resize=size!==pageSize.value
  pageSize.value=size
  void load(resize?1:page)
}
async function detail(row:Order){
  const ticket=revision
  const id=row.work_order_id
  opening.value=id
  try{
    const current=await query<Order>(orderPath(id))
    if(ticket!==revision||opening.value!==id)return
    if(current.version!==row.version){message.warning('工单已变化，已刷新列表。');await load(1,true);return}
    focus.value=current;reviewing.value=false
  }catch(e){message.error((e as Error).message)}
  finally{if(opening.value===id)opening.value=''}
}
onMounted(()=>load())
</script>
<template>
  <main class="orders-main">
    <div class="orders-heading">
      <AButton v-if="route.query.snapshot" type="text" :aria-label="returnLabel" @click="returnToAnalysis"><LeftOutlined/></AButton>
      <h1><PageIcon name="orders"/>公众工单</h1>
      <ATag v-if="overviewData?.synthetic_count" class="local-flag" :bordered="false">含虚拟工单</ATag>
      <OrderFileMenu @choose="files=$event"/>
    </div>
    <section class="order-pane search-pane" aria-label="工单筛选">
      <OrderSearch :initial="initial" :employee-label="staffScope?.label" :overview="overviewData" :busy="busy" @search="search" @reset="reset"/>
    </section>
    <section class="order-pane list-pane" aria-label="工单列表">
      <div class="order-bar">
        <h2>工单列表</h2><span class="result-count">{{data?.total.toLocaleString()??'—'}}</span>
        <div class="order-tools">
          <AButton v-if="data?.total" type="link" :loading="selecting" :disabled="busy||selected.size===data.total" @click="selectAll">{{mobile?'全选':'全选筛选结果'}}（{{data.total}}）</AButton>
          <AButton class="order-batch" aria-label="批量催办" :disabled="selecting||busy||!data?.total" @click="reminding=Array.from(selected.values())">
            <template #icon><SendOutlined/></template>批量催办{{selected.size?' ('+selected.size+')':''}}
          </AButton>
          <ATooltip title="刷新列表"><AButton type="text" aria-label="刷新列表" @click="load(1,true)" :loading="busy"><ReloadOutlined/></AButton></ATooltip>
          <APopover v-if="!mobile" trigger="click" placement="bottomRight">
            <template #content>
              <div class="column-choices"><div><b>显示列</b><AButton type="link" size="small" @click="setColumns([...defaults])">恢复默认</AButton></div>
              <ACheckbox v-for="[key,label] in options" :key="key" :checked="visible.includes(key)"
                :disabled="visible.length===1&&visible.includes(key)" @change="toggle(key)">{{label}}</ACheckbox></div>
            </template>
            <AButton type="text" title="列设置" aria-label="列设置"><SettingOutlined/></AButton>
          </APopover>
        </div>
      </div>
      <div v-if="selected.size" class="picked" aria-live="polite">已选 {{selected.size}} 张工单
        <AButton type="link" size="small" @click="reviewing=true">查看已选</AButton>
        <AButton type="link" size="small" @click="resetSelection">清空</AButton>
      </div>
      <AAlert v-if="error" :type="stale?'warning':'error'" show-icon :message="error">
        <template #action><AButton @click="load(1,true)">{{stale?'刷新列表':'重试'}}</AButton></template>
      </AAlert>
      <OrderTableScroll v-else-if="!mobile">
        <ATable sticky class="orders-table" table-layout="fixed" row-key="work_order_id"
          :scroll="{x:tableWidth}" :columns="columns" :data-source="data?.items||[]" :pagination="false"
          :row-selection="selection" size="middle" :loading="busy" @change="sortTable">
          <template #bodyCell="{column,record}">
            <button v-if="column.key==='order_no'" class="serial-link" @click="detail(record as Order)" :title="orderName(record as Order)">{{orderName(record as Order)}}</button>
            <SerialNumbers v-else-if="column.key==='serial_no'" :order="record as Order"/>
            <span v-else-if="column.key==='stage_name'" class="recent-stage" :title="shown(record as Order,'stage_name')">{{shown(record as Order,'stage_name')}}</span>
            <button v-else-if="column.key==='owner'" class="order-employee" :title="'查看'+record.owner.owner_name+'的在责工单'" @click="showEmployee(record as Order)"><span class="owner-number">{{record.owner.owner_no}}</span> {{record.owner.owner_name}}</button>
            <template v-else-if="column.key==='status'"><span class="raw-code">{{shown(record as Order,'status_code')}}</span> {{shown(record as Order,'status_text')}}</template>
            <template v-else-if="column.key==='origin'">{{sourceName(record as Order)}}</template>
            <template v-else-if="column.key==='last_changed_at'">{{dateText(record.last_changed_at)}}</template>
            <template v-else-if="timeKeys.includes(String(column.key))">{{record.ambiguous_fields.includes(column.key)?'多值':dateText(record.fields[String(column.key)])}}</template>
            <ActionMenu v-else-if="column.key==='actions'" class="row-actions"
              @detail="detail(record as Order)" @remind="reminding=[record as Order]"/>
            <template v-else>{{shown(record as Order,column.key as FieldName)}}</template>
          </template>
          <template #emptyText><AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="Object.keys(params).length?'没有符合条件的工单':'暂无公众工单'">
            <AButton v-if="Object.keys(params).length" @click="reset">清除筛选</AButton>
            <AButton v-else @click="files='import'">导入公众工单</AButton>
          </AEmpty></template>
        </ATable>
      </OrderTableScroll>
      <ASpin v-else :spinning="busy">
        <div v-for="row of data?.items" :key="row.work_order_id" class="mobile-order">
          <div><ACheckbox :checked="selected.has(row.work_order_id)" aria-label="选择工单" @change="select([row],!selected.has(row.work_order_id))"/>
            <button class="serial-link" @click="detail(row)">{{orderName(row)}}</button>
            <ActionMenu @detail="detail(row)" @remind="reminding=[row]"/>
          </div>
          <p>{{shown(row,'district')}} · {{shown(row,'business_type')}} · <button class="order-employee" @click="showEmployee(row)">{{row.owner.owner_name}}</button>　<span class="raw-code">{{shown(row,'status_code')}}</span> {{shown(row,'status_text')}}</p>
          <div><span class="recent-stage">{{shown(row,'stage_name')}}</span>
            <small>受理 {{dateText(row.fields.accepted_at)}}</small>
          </div>
        </div>
        <AEmpty v-if="!busy&&!data?.total" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="Object.keys(params).length?'没有符合条件的工单':'暂无公众工单'">
          <AButton v-if="Object.keys(params).length" @click="reset">清除筛选</AButton>
          <AButton v-else @click="files='import'">导入公众工单</AButton>
        </AEmpty>
      </ASpin>
      <div v-if="data?.total" class="orders-pager">
        <span>共 {{data.total}} 张工单</span>
        <APagination :current="data.page" :page-size="data.page_size" :total="data.total" :disabled="busy" :simple="mobile"
          :show-size-changer="!mobile" :page-size-options="['10','20','50','100']" :show-quick-jumper="!mobile" @change="changePage"/>
      </div>
    </section>
    <OrderFiles v-if="files" :action="files" category="SINGLE" :params="{...params,sort:sort||undefined,snapshot:snapshot||undefined}" @close="files=undefined" @saved="reset();catalog.load()"/>
    <ReminderDialog v-if="reminding" :orders="reminding" :scope="reminderScope" @close="reminding=undefined" @recorded="resetSelection" @refresh="reminding=undefined;load(1,true)"/>
    <OrderDetail v-if="focus" :order="focus" :snapshot="snapshot" @close="focus=undefined" @refresh="load(1,true)"/>
    <AModal centered v-model:open="reviewing" :title="'已选工单（'+selected.size+'）'" :footer="null">
      <div class="selection-list">
        <div v-for="row of Array.from(selected.values())" :key="row.work_order_id">
          <button class="serial-link" @click="detail(row)">{{orderName(row)}}</button>
          <span>{{row.fields.district||'—'}}　{{row.owner.owner_name}}</span>
          <AButton type="link" size="small" @click="select([row],false)">移除</AButton>
        </div>
      </div>
    </AModal>
  </main>
</template>
<style src="./orders.css"></style>

<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {computed,inject,ref,shallowRef} from 'vue'
import {useRoute} from 'vue-router'
import {useAssistant} from '../api/assistant'
import {Alert as AAlert,Button as AButton,Drawer as ADrawer,Empty as AEmpty,Grid,Input as AInput,Pagination as APagination,
  Select as ASelect,Table as ATable,Tag as ATag,Checkbox as ACheckbox,Popover as APopover,message,type TableColumnsType} from 'ant-design-vue'
import {ReloadOutlined,SearchOutlined,SettingOutlined,SendOutlined,DownOutlined,UpOutlined} from '@ant-design/icons-vue'
import {bulkRoles,dateText,query,type FileAction,type Models,type OrderParams} from '../api/orders'
import {registry,settings,type Field} from '../api/client'
import {useCatalog} from '../api/catalog'
import OrderFiles from '../components/OrderFiles.vue'
import OrderFileMenu from '../components/OrderFileMenu.vue'
import OrderTableScroll from '../components/OrderTableScroll.vue'
import BulkOrderNodes from '../components/BulkOrderNodes.vue'
import BulkReminderDialog from '../components/BulkReminderDialog.vue'

type RecordData=Models['BulkRecord']
type Page=Models['BulkPage']
const route=useRoute(),screens=Grid.useBreakpoint(),catalog=useCatalog()
const assistant=useAssistant()
const files=inject('orderFiles',ref<FileAction>()),busy=ref(false),error=ref(''),version=ref('')
const data=shallowRef<Page>(),fields=ref<Field[]>([]),selected=shallowRef<RecordData>()
const checked=ref<string[]>([]),reminding=shallowRef<string[]>(),selecting=ref(false)
const history=shallowRef<Models['BulkReminderPage']>(),historyError=ref('')
const selection=computed(()=>({
  fixed:true,columnWidth:42,preserveSelectedRowKeys:true,selectedRowKeys:checked.value,
  onChange:(keys:(string|number)[])=>{checked.value=keys.map(String)}
}))
function toggle(id:string){
  checked.value=checked.value.includes(id)?checked.value.filter(v=>v!==id):[...checked.value,id]
}
async function selectAll(){
  if(busy.value||selecting.value||!data.value?.total)return
  const token=serial,{snapshot,total}=data.value
  selecting.value=true
  try{
    const ids=new Set<string>()
    for(let page=1;(page-1)*200<total;page++){
      const part=await query<Page>('/bulk-orders',{...params.value,view:'ORDERS',page,page_size:200,snapshot})
      if(token!==serial)return
      for(const item of part.items)ids.add(item.record_id)
    }
    if(ids.size!==total)throw Error('记录已变化，请重新选择。')
    checked.value=[...ids]
  }catch(e){message.error((e as Error).message)}
  finally{selecting.value=false}
}
function recorded(){
  checked.value=[]
  reminding.value=undefined
  if(selected.value)void loadHistory(selected.value.record_id)
}
const criteria=[['order_status','订单状态'],['order_stage','当前节点'],['accepting_department','受理部门'],
  ['user_location','用户归属地'],['cross_month_raw','是否跨月']] as const
const initial:Record<string,string>={}
for(const k of ['search','group_id','missing',...criteria.map(([key])=>key)])if(typeof route.query[k]==='string')initial[k]=String(route.query[k])
const input=ref<OrderParams>({...initial}),params=ref<OrderParams>({...initial}),size=ref(10)
const defaults=['order_no','order_type','order_status','order_stage','current_handler_no','current_handler_name',
  'accepting_department','user_location','start_time_raw']
// Minimum widths for the default columns. A wider table shares the remaining space.
const widths:Record<string,number>={order_type:86,order_status:76,order_stage:118,current_handler_no:116,
  current_handler_name:118,accepting_department:100,user_location:92,start_time_raw:148}
function rank(key:string){return defaults.includes(key)?defaults.indexOf(key):defaults.length}
const extraCount=computed(()=>criteria.slice(3).filter(([key])=>input.value[key]).length)
const expanded=ref(extraCount.value>0)
const displayedCriteria=computed(()=>expanded.value?criteria:criteria.slice(0,3))
const missingLabel=computed(()=>criteria.find(([key])=>key===params.value.missing)?.[1])
const visible=ref([...defaults])
const columns=computed<TableColumnsType>(()=>[
  {title:'订单号',key:'order_no',width:130,fixed:'left'},
  ...fields.value.filter(f=>f.logical_name!=='order_no'&&visible.value.includes(f.logical_name))
    .sort((a,b)=>rank(a.logical_name)-rank(b.logical_name))
    .map(f=>({title:f.logical_name==='order_stage'?'当前节点':f.header,key:f.logical_name,width:widths[f.logical_name]??(/时间|归属|名称|工号|电话/.test(f.header)?170:132),ellipsis:true})),
  {title:'操作',key:'actions',width:90,align:'center',fixed:'right'}
])
const options=(key:keyof Page['choices'])=>(data.value?.choices[key]??[]).map(value=>({value,label:value}))
let serial=0,openFromCard=!!initial.group_id&&route.query.detail==='1'
async function load(page=1,fresh=false){
  const token=++serial
  if(fresh){checked.value=[];reminding.value=undefined;selected.value=undefined}
  busy.value=true;error.value=''
  try{
    if(fresh||!version.value){
      const ver=(await settings()).bulk_rule_version!
      const definitions=await registry(ver,'BULK')
      if(token!==serial)return
      version.value=ver;fields.value=definitions.filter(f=>f.layer!=='SYSTEM')
    }
    const next=await query<Page>('/bulk-orders',{...params.value,view:'ORDERS',page,page_size:size.value,snapshot:fresh?undefined:data.value?.snapshot})
    if(token!==serial)return
    data.value=next
    assistant.context(params.value,next.snapshot)
    if(openFromCard&&next.items.length===1)view(next.items[0])
    openFromCard=false
  }catch(e){if(token===serial)error.value=(e as Error).message}
  finally{if(token===serial)busy.value=false}
}
function search(){
  if(input.value.missing&&input.value[String(input.value.missing)])delete input.value.missing
  params.value={...input.value}
  void load(1,true)
}
function reset(){input.value={};expanded.value=false;search()}
function imported(){reset();void catalog.load()}
function view(row:RecordData){
  selected.value=row
  void loadHistory(row.record_id)
}
async function loadHistory(id:string){
  history.value=undefined
  historyError.value=''
  try{
    const result=await query<Models['BulkReminderPage']>('/bulk-reminders',{record_id:id,page_size:3})
    if(selected.value?.record_id===id)history.value=result
  }catch(e){if(selected.value?.record_id===id)historyError.value=(e as Error).message}
}
void load()
</script>
<template>
  <main class="orders-main bulk-page">
    <header class="orders-heading">
      <h1><PageIcon name="bulk"/>大宗工单</h1>
      <ATag class="local-flag" :bordered="false">{{data?.items.some(r=>r.fields.order_source==='本机虚拟工单')?'含虚拟工单':'政企业务'}}</ATag>
      <OrderFileMenu @choose="files=$event"/>
    </header>
    <section class="order-pane search-pane" aria-label="工单筛选">
      <form class="bulk-search" :class="{expanded}" @submit.prevent="search">
        <AInput v-model:value="input.search" placeholder="搜索订单号、客户、商品、人员或工号" aria-label="大宗工单搜索" :maxlength="128" allow-clear>
          <template #prefix><SearchOutlined/></template>
        </AInput>
        <ASelect v-for="[key,label] of displayedCriteria" :key="key" v-model:value="input[key]" :aria-label="label" :placeholder="label"
          allow-clear show-search :options="options(key)"/>
        <div class="bulk-buttons">
          <AButton type="primary" html-type="submit" aria-label="查询" :loading="busy"><template #icon><SearchOutlined/></template>查询</AButton>
          <AButton :disabled="busy" @click="reset">重置</AButton>
          <AButton type="link" :aria-label="expanded?'收起':'展开'" :aria-expanded="expanded" @click="expanded=!expanded">
            {{expanded?'收起':extraCount?'展开 ('+extraCount+')':'展开'}}<UpOutlined v-if="expanded"/><DownOutlined v-else/>
          </AButton>
        </div>
      </form>
      <ATag v-if="missingLabel" color="cyan" closable style="margin-top:12px" @close="reset">{{missingLabel}}未填写</ATag>
      <ATag v-if="params.group_id" color="cyan" closable style="margin-top:12px" @close="reset">指定订单</ATag>
    </section>
    <section class="order-pane list-pane">
      <div class="order-bar">
        <h2>订单列表</h2><span class="result-count">{{data?.total??'—'}}</span>
        <span class="bulk-sub" v-if="data">张订单 · {{data.summary.nodes}} 条节点记录</span>
        <div class="order-tools">
          <AButton v-if="data?.total" type="link" :loading="selecting" :disabled="busy||checked.length===data.total" @click="selectAll">{{screens.md?'全选筛选结果':'全选'}}（{{data.total}}）</AButton>
          <AButton class="order-batch" :title="!checked.length?'请先勾选订单，或全选筛选结果':'核对所选订单及接收人'" aria-label="批量催办" :disabled="!checked.length||busy||selecting" @click="reminding=[...checked]"><SendOutlined/>批量催办</AButton>
          <AButton type="text" title="刷新列表" aria-label="刷新大宗工单" :loading="busy" @click="load(1,true)"><ReloadOutlined/></AButton>
          <APopover v-if="screens.md" trigger="click" placement="bottomRight">
            <template #content>
              <div class="column-choices"><div><b>显示列</b><AButton type="link" size="small" @click="visible=[...defaults]">恢复默认</AButton></div>
                <ACheckbox v-for="f in fields" :key="f.logical_name" :checked="visible.includes(f.logical_name)" :disabled="f.logical_name==='order_no'"
                  @change="visible=visible.includes(f.logical_name)?visible.filter(x=>x!==f.logical_name):[...visible,f.logical_name]">{{f.header}}</ACheckbox>
              </div>
            </template>
            <AButton type="text" title="列设置" aria-label="列设置"><SettingOutlined/></AButton>
          </APopover>
        </div>
      </div>
      <div v-if="checked.length" class="picked" aria-live="polite">已选 {{checked.length}} 张订单，按最近批次的人员合并催办
        <AButton type="link" size="small" @click="checked=[]">清空</AButton>
      </div>
      <AAlert v-if="error" type="error" :message="error" show-icon/>
      <OrderTableScroll v-else-if="screens.md">
        <ATable sticky class="orders-table bulk-table" :data-source="data?.items??[]" :columns="columns" size="middle"
          table-layout="fixed" row-key="record_id" :row-selection="selection" :pagination="false" :loading="busy" :scroll="{x:columns.reduce((n,c)=>n+Number(c.width),42)}">
          <template #bodyCell="{column,record}">
            <div v-if="column.key==='order_no'" class="bulk-number">
              <button class="serial-link" @click="view(record as RecordData)" :title="record.fields.order_no">{{record.fields.order_no||'查看记录'}}</button>
            </div>
            <ActionMenu v-else-if="column.key==='actions'" class="row-actions"
              @detail="view(record as RecordData)" @remind="reminding=[record.record_id]"/>
            <div v-else-if="column.key==='order_stage'" class="bulk-number">
              <span class="node-label" :title="record.fields.order_stage">{{record.fields.order_stage||'—'}}</span>
              <button v-if="record.node_count>1" class="group-link node-count" title="查看订单节点" @click="view(record as RecordData)">{{record.node_count}} 条</button>
            </div>
            <div v-else-if="column.key==='current_handler_name'" class="bulk-number">
              <span class="node-label" :title="record.fields.current_handler_name">{{record.fields.current_handler_name||'—'}}</span>
              <button v-if="record.handler_count>1" class="group-link" title="查看同批处理人" @click="view(record as RecordData)">共 {{record.handler_count}} 人</button>
            </div>
            <span v-else-if="column.key==='order_status'" class="raw-code">{{record.fields.order_status||'—'}}</span>
            <span v-else :title="record.fields[String(column.key)]">{{record.fields[String(column.key)]||'—'}}</span>
          </template>
          <template #emptyText><AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="Object.keys(params).length?'没有符合条件的记录':'暂无大宗工单记录'">
            <AButton v-if="Object.keys(params).length" @click="reset">清除筛选</AButton>
            <AButton v-else @click="files='import'">导入大宗工单</AButton>
          </AEmpty></template>
        </ATable>
      </OrderTableScroll>
      <template v-else>
        <article class="mobile-order" v-for="r of data?.items" :key="r.record_id">
          <div><ACheckbox :checked="checked.includes(r.record_id)" aria-label="选择大宗订单" @change="toggle(r.record_id)"/>
            <button class="serial-link" @click="view(r)">{{r.fields.order_no}}</button><ActionMenu @detail="view(r)" @remind="reminding=[r.record_id]"/>
          </div>
          <p>{{r.fields.order_status||'—'}} · {{r.fields.order_stage||'—'}} · {{r.fields.user_location||'—'}}</p>
          <div>{{r.fields.current_handler_no||'—'}}　{{r.fields.current_handler_name||'—'}}
            <button v-if="(r.node_count??0)>1" class="group-link" @click="view(r)">{{r.node_count}} 条节点记录</button></div>
        </article>
        <AEmpty v-if="data&&!data.total" :description="Object.keys(params).length?'没有符合条件的记录':'暂无大宗工单记录'">
          <AButton v-if="Object.keys(params).length" @click="reset">清除筛选</AButton>
          <AButton v-else @click="files='import'">导入大宗工单</AButton>
        </AEmpty>
      </template>
      <div v-if="data?.total" class="orders-pager"><span>共 {{data.total}} 张订单</span>
        <APagination :current="data.page" :page-size="size" :total="data.total" :disabled="busy" :simple="!screens.md"
          :show-size-changer="!!screens.md" @change="(p,n)=>{size=n;load(p)}"/>
      </div>
    </section>
    <OrderFiles v-if="files" :action="files" category="BULK" :params="{...params,view:'ORDERS',snapshot:data?.snapshot}" @close="files=undefined" @saved="imported"/>
    <BulkReminderDialog v-if="reminding&&data" :ids="reminding" :snapshot="data.snapshot" @close="reminding=undefined" @recorded="recorded" @refresh="load(1,true)"/>
    <ADrawer v-if="selected&&data" open title="大宗工单详情" :width="'min(720px,100vw)'" @close="selected=undefined">
      <div class="bulk-info">
        <div><strong>{{selected.fields.order_no}}</strong><ATag color="cyan">{{selected.fields.order_status||'未填写状态'}}</ATag></div>
        <AButton type="primary" aria-label="催办" @click="reminding=[selected.record_id]"><SendOutlined/>催办</AButton>
      </div>
      <BulkOrderNodes :key="selected.record_id" :fields="fields" :order="selected" :snapshot="data.snapshot">
      <section class="bulk-history">
        <strong>订单催办记录（{{history?.total??'—'}}）</strong>
        <RouterLink :to="{path:'/reminders',query:{category:'BULK',record_id:selected.record_id}}">查看全部</RouterLink>
        <p v-if="historyError">{{historyError}}</p>
        <p v-for="n of history?.items" :key="n.message_id">{{dateText(n.confirmed_at,true)}}　{{bulkRoles[n.recipient_role]}} · {{n.recipient_name}} {{n.recipient_no}}　{{n.orders.length}} 张订单 · 本机模拟，未发送<br/>{{n.message}}</p>
      </section>
      </BulkOrderNodes>
    </ADrawer>
  </main>
</template>
<style src="./orders.css"></style>
<style scoped>
.bulk-search{display:grid;grid-template-columns:minmax(0,1.8fr) repeat(3,minmax(0,1fr)) auto;gap:14px}
.bulk-search.expanded{grid-template-columns:minmax(0,1.8fr) repeat(3,minmax(0,1fr))}
.bulk-search .ant-select,.bulk-search .ant-input-affix-wrapper{min-width:0}
.bulk-search :deep(.ant-select-selector),.bulk-search .ant-btn,.bulk-search .ant-input-affix-wrapper{height:37px}
.bulk-search :deep(.ant-select-selection-item),.bulk-search :deep(.ant-select-selection-placeholder){line-height:35px!important}
.bulk-buttons,.bulk-number{display:flex;align-items:center;gap:10px}
.bulk-buttons{justify-content:flex-end}
.bulk-buttons .ant-btn-link{padding-inline:2px}
.bulk-search.expanded .bulk-buttons{grid-column:span 2}
.bulk-number{min-width:0}.group-link{flex:none;background:#e5f6f5;border-radius:6px;padding:0 6px;color:#027481;font-size:12px}
@media(max-width:1500px){
  .bulk-number{gap:6px}
  .bulk-table :deep(.ant-table.ant-table-middle tr>th.ant-table-cell),
  .bulk-table :deep(.ant-table.ant-table-middle tr.ant-table-row>td.ant-table-cell){padding-inline:7px}
}
.bulk-sub,.bulk-info p{color:#617b94;font-size:14px}
.bulk-history{border-block:1px solid #e9eff4;margin:15px 0 0;padding:12px 0}
.bulk-history a{margin-left:12px;color:#007985}
.bulk-history p{margin:10px 0 0;color:#48657f;overflow-wrap:anywhere}
.bulk-page .order-bar,.bulk-page .order-tools,.bulk-page .picked{flex-wrap:wrap}
@media(max-width:950px){.bulk-page .order-bar{padding-block:12px}.bulk-page .order-tools{margin:0;gap:6px}.bulk-page .order-tools .ant-btn-link{padding-inline:2px}}
.bulk-table :deep(.ant-empty){padding:46px 0}
.bulk-info>div{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-width:0;overflow-wrap:anywhere}
.bulk-info strong{color:#123754;font-size:19px}
.node-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bulk-info{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
.column-choices{max-height:56vh;overflow:auto}
@media(max-width:1080px){
  .bulk-search,.bulk-search.expanded{grid-template-columns:minmax(0,1.65fr) repeat(3,minmax(0,1fr));gap:12px}
  .bulk-search .bulk-buttons{grid-column:1/-1}
}
@media(max-width:760px){
  .bulk-search,.bulk-search.expanded{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .bulk-search .ant-input-affix-wrapper{grid-column:1/-1}
  .bulk-search .ant-select:nth-last-child(2){grid-column:span 2}
  .bulk-buttons{gap:10px;justify-content:flex-start}
  .bulk-sub{display:none}
}
</style>

<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {onMounted,onBeforeUnmount,ref,shallowRef} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {Button as AButton,Input as AInput,Select as ASelect,Table as ATable,Pagination as APagination,
  Empty as AEmpty,Alert as AAlert,Tag as ATag,Modal as AModal,Segmented as ASegmented,Grid,message} from 'ant-design-vue'
import {SendOutlined,SearchOutlined,ReloadOutlined} from '@ant-design/icons-vue'
import {bulkRoles,query,orderPath,dateText,type Order,type Models} from '../api/orders'
import {overview,request as apiRequest} from '../api/client'
import ReminderDialog from '../components/ReminderDialog.vue'
import ReminderCard from '../components/ReminderCard.vue'
import FeedbackState from '../components/FeedbackState.vue'
import OrderDetail from '../components/OrderDetail.vue'

const screens=Grid.useBreakpoint()
const router=useRouter(),route=useRoute()
const bulk=route.query.category==='BULK'
const recordId=typeof route.query.record_id==='string'?route.query.record_id:undefined
const categories=[{label:'公众工单',value:'SINGLE'},{label:'大宗工单',value:'BULK'}]
function changeCategory(v:unknown){void router.push({path:'/reminders',query:v==='BULK'?{category:'BULK'}:{}})}
function start(){
  if(bulk)void router.push('/work-orders/bulk')
  else open.value=true
}
type Notice=Pick<Models['Notification'],'notification_id'|'work_order_id'|'order_no'|'recipient_no'|'recipient_name'|'message'|
  'merged_orders'|'orders'|'confirmed_at'|'operator_name'|'mode'|'status'|'error_code'|'feedback'>&{role?:string}
const data=shallowRef<{items:Notice[],page:number,total:number}>()
const focus=shallowRef<Order>(),snapshot=ref('')
const expanded=shallowRef<Notice>()
const cardPath=ref(''),saving=ref('')
const noticePath=(id:string)=>'/reminder-cards/'+(bulk?'BULK':'SINGLE')+'/'+encodeURIComponent(id)
async function download(id:string){
  if(!id||saving.value)return
  saving.value=id
  try{
    const file=await apiRequest<Blob>(noticePath(id)+'/file')
    const url=URL.createObjectURL(file)
    const link=document.createElement('a')
    link.href=url;link.download='工单催办清单.xlsx'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }catch(e){message.error((e as Error).message)}
  finally{saving.value=''}
}

const cardNotice=shallowRef<Notice>()
function openCard(n:Notice){
  cardNotice.value=n
  cardPath.value=noticePath(n.notification_id)
}
function showFromCard(number:string){
  const notice=cardNotice.value
  const order=notice?.orders?.find(o=>o.order_no===number)??(!notice?.orders?notice:undefined)
  if(!order){void message.warning('找不到对应的当前工单。');return}
  cardPath.value=''
  void show(order.work_order_id,true)
}
const open=ref(false),busy=ref(false),error=ref('')
const search=ref(''),status=ref<string>()
const response=ref(['PENDING','RECEIVED'].includes(String(route.query.feedback))?String(route.query.feedback):undefined)
let filters:{search?:string,status?:string,feedback?:string}={feedback:response.value}
let request=0
const columns=[
  {title:'确认时间',key:'time',width:174},{title:'订单号',key:'order',width:156},
  {title:'接收人',key:'recipient',width:155},{title:'反馈响应',key:'feedback',width:202},
  {title:'模式及结果',key:'status',width:182},{title:'催办内容',key:'message',width:198,ellipsis:true},{title:'操作人',key:'operator',width:98},
  {title:'操作',key:'action',width:104,align:'center' as const,fixed:'right' as const}
]
function bulkMessage(n:Models['BulkReminderMessage']):Notice{
  // A click opens the selected source group in the bulk workspace.
  const orders=n.orders.map(o=>({work_order_id:o.group_id,order_no:o.order_no}))
  return {notification_id:n.message_id,...orders[0],recipient_no:n.recipient_no,recipient_name:n.recipient_name,
    message:n.message,confirmed_at:n.confirmed_at,operator_name:n.operator_name,mode:n.mode,status:n.status,error_code:null,
    feedback:n.feedback,role:bulkRoles[n.recipient_role],merged_orders:orders.length,orders:orders.length>1?orders:undefined}
}
async function load(page=1,quiet=false){
  const ticket=++request
  error.value='';busy.value=!quiet
  try{
    if(bulk){
      const result=await query<Models['BulkReminderPage']>('/bulk-reminders',{search:filters.search,feedback:filters.feedback,record_id:recordId,page,page_size:10})
      if(ticket===request)data.value={...result,items:result.items.map(bulkMessage)}
    }else{
      const result=await query<Models['NotificationPage']>('/notifications',{...filters,view:'messages',page,page_size:10})
      if(ticket===request)data.value=result
    }
    if(ticket===request&&page>1&&!data.value?.items.length)await load(page-1,quiet)
  }catch(e){if(ticket===request)error.value=(e as Error).message}
  finally{if(ticket===request)busy.value=false}
}
function filter(){
  filters={search:search.value.trim(),status:status.value,feedback:response.value}
  void load()
}
function reset(){status.value=undefined;response.value=undefined;search.value='';filter()}
async function show(id:string,detail=false){
  expanded.value=undefined
  if(bulk){void router.push({path:'/work-orders/bulk',query:{group_id:id,...(detail?{detail:'1'}:{})}});return}
  try{
    const [order,o]=await Promise.all([query<Order>(orderPath(id)),overview()])
    snapshot.value=o.snapshot
    focus.value=order
  }catch(e){message.error((e as Error).message)}
}
function statusText(n:Notice){
  if(n.mode==='MOCK')return n.status==='SIMULATED'?'模拟完成 · 未发送':'模拟失败 · 未发送'
  return n.status
}
const refreshPage=()=>load(data.value?.page??1,true)
let timer:number
onMounted(()=>{
  void load()
  timer=window.setInterval(()=>{if(!document.hidden&&!busy.value&&!error.value)void refreshPage()},30000)
})
onBeforeUnmount(()=>window.clearInterval(timer))
</script>
<template>
  <main class="notice-page">
    <div class="notice-title">
      <h1><PageIcon name="reminders"/>催办中心</h1><ASegmented :value="bulk?'BULK':'SINGLE'" :options="categories" @change="changeCategory"/>
      <ATag v-if="screens.md" color="cyan">本机模拟</ATag>
      <AButton type="primary" aria-label="发起催办" @click="start"><SendOutlined/>发起催办</AButton>
    </div>
    <section class="notice-pane">
      <form class="notice-filters" @submit.prevent="filter">
        <AInput v-model:value="search" aria-label="检索催办记录" allow-clear :placeholder="bulk?'订单号、接收人工号或姓名':'订单号、流水号、接收人工号或姓名'"/>
        <ASelect v-if="!bulk" v-model:value="status" allow-clear aria-label="催办结果" placeholder="全部结果"
          :options="[{value:'SIMULATED',label:'模拟完成'},{value:'SIMULATION_FAILED',label:'模拟失败'}]"/>
        <ASelect v-model:value="response" allow-clear aria-label="反馈响应" placeholder="全部反馈"
          :options="[{value:'PENDING',label:'待确认'},{value:'RECEIVED',label:'已收到'}]"/>
        <AButton html-type="submit" type="primary" aria-label="查询" :loading="busy"><SearchOutlined/>查询</AButton>
        <AButton @click="reset">重置</AButton>
        <ATag v-if="bulk&&recordId" closable color="cyan" @close="changeCategory('BULK')">当前订单</ATag>
      </form>
      <div class="notice-bar"><h2>催办记录</h2><b>{{data?.total??'—'}}</b><span>条消息</span>
        <AButton type="text" aria-label="刷新记录" @click="load()"><ReloadOutlined/></AButton>
      </div>
      <AAlert v-if="error" :message="error" type="error" show-icon/>
      <template v-else-if="!busy&&!data?.total">
        <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="filters.search||filters.status||filters.feedback?'未找到符合条件的记录':'暂无催办记录'">
          <AButton v-if="filters.search||filters.status||filters.feedback" @click="reset">清除筛选</AButton>
          <AButton v-else @click="start">选择工单</AButton>
        </AEmpty>
      </template>
      <ATable v-else-if="screens.md" row-key="notification_id" :data-source="data?.items||[]" :columns="columns" :loading="busy"
        :pagination="false" :scroll="{x:1269}" size="middle">
        <template #bodyCell="{column,record}">
          <template v-if="column.key==='time'">{{dateText(record.confirmed_at,true)}}</template>
          <button v-else-if="column.key==='order'&&record.orders" class="order-link" @click="expanded=record as Notice">{{record.merged_orders}} 张订单</button>
          <button v-else-if="column.key==='order'" class="order-link" @click="show(record.work_order_id)">{{record.order_no||'内部编号 · '+record.work_order_id.slice(0,8)}}</button>
          <template v-else-if="column.key==='recipient'">{{record.recipient_no}}　{{record.recipient_name}}<small v-if="record.role" class="recipient-role">{{record.role}}</small></template>
          <span v-else-if="column.key==='message'" :title="record.message">{{record.message}}</span>
          <FeedbackState v-else-if="column.key==='feedback'" :value="record.feedback"/>
          <ATag v-else-if="column.key==='status'" :color="record.error_code?'orange':'blue'">{{statusText(record as Notice)}}</ATag>
          <template v-else-if="column.key==='operator'">{{record.operator_name||record.operator_id}}</template>
          <div v-else class="notice-actions">
            <ActionMenu :items="[record.status==='SIMULATED'&&'card',record.orders?'summary':'orders',record.status==='SIMULATED'&&'download']"
              :loading="saving===record.notification_id" :disable-download="!!saving"
              @card="openCard(record as Notice)" @summary="expanded=record as Notice"
              @orders="show(record.work_order_id)" @download="download(record.notification_id)"/>
          </div>
        </template>
      </ATable>
      <template v-else>
        <article v-for="n in data?.items" :key="n.notification_id">
          <button v-if="n.orders" class="order-link" @click="expanded=n">{{n.merged_orders}} 张订单 · 查看汇总</button>
          <button v-else class="order-link" @click="show(n.work_order_id)">{{n.order_no||'内部编号 · '+n.work_order_id.slice(0,8)}}</button>
          <ATag color="blue">{{statusText(n)}}</ATag>
          <div class="mobile-feedback">反馈响应　<FeedbackState :value="n.feedback"/></div>
          <p>{{n.role}} {{n.recipient_no}}　{{n.recipient_name}} · {{dateText(n.confirmed_at,true)}}</p><p>{{n.message}}</p>
          <ActionMenu :items="[n.status==='SIMULATED'&&'card',n.orders?'summary':'orders',n.status==='SIMULATED'&&'download']"
              :loading="saving===n.notification_id" :disable-download="!!saving"
              @card="openCard(n as Notice)" @summary="expanded=n as Notice"
              @orders="show(n.work_order_id)" @download="download(n.notification_id)"/>
        </article>
      </template>
      <APagination v-if="data&&data.total>10" :simple="!screens.md" :show-size-changer="false" :current="data.page"
        :total="data.total" :page-size="10" @change="page=>load(page)"/>
    </section>
    <p class="notice-caption">模拟催办仅保存在本机。接收人取自确认时的{{bulk?'所选催办对象':'最终责任人'}}，未向钉钉发送消息。</p>
    <ReminderCard v-if="cardPath" :path="cardPath" @order="showFromCard" @received="refreshPage" @close="cardPath=''"/>
    <AModal centered v-if="expanded" open :footer="null" title="催办汇总 · 本机模拟" @cancel="expanded=undefined">
      <p>{{expanded.role}} {{expanded.recipient_name}}　{{expanded.recipient_no}} · {{expanded.merged_orders}} 张订单</p>
      <div class="merged-list">
        <button v-for="o in expanded.orders" :key="o.work_order_id" class="order-link" @click="show(o.work_order_id)">{{o.order_no||o.work_order_id}}</button>
      </div>
      <p style="white-space:pre-wrap;overflow-wrap:anywhere">{{expanded.message}}</p>
    </AModal>
    <ReminderDialog v-if="open" :orders="[]" @close="open=false" @recorded="reset"/>
    <OrderDetail v-if="focus" :order="focus" :snapshot="snapshot" initial="notifications" @close="focus=undefined" @refresh="focus=undefined;load()" @recorded="load()"/>
  </main>
</template>
<style scoped>
.merged-list{display:flex;flex-wrap:wrap;max-height:42vh;overflow:auto;margin-bottom:12px;gap:8px}
.merged-list button{background:#edf6fa;border-radius:5px;padding:4px 8px;overflow-wrap:anywhere}
.notice-page{padding:0 clamp(12px,1.54vw,32px) 26px}
.notice-title,.notice-filters,.notice-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.recipient-role{display:block;color:#647b91;margin-top:3px}
.mobile-feedback{padding-block:5px}
.notice-title{min-height:clamp(84px,10vh,112px);flex-wrap:wrap;padding-block:10px}
.notice-title h1{font-size:clamp(21px,1.68vw,31px);font-weight:730;margin:0}
.notice-title button,.notice-bar button{margin-left:auto}.notice-title button{height:38px}
.notice-pane{background:white;padding:22px;border-radius:15px;min-height:380px}
.notice-filters{border-bottom:1px solid #e8eff5;padding-bottom:21px}
.notice-filters .ant-input-affix-wrapper{max-width:340px}.notice-filters .ant-select{min-width:145px}
.notice-bar{margin:18px 0 16px}.notice-bar h2{margin:0;font-size:18px;font-weight:660}
.notice-bar b{border-radius:6px;padding:1px 9px;background:#eaf6f7;color:#087b89}
.notice-pane :deep(.ant-table-thead th.ant-table-cell){background:#f3f7fb;color:#34516d}
.order-link{color:#066aaa;font-weight:550;text-align:left}
.notice-actions{display:flex;justify-content:center}
.notice-caption{margin:14px 3px;color:#627d93;font-size:13px}
.notice-pane .ant-pagination{text-align:right;margin-top:20px}
.notice-pane article{border-top:1px solid #e9f0f5;padding:13px 0;line-height:1.7;overflow-wrap:anywhere}
.notice-pane article p{margin:4px 0;color:#435e78}.notice-pane article .ant-tag{margin-left:12px}
@media(max-width:660px){.notice-pane{padding:14px}.notice-title{gap:6px}.notice-title button{padding:0 10px}.notice-filters .ant-select{min-width:114px}}
</style>

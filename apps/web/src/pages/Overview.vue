<script setup lang="ts">
import ActionMenu from '../components/ActionMenu.vue'
import SerialNumbers from '../components/SerialNumbers.vue'
import {computed,onMounted,ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import BulkOverview from '../components/BulkOverview.vue'
import AssistantDigest from '../components/AssistantDigest.vue'
import {query,type Models,getOrders,orderName,shown,sourceName,dateText,type Order} from '../api/orders'
import ReminderDialog from '../components/ReminderDialog.vue'
import ReminderPicker from '../components/ReminderPicker.vue'
import OrderTrend from '../components/OrderTrend.vue'
import OrderDetail from '../components/OrderDetail.vue'
import {
  Button as AButton,Card as ACard, Tabs as ATabs,TabPane as ATabPane,Table as ATable, Tooltip as ATooltip,
  Alert as AAlert,Spin as ASpin, Empty as AEmpty,Checkbox as ACheckbox,Tag as ATag
} from 'ant-design-vue'
import {
  CalendarOutlined,ReloadOutlined,FileTextOutlined,HourglassOutlined,SyncOutlined,
  CheckCircleOutlined,ArrowRightOutlined,SendOutlined,ApartmentOutlined,TeamOutlined,EnvironmentOutlined
} from '@ant-design/icons-vue'
import {overview,request,type Overview} from '../api/client'
import {useCatalog} from '../api/catalog'
import OverviewDetails from '../components/OverviewDetails.vue'

const router=useRouter()
const bulk=useRoute().query.category==='BULK'
const bulkData=ref<Models['BulkPage']>()
const lastBatch=computed(()=>bulk?bulkData.value?.last_imported_at:data.value?.last_imported_at)
const recent=ref<Order[]>([])
const focus=ref<Order>()
const reminding=ref<Order[]>()
const pickerKey=ref(0)
const data=ref<Overview>()
const catalog=useCatalog()
const busy=ref(false)
const error=ref('')
const tab=ref('reminders')
const imports=ref<Models['OrderFileReceipt'][]>([])
const historyError=ref(''),historyBusy=ref(false)
const historyColumns=[
  {title:'工单分类',key:'category',width:125},{title:'文件名称',dataIndex:'file_name',ellipsis:true},
  {title:'原始行',dataIndex:'row_count',width:100},{title:'归组数量',dataIndex:'group_count',width:105},
  {title:'操作人',dataIndex:'operator',width:106},{title:'导入时间',key:'committed_at',width:200}
]
async function recentImports(){
  if(historyBusy.value)return
  historyBusy.value=true
  historyError.value=''
  try{imports.value=(await request<Models['OrderFileHistory']>('/order-files/history')).items.slice(0,3)}
  catch(e){historyError.value=(e as Error).message}
  finally{historyBusy.value=false}
}
watch(tab,current=>{if(current==='history')void recentImports()})
const details=ref(false)
const time=(stamp:string)=>{
  const d=new Date(stamp)
  const pad=(v:number)=>String(v).padStart(2,'0')
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())
}
const greeting=computed(()=>{
  const hour=new Date(data.value?.period_until??Date.now()).getHours()
  if(hour<6||hour>=18)return '晚上好'
  if(hour<12)return '上午好'
  if(hour<14)return '中午好'
  return '下午好'
})
// View labels only. No conversion from source codes to unconfirmed business statuses.
const unconfirmed=[
  ['在途工单总数','total',FileTextOutlined],
  ['待跟进工单','todo',HourglassOutlined],
  ['处理中工单','running',SyncOutlined],
  ['已完成工单','done',CheckCircleOutlined]
] as const
const metrics=computed(()=>data.value?.total?[
  ['在途工单总数','total',FileTextOutlined],['环节记录数','todo',ApartmentOutlined],
  ['覆盖区县','running',EnvironmentOutlined],['最终责任人','done',TeamOutlined]
] as const:unconfirmed)
const figures=computed<Record<string,string>>(()=>{
  const d=data.value
  if(!d?.total)return {total:'0',todo:'—',running:'—',done:'—'}
  return {total:d.total.toLocaleString(),todo:d.by_stage.reduce((sum,b)=>sum+b.record_count,0).toLocaleString(),
    running:d.district_count.toLocaleString(),done:d.employee_count.toLocaleString()}
})
const colors=['#0ba89e','#328ed0','#edac56','#9daec0']
const rawStatus=computed(()=>{
  const d=data.value
  if(!d?.total)return []
  const parts=d.by_status.slice(0,4).map(row=>({label:row.value||'未填写',count:row.count}))
  if(d.by_status.length>4)parts[3]={label:'其余原码',count:d.by_status.slice(3).reduce((sum,r)=>sum+r.count,0)}
  let offset=0
  return parts.map(({label,count},i)=>{
    const start=offset
    offset+=count/d.total*100
    return {label,count,color:colors[i],share:(count/d.total*100).toFixed(1)+'%',segment:colors[i]+' '+start+'% '+offset+'%'}
  })
})
const donutStyle=computed(()=>rawStatus.value.length?{background:'radial-gradient(closest-side,white 69%,transparent 70%),conic-gradient('+rawStatus.value.map(r=>r.segment).join(',')+')',border:'none'}:{})
function viewOrders(district?:string|null){
  void router.push({path:'/work-orders',query:{snapshot:data.value?.snapshot,...(district?{district}:{})}})
}
const recentColumns=[
  {title:'订单号',key:'order_no',width:168},{title:'工单流水号',key:'serial_no',width:155},
  {title:'区县',key:'district',width:104},{title:'工单类型',key:'work_order_type',width:104},
  {title:'最近环节',key:'stage_name',width:116},{title:'状态原码 / 说明',key:'status',width:158},
  {title:'最终责任人',key:'owner',width:157},{title:'受理时间',key:'accepted',width:165},
  {title:'数据来源',key:'source',width:102},{title:'操作',key:'action',width:104,align:'center' as const,fixed:'right' as const}
]
const legend=[['处理中','running'],['已完成','total'],['待跟进','todo'],['其他','other']]
const days=computed(()=>{
  if(!data.value)return []
  const anchor=new Date(data.value.last_imported_at??data.value.period_until)
  return Array.from({length:7},(_,i)=>{
    const date=new Date(anchor)
    date.setDate(date.getDate()+i-6)
    return time(date.toISOString()).slice(5,10)
  })
})
const districts=computed(()=>data.value?.by_district.filter(row=>row.value?.trim()).slice(0,5)??[])
const workColumns=[
  {title:'',key:'check',width:'3.1%'},
  {title:'订单号',dataIndex:'order_no',width:'12.4%'},
  {title:'工单流水号',dataIndex:'serial_no',width:'11%'},
  {title:'区县',dataIndex:'district',width:'6.6%'},
  {title:'工单类型',dataIndex:'work_order_type',width:'7.9%'},
  {title:'最近环节',dataIndex:'stage_name',width:'8.3%'},
  {title:'当前状态',dataIndex:'status',width:'8.3%'},
  {title:'最终责任人',dataIndex:'owner_name',width:'9.4%'},
  {title:'受理时间',dataIndex:'accepted_at',width:'12.1%'},
  {title:'在途时长',dataIndex:'duration',width:'9.7%'},
  {title:'操作',key:'actions'}
]
const analysisRevision=ref(0)
async function refresh(reload=false){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{
    const [summary]=await Promise.all([overview(),reload?catalog.load():undefined])
    if(bulk)bulkData.value=await query<Models['BulkPage']>('/bulk-orders',{view:'ORDERS',page_size:4})
    const orders=!bulk&&summary.total?await getOrders({snapshot:summary.snapshot,page_size:3}):null
    if(!data.value&&orders?.total)tab.value='latest'
    recent.value=orders?.items||[]
    data.value=summary
    analysisRevision.value++
    if(reload&&tab.value==='history')await recentImports()
    focus.value=undefined
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
onMounted(()=>refresh())
</script>

<template>
  <main class="overview" :aria-busy="busy">
    <div class="overview-top">
      <div>
        <h1 aria-label="工单总览">{{greeting}}，管理员</h1>
        <p v-if="bulk">按订单号统计，点击订单查看全部节点与处理人。</p>
        <p v-else>公众工单按订单号统计，同一订单可有多个流水号。<template v-if="data?.synthetic_count">含 {{data.synthetic_count}} 张虚拟工单。</template></p>
      </div>
      <nav class="category-switch" aria-label="工单分类">
        <RouterLink to="/overview" :class="{current:!bulk}">公众工单 <b>{{data?.total??'—'}}</b> 张</RouterLink>
        <RouterLink to="/overview?category=BULK" :class="{current:bulk}">大宗工单 <b>{{data?.bulk_order_count??'—'}}</b> 张</RouterLink>
      </nav>
      <div class="data-time"><CalendarOutlined/>数据截至<span>{{lastBatch?time(lastBatch):'暂无导入记录'}}</span></div>
      <AButton class="refresh" aria-label="刷新" title="刷新总览" :loading="busy" @click="refresh(true)">
        <template #icon><ReloadOutlined/></template>
      </AButton>
    </div>
    <AssistantDigest v-if="data&&!error" :key="analysisRevision" :category="bulk?'BULK':'SINGLE'"
      :snapshot="bulk?bulkData!.snapshot:data.snapshot" :total="bulk?bulkData!.total:data.total"
      :as-of="data.period_until" :last-import="lastBatch" @refresh="refresh(true)"
      @view="query=>router.push({path:'/work-orders',query})"/>
    <AAlert v-if="error" type="error" :message="error" show-icon><template #action><AButton @click="refresh(true)">重试</AButton></template></AAlert>
    <BulkOverview v-else-if="bulk&&bulkData" :page="bulkData" @refresh="refresh()"/>
    <template v-else-if="data">
      <section class="metric-row" aria-label="工单指标">
        <ATooltip v-for="[name,id,icon] in metrics" :key="id"
          :title="data.total?name:id==='total'?'本机工单主记录数，暂无昨日对比数据':'业务状态映射及日统计口径待确认'">
          <ACard :bordered="false" class="metric" :class="id">
            <div class="metric-art"><component :is="icon"/></div>
            <div class="metric-text"><span>{{name}}</span><b>{{figures[id]}}</b></div>
            <div v-if="!data.total" class="delta"><strong>—</strong><span>较昨日</span></div>
          </ACard>
        </ATooltip>
      </section>

      <div class="analysis">
        <ACard :bordered="false" class="status-panel">
          <h2>工单状态分布</h2>
          <div class="status-body">
            <div class="donut" :style="donutStyle" aria-label="工单总数">
              <b>{{data.total.toLocaleString()}}</b><span>总工单</span>
            </div>
            <div v-if="rawStatus.length" class="key-list raw-list">
              <div v-for="item of rawStatus" :key="item.label">
                <i :style="{background:item.color}"/><em :title="item.label">{{item.label}}</em><span>{{item.share}}</span><b>{{item.count}}</b>
              </div>
            </div>
            <ATooltip v-else title="状态映射待确认。原始状态可在“查看全部”中查阅。">
              <div class="key-list">
                <div v-for="[label,color] in legend" :key="color" :class="color">
                  <i/>{{label}}<span>—</span><b>—</b>
                </div>
              </div>
            </ATooltip>
          </div>
        </ACard>
        <ACard :bordered="false" class="trend-panel">
          <div class="panel-title"><h2>近 7 日工单趋势</h2>
            <div class="trend-legend"><span class="total"><i/>新增工单</span><span class="running"><i/>{{data.total?'变更工单':'完成工单'}}</span></div>
          </div>
          <OrderTrend v-if="data.total&&data.daily_activity?.length" :rows="data.daily_activity"/>
          <div v-else class="chart-area" role="img" aria-label="近七日暂无可用趋势数据">
            <div class="grid-rules"><i v-for="i in 6" :key="i"/></div>
            <span class="chart-note">暂无趋势数据</span>
            <div class="chart-dates"><span v-for="date in days" :key="date">{{date}}</span></div>
          </div>
        </ACard>
        <ACard :bordered="false" class="rank-panel">
          <div class="panel-title">
            <h2>区县工单分布（Top 5）</h2>
            <AButton type="link" class="more" aria-label="查看全部" @click="details=true">查看全部<ArrowRightOutlined/></AButton>
          </div>
          <div v-if="districts.length" class="ranking">
            <button v-for="item in districts" :key="String(item.value)" class="rank-line" @click="viewOrders(item.value)">
              <span :title="item.value??''">{{item.value}}</span>
              <div><i :style="{width:100*item.count/districts[0].count+'%'}"/></div>
              <b>{{item.count.toLocaleString()}}</b>
            </button>
          </div>
          <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无区县工单记录"/>
        </ACard>
      </div>

      <ACard :bordered="false" class="worklist">
        <ATabs v-model:active-key="tab" :animated="false">
          <ATabPane v-if="data.total" key="latest" tab="最新工单">
            <ATable class="recent-orders" size="small" row-key="work_order_id" :columns="recentColumns" :data-source="recent"
              :scroll="{x:1290}" table-layout="fixed" :pagination="false">
              <template #bodyCell="{column,record}">
                <button v-if="column.key==='order_no'" :title="orderName(record as Order)" @click="focus=record as Order">{{orderName(record as Order)}}</button>
                <SerialNumbers v-else-if="column.key==='serial_no'" :order="record as Order"/>
                <span v-else-if="column.key==='stage_name'" class="recent-stage" :title="shown(record as Order,'stage_name')">{{shown(record as Order,'stage_name')}}</span>
                <template v-else-if="column.key==='status'"><span class="code-pill">{{shown(record as Order,'status_code')}}</span> {{shown(record as Order,'status_text')}}</template>
                <template v-else-if="column.key==='owner'">{{record.owner.owner_no}}　{{record.owner.owner_name}}</template>
                <template v-else-if="column.key==='accepted'">{{dateText(record.fields.accepted_at)}}</template>
                <template v-else-if="column.key==='source'">{{sourceName(record as Order)}}</template>
                <ActionMenu v-else-if="column.key==='action'" class="recent-actions"
                  @detail="focus=record as Order" @remind="reminding=[record as Order]"/>
                <template v-else>{{record.fields[String(column.key)]||'—'}}</template>
              </template>
            </ATable>
          </ATabPane>
          <ATabPane key="reminders">
            <template #tab><template v-if="data.total">工单催办</template><template v-else>待催办工单 <span class="reminder-count">({{data.pending_reminders??'—'}})</span></template></template>
            <ReminderPicker v-if="data.total&&tab==='reminders'" :key="pickerKey" @choose="rows=>reminding=rows"/>
            <div v-else-if="!data.total" class="worklist-scroll">
              <ATable class="order-table" :columns="workColumns" :data-source="[]" :pagination="false" table-layout="fixed" size="small">
                <template #headerCell="{ column }"><ACheckbox v-if="column.key==='check'" disabled aria-label="选择全部工单"/></template>
                <template #emptyText>
                  <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无工单数据"/>
                </template>
              </ATable>
            </div>
          </ATabPane>
          <ATabPane key="history" tab="最近导入记录">
            <AAlert v-if="historyError" show-icon type="error" :message="historyError"/>
            <ATable v-else-if="imports.length" size="small" class="recent-orders import-history" :columns="historyColumns"
              :data-source="imports" row-key="batch_id" :pagination="false" :scroll="{x:890}" :loading="historyBusy">
              <template #bodyCell="{column,record}">
                <ATag v-if="column.key==='category'" :color="record.category==='BULK'?'geekblue':'cyan'">{{record.category==='BULK'?'大宗工单':'公众工单'}}</ATag>
                <template v-else-if="column.key==='committed_at'">{{dateText(record.committed_at,true)}}</template>
              </template>
            </ATable>
            <div class="last-batch" v-else-if="historyBusy"><ASpin/></div>
            <div class="last-batch" v-else-if="data.last_imported_at">公众工单　{{data.synthetic_count?'最近批次（含虚拟数据）':'最近成功导入'}}　{{time(data.last_imported_at)}}</div>
            <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无导入记录"/>
          </ATabPane>
          <template #rightExtra>
            <template v-if="tab==='latest'">
              <AButton class="all-orders" type="link" @click="viewOrders()">全部工单 <ArrowRightOutlined/></AButton>
              <AButton class="batch" aria-label="批量催办" @click="reminding=[]"><template #icon><SendOutlined/></template>批量催办</AButton>
            </template>
            <AButton v-else-if="tab==='reminders'&&data.total" type="link" @click="router.push('/reminders')">查看催办记录 <ArrowRightOutlined/></AButton>
            <ATooltip v-else-if="tab==='reminders'" title="暂无可选工单">
              <span tabindex="0"><AButton class="batch" disabled aria-label="批量催办，暂无可选工单"><template #icon><SendOutlined/></template>批量催办</AButton></span>
            </ATooltip>
          </template>
        </ATabs>
      </ACard>
      <ReminderDialog v-if="reminding" :orders="reminding" @close="reminding=undefined" @recorded="pickerKey++"/>
      <OrderDetail v-if="focus" :order="focus" :snapshot="data.snapshot" @close="focus=undefined" @refresh="refresh()"/>
      <OverviewDetails v-model:open="details" :data="data"/>
    </template>
    <div v-else class="loading"><ASpin/></div>
  </main>
</template>
<style scoped>
.category-switch{background:#edf3f8;padding:4px;display:flex;gap:3px;border-radius:10px;margin-right:calc(10 * var(--u));white-space:nowrap}
.category-switch a{color:#516d86;padding:7px 14px;font-size:clamp(13px,.9vw,16px);font-weight:500;border-radius:7px}
.category-switch .current{background:white;box-shadow:0 1px 5px #21486814;color:#007486;font-weight:650}
.category-switch b{margin-left:5px;font-variant-numeric:tabular-nums}
@media(max-width:1210px){.overview-top p{display:none}.category-switch a{padding-inline:9px}}
@media(max-width:940px){.overview-top .data-time{display:none}}
@media(max-width:700px){
  .overview-top{height:128px;align-items:flex-start;padding-top:16px}
  .overview-top .category-switch{position:absolute;bottom:14px;left:2px;right:2px;margin:0}
  .category-switch a{flex:1;text-align:center;padding:7px 3px}
}
.rank-line{width:100%;text-align:left;color:#123456}
.rank-line:hover{color:#007987}
.raw-list{min-width:0}
.raw-list em{font-style:normal;overflow:hidden;text-overflow:ellipsis}
.raw-list b{min-width:calc(31 * var(--u));color:#294763}
.raw-list span{font-size:.93em;color:#506a82}
.recent-orders :deep(.ant-table-cell){white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:#193855}
.recent-orders :deep(.ant-table-thead th.ant-table-cell){background:#f3f7fa;height:calc(47 * var(--v));font-weight:600;color:#34506a}
.recent-orders :deep(.ant-table-row td.ant-table-cell){height:calc(53 * var(--v));font-size:clamp(13px,calc(15.5 * var(--u)),17px)}
.recent-orders button{color:#006ea4;font-weight:550}
.recent-orders button:hover{text-decoration:underline}
.code-pill{color:#216487;background:#eef7fb;font-size:.9em;padding:2px 6px;border-radius:5px}
.worklist .batch:not(:disabled){color:#007986;border-color:#47a5ae;height:calc(38 * var(--v));min-height:32px;padding-inline:16px;font-size:var(--font)}
.all-orders{padding:0;margin-right:22px;font-size:var(--font);font-weight:550}
</style>

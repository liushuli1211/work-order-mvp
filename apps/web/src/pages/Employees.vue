<script setup lang="ts">
import EmployeeFollowUp from '../components/EmployeeFollowUp.vue'
import {useAssistant} from '../api/assistant'
import EmployeeTiming from '../components/EmployeeTiming.vue'
import PageIcon from '../components/PageIcon.vue'
import AssistantDigest from '../components/AssistantDigest.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {computed,nextTick,ref,watch} from 'vue'
import {
  Button as AButton,Table as ATable,Pagination as APagination,Tag as ATag,Input as AInput,Select as ASelect,Avatar as AAvatar,
  Alert as AAlert,Spin as ASpin,Segmented as ASegmented,Tooltip as ATooltip,Empty as AEmpty,Grid,type TableColumnsType
} from 'ant-design-vue'
import {TeamOutlined,CalendarOutlined,ClockCircleOutlined,CheckCircleOutlined,HourglassOutlined,ReloadOutlined,SearchOutlined,SendOutlined,ArrowRightOutlined,ArrowUpOutlined,
  LeftOutlined,FileTextOutlined,FileAddOutlined,SyncOutlined,SwapOutlined,BarChartOutlined,InfoCircleOutlined} from '@ant-design/icons-vue'
import ReminderDialog from '../components/ReminderDialog.vue'
import {dateText} from '../api/orders'
import {elapsed,periods,useEmployees,type Employee} from './employees'

const {source,timing,filters,input,data,busy,error,focused,reminder,chosen,current,span,load,apply,reset,drill,remind,goBack,analysisFilters}=useEmployees()
const {reminderRevision}=useAssistant()
watch(reminderRevision,()=>load(data.value?.page,'page'))
const screens=Grid.useBreakpoint(),detail=ref<HTMLElement>(),list=ref<HTMLElement>()
const options=(values?:string[])=>values?.map(value=>({value,label:value}))??[]
const cards=computed(()=>{
  const d=data.value
  if(!d)return []
  if(timing.value){
    const t=d.timing
    return [
      {label:'催办消息',value:t.messages,icon:SendOutlined},
      {label:'待确认消息',value:t.messages-t.received,icon:HourglassOutlined},
      {label:'平均确认用时',value:elapsed(t.avg_receipt_ms),icon:CheckCircleOutlined},
      {label:'已催工单',value:t.orders,icon:FileTextOutlined},
      {label:'尚未更新',value:t.orders-t.updated,icon:SyncOutlined},
      {label:'平均更新用时',value:elapsed(t.avg_update_ms),icon:ClockCircleOutlined}
    ]
  }
  const s=d.summary
  return [
    {label:'最终责任人',value:d.total,icon:TeamOutlined},
    {label:'负责工单',value:s.total,icon:FileTextOutlined},
    {label:'人均工单',value:d.total?(s.total/d.total).toFixed(1):'—',icon:BarChartOutlined},
    {label:span.value+'新增',value:s.new_orders,icon:FileAddOutlined},
    {label:span.value+'变更',value:s.changed_orders,icon:SyncOutlined},
    {label:'状态变化',value:s.status_changed_orders,icon:SwapOutlined}
  ]
})
const columns:TableColumnsType<Employee>=[
  {title:'姓名 / 工号',key:'person',width:146},{title:'涉及区县',key:'districts',width:120},
  {title:'状态分布',key:'statuses'},
  {title:'工单量',key:'total',align:'right',width:70},{title:'新增',key:'new_orders',align:'right',width:60},
  {title:'变更',key:'changed_orders',align:'right',width:60},{title:'最近变化时间',key:'last_changed_at',width:146,align:'center'},
  {title:'操作',key:'actions',width:104,align:'center',fixed:'right'}
]
const timingColumns:TableColumnsType<Employee>=[
  columns[0],
  {title:'催办消息',key:'messages',width:88,align:'right'},
  {title:'待确认',key:'pending',width:80,align:'right'},
  {title:'平均确认用时',key:'receipt',align:'center'},
  {title:'已更新 / 已催',key:'updated',width:122,align:'center'},
  {title:'平均更新用时',key:'update',align:'center'},
  columns[columns.length-1]
]
const modes=[{label:'工单分布',value:'orders'},{label:'催办时效',value:'timing'}]
const help=computed(()=>timing.value?
  '仅统计所选期间对当前责任关系发起的有效模拟催办。同一人一条合并消息计一次确认，每张工单从期间内首次催办计到首次状态或环节变化。待确认和未更新项不计入均值。':
  '按当前最终责任人统计，工单去重。新增、变更及状态变化按所选期间内涉及的工单计数。最近变化时间取名下工单最后一次字段变化。')
const colors=['#0aa59e','#478ed0','#e2aa59','#899ab7','#847ab6','#53aece','#829f73']
const bars=computed(()=>{
  const keys=new Map(data.value?.available_statuses.map((code,i)=>[code,i]))
  return new Map(data.value?.items.map(person=>{
    const segments=person.by_status.map(b=>{
      const index=b.value===null?keys.size:keys.get(b.value)??keys.size
      return {...b,index,share:b.count/person.total*100,color:b.value===null?'#a6b3c2':colors[index%colors.length]}
    }).sort((a,b)=>a.index-b.index)
    return [person.employee_id,{segments,label:segments.map(s=>(s.value??'未填写')+' '+s.count+' 张').join('、')}]
  }))
})
const statuses=computed(()=>current.value?bars.value.get(current.value.employee_id)?.segments:[])
function refreshStaff(){
  reminder.value=undefined
  void load(1,'refresh')
}
function choose(row:Employee){
  focused.value=row.employee_id
  if(!window.matchMedia('(min-width: 1280px)').matches)detail.value?.scrollIntoView({block:'start'})
}
const warning=computed(()=>data.value?.follow_up.items.find(row=>row.employee_id===focused.value))
const timingNote=computed(()=>{
  const t=current.value?.timing
  if(!t?.messages)return (span.value??'本期')+'暂无记录'
  return [t.avg_receipt_ms!==null?'确认 '+elapsed(t.avg_receipt_ms):(t.messages-t.received)+' 条待确认',
    t.avg_update_ms!==null?'更新 '+elapsed(t.avg_update_ms):(t.orders-t.updated)+' 张未更新'].join(' · ')
})
async function weeklyPerson(id:string){
  if(busy.value)return
  input.value=''
  filters.value={...filters.value,employee_id:id,search:undefined,span:7}
  timing.value=true;focused.value=id
  await load()
  await nextTick()
  if(current.value)choose(current.value)
}
function distribution(row:Employee){
  timing.value=false
  choose(row)
}
function statusOrders(code:string|null){
  if(current.value)drill(current.value,{summary_status:'1',...(code===null?{missing:'status_code'}:{status_code:code})})
}
function stageOrders(name:string|null){
  if(current.value)drill(current.value,{stage_only:'1',...(name===null?{missing:'stage_name'}:{stage_name:name})})
}
function rowClass(row:Employee){return row.employee_id===focused.value?'staff-active':''}
function nextPage(n:number){
  void load(n,'page')
  if(!screens.value.md)list.value?.scrollIntoView({block:'start'})
}
</script>
<template>
  <main class="staff-page">
    <header class="staff-heading">
      <AButton v-if="source" type="text" :aria-label="source==='/districts'?'返回区域分析':'返回工单管理'" @click="goBack"><LeftOutlined/></AButton>
      <h1><PageIcon name="employees"/>责任人分析</h1>
      <ATag :bordered="false">公众工单{{data?.summary.synthetic_count?' · 含虚拟数据':''}}</ATag>
      <div class="staff-time" v-if="data?.last_imported_at"><CalendarOutlined/>最近导入　{{dateText(data.last_imported_at)}}</div>
      <AssistantDigest v-if="data&&current&&!busy" category="SINGLE" :snapshot="data.snapshot" :total="current.total"
        :label="current.name+' · '+current.employee_no" :params="analysisFilters" :last-import="data.last_imported_at"
        :period="span+'筛选范围内共新增 '+current.new_orders+' 张，变更 '+current.changed_orders+' 张。'"
        @refresh="refreshStaff" @view="p=>current&&drill(current,p)"/>
      <AButton class="staff-refresh" aria-label="刷新责任人分析" :loading="busy" @click="load(1,'refresh')"><template #icon><ReloadOutlined/></template></AButton>
    </header>
    <section class="staff-panel staff-filter" aria-label="员工筛选">
      <form @submit.prevent="apply()">
        <ASegmented :value="filters.span" :disabled="busy" :options="periods" @change="v=>apply({span:Number(v)})"/>
        <AInput v-model:value="input" class="staff-keyword" aria-label="员工姓名或工号" placeholder="搜索员工姓名或工号"
          :maxlength="128" :disabled="busy" allow-clear @change="e=>{if(!e.target.value&&filters.search)apply({search:undefined})}">
          <template #prefix><SearchOutlined/></template>
        </AInput>
        <ASelect aria-label="区县" class="staff-district" :value="filters.district" placeholder="全部区县" show-search allow-clear
          :options="options(data?.available_districts)" :disabled="busy" @change="v=>apply({district:v?String(v):undefined,district_empty:undefined})"/>
        <ASelect aria-label="状态原码" class="staff-status" :value="filters.status_code" placeholder="全部状态原码" show-search allow-clear
          :options="options(data?.available_statuses)" :disabled="busy" @change="v=>apply({status_code:v?String(v):undefined})"/>
        <AButton html-type="submit" type="primary" :loading="busy" aria-label="查询员工">查询</AButton>
        <AButton :disabled="busy" @click="reset">重置</AButton>
      </form>
      <div v-if="filters.employee_id||filters.channel_dept||filters.channel_grid||filters.district_empty" class="staff-conditions">
        <ATag v-if="filters.employee_id" color="cyan" closable @close="apply({employee_id:undefined})">指定责任人 · {{current?.name||'已筛选'}}</ATag>
        <ATag v-if="filters.district_empty" closable @close="apply({district_empty:undefined})">区县未填写</ATag>
        <ATag v-if="filters.channel_dept" closable @close="apply({channel_dept:undefined})">{{filters.channel_dept}}</ATag>
        <ATag v-if="filters.channel_grid" closable @close="apply({channel_grid:undefined})">{{filters.channel_grid}}</ATag>
      </div>
    </section>
    <AAlert v-if="error" type="warning" show-icon :message="error">
      <template #action><AButton @click="load(1,'refresh')">刷新数据</AButton></template>
    </AAlert>
    <ASpin v-else :spinning="busy">
      <div v-if="!data" class="staff-empty"/>
      <template v-else>
        <section class="staff-panel staff-kpis" :class="{'time-kpis':timing}" :aria-label="timing?'催办时效汇总':'责任人汇总'">
          <div v-for="card in cards" :key="card.label"><i><component :is="card.icon"/></i>
            <div><span>{{card.label}}</span><b>{{card.value.toLocaleString()}}</b></div>
          </div>
        </section>
        <EmployeeFollowUp v-if="data.items.length" :stats="data.follow_up" :active="focused" @choose="weeklyPerson"/>
        <div v-if="data.items.length" class="staff-grid">
          <section ref="list" class="staff-panel staff-list" aria-label="责任人明细">
            <div class="staff-section">
              <h2>责任人明细</h2><span>{{data.total}} 人</span>
              <ASegmented class="staff-modes" size="small" :value="timing?'timing':'orders'" :options="modes" @change="v=>timing=v==='timing'"/>
              <ATooltip :title="help">
                <button class="staff-help"><InfoCircleOutlined/>统计口径</button>
              </ATooltip>
            </div>
            <ATable v-if="screens.md" class="staff-table" size="middle" :pagination="false" :columns="timing?timingColumns:columns" :data-source="data.items"
              :row-class-name="rowClass" row-key="employee_id" table-layout="fixed" :scroll="{x:785}">
              <template #bodyCell="{column,record}">
                <button v-if="column.key==='person'" class="staff-person" :aria-label="'查看'+record.name+' '+record.employee_no+(timing?'催办时效':'分布')"
                  :aria-pressed="record.employee_id===focused" @click="choose(record as Employee)">
                  <AAvatar :size="34">{{record.name.slice(0,1)}}</AAvatar>
                  <span><strong :title="record.name">{{record.name}}</strong><small :title="record.employee_no">{{record.employee_no}}</small></span>
                </button>
                <button v-else-if="column.key==='messages'" :class="record.timing.messages?'staff-total':'staff-zero'" @click="choose(record as Employee)">{{record.timing.messages||'未催办'}}</button>
                <span v-else-if="column.key==='pending'" :class="record.timing.messages>record.timing.received?'staff-wait':'staff-zero'">{{record.timing.messages?record.timing.messages-record.timing.received:'—'}}</span>
                <span v-else-if="column.key==='receipt'" class="staff-duration">{{elapsed(record.timing.avg_receipt_ms)}}</span>
                <button v-else-if="column.key==='updated'" class="staff-ratio" @click="choose(record as Employee)">
                  <template v-if="record.timing.orders"><b>{{record.timing.updated}}</b> / {{record.timing.orders}}</template><span v-else>—</span>
                </button>
                <span v-else-if="column.key==='update'" class="staff-duration">{{elapsed(record.timing.avg_update_ms)}}</span>
                <ATooltip v-else-if="column.key==='districts'" :title="record.districts.join('、')||'区县未填写'">
                  <button class="staff-areas" @click="choose(record as Employee)">
                    <span>{{record.districts[0]||'未填写'}}</span><small v-if="record.districts.length>1">+{{record.districts.length-1}}</small>
                  </button>
                </ATooltip>
                <ATooltip v-else-if="column.key==='statuses'" :title="bars.get(record.employee_id)?.label">
                  <button class="staff-mini" :aria-label="record.name+'的状态分布，'+bars.get(record.employee_id)?.label" @click="choose(record as Employee)">
                    <span class="staff-stack"><i v-for="s in bars.get(record.employee_id)?.segments" :key="s.index" :style="{background:s.color,width:s.share+'%'}"/></span>
                  </button>
                </ATooltip>
                <button v-else-if="column.key==='total'" class="staff-total" @click="drill(record as Employee)">{{record.total}}</button>
                <span v-else-if="column.key==='last_changed_at'" class="staff-stamp">{{dateText(record.last_changed_at)}}</span>
                <ActionMenu v-else-if="column.key==='actions'" class="staff-actions" :items="['distribution','orders','remindAll']"
                  @distribution="distribution(record as Employee)" @orders="drill(record as Employee)" @remind-all="remind(record as Employee,true)"/>
                <button v-else-if="record[String(column.key)]" class="staff-count" @click="drill(record as Employee,{event:column.key==='new_orders'?'NEW':'CHANGED'})">{{record[String(column.key)]}}</button>
                <span v-else class="staff-zero">0</span>
              </template>
            </ATable>
            <div v-else class="staff-mobile">
              <article v-for="row in data.items" :key="row.employee_id" :class="rowClass(row)">
                <div><button class="staff-person" @click="choose(row)"><AAvatar :size="28">{{row.name.slice(0,1)}}</AAvatar>
                  <strong>{{row.name}}</strong><small>{{row.employee_no}}</small></button>
                  <ActionMenu :items="['distribution','orders','remindAll']" @distribution="distribution(row)" @orders="drill(row)" @remind-all="remind(row,true)"/>
                </div>
                <template v-if="timing">
                  <div><span>催办 {{row.timing.messages}} 条 · 待确认 {{row.timing.messages-row.timing.received}} 条</span>
                    <span>已更新 {{row.timing.updated}} / {{row.timing.orders}} 张</span></div>
                  <div><span>平均确认 {{elapsed(row.timing.avg_receipt_ms)}}</span>
                    <span>平均更新 {{elapsed(row.timing.avg_update_ms)}}</span>
                    <button @click="choose(row)">看时效 <ArrowRightOutlined/></button></div>
                </template>
                <template v-else>
                <div><button class="staff-total" @click="drill(row)">{{row.total}} 张工单</button>
                  <button @click="choose(row)">涉及 {{row.districts.length}} 区县</button>
                  <button @click="drill(row,{event:'NEW'})">新增 {{row.new_orders}}</button>
                  <button @click="drill(row,{event:'CHANGED'})">变更 {{row.changed_orders}}</button>
                </div>
                <div><span>最近变化　{{dateText(row.last_changed_at)}}</span>
                  <button @click="choose(row)">看分布 <ArrowRightOutlined/></button></div>
                </template>
              </article>
            </div>
            <div class="staff-pager">
              <span>共 {{data.total}} 名责任人</span>
              <APagination size="small" :current="data.page" :total="data.total" :page-size="data.page_size" :disabled="busy"
                :show-size-changer="false" :simple="!screens.md" @change="nextPage"/>
            </div>
          </section>
          <section ref="detail" v-if="current" class="staff-panel staff-detail" :aria-label="timing?'责任人催办时效':'责任人分布'">
            <div class="staff-profile">
              <AAvatar :size="40">{{current.name.slice(0,1)}}</AAvatar>
              <div><h2>{{current.name}}</h2><span>工号 {{current.employee_no}}</span></div>
              <button class="staff-clock" @click="timing=!timing" :aria-pressed="timing">
                <b><ClockCircleOutlined/> {{timing?'工单分布':'催办时效'}}</b>
                <span v-if="!timing">{{timingNote}}</span>
                <em v-if="warning">近 7 天建议跟进</em>
                <ArrowRightOutlined/>
              </button>
              <button class="staff-all" @click="drill(current)">{{current.total}} 张工单 <ArrowRightOutlined/></button>
            </div>
            <aside v-if="warning" class="staff-remark">近 7 天{{warning.slower_update?'催后更新偏慢，建议沟通办理卡点并核对数据更新时间。':warning.slower_receipt?'确认偏慢，建议沟通消息接收和工作安排。':'有消息待确认满 1 小时，建议核对是否触达。'}}</aside>
            <EmployeeTiming v-if="timing" :person="current" :period="span||'当前期间'" @order="number=>current&&drill(current,{order_no:number})"/>
            <template v-else>
            <div class="staff-subhead"><h3>涉及区县</h3><span>{{current.districts.length}} 个区县</span></div>
            <div class="staff-tags">
              <button v-for="district in current.districts" :key="district" @click="drill(current,{district})">{{district}}</button>
              <span v-if="!current.districts.length">区县未填写</span>
            </div>
            <div class="staff-subhead"><h3>状态原码分布</h3><span>工单数 / 占比</span></div>
            <div class="staff-stack" aria-hidden="true">
              <i v-for="(s,i) in statuses" :key="i" :style="{background:s.color,width:s.share+'%'}"/>
            </div>
            <div class="staff-legend">
              <button v-for="(s,i) in statuses" :key="i" :title="s.value??'未填写'" @click="statusOrders(s.value)">
                <i :style="{background:s.color}"/><span>{{s.value??'未填写'}}</span><b>{{s.count}}</b><small>{{s.share.toFixed(1)}}%</small>
              </button>
            </div>
            <div class="staff-subhead"><h3>环节分布</h3>
              <ATooltip title="同一张工单在每个环节只计一次，可出现在多个环节。"><span>涉及工单数 <InfoCircleOutlined/></span></ATooltip>
            </div>
            <div v-if="current.by_stage.length" class="staff-stages">
              <button v-for="(s,i) in current.by_stage" :key="i" :title="(s.stage_name??'未填写')+' · '+s.order_count+' 张工单，'+s.record_count+' 条环节记录'"
                @click="stageOrders(s.stage_name)">
                <span>{{s.stage_name??'未填写'}}</span><i><em :style="{width:s.order_count/current.by_stage[0].order_count*100+'%'}"/></i><b>{{s.order_count}}</b>
              </button>
            </div>
            <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无环节记录"/>
            </template>
            <div class="staff-detail-actions">
              <AButton type="link" class="staff-return" @click="list?.scrollIntoView()"><ArrowUpOutlined/>返回列表</AButton>
              <AButton type="primary" aria-label="选择工单催办" @click="remind(current)"><SendOutlined/>选择工单催办</AButton>
            </div>
          </section>
        </div>
        <section v-else class="staff-panel staff-empty">
          <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="data.available_districts.length||Object.values(filters).some(v=>typeof v==='string'&&v)?'没有符合条件的责任人':'暂无在责工单'">
            <AButton v-if="Object.values(filters).some(v=>typeof v==='string'&&v)" @click="reset">清除筛选</AButton>
          </AEmpty>
        </section>
      </template>
    </ASpin>
    <ReminderDialog v-if="reminder" :orders="chosen" :scope="reminder" @refresh="refreshStaff" @recorded="load(data?.page,'page')" @close="reminder=undefined"/>
  </main>
</template>
<style src="./employees.css"></style>

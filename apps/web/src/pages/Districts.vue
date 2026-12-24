<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import AssistantDigest from '../components/AssistantDigest.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {computed,ref} from 'vue'
import {
  Alert as AAlert,Button as AButton,Empty as AEmpty,InputNumber as AInputNumber,Pagination as APagination,
  Popover as APopover,Segmented as ASegmented,Select as ASelect,Spin as ASpin,Table as ATable,Tag as ATag,
  Tooltip as ATooltip,Grid,type TableColumnsType
} from 'ant-design-vue'
import {
  CalendarOutlined,ReloadOutlined,InfoCircleOutlined,FileTextOutlined,FileAddOutlined,SyncOutlined,
  TeamOutlined,SwapOutlined,ClockCircleOutlined,DownOutlined,SortDescendingOutlined,BarChartOutlined,
  ArrowRightOutlined,ArrowUpOutlined
} from '@ant-design/icons-vue'
import {dateText} from '../api/orders'
import {average,districtLabel,spanOptions,useDistricts,type District} from './districts'

const {filters,sort,choices,page,limit,focus,current,data,summary,busy,error,distribution,sorted,rows,
  spanLabel,apply,reset,load,drill,metric,analysisFilters,cutoffTime}=useDistricts()
const screens=Grid.useBreakpoint()
const compare=ref<HTMLElement>(),breakdown=ref<HTMLElement>()
const showDays=ref(false),inputDays=ref<number>()
const stringOptions=(values?:string[])=>values?.map(value=>({value,label:value}))??[]
function onDays(open:boolean){
  if(open)inputDays.value=filters.value.days
  showDays.value=open
}
function setDays(days?:number){
  showDays.value=false
  apply({days})
}
const stats=computed(()=>{
  const s=summary.value
  if(!s)return []
  const showAverage=!screens.value.lg&&s.unchanged_orders===null
  return [
    {key:'total',label:'工单总量',value:s.total,icon:FileTextOutlined,sub:'覆盖 '+s.district_count+' 个区县'},
    {key:'new_orders',label:spanLabel.value+'新增',value:s.new_orders,icon:FileAddOutlined},
    {key:'changed_orders',label:spanLabel.value+'变更',value:s.changed_orders,icon:SyncOutlined},
    {key:'status_changed_orders',label:'状态变化',value:s.status_changed_orders,icon:SwapOutlined},
    ...(s.unchanged_orders===null?[]:[{key:'unchanged_orders',label:filters.value.days+' 天未变化',value:s.unchanged_orders,icon:ClockCircleOutlined}]),
    {key:'employee_count',label:'最终责任人',value:s.employee_count,icon:TeamOutlined,sub:showAverage?'':'人均 '+average(s).toFixed(1)+' 张'},
    ...(showAverage?[{key:'average',label:'人均工单',value:average(s).toFixed(1),icon:BarChartOutlined}]:[])
  ]
})
const mobileCounts=computed(()=>stats.value.filter(s=>s.key.endsWith('_orders')))
const columns=computed<TableColumnsType<District>>(()=>[
  {title:'区县',key:'district',width:126},
  {title:'工单量',key:'total'},
  {title:'责任人',key:'employee_count',width:70,align:'right'},
  {title:'人均工单',key:'average',width:84,align:'right'},
  {title:'新增',key:'new_orders',width:66,align:'right'},
  {title:'变更',key:'changed_orders',width:66,align:'right'},
  {title:'状态变化',key:'status_changed_orders',width:86,align:'right'},
  ...(filters.value.days?[{title:'未变化',key:'unchanged_orders',width:74,align:'right' as const}]:[]),
  {title:'操作',key:'detail',width:106,align:'center'}
])
const peak=computed(()=>Math.max(1,...(data.value?.items.map(i=>i.total)??[])))
const palette=['#0aa59e','#478ed0','#e2aa59','#899ab7','#847ab6','#53aece','#829f73']
const statuses=computed(()=>{
  const counts=new Map(distribution.value?.by_status.map(s=>[s.value,s.count]))
  return summary.value?.by_status.flatMap(({value},i)=>{
    const count=counts.get(value)
    return count?[{value,count,color:palette[i%palette.length],share:count/(distribution.value?.total||1)*100}]:[]
  })??[]
})
const districtOptions=computed(()=>[{label:'全部区县',value:-1},...(data.value?.items.map((d,i)=>({label:districtLabel(d.district),value:i}))??[])])
const selected=computed(()=>data.value?.items.findIndex(i=>i.district===focus.value)??-1)
function choose(row:District){
  focus.value=row.district
  if(!window.matchMedia('(min-width: 1280px)').matches)breakdown.value?.scrollIntoView({block:'start'})
}
function rowClass(row:District){return row.district===focus.value?'district-selected':''}
function statusOrders(code:string|null){
  drill(current.value,{summary_status:'1',...(code===null?{missing:'status_code'}:{status_code:code})})
}
function stageOrders(name:string|null){
  drill(current.value,{stage_only:'1',...(name===null?{missing:'stage_name'}:{stage_name:name})})
}
</script>

<template>
  <main class="district-page">
    <header class="district-heading">
      <h1><PageIcon name="districts"/>区域分析</h1><ATag :bordered="false">公众工单{{summary?.synthetic_count?' · 含虚拟数据':''}}</ATag>
      <span v-if="data?.last_imported_at"><CalendarOutlined/> 最近导入　{{dateText(data.last_imported_at)}}</span>
      <AssistantDigest v-if="data&&distribution&&!busy" category="SINGLE" :snapshot="data.snapshot"
        :total="distribution.total" :label="current?districtLabel(current.district):'全部区县'" :params="analysisFilters"
        :days="filters.days" :cutoff="cutoffTime()" :last-import="data.last_imported_at"
        :period="spanLabel+'该范围新增 '+distribution.new_orders+' 张，变更 '+distribution.changed_orders+' 张。'"
        @refresh="load()" @view="p=>drill(current,p)"/>
      <AButton aria-label="刷新区域分析" :loading="busy" @click="load()"><template #icon><ReloadOutlined/></template></AButton>
    </header>

    <div class="district-filters district-panel" aria-label="区域筛选">
      <ASegmented :value="filters.span" :options="spanOptions" :disabled="busy" @change="span=>apply({span:Number(span)})"/>
      <ASelect :value="filters.department" :disabled="busy" :options="stringOptions(data?.channel_departments)"
        aria-label="受理渠道部门" placeholder="全部渠道部门" show-search allow-clear option-filter-prop="label"
        @change="v=>apply({department:v?String(v):undefined,grid:undefined})"/>
      <ASelect :value="filters.grid" :disabled="busy" :options="stringOptions(data?.channel_grids)"
        aria-label="受理渠道网格" placeholder="全部渠道网格" show-search allow-clear option-filter-prop="label"
        @change="v=>apply({grid:v?String(v):undefined})"/>
      <APopover :open="showDays" trigger="click" placement="bottom" @open-change="onDays">
        <template #content>
          <div class="days-picker">
            <strong>统计未变化工单</strong>
            <p>按最后变化时间计算。没有变更记录时，从首次登记算起。每满 24 小时计 1 天。</p>
            <AInputNumber v-model:value="inputDays" aria-label="未变化天数" placeholder="输入天数" :min="1" :max="365000" :precision="0" addon-after="天"/>
            <div><AButton @click="setDays()">清除</AButton>
              <AButton type="primary" :disabled="!inputDays||inputDays<1" @click="setDays(inputDays)">应用</AButton></div>
          </div>
        </template>
        <AButton class="days-button" :class="{applied:filters.days}" :disabled="busy">
          <ClockCircleOutlined/>{{filters.days?'未变化 ≥ '+filters.days+' 天':'未变化天数'}}<DownOutlined/>
        </AButton>
      </APopover>
      <AButton type="link" :disabled="busy" @click="reset">重置</AButton>
      <APopover placement="bottomRight" trigger="click">
        <template #content>
          <div class="district-rules">
            <strong>统计口径</strong>
            <p>工单按内部编号去重。责任人按当前工号对应的员工去重，同一人跨区只计入总人数一次。</p>
            <p>所选期间只影响新增、变更和状态变化，按本机自然日计算。新增按首次登记统计，变更包含责任人等字段调整，状态变化只统计工单原码的实际变化。</p>
            <p>环节按来源记录统计。同一工单可以涉及多个环节，在同一环节只计一张。</p>
          </div>
        </template>
        <AButton type="text" class="district-help"><InfoCircleOutlined/>统计口径</AButton>
      </APopover>
    </div>

    <AAlert v-if="error" type="warning" show-icon :message="error">
      <template #action><AButton @click="load()">刷新数据</AButton></template>
    </AAlert>
    <ASpin v-else :spinning="busy">
      <div v-if="!summary||!data" class="district-loading"/>
      <template v-else>
        <section class="district-stats district-panel" aria-label="区域汇总">
          <div v-for="s in stats" :key="s.key" :class="'d-stat '+s.key">
            <i><component :is="s.icon"/></i>
            <div><span>{{s.label}}</span>
              <div><button v-if="s.key!=='average'&&s.value" :aria-label="s.key==='employee_count'?'查看责任人分析':'查看'+s.label+'工单'" @click="metric(s.key)">{{s.value.toLocaleString()}}</button>
                <b v-else>{{s.value.toLocaleString()}}</b>
                <small v-if="s.sub">{{s.sub}}</small>
              </div>
            </div>
          </div>
        </section>
        <div v-if="summary.total" class="district-grid">
          <section ref="compare" class="district-panel district-comparison" aria-label="区县对比">
            <div class="district-section">
              <h2>区县对比</h2>
              <span class="period-range">{{dateText(data.period_from).slice(0,10)}}<template v-if="filters.span>1"> 至 {{dateText(new Date(Date.parse(data.period_until)-1).toISOString()).slice(0,10)}}</template></span>
              <div class="district-sort"><SortDescendingOutlined/>
                <ASelect :value="sort" :bordered="false" aria-label="区县排序" :options="choices"
                  @change="v=>{sort=String(v);page=1}"/>
              </div>
            </div>
            <ATable v-if="screens.md" class="district-table" size="middle" :pagination="false" :columns="columns" :data-source="rows"
              :scroll="{x:filters.days?750:700}" :row-class-name="rowClass" :row-key="r=>JSON.stringify(r.district)" table-layout="fixed">
              <template #bodyCell="{column,record,index}">
                <button v-if="column.key==='district'" class="district-link" :title="districtLabel(record.district)" @click="drill(record as District)">
                  <span>{{(page-1)*limit+index+1}}</span>{{districtLabel(record.district)}}
                </button>
                <button v-else-if="column.key==='total'" class="district-volume" :aria-label="districtLabel(record.district)+'全部工单'" @click="drill(record as District)">
                  <span><i :style="{width:record.total/peak*100+'%'}"/></span><b>{{record.total.toLocaleString()}}</b>
                </button>
                <button v-else-if="column.key==='employee_count'" class="district-count" :aria-label="'查看'+districtLabel(record.district)+'员工'" @click="metric('employee_count',record as District)">{{record.employee_count}}</button>
                <span v-else-if="column.key==='average'">{{average(record as District).toFixed(1)}}</span>
                <ActionMenu v-else-if="column.key==='detail'" :items="['distribution','orders']" class="district-actions"
                  @distribution="choose(record as District)" @orders="drill(record as District)"/>
                <button v-else-if="record[String(column.key)]" class="district-count" @click="metric(String(column.key),record as District)">
                  {{record[String(column.key)].toLocaleString()}}
                </button>
                <span v-else class="district-zero">0</span>
              </template>
            </ATable>
            <div v-else class="district-cards">
              <article v-for="row in rows" :key="JSON.stringify(row.district)" :class="rowClass(row)">
                <div><button class="district-link" @click="drill(row)">{{districtLabel(row.district)}}<ArrowRightOutlined/></button>
                  <ActionMenu :items="['distribution','orders']" @distribution="choose(row)" @orders="drill(row)"/></div>
                <div><button class="district-volume" @click="drill(row)"><span><i :style="{width:row.total/peak*100+'%'}"/></span><b>{{row.total}} 张</b></button>
                  <small><button class="district-count" @click="metric('employee_count',row)">{{row.employee_count}} 人</button> · 人均 {{average(row).toFixed(1)}} 张</small></div>
                <div><button v-for="s in mobileCounts" :key="s.key" :disabled="!row[s.key as keyof District]" @click="metric(s.key,row)">
                  {{s.label.replace(spanLabel||'','')}} <b>{{row[s.key as keyof District]}}</b></button></div>
              </article>
            </div>
            <div class="district-foot">
              <span>共 {{data.total}} 组 · {{summary.total.toLocaleString()}} 张工单</span>
              <APagination v-if="data.total>limit" v-model:current="page" :page-size="limit" :total="data.total" size="small" :show-size-changer="false"/>
              <AButton type="link" @click="drill()">查看全部工单<ArrowRightOutlined/></AButton>
            </div>
          </section>

          <section ref="breakdown" class="district-panel district-breakdown" aria-label="分布明细">
            <div class="district-section">
              <h2>分布明细</h2>
              <ASelect aria-label="分布区县" :value="selected" :options="districtOptions" option-filter-prop="label" show-search
                @change="v=>focus=data?.items[Number(v)]?.district"/>
            </div>
            <template v-if="distribution">
              <div class="distribution-title"><h3>状态原码</h3><button @click="drill(current)">{{distribution.total}} 张工单<ArrowRightOutlined/></button></div>
              <div class="district-stack" aria-hidden="true"><span v-for="(s,i) in statuses" :key="i" :style="{width:s.share+'%',background:s.color}"/></div>
              <div class="district-legend">
                <button v-for="(s,i) in statuses" :key="i" :title="s.value??'未填写'" @click="statusOrders(s.value)">
                  <i :style="{background:s.color}"/><span>{{s.value??'未填写'}}</span><b>{{s.count}}</b><small>{{s.share.toFixed(1)}}%</small>
                </button>
              </div>
              <div class="distribution-title stages-heading"><h3>环节分布</h3>
                <ATooltip title="同一工单涉及多个环节时，各环节分别计入。同一环节内按工单去重。">
                  <span>涉及工单数 <InfoCircleOutlined/></span>
                </ATooltip>
              </div>
              <div v-if="distribution.by_stage.length" class="district-stages">
                <button v-for="(s,i) in distribution.by_stage" :key="i" :title="(s.stage_name??'未填写')+' · '+s.order_count+' 张工单，'+s.record_count+' 条环节记录'" @click="stageOrders(s.stage_name)">
                  <span>{{s.stage_name??'未填写'}}</span><i><em :style="{width:s.order_count/distribution.by_stage[0].order_count*100+'%'}"/></i><b>{{s.order_count}}</b>
                </button>
              </div>
              <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无环节记录"/>
            </template>
            <AButton class="return-compare" type="link" @click="compare?.scrollIntoView()"><ArrowUpOutlined/>返回区县对比</AButton>
          </section>
        </div>
        <section v-else class="district-panel district-empty"><AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="filters.department||filters.grid?'没有符合条件的工单':'暂无工单数据'">
          <AButton v-if="filters.department||filters.grid" @click="reset">清除筛选</AButton>
        </AEmpty></section>
      </template>
    </ASpin>
  </main>
</template>
<style src="./districts.css"></style>

<script setup lang="ts">
import {computed,ref} from 'vue'
import {useRouter} from 'vue-router'
import {Drawer as ADrawer, Statistic as AStatistic, Tabs as ATabs, TabPane as ATabPane, Table as ATable} from 'ant-design-vue'
import type {Overview} from '../api/client'

const props=defineProps<{data:Overview,open:boolean}>()
const emit=defineEmits<{'update:open':[value:boolean]}>()
const metricValues=computed(()=>[
  ['工单总数',props.data.total],
  ['环节记录',props.data.by_stage.reduce((n,b)=>n+b.record_count,0)],
  ['覆盖区县',props.data.district_count],
  ['当前责任人',props.data.employee_count]
] as const)
const dimensions={by_district:'区县',by_status:'原始状态',by_business_type:'业务类型',by_stage:'环节'}
const key=ref<keyof typeof dimensions>('by_district')
const router=useRouter()
function drill(i:number){
  const dimension=key.value
  const name={by_district:'district',by_status:'status_code',by_business_type:'business_type',by_stage:'stage_name'}[dimension]
  const value=dimension==='by_stage'?props.data.by_stage[i].stage_name:props.data[dimension][i].value
  const query:Record<string,string>={snapshot:props.data.snapshot}
  if(dimension==='by_status')query.summary_status='1'
  if(dimension==='by_stage')query.stage_only='1'
  if(value)query[name]=value
  else query.missing=name
  void router.push({path:'/work-orders',query})
}
const cols=computed(()=>[
  {title:dimensions[key.value],dataIndex:'label'},
  {title:'工单数',dataIndex:'count',width:100},
  ...(key.value==='by_stage'?[{title:'环节记录数',dataIndex:'records',width:120}]:[])
])
const rows=computed(()=>key.value==='by_stage'
  ?props.data.by_stage.map((r,i)=>({key:i,label:r.stage_name||'未填写',count:r.order_count,records:r.record_count}))
  :props.data[key.value].map((r,i)=>({key:i,label:r.value||'未填写',count:r.count})))
</script>
<template>
  <ADrawer title="工单汇总" :open="open" :width="'min(660px, 96vw)'" @close="emit('update:open',false)">
    <template #extra><RouterLink v-if="key==='by_district'" :to="{path:'/districts',query:{snapshot:data.snapshot}}">区域分析 →</RouterLink></template>
    <div class="detail-metrics">
      <AStatistic v-for="[title,value] of metricValues" :key="title" :title="title" :value="value"/>
    </div>
    <ATabs v-model:active-key="key" class="detail-tabs">
      <ATabPane v-for="(label,id) in dimensions" :key="id" :tab="label"/>
    </ATabs>
    <ATable size="small" :pagination="false" class="summary-table" :data-source="rows" :columns="cols" :locale="{emptyText:'暂无工单记录'}">
      <template #bodyCell="{column,record}">
        <button v-if="column.dataIndex==='count'" class="drill-count" :aria-label="'查看'+record.label+'工单'" @click="drill(record.key)">{{record.count}}</button>
      </template>
    </ATable>
    <p class="drawer-note">工单按主记录计数，环节按来源行计数。状态保留原始值。</p>
  </ADrawer>
</template>
<style scoped>.drill-count{color:#027999;font-weight:600}.drill-count:hover{text-decoration:underline}</style>

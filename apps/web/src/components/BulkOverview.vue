<script setup lang="ts">
import ActionMenu from './ActionMenu.vue'
import {computed,ref} from 'vue'
import {Card as ACard,Table as ATable,Empty as AEmpty,Tag as ATag,type TableColumnsType} from 'ant-design-vue'
import BulkReminderDialog from './BulkReminderDialog.vue'
import {FileTextOutlined,ApartmentOutlined,TeamOutlined,EnvironmentOutlined,ArrowRightOutlined} from '@ant-design/icons-vue'
import type {Models} from '../api/orders'
type Page=Models['BulkPage']
const props=defineProps<{page:Page}>()
const emit=defineEmits<{refresh:[]}>()
const recordId=ref<string>()
function reload(){recordId.value=undefined;emit('refresh')}
const metrics=computed(()=>[
  ['大宗订单总数',props.page.total,FileTextOutlined,'total'],
  ['订单节点记录',props.page.summary.nodes??0,ApartmentOutlined,'todo'],
  ['当前处理人数',props.page.summary.handlers,TeamOutlined,'running'],
  ['用户归属地数',props.page.summary.locations,EnvironmentOutlined,'done']
] as const)
const sections=[['订单状态分布','by_status','order_status'],['当前节点分布','by_stage','order_stage'],['用户归属地分布','by_location','user_location']] as const
const columns:TableColumnsType=[{title:'订单号',key:'order_no',width:192},{title:'订单类型',key:'order_type',width:120},
  {title:'订单状态',key:'order_status',width:128},{title:'当前节点',key:'order_stage',width:145},
  {title:'受理部门',key:'accepting_department',width:156},{title:'当前处理人工号',key:'current_handler_no',width:138},
  {title:'当前处理人姓名',key:'current_handler_name',width:140},{title:'用户归属地',key:'user_location',width:130},
  {title:'操作',key:'actions',width:104,fixed:'right',align:'center'}]
</script>
<template>
  <section class="metric-row" aria-label="大宗工单指标">
    <ACard v-for="[title,n,icon,c] of metrics" :key="c" :bordered="false" :class="['metric',c]">
      <div class="metric-art"><component :is="icon"/></div>
      <div class="metric-text"><span>{{title}}</span><b>{{n.toLocaleString()}}</b></div>
    </ACard>
  </section>
  <section class="analysis bulk-overview">
    <ACard v-for="[title,col,key] of sections" :key="key" :bordered="false">
      <h2>{{title}}<small>按订单 · 前 5</small></h2>
      <div class="distribution" v-if="page[col].length">
        <RouterLink v-for="r of page[col].slice(0,5)" :key="JSON.stringify(r.value)" :to="{path:'/work-orders/bulk',query:r.value?{[key]:r.value}:{missing:key}}">
          <span :title="r.value??'未填写'">{{r.value??'未填写'}}</span><i><b :style="{width:r.count/page[col][0].count*100+'%'}"/></i><em>{{r.count}}</em>
        </RouterLink>
      </div>
      <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无记录"/>
    </ACard>
  </section>
  <ACard class="bulk-recent" :bordered="false">
    <div class="recent-title"><h2>最新大宗订单</h2><ATag color="cyan" :bordered="false">大宗工单</ATag>
      <RouterLink to="/work-orders/bulk">全部大宗工单 <ArrowRightOutlined/></RouterLink>
    </div>
    <ATable size="middle" :columns="columns" :data-source="page.items" :scroll="{x:1237}" row-key="record_id" :pagination="false" table-layout="fixed">
      <template #bodyCell="{record,column}">
        <RouterLink v-if="column.key==='order_no'" :to="{path:'/work-orders/bulk',query:{group_id:record.group_id}}">{{record.fields.order_no}}</RouterLink>
        <ActionMenu v-else-if="column.key==='actions'" :items="['orders','remind']"
          @orders="$router.push({path:'/work-orders/bulk',query:{group_id:record.group_id}})" @remind="recordId=record.record_id"/>
        <span v-else :title="record.fields[String(column.key)]">{{record.fields[String(column.key)]||'—'}}</span>
      </template>
      <template #emptyText><AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无大宗工单记录"/></template>
    </ATable>
  </ACard>
  <BulkReminderDialog v-if="recordId" :ids="[recordId]" :snapshot="page.snapshot" @close="recordId=undefined"
    @recorded="recordId=undefined" @refresh="reload"/>
</template>
<style scoped>
.bulk-overview h2,.recent-title{display:flex;align-items:center;gap:12px}
.bulk-overview h2 small{margin-left:auto;font-size:12px;font-weight:400;color:#677c92}
.distribution{display:grid;gap:calc(15 * var(--v));margin-top:calc(22 * var(--v))}
.distribution a{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(50px,1fr) 38px;align-items:center;gap:12px;font-size:var(--font);font-weight:550;color:#1c405d}
.distribution a span,.bulk-recent :deep(td span),.bulk-recent :deep(td a){display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.distribution a:hover span{text-decoration:underline;color:#04788a}
.distribution i,.distribution b{border-radius:6px;display:block;height:12px}
.distribution i{background:#eef4f8}.distribution b{background:#169e9c}
.distribution em{font-style:normal;text-align:right}
.bulk-recent{margin-top:calc(22 * var(--v))}
.bulk-recent.ant-card :deep(.ant-card-body){padding:calc(18 * var(--v)) calc(24 * var(--u)) calc(16 * var(--v))}
.bulk-recent :deep(.ant-table-thead th.ant-table-cell){background:#f3f7fa;color:#34506a;font-weight:600}
.bulk-recent :deep(.ant-table-row td.ant-table-cell){font-size:clamp(13px,calc(15.5 * var(--u)),17px);color:#193855}
.bulk-recent :deep(.ant-table-row a){color:#006ea4;font-weight:550}
.bulk-overview :deep(.ant-empty){margin:calc(44 * var(--v)) auto}
@media(min-width:701px) and (max-width:1100px){.bulk-overview .ant-card:last-child{grid-column:1/-1}}
.recent-title{padding-bottom:14px}.recent-title h2{font-size:var(--h2);font-weight:700;margin:0}
.recent-title a{margin-left:auto;color:#027688;font-weight:550}
@media(max-width:820px){.bulk-overview .ant-card{height:auto;min-height:209px}.recent-title .ant-tag{display:none}}
</style>

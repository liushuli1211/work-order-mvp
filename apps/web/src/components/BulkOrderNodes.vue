<script setup lang="ts">
import {ref,shallowRef} from 'vue'
import {Alert as AAlert,Button as AButton,Pagination as APagination,Spin as ASpin,Tag as ATag} from 'ant-design-vue'
import {EyeOutlined} from '@ant-design/icons-vue'
import {request,type Field} from '../api/client'
import {dateText,query,type Models} from '../api/orders'

type Row=Models['BulkRecord']
const props=defineProps<{order:Row,snapshot:string,fields:Field[]}>()
const nodes=shallowRef<Models['BulkNodePage']>(),focus=shallowRef(props.order)
const loading=ref(false),error=ref(''),revealed=ref(false),revealing=ref(false),form=ref<HTMLElement>()
const root='/bulk-orders/'
function label(r:Row){
  if(r.record_id===props.order.record_id)return '当前节点'
  return r.batch_id&&r.batch_id===props.order.batch_id?'同批节点':'历史批次'
}
async function load(page=1){
  if(loading.value)return
  loading.value=true
  error.value=''
  try{
    nodes.value=await query<Models['BulkNodePage']>(root+encodeURIComponent(props.order.record_id)+'/nodes',
      {snapshot:props.snapshot,page,page_size:10})
  }catch(e){error.value=(e as Error).message}
  finally{loading.value=false}
}
function choose(node:Row){
  focus.value=node
  revealed.value=false
  form.value?.scrollIntoView({block:'start',behavior:'smooth'})
}
async function reveal(){
  const row=focus.value
  revealing.value=true
  try{
    const result=await request<Row>(root+encodeURIComponent(row.record_id))
    if(focus.value===row){focus.value=result;revealed.value=true}
  }catch(e){error.value=(e as Error).message}
  finally{revealing.value=false}
}
void load()
</script>
<template>
  <section class="order-nodes">
    <header><h3>订单节点</h3><span>共 {{nodes?.total??order.node_count??'—'}} 条记录</span></header>
    <AAlert v-if="error" :message="error" type="warning" show-icon/>
    <ASpin :spinning="loading">
      <ol :key="nodes?.page">
        <li v-for="row in nodes?.items" :key="row.record_id" :class="{current:row.record_id===order.record_id}">
          <div class="node-line">
            <strong>{{row.fields.order_stage||'未填写节点'}}</strong>
            <ATag v-if="row.record_id===order.record_id" color="cyan" :bordered="false">当前节点</ATag>
            <span v-else>{{label(row)}}</span>
            <span class="node-state">{{row.fields.order_status||'未填写状态'}}</span>
            <button type="button" @click="choose(row)">查看字段</button>
          </div>
          <div class="node-times">
            <span>开始 <b>{{row.fields.start_time_raw||'—'}}</b></span>
            <span>完成 <b>{{row.fields.finish_time_raw||'—'}}</b></span>
          </div>
          <div class="node-line source">
            <span>处理人 <b>{{row.fields.current_handler_name||'—'}} {{row.fields.current_handler_no}}</b></span>
            <span>{{dateText(row.recorded_at,true)}} {{row.batch_id?'导入 · 第 '+row.row_number+' 行':'补录'}}</span>
          </div>
        </li>
      </ol>
    </ASpin>
    <APagination v-if="nodes&&nodes.total>nodes.page_size" :current="nodes.page" :page-size="nodes.page_size"
      :total="nodes.total" :disabled="loading" size="small" :show-size-changer="false" @change="load"/>
    <p v-if="(order.node_count??0)>1">当前节点取最近导入批次，按开始时间从新到旧排列。时间相同或都缺失时，取表中靠上的一行。</p>
  </section>
  <slot/>
  <section ref="form" class="node-fields">
    <header><h3>节点字段</h3>
      <AButton v-if="!revealed" :loading="revealing" @click="reveal"><EyeOutlined/>查看未脱敏字段</AButton>
    </header>
    <p>{{label(focus)}} · {{focus.fields.order_stage||'未填写节点'}} · {{dateText(focus.recorded_at,true)}} {{focus.batch_id?'导入 · 第 '+focus.row_number+' 行':'补录'}}</p>
    <p v-if="focus.batch_id">批次 {{focus.batch_id}}</p>
    <dl class="bulk-form">
      <div v-for="f of fields" :key="f.logical_name">
        <dt>{{f.header}}</dt><dd>{{focus.fields[f.logical_name]||'—'}}</dd>
      </div>
    </dl>
  </section>
</template>
<style scoped>
.order-nodes,.node-fields{padding-top:18px;color:#48657f;font-size:13px;overflow-wrap:anywhere}
header,.node-line,.node-times{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap}
header{justify-content:space-between;margin-bottom:12px}
h3{font-size:16px;font-weight:650;color:#16364e;margin:0}
ol{list-style:none;padding:0 12px 0 8px;max-height:39vh;overflow:auto;margin:0}
li{position:relative;border-left:2px solid #d8e8f0;padding:0 0 16px 19px}
li:last-child{padding-bottom:4px;border-color:transparent}
li::before{content:'';position:absolute;left:-6px;top:6px;width:10px;height:10px;border-radius:100%;background:#b4c9d6;box-shadow:0 0 0 3px white}
li.current::before{background:#06858b;box-shadow:0 0 0 3px #d8f3f1}
.node-line strong,.node-times b,.source b{color:#1b3954}
.node-line strong{font-size:15px}.current strong{color:#007487}
.node-line .ant-tag{margin:0}.node-state{color:#31506d;background:#f0f5fa;border-radius:4px;padding:1px 7px}
.node-line button{border:0;background:transparent;color:#007387;margin-left:auto;cursor:pointer;padding:2px 0}
.node-times,.source{margin-top:5px;justify-content:space-between;font-variant-numeric:tabular-nums}
.node-times b,.source b{font-weight:500;margin-left:6px}.source{font-size:12px;color:#607a92}
p{color:#617b94;font-size:12px;margin:6px 0 0}
.bulk-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;padding:14px 0}
.bulk-form>div{display:grid;gap:6px;min-width:0;padding:9px 13px;background:#f7fafc;border-radius:8px}
.bulk-form dd{font-size:14px;font-weight:550;margin:0;color:#183653}
@media(max-width:520px){.source,.node-times{align-items:start;flex-direction:column}.bulk-form{gap:8px}.node-line{gap:5px}.node-line strong{font-size:14px}}
</style>

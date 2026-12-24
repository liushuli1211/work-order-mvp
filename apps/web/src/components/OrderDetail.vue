<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {Drawer as ADrawer,Tabs as ATabs,TabPane as ATabPane,Spin as ASpin,Tag as ATag,Alert as AAlert,Button as AButton,
  Pagination as APagination,Empty as AEmpty} from 'ant-design-vue'
import {ArrowRightOutlined,SendOutlined} from '@ant-design/icons-vue'
import {useCatalog} from '../api/catalog'
import {dateText,fieldText,orderName,orderPath,query,shown,sourceName,type Order,type Models,type FieldName} from '../api/orders'
import ReminderDialog from './ReminderDialog.vue'
import StageList from './StageList.vue'

const props=defineProps<{order:Order,snapshot:string,initial?:string}>()
const emit=defineEmits<{close:[],refresh:[],recorded:[]}>()
const {fields}=useCatalog()
const labels=computed<Record<string,string>>(()=>Object.fromEntries(fields.value.map(f=>[f.logical_name,f.header])))
const groups=[
  ['工单信息',['order_no','serial_no','district','work_order_type','business_type','telecom_type','stage_name','status_code','status_text','period_ym','accepted_at','created_at_source']],
  ['受理与渠道',['handler_no','handler_name','channel_code','channel_name','channel_dept','channel_grid','order_raw','fee_raw']]
] as const
const reminding=ref(false)
function recorded(){
  emit('recorded')
  if(active.value==='notifications')void load()
  else active.value='notifications'
}
const active=ref(props.initial||'base')
const tabNames={assignments:'责任人历史',changes:'字段变更',notifications:'催办记录'}
const assignments=ref<Models['AssignmentPage']>()
const changes=ref<Models['ChangePage']>()
const notifications=ref<Models['NotificationPage']>()
const result=computed(()=>active.value==='assignments'?assignments.value:active.value==='changes'?changes.value:notifications.value)
const busy=ref(false),error=ref('')
const readable=(key:FieldName)=>props.order.ambiguous_fields.includes(key)?'多值，见环节历史':fieldText(key,props.order.fields[key])
let task=0
async function load(page=1){
  const token=++task
  busy.value=false
  error.value=''
  if(!Object.hasOwn(tabNames,active.value))return
  busy.value=true
  const base=orderPath(props.order.work_order_id)
  const p={page,page_size:8}
  try{
    if(active.value==='assignments'){
      const data=await query<Models['AssignmentPage']>(base+'/assignments',p)
      if(token===task)assignments.value=data
    }else if(active.value==='changes'){
      const data=await query<Models['ChangePage']>(base+'/changes',p)
      if(token===task)changes.value=data
    }else{
      const data=await query<Models['NotificationPage']>('/notifications',{...p,work_order_id:props.order.work_order_id})
      if(token===task)notifications.value=data
    }
  }catch(e){if(token===task)error.value=(e as Error).message}
  finally{if(token===task)busy.value=false}
}
watch(active,()=>load(),{immediate:true})
</script>
<template>
  <ADrawer open title="工单详情" :width="'min(824px, 100vw)'" @close="emit('close')">
    <template #extra><AButton type="primary" aria-label="催办" @click="reminding=true"><SendOutlined/>催办</AButton></template>
    <div class="order-brief">
      <div><strong>{{orderName(order)}}</strong><ATag color="cyan">{{sourceName(order)}}</ATag></div>
      <p><span>最终责任人　<b>{{order.owner.owner_no}}　{{order.owner.owner_name}}</b></span>
        <span>{{order.fields.district||'未填写区县'}}</span>
        <span>{{order.fields.work_order_type||'未填写类型'}}</span></p>
    </div>
    <ATabs v-model:active-key="active" :animated="false" class="detail-tabs">
      <ATabPane key="base" tab="工单信息"/>
      <ATabPane key="stages" :tab="'环节历史（'+order.stage_record_count+'）'"/>
      <ATabPane v-for="(name,key) in tabNames" :key="key" :tab="name"/>
    </ATabs>
    <section v-if="active==='base'" class="base-fields">
      <template v-for="[group,keys] in groups" :key="group">
        <h3>{{group}}</h3>
        <dl><div v-for="key in keys" :key="key">
          <dt>{{key==='stage_name'?'最近环节':key==='status_code'?'状态原码':labels[key]||key}}</dt><dd>
            <template v-if="key==='stage_name'">
              <span class="recent-stage">{{shown(order,key)}}</span>
              <button v-if="order.stage_record_count" class="multi view-history" @click="active='stages'">查看历史</button>
            </template>
            <template v-else-if="key==='serial_no'&&order.serial_numbers?.length">{{order.serial_numbers.join('、')}}</template>
            <button v-else-if="order.ambiguous_fields.includes(key)" class="multi" @click="active='stages'">{{readable(key)}}</button>
            <template v-else>{{readable(key)}}</template>
          </dd>
        </div></dl>
      </template>
      <h3>登记信息</h3>
      <dl><div><dt>首次登记</dt><dd>{{dateText(order.first_seen_at,true)}}</dd></div>
        <div><dt>最后变化</dt><dd>{{dateText(order.last_changed_at,true)}}</dd></div>
        <div><dt>来源批次</dt><dd>{{order.batch_id||'—'}}</dd></div>
        <div><dt>最后导入</dt><dd>{{dateText(order.last_imported_at,true)}}</dd></div>
        <div class="wide"><dt>内部编号</dt><dd>{{order.work_order_id}}　·　版本 {{order.version}}</dd></div>
        <div v-if="order.manual_note" class="wide"><dt>补录备注</dt><dd>{{order.manual_note}}</dd></div>
      </dl>
    </section>
    <StageList v-else-if="active==='stages'" :id="order.work_order_id" :latest-id="order.latest_stage?.stage_record_id" :snapshot="snapshot" @refresh="emit('refresh')"/>
    <AAlert v-else-if="error" :message="error" show-icon type="error"><template #action><AButton @click="load()">重试</AButton></template></AAlert>
    <div v-else-if="busy" class="waiting"><ASpin/></div>
    <template v-else-if="result?.total">
      <template v-if="active==='assignments'">
        <article v-for="a of assignments?.items" :key="a.assignment_id" class="history-row">
          <ATag :color="a.is_current?'cyan':'default'">{{a.is_current?'当前责任人':'历史责任人'}}</ATag>
          <b>{{a.owner_no}}　{{a.owner_name}}</b>
          <p>记录时间 {{dateText(a.recorded_at,true)}}　至　{{a.ended_at?dateText(a.ended_at,true):'当前'}}</p>
          <small>分配时间 {{dateText(a.assigned_at,true)}}　·　{{a.basis==='MANUAL'?'人工补录':'来源批次 '+(a.batch_id||'—')}}　{{a.row_ids.join('、')}}</small>
        </article>
      </template>
      <template v-else-if="active==='changes'">
        <article v-for="c of changes?.items" :key="c.change_id" class="history-row">
          <b>{{labels[c.field]||c.field}}</b>　{{dateText(c.observed_at,true)}}
          <p>{{c.before??'空值'}}　<ArrowRightOutlined/>　<b>{{c.after??'空值'}}</b></p>
          <small>版本 {{c.version}}　·　{{c.source==='MANUAL'?'人工补录':'来源批次 '+(c.batch_id||'—')}}　{{c.row_ids.join('、')}}</small>
        </article>
      </template>
      <template v-else>
        <article v-for="n of notifications?.items" :key="n.notification_id" class="history-row">
          <ATag>{{n.mode==='MOCK'?'模拟记录 · 未实际发送':'钉钉 · 真实通道'}}</ATag>{{n.status}}　{{dateText(n.confirmed_at,true)}}
          <p>接收人 {{n.recipient_no}}　{{n.recipient_name}}　·　操作人 {{n.operator_name||n.operator_id}}</p>
          <p>{{n.message}}</p>
          <small v-if="n.receipt_id">回执 {{n.receipt_id}}</small><small v-if="n.error_code">错误码 {{n.error_code}}</small>
        </article>
      </template>
      <APagination v-if="result.total>8" :current="result.page" :page-size="8" :total="result.total" :show-size-changer="false" @change="load"/>
    </template>
    <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="active==='notifications'?'暂无催办记录':active==='assignments'?'暂无责任人历史':'暂无字段变更'"/>
  </ADrawer>
  <ReminderDialog v-if="reminding" :orders="[order]" @recorded="recorded" @close="reminding=false"/>
</template>
<style scoped>
.order-brief{padding:18px 20px;background:linear-gradient(110deg,#eff7fd,#f2fbfa);border-radius:12px;overflow-wrap:anywhere;color:#41637c}
.order-brief strong{font:700 21px/1.45 Arial,sans-serif;color:#082f52;margin-right:14px}
.order-brief p{margin:7px 0 0;display:flex;flex-wrap:wrap;gap:5px 16px}
.order-brief p span+span{display:inline-flex;align-items:center;gap:16px}
.order-brief p span+span:before{content:"";height:13px;width:1px;background:#c6dce6}
@media(max-width:540px){.order-brief p span:first-child{flex-basis:100%}.order-brief p span:nth-child(2):before{display:none}}
.order-brief b{color:#103457}
.detail-tabs{margin:10px 0 0}
.base-fields h3{font-size:15px;margin:5px 0 12px;color:#092849;font-weight:650}
.base-fields dl{display:grid;grid-template-columns:1fr 1fr;border:1px solid #e6eef4;border-radius:10px;overflow:hidden;margin:0 0 20px;gap:1px;background:#e6eef4}
.base-fields dl>div{display:flex;background:white;min-width:0;align-items:stretch}
.base-fields dt,.base-fields dd{padding:10px 12px;font-size:13px;line-height:1.6;margin:0;overflow-wrap:anywhere}
.base-fields dt{background:#f6f9fc;color:#567089;width:116px;flex:none}.base-fields dd{white-space:pre-wrap}
.wide{grid-column:1/-1}.multi{color:#00788a}.history-row{padding:15px 18px;border:1px solid #e3ebf1;border-radius:10px;margin:0 0 12px;color:#3a5a76;overflow-wrap:anywhere}
.history-row p{margin:6px 0}.history-row b{color:#092f53}.history-row small{color:#667e96;font-size:13px}
.waiting{text-align:center;padding:42px}
.view-history{margin-left:10px;font-size:12px;white-space:nowrap}
.view-history:hover{text-decoration:underline}
@media(max-width:680px){.base-fields dl{grid-template-columns:1fr}.order-brief{padding:12px}.base-fields dt{width:105px}}
</style>

<script setup lang="ts">
import {computed,onMounted,ref,shallowRef} from 'vue'
import {Modal as AModal,Alert as AAlert,Button as AButton,Checkbox as ACheckbox,Tag as ATag,RadioGroup as ARadioGroup,Spin as ASpin,message} from 'ant-design-vue'
import {InfoCircleOutlined,SendOutlined} from '@ant-design/icons-vue'
import {request} from '../api/client'
import {bulkRoles,type Models} from '../api/orders'
import {useFeedback} from './feedback'
import ReminderFeedback from './ReminderFeedback.vue'
import ReminderCard from './ReminderCard.vue'
import AssistantMark from './AssistantMark.vue'
import InlineReview from './InlineReview.vue'

const props=defineProps<{ids:string[],snapshot:string,initialRole?:Models['BulkReminderRequest']['recipient_role'],restricted?:boolean,fromAgent?:boolean,inline?:boolean}>()
const emit=defineEmits<{close:[],recorded:[messages:number],refresh:[],ready:[],submitting:[],failed:[reason:string]}>()
type Preview=Models['BulkReminderPreview']
type Scope=Models['BulkReminderRequest']['scope']
const selection=ref<Scope>('SELECTED'),review=shallowRef<Preview>()
type Role=Models['BulkReminderRequest']['recipient_role']
const role=ref<Role>(props.initialRole??'HANDLER')
const roles=Object.entries(bulkRoles).map(([value,label])=>({value,label}))
function changeRole(next:Role){
  if(busy.value)return
  role.value=next
  total.value=0
  void preview('SELECTED')
}
const busy=ref(false),confirming=ref(false),error=ref(''),ack=ref(false)
const feedback=useFeedback()
const card=shallowRef<Omit<Models['ReminderCard'],'confirmed_at'|'legacy'>>()
function previewCard(person:Preview['recipients'][number]){
  card.value={category:'BULK',test_recipient:person.test_recipient,recipient_name:person.recipient_name,recipient_role:role.value==='ACCEPTOR'?'受理人':bulkRoles[role.value],
    order_count:person.orders.length,districts:[...new Set(person.orders.map(o=>o.district?.trim()||'未填写'))],
    lines:person.orders.map(o=>({number:o.order_no,district:o.district??null,type:o.type??null,status:o.status??null,stage:o.stage??null,
        department:o.department,started:o.started,cross_month:o.cross_month})),
    message:feedback.message.value.trim()}
}
const total=ref(0),picked=ref(0)
const options=computed(()=>[{value:'SELECTED',label:picked.value===1?'仅当前工单':'已选 '+picked.value+' 张'},
  {value:'EMPLOYEE',label:'该员工全部工单（'+total.value+' 张）'}])
const distinctOrders=computed(()=>new Set(review.value?.recipients.flatMap(p=>p.orders.map(o=>o.order_no))).size)
const disabled=computed(()=>busy.value||!review.value?.preview_id||!feedback.message.value.trim()||
  !!review.value.issues.length||!!review.value.repeat_count&&!ack.value)
let key=''
async function preview(scope:Scope){
  if(busy.value)return
  busy.value=true
  error.value=''
  selection.value=scope
  ack.value=false
  review.value=undefined
  try{
    const body:Models['BulkReminderRequest']= {scope,selection_unit:'ORDER',recipient_role:role.value,snapshot:props.snapshot,record_ids:props.ids}
    const res=await request<Preview>('/bulk-reminders/preview','POST',body)
    if(res.mode!=='MOCK')throw Error('催办模式异常，已停止操作。')
    if(scope==='SELECTED'){
      total.value=res.employee_total
      picked.value=res.order_count
    }
    key=crypto.randomUUID()
    review.value=res
    if(res.issues.length||!res.preview_id)emit('failed','接收人校验未通过，请先核对名单。')
    else emit('ready')
  }catch(e){error.value=(e as Error).message;emit('failed',error.value)}
  finally{busy.value=false}
}
async function confirm(){
  const current=review.value
  if(disabled.value||!current?.preview_id)return
  if(props.inline)emit('submitting')
  confirming.value=true
  busy.value=true
  error.value=''
  try{
    const body:Models['BulkReminderConfirm']={preview_id:current.preview_id,confirm:true,message:feedback.message.value.trim(),acknowledge_repeats:ack.value}
    const res=await request<Models['BulkReminderReceipt']>('/bulk-reminders/confirm','POST',body,key)
    if(res.mode!=='MOCK'||res.status!=='SIMULATED'||res.receipt_id!==null||res.message_count!==current.recipients.length||
      res.order_count!==current.order_count)throw Error('结果异常，请到催办中心核对。')
    if(!props.inline)message.success(distinctOrders.value+' 张大宗工单模拟催办成功，共 '+res.message_count+' 条消息，未实际发送钉钉消息。')
    emit('recorded',res.message_count)
  }catch(e){error.value=(e as Error).message;emit('failed',error.value)}
  finally{busy.value=false;confirming.value=false}
}
onMounted(()=>preview('SELECTED'))
const inlinePeople=computed(()=>review.value?.recipients.map(p=>({
  no:p.recipient_no,name:p.recipient_name,account:p.test_recipient,numbers:p.orders.map(o=>o.order_no)
}))??[])
const inlineProblem=computed(()=>error.value||review.value?.issues.map(i=>i.order_no+' · '+i.reason).join('，'))
defineExpose({confirm})
</script>
<template>
  <template v-if="inline">
    <InlineReview v-if="review" :people="inlinePeople" :notice="card" @peek="n=>review&&previewCard(review.recipients[n])" :role="bulkRoles[role]" :total="distinctOrders"
      :message="feedback.message.value" :busy="busy" :disabled="disabled"
      :warning="review.repeat_count?review.repeat_count+' 张已有催办记录':''" :problem="inlineProblem"
      :checked="ack" @check="ack=$event" @close="emit('close')" @submit="confirm"/>
  </template>
  <AModal v-else open centered class="reminder-dialog bulk-reminder" :width="730" :mask-closable="false" :closable="!busy"
    :keyboard="!busy" :z-index="1300" @cancel="emit('close')">
    <template #title><div class="remind-title">大宗工单催办 <ATag color="cyan">本机模拟 · MOCK</ATag></div></template>
    <div v-if="fromAgent" class="mock-notice"><AssistantMark/><span><b>云端智能体已整理催办清单。</b> 请核对接收人。确认后仅在本机模拟，不发送钉钉消息。</span></div>
    <div v-else class="mock-notice"><InfoCircleOutlined/>每个订单取最近导入批次，同一员工合并一条。仅本机模拟，不发送钉钉消息。</div>
    <div class="to-label order-range">
      <strong>催办对象</strong>
      <ARadioGroup :value="role" :options="roles" option-type="button" button-style="solid"
        :disabled="busy" @change="e=>changeRole(e.target.value)"/>
      <span v-if="role==='ACCOUNT_MANAGER'">按姓名精确匹配，请核对接收人工号</span>
    </div>
    <div v-if="!restricted&&total>picked&&picked>0" class="to-label order-range">
      <strong>催办范围</strong>
      <ARadioGroup :value="selection" :options="options" option-type="button" button-style="solid"
        :disabled="busy" @change="e=>preview(e.target.value)"/>
      <span v-if="selection==='EMPLOYEE'">含全部区县和状态</span>
    </div>
    <ASpin v-if="busy&&!confirming" style="display:block;padding:20px"/>
    <template v-if="review">
      <AAlert v-if="review.historical_count" type="info" show-icon
        :message="'已排除 '+review.historical_count+' 行旧批次记录，仅催办同一订单已选中的最新批次人员。'"/>
      <AAlert v-if="review.issues.length" type="warning" show-icon message="本批次未催办，请先核对以下记录">
        <template #description>
          <div class="bulk-issues">
            <div v-for="(item,i) of review.issues" :key="i">{{item.order_no}}　{{item.staff_no||'缺工号'}}　{{item.reason}}
              <RouterLink v-if="item.reason.includes('员工 ID')" :to="{path:'/settings/employee-ids',query:{search:item.staff_no||undefined}}">去配置</RouterLink>
            </div>
          </div>
        </template>
      </AAlert>
      <template v-if="review.recipients.length">
        <div class="to-label"><strong>接收人</strong> {{distinctOrders}} 张工单 · {{review.recipients.length}} 人
          <ATag color="cyan">每人一条，共 {{review.recipients.length}} 条模拟消息</ATag>
        </div>
        <div class="to-orders">
          <div v-for="person in review.recipients" :key="person.recipient_no" class="to-row">
            <div><b>{{person.recipient_name}}</b><span>{{person.recipient_no}}</span>
              <small>{{person.orders.length}} 张大宗订单</small>
              <small v-if="person.test_recipient" class="test-recipient">测试账号 {{person.test_recipient}}</small>
            </div>
            <div class="recipient-orders"><span v-for="o in person.orders" :key="o.order_no">{{o.order_no}}</span></div>
            <div class="card-options"><button type="button" :disabled="busy||!feedback.message.value.trim()" @click="previewCard(person)">预览通知</button></div>
          </div>
        </div>
        <ReminderFeedback :feedback="feedback" :busy="busy"/>
        <ACheckbox v-if="review.repeat_count&&!review.issues.length" v-model:checked="ack" :disabled="busy" class="warn-repeat">
          {{review.repeat_count}} 项人员与订单组合已有催办记录。我已核对接收人和正文，确认继续模拟催办
        </ACheckbox>
      </template>
    </template>
    <AAlert v-if="error" :message="error" type="warning" show-icon>
      <template #action><AButton @click="emit('refresh')">刷新列表</AButton></template>
    </AAlert>
    <template #footer>
      <div class="remind-actions">
        <AButton :disabled="busy" @click="emit('close')">取消</AButton>
        <AButton type="primary" :loading="confirming" :disabled="disabled" aria-label="确认催办" @click="confirm"><SendOutlined/>确认催办</AButton>
      </div>
    </template>
  </AModal>
  <ReminderCard v-if="card&&!inline" :draft="card" @close="card=undefined"/>
</template>
<style scoped src="./reminder-dialog.css"></style>
<style scoped>
.bulk-issues{overflow-wrap:anywhere;max-height:20vh;overflow:auto;line-height:1.9}
.bulk-issues a{margin-left:8px}
</style>

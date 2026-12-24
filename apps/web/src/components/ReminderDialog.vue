<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import {Modal as AModal,Button as AButton,Alert as AAlert,Tag as ATag,Checkbox as ACheckbox,RadioGroup as ARadioGroup,message as toast} from 'ant-design-vue'
import {SendOutlined,InfoCircleOutlined} from '@ant-design/icons-vue'
import {request,HttpError} from '../api/client'
import {allOrders,orderName,type Models,type Order,type ReminderScope} from '../api/orders'
import ReminderPicker from './ReminderPicker.vue'
import ReminderFeedback from './ReminderFeedback.vue'
import ReminderCard from './ReminderCard.vue'
import AssistantMark from './AssistantMark.vue'
import InlineReview from './InlineReview.vue'
import {useFeedback} from './feedback'

const props=defineProps<{orders:Order[],scope?:ReminderScope,fromAgent?:boolean,inline?:boolean}>()
const emit=defineEmits<{close:[],recorded:[],refresh:[],ready:[],submitting:[],failed:[reason:string],completed:[messages:number]}>()
const initial=shallowRef(props.orders),expanded=shallowRef<Order[]>()
const chosen=computed(()=>expanded.value??initial.value)
const scopeOptions=computed(()=>{
  if(props.scope?.restriction)return []
  const first=initial.value[0],total=first?.owner_order_count??0
  if(total<=initial.value.length||initial.value.some(o=>o.owner.employee_id!==first.owner.employee_id))return []
  return [{value:'picked',label:initial.value.length===1?'仅当前工单':'已选 '+initial.value.length+' 张'},
    {value:'all',label:'该员工全部工单（'+total+' 张）'}]
})
const feedback=useFeedback()
const {message}=feedback
const card=shallowRef<Omit<Models['ReminderCard'],'confirmed_at'|'legacy'>>()
function previewCard(person:typeof recipients.value[number]){
  card.value={category:'SINGLE',test_recipient:person.test_recipient,recipient_name:person.name,recipient_role:'最终责任人',order_count:person.rows.length,
    lines:person.rows.map(r=>r.line),districts:[...new Set(person.rows.map(r=>r.line.district?.trim()||'未填写'))],message:message.value.trim()}
}
const preview=shallowRef<Models['ReminderPreview']>()
const result=shallowRef<Models['NotificationGroup']>()
const busy=ref(false),error=ref(''),checked=ref(false)
const duplicate=computed(()=>preview.value?.targets.filter(t=>t.duplicate_warning).length??
  (chosen.value.length>1?chosen.value.filter(o=>o.reminder_count).length:0))
const blocked=computed(()=>preview.value?.targets.some(t=>!t.eligible||t.block_reason))
const failureNotice=computed(()=>{
  const failures=result.value?.results.filter(n=>n.status==='SIMULATION_FAILED')??[]
  if(!failures.length)return ''
  const reason=failures.some(n=>n.error_code==='STALE_TARGET')
    ?'工单信息已变化或确认已过期，请刷新后重新核对。'
    :'请核对接收人工号、姓名和催办内容。'
  return failures.length+' 张工单模拟失败。'+reason
})
const title=computed(()=>result.value?'模拟催办结果':chosen.value.length?'发起催办':'选择催办工单')
const display=computed(()=>{
  const targets=new Map(preview.value?.targets.map(t=>[t.work_order_id,t]))
  const notices=new Map(result.value?.results.map(n=>[n.work_order_id,n]))
  return chosen.value.map(o=>{
    const target=targets.get(o.work_order_id),notice=notices.get(o.work_order_id)
    const owner=target?.owner??o.owner
    const cell=(field:keyof Models['OriginalFields'])=>o.ambiguous_fields.includes(field)?'多值':o.fields[field]
    const line:Models['ReminderLine']=target?.line??{number:o.fields.order_no||'未登记',district:cell('district'),
      type:cell('work_order_type'),business:cell('business_type'),serial:cell('serial_no'),accepted:cell('accepted_at'),
      stage:o.latest_stage?.stage_name||o.fields.stage_name,
      status:[cell('status_code'),cell('status_text')].filter(Boolean).join(' ')||null}
    return {id:o.work_order_id,person:owner.employee_id,number:target?.order_no||orderName(o),no:notice?.recipient_no??owner.owner_no,
      name:notice?.recipient_name??owner.owner_name,district:line.district,line,
      test_recipient:target?target.test_recipient:o.test_recipient,
      previous:target?.duplicate_warning??!!o.reminder_count,updated:!!target&&target.order_version!==o.version,
      changed:owner.assignment_id!==o.owner.assignment_id||owner.employee_id!==o.owner.employee_id||
        owner.owner_no!==o.owner.owner_no||owner.owner_name!==o.owner.owner_name,
      blocked:target?.block_reason,status:notice?.status}
  })
})
const recipients=computed(()=>{
  const groups=new Map<string,typeof display.value>()
  for(const row of display.value){
    if(!groups.has(row.person))groups.set(row.person,[])
    groups.get(row.person)!.push(row)
  }
  return Array.from(groups.values(),rows=>({
    ...rows[0],rows,test_recipient:rows.every(r=>r.test_recipient===rows[0].test_recipient)?rows[0].test_recipient:undefined,changed:rows.some(r=>r.changed),updated:rows.some(r=>r.updated),
    previous:rows.filter(r=>r.previous).length,blocked:rows.find(r=>r.blocked)?.blocked
  }))
})
const reviewNotice=computed(()=>{
  const notices:string[]=[]
  const changed=display.value.filter(row=>row.changed).length
  const updated=display.value.filter(row=>row.updated&&!row.changed).length
  if(changed)notices.push(changed+' 张工单的责任人已变化')
  if(updated)notices.push(updated+' 张工单已更新')
  if(duplicate.value)notices.push(duplicate.value+' 张工单已有催办记录')
  return notices.join('，')
})
const disabled=computed(()=>!message.value.trim()||!!blocked.value||!!reviewNotice.value&&!checked.value)
let confirmKey='',disposed=false
onBeforeUnmount(()=>{disposed=true})
function resetCheck(){
  preview.value=undefined
  checked.value=false
  error.value=''
  confirmKey=''
}
watch(message,resetCheck,{flush:'sync'})
async function changeScope(all:boolean){
  if(busy.value)return
  resetCheck()
  if(!all){expanded.value=undefined;return}
  const first=initial.value[0]
  busy.value=true
  try{
    // Expanding a single recipient deliberately drops list filters, but never the employee ID.
    const rows=await allOrders({employee_id:first.owner.employee_id,snapshot:props.scope?.params.snapshot},first.owner_order_count!)
    const assignments=new Map(rows.map(o=>[o.work_order_id,o.owner.assignment_id]))
    if(initial.value.some(o=>assignments.get(o.work_order_id)!==o.owner.assignment_id))throw Error('责任人已变化，请刷新工单后重试。')
    expanded.value=rows
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
function close(){if(!busy.value)emit('close')}

// The editor already shows the selected orders, recipients and full text. Only an unchanged
// MOCK plan can continue from the user's click without an additional acknowledgement.
async function checkPlan(){
  const body:Models['ReminderRequest']={work_order_ids:chosen.value.map(o=>o.work_order_id),message:message.value.trim()}
  if(expanded.value)body.all_for_employee_id=initial.value[0].owner.employee_id
  const response=await request<Models['ReminderPreview']>('/notifications/preview','POST',body,crypto.randomUUID())
  if(disposed)return
  if(response.mode!=='MOCK'||response.targets.length!==body.work_order_ids.length||message.value.trim()!==body.message||
    response.targets.some((t,i)=>t.work_order_id!==body.work_order_ids[i]||t.message!==body.message||t.channel!=='DINGTALK_PERSONAL')){
    throw Error('工单、正文或模拟模式不一致，已停止催办。请重新核对。')
  }
  confirmKey=crypto.randomUUID()
  if(response.targets.some((t,i)=>t.order_version!==chosen.value[i].version||
    t.owner.assignment_id!==chosen.value[i].owner.assignment_id||t.duplicate_warning!==!!chosen.value[i].reminder_count))checked.value=false
  preview.value=response
  if(blocked.value)emit('failed','接收人校验未通过，请先核对名单。')
  else emit('ready')
}
onMounted(async()=>{
  if(!props.scope?.restriction||!props.orders.length)return
  busy.value=true
  try{await checkPlan()}
  catch(e){error.value=(e as Error).message;emit('failed',error.value)}
  finally{busy.value=false}
})
async function confirm(){
  if(busy.value||result.value||!chosen.value.length||disabled.value||props.inline&&!preview.value)return
  if(props.inline)emit('submitting')
  busy.value=true;error.value=''
  try{
    if(!preview.value)await checkPlan()
    if(disposed||!preview.value||disabled.value)return
    const {preview_id,preview_version}=preview.value
    const body:Models['ConfirmReminder']={preview_id,preview_version,confirm:true}
    const response=await request<Models['NotificationGroup']>('/notifications/confirm','POST',body,confirmKey)
    if(disposed)return
    const pending=new Set(chosen.value.map(o=>o.work_order_id))
    if(response.message_count!==recipients.value.length||response.results.length!==chosen.value.length||response.results.some(n=>!pending.delete(n.work_order_id)||
      n.mode!=='MOCK'||n.receipt_id!==null||n.message!==message.value.trim()||
      !['SIMULATED','SIMULATION_FAILED'].includes(n.status)))throw Error('结果异常，请到催办中心核实。')
    emit('recorded')
    if(response.results.some(n=>n.status==='SIMULATION_FAILED')){
      result.value=response
      emit('failed',failureNotice.value)
      return
    }
    emit('completed',response.message_count)
    emit('close')
    const count=response.results.length
    if(!props.inline)void toast.success({key:'reminder-success',duration:3,
      content:(count===1?'模拟催办成功':count+' 张工单模拟催办成功，共 '+response.message_count+' 条消息')+'，未实际发送钉钉消息。'})
  }catch(e){
    // Retain the same preview and idempotency key if the response was lost.
    if(e instanceof HttpError&&[404,409,422].includes(e.status))resetCheck()
    error.value=e instanceof HttpError&&e.code==='STALE_REMINDER'
      ?'工单或催办信息已变化，本次未提交。请核对后重新确认。':(e as Error).message
    emit('failed',error.value)
  }finally{busy.value=false}
}
const inlinePeople=computed(()=>recipients.value.map(p=>({
  no:p.no,name:p.name,account:p.test_recipient,numbers:p.rows.map(o=>o.number),issue:p.blocked
})))
defineExpose({confirm})
</script>
<template>
  <template v-if="inline">
    <InlineReview v-if="preview" :people="inlinePeople" :notice="card" @peek="n=>previewCard(recipients[n])" role="最终责任人" :total="chosen.length"
      :message="message" :busy="busy" :disabled="disabled||!!result" :warning="reviewNotice"
      :problem="failureNotice||error||(blocked?'接收人校验未通过，请核对名单。':'')"
      :checked="checked" @check="checked=$event" @close="close" @submit="confirm"/>
  </template>
  <AModal v-else open centered class="reminder-dialog" :width="730" :footer="chosen.length?undefined:null" :mask-closable="false" :closable="!busy" :keyboard="!busy" :z-index="1300" @cancel="close">
    <template #title><div class="remind-title">{{title}} <ATag color="cyan">本机模拟 · MOCK</ATag></div></template>
    <div v-if="fromAgent" class="mock-notice"><AssistantMark/><span><b>云端智能体已整理催办清单。</b> 请核对最终责任人。确认后仅在本机模拟，不发送钉钉消息。</span></div>
    <div v-else class="mock-notice"><InfoCircleOutlined/>仅在本机记录模拟结果，不会向员工发送钉钉消息。</div>
    <p v-if="scope?.restriction" class="restriction">督办范围　<strong>{{scope.restriction}}</strong> · 请先核对办理情况</p>
    <ReminderPicker v-if="!chosen.length" :scope="scope" @choose="rows=>initial=rows" @refresh="emit('refresh')"/>
    <template v-else>
      <AAlert v-if="result" class="reminder-result" show-icon type="warning" :message="failureNotice"/>
      <div v-if="!result&&scopeOptions.length" class="to-label order-range">
        <strong>催办范围</strong>
        <ARadioGroup :value="expanded?'all':'picked'" :options="scopeOptions" option-type="button" button-style="solid"
          :disabled="busy" @change="e=>changeScope(e.target.value==='all')"/>
        <span v-if="expanded">含所有区县和状态</span>
      </div>
      <div class="to-label"><strong>接收人</strong> {{display.length}} 张工单 · {{recipients.length}} 位最终责任人
        <ATag color="cyan">每人一条，共 {{recipients.length}} 条模拟消息</ATag>
      </div>
      <div class="to-orders">
        <div v-for="row in recipients" :key="row.person" class="to-row">
          <div><b>{{row.name}}</b> <span>{{row.no}}</span>
            <small>{{row.rows.length===1?row.district:row.rows.length+' 张订单合并催办'}}</small>
            <small v-if="row.test_recipient" class="test-recipient">测试账号 {{row.test_recipient}}</small>
          </div>
          <div class="recipient-orders">
            <span v-for="order in row.rows" :key="order.id" :title="order.district||undefined">{{order.number}}</span>
          </div>
          <div class="card-options">
            <ATag v-if="row.status" :color="row.status==='SIMULATED'?'blue':'orange'">{{row.status==='SIMULATED'?'模拟成功':'模拟失败'}}</ATag>
            <ATag v-else-if="row.blocked" color="red">{{row.blocked}}</ATag>
            <ATag v-else-if="row.changed" color="orange">责任人已变化</ATag>
            <ATag v-else-if="row.updated" color="orange">工单已更新</ATag>
            <ATag v-else-if="row.previous" color="orange">{{row.previous}} 单已有记录</ATag>
            <button v-if="!result&&!row.blocked" type="button" :disabled="busy||!message.trim()" @click="previewCard(row)">预览通知</button>
          </div>
        </div>
      </div>
      <ReminderFeedback v-if="!result" :feedback="feedback" :busy="busy"/>
      <p v-else class="remind-message">{{result.results[0].message}}</p>
      <AAlert v-if="blocked&&!result" type="warning" show-icon>
        <template #message>本批次未催办，请先核对标记的接收人。
          <RouterLink v-if="recipients.some(r=>r.blocked?.includes('员工 ID'))" :to="{path:'/settings/employee-ids',query:{search:recipients.filter(r=>r.blocked).length===1?recipients.find(r=>r.blocked)?.no:undefined}}">去配置员工 ID</RouterLink>
        </template>
      </AAlert>
      <ACheckbox v-else-if="reviewNotice&&!result" v-model:checked="checked" :disabled="busy" class="warn-repeat">
        {{reviewNotice}}。我已核对接收人和正文，确认继续模拟催办
      </ACheckbox>
      <AAlert v-if="error" :message="error" show-icon type="warning"/>
    </template>
    <template v-if="chosen.length" #footer>
      <div class="remind-actions">
        <AButton v-if="result" type="primary" @click="close">关闭</AButton>
        <template v-else>
          <AButton :disabled="busy" @click="close">取消</AButton>
          <AButton type="primary" :loading="busy" :disabled="disabled" aria-label="确认催办" @click="confirm"><SendOutlined/>确认催办</AButton>
        </template>
      </div>
    </template>
  </AModal>
  <ReminderCard v-if="card&&!inline" :draft="card" @close="card=undefined"/>
</template>
<style scoped src="./reminder-dialog.css"></style>

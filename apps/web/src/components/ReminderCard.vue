<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue'
import {Alert as AAlert,Button as AButton,Modal as AModal,Spin as ASpin,Tag as ATag} from 'ant-design-vue'
import {RobotOutlined,ArrowLeftOutlined,CheckCircleOutlined} from '@ant-design/icons-vue'
import NoticeImage from './NoticeImage.vue'
import {request} from '../api/client'
import {dateText,type Models} from '../api/orders'

type Card=Models['ReminderCard']
const props=defineProps<{draft?:Omit<Card,'confirmed_at'|'legacy'>,path?:string}>()
const emit=defineEmits<{close:[],order:[number:string],received:[]}>()
const card=shallowRef<Card|undefined>(props.draft?{...props.draft,confirmed_at:'',legacy:false}:undefined)
const opened=ref(false),error=ref('')
const sending=ref(false),receiptError=ref(''),demoReceived=ref(false)
const received=computed(()=>demoReceived.value||card.value?.feedback?.state==='RECEIVED')
async function receive(){
  if(!props.path){demoReceived.value=true;return}
  if(card.value?.feedback?.state!=='PENDING'||sending.value)return
  sending.value=true
  receiptError.value=''
  try{
    const feedback=await request<Models['MockFeedback']>(props.path+'/mock-receive','POST',{action:'MOCK_RECEIVE'})
    card.value={...card.value,feedback}
    emit('received')
  }catch(e){receiptError.value=(e as Error).message}
  finally{sending.value=false}
}
const back=ref<HTMLButtonElement>(),notice=ref<HTMLElement>()
async function switchPage(show:boolean){
  opened.value=show
  await nextTick()
  if(show)back.value?.focus({preventScroll:true})
  else notice.value?.querySelector('button')?.focus({preventScroll:true})
}
let refreshTimer:number
async function loadCard(){
  if(!props.path||sending.value||card.value?.feedback?.state==='RECEIVED')return
  try{
    const data=await request<Card>(props.path)
    if(!sending.value&&!card.value?.feedback?.received_at)card.value=data
  }catch(e){if(!card.value)error.value=(e as Error).message}
}
onMounted(()=>{
  void loadCard()
  if(props.path)refreshTimer=window.setInterval(()=>{
    const due=card.value?.feedback?.next_at
    if(due&&!document.hidden&&Date.parse(due)<=Date.now())void loadCard()
  },15000)
})
onBeforeUnmount(()=>window.clearInterval(refreshTimer))
</script>
<template>
  <AModal open centered :z-index="1450" :footer="null" :width="opened?920:508" class="notice-preview" @cancel="emit('close')">
    <template #title>
      <div class="sender">
        <template v-if="opened">
          <button ref="back" class="back" type="button" aria-label="返回通知" @click="switchPage(false)"><ArrowLeftOutlined/></button>
          工单清单
        </template>
        <template v-else><RobotOutlined/>在途工单督办助手</template>
        <ATag color="cyan">本机{{path?'模拟':'预览'}}</ATag>
      </div>
    </template>
    <AAlert v-if="error" type="error" show-icon :message="error"/>
    <template v-else-if="card">
      <article v-if="!opened" ref="notice" class="brief">
        <NoticeImage :notice="card"/>
        <div class="card-actions">
          <AButton type="primary" ghost block size="large" class="view-orders" @click="switchPage(true)">查看工单</AButton>
          <AButton v-if="!path||card.feedback" type="primary" block size="large" :loading="sending"
            class="acknowledge" :class="{acknowledged:received}"
            :disabled="received" :aria-label="received?'已收到':'收到'" @click="receive">
            <CheckCircleOutlined/>{{received?'已收到':'收到'}}
          </AButton>
        </div>
        <div class="receipt-note" v-if="!path">{{demoReceived?'已收到（预览） · 关闭后重置，不写入回执。':'本机演示 · 可试点「收到」。保存的图片不含按钮。'}}</div>
        <template v-else-if="card.feedback">
          <div v-if="card.feedback.state==='RECEIVED'" class="receipt-note acknowledged">
            <b>反馈响应 · 已收到（模拟）</b>
            <div>{{dateText(card.feedback.received_at,true)}} · 已停止提醒</div>
          </div>
          <div v-else class="receipt-note">
            <b>反馈响应 · 待确认（模拟）</b>
            <div>每小时模拟提醒一次，点击「收到」后停止。</div>
            <div>已提醒 {{card.feedback.reminder_count}} 次 · 下次 {{dateText(card.feedback.next_at)}}</div>
            <div v-if="card.feedback.last_at">上次提醒 {{dateText(card.feedback.last_at,true)}}</div>
          </div>
        </template>
        <div v-else class="receipt-note">该历史通知未启用回执。</div>
        <AAlert v-if="receiptError" type="error" :message="receiptError" show-icon/>
      </article>
      <section v-else class="reminder-card">
        <header>
          <strong>{{card.recipient_role}}　{{card.recipient_name}}</strong>
          <span>共 {{card.order_count}} 张{{card.category==='BULK'?'大宗':'公众'}}工单</span>
          <time v-if="card.confirmed_at">催办时间　{{dateText(card.confirmed_at)}}</time>
        </header>
        <p class="instruction">{{card.message}}</p>
        <p v-if="card.legacy" class="legacy">历史记录仅展示当时留存的字段。</p>
        <div class="order-sheet" tabindex="0">
          <table aria-label="催办订单明细">
            <thead><tr><th>订单号</th><th class="wide">工单类型</th><th>所属区域</th><th>当前节点</th><th>订单状态</th><th class="wide">{{card.recipient_role}}</th></tr></thead>
            <tbody>
              <tr v-for="(line,index) in card.lines" :key="index">
                <td>
                  <button v-if="path&&!card.legacy" type="button" class="number" @click="emit('order',line.number)">{{line.number}}</button>
                  <strong v-else class="number">{{line.number}}</strong>
                  <small>{{line.type||'—'}}</small>
                </td>
                <td class="wide">{{line.type||'—'}}</td>
                <td>{{line.district||'—'}}</td><td>{{line.stage||'—'}}</td>
                <td><span v-if="line.status" class="line-state">{{line.status}}</span><template v-else>—</template></td>
                <td class="wide">{{card.recipient_name}}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
    <ASpin v-else/>
  </AModal>
</template>
<style scoped>
.sender,header{display:flex;align-items:center;gap:10px}
.sender{color:#122d47;font-size:16px;padding-right:25px}
.sender>.anticon{padding:9px;border-radius:11px;background:#e9f4ff;color:#116eb8;font-size:20px}
.brief{margin-top:0}
.brief .ant-btn{box-shadow:none;font-weight:550}
.card-actions{display:flex;gap:10px;margin-top:14px}
.card-actions .view-orders.ant-btn{background:transparent;color:#00788a;border-color:#00788a}
.card-actions .view-orders.ant-btn:hover{background:#f1fafb;color:#006778}
.card-actions .acknowledge.ant-btn:not(.acknowledged){color:#fff;background:#00788a;border-color:#00788a}
.card-actions .acknowledge.ant-btn:enabled:hover{background:#006879}
.card-actions .acknowledge.acknowledged.ant-btn:disabled{background:#eef0f3;border-color:#eef0f3;color:#717b87;cursor:default}
.receipt-note{margin-top:16px;font-size:13px;line-height:1.85;padding:12px;border-radius:8px;background:#f5f8fb;color:#536e82}
.receipt-note b{font-weight:600;color:#36516a}
.receipt-note.acknowledged,.receipt-note.acknowledged b{color:#006b65;background:#eaf8f4}
.reminder-card{color:#213c53;font-size:14px;line-height:1.6;overflow-wrap:anywhere;margin-top:17px}
header{gap:6px 18px;flex-wrap:wrap}
header strong{font-size:15px}
header span,time,.legacy,small{color:#60778a;font-size:13px}
time{margin-left:auto}
.instruction{white-space:pre-wrap;color:#1b4b5b;margin:10px 0 14px;padding:9px 13px;background:#eff8f8;border-radius:7px;max-height:18vh;overflow:auto}
.order-sheet{max-height:min(60vh,580px);overflow:auto;overscroll-behavior:contain;border:1px solid #e3ebef;border-radius:9px}
table{border-spacing:0;table-layout:fixed;width:100%;font-size:14px;line-height:1.5;text-align:left}
th{position:sticky;top:0;z-index:1;background:#edf5f8;color:#315671;font-size:13px;font-weight:600}
th:first-child{width:23%}th:nth-child(3){width:15%}th:nth-child(4){width:17%}
th,td{padding:11px 10px}
td{border-top:1px solid #e9eff3}
tr:hover td{background:#f5fafc}
.back,button.number{border:0;background:none;padding:0;cursor:pointer;font:inherit;color:#006e96;text-align:left}
.back{display:grid;place-items:center;width:30px;height:30px;background:#eef6f9;border-radius:8px}
.number,button.number{font-weight:600;overflow-wrap:anywhere;max-width:100%}button.number:hover{text-decoration:underline}
.line-state{display:inline-block;border:1px solid #cae6ec;background:#f2fafa;border-radius:5px;color:#096c78;font-size:13px;padding:0 5px}
small{display:none}
@media(max-width:680px){
 :global(.notice-preview .ant-modal-content){padding:15px}
 .sender{font-size:14px;gap:7px}.sender>.anticon{padding:6px}
 .brief p{font-size:16px}.brief strong{font-size:19px}
 .wide{display:none}small{display:block;font-weight:400;font-size:11px;margin-top:3px}
 header{gap:4px 12px}time{font-size:12px;width:100%}.order-sheet{max-height:56vh}
 th,td{padding:9px 4px;font-size:12px}th:first-child{width:36%}th:nth-child(3){width:20%}th:nth-child(4){width:22%}
 .line-state{font-size:12px;padding:0 2px}
}
</style>

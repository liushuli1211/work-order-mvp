<script setup lang="ts">
import {computed,nextTick,ref,shallowRef,watch} from 'vue'
import {useRouter,useRoute} from 'vue-router'
import {
  Button as AButton,Drawer as ADrawer,Textarea as ATextarea,Alert as AAlert,
  Switch as ASwitch,Segmented as ASegmented,Modal as AModal,Tooltip as ATooltip,message
} from 'ant-design-vue'
import {SettingOutlined,RightOutlined,FileSearchOutlined,BulbOutlined,
  ArrowUpOutlined,ArrowRightOutlined,FormOutlined,ArrowsAltOutlined,ShrinkOutlined,SwapOutlined,
  BellOutlined,ApartmentOutlined,UserSwitchOutlined,ReadOutlined,CloseOutlined,ReloadOutlined,
  LinkOutlined,DownOutlined,SafetyOutlined,CheckCircleOutlined,ExclamationCircleOutlined,LoadingOutlined} from '@ant-design/icons-vue'
import {analyze,useAssistant,modelMessage,type Category,type Report} from '../api/assistant'
import ModelSetup from './ModelSetup.vue'
import {allOrders,bulkRoles,dateText,type ReminderScope,type Order,type Models} from '../api/orders'
import BulkReminderDialog from './BulkReminderDialog.vue'
import ReminderDialog from './ReminderDialog.vue'
import AttentionActions from './AttentionActions.vue'

import AssistantMark from './AssistantMark.vue'
import AssistantThinking from './AssistantThinking.vue'
import AssistantResult from './AssistantResult.vue'
import {withThinking} from './useAssistantText'

type Role=keyof typeof bulkRoles
const {open,scope,scopeName,focus,online,connection}=useAssistant()
const router=useRouter(),route=useRoute()
const pageCategory=computed<Category>(()=>route.path==='/work-orders/bulk'||route.query.category==='BULK'?'BULK':'SINGLE')
const category=ref<Category>('SINGLE')
const categories=[{label:'公众工单',value:'SINGLE'},{label:'大宗工单',value:'BULK'}]
const draft=ref(''),asked=ref(''),busy=ref(false),error=ref(''),showSetup=ref(false),more=ref(false)
const report=shallowRef<Report>()
const keepScope=ref(true)
const preview=shallowRef<{ids:string[],snapshot:string,initialRole:Role}>()
const enabled=computed(()=>connection.value?.configured&&connection.value.synthetic&&connection.value.available)
const needsSelection=computed(()=>['/employees','/districts'].includes(route.path)&&!scope.value.snapshot)
const filters=computed(()=>keepScope.value&&pageCategory.value===category.value?focus.value?.filters??scope.value:{})
const listScope=computed(()=>!!filters.value.snapshot)
const listName=computed(()=>focus.value?.label||scopeName.value||'当前列表 · 全部页')
const reviewing=shallowRef<ReminderScope>()
const prepared=shallowRef<Order[]>()
const inlineReview=ref<{confirm:()=>Promise<void>}>()
const inReview=computed(()=>!!(reviewing.value||preview.value))
const submitting=ref(false)
const {reminderRevision}=useAssistant()
let changed=false
const phase=ref<'调用智能体中'|'操作中'|'待选择'|'待确认'|'已完成'|'已失败'|'已取消'|''>('')
const outcome=ref('')
const actionBusy=computed(()=>phase.value==='操作中')
function progress(state:typeof phase.value,note=''){phase.value=state;outcome.value=note}
const attention=computed(()=>{
  const r=report.value
  if(!r?.total||r.category!=='SINGLE'||!r.filters.snapshot||!r.filters.unchanged_before||!r.public_metrics)return
  const active=!!focus.value&&asked.value===focus.value.question
  if(!r.attention)return
  if(active&&focus.value&&Object.entries(focus.value.filters).some(([k,v])=>r.filters[k]!==v))return
  return {params:{...r.filters,snapshot:r.filters.snapshot},
    label:active?focus.value!.label:'最后变化或首次登记 ≤ '+dateText(r.filters.unchanged_before,true),period:focus.value?.period}
})
async function chooseOrders(extra:Record<string,string>,label:string,count:number){
  const target=attention.value,id=ticket
  if(!target||busy.value||actionBusy.value||!report.value)return
  const params={...target.params,...extra}
  progress('操作中','正在核对工单范围与责任人')
  try{
    const items=await allOrders(params,count)
    if(!open.value||id!==ticket||!report.value)return
    startPlan({...report.value,total:count,filters:params,context_id:undefined},label)
    prepared.value=items
    reviewing.value={params,restriction:label}
  }catch(e){if(id===ticket)progress('已失败',(e as Error).message)}
}
function openQueue(){
  const data=report.value
  if(!data?.queue)return
  open.value=false
  void router.push({path:data.category==='BULK'?'/work-orders/bulk':'/work-orders',query:{...data.filters,snapshot:data.snapshot??data.filters.snapshot}})
}
function showOrders(){
  if(!attention.value)return
  const {params}=attention.value
  if(focus.value)focus.value.view(params)
  else void router.push({path:'/work-orders',query:params})
  open.value=false
}
const bulk=computed(()=>category.value==='BULK')
const sample=computed(()=>bulk.value?
  [listScope.value?'这批订单按谁催能覆盖全部？':'处理中订单按谁催能覆盖全部？','缺工号的转给责任客户经理，新增几个人？','客户经理重名怎么办？']:
  [filters.value.unchanged_before?'哪些订单换过责任人？':'哪些工单超过两天没变化？','哪些订单缺少员工 ID 映射？','哪些订单有催办记录？'])

const usual=computed(()=>[...sample.value,'催办中心还有谁没点收到？','哪些订单没催过，谁在负责？',
  ...(!bulk.value?['近 7 天谁的催办时效偏慢？']:[])])
const rules=computed(()=>[bulk.value?'多个节点如何排序？':'最终责任人如何确定？','导入工单时哪些字段必填？',
  '同一人多单怎么合并？','点击收到就代表办结了吗？','能判断工单是否超时吗？'])
const icons=[ApartmentOutlined,UserSwitchOutlined,ReadOutlined,BellOutlined,FileSearchOutlined,UserSwitchOutlined]
const showRules=ref(false),wide=ref(false),briefOpen=ref(false)
const chat=ref<HTMLElement>(),current=ref<HTMLElement>()
const pending=ref('')
const thread=shallowRef<{id:number,question:string,data:Report}[]>([])
const welcome=computed(()=>!asked.value&&!pending.value&&!briefOpen.value&&!report.value?.feedback)
const prompts=computed(()=>{
  const list=showRules.value?rules.value:usual.value
  return list.map((text,i)=>({text,icon:icons[i]})).filter(item=>item.text!==asked.value)
})
const nextQuestion=computed(()=>{
  const list=usual.value
  if(report.value?.queue)return report.value.total?'帮我催办这批工单':'查看全部范围的工单数量'
  if(phase.value==='已完成'&&report.value?.task?.kind==='REVIEW')return '催办中心还有谁没点收到？'
  if(!report.value?.task&&report.value?.headline.startsWith('建议先核对'))return '帮我催办这批工单'
  if(attention.value)return list[4]
  if(bulk.value&&report.value?.fallback&&asked.value!==list[1])return list[1]
  return asked.value===list[3]?list[4]:list[3]
})
function pendingFeedback(){
  open.value=false
  void router.push({path:'/reminders',query:{...(bulk.value?{category:'BULK'}:{}),feedback:'PENDING'}})
}
const follow=computed(()=>Object.keys(report.value?.filters??{}).some(k=>k!=='snapshot'&&!(k in filters.value)))
let ticket=0
function clearKey(){showSetup.value=false}
function showConnection(){showSetup.value=true}
function update(result:Report){
  report.value=result
  category.value=result.category
  connection.value=result.connection
}

async function scrollToQuestion(){
  await nextTick()
  const container=chat.value,turn=current.value
  if(container)container.scrollTop=turn&&thread.value.length?
    container.scrollTop+turn.getBoundingClientRect().top-container.getBoundingClientRect().top-12:0
}
async function runTool(data:Report,id:number){
  const task=data.task
  if(!task)return
  if(task.kind==='CHOOSE'||task.kind==='BLOCKED'){
    progress(task.kind==='CHOOSE'?'待选择':'已失败',task.label)
    return
  }
  progress('操作中',task.kind==='LIST'?'打开筛选后的工单列表':
    (task.tool?'智能体已调用催办工具 · ':'')+'正在核对 '+data.total+' 张工单'+(task.people?'、'+task.people+' 名接收人':''))
  try{
    // Only display the reviewed selection in the turn that requested it.
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      await new Promise<void>(resolve=>window.setTimeout(resolve,600))
    if(id!==ticket||!open.value)return
    if(task.kind==='LIST'){
      await router.push({path:data.category==='BULK'?'/work-orders/bulk':'/work-orders',query:data.filters})
      message.success('已完成 · 已打开工单列表')
      open.value=false
      return
    }
    const snapshot=data.snapshot??data.filters.snapshot
    if(!snapshot)throw Error('请刷新后重新选择工单。')
    if(data.category==='BULK'){
      if(!data.record_ids?.length||!task.role)throw Error('缺少订单或接收人，未发起催办。')
      preview.value={ids:data.record_ids,snapshot,initialRole:task.role}
    }else{
      const ids=task.work_order_ids
      if(!ids?.length||!task.scope_total)throw Error('当前范围没有可催办工单。')
      const params={...data.filters,snapshot}
      const items=await allOrders(params,task.scope_total)
      if(id!==ticket||!open.value)return
      const byId=new Map(items.map(row=>[row.work_order_id,row]))
      const selected=ids.map(key=>byId.get(key)).filter((o):o is Order=>!!o)
      if(selected.length!==ids.length||!selected.length)throw Error('分析范围已变化，请刷新后重试。')
      prepared.value=selected
      reviewing.value={params,restriction:task.label}
    }
  }catch(e){if(id===ticket)progress('已失败',(e as Error).message)}
}
function toolReady(){
  progress('待确认','核对清单后，可直接回复「确认催办」')
}
function toolFailed(reason:string){
  submitting.value=false
  progress('已失败',reason)
}
function resetPlan(){
  preview.value=undefined;reviewing.value=undefined;prepared.value=undefined
}
function toolDone(total:number){
  submitting.value=false
  changed=true
  resetPlan()
  if(report.value){
    progress('已完成','已写入催办中心，仅本机模拟。')
    report.value={...report.value,headline:report.value.total+' 张工单已完成模拟催办',
      detail:'按接收人合并为 '+total+' 条模拟通知。未向钉钉发送消息。'}
  }
}
function closeTool(){
  if(submitting.value||!inReview.value)return
  resetPlan()
  if(phase.value==='待确认'||phase.value==='已失败'){
    progress('已取消','已关闭本次核对。')
    if(report.value)report.value={...report.value,headline:'本次核对已结束',detail:'可以重新指定核对范围或接收人。'}
  }
}
function beginSubmit(){submitting.value=true;progress('操作中','正在按人合并并记录模拟催办')}
function openRecords(){
  open.value=false
  void router.push({path:'/reminders',query:bulk.value?{category:'BULK'}:{}})
}
let lastRequest:Models['AssistantRequest']|undefined
async function ask(value:string,local=false,retry=false){
  const question=value.trim()
  if(busy.value||actionBusy.value||(!question&&!local))return
  if(!local&&inReview.value&&/^(?:取消|取消催办|算了|先不催了)[。！!]*$/.test(question)){
    draft.value='';closeTool();return
  }
  if(!local&&/^(?:确认|确定|确认催办|确认发送|确认模拟催办|确认执行|就这样催)[。！!]*$/.test(question)){
    draft.value=''
    if(!inlineReview.value||phase.value!=='待确认'){
      error.value='没有待确认的清单，请先指定要催办的工单。';return
    }
    error.value=''
    await inlineReview.value.confirm()
    if(phase.value==='待确认')outcome.value='请先勾选清单中的重复催办提示，再确认。'
    return
  }
  closeTool()
  const id=++ticket
  const continuing=!!question&&follow.value&&!/全部范围|换成全部|不限|不限定/.test(question)
  // A comparative question on the people page refers to the group, even when the first
  // row is preselected for the detail pane. Never expand a reminder command this way.
  const compareStaff=route.path==='/employees'&&category.value==='SINGLE'&&/谁|哪些人|哪些责任人|哪些员工/.test(question)&&
    /时效|偏慢|比较慢|最慢/.test(question)&&!/(?:帮我|替我|直接).*(?:催办他们|催单|提醒他们)/.test(question)
  const params={...(compareStaff?scope.value:continuing?report.value?.filters:filters.value)}
  if(compareStaff)delete params.employee_id
  const context_id=local||compareStaff||/全部范围|换成全部|不限|不限定/.test(question)?undefined:report.value?.context_id
  const input:Models['AssistantRequest']=retry&&lastRequest?{...lastRequest,retry:true}:{category:category.value,filters:params,question,context_id}
  const delegated=!local&&!/列出|待催办|待处理|待跟进|待办理|待催单/.test(question)&&/帮我|替我|代我|给我|直接|发起催办|执行|打开.*(?:工单|清单|列表)|按.+催办|^(?:只|就|先|请)催|^(?:催单|催办$|催一下)|(?:按|照)(?:刚才|上面|你说的|这个方案)|提[个下]醒|提醒他们|督促|跟进一下|就这么办|就这样办/.test(question)
  progress(delegated?'调用智能体中':'')
  lastRequest=input
  error.value='';busy.value=true;more.value=false
  pending.value=local?'':question
  if(!local){draft.value='';void scrollToQuestion()}
  try{
    const result=await withThinking(analyze({...input,model:!local&&online.value&&!!enabled.value}),!local)
    if(id!==ticket)return
    if(!retry&&asked.value&&report.value){
      thread.value=[...thread.value.slice(-9),{id,question:asked.value,data:report.value}]
    }
    update(result);asked.value=local?'':question;showRules.value=false
    if(result.task)void runTool(result,id)
    else if(result.queue)progress('')
    else if(delegated)progress(result.knowledge?'已失败':'已完成',result.knowledge?'没有执行工单操作':'已查询工单，未发起催办。')
  }catch(e){
    if(id===ticket){error.value=modelMessage((e as Error).message);if(delegated)progress('已失败','未完成本次操作');if(!local)draft.value=question}
  }finally{
    if(id===ticket){busy.value=false;pending.value='';void scrollToQuestion()}
  }
}
function submitKey(event:KeyboardEvent){
  if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.keyCode===229)return
  event.preventDefault()
  void ask(draft.value)
}
function refresh(next=category.value,launch=false){
  if(submitting.value)return
  resetPlan()
  ticket++;busy.value=false;asked.value='';report.value=undefined;category.value=next;error.value='';draft.value=''
  progress('');pending.value=''
  thread.value=[];briefOpen.value=false;showRules.value=false;more.value=false
  lastRequest=undefined
  if(launch&&focus.value){
    connection.value=focus.value.connection
    if(focus.value.result){
      const item=focus.value
      update(item.result!)
      asked.value=item.question
      lastRequest={category:next,filters:item.filters,home:true}
      return
    }
    void ask(focus.value.question)
    return
  }
  void ask(route.path==='/reminders'?'催办中心还有谁没点收到？':'',true)
}
let suspended=false
watch(open,show=>{
  ticket++;busy.value=false;clearKey()
  if(!show&&submitting.value){open.value=true;return}
  if(!show&&changed){changed=false;reminderRevision.value++}
  if(!show)closeTool()
  if(!show){suspended=!!asked.value&&!pending.value&&!actionBusy.value;focus.value=undefined;return}
  if(suspended&&!focus.value&&report.value){suspended=false;return}
  keepScope.value=true
  refresh(pageCategory.value,true)
})
watch(scope,()=>{suspended=false;if(open.value){focus.value=undefined;refresh(pageCategory.value)}})
function switchCategory(value:string|number){
  if(value==='BULK'||value==='SINGLE'){keepScope.value=true;refresh(value)}
}
function view(number:string,kind=category.value){
  if(kind==='SINGLE'&&focus.value){
    focus.value.view({...focus.value.filters,order_no:number})
    open.value=false
    return
  }
  open.value=false
  void router.push(kind==='BULK'?{path:'/work-orders/bulk',query:{search:number}}:{path:'/work-orders',query:{order_no:number}})
}
function startPlan(data:Report,label:string,role?:Role){
  report.value={...data,task:{kind:'REVIEW',label,role},plans:undefined,attention:undefined,
    advice:undefined,evidence:[],source:'LOCAL',fallback:undefined,
    headline:'已选中 '+data.total+' 张'+(role?'大宗':'公众')+'工单',
    detail:label,basis:'仅限本次选择的工单。'}
  progress('操作中','正在核对接收人')
  void scrollToQuestion()
}
function review(role:Role){
  const data=report.value
  const plan=data?.plans?.find(p=>p.role===role)
  if(!data?.snapshot||!data.record_ids||!plan||plan.blocked||busy.value||actionBusy.value)return
  startPlan(data,'按'+bulkRoles[role]+'合并，每人一条。',role)
  preview.value={ids:data.record_ids,snapshot:data.snapshot,initialRole:role}
}
</script>
<template>
  <ATooltip title="AI 督办助手">
    <AButton class="assistant-entry" aria-label="AI 督办助手" :disabled="needsSelection" @click="open=true">
      <AssistantMark/><span class="entry-text">AI 助手</span>
    </AButton>
  </ATooltip>
  <ADrawer :open="open" @close="!submitting&&(open=false)" placement="right" :closable="false" root-class-name="guide-drawer"
    :width="wide?'min(740px, calc(100vw - 28px))':'min(510px, calc(100vw - 28px))'"
    :mask-style="{background:'rgba(15,43,62,.17)'}" :body-style="{padding:0,display:'flex',flexDirection:'column',overflow:'hidden'}"
    aria-label="AI 督办助手" destroy-on-close>
    <div class="assistant-body" :class="{'on-welcome':welcome,wide}">
      <header class="topbar">
        <h2><AssistantMark/>AI 督办助手</h2>
        <ATooltip title="新对话"><button aria-label="新对话" :disabled="submitting" @click="focus=undefined;refresh()"><FormOutlined/></button></ATooltip>
        <ATooltip v-if="connection?.available" title="模型设置">
          <button aria-label="模型设置" @click="showConnection"><SettingOutlined/></button>
        </ATooltip>
        <ATooltip :title="wide?'还原窗口':'展开窗口'">
          <button class="resize" :aria-label="wide?'还原窗口':'展开窗口'" @click="wide=!wide"><ShrinkOutlined v-if="wide"/><ArrowsAltOutlined v-else/></button>
        </ATooltip>
        <i></i>
        <button aria-label="关闭助手" :disabled="submitting" @click="open=false"><CloseOutlined/></button>
      </header>
      <div class="assistant-chat" ref="chat">
        <div v-if="welcome" class="welcome">
          <div class="intro">
            <AssistantMark large/>
            <h1>今天想跟进哪些工单？</h1>
            <p v-if="report"><span class="live"></span>{{listScope?'已关联当前列表':'已关联'}} {{report.total}} 张{{bulk?'大宗':'公众'}}工单</p>
            <p v-else>{{error?'暂时无法读取工单':'正在读取当前工单…'}}</p>
          </div>
          <button v-if="report" class="brief answer" @click="briefOpen=true">
            <span><BulbOutlined/>本地速览</span>
            <b>{{report.headline}}</b>
            <RightOutlined/>
          </button>
        </div>
        <template v-else>
          <div v-if="thread.length" class="past">
            <details v-for="item in thread" :key="item.id">
              <summary><DownOutlined/><span>{{item.question}}</span><small>上文</small></summary>
              <AssistantResult :data="item.data" historical @order="num=>view(num,item.data.category)"/>
            </details>
          </div>
          <section class="current" ref="current" aria-live="polite">
            <p v-if="pending||asked" class="question">{{pending||asked}}</p>
            <button v-else-if="briefOpen" class="back" @click="briefOpen=false;more=false"><ArrowRightOutlined/>收起速览</button>
            <div v-if="busy" class="thinking" role="status">
              <div class="thinking-title">
                <span class="thinking-icon"><AssistantMark/></span>
                <b v-if="phase==='调用智能体中'">{{online&&enabled?'调用智能体中':'正在核对本机工单'}}</b>
                <AssistantThinking v-else/>
              </div>
              <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i></div>
            </div>
            <div v-if="phase&&!busy" class="agent-status" :class="{warn:phase==='已失败'||phase==='已取消'}" role="status">
              <LoadingOutlined v-if="actionBusy"/><CheckCircleOutlined v-else-if="phase==='已完成'"/>
              <ExclamationCircleOutlined v-else/>
              <b>{{phase}}</b><span>{{outcome}}</span>
            </div>
            <AssistantResult v-if="!busy&&report" :key="thread.length+asked" :data="report"
              :animate="!!asked&&!error&&!report.task&&!report.cache_hit" @order="view" @review="review" @pending="pendingFeedback"
              @ask="ask" @list="openQueue">
              <template #retry>
                <button v-if="asked&&enabled&&online&&report.retryable"
                  class="cloud-retry" aria-label="重试云端分析" @click="ask(asked,false,true)"><ReloadOutlined/>重试云端分析</button>
              </template>
              <BulkReminderDialog v-if="preview" ref="inlineReview" inline restricted v-bind="preview" @close="closeTool" @recorded="toolDone"
                @ready="toolReady" @failed="toolFailed" @submitting="beginSubmit"/>
              <ReminderDialog v-else-if="reviewing" ref="inlineReview" inline :orders="prepared??[]" :scope="reviewing" @close="closeTool"
                @ready="toolReady" @completed="toolDone" @failed="toolFailed" @submitting="beginSubmit"/>
              <div class="agent-choices" v-if="phase==='已完成'&&report.task?.kind==='REVIEW'">
                <button @click="openRecords">查看催办记录 <ArrowRightOutlined/></button>
              </div>
              <AttentionActions v-if="attention&&!report.queue" :data="report" :label="attention.label" :period="attention.period"
                @review="chooseOrders" @list="showOrders"/>
              <div class="agent-choices" v-if="report.task?.choices?.length">
                <button v-for="choice in report.task.choices" :key="choice" @click="ask(choice)">{{choice}} <ArrowRightOutlined/></button>
              </div>
            </AssistantResult>
          </section>
        </template>
        <AAlert v-if="error" type="error" class="error" :message="error" show-icon>
          <template #action>
            <AButton v-if="focus&&error.includes('刷新')" size="small" @click="focus.refresh();open=false">刷新数据</AButton>
            <AButton v-else size="small" @click="draft?ask(draft):refresh()"><ReloadOutlined/>重试</AButton>
          </template>
        </AAlert>
        <div v-if="!busy&&!actionBusy&&(welcome||more||(!asked&&!briefOpen))" class="prompts">
          <div class="group-title">
            {{showRules?'业务规则':'推荐提问'}}
            <button @click="showRules=!showRules"><SwapOutlined/>换一换</button>
          </div>
          <button v-for="p in prompts" :key="p.text" @click="ask(p.text)" class="suggestion">
            <span class="symbol"><component :is="p.icon"/></span><span>{{p.text}}</span><ArrowRightOutlined/>
          </button>
        </div>
        <div v-else-if="!busy&&!actionBusy&&!inReview" class="followups">
          <button class="next" @click="ask(nextQuestion)">{{nextQuestion}}<ArrowRightOutlined/></button>
          <button class="others" @click="more=true">更多问题 <DownOutlined/></button>
        </div>
      </div>
      <footer class="composer">
        <div class="context" v-if="listScope||follow">
          <span v-if="listScope"><LinkOutlined/>{{report?.follow_up&&!report.filters.employee_id&&route.path==='/employees'?'责任人分析 · 同组比较':listName}}<button :disabled="busy" @click="focus=undefined;keepScope=false;refresh()" aria-label="取消列表范围"><CloseOutlined/></button></span>
          <button v-if="follow" :disabled="busy" @click="refresh()">清除追问条件 <CloseOutlined/></button>
        </div>
        <form @submit.prevent="ask(draft)">
          <ATextarea v-model:value="draft" :bordered="false" :maxlength="240" :disabled="busy||actionBusy" @keydown="submitKey"
            :auto-size="{minRows:1,maxRows:4}" aria-label="输入督办问题"
            :placeholder="phase==='待确认'?'回复「确认催办」或「取消」…':follow?'沿用以上条件继续问…':asked?'继续提问…':'问问工单进展、催办对象或业务规则…'"/>
          <div class="composer-tools">
            <ASegmented :disabled="submitting" :options="categories" :value="category" @change="switchCategory"/>
            <label v-if="enabled" class="model"><ASwitch v-model:checked="online" size="small" :disabled="busy" aria-label="使用云端分析"/>云端分析</label>
            <button v-else-if="connection?.available&&connection.synthetic" type="button" @click="showConnection" class="model" aria-label="配置云端分析">
              <SettingOutlined/>云端分析
            </button>
            <span v-else class="model">本地分析</span>
            <button class="send" type="submit" :disabled="!draft.trim()||busy||actionBusy" aria-label="提问"><ArrowUpOutlined/></button>
          </div>
        </form>
        <small><SafetyOutlined/><template v-if="enabled&&online">深度思考已开启 · 仅限虚拟工单，请勿输入敏感信息</template>
          <template v-else-if="connection?.available&&!connection.synthetic">存在非演示数据，已停用云端模型</template>
          <template v-else>本地分析，未调用大模型 · 仅模拟催办</template>
        </small>
      </footer>
    </div>
  </ADrawer>
  <AModal centered :open="showSetup" title="模型设置" :width="450" @cancel="clearKey" :footer="null" destroy-on-close>
    <ModelSetup v-if="showSetup" @done="clearKey"/>
  </AModal>
</template>
<style scoped src="./assistant.css"></style>

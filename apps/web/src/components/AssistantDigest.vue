<script setup lang="ts">
import {computed,shallowRef,ref,watch,onBeforeUnmount} from 'vue'
import {ArrowRightOutlined,SendOutlined,ReloadOutlined} from '@ant-design/icons-vue'
import AssistantMark from './AssistantMark.vue'
import AssistantThinking from './AssistantThinking.vue'
import {useAssistantText,withThinking} from './useAssistantText'
import ReminderDialog from './ReminderDialog.vue'
import {analyze,modelMessage,scopeOf,useAssistant,type Category,type Report,type Scope} from '../api/assistant'
import {dateText,type OrderParams,type ReminderScope} from '../api/orders'

const props=defineProps<{
  category:Category,snapshot:string,total:number,lastImport?:string|null,asOf?:string,
  label?:string,params?:OrderParams,days?:number,cutoff?:string,period?:string
}>()
const emit=defineEmits<{refresh:[],view:[params:Scope]}>()
const assistant=useAssistant()
const digest=shallowRef<Report>(),reviewing=shallowRef<ReminderScope>(),failure=ref('')
const compact=computed(()=>!!props.label)
const scope=computed(()=>scopeOf(props.params??{},props.snapshot))
const publicOrders=computed(()=>props.category==='SINGLE')
// The list filter is inclusive. The default is strictly over 48 hours, while
// the district's explicit “≥ N 天” uses the exact cutoff computed on that page.
const threshold=computed(()=>props.cutoff?'至少 '+props.days+' 天':'超过 2 天')
const inactive=computed(()=>!!digest.value?.total&&publicOrders.value)
const label=computed(()=>(props.label??'公众工单')+' · '+threshold.value+'未变化')
const stale=computed(()=>!!(props.lastImport&&digest.value?.filters.unchanged_before&&
  Date.parse(props.lastImport)<=Date.parse(digest.value.filters.unchanged_before)))
const title=computed(()=>{
  if(failure.value)return failure.value
  const d=digest.value
  if(!d)return ''
  if(!publicOrders.value)return d.headline
  if(!d.total)return '当前没有'+threshold.value+'未见变化的工单'
  return d.total+' 张工单'+threshold.value+'未见变化，涉及 '+d.public_metrics?.owners+' 位责任人'
})
const hint=computed(()=>stale.value?'最近导入较早，请先更新数据':digest.value?.public_metrics?.reassigned?
  '其中 '+digest.value.public_metrics.reassigned+' 张曾更换责任人':'')
const thinking=computed(()=>!digest.value&&!failure.value)
const suggestion=computed(()=>modelMessage(digest.value?.advice||digest.value?.notice||''))
const cloud=computed(()=>digest.value?.source==='DEEPSEEK')
const {text,cursor}=useAssistantText(()=>[title.value,hint.value,suggestion.value],()=>!!digest.value&&!compact.value)
const retry=ref(0)
const filters=computed<Scope>(()=>({...scope.value,...digest.value?.filters}))
const refresh=()=>emit('refresh')
onBeforeUnmount(()=>{
  if(compact.value&&assistant.scopeName.value===props.label){
    assistant.scope.value={}
    assistant.scopeName.value=''
  }
})
function review(params:Scope,restriction:string){
  reviewing.value={params,restriction}
}
function inspect(){
  const d=digest.value
  if(failure.value){refresh();return}
  if(!d)return
  const result=!compact.value&&(cloud.value||d.notice)?d:undefined
  if(!publicOrders.value&&!result){assistant.open.value=true;return}
  const question=!publicOrders.value?'这批大宗订单有哪些需要优先核对？':inactive.value?
    '这批工单'+threshold.value+'未见更新，催办前先核对什么？':
    '有没有'+threshold.value+'未见变化的工单？'
  assistant.inspect({label:publicOrders.value?label.value:'大宗工单 · 首页分析',question,filters:filters.value,connection:d.connection,result,
    period:[props.period,stale.value?'最近一次导入在 '+dateText(props.lastImport)+'，请先更新数据。':''].filter(Boolean).join(' '),
    view:p=>emit('view',p),review,refresh})
}
function resetSelection(){
  reviewing.value=undefined
  refresh()
}
watch([scope,()=>props.cutoff,()=>props.category,()=>!compact.value&&assistant.online.value,
  ()=>!compact.value&&assistant.homeRevision.value,retry],async([base,cutoff,category,model,,attempt],old,cleanup)=>{
  let live=true
  cleanup(()=>{live=false})
  digest.value=undefined;failure.value=''
  if(compact.value)assistant.context(base,base.snapshot,props.label)
  if(!props.total)return
  const now=props.asOf?Date.parse(props.asOf):Date.now()
  const params=category==='BULK'?{snapshot:base.snapshot}:
    {...base,unchanged_before:cutoff??new Date(now-48*3600000-1).toISOString()}
  try{
    const report=await withThinking(analyze({category,filters:params,...(compact.value?{}:
      {home:true,model,retry:!!attempt&&attempt!==old?.[5]})}),!compact.value)
    if(live)digest.value=report
  }catch(e){if(live)failure.value=(e as Error).message}
},{immediate:true})
</script>
<template>
  <div v-if="total&&(!compact||!thinking)" :class="compact?'insight-mini':'insight'">
    <button class="insight-main" :aria-label="(publicOrders?label:'大宗工单')+' · '+(failure?'刷新督办提示':'督办提示 AI 分析')"
      :disabled="thinking" :title="thinking||cursor>=0?undefined:(compact?label+' · ':'')+title+(hint?' · '+hint:'')" @click="inspect">
      <span class="insight-label"><AssistantMark/>督办提示</span>
      <template v-if="compact">
        <span class="focus-name" v-if="!failure">{{props.label?.split(' · ')[0]}}</span>
        <b v-if="digest">{{digest.total}}</b><ReloadOutlined v-if="failure"/><ArrowRightOutlined v-else/>
      </template>
      <template v-else>
        <span class="insight-text" :class="{'with-hint':hint||(thinking&&publicOrders)}" role="status" aria-atomic="true" :aria-busy="cursor>=0">
          <AssistantThinking v-if="thinking"/>
          <template v-else>
            <span :class="{'assistant-caret':cursor===0}">{{text[0]}}</span>
            <small v-if="text[1]" class="aside" :class="{'assistant-caret':cursor===1}">{{text[1]}}</small>
            <span v-if="text[2]" class="insight-advice" :class="{warning:!cloud,'assistant-caret':cursor===2}">
              <b>{{cloud?'云端分析':'本地分析'}}</b>{{text[2]}}
            </span>
            <small v-else-if="!failure&&!suggestion&&cursor<0" class="origin">本地分析</small>
          </template>
        </span>
        <span v-if="!thinking" class="insight-open">{{failure?'刷新':cloud?'查看分析':!publicOrders?'打开助手':inactive?'AI 分析':'查看分析'}} <ArrowRightOutlined/></span>
      </template>
    </button>
    <button v-if="!compact&&digest?.retryable" class="insight-retry" @click="retry++"><ReloadOutlined/> 重试云端</button>
    <button v-if="!compact&&inactive" class="insight-remind" aria-label="去催办" @click="review(filters,label)"><SendOutlined/>去催办</button>
  </div>
  <ReminderDialog v-if="reviewing" :orders="[]" :scope="reviewing" @refresh="resetSelection" @close="reviewing=undefined"/>
</template>
<style scoped>
.insight,.insight-main,.insight-label,.insight-open,.insight-remind{display:flex;align-items:center}
/* Reserve the action row while its result is pending. */
.insight{min-height:calc(1.5em + 30px)}
.insight{width:calc(100% - 12 * var(--u));margin:0 calc(6 * var(--u)) calc(16 * var(--v));border:1px solid #d2e9ed;border-radius:12px;gap:17px;color:#224660;font-size:var(--font);padding:8px 14px 8px 19px;line-height:1.55}
.insight-main{flex:1;gap:16px;text-align:left;min-width:0}
.insight-main:disabled{cursor:default}
.insight-label,.insight-open,.insight-remind{gap:7px;color:#006f80;white-space:nowrap;font-weight:600}
.insight-label{padding-right:16px;border-right:1px solid #c2dfe5}
.insight-label .spark{font-size:21px}
.insight-open{margin-left:auto;font-size:.94em}
.insight-main:hover .insight-open{color:#005966;text-decoration:underline;text-underline-offset:4px}
.insight-text{flex:1;min-width:0;overflow-wrap:anywhere}
.insight-text small{font-size:.93em;color:#526d82;margin-left:12px}
.insight-advice{display:block;margin-top:5px;color:#146675;line-height:1.65}
.insight-advice b,.insight-text .origin{display:inline-block;padding:0 6px;color:#186472;font-size:12px;background:#daf1f1;line-height:20px;border-radius:5px;white-space:nowrap}
.insight-advice b{margin-right:8px}
.insight-advice.warning{color:#8d5515}
.insight-retry{white-space:nowrap;font-size:13px;color:#00788a}
.insight-remind{background:#00798a;color:#fff;padding:6px 14px;border-radius:9px;font-size:.94em}
.insight-remind:hover{background:#006775}
.insight-mini .insight-main{background:linear-gradient(110deg,#eafaf7,#eff5ff);border:1px solid #c7e3ea;border-radius:10px;gap:8px;line-height:20px;height:35px;padding:0 12px;color:#087686;font-size:14px;white-space:nowrap}
.insight-mini .insight-label{padding:0;border:0;gap:5px}
.focus-name{max-width:7em;overflow:hidden;text-overflow:ellipsis;color:#547388;font-size:13px}
.insight-mini b{font-variant-numeric:tabular-nums;background:#d6efef;border-radius:6px;font-size:13px;padding:0 6px}
.insight-mini .insight-main:hover{border-color:#70bac8}
@media(max-width:1080px){.focus-name{display:none}}
@media(max-width:1050px){
  .insight-text.with-hint{min-height:calc(3em + 1px)}
  .insight-text small.aside{display:block;margin:1px 0 0}
  .insight-text .origin{display:none}
}
@media(max-width:767px){
  .insight-mini{margin-left:auto}
  .insight-mini .insight-main{font-size:13px;padding:0 9px;gap:6px}
  .insight-mini .insight-main>.anticon{display:none}
  .insight{width:100%;margin:0 0 12px;padding:11px 13px;display:grid;grid-template-columns:1fr auto;gap:8px;position:relative}
  .insight-main{display:grid;grid-column:1/3;grid-template-columns:1fr auto;gap:9px;margin:0}
  .insight-label{border:none;min-height:30px}
  .insight-text{grid-column:1/3;grid-row:2}
  .insight-retry{grid-column:1/3;text-align:left}
  .insight:has(.insight-remind) .insight-open{margin-right:93px}
  .insight-remind{position:absolute;right:12px;top:10px;padding:5px 10px;gap:5px}
}
@media(max-width:386px){.insight-mini .insight-label .spark{display:none}.insight-mini .insight-main{gap:4px;padding-inline:6px}}
</style>

<script setup lang="ts">
import {computed,ref} from 'vue'
import {Alert as AAlert,Tooltip as ATooltip,message} from 'ant-design-vue'
import {ArrowRightOutlined,RightOutlined,DownOutlined,CopyOutlined,FileTextOutlined,SafetyOutlined,
  CheckOutlined,InfoCircleOutlined} from '@ant-design/icons-vue'
import {bulkRoles} from '../api/orders'
import {modelMessage,type Report} from '../api/assistant'
import EmployeeFollowUp from './EmployeeFollowUp.vue'
import AssistantMark from './AssistantMark.vue'
import {useAssistantText} from './useAssistantText'

const props=defineProps<{data:Report,historical?:boolean,animate?:boolean}>()
const emit=defineEmits<{order:[number:string],review:[role:keyof typeof bulkRoles],pending:[],ask:[question:string],list:[]}>()
const {text,cursor,finish}=useAssistantText(
  ()=>[props.data.headline,props.data.detail,modelMessage(props.data.advice??'')],
  ()=>!!props.animate&&!props.historical)
const expanded=ref(false),copied=ref(false)
const orders=computed(()=>props.data.evidence.slice(0,expanded.value?12:4))
const fields:Record<string,string>={order_stage:'当前节点',order_status:'订单状态',stage_name:'曾有环节',district:'区县',
  user_location:'用户归属地',status_text:'状态说明',search:'搜索',order_no:'订单号',owner:'责任人',accepting_department:'受理部门',
  serial_no:'流水号',status_code:'状态原码',work_order_type:'工单类型',business_type:'业务类型',cross_month_raw:'是否跨月'}
const labels=computed(()=>Object.entries(props.data.filters).filter(([k])=>fields[k]).map(([k,v])=>fields[k]+' · '+v))
const source=computed(()=>props.data.task?.tool?'云端智能体':props.data.task?'本机操作':props.data.knowledge?'业务规则':props.data.source==='DEEPSEEK'?'云端分析':'本地分析')
async function copy(){
  const {headline,detail,advice,plans,total,basis}=props.data
  try{
    const rows=plans?.map(p=>bulkRoles[p.role]+'　覆盖 '+p.covered+'/'+total+' 张，'+p.people+' 人，'+p.blocked+' 张待核')??[]
    await navigator.clipboard.writeText([labels.value.join(' / '),headline,detail,...rows,advice&&modelMessage(advice),basis].filter(Boolean).join('\n'))
    copied.value=true
    message.success('已复制分析摘要')
    setTimeout(()=>{copied.value=false},1800)
  }catch{message.warning('浏览器未允许复制，请选择文字后手动复制。')}
}
</script>
<template>
  <article class="result" :class="{answer:!historical,listed:!!data.queue}" :aria-busy="cursor>=0">
    <div class="byline"><AssistantMark/>督办助手<span class="source">{{source}}</span>
      <small v-if="data.feedback">当前分类 · 全部通知</small>
      <small v-else-if="!data.knowledge">{{data.category==='BULK'?'大宗':'公众'}}工单 · {{data.total}} 张</small>
      <button v-if="cursor>=0" type="button" class="show-all" @click="finish">显示全文</button>
      <ATooltip v-else :title="copied?'已复制':'复制摘要'"><button type="button" aria-label="复制分析摘要" class="copy" @click="copy"><CheckOutlined v-if="copied"/><CopyOutlined v-else/></button></ATooltip>
    </div>
    <div v-if="labels.length" class="labels"><span v-for="item in labels" :key="item">{{item}}</span></div>
    <h3 :class="{'assistant-caret':cursor===0}">{{text[0]}}</h3>
    <p v-if="text[1]" :class="{'assistant-caret':cursor===1}">{{text[1]}}</p>
    <div v-if="text[2]" class="advice"><b><AssistantMark/> 督办建议</b><p :class="{'assistant-caret':cursor===2}">{{text[2]}}</p></div>
    <template v-if="cursor<0">
      <AAlert v-if="data.notice" class="notice" type="warning" :message="modelMessage(data.notice)" show-icon>
        <template v-if="!historical" #description><slot name="retry"/></template>
      </AAlert>
      <slot/>
      <EmployeeFollowUp v-if="data.follow_up" :stats="data.follow_up" chat/>
      <div v-if="data.feedback" class="numbers">
        <div><b>{{data.feedback.pending}}</b>待确认通知</div>
        <div><b>{{data.feedback.received}}</b>已收到</div>
        <div><b>{{data.feedback.reminded}}</b>已提醒仍待确认</div>
      </div>
      <button v-if="data.feedback?.pending&&!historical" class="review" @click="emit('pending')">查看待确认通知 <ArrowRightOutlined/></button>
      <template v-if="data.plans">
        <div class="compare" role="table" aria-label="催办方案对比">
          <div class="columns" role="row"><span role="columnheader">催办对象</span><span role="columnheader">覆盖订单</span><span role="columnheader">人数</span><span role="columnheader">{{historical?'结果':'模拟催办'}}</span></div>
          <div v-for="p of data.plans" :key="p.role" class="plan" role="row">
            <b role="cell">{{bulkRoles[p.role]}}</b>
            <span role="cell" :class="{warn:p.blocked}">
              {{p.covered}} / {{data.total}}
              <span class="track" aria-hidden="true"><i :style="{width:(data.total?p.covered/data.total*100:0)+'%'}"/></span>
            </span>
            <span role="cell">{{p.people}}</span>
            <span role="cell" class="warn" v-if="p.blocked">{{p.blocked}} 张待核</span>
            <span role="cell" v-else-if="historical">可覆盖</span>
            <span role="cell" v-else><button :aria-label="'按'+bulkRoles[p.role]+'核对催办'" @click="emit('review',p.role)">核对 <RightOutlined/></button></span>
          </div>
        </div>
        <p class="explain" v-if="!historical"><InfoCircleOutlined/> 有异常时整批暂停。核对接收人后仍需手动确认。</p>
        <details v-if="data.fallback" class="extra" :open="data.headline.includes('新增')">
          <summary><DownOutlined/>只将异常单交给责任客户经理会怎样？</summary>
          <p>可补齐 {{data.fallback.recovered}} 张，新增 {{data.fallback.additional}} 名接收人。仅供测算，跨角色需分开核对。</p>
        </details>
      </template>
      <section v-if="data.queue" class="queue">
        <div class="queue-tools" v-if="!historical">
          <button v-if="data.queue.status_count!==undefined" @click="emit('ask','只看原状态「'+data.queue.status+'」')">按原状态「{{data.queue.status}}」看 · {{data.queue.status_count}} 张 <RightOutlined/></button>
          <button v-else-if="data.category==='SINGLE'&&data.queue.kind==='STATUS'" @click="emit('ask','查看待催办清单')">看待催办清单 <RightOutlined/></button>
        </div>
        <template v-if="data.queue.items.length">
          <div class="queue-title"><b>{{data.queue.kind==='STATUS'?'工单清单':'待催办清单'}}</b>
            <button v-if="!historical" @click="emit('list')">查看全部 {{data.total}} 张 <ArrowRightOutlined/></button>
          </div>
          <table aria-label="工单清单">
            <thead><tr><th>订单号</th><th>{{data.category==='BULK'?'当前节点':'最近环节'}}</th><th>状态</th><th>{{data.category==='BULK'?'处理人':'责任人'}}</th></tr></thead>
            <tbody><tr v-for="item in data.queue.items" :key="item.number">
              <td><button v-if="item.number!=='—'" @click="emit('order',item.number)">{{item.number}}</button><span v-else>—</span></td>
              <td>{{item.stage}}</td><td>{{item.status}}</td><td>{{item.owner}}</td>
            </tr></tbody>
          </table>
        </template>
        <p v-else>当前范围没有符合条件的工单。</p>
      </section>
      <div class="evidence" v-else-if="orders.length">
        <div class="evidence-heading"><FileTextOutlined/>订单依据<span>点击订单查看原单</span></div>
        <button v-for="e in orders" :key="e.number" @click="emit('order',e.number)">
          <b>{{e.number}}</b><span>{{e.note}}</span><RightOutlined/>
        </button>
        <button v-if="data.evidence.length>4" class="expand" @click="expanded=!expanded">{{expanded?'收起订单':'再看 '+(data.evidence.length-4)+' 张'}}<DownOutlined :class="{up:expanded}"/></button>
      </div>
      <div class="basis"><SafetyOutlined/> {{data.basis}}</div>
    </template>
  </article>
</template>
<style scoped>
.result{font-size:14px;color:#183146;overflow-wrap:anywhere;line-height:1.7}
.byline,.labels,.evidence-heading,.review,.basis,.extra summary,.advice b,.numbers{display:flex;align-items:center;gap:8px}
.byline{font-weight:650;line-height:24px;flex-wrap:wrap}
.byline .spark{font-size:22px}.byline small{margin-left:auto;color:#64768b;font-size:12px;font-weight:400}
.source{background:#f0f5f8;border-radius:5px;padding:0 7px;font-size:12px;color:#577489;line-height:21px;font-weight:500}
.copy{color:#738699;display:grid;place-items:center;width:26px;height:26px;border-radius:6px}
.show-all{font-size:12px;color:#007789;line-height:26px;white-space:nowrap;font-weight:500}
.show-all:hover{text-decoration:underline}
.source+.copy,.source+.show-all{margin-left:auto}
.copy:hover,.compare button:hover{background:#e9f7f7;color:#006b7b}
.labels{flex-wrap:wrap;margin-top:12px}
.labels span{font-size:12px;color:#006d80;background:#eaf7f8;border-radius:6px;padding:2px 7px}
h3{font-size:18px;line-height:1.55;color:#11293d;letter-spacing:-.02em;font-weight:650;margin:12px 0 7px}
.result p{margin:0;color:#3b5269;line-height:1.8}
.advice{background:linear-gradient(110deg,#edfafa,#f3f7ff);padding:12px 15px;border-radius:12px;font-size:14px;margin-top:13px}
.advice b{gap:5px;margin-bottom:2px;font-weight:650;color:#066b7c}
.advice .spark{font-size:17px}
.notice{margin-top:10px}
.numbers{margin:15px 0;padding:14px 4px;border-block:1px solid #e7eff3;justify-content:space-around;text-align:center;color:#5d7084;font-size:12px}
.numbers b{display:block;font-size:22px;line-height:1.3;color:#133454;font-variant-numeric:tabular-nums}
.numbers div:first-child b{color:#a55011}
.review{padding:7px 14px;color:white;background:#00798a;border-radius:9px;font-size:13px}
.review:hover{background:#006376}
.compare{border:1px solid #e1e9ef;border-radius:13px;overflow:hidden;margin-top:16px;font-size:13px;font-variant-numeric:tabular-nums}
.compare>div{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,.61fr) minmax(0,.94fr);align-items:center;text-align:center;padding:0 12px}
.compare>div>:first-child{text-align:left;font-weight:550}
.columns{font-size:12px;color:#506982;background:#f4f8fa;min-height:36px}
.plan{min-height:51px;border-top:1px solid #edf1f5}
.warn{color:#a75310}
.track{display:block;width:70%;height:4px;border-radius:5px;background:#edf2f7;overflow:hidden;margin:3px auto 1px}
.track i{display:block;height:100%;background:#0aa999;border-radius:5px}
.warn .track i{background:#e59b50}
.compare button{border-radius:7px;padding:3px 7px;color:#007789;font-weight:550}
.compare .anticon{font-size:10px}
.result .explain,.basis{font-size:12px;color:#64788d;margin:9px 0;line-height:1.65}
.extra{font-size:13px;margin-top:8px;color:#06778a}
.extra summary{list-style:none;cursor:pointer;gap:5px;padding:4px 0}
.extra summary::-webkit-details-marker{display:none}.extra .anticon{font-size:11px}
.extra[open] .anticon,.up{transform:rotate(180deg)}
.extra p{padding:6px 0}
.listed .labels{margin-top:7px}
.listed h3{margin:6px 0 3px}
.listed .basis{margin-top:4px;padding-top:3px}
.queue{margin-top:7px;font-size:13px}
.queue button{color:#00778a;font-weight:550;line-height:1.65;text-align:left}
.queue button:hover{text-decoration:underline}
.queue-tools button{background:#ecf7f8;padding:6px 11px;border-radius:8px;margin-bottom:10px}
.queue-tools .anticon{font-size:10px}
.queue-title{display:flex;align-items:center;justify-content:space-between;margin:5px 0 8px}
.queue table{font-size:12px;width:100%;table-layout:fixed;border-collapse:separate;border:1px solid #e2ebf1;border-radius:10px;border-spacing:0;overflow:hidden;color:#334e66}
.queue th,.queue td{padding:7px 5px;text-align:left;overflow-wrap:anywhere}
.queue th{background:#f1f7f9;font-weight:550;color:#506980}
.queue td{border-top:1px solid #e9eff4}
.queue tr>:first-child{padding-left:10px;width:34%}
.queue tr>:last-child{width:20%}
.queue td button{overflow-wrap:anywhere;max-width:100%}
@media(max-width:430px){.queue th,.queue td{padding:7px 3px}.queue tr>:first-child{padding-left:6px}}
.evidence{margin-top:16px}
.evidence-heading{font-size:13px;font-weight:600;color:#354f66;margin-bottom:4px}
.evidence-heading span:last-child{margin-left:auto;color:#728499;font-size:12px;font-weight:400}
.evidence button{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) minmax(0,1.65fr) 13px;gap:9px;border-top:1px solid #e8eef3;padding:10px 0;width:100%;text-align:left;font-size:13px}
.evidence button b{color:#006e87;font-variant-numeric:tabular-nums;font-weight:600}
.evidence button>span{color:#465d74}
.evidence button:hover b{text-decoration:underline}
.evidence button .anticon{font-size:11px;color:#7b92a3}
.evidence .expand{display:flex;justify-content:center;gap:6px;font-size:12px;color:#06788a}
.basis{align-items:baseline;padding-top:8px;margin-bottom:0}
@media(prefers-reduced-motion:no-preference){
 .answer>*{animation:reveal .24s ease-out backwards}
 .answer>h3,.answer>p,.answer>.advice{animation:none}
 .answer>.compare,.answer>.numbers,.answer>.extra,.answer>.explain,.answer>.review{animation-delay:.14s}
 .answer>.evidence,.answer>.basis{animation-delay:.22s}
 .answer .track i{transform-origin:left;animation:fill-track .45s .22s ease-out backwards}
 @keyframes reveal{from{opacity:0;transform:translateY(6px)}}
 @keyframes fill-track{from{transform:scaleX(0)}}
}
@media(max-width:440px){
 .byline{gap:5px}.byline small{font-size:11px}.byline .spark{font-size:19px}
 .compare{font-size:12px}.compare>div{padding-inline:7px}.plan{min-height:46px}
 .compare button{padding:4px}.evidence button{font-size:12px;grid-template-columns:minmax(0,1.05fr) minmax(0,1.4fr) 10px;gap:5px}
 h3{font-size:17px}.extra{font-size:12px}
}
</style>

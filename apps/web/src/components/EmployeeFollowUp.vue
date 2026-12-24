<script setup lang="ts">
import {computed,ref} from 'vue'
import {ClockCircleOutlined,DownOutlined,RightOutlined} from '@ant-design/icons-vue'
import type {Models} from '../api/orders'
import {elapsed} from '../pages/employees'

type Weekly=Models['EmployeeFollowUp']
const props=defineProps<{stats:Weekly,chat?:boolean,active?:string}>()
const emit=defineEmits<{choose:[id:string]}>()
const expanded=ref(!!props.chat)
const enough=computed(()=>props.stats.receipt_median_ms!==null||props.stats.update_median_ms!==null)
const lead=computed(()=>{
  const f=props.stats,top=f.items[0]
  if(top){
    const reason=top.slower_update?'催后更新偏慢':top.slower_receipt?'确认偏慢':'有消息超过 1 小时未确认'
    return top.name+reason+'，建议沟通跟进'+(f.items.length>1?' · 共 '+f.items.length+' 人':'')
  }
  if(!f.observed_people)return '暂无可统计的催办记录'
  const note=f.pending?f.pending+' 条消息待确认':f.unchanged?f.unchanged+' 张工单暂未更新':''
  return [enough.value?'暂无明显偏慢的人员':'有效样本不足，暂不判断偏慢',note].filter(Boolean).join(' · ')
})
</script>
<template>
  <section class="weekly" :class="{embedded:chat,flagged:stats.items.length}" aria-label="近七天催办时效分析">
    <button v-if="!chat" class="headline" :aria-expanded="expanded" @click="expanded=!expanded">
      <b><ClockCircleOutlined/>近 7 天跟进建议</b>
      <span>{{lead}}</span>
      <strong>{{expanded?'收起':'查看分析'}} <DownOutlined :class="{up:expanded}"/></strong>
    </button>
    <div v-if="expanded" class="report">
      <div class="summary"><b>平均用时偏慢 {{stats.slow_people}} 人</b>
        <span>待确认 {{stats.pending}} 条</span><span>催后未更新 {{stats.unchanged}} 张</span>
        <span>本机模拟</span>
      </div>
      <div class="results" v-if="stats.items.length">
        <article v-for="row in stats.items" :key="row.employee_id" :class="{selected:!chat&&active===row.employee_id}">
          <div class="identity"><b>{{row.name}}</b> {{row.employee_no}}
            <button v-if="!chat" @click="emit('choose',row.employee_id)">查看时效 <RightOutlined/></button>
          </div>
          <div class="findings">
            <div v-if="row.slower_update"><em>催后更新偏慢</em> {{row.timing.updated}} 张平均 {{elapsed(row.timing.avg_update_ms)}}，同组中位数 {{elapsed(stats.update_median_ms)}}</div>
            <div v-if="row.slower_receipt"><em>消息确认偏慢</em> {{row.timing.received}} 条平均 {{elapsed(row.timing.avg_receipt_ms)}}，同组中位数 {{elapsed(stats.receipt_median_ms)}}</div>
            <div v-if="row.waiting"><em>尚未确认</em> 最长已等 {{elapsed(row.timing.longest_pending_ms)}}</div>
            <p>{{row.slower_update?'建议与'+row.name+'沟通，核对办理卡点、协作需求和数据更新时间。':'建议联系'+row.name+'，核对消息是否及时触达及当前接单安排。'}}</p>
          </div>
        </article>
      </div>
      <div class="benchmarks">同组中位数　确认 {{elapsed(stats.receipt_median_ms)}}（{{stats.receipt_people}} 人） · 更新 {{elapsed(stats.update_median_ms)}}（{{stats.update_people}} 人）</div>
      <p class="rules">固定近 7 个自然日，含今天。每项至少 {{stats.min_people}} 人、每人至少 {{stats.min_samples}} 个有效样本。个人平均用时比同组中位数多 {{stats.margin_percent}}% 及以上且至少多 1 分钟时提示偏慢。按区县等条件比较，按人搜索不改变基准。待确认满 1 小时另行提示。更新受导入频率影响，不代表办结用时。</p>
    </div>
  </section>
</template>
<style scoped>
.weekly{margin-bottom:var(--sp-gap,12px);border:1px solid #daebef;border-radius:12px;overflow:hidden;background:#fff;color:#183950;font-size:13px;line-height:1.6}
.headline,.headline b,.summary,.identity{display:flex;align-items:center;gap:10px}
.headline{width:100%;text-align:left;background:linear-gradient(100deg,#edf9f8,#fafdff);padding:10px var(--sp-pad);gap:18px;cursor:pointer}
.headline b{white-space:nowrap;font-size:14px;gap:7px;color:#006f78}
.headline>span{color:#48697d;overflow-wrap:anywhere}
.headline strong{font-weight:500;margin-left:auto;white-space:nowrap}
button{border:0;color:#007484;cursor:pointer;background:none}
.headline .anticon-down,.identity .anticon{font-size:10px}
.up{transform:rotate(180deg)}
.flagged .headline>span{color:#193c52;font-weight:550}
.report{padding:13px var(--sp-pad,14px)}
.summary{flex-wrap:wrap;gap:6px 19px}
.summary span:last-child{margin-left:auto;color:#648294;font-size:12px}
.results{max-height:315px;overflow:auto;overscroll-behavior:contain;margin-top:10px}
article{display:grid;grid-template-columns:minmax(214px,21%) 1fr;gap:13px;padding:10px 12px;border-top:1px solid #ebf1f6}
.selected{background:#f1f9f8}
.identity{align-self:start;flex-wrap:wrap;color:#5b768e;gap:7px}
.identity b{font-size:14px;color:#142f46}
.findings em{font-style:normal;font-weight:600;color:#9b5509;margin-right:6px}
p{margin:3px 0 0;color:#526d83}
.benchmarks{margin-top:11px;padding-top:9px;border-top:1px solid #e1edf2;color:#435e78}
.rules{font-size:12px;line-height:1.65;color:#627b92}
.embedded{margin:12px 0}
.embedded .results{max-height:none}
.embedded article{display:block;padding:10px 0}
.embedded .identity{margin-bottom:5px}
@media(max-width:767px){
 .headline{display:grid;grid-template-columns:1fr auto;gap:5px}
 .headline>span{grid-row:2;grid-column:1/-1}
 article{display:block;padding:10px 0}
 .identity{margin-bottom:5px}.identity button{margin-left:auto}
}
</style>

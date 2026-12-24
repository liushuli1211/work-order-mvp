<script setup lang="ts">
import {computed} from 'vue'
import {ArrowRightOutlined,ClockCircleOutlined,CheckCircleOutlined} from '@ant-design/icons-vue'
import {elapsed,type Employee} from '../pages/employees'
import {dateText} from '../api/orders'

const props=defineProps<{person:Employee,period:string}>()
const emit=defineEmits<{order:[number:string]}>()
const t=computed(()=>props.person.timing)
const percent=(value:number,n:number)=>n?Math.round(value/n*1000)/10:0
</script>
<template>
  <section class="staff-timing" aria-label="个人催办时效">
    <header><h3>{{period}}催办时效</h3><span>本机模拟</span></header>
    <template v-if="t.messages">
      <div class="last">最近催办　{{dateText(t.last_reminded_at)}}</div>
      <article>
        <h4><CheckCircleOutlined/>消息确认 <span>已确认 {{t.received}} / {{t.messages}} 条</span></h4>
        <div class="bar"><i :style="{width:percent(t.received,t.messages)+'%'}"/></div>
        <dl>
          <div><dt>平均确认用时</dt><dd>{{elapsed(t.avg_receipt_ms)}}</dd></div>
          <div><dt>最长待确认</dt><dd :class="{waiting:t.longest_pending_ms!==null}">{{elapsed(t.longest_pending_ms)}}</dd></div>
        </dl>
      </article>
      <article>
        <h4><ClockCircleOutlined/>工单进展 <span>已更新 {{t.updated}} / {{t.orders}} 张</span></h4>
        <div class="bar"><i :style="{width:percent(t.updated,t.orders)+'%'}"/></div>
        <dl>
          <div><dt>平均更新用时</dt><dd>{{elapsed(t.avg_update_ms)}}</dd></div>
          <div><dt>最长未更新</dt><dd :class="{waiting:t.longest_unchanged_ms!==null}">{{elapsed(t.longest_unchanged_ms)}}</dd></div>
        </dl>
        <button v-if="t.oldest_unchanged_order" @click="emit('order',t.oldest_unchanged_order)">
          查看等待最久的工单 <strong>{{t.oldest_unchanged_order}}</strong> <ArrowRightOutlined/>
        </button>
      </article>
    </template>
    <div v-else class="no-timing"><ClockCircleOutlined/><strong>暂无催办记录</strong><p>当前范围内没有可统计的模拟催办。</p></div>
    <p>确认用时从催办到点击「收到」。更新用时从期间内首次催办到状态或环节首次变化，受导入频率影响。两项均不代表办结用时。</p>
  </section>
</template>
<style scoped>
.staff-timing{grid-column:1/-1;min-width:0;padding:14px 0 12px;display:flex;flex-direction:column;gap:13px}
header,h4,dl,button,.no-timing{display:flex;align-items:center;gap:7px}
h3,h4,dt,dd,dl,p{margin:0}
h3{font-size:16px;font-weight:650}
header span{margin-left:auto;padding:2px 7px;color:#516e82;border-radius:5px;font-size:12px;background:#eff5f8}
h4{font-size:14px;font-weight:600;color:#193852}
h4 .anticon{color:#038a8b}
h4 span{font-size:13px;color:#476380;margin-left:auto;font-weight:400}
.last,dt,p,.no-timing{color:#617a91;font-size:13px;line-height:1.65}
.last{margin-top:-9px}
.bar{height:5px;border-radius:4px;background:#e9f0f4;overflow:hidden;margin:8px 0}
.bar i{display:block;height:100%;background:#00a59b}
article+article .bar i{background:#398dce}
dl>div{flex:1}
dd{color:#183953;font-size:18px;font-weight:630}
dd.waiting{color:#9b6119}
button{margin-top:9px;font-size:12px;flex-wrap:wrap;text-align:left;color:#007985;overflow-wrap:anywhere}
button strong{font-weight:600}
p{font-size:12px}
.no-timing{flex-direction:column;text-align:center;justify-content:center;min-height:165px}
.no-timing strong{color:#34526a;font-size:15px}
.no-timing .anticon{color:#6bacbb;font-size:30px;margin-bottom:5px}
@media(min-width:1280px) and (max-height:830px){.staff-timing{padding:9px 0;gap:9px}.last{margin-top:-6px}.bar{margin:6px 0}dd{font-size:16px}}
</style>

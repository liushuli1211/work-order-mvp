<script setup lang="ts">
import {computed} from 'vue'
import type {Overview} from '../api/client'
const props=defineProps<{rows:NonNullable<Overview['daily_activity']>}>()
const step=computed(()=>Math.max(1,Math.ceil(Math.max(...props.rows.map(row=>Math.max(row.created,row.changed)))/5)))
const lines=computed(()=>[
  {key:'created',color:'#198cda',name:'新增工单'},
  {key:'changed',color:'#0ab09b',name:'变更工单'}
].map(line=>({...line,points:props.rows.map((row,index)=>({
  x:16+60*index,y:140-132*row[line.key as 'created'|'changed']/(5*step.value),day:row.day,
  value:row[line.key as 'created'|'changed']
}))})))
const path=(points:{x:number,y:number}[])=>points.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join(' ')
</script>
<template>
  <div class="activity-chart" role="img" aria-label="近七日本机新增与变更工单趋势">
    <svg viewBox="0 0 392 164" preserveAspectRatio="none" aria-hidden="true">
      <g v-for="i in 6" :key="i">
        <line x1="16" x2="376" :y1="8+(i-1)*26.4" :y2="8+(i-1)*26.4" stroke="#e6eef5" stroke-dasharray="4 2"/>
        <text x="5" :y="12+(i-1)*26.4" text-anchor="end">{{step*(6-i)}}</text>
      </g>
      <g v-for="line of lines" :key="line.key">
        <defs><linearGradient :id="'fade-'+line.key" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" :stop-color="line.color" stop-opacity=".17"/><stop offset="1" :stop-color="line.color" stop-opacity=".01"/>
        </linearGradient></defs>
        <path :d="path(line.points)+' L376,140 L16,140 Z'" :fill="'url(#fade-'+line.key+')'"/>
        <path :d="path(line.points)" :stroke="line.color" fill="none" stroke-width="2.5" stroke-linejoin="round"/>
        <circle v-for="p of line.points" :key="p.day" :cx="p.x" :cy="p.y" r="4" fill="white" :stroke="line.color" stroke-width="2">
          <title>{{p.day}} {{line.name}} {{p.value}}</title>
        </circle>
      </g>
      <text v-for="(d,i) of rows" :key="d.day" text-anchor="middle" :x="16+60*i" y="161">{{d.day.slice(5)}}</text>
    </svg>
  </div>
</template>
<style scoped>
.activity-chart{margin:calc(24 * var(--v)) 0 0 calc(16 * var(--u));height:calc(180 * var(--v))}
.activity-chart svg{overflow:visible;width:100%;height:100%;display:block}
.activity-chart text{fill:#506b82;font-weight:500;font-size:13px}
@media(max-width:700px){.activity-chart{height:145px}}
</style>

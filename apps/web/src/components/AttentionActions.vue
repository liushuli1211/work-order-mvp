<script setup lang="ts">
import {computed,ref} from 'vue'
import {ArrowRightOutlined,SendOutlined,RightOutlined} from '@ant-design/icons-vue'
import type {Report} from '../api/assistant'

const props=defineProps<{data:Report,label:string,period?:string}>()
const emit=defineEmits<{review:[filters:Record<string,string>,label:string,count:number],list:[]}>()
const stats=computed(()=>props.data.attention)
const hasDistricts=computed(()=>!props.data.filters.district&&!props.data.filters.district_empty)
const hasPeople=computed(()=>!props.data.filters.employee_id)
const people=ref(!!(props.data.filters.district||props.data.filters.district_empty))
const groups=computed(()=>{
  const a=stats.value
  if(!a)return []
  if(people.value&&hasPeople.value)return a.by_owner.map(row=>({
    name:row.name+' · '+row.employee_no,total:row.count,params:{employee_id:row.employee_id} as Record<string,string>
  }))
  if(!hasDistricts.value)return []
  return a.by_district.map(row=>({
    name:row.district??'区县未填写',total:row.count,
    params:(row.district===null?{district_empty:'1'}:{district:row.district}) as Record<string,string>
  }))
})
</script>
<template>
  <section class="attention" aria-label="督办清单">
    <div v-if="period" class="period">{{period}}</div>
    <div class="targets">
      <button class="review" aria-label="去催办" @click="emit('review',{},label,data.total)"><SendOutlined/>去催办</button>
      <button class="list" @click="emit('list')">查看全部 {{data.total}} 张<ArrowRightOutlined/></button>
    </div>
    <div v-if="groups.length" class="groups">
      <div class="tabs">
        <button v-if="hasDistricts" :aria-pressed="!people" @click="people=false">按区县</button>
        <button v-if="hasPeople" :aria-pressed="people" @click="people=true">按责任人</button>
        <small>数量前 3 组 · 点击分组催办</small>
      </div>
      <button class="group" v-for="item in groups" :key="JSON.stringify(item.params)"
        :aria-label="'选择'+item.name+'的 '+item.total+' 张工单催办'" @click="emit('review',item.params,label+' · '+item.name,item.total)">
        <span :title="item.name">{{item.name}}</span><i><b :style="{width:item.total/groups[0].total*100+'%'}"/></i>
        <strong>{{item.total}} 张</strong><RightOutlined/>
      </button>
    </div>
  </section>
</template>
<style scoped>
.attention{border-bottom:1px solid #e5edf3;padding-bottom:15px}
.period{font-size:13px;line-height:1.6;margin-top:7px;color:#546e83}
.targets,.targets button,.tabs,.group{display:flex;align-items:center;gap:8px}
.targets{margin-top:14px;gap:20px;flex-wrap:wrap}
.targets .review{background:#00798a;color:white;border-radius:9px;padding:7px 17px;font-weight:600}
.targets .review:hover{background:#006776}
.targets .list,.tabs [aria-pressed=true]{color:#007586;font-weight:600}
.targets .list:hover{text-decoration:underline;text-underline-offset:3px}
.groups{margin-top:19px;border-top:1px solid #ebf0f3;padding-top:13px}
.tabs{gap:14px;font-size:13px;margin-bottom:5px;color:#526d83;flex-wrap:wrap}
.tabs small{font-size:12px;color:#657a91;margin-left:auto}
.group{display:grid;grid-template-columns:minmax(0,40%) 1fr 55px 14px;padding:6px 0;width:100%;font-size:13px;text-align:left}
.group span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.group i,.group b{display:block;height:6px;border-radius:5px;background:#eaf1f5}
.group b{background:linear-gradient(90deg,#0a95a4,#36c2b1)}
.group strong{font-weight:550;text-align:right}
.group .anticon{font-size:11px;color:#7694a8}
.group:hover{color:#007889}
@media(max-width:400px){.tabs{gap:8px}.tabs small{font-size:11px}.targets{gap:12px}}
</style>

<script setup lang="ts">
import {ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {Menu as AMenu,MenuItem as AMenuItem,SubMenu as ASubMenu} from 'ant-design-vue'
import {HomeOutlined,SnippetsOutlined,EnvironmentOutlined,TeamOutlined,UploadOutlined,SendOutlined,SettingOutlined} from '@ant-design/icons-vue'

const props=defineProps<{compact?:boolean}>()
const emit=defineEmits<{navigate:[],files:[]}>()
const route=useRoute()
const router=useRouter()
const entries=[
  ['/districts','区域分析',EnvironmentOutlined],
  ['/employees','责任人分析',TeamOutlined],
  ['imports','数据导入',UploadOutlined],
  ['/reminders','催办中心',SendOutlined]
] as const
const first='/settings/employee-ids'
const opened=ref<string[]>([])
watch(()=>[route.path,props.compact],()=>{
  if(props.compact)opened.value=[]
  else if([first,'/fields','/settings/models'].includes(route.path))opened.value=['settings']
  else if(['/work-orders','/work-orders/bulk'].includes(route.path))opened.value=['orders']
  else opened.value=[]
},{immediate:true})
function navigate({key}:{key:string|number}){
  if(key==='imports'){emit('navigate');emit('files');return}
  if(typeof key!=='string'||!key.startsWith('/'))return
  emit('navigate')
  void router.push(key)
}
function openSettings(){
  if(props.compact||route.path!==first||!opened.value.includes('settings'))navigate({key:first})
}
</script>
<template>
  <nav aria-label="工作区">
    <AMenu v-model:open-keys="opened" mode="inline" :inline-indent="16" :inline-collapsed="compact"
      :selected-keys="[route.path]" @click="navigate">
      <AMenuItem key="/overview" title="首页"><template #icon><HomeOutlined/></template>首页</AMenuItem>
      <ASubMenu key="orders" title="工单管理">
        <template #icon><SnippetsOutlined/></template>
        <AMenuItem key="/work-orders/bulk">大宗工单</AMenuItem>
        <AMenuItem key="/work-orders">公众工单</AMenuItem>
      </ASubMenu>
      <AMenuItem v-for="[key,label,icon] of entries" :key="key" :title="label">
        <template #icon><component :is="icon"/></template>{{label}}
      </AMenuItem>
      <ASubMenu key="settings" title="系统设置" @titleClick="openSettings">
        <template #icon><SettingOutlined/></template>
        <AMenuItem :key="first">员工 ID 映射</AMenuItem>
        <AMenuItem key="/fields">字段登记</AMenuItem>
        <AMenuItem key="/settings/models">模型设置</AMenuItem>
      </ASubMenu>
    </AMenu>
  </nav>
</template>

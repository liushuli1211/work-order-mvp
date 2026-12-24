<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import {ref,computed,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {Segmented as ASegmented,Input as AInput,Table as ATable,Button as AButton,Card as ACard,Tabs as ATabs,TabPane as ATabPane,
  Select as ASelect,Badge as ABadge,Modal as AModal,Empty as AEmpty,Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,Alert as AAlert} from 'ant-design-vue'
import {SearchOutlined,SettingOutlined} from '@ant-design/icons-vue'
import {registry,overview,type Field,type Overview} from '../api/client'
import {useCatalog} from '../api/catalog'

const route=useRoute(),router=useRouter()
const bulk=route.query.category==='BULK'
const categories=[{label:'公众工单',value:'SINGLE'},{label:'大宗工单',value:'BULK'}]
function changeCategory(v:unknown){void router.push({path:'/fields',query:v==='BULK'?{category:'BULK'}:{}})}
const {fields,info,error:catalogError,load,busy}=useCatalog()
const layers={ORIGINAL:'Excel 原始字段',SYSTEM:'系统扩展字段',EXTENSION:'补充字段'}
const policies={KEEP:'保留原值',CLEAR:'允许清空',UNCONFIRMED:'待确认，保留原值'}
const types:Record<string,string>={TEXT:'文本',DATETIME:'日期时间',ENUM:'枚举',YYYYMM:'年月 · YYYYMM'}
const rows=ref<Field[]>([])
const layer=ref(Object.hasOwn(layers,String(route.query.layer))?String(route.query.layer):'all')
const term=ref(String(route.query.search??''))
const loading=ref(false)
const error=ref('')
const version=ref('')
const showConfig=ref(false)
const changeLog=ref<Overview['recent_changes']>()
const changeError=ref('')
const columns=[
  {title:'字段名称',dataIndex:'header'}, {title:'字段标识',dataIndex:'logical_name'},
  {title:'字段分类',dataIndex:'group'}, {title:'数据类型',dataIndex:'type'},
  {title:'空值策略',dataIndex:'policy'}, {title:'登记状态',dataIndex:'state'}
]
const latest=computed(()=>bulk?info.value?.bulk_rule_version:info.value?.rule_version)
const versions=computed(()=>Array.from({length:Number(latest.value||0)},(_,i)=>{
  const id=String(Number(latest.value)-i)
  return {label:'V'+id+(i?'':'（当前）'),value:id}
}))
watch(fields,current=>{
  if(bulk){if(latest.value)void selectVersion(latest.value);return}
  rows.value=current
  version.value=latest.value||''
},{immediate:true})
const filtered=computed(()=>{
  const q=term.value.trim().toLowerCase()
  return rows.value.filter(r=>(layer.value==='all'||layer.value===r.layer) &&
    [r.logical_name,r.header,...r.aliases].some(name=>name.toLowerCase().includes(q)))
    .map(r=>({...r,group:layers[r.layer],type:types[r.data_type]??r.data_type,policy:policies[r.blank_policy]}))
})
async function selectVersion(v:unknown){
  if(loading.value)return
  loading.value=true
  error.value=''
  try{
    const next=String(v)
    rows.value=bulk?await registry(next,'BULK'):next===info.value?.rule_version?fields.value:await registry(next)
    version.value=next
  }catch(e){error.value=(e as Error).message}
  finally{loading.value=false}
}
// Escape can arrive while the dialog is mounting, before its focus trap is active.
watch(showConfig,(open,_,cleanup)=>{
  if(!open)return
  const close=(event:KeyboardEvent)=>{if(event.key==='Escape')showConfig.value=false}
  window.addEventListener('keydown',close)
  cleanup(()=>window.removeEventListener('keydown',close))
})
async function openConfig(){
  showConfig.value=true
  changeError.value=''
  changeLog.value=undefined
  try {changeLog.value=(await overview()).recent_changes}
  catch(e){changeError.value=(e as Error).message}
}
</script>
<template>
  <main class="registry">
    <div class="page-heading">
      <div><div class="registry-category"><h1><PageIcon name="fields"/>字段登记</h1><ASegmented :value="bulk?'BULK':'SINGLE'" :options="categories" @change="changeCategory"/></div>
        <p>{{bulk?'按订单号和当前处理人工号分组，保留每行环节。':'按订单号归单，保留所有流水号和环节。'}}缺列不会删除已登记字段。</p></div>
      <div class="registry-actions">
        <ASelect v-if="version" aria-label="登记版本" :value="version" :options="versions" :disabled="busy||loading" @change="selectVersion"/>
        <AButton v-if="!bulk" @click="openConfig"><template #icon><SettingOutlined/></template>系统状态</AButton>
      </div>
    </div>
    <AAlert v-if="error||catalogError" type="error" :message="error||catalogError" show-icon>
      <template #action><AButton @click="error='';bulk&&latest?selectVersion(latest):load()">重新加载</AButton></template>
    </AAlert>
    <ACard class="field-panel" :bordered="false">
      <div class="tools">
        <ATabs v-model:active-key="layer" :animated="false">
          <ATabPane key="all"><template #tab>全部 <small>{{rows.length}}</small></template></ATabPane>
          <ATabPane v-for="(label,key) in layers" :key="key">
            <template #tab>{{label}} <small>{{rows.filter(r=>r.layer===key).length}}</small></template>
          </ATabPane>
        </ATabs>
        <AInput aria-label="搜索字段" placeholder="搜索字段名称或标识" v-model:value="term" allow-clear>
          <template #prefix><SearchOutlined/></template>
        </AInput>
      </div>
      <div class="tablewrap">
        <ATable aria-label="字段登记清单" :columns="columns" :data-source="filtered" :pagination="false"
          :loading="busy||loading" row-key="logical_name" size="middle">
          <template #bodyCell="{column,record}">
            <code v-if="column.dataIndex==='logical_name'">{{record.logical_name}}</code>
            <ABadge v-if="column.dataIndex==='state'" :status="record.state==='ACTIVE'?'success':'warning'" :text="record.state==='ACTIVE'?'已启用':'待映射'"/>
          </template>
          <template #emptyText>
            <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="没有匹配的字段">
              <AButton @click="term='';layer='all'">清除筛选</AButton>
            </AEmpty>
          </template>
        </ATable>
      </div>
      <div class="count" aria-live="polite">共 {{filtered.length}} 个字段</div>
    </ACard>
    <AModal centered v-model:open="showConfig" title="系统状态" :footer="null" :width="620">
      <ADescriptions v-if="info" :column="1" bordered size="small">
        <ADescriptionsItem label="公众工单识别">{{info.order_key_confirmed?'订单号唯一':'待确认'}}</ADescriptionsItem>
        <ADescriptionsItem label="环节唯一标识">{{info.stage_key_confirmed?'已确认':'待确认'}}</ADescriptionsItem>
        <ADescriptionsItem label="钉钉通知">{{info.ding_mode==='MOCK'?'仅模拟':'真实模式'}}</ADescriptionsItem>
        <ADescriptionsItem label="钉钉应用授权">{{info.app_authorized?'已授权':'未授权'}}</ADescriptionsItem>
      </ADescriptions>
      <h3 class="changes-title">最近变化</h3>
      <p v-if="changeError">{{changeError}}</p>
      <p v-else-if="!changeLog">正在读取…</p>
      <p v-else-if="!changeLog.length">暂无工单变化记录</p>
      <div v-for="change in changeLog" :key="change.change_id" class="event">
        {{new Date(change.observed_at).toLocaleString('zh-CN')}}　{{change.work_order_id}}　{{change.field}}
      </div>
    </AModal>
  </main>
</template>
<style scoped>
.registry-category{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:9px}
.registry-category h1{margin:0}
.registry-category :deep(.ant-segmented-item-selected){color:#00798b;font-weight:600}
</style>

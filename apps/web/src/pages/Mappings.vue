<script setup lang="ts">
import PageIcon from '../components/PageIcon.vue'
import ActionMenu from '../components/ActionMenu.vue'
import {computed,onBeforeUnmount,ref,shallowRef,watch} from 'vue'
import {useRoute} from 'vue-router'
import {Alert as AAlert,Button as AButton,Drawer as ADrawer,Empty as AEmpty,Grid,Input as AInput,
  Pagination as APagination,Segmented as ASegmented,Spin as ASpin,Table as ATable,Tag as ATag,
  message,type TableColumnsType} from 'ant-design-vue'
import {CheckCircleOutlined,HistoryOutlined,PlusOutlined,ReloadOutlined,SyncOutlined,
  SearchOutlined,TeamOutlined,UserSwitchOutlined,LinkOutlined} from '@ant-design/icons-vue'
import {request} from '../api/client'
import {query,dateText} from '../api/orders'
import {endpoint,downloadMappings,type M,type Mapping} from '../api/mappings'
import MappingEditor from '../components/MappingEditor.vue'
import DirectorySync from '../components/DirectorySync.vue'
import MappingImport from '../components/MappingImport.vue'

const route=useRoute(),screens=Grid.useBreakpoint()
const search=ref(String(route.query.search??'')),filter=ref('all')
const data=shallowRef<M['MappingPage']>(),busy=ref(false),error=ref(''),downloading=ref('')
const dialog=ref<'add'|'edit'|'delete'|'import'|'history'|'sync'>()
const selected=shallowRef<Mapping>()
const versions=shallowRef<M['MappingVersion'][]>(),historyError=ref('')
const size=ref(8)
const zero={total:0,mapped:0,missing:0,simulated:0,conflict:0}
const summary=computed(()=>data.value?.summary??zero)
const percent=computed(()=>summary.value.total?Math.floor(1000*summary.value.mapped/summary.value.total)/10:null)
const metrics=computed(()=>[
  {label:'员工总数',value:summary.value.total,icon:TeamOutlined},
  {label:'已映射',value:summary.value.mapped,icon:CheckCircleOutlined},
  {label:'未映射',value:summary.value.missing,icon:UserSwitchOutlined},
  {label:'映射覆盖率',value:percent.value===null?'—':percent.value+'%',icon:LinkOutlined}
])
const states={mapped:'已映射',missing:'未映射',conflict:'映射冲突'}
const filters=computed(()=>[{value:'all',label:'全部'},...Object.entries(states)
  .filter(([k])=>k!=='conflict'||summary.value.conflict>0||filter.value==='conflict').map(([value,label])=>({value,label}))])
const columns:TableColumnsType=[
  {title:'员工工号',dataIndex:'employee_no',width:'10%',ellipsis:true},
  {title:'员工姓名',dataIndex:'name',width:'10%',ellipsis:true},
  {title:'钉钉 UserID',key:'ding',width:'18%'},
  {title:'所属区县',dataIndex:'district',width:'10%',ellipsis:true},
  {title:'公众在责工单',key:'orders',width:110,align:'center'},
  {title:'映射状态',key:'status',width:100},
  {title:'备注',dataIndex:'remark',ellipsis:true},
  {title:'更新时间',key:'time',width:149},
  {title:'操作',key:'actions',width:104,align:'center',fixed:'right'}
]
const params=()=>({...(search.value.trim()?{search:search.value.trim()}:{}),...(filter.value!=='all'?{state:filter.value}:{})})
let generation=0,timer:number|undefined,historyRequest=0
async function load(page=1,pageSize=size.value){
  clearTimeout(timer)
  size.value=pageSize
  const current=++generation
  busy.value=true
  error.value=''
  try{
    const response=await query<M['MappingPage']>(endpoint,{...params(),page,page_size:pageSize})
    if(current!==generation)return
    if(page>1&&!response.items.length){void load(1);return}
    data.value=response
  }catch(e){if(current===generation)error.value=(e as Error).message}
  finally{if(current===generation)busy.value=false}
}
watch(search,()=>{clearTimeout(timer);generation++;timer=window.setTimeout(()=>void load(),260)})
watch(filter,()=>void load())
onBeforeUnmount(()=>{clearTimeout(timer);generation++;historyRequest++})
void load()
function reset(){
  search.value=''
  filter.value='all'
  void load(1)
}
function open(row?:Mapping,remove=false){
  selected.value=row
  dialog.value=remove?'delete':row?'edit':'add'
}
function saved(){
  const resetView=dialog.value==='add'||dialog.value==='import'||dialog.value==='sync'
  dialog.value=undefined
  if(resetView)reset()
  else void load(data.value?.page)
}
async function download(kind:'template'|'export'){
  downloading.value=kind
  try{await downloadMappings(kind,kind==='export'?'?'+new URLSearchParams(params()):'')}
  catch(e){void message.error((e as Error).message)}
  finally{downloading.value=''}
}
async function history(row:Mapping){
  const id=++historyRequest
  selected.value=row
  versions.value=undefined
  historyError.value=''
  dialog.value='history'
  try{
    const result=await request<M['MappingHistory']>(endpoint+'/'+encodeURIComponent(row.employee_id)+'/history')
    if(id===historyRequest)versions.value=result.items
  }catch(e){if(id===historyRequest)historyError.value=(e as Error).message}
}
const rowKey=(r:Mapping)=>r.mapping_id??r.employee_id
const orders=(r:Mapping)=>({path:'/work-orders',query:{employee_id:r.employee_id}})
</script>
<template>
  <main class="map-page">
    <header class="map-head">
      <div>
        <div class="map-title"><h1><PageIcon name="mappings"/>员工 ID 映射</h1><ATag :bordered="false">钉钉 · 本机模拟</ATag></div>
        <p>公众按受理工号匹配。大宗可选当前处理人、受理工号或责任客户经理，经理须姓名唯一。仅本机模拟。</p>
      </div>
      <div class="map-actions">
        <AButton aria-label="同步 ID" :disabled="!data" @click="dialog='sync'"><SyncOutlined/>同步 ID</AButton>
        <ActionMenu files :items="['upload','export','template']" :loading="!!downloading"
          @template="download('template')" @export="download('export')" @upload="dialog='import'"/>
        <AButton type="primary" aria-label="新增映射" @click="open()"><PlusOutlined/>新增映射</AButton>
      </div>
    </header>
    <section class="map-card map-metrics" aria-label="员工映射汇总">
      <div v-for="metric in metrics" :key="metric.label">
        <i><component :is="metric.icon"/></i><div><span>{{metric.label}}</span><b>{{metric.value.toLocaleString()}}</b></div>
      </div>
    </section>
    <AAlert v-if="summary.conflict" show-icon type="warning" :message="summary.conflict+' 名员工存在多个有效 ID。请在「映射冲突」中核对并删除多余映射，核对前暂停其催办。'"/>
    <section class="map-card map-list">
      <div class="map-toolbar">
        <h2>员工列表</h2>
        <ASegmented v-model:value="filter" :options="filters"/>
        <AInput v-model:value="search" aria-label="搜索员工映射" :placeholder="screens.md?'搜索工号、姓名、UserID、区县或备注':'搜索工号、姓名或 UserID'" :maxlength="128"
          allow-clear @pressEnter="load(1)"><template #prefix><SearchOutlined/></template></AInput>
        <AButton aria-label="刷新员工映射" :loading="busy" @click="load(data?.page)"><template #icon><ReloadOutlined/></template></AButton>
      </div>
      <AAlert v-if="error" type="error" :message="error" show-icon/>
      <ASpin v-else :spinning="busy">
        <template v-if="data?.items.length">
          <ATable v-if="screens.md" class="map-table" size="middle" :data-source="data.items" :columns="columns" :row-key="rowKey"
            :pagination="false" table-layout="fixed" :scroll="{x:1045}">
            <template #bodyCell="{column,record}">
              <strong v-if="column.dataIndex==='name'">{{record.name}}</strong>
              <span v-else-if="column.dataIndex==='employee_no'" class="map-no">{{record.employee_no}}</span>
              <div v-else-if="column.key==='ding'" class="map-id">
                <span :title="record.ding_user_id">{{record.ding_user_id||'—'}}</span>
                <ATag v-if="record.test_recipient" :bordered="false">测试 {{record.test_recipient}}</ATag>
                <ATag v-else-if="record.simulated" :bordered="false">模拟</ATag>
              </div>
              <template v-else-if="column.dataIndex==='district'||column.dataIndex==='remark'">{{record[column.dataIndex]||'—'}}</template>
              <template v-else-if="column.key==='orders'">
                <RouterLink v-if="record.order_count" :to="orders(record as Mapping)">{{record.order_count}}</RouterLink><span v-else>0</span>
              </template>
              <span v-else-if="column.key==='status'" :class="['map-state',record.state]">{{states[record.state as Mapping['state']]}}</span>
              <span v-else-if="column.key==='time'" class="map-time">{{dateText(record.updated_at)}}</span>
              <div v-else-if="column.key==='actions'" class="map-row-actions">
                <ActionMenu :items="[record.state!=='conflict'&&(record.mapping_id?'edit':'add'),'history',!!record.mapping_id&&'remove']"
                  @edit="open(record as Mapping)" @add="open(record as Mapping)" @history="history(record as Mapping)" @remove="open(record as Mapping,true)"/>
              </div>
            </template>
          </ATable>
          <div v-else class="map-mobile">
            <article v-for="row in data.items" :key="rowKey(row)">
              <div><strong>{{row.name}}</strong><span>{{row.employee_no}}</span><span :class="['map-state',row.state]">{{states[row.state]}}</span></div>
              <div class="map-id"><span>{{row.ding_user_id||'尚未配置钉钉 UserID'}}</span><ATag v-if="row.test_recipient" :bordered="false">测试 {{row.test_recipient}}</ATag><ATag v-else-if="row.simulated" :bordered="false">模拟</ATag></div>
              <p v-if="row.district||row.remark">{{[row.district,row.remark].filter(Boolean).join(' · ')}}</p>
              <div class="map-row-actions"><span>公众在责工单 {{row.order_count}}</span>
                <ActionMenu :items="[row.state!=='conflict'&&(row.mapping_id?'edit':'add'),'history',!!row.mapping_id&&'remove']"
                  @edit="open(row as Mapping)" @add="open(row as Mapping)" @history="history(row as Mapping)" @remove="open(row as Mapping,true)"/>
              </div>
            </article>
          </div>
        </template>
        <AEmpty v-else-if="data" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" :description="search||filter!=='all'?'没有匹配的员工':'暂无员工资料'">
          <AButton v-if="search||filter!=='all'" @click="reset">清除筛选</AButton>
          <AButton v-else type="primary" @click="dialog='import'">导入员工映射表</AButton>
        </AEmpty>
        <div v-if="data" class="map-pager">
          <span>共 {{data.total.toLocaleString()}} 条</span>
          <APagination size="small" :current="data.page" :page-size="data.page_size" :total="data.total" :disabled="busy"
            :show-size-changer="!!screens.md" :page-size-options="['8','20','50','100']" :simple="!screens.md" @change="load"/>
        </div>
      </ASpin>
    </section>
    <MappingEditor v-if="dialog==='edit'||dialog==='add'||dialog==='delete'" :item="selected" :remove="dialog==='delete'" @saved="saved" @close="dialog=undefined"/>
    <DirectorySync v-if="dialog==='sync'&&data" :online="data.directory_enabled" :prompt="data.directory_prompt" :demo="data.demo_available" @saved="saved" @close="dialog=undefined"/>
    <MappingImport v-if="dialog==='import'" @saved="saved" @close="dialog=undefined"/>
    <ADrawer v-if="dialog==='history'&&selected" open :width="screens.md?465:'100%'" title="映射历史" @close="dialog=undefined">
      <section class="map-history">
        <h2><HistoryOutlined/> {{selected.name}} <span>{{selected.employee_no}}</span></h2>
        <AAlert v-if="historyError" type="error" :message="historyError"/>
        <ASpin v-else-if="!versions"/>
        <AEmpty v-else-if="!versions.length" description="暂无映射历史"/>
        <article v-for="(v,i) in versions" :key="i">
          <div><ATag :color="v.ended_at?'default':'cyan'">{{!v.ended_at?'当前有效':v.reason==='DELETED'?'已删除':'已替换'}}</ATag>
            第 {{v.version}} 版</div>
          <strong>{{v.ding_user_id}}</strong>
          <p v-if="v.district">所属区县　{{v.district}}</p>
          <p v-if="v.remark">备注　{{v.remark}}</p>
          <small>{{dateText(v.started_at,true)}}　{{v.operator}} 登记</small>
          <small v-if="v.ended_at">{{dateText(v.ended_at,true)}}　{{v.closed_by}} {{v.reason==='DELETED'?'删除':'替换'}}</small>
        </article>
      </section>
    </ADrawer>
  </main>
</template>
<style src="./mappings.css"></style>

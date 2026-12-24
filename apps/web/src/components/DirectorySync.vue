<script setup lang="ts">
import {computed,ref,shallowRef,watch} from 'vue'
import {Alert as AAlert,Button as AButton,Input as AInput,InputPassword as AInputPassword,Modal as AModal,Segmented as ASegmented,
  Spin as ASpin,Table as ATable,Tag as ATag,Grid,Pagination as APagination,Empty as AEmpty,message,type TableColumnsType} from 'ant-design-vue'
import {CloudDownloadOutlined,FileExcelOutlined,SearchOutlined,SyncOutlined} from '@ant-design/icons-vue'
import {request} from '../api/client'
import {endpoint,type M} from '../api/mappings'

const props=defineProps<{demo:boolean,online:boolean,prompt:boolean}>()
const emit=defineEmits<{saved:[],close:[]}>()
type Preview=M['DirectoryPreview']
type Match=M['DirectoryMatch']
const sources={DEMO:'模拟通讯录',DINGTALK:'钉钉通讯录',FILE:'通讯录文件'}
const choices=(['DINGTALK','FILE','DEMO'] as const).filter(v=>v!=='DEMO'||props.demo).map(value=>({value,label:sources[value]}))
const source=ref<Preview['source']>(props.online?'DINGTALK':props.demo?'DEMO':'FILE')
const appKey=ref(''),appSecret=ref('')
const transient=computed(()=>props.prompt&&source.value==='DINGTALK'&&!props.online)
const file=ref<HTMLInputElement>(),preview=shallowRef<Preview>(),busy=ref(false),saving=ref(false),error=ref('')
const screens=Grid.useBreakpoint(),page=ref(1)
const search=ref(''),filter=ref<Match['state']|'all'>('all')
watch([filter,search,preview],()=>{page.value=1})
const labels={ready:'可补齐',conflict:'需核对',missing:'未匹配',same:'已一致'}
const colors={ready:'cyan',conflict:'orange',missing:'default',same:'green'}
const order=Object.keys(labels)
const rows=computed(()=>[...preview.value?.items??[]].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state))
  .filter(r=>(filter.value==='all'||filter.value===r.state)&&[r.name,r.employee_no,r.department,r.ding_user_id,r.source].some(v=>v.includes(search.value.trim()))))
const columns:TableColumnsType<Match>=[
  {key:'employee',title:'姓名 / 工号',width:126},{dataIndex:'source',title:'来源',width:150},
  {key:'directory',title:'通讯录 UserID / 部门',width:200},{key:'original',title:'已登记 ID',width:165},
  {key:'status',title:'核对结果',width:202}
]
const rowKey=(r:Match)=>JSON.stringify([r.employee_no,r.name])
let key=''
function reset(){
  preview.value=undefined;error.value='';filter.value='all';search.value=''
  if(file.value)file.value.value=''
}
async function load(data?:File){
  if(saving.value||busy.value)return
  reset()
  if(source.value==='FILE'&&!data)return
  if(data&&(!/\.xlsx$/i.test(data.name)||data.size>5*1024*1024)){error.value='请选择 5 MB 以内的 .xlsx 通讯录。';return}
  busy.value=true
  try{
    const payload=transient.value?{source:'DINGTALK',app_key:appKey.value.trim(),app_secret:appSecret.value.trim()}:data??{source:source.value}
    appKey.value='';appSecret.value=''
    preview.value=await request<Preview>(endpoint+'/sync/preview','POST',payload)
    key=crypto.randomUUID()
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
function change(next:string|number){
  appKey.value='';appSecret.value=''
  source.value=next as Preview['source'];reset()
  if(next==='DEMO')void load()
}
async function confirm(){
  if(!preview.value?.preview_id||busy.value||saving.value)return
  saving.value=true;error.value=''
  try{
    const total=await request<M['MappingTotals']>(endpoint+'/sync/confirm','POST',{preview_id:preview.value.preview_id,confirm:true},key)
    message.success('已补齐 '+total.create+' 条'+(source.value==='DEMO'?'模拟':'')+'映射。未发送通知。')
    emit('saved')
  }catch(e){error.value=(e as Error).message}
  finally{saving.value=false}
}
if(source.value==='DEMO')void load()
</script>
<template>
  <AModal open centered class="directory-sync" :width="970" :mask-closable="false" :closable="!saving" :keyboard="!saving" title="同步员工 ID" @cancel="emit('close')">
    <div class="sync">
      <div class="sync-bar">
        <ASegmented :options="choices" :value="source" :disabled="busy||saving" @change="change"/>
        <input ref="file" type="file" accept=".xlsx" hidden @change="load(file?.files?.[0])"/>
        <AButton v-if="source==='FILE'" :disabled="busy||saving" @click="file?.click()"><FileExcelOutlined/>选择通讯录</AButton>
        <AButton v-else-if="source==='DEMO'||online" :disabled="busy||saving" @click="load()"><SyncOutlined/>{{preview?'重新核对':source==='DEMO'?'核对模拟 ID':'读取通讯录'}}</AButton>
      </div>
      <p v-if="source==='DEMO'">仅核对本机虚拟员工。模拟 ID 由 MOCK- 和工号组成，不会读取企业通讯录。</p>
      <p v-else-if="source==='FILE'">选择授权导出的 .xlsx 文件。首行需有「姓名」「钉钉 UserID」，可含「工号」「部门」，均使用文本格式。仅在本机核对非虚拟员工。</p>
      <p v-else-if="online">点击「读取通讯录」后，按应用授权范围读取部门及员工，在本机匹配非虚拟员工。仅读取，不向钉钉上传工单。</p>
      <div v-else-if="transient" class="credentials">
        <p>仅使用已获授权的企业内部应用。凭据只用于本次读取，提交后清空。工单姓名在本机匹配，不上传至钉钉。</p>
        <div v-if="!preview&&!busy" class="connect">
          <label>Client ID<AInput v-model:value="appKey" :maxlength="256" autocomplete="off" placeholder="应用 AppKey"/></label>
          <label>Client Secret<AInputPassword v-model:value="appSecret" :maxlength="512" autocomplete="new-password" placeholder="应用 AppSecret"/></label>
          <AButton type="primary" :disabled="!appKey.trim()||!appSecret.trim()" @click="load()"><SyncOutlined/>读取通讯录</AButton>
        </div>
        <AButton v-else-if="preview" :disabled="saving" @click="reset">重新读取</AButton>
      </div>
      <AAlert v-else show-icon type="info" message="当前为离线版" description="请选择授权导出的通讯录文件，在本机核对员工 ID。"/>
      <AAlert v-if="error" type="error" show-icon :message="error"/>
      <div v-if="busy" class="empty"><ASpin/>正在按姓名核对工号与 UserID…</div>
      <template v-else-if="preview">
        <div class="sync-bar">
          <div class="counts">
            <button :class="{active:filter==='all'}" @click="filter='all'">全部 {{preview.items.length}}</button>
            <button v-for="(label,k) in labels" :key="k" @click="filter=k" :class="{active:filter===k}">{{label}} {{preview.counts[k]}}</button>
          </div>
          <AInput v-model:value="search" allow-clear placeholder="查姓名、工号、部门或 ID" aria-label="搜索同步结果"><template #prefix><SearchOutlined/></template></AInput>
        </div>
        <ATable v-if="screens.md" size="small" :columns="columns" :row-key="rowKey" :data-source="rows" :scroll="{x:838,y:'35vh'}"
          :pagination="{pageSize:5,showSizeChanger:false,hideOnSinglePage:true,size:'small'}" :locale="{emptyText:'没有匹配的人员'}" table-layout="fixed">
          <template #bodyCell="{column,record}">
            <template v-if="column.key==='employee'"><strong>{{record.name||'未提供姓名'}}</strong><small>{{record.employee_no||'缺工号'}}</small></template>
            <template v-else-if="column.key==='directory'">{{record.ding_user_id||'—'}}<small>{{record.department}}</small></template>
            <template v-else-if="column.key==='original'">{{record.original||'—'}}</template>
            <template v-else-if="column.key==='status'">
              <ATag :color="colors[record.state as Match['state']]">{{labels[record.state as Match['state']]}}</ATag>
              <small v-if="record.state!=='same'">{{record.reason}}</small>
            </template>
          </template>
        </ATable>
        <template v-else>
          <div v-if="rows.length" :key="page" class="sync-people">
            <article v-for="row in rows.slice((page-1)*3,page*3)" :key="rowKey(row)">
              <header><strong>{{row.name||'未提供姓名'}}</strong><small>{{row.employee_no||'缺工号'}}</small>
                <ATag :color="colors[row.state]">{{labels[row.state]}}</ATag></header>
              <small>{{[row.source,row.department].filter(Boolean).join(' · ')}}</small>
              <dl><dt>通讯录 ID</dt><dd>{{row.ding_user_id||'—'}}</dd>
                <dt>已登记 ID</dt><dd>{{row.original||'—'}}</dd></dl>
              <small v-if="row.state!=='same'">{{row.reason}}</small>
            </article>
          </div>
          <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="没有匹配的人员"/>
          <APagination v-if="rows.length>3" v-model:current="page" simple size="small" :page-size="3" :total="rows.length"/>
        </template>
      </template>
      <div v-else-if="!error&&source!=='DEMO'" class="empty"><CloudDownloadOutlined/>按姓名精确匹配，工号存在时逐字核对，重名或冲突需人工核实。</div>
      <p class="note">仅预览，未修改员工映射。确认后补齐全部可匹配的空缺，保留已有 ID。筛选只影响预览。</p>
    </div>
    <template #footer>
      <AButton :disabled="saving" @click="emit('close')">关闭</AButton>
      <AButton type="primary" :disabled="!preview?.preview_id||busy" :loading="saving" @click="confirm">
        {{preview?.counts.ready?'确认补齐全部 '+preview.counts.ready+' 条':'暂无可补齐项'}}
      </AButton>
    </template>
  </AModal>
</template>
<style scoped>
.sync{display:grid;gap:14px;grid-template-columns:minmax(0,1fr);padding:10px 0 4px;color:#23415b}
.sync-bar,.counts,.empty{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sync-bar{justify-content:space-between}
.sync-bar .ant-input-affix-wrapper{width:222px;max-width:100%}
.counts{gap:4px}
.counts button{color:#48637b;padding:6px 9px;border-radius:7px;border:0;background:transparent;cursor:pointer;font-size:13px}
.counts .active,.counts button:hover{color:#007687;background:#e6f6f7}
.counts .active{font-weight:600}
.empty{min-height:136px;justify-content:center;background:#f5f9fb;border-radius:12px;padding:18px;color:#506e85}
.empty .anticon{font-size:20px;color:#00838f}
small,p{display:block;margin:0;color:#617889;line-height:1.65;font-size:13px}
small{font-size:12px}
.credentials{display:grid;justify-items:start;border-radius:12px;gap:14px;padding:16px;background:#f4f8fa}
.connect{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;width:100%}
.connect label{flex:1;min-width:180px;display:grid;gap:6px}
.sync-people{overflow:auto;max-height:38vh;overscroll-behavior:contain;display:grid;gap:9px;overflow-wrap:anywhere}
.sync-people article{border:1px solid #dce9ef;border-radius:10px;padding:9px 12px}
.sync-people header{display:flex;align-items:center;gap:9px;margin-bottom:3px}
.sync-people .ant-tag{margin:0 0 0 auto}
.sync-people dl{display:grid;grid-template-columns:75px 1fr;margin:5px 0 0;font-size:13px;gap:3px}
.sync-people dt{color:#627b90}
.sync-people dd{margin:0}
.sync>.ant-pagination{justify-content:center}
.note{border-top:1px solid #e7edf1;padding-top:11px}
.sync :deep(.ant-table-pagination){margin:10px 0 0}
.sync :deep(td){overflow-wrap:anywhere}
@media(max-width:480px){.sync :deep(.ant-segmented-item-label){padding:0 6px;font-size:12px}.counts button{padding:4px}.sync{gap:10px}}
</style>

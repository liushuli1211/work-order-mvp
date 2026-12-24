<script setup lang="ts">
import {computed,ref,shallowRef} from 'vue'
import {Modal as AModal,Button as AButton,Table as ATable,Alert as AAlert,Spin as ASpin,Tag as ATag,
  message,type TableColumnsType} from 'ant-design-vue'
import {CloudUploadOutlined,DownloadOutlined,FileExcelOutlined,UploadOutlined} from '@ant-design/icons-vue'
import {request,HttpError} from '../api/client'
import {endpoint,downloadMappings,type M} from '../api/mappings'
import {dateText} from '../api/orders'

const emit=defineEmits<{close:[],saved:[]}>()
const file=ref<HTMLInputElement>(),name=ref(''),error=ref(''),busy=ref(false),confirming=ref(false),dragging=ref(false)
const preview=shallowRef<M['MappingPreview']>()
const counts=computed(()=>preview.value?.counts)
const pending=computed(()=>busy.value||confirming.value)
const labels={create:'新增',update:'更新',unchanged:'未变化',invalid:'错误'}
const colors={create:'green',update:'blue',unchanged:'default',invalid:'red'}
const columns:TableColumnsType=[
  {title:'行号',dataIndex:'row',width:58},{title:'员工工号',dataIndex:'employee_no',width:114,ellipsis:true},
  {title:'员工姓名',dataIndex:'name',width:104,ellipsis:true},{title:'钉钉 UserID',key:'ding',width:200},
  {title:'所属区县',dataIndex:'district',width:102,ellipsis:true},{title:'备注',dataIndex:'remark',width:120,ellipsis:true},
  {title:'处理结果',key:'result',width:206}
]
const rows=computed(()=>[...preview.value?.items??[]].sort((a,b)=>Number(!!b.issue)-Number(!!a.issue)))
let key=''
function select(e:Event){
  const input=e.target as HTMLInputElement
  void check(input.files)
  input.value=''
}
async function check(files?:FileList|null){
  dragging.value=false
  if(!files?.length||pending.value)return
  const upload=files[0]
  preview.value=undefined
  error.value=''
  name.value=upload.name
  if(files.length!==1||!upload.name.toLowerCase().endsWith('.xlsx')||upload.size>5*1024*1024){
    error.value='每次请选择一个不超过 5 MB 的 .xlsx 文件。'
    return
  }
  busy.value=true
  try{
    preview.value=await request<M['MappingPreview']>(endpoint+'/import/preview','POST',upload)
    key=crypto.randomUUID()
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
async function download(){
  try{await downloadMappings('template')}
  catch(e){error.value=(e as Error).message}
}
async function commit(){
  const preview_id=preview.value?.preview_id
  if(!preview_id||pending.value)return
  error.value=''
  confirming.value=true
  try{
    const result=await request<M['MappingTotals']>(endpoint+'/import/confirm','POST',{preview_id,confirm:true},key)
    void message.success('导入完成，新增 '+result.create+' 条，更新 '+result.update+' 条，未变化 '+result.unchanged+' 条。')
    emit('saved')
  }catch(e){
    if(e instanceof HttpError&&e.status===409)preview.value=undefined
    error.value=(e as Error).message
  }finally{confirming.value=false}
}
</script>
<template>
  <AModal centered open class="mapping-import" :width="preview?1000:640" title="批量导入员工 ID 映射" :mask-closable="false"
    :closable="!pending" :keyboard="!pending" @cancel="emit('close')">
    <div class="map-file">
      <input ref="file" type="file" hidden accept=".xlsx" aria-label="上传员工映射表" @change="select"/>
      <div class="map-import-top">
        <span>工号须与受理工号或当前处理人工号完全一致，保留前导零。</span>
        <AButton type="link" @click="download"><DownloadOutlined/>下载样表</AButton>
      </div>
      <ASpin :spinning="busy" tip="正在校验表格">
        <button v-if="!preview" class="map-drop" :class="{dragging}" :disabled="pending" @click="file?.click()"
          @dragover.prevent="dragging=true" @dragleave="dragging=false" @drop.prevent="check($event.dataTransfer?.files)">
          <CloudUploadOutlined/><strong>点击选择或拖入 Excel 文件</strong>
          <span>仅支持 .xlsx，每批最多 5,000 行，文件不超过 5 MB</span>
        </button>
        <div v-else-if="counts" class="map-batch">
          <div class="map-filename"><FileExcelOutlined/><strong>{{name}}</strong>
            <AButton size="small" :disabled="pending" @click="file?.click()"><UploadOutlined/>重新选择</AButton></div>
          <div class="map-counts"><b>共 {{rows.length}} 行</b><span v-for="(label,k) in labels" :key="k">{{label}} <b>{{counts[k]}}</b></span></div>
          <AAlert v-if="counts.invalid" show-icon type="warning" message="请修正标记的行后重新上传。当前未写入任何数据，错误行已排在最前。"/>
          <AAlert v-else-if="counts.new_employees" type="warning" show-icon
            :message="counts.new_employees+' 个工号尚未登记，确认后将新增员工资料。请核实工号及姓名，责任客户经理重名时不能催办。'"/>
          <AAlert v-else-if="!counts.create&&!counts.update" type="success" show-icon message="全部映射均与当前记录一致，无需重复导入。"/>
          <ATable :columns="columns" :data-source="rows" row-key="row" size="small" table-layout="fixed" :scroll="{x:904,y:310}"
            :pagination="{pageSize:8,showSizeChanger:false,hideOnSinglePage:true,size:'small'}">
            <template #bodyCell="{column,record}">
              <template v-if="column.key==='ding'">
                <small v-if="record.action==='update'&&record.previous_id!==record.ding_user_id">原 ID　{{record.previous_id}}</small>
                {{record.ding_user_id||'—'}}
              </template>
              <template v-if="column.key==='result'">
                <ATag :color="colors[record.action as keyof typeof colors]">{{labels[record.action as keyof typeof labels]}}</ATag>
                <span v-if="record.new_employee">新工号</span>
                <span v-if="record.issue" class="map-issue">{{record.issue}}</span>
              </template>
            </template>
          </ATable>
        </div>
      </ASpin>
      <AAlert v-if="error" type="error" :message="error" show-icon/>
      <div class="map-notes" v-if="!preview">
        <strong>必填</strong><span>员工工号、员工姓名、钉钉 UserID，均使用文本格式。</span>
        <strong>选填</strong><span>所属区县、备注。空白单元格保留原有值。</span>
      </div>
      <p v-else-if="preview.expires_at">预览有效至 {{dateText(preview.expires_at,true)}}。仅处理表内员工，未列出的映射不变。</p>
    </div>
    <template #footer>
      <AButton :disabled="pending" @click="emit('close')">取消</AButton>
      <AButton type="primary" :loading="confirming" :disabled="!preview?.preview_id||!counts||!(counts.create+counts.update)" @click="commit">确认导入</AButton>
    </template>
  </AModal>
</template>
<style scoped>
.map-file,.map-batch{display:grid;gap:14px;min-width:0;grid-template-columns:minmax(0,1fr);padding-bottom:5px}
.map-file p,.map-file small{color:#667d92;font-size:13px;display:block}
.map-import-top,.map-filename,.map-counts{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.map-import-top{justify-content:space-between;font-size:13px;color:#4f6880}
.map-import-top .ant-btn{padding:0}
.map-drop{width:100%;display:grid;justify-items:center;gap:9px;border:1px dashed #a8ccd7;border-radius:12px;padding:32px 12px;background:#f7fbfd}
.map-drop:hover,.map-drop.dragging{border-color:#008293;background:#edf9fb}
.map-drop>.anticon{font-size:40px;color:#158596}
.map-drop strong{font-size:16px}
.map-drop span:last-child,.map-notes{color:#637b91;font-size:13px}
.map-notes{display:grid;grid-template-columns:auto 1fr;gap:8px 12px}
.map-notes strong{color:#163b57}
.map-filename strong{overflow-wrap:anywhere;margin-right:auto}
.map-filename>.anticon{color:#19885e;font-size:18px}
.map-counts{gap:18px;padding:12px 14px;background:#f3f8fa;border-radius:9px}
.map-counts b{font-variant-numeric:tabular-nums;color:#076b7c}
.map-issue{color:#aa361f;font-size:13px}
.map-batch :deep(td){overflow-wrap:anywhere}
</style>

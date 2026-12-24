<script setup lang="ts">
import {computed,ref,shallowRef,watch} from 'vue'
import {Alert as AAlert,Button as AButton,Drawer as ADrawer,Empty as AEmpty,RadioGroup as ARadioGroup,
  Modal as AModal,Spin as ASpin,Table as ATable,Tag as ATag,message,type TableColumnsType} from 'ant-design-vue'
import {CloudUploadOutlined,DownloadOutlined,FileExcelOutlined,CheckCircleFilled,UploadOutlined,HistoryOutlined,ArrowLeftOutlined} from '@ant-design/icons-vue'
import {request,HttpError} from '../api/client'
import {dateText,type FileAction,type Models,type OrderParams} from '../api/orders'

const props=defineProps<{action:FileAction,category:Models['OrderCategory'],params?:OrderParams,switchable?:boolean}>()
const emit=defineEmits<{close:[],saved:[]}>()
const kind=ref(props.category),tab=ref<'import'|'history'>('import'),range=ref('filtered')
const labels={SINGLE:'公众工单',BULK:'大宗工单'}
const choices=Object.entries(labels).map(([value,label])=>({value,label}))
const filters=computed(()=>Object.fromEntries(Object.entries(props.params??{}).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,String(v)])))
const hasFilters=computed(()=>Object.keys(filters.value).some(k=>k!=='snapshot'&&k!=='sort'&&k!=='view'))
const base=computed(()=>'/order-files/'+kind.value+'/')
const preview=shallowRef<Models['OrderFilePreview']>(),done=ref<Models['OrderFileReceipt']>()
const records=ref<Models['OrderFileReceipt'][]>([])
const busy=ref(''),error=ref(''),dragging=ref(false),file=ref<HTMLInputElement>(),filename=ref('')
const rows=computed(()=>[...preview.value?.items??[]].sort((a,b)=>Number(!!b.issue)-Number(!!a.issue)))
const issueSummary=computed(()=>{
  const lines=rows.value.filter(r=>r.issue).map(r=>r.row)
  return '请核对原表第 '+lines.slice(0,8).join('、')+' 行'+(lines.length>8?'等 '+lines.length+' 行':'')+'。错误行已排在前面，修正后请重新选择文件。'
})
const columns=computed<TableColumnsType>(()=>[
  {title:'行号',dataIndex:'row',width:54},
  {title:'订单号',dataIndex:'number',width:160,ellipsis:true},
  ...kind.value==='SINGLE'?[{title:'流水号',dataIndex:'serial_no',width:136,ellipsis:true}]:[],
  {title:kind.value==='SINGLE'?'受理工号':'当前处理人工号',dataIndex:'staff_no',width:127,ellipsis:true},
  {title:'环节',dataIndex:'stage',width:120,ellipsis:true},{title:'校验结果',key:'issue',width:196}
])
let key=''
function reset(){
  preview.value=undefined;done.value=undefined;error.value='';filename.value=''
}
async function history(){
  busy.value='history'
  try{records.value=(await request<Models['OrderFileHistory']>('/order-files/history'+(props.switchable?'':'?category='+kind.value))).items}
  catch(e){error.value=(e as Error).message}
  finally{busy.value=''}
}
watch(kind,reset)
watch(tab,()=>{error.value='';if(tab.value==='history')void history()})
async function upload(list?:FileList|null){
  dragging.value=false
  if(!list?.length||busy.value)return
  reset()
  const data=list[0]
  if(list.length!==1||!data.name.toLowerCase().endsWith('.xlsx')||data.size>5*1024*1024){
    error.value='请选择一个不超过 5 MB 的 .xlsx 文件。';return
  }
  filename.value=data.name
  busy.value='preview'
  try{
    preview.value=await request<Models['OrderFilePreview']>(base.value+'preview?file_name='+encodeURIComponent(data.name),'POST',data)
    key=crypto.randomUUID()
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=''}
}
function select(e:Event){
  const el=e.target as HTMLInputElement
  void upload(el.files)
  el.value=''
}
async function save(){
  const id=preview.value?.preview_id
  if(!id||busy.value)return
  busy.value='save';error.value=''
  try{
    done.value=await request<Models['OrderFileReceipt']>(base.value+'confirm','POST',{preview_id:id,confirm:true},key)
    preview.value=undefined
    emit('saved')
  }catch(e){
    if(e instanceof HttpError&&e.status===409)preview.value=undefined
    error.value=(e as Error).message
  }finally{busy.value=''}
}
async function download(mode:'template'|'export'){
  if(busy.value)return
  busy.value=mode;error.value=''
  try{
    const empty=mode==='template'
    const blob=await request<Blob>(base.value+mode,empty?'GET':'POST',empty?undefined:{filters:range.value==='all'?{}:filters.value})
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download=labels[kind.value]+(empty?'导入样表':'导出')+'.xlsx'
    document.body.appendChild(link);link.click();link.remove()
    window.setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    void message.success('文件已生成，请查看浏览器下载。')
    if(!empty)emit('close')
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=''}
}
</script>
<template>
  <AModal v-if="action==='export'" open centered class="order-export" :width="450" :keyboard="!busy" :closable="!busy"
    :mask-closable="!busy" @cancel="emit('close')">
    <template #title>导出{{labels[kind]}}</template>
    <div class="files-body export-body">
      <ARadioGroup v-if="switchable" v-model:value="kind" aria-label="工单分类" option-type="button" :options="choices" :disabled="!!busy"/>
      <ARadioGroup v-if="hasFilters" v-model:value="range" aria-label="导出范围" :disabled="!!busy"
        :options="[{label:'当前筛选结果',value:'filtered'},{label:'全部'+labels[kind],value:'all'}]"/>
      <p>{{hasFilters&&range==='filtered'?'导出符合筛选条件的所有分页。':'导出全部'+labels[kind]+'。'}}{{kind==='SINGLE'?'包含历史环节和转交前的责任人。':'每张订单包含全部原始节点和历史批次。'}}</p>
      <AAlert show-icon type="warning" message="Excel 包含未脱敏的联系方式，请仅保存在已获授权的设备上。"/>
      <AAlert v-if="error" type="error" show-icon :message="error"/>
    </div>
    <template #footer>
      <AButton :disabled="!!busy" @click="emit('close')">取消</AButton>
      <AButton type="primary" aria-label="确认导出" :loading="busy==='export'" @click="download('export')"><DownloadOutlined/>确认导出</AButton>
    </template>
  </AModal>
  <ADrawer v-else open class="order-files" placement="right" :width="'min(750px, 100vw)'" :closable="!busy" :keyboard="!busy"
    :mask-closable="!busy" @close="emit('close')">
    <template #title><div class="files-line">{{tab==='history'?'导入记录':'导入 Excel'}} <ATag color="cyan">{{switchable&&tab==='history'?'全部分类':labels[kind]}}</ATag></div></template>
    <template #extra>
      <AButton v-if="tab==='import'" type="link" :disabled="!!busy" @click="tab='history'"><HistoryOutlined/>导入记录</AButton>
      <AButton v-else type="link" :disabled="!!busy" @click="tab='import'"><ArrowLeftOutlined/>返回导入</AButton>
    </template>
    <div class="files-body">
      <ARadioGroup v-if="switchable&&tab!=='history'" v-model:value="kind" option-type="button" :options="choices" :disabled="!!busy"/>
      <AAlert v-if="error" type="error" show-icon :message="error"/>
      <template v-if="tab==='import'">
        <input ref="file" type="file" accept=".xlsx" hidden :aria-label="labels[kind]+'文件'" @change="select"/>
        <div v-if="done" class="files-success">
          <CheckCircleFilled/><h2>已导入{{done.row_count}} 行，{{kind==='SINGLE'?'共 '+done.group_count+' 张订单':'按人员分为 '+done.group_count+' 组'}}</h2>
          <p>{{done.file_name}}　·　{{done.batch_id}}</p>
          <AButton @click="reset">继续导入</AButton>
        </div>
        <template v-else>
          <div class="files-line files-title"><h3>导入{{labels[kind]}}</h3>
            <AButton aria-label="下载样表" type="link" :loading="busy==='template'" @click="download('template')"><DownloadOutlined/>下载样表</AButton>
          </div>
          <p v-if="kind==='SINGLE'">只需填写<strong>订单号、受理工号</strong>。姓名留空时，按完整工号从员工名单或本表匹配。无法匹配时，请补填受理工号姓名。其他列可省略或留空。</p>
          <p v-else>只需填写<strong>订单号</strong>，其他列可省略或留空。按订单号和当前处理人工号分组，缺工号的行单独保留。</p>
          <ASpin :spinning="busy==='preview'" tip="正在校验">
            <button v-if="!preview" class="files-drop" :class="{dragging}" :disabled="!!busy" @click="file?.click()"
              @dragover.prevent="dragging=true" @dragleave="dragging=false" @drop.prevent="upload($event.dataTransfer?.files)">
              <CloudUploadOutlined/><strong>点击选择或拖入{{labels[kind]}} Excel</strong>
              <span>单张工作表 · .xlsx · 每批最多 5,000 行，5 MB</span>
            </button>
            <div v-else class="files-body">
              <div class="files-line files-name"><FileExcelOutlined/><strong>{{filename}}</strong>
                <AButton :disabled="!!busy" size="small" @click="file?.click()"><UploadOutlined/>重新选择</AButton></div>
              <AAlert v-if="preview.duplicate" show-icon type="info" :message="'该文件已经导入，本次未重复写入。原批次 '+preview.duplicate.batch_id"/>
              <template v-else>
                <div class="files-totals">
                  <div>原始行<b>{{preview.row_count}}</b></div><div>{{kind==='SINGLE'?'订单数':'人员分组'}}<b>{{preview.group_count}}</b></div>
                  <div>同号多人<b>{{preview.multi_person}}</b></div><div>错误行<b :class="{bad:preview.invalid}">{{preview.invalid}}</b></div>
                </div>
                <AAlert v-if="preview.invalid" type="error" show-icon :message="issueSummary"/>
                <AAlert v-if="preview.numeric_ids" type="warning" show-icon :message="preview.numeric_ids+' 行含数值型编号，请核对前导零。'"/>
                <AAlert v-if="preview.new_headers.length" type="info" show-icon :message="'确认后登记以下扩展列，保留原值。 '+preview.new_headers.join('、')"/>
                <ATable size="small" class="files-preview" :data-source="rows" :columns="columns" table-layout="fixed" row-key="row"
                  :pagination="{pageSize:8,size:'small',showSizeChanger:false,hideOnSinglePage:true}" :scroll="{x:kind==='SINGLE'?793:657,y:300}">
                  <template #bodyCell="{column,record}">
                    <span v-if="column.key==='issue'" :class="{bad:record.issue,good:!record.issue}">{{record.issue||record.note||'通过'}}</span>
                  </template>
                </ATable>
                <p v-if="preview.expires_at">请在 {{dateText(preview.expires_at,true)}} 前确认。不会覆盖其他批次的记录。</p>
              </template>
            </div>
          </ASpin>
          <div v-if="!preview" class="files-notes">
            <strong>填表说明</strong><p>第一行放字段名，编号、工号和电话请用文本格式。请上传已获授权的文件。</p>
            <p>选择文件后先预览。确认导入时整批写入，相同文件重复提交只保留一批。</p>
            <p v-if="kind==='BULK'">列表按订单号合并，详情保留全部原始节点。催办取订单最近批次，可选当前处理人、受理工号或责任客户经理。责任客户经理按姓名精确匹配，重名时暂停催办。</p>
            <p v-else>同一订单可有多个流水号，所有环节都会保留。再次导入会追加历史并更新责任人。同批出现多个受理工号时，请先核对。</p>
          </div>
        </template>
      </template>
      <ASpin v-else :spinning="busy==='history'">
        <p>最近 100 个成功批次</p>
        <article v-for="r of records" :key="r.batch_id">
          <div class="files-line"><ATag :color="r.category==='BULK'?'geekblue':'cyan'">{{labels[r.category]}}</ATag>
            <strong>{{r.file_name}}</strong><span>{{r.row_count}} 行 · {{r.group_count}} 组</span></div>
          <p>{{dateText(r.committed_at,true)}}　{{r.operator}}　{{r.batch_id}}</p>
        </article>
        <AEmpty v-if="!records.length" description="暂无导入记录"/>
      </ASpin>
    </div>
    <template #footer>
      <div class="files-end">
        <AButton :disabled="!!busy" @click="emit('close')">{{done||tab==='history'?'关闭':'取消'}}</AButton>
        <AButton v-if="tab==='import'&&!done" type="primary" :loading="busy==='save'" :disabled="!preview?.preview_id" @click="save">确认导入</AButton>
      </div>
    </template>
  </ADrawer>
</template>
<style scoped>
.files-body{display:grid;grid-template-columns:minmax(0,1fr);gap:17px;overflow-wrap:anywhere}
.export-body{gap:14px;padding:8px 0}
.files-line,.files-end{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.files-title{justify-content:space-between}.files-title .ant-btn{padding:0}
.files-body h3{margin:0;font-size:17px;color:#0c3052}
.files-body p,.files-drop span:last-child{color:#58728b;line-height:1.8}
.files-drop{width:100%;display:grid;justify-items:center;gap:10px;border:1px dashed #9cc6ce;border-radius:12px;background:#f6fbfd;padding:46px 14px}
.files-drop.dragging,.files-drop:hover{background:#e9f9fa;border-color:#008193}
.files-drop .anticon{font-size:44px;color:#0b8391}.files-drop strong{font-size:16px}
.files-notes{display:grid;gap:7px;border-radius:12px;background:#f5f8fb;padding:17px 20px}
.files-name strong,.files-line strong{margin-right:auto}
.files-totals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;color:#526c86}
.files-totals div{background:#f1f7fa;border-radius:9px;padding:12px}
.files-totals b{display:block;font-size:22px;color:#08364f}
.files-body .bad{color:#bd321f}.files-body .good{color:#057658}
.files-success{display:grid;justify-items:center;text-align:center;gap:14px;padding:55px 10px}
.files-success .anticon{font-size:41px;color:#14a085}
.files-preview :deep(td){overflow-wrap:anywhere}
.files-body article{padding:15px 0;border-bottom:1px solid #e6edf3}
.files-body article p{margin-top:6px;font-size:13px}
.files-end{justify-content:flex-end;padding:5px}
@media(max-width:580px){
  .files-totals{grid-template-columns:1fr 1fr}
}
</style>

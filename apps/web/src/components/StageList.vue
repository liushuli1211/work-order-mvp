<script setup lang="ts">
import {ref,watch,computed} from 'vue'
import {Button as AButton,Spin as ASpin,Alert as AAlert,Empty as AEmpty,Pagination as APagination} from 'ant-design-vue'
import {DownOutlined,UpOutlined} from '@ant-design/icons-vue'
import {getStages,dateText,fieldText,type Models,type FieldName} from '../api/orders'
import {useCatalog} from '../api/catalog'

const props=defineProps<{id:string,snapshot:string,latestId?:string}>()
const emit=defineEmits<{refresh:[]}>()
const {fields}=useCatalog()
const labels=computed(()=>fields.value.filter(f=>f.layer==='ORIGINAL').map(f=>[f.logical_name as FieldName,f.header] as const))
const data=ref<Models['StagePage']>()
const busy=ref(false)
const error=ref('')
const active=ref('')
const limit=8
let task=0
async function load(page=1){
  const token=++task
  busy.value=true
  error.value=''
  active.value=''
  try{
    const result=await getStages(props.id,{page,page_size:limit,snapshot:props.snapshot})
    if(token===task)data.value=result
  }catch(e){if(token===task)error.value=(e as Error).message}
  finally{if(token===task)busy.value=false}
}
watch(()=>[props.id,props.snapshot],()=>{data.value=undefined;void load()},{immediate:true})
</script>
<template>
  <div class="stage-list">
    <AAlert v-if="error" :message="error" show-icon type="warning"><template #action><AButton size="small" @click="emit('refresh')">刷新工单</AButton></template></AAlert>
    <ASpin v-else :spinning="busy">
      <AEmpty v-if="data&&!data.total" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无来源环节记录"/>
      <template v-else-if="data">
        <div class="stage-note">按导入时间从新到旧排列。同批次按原表行号倒序，取最近一条有名称的环节。</div>
        <article v-for="row of data.items" :key="row.stage_record_id" class="stage-entry" :class="{latest:row.stage_record_id===latestId}">
          <button class="stage-head" :aria-expanded="active===row.stage_record_id" @click="active=active===row.stage_record_id?'':row.stage_record_id">
            <div><b>{{row.fields.stage_name||'未填写环节'}}</b><em v-if="row.stage_record_id===latestId">最近</em>
              <small v-if="row.fields.serial_no">流水号 {{row.fields.serial_no}}</small>
              <small>状态原码 {{row.fields.status_code||'—'}}　{{row.fields.status_text||''}}</small></div>
            <div>导入时间<small>{{dateText(row.imported_at,true)}}</small></div>
            <div>{{row.source.batch_id}}<small>{{row.source.sheet}} · 第 {{row.source.row_number}} 行</small></div>
            <span>{{active===row.stage_record_id?'收起':'原始行'}} <UpOutlined v-if="active===row.stage_record_id"/><DownOutlined v-else/></span>
          </button>
          <div v-if="active===row.stage_record_id" class="row-source">
            <h4>原始时间</h4>
            <div v-for="t in row.source_times" :key="t.column_number">第 {{t.column_number}} 列 · {{t.header}}　{{t.raw_value||'—'}}　{{t.format||''}}　解析值 {{dateText(t.parsed_at,true)}}</div>
            <div v-if="!row.source_times.length">未记录原始时间</div>
            <h4>来源字段</h4>
            <div class="raw-values"><div v-for="[key,name] in labels" :key="key"><small>{{name}}</small>
              {{row.present_fields.includes(key)?fieldText(key,row.fields[key]):'缺列'}}</div></div>
            <h4 v-if="row.extensions.length">扩展字段</h4>
            <div v-for="x in row.extensions" :key="x.column_number">第 {{x.column_number}} 列 · {{x.header}}　{{x.raw_value||'—'}}　{{x.state==='PENDING'?'待映射':''}}</div>
            <p>来源行 {{row.source.row_id}}　记录时间 {{dateText(row.imported_at,true)}}</p>
          </div>
        </article>
        <APagination v-if="data.total>limit" size="small" :show-size-changer="false" :current="data.page" :page-size="limit" :total="data.total" @change="load"/>
      </template>
    </ASpin>
  </div>
</template>
<style scoped>
.stage-note,.row-source p{color:#607892;font-size:13px;margin-bottom:12px}
.stage-entry{border:1px solid #e1ebf2;margin:0 0 9px;border-radius:9px;overflow:hidden;background:white}
.stage-head{width:100%;display:grid;grid-template-columns:1.05fr 1fr 1.4fr auto;gap:10px;align-items:center;text-align:left;line-height:1.6;padding:12px 14px;color:#34536e;font-size:13px;overflow-wrap:anywhere}
.stage-entry.latest{border-color:#96cecf}
.latest .stage-head{background:#f4fbfb}
.stage-head em{display:inline-block;margin-left:8px;border-radius:5px;color:#006d71;background:#d9f2ef;padding:1px 7px;font-size:12px;font-style:normal}
.stage-head:hover{background:#f6fbfd}
.stage-head b{color:#123659;font-size:14px}
.stage-head span{color:#00788a}
.stage-head small{display:block;color:#59708b;font-size:12px}
.row-source{line-height:1.6;padding:0 16px 12px;color:#213e5d;font-size:13px;overflow-wrap:anywhere;border-top:1px solid #edf2f7}
.row-source h4{margin:14px 0 6px;font-size:14px}
.raw-values{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 14px}
.raw-values small{display:inline-block;color:#617b92;font-size:13px;width:103px}
.row-source p{margin:12px 0 0}
@media(max-width:680px){.stage-head,.raw-values{grid-template-columns:1fr 1fr}.raw-values small{display:block}}
</style>

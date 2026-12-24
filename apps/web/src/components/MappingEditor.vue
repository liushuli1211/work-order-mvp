<script setup lang="ts">
import {computed,reactive,ref} from 'vue'
import {Alert as AAlert,Input as AInput,Textarea as ATextarea,Modal as AModal,message} from 'ant-design-vue'
import {request} from '../api/client'
import {endpoint,type Mapping,type M} from '../api/mappings'

const props=defineProps<{item?:Mapping,remove?:boolean}>()
const emit=defineEmits<{close:[],saved:[]}>()
const row=props.item
const form=reactive({employee_no:row?.employee_no??'',name:row?.name??'',ding_user_id:row?.ding_user_id??'',
  district:row?.district??'',remark:row?.remark??''})
const busy=ref(false),error=ref('')
const title=props.remove?'删除映射':row?.mapping_id?'编辑映射':'新增映射'
const ready=computed(()=>props.remove||!!(form.employee_no.trim()&&form.name.trim()&&form.ding_user_id.trim()))
let key='',fingerprint=''
async function save(){
  if(!ready.value||busy.value)return
  if(!props.remove&&(/\s/.test(form.employee_no)||/\s/.test(form.ding_user_id))){
    error.value='员工工号和钉钉 UserID 不能包含空格，请核对原文。'
    return
  }
  const content=JSON.stringify(form)
  if(content!==fingerprint){fingerprint=content;key=crypto.randomUUID()}
  busy.value=true
  error.value=''
  try{
    if(props.remove&&row?.mapping_id){
      await request<M['MappingDeleted']>(endpoint+'/'+encodeURIComponent(row.mapping_id),'DELETE',{confirm:true},key)
    }else if(row){
      const data:M['IdentityUpdate']={enterprise_id:row.enterprise_id,ding_user_id:form.ding_user_id,district:form.district,
        remark:form.remark,expected_version:row.version,confirm:true}
      await request<M['IdentityReceipt']>('/employees/'+encodeURIComponent(row.employee_id)+'/ding-identity','PUT',data,key)
    }else{
      const data:M['MappingCreate']={...form,confirm:true}
      await request<M['IdentityReceipt']>(endpoint,'POST',data,key)
    }
    void message.success(props.remove?'已删除映射，员工和历史记录已保留。':'员工 ID 映射已保存。')
    emit('saved')
  }catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
</script>
<template>
  <AModal centered open class="mapping-editor" :width="remove?470:560" :title="title" :mask-closable="false" :closable="!busy"
    :keyboard="!busy" :confirm-loading="busy" :ok-button-props="{disabled:!ready,danger:remove}" :cancel-button-props="{disabled:busy}"
    :ok-text="remove?'确认删除':'保存映射'" cancel-text="取消" @ok="save" @cancel="emit('close')">
    <div v-if="remove&&row" class="map-remove">
      <p>确认删除 <strong>{{row.name}}（{{row.employee_no}}）</strong> 的钉钉 UserID <b>{{row.ding_user_id}}</b> 吗？</p>
      <AAlert type="warning" show-icon :message="'此 ID 将停止接收催办。保留员工资料、'+row.order_count+' 张在责工单和全部历史记录。'"/>
    </div>
    <form v-else class="map-form" @submit.prevent="save">
      <p>工号须与受理工号或当前处理人工号一致，保留开头的 0。责任客户经理按完整姓名唯一匹配。</p>
      <div class="identity-pair">
        <label><span><em>*</em> 员工工号</span>
          <AInput v-model:value="form.employee_no" aria-label="员工工号" :disabled="!!row||busy" :maxlength="128" placeholder="请输入完整工号"/>
        </label>
        <label><span><em>*</em> 员工姓名</span>
          <AInput v-model:value="form.name" aria-label="员工姓名" :disabled="!!row||busy" :maxlength="128" placeholder="填写员工姓名"/>
        </label>
      </div>
      <label><span><em>*</em> 钉钉 UserID</span>
        <AInput v-model:value="form.ding_user_id" aria-label="钉钉 UserID" :disabled="busy" :maxlength="256" placeholder="填写该员工的钉钉 UserID"/>
      </label>
      <label><span>所属区县</span>
        <AInput v-model:value="form.district" aria-label="所属区县" :maxlength="128" :disabled="busy" placeholder="选填"/>
      </label>
      <label><span>备注</span>
        <ATextarea v-model:value="form.remark" aria-label="备注" :disabled="busy" :maxlength="500" :rows="2" placeholder="选填"/>
      </label>
      <p>{{row?'保存后，新催办将使用此映射。历史催办保持不变。':'新工号将加入员工名册，不会创建登录账号。'}}</p>
    </form>
    <AAlert v-if="error" type="error" show-icon :message="error" style="margin-top:10px"/>
  </AModal>
</template>
<style scoped>
.map-form,.map-form label,.map-remove{display:grid;gap:14px;min-width:0}
.map-form,.map-remove{padding:6px 0 10px}
.map-form label{gap:6px;font-weight:550}
.map-form p{font-size:13px;color:#607890}
.map-form em{color:#cf3737;font-style:normal}
.map-form :deep(.ant-input){font-weight:400;min-height:36px}
.identity-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.map-remove p{line-height:1.8;overflow-wrap:anywhere}
@media(max-width:480px){.identity-pair{grid-template-columns:1fr}}
</style>

<script setup lang="ts">
import {computed,ref} from 'vue'
import {Checkbox as ACheckbox,Alert as AAlert,Button as AButton,InputPassword as AInputPassword,message} from 'ant-design-vue'
import {LinkOutlined} from '@ant-design/icons-vue'
import {useAssistant,modelMessage,type Report} from '../api/assistant'
import {request} from '../api/client'
defineProps<{page?:boolean}>()
const emit=defineEmits<{done:[]}>()
const {connection,online,homeRevision}=useAssistant()
const secret=ref(''),keyError=ref(''),saving=ref(false)
const remember=ref(false)
const stored=computed(()=>['SAVED','ERROR'].includes(connection.value?.local_state??''))
const persist=computed(()=>stored.value||!!connection.value?.local_state&&remember.value)
async function configure(remove=false){
  if(saving.value)return
  keyError.value='';saving.value=true
  try{
    const local=remove?stored.value:persist.value
    const result=await request<Report['connection']>('/assistant/connection','POST',{key:remove?'':secret.value.trim(),...(local?{persist:true}:{})})
    remember.value=false
    connection.value=result;online.value=true;homeRevision.value++
    emit('done')
    message.success(remove?(local?'已移除本机保存的密钥':'本次会话的密钥已清除'):
      local?'已在本机加密保存，重启后自动启用。':'已启用云端分析，首页会自动分析当前分类。')
  }catch(e){keyError.value=modelMessage((e as Error).message)}
  finally{secret.value='';saving.value=false}
}

</script>
<template>
    <div class="model-setup">
      <p>启用后，首页会自动分析当前分类的虚拟工单。公众和大宗分别复用本次登录的分析结果，数据不变时刷新不会重复调用。</p>
      <p>自动分析、提问和重试可能产生模型费用。只发送问题、匿名统计与对话主题，不附带 Excel、订单明细或人员名单。关闭「云端分析」可暂停调用。</p>
      <AAlert v-if="!connection?.available" type="info" message="当前为离线版，仅提供本地分析。"/>
      <AAlert v-else-if="!connection.synthetic" type="warning" message="存在非演示数据，云端分析已关闭。"/>
      <template v-else>
        <div class="key-label"><label :for="page?'settings-model-key':'model-key'">API Key</label><a href="https://api-docs.deepseek.com/zh-cn/" target="_blank" rel="noopener noreferrer">查看模型服务商说明 <LinkOutlined/></a></div>
        <AInputPassword :id="page?'settings-model-key':'model-key'" v-model:value="secret" autocomplete="off" :placeholder="connection.local_state==='SAVED'?'已保存，输入新密钥可替换':'请输入 API Key'" :maxlength="256"/>
      </template>
      <AAlert v-if="connection?.local_state==='ERROR'" type="warning" show-icon message="本机密钥无法读取，请重新保存或移除。"/>
      <p v-else-if="connection?.local_state==='SAVED'">密钥已在当前 Windows 用户下加密保存，重新登录或重启服务后仍可使用。输入框不会显示已保存的密钥。</p>
      <template v-else-if="connection?.local_state&&connection.synthetic">
        <ACheckbox v-model:checked="remember" :disabled="saving">在本机加密保存，重启后自动启用</ACheckbox>
        <p>{{remember?'仅当前 Windows 用户和此平台的管理员账号可用。可随时移除，不随体验包分发。':'不勾选时，新密钥仅本次登录有效，退出登录或服务重启后清除。'}}</p>
      </template>
      <p v-else-if="connection?.temporary">本机服务临时载入了演示密钥。移除、替换或重启服务即清除。这里另填的密钥只在本次登录有效。</p>
      <p v-else-if="connection?.available&&connection.synthetic">页面填写的密钥仅保存在本机服务内存，退出登录、会话过期或服务重启后清除。</p>
      <AAlert v-if="keyError" type="error" :message="keyError"/>
      <div class="assistant-controls">
        <AButton v-if="stored||connection?.configured" danger @click="configure(true)" :disabled="saving">{{stored?'移除本机密钥':connection?.temporary?'移除本机演示密钥':'移除密钥'}}</AButton>
        <AButton v-else-if="!page" @click="emit('done')">取消</AButton>
        <AButton v-if="connection?.available&&connection.synthetic" type="primary" :disabled="!secret.trim()" :loading="saving" @click="configure()">{{stored?'更新本机密钥':persist?'保存并启用':'本次登录启用'}}</AButton>
      </div>
    </div>
</template>
<style scoped>
.model-setup{display:grid;gap:13px;margin-top:16px}
.key-label{display:flex;align-items:center;justify-content:space-between;margin-bottom:-8px}
.key-label label{font-weight:600}
.key-label a{color:#007a8a;font-size:13px}
.model-setup p{margin:0;line-height:1.7;color:#435e72}
.assistant-controls{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}
.assistant-controls .ant-btn-primary{margin-left:auto}
</style>

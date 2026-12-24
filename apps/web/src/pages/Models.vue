<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {Alert as AAlert,Button as AButton,Spin as ASpin,Switch as ASwitch} from 'ant-design-vue'
import {CloudOutlined,LockOutlined,RightOutlined} from '@ant-design/icons-vue'
import AssistantMark from '../components/AssistantMark.vue'
import ModelSetup from '../components/ModelSetup.vue'
import {request} from '../api/client'
import {useAssistant,modelMessage,type Report} from '../api/assistant'
const {connection,online}=useAssistant()
const busy=ref(true),error=ref('')
const ready=computed(()=>connection.value?.available&&connection.value.synthetic&&connection.value.configured)
const active=computed(()=>ready.value&&online.value)
const status=computed(()=>!connection.value?.available?'离线版':!connection.value.synthetic?'仅本地分析':
  connection.value.local_state==='ERROR'?'密钥读取失败':!ready.value?'未配置密钥':!online.value?'已暂停':
  connection.value.local_state==='SAVED'?'本机已保存 · 已启用':connection.value.temporary?'临时密钥':'本次登录已启用')
async function refresh(){
  busy.value=true
  error.value=''
  const previous=connection.value
  try{
    const state=await request<Report['connection']>('/assistant/connection')
    if(previous===connection.value)connection.value=state
  }catch(e){error.value=modelMessage((e as Error).message)}
  finally{busy.value=false}
}
onMounted(refresh)
</script>
<template>
  <main class="models">
    <header><AssistantMark/><h1>模型设置</h1></header>
    <ASpin v-if="busy"/>
    <AAlert type="error" v-else-if="error" :message="error" show-icon><template #action><AButton size="small" @click="refresh">重试</AButton></template></AAlert>
    <div v-else class="layout">
      <section>
        <div class="heading"><CloudOutlined/><h2>云端分析</h2>
          <span class="status" :class="{on:active}">{{status}}</span>
          <ASwitch v-if="ready" v-model:checked="online" aria-label="云端分析"/>
        </div>
        <ModelSetup page/>
      </section>
      <aside>
        <h2>使用范围</h2>
        <dl>
          <dt>首页督办提示</dt><dd>{{active&&!connection?.temporary?'自动分析':'本地统计'}}</dd>
          <dt>AI 督办助手</dt><dd>{{active?'云端分析':'本地分析'}}</dd>
          <dt>通知方式</dt><dd>本机模拟</dd>
        </dl>
        <p><LockOutlined/> 仅虚拟工单可使用云端分析。导入非演示工单后，系统将切回本地分析。</p>
        <RouterLink to="/overview">查看首页督办提示 <RightOutlined/></RouterLink>
      </aside>
    </div>
  </main>
</template>
<style scoped>
.models{padding:clamp(18px,2.5vh,28px) var(--gutter);color:#15324a}
header,.heading{display:flex;gap:11px;align-items:center}
header{font-size:clamp(22px,1.62vw,29px);margin-bottom:22px}
h1,h2{margin:0;font-weight:650;color:#122e47}
h1{font-size:inherit}
h2{font-size:17px}
.layout{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(288px,1fr);align-items:start;gap:20px;max-width:1240px}
section,aside{background:white;padding:clamp(20px,2vw,30px);border-radius:16px;border:1px solid #e5eef2;box-shadow:0 4px 20px #284d6706}
.heading{font-size:20px;color:#007a88;flex-wrap:wrap;padding-bottom:17px;border-bottom:1px solid #e3edf2}
.status{margin-left:auto;font-size:13px;color:#536d80;background:#f2f6f9;border-radius:6px;padding:4px 9px}
.status.on{color:#007568;background:#e4f7f2}
dl{display:grid;grid-template-columns:auto 1fr;gap:18px 10px;margin:24px 0;color:#4f687c}
dd{margin:0;color:#15324a;text-align:right;font-weight:550}
aside p{background:#f4f8fb;color:#536c80;padding:13px 15px;border-radius:10px;line-height:1.7;font-size:13px}
a{display:inline-flex;align-items:center;gap:4px;font-size:14px;color:#007989;margin-top:8px}
a .anticon{font-size:11px}
.models :deep(.model-setup){gap:18px}
.models :deep(.ant-input-password){min-height:40px}
@media(max-width:1000px){.layout{grid-template-columns:minmax(0,1fr)}}
</style>

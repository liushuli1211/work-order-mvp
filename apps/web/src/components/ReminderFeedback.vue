<script setup lang="ts">
import {Button as AButton,Textarea as ATextarea} from 'ant-design-vue'
import {CheckOutlined} from '@ant-design/icons-vue'
import {feedbackTopics,maxMessageLength,type useFeedback} from './feedback'
const props=defineProps<{feedback:ReturnType<typeof useFeedback>,busy:boolean}>()
const {message,active,choose,warning}=props.feedback
</script>
<template>
  <section class="feedback-panel" aria-label="催办用语">
    <div class="to-label"><strong>催办用语</strong><span>可多选</span>
      <AButton v-if="active.length" class="clear-topics" size="small" type="link" :disabled="busy" @click="choose()">清空选择</AButton>
    </div>
    <div class="topic-grid">
      <AButton v-for="([label],i) in feedbackTopics" :key="label" :aria-label="label" :aria-pressed="active.includes(i)"
        :disabled="busy" @click="choose(i)">
        <CheckOutlined v-if="active.includes(i)" aria-hidden="true"/>{{label}}
      </AButton>
    </div>
    <span v-if="warning" role="alert" class="topic-warning">{{warning}}</span>
  </section>
  <div class="to-label"><strong>催办内容</strong></div>
  <div class="remind-edit"><ATextarea v-model:value="message" aria-label="催办内容" :maxlength="maxMessageLength" :auto-size="{minRows:3,maxRows:6}" :disabled="busy" show-count @input="warning=''"/></div>
</template>
<style scoped>
.to-label{display:flex;align-items:center;gap:10px;color:#647b91;font-size:13px;margin:16px 0 10px}
.to-label strong{font-size:15px;color:#123250}
.remind-edit{padding:0 0 18px}
.feedback-panel .to-label{height:24px;margin-bottom:9px}
.clear-topics{margin-left:auto;padding:0;font-size:13px}
.topic-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
.topic-grid .ant-btn{height:35px;padding:0 4px;box-shadow:none;font-size:13px;color:#365671;background:#fafcfe;border-color:#dce6ee}
.topic-grid .ant-btn:hover,.topic-grid .ant-btn[aria-pressed=true]{color:#006e7c;background:#ebf9f8;border-color:#58b4b1}
.topic-grid .ant-btn[aria-pressed=true]{font-weight:600}
.topic-grid :deep(.anticon+span){margin-inline-start:5px}
.topic-warning{display:block;color:#a35300;font-size:13px;margin:8px 0}
@media(max-width:650px){.topic-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.topic-grid .ant-btn{height:31px}}
</style>

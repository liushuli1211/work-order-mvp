<script setup lang="ts">
import {Button as AButton,Checkbox as ACheckbox} from 'ant-design-vue'
import {ref} from 'vue'
import NoticeImage from './NoticeImage.vue'
import type {Notice} from './reminderImage'
import {SendOutlined} from '@ant-design/icons-vue'

defineProps<{
  people:{name:string,no:string,numbers:string[],account?:string|null,issue?:string|null}[]
  role:string,total:number,message:string,busy:boolean,disabled:boolean,
  notice?:Notice,warning?:string,checked:boolean,problem?:string
}>()
const showing=ref(false),sampleReceived=ref(false)
const emit=defineEmits<{peek:[index:number],close:[],submit:[],check:[checked:boolean]}>()
</script>
<template>
  <section class="inline-review" aria-label="对话内核对催办">
    <div class="summary"><b>{{total}} 张工单</b><span>按{{role}}合并 · {{people.length}} 人</span></div>
    <details :open="role==='责任客户经理'||!!problem">
      <summary>核对名单和订单号 <span v-if="people.length">{{people.slice(0,2).map(p=>p.name).join('、')}}{{people.length>2?'等':''}}</span></summary>
      <div class="recipients">
        <div v-for="(p,i) in people" :key="p.no" class="recipient">
          <strong>{{p.name}}</strong> {{p.no}} · {{p.numbers.length}} 张
          <span v-if="p.account"> · 测试账号 {{p.account}}</span>
          <button type="button" class="peek" @click="sampleReceived=false;emit('peek',i);showing=true">预览图片</button>
          <div>{{p.numbers.join('、')}}</div>
          <span class="problem" v-if="p.issue">{{p.issue}}</span>
        </div>
      </div>
    </details>
    <div class="picture" v-if="showing&&notice">
      <NoticeImage :notice="notice"/>
      <AButton block type="primary" style="margin:10px 0" :disabled="sampleReceived" @click="sampleReceived=true">{{sampleReceived?'已收到':'收到'}}</AButton>
      <small>仅演示，不记录回执</small>
      <button type="button" class="peek" @click="showing=false">收起图片</button>
    </div>
    <div v-else class="wording"><button v-if="people.length" type="button" class="peek" @click="sampleReceived=false;emit('peek',0);showing=true">预览图片</button>{{message}}</div>
    <div v-if="problem" class="problem">{{problem}}</div>
    <ACheckbox v-else-if="warning" :checked="checked" :disabled="busy" @change="e=>emit('check',e.target.checked)">
      {{warning}}。我已核对，仍要继续催办
    </ACheckbox>
    <div class="actions">
      <small>仅本机模拟，不发送钉钉消息</small>
      <AButton size="small" :disabled="busy" @click="emit('close')">取消</AButton>
      <AButton type="primary" :disabled="disabled" :loading="busy" aria-label="确认催办" @click="emit('submit')"><SendOutlined/>确认催办</AButton>
    </div>
  </section>
</template>
<style scoped>
.inline-review{border:1px solid #cfe3e7;border-radius:14px;margin:14px 0 4px;background:#fff;overflow:hidden;font-size:13px;color:#324e65}
.summary,.actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.summary{background:#edf8f7;color:#076c74;padding:12px 14px;justify-content:space-between}
.summary b{font-size:15px}
details,.wording,.problem,.ant-checkbox-wrapper{margin:12px 14px}
summary{cursor:pointer;color:#007789;line-height:22px}
summary span{color:#597287;margin-left:8px}
.recipients{max-height:168px;overflow:auto;overscroll-behavior:contain}
.recipient{font-variant-numeric:tabular-nums;line-height:1.65;padding-top:8px;overflow-wrap:anywhere}
.recipient div{font-size:12px;color:#587189}
.picture{margin:12px 14px;display:flow-root}
.peek{color:#007a86;font-size:13px;cursor:pointer;float:right;font-weight:600}
.wording{display:flow-root;background:#f5f8fb;padding:9px 11px;border-radius:7px;color:#183b54}
.problem,.ant-checkbox-wrapper{font-size:13px;color:#9b4d02;display:flex}
.actions{padding:0 14px 13px;justify-content:flex-end}
.actions small{font-size:12px;margin-right:auto;color:#647d92}
.actions .ant-btn-sm{height:32px;padding-inline:10px}
</style>

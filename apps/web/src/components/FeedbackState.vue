<script setup lang="ts">
import {Tag as ATag} from 'ant-design-vue'
import {dateText,type Models} from '../api/orders'
defineProps<{value?:Models['MockFeedback']}>()
</script>
<template>
  <span v-if="!value" class="untracked">未启用</span>
  <span v-else class="feedback-state">
    <ATag :color="value.state==='RECEIVED'?'green':'orange'">{{value.state==='RECEIVED'?'已收到':'待确认'}} · 模拟</ATag>
    <span v-if="value.reminder_count">提醒 {{value.reminder_count}} 次</span>
    <small v-if="value.received_at">{{dateText(value.received_at,true).slice(5)}} · 已停止提醒</small>
    <small v-else>下次 {{dateText(value.next_at)}}</small>
  </span>
</template>
<style scoped>
.feedback-state,.untracked{font-size:12px;color:#5a7185}
small{display:block;margin-top:4px;font-size:12px}
</style>

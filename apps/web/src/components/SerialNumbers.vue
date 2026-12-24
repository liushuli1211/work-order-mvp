<script setup lang="ts">
import {computed} from 'vue'
import {Popover as APopover} from 'ant-design-vue'
import type {Order} from '../api/orders'
const props=defineProps<{order:Order}>()
const numbers=computed(()=>props.order.serial_numbers??[])
</script>
<template>
  <APopover v-if="numbers.length>1" trigger="click" placement="bottomLeft" :title="'工单流水号（'+numbers.length+'）'">
    <template #content>
      <div class="serials"><div v-for="n of numbers" :key="n">{{n}}</div></div>
    </template>
    <button class="multi-serial" :aria-label="'查看全部 '+numbers.length+' 个流水号'"><span>{{numbers[0]}}</span><b>+{{numbers.length-1}}</b></button>
  </APopover>
  <span v-else :title="numbers[0]">{{numbers[0]||order.fields.serial_no||'—'}}</span>
</template>
<style scoped>
.multi-serial{display:inline-flex;max-width:100%;gap:4px;align-items:center;color:#096da1;text-align:left}
.multi-serial span{min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.multi-serial b{font-size:12px;line-height:20px;padding:0 5px;background:#e4f5f6;color:#006f77;border-radius:5px}
.serials{max-height:240px;overflow:auto;min-width:162px;max-width:265px;line-height:2;overflow-wrap:anywhere}
</style>

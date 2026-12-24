<script setup lang="ts">
import {usePopupMenu} from './usePopupMenu'
import {Button as AButton,Dropdown as ADropdown,Menu as AMenu,MenuItem as AMenuItem} from 'ant-design-vue'
import {DownloadOutlined,DownOutlined,SwapOutlined,UploadOutlined} from '@ant-design/icons-vue'
import type {FileAction} from '../api/orders'

defineProps<{header?:boolean}>()
const emit=defineEmits<{choose:[action:FileAction]}>()
const {open,menu,trigger,close}=usePopupMenu()

function choose({key}:{key:string|number}){
  if(key!=='import'&&key!=='export')return
  close()
  emit('choose',key)
}
</script>

<template>
  <ADropdown v-model:open="open" :trigger="['click']" placement="bottomRight" overlay-class-name="order-file-menu">
    <AButton ref="trigger" :class="header?'import-action':'order-file-btn'" type="primary"
      aria-label="导入 / 导出" aria-haspopup="menu" :aria-expanded="open">
      <SwapOutlined v-if="!header" aria-hidden="true"/>
      <span>导入 / 导出</span><DownOutlined class="file-chevron" aria-hidden="true"/>
    </AButton>
    <template #overlay>
      <AMenu ref="menu" aria-label="工单文件操作" @click="choose">
        <AMenuItem key="import"><template #icon><UploadOutlined aria-hidden="true"/></template>导入 Excel</AMenuItem>
        <AMenuItem key="export"><template #icon><DownloadOutlined aria-hidden="true"/></template>导出 Excel</AMenuItem>
      </AMenu>
    </template>
  </ADropdown>
</template>

<style>
.order-file-menu .ant-dropdown-menu{
  min-width:148px;padding:5px;border-radius:10px;border:1px solid #e1ebf1;
  box-shadow:0 6px 20px #173d591a,0 2px 5px #173d590a
}
.order-file-menu .ant-dropdown-menu .ant-dropdown-menu-item{
  display:flex;align-items:center;min-height:39px;padding:8px 14px;color:#163952;font-weight:500;border-radius:6px
}
.order-file-menu .ant-dropdown-menu-item .anticon{font-size:16px;color:#00798b;margin-inline-end:11px}
.order-file-menu .ant-dropdown-menu .ant-dropdown-menu-item:is(:focus,:hover,.ant-dropdown-menu-item-active){
  background:#edf8f9;color:#006e7e
}
.mast .import-action .file-chevron,.orders-heading .order-file-btn .file-chevron{
  font-size:11px;margin-inline-start:8px;transition:transform .15s
}
.ant-btn[aria-expanded=true] .file-chevron{transform:rotate(180deg)}
@media(pointer:coarse){.order-file-menu .ant-dropdown-menu .ant-dropdown-menu-item{min-height:44px}}
</style>

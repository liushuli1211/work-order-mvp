<script setup lang="ts">
import {computed} from 'vue'
import {usePopupMenu} from './usePopupMenu'
import {Button as AButton,Dropdown as ADropdown,Menu as AMenu,MenuItem as AMenuItem} from 'ant-design-vue'
import {DownOutlined,EyeOutlined,SendOutlined,FileSearchOutlined,HistoryOutlined,DeleteOutlined,
  EditOutlined,PlusOutlined,BellOutlined,ProfileOutlined,DownloadOutlined,BarChartOutlined,
  UploadOutlined,FileExcelOutlined,SwapOutlined} from '@ant-design/icons-vue'

const actions={
  detail:['详情',EyeOutlined],remind:['催办',SendOutlined],orders:['查看工单',FileSearchOutlined],
  remindAll:['催办全部',SendOutlined],distribution:['看分布',BarChartOutlined],
  edit:['编辑',EditOutlined],add:['添加映射',PlusOutlined],history:['历史',HistoryOutlined],remove:['删除',DeleteOutlined],
  card:['查看通知',BellOutlined],summary:['查看汇总',ProfileOutlined],download:['导出本次清单',DownloadOutlined],
  upload:['批量导入',UploadOutlined],export:['导出',DownloadOutlined],template:['下载样表',FileExcelOutlined]
} as const
type Action=keyof typeof actions
defineOptions({inheritAttrs:false})
const props=defineProps<{items?:(Action|false)[],files?:boolean,loading?:boolean,disableDownload?:boolean}>()
const emit=defineEmits(['detail','remind','orders','remindAll','distribution','edit','add','history','remove','card','summary','download','upload','export','template'])
const {open:visible,menu,trigger,close}=usePopupMenu()
const options=computed<Action[]>(()=>props.items?.filter((k):k is Action=>!!k)??['detail','remind'])
function choose({key}:{key:string|number}){
  const item=options.value.find(k=>k===key)
  if(!item||props.loading||(item==='download'&&props.disableDownload))return
  close()
  emit(item)
}
</script>

<template>
  <ADropdown v-model:open="visible" :trigger="['click']" placement="bottomRight" destroy-popup-on-hide
    :disabled="loading" overlay-class-name="action-popup">
    <AButton v-bind="$attrs" ref="trigger" :class="files?'files-trigger':'action-trigger'" :loading="loading" :aria-expanded="visible"
      aria-haspopup="menu" :aria-label="files?'导入 / 导出':'操作'">
      <SwapOutlined v-if="files"/>{{files?'导入 / 导出':'操作'}}<DownOutlined class="chevron"/>
    </AButton>
    <template #overlay>
      <AMenu ref="menu" class="action-options" :selectable="false" @click="choose">
        <AMenuItem v-for="key in options" :key="key" :danger="key==='remove'" :disabled="key==='download'&&disableDownload"
          :title="key==='export'?'导出符合当前筛选条件的全部员工':undefined">
          <template #icon><component :is="actions[key][1]" aria-hidden="true"/></template>
          {{actions[key][0]}}
        </AMenuItem>
      </AMenu>
    </template>
  </ADropdown>
</template>

<style scoped>
button.action-trigger.ant-btn,button.files-trigger.ant-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:0 10px;height:30px;
  font-size:13px;line-height:1;color:#006f80;border:1px solid #d2e6eb;background:#f6fbfc;border-radius:9px;
  font-weight:550;box-shadow:none;text-decoration:none;white-space:nowrap
}
button.files-trigger.ant-btn{height:36px;font-size:14px;padding-inline:13px;background:white;border-color:#acced6}
button.action-trigger.ant-btn:hover,button.files-trigger.ant-btn:hover,
button.action-trigger.ant-btn[aria-expanded=true],button.files-trigger.ant-btn[aria-expanded=true]{
  color:#006a7c;border-color:#71bfc4;background:#ebf8f8;box-shadow:0 2px 7px #1072890c
}
button.ant-btn :deep(span){margin-inline:0}
button.ant-btn .chevron{font-size:10px;transition:transform .17s}
button.ant-btn[aria-expanded=true] .chevron{transform:rotate(180deg)}
:global(.action-popup .action-options.ant-dropdown-menu){min-width:134px;padding:5px}
:global(.action-popup .action-options .ant-dropdown-menu-item){padding:9px 13px;line-height:21px;white-space:nowrap}
:global(.action-popup .action-options .ant-dropdown-menu-item-danger){border-top:1px solid #f3e9e9;margin-top:4px}
@media(max-width:767px){button.action-trigger.ant-btn{height:33px}}
</style>

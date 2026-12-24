<script setup lang="ts">
import {FileTextOutlined,ApartmentOutlined,EnvironmentOutlined,TeamOutlined,IdcardOutlined,
  SendOutlined,ProfileOutlined} from '@ant-design/icons-vue'
const kinds={orders:FileTextOutlined,bulk:ApartmentOutlined,districts:EnvironmentOutlined,
  employees:TeamOutlined,mappings:IdcardOutlined,reminders:SendOutlined,fields:ProfileOutlined}
defineProps<{name:keyof typeof kinds}>()
</script>
<template>
  <span class="page-icon" :class="name" aria-hidden="true"><component :is="kinds[name]"/></span>
</template>
<style scoped>
.page-icon{
  display:inline-grid;place-items:center;flex:none;width:39px;height:39px;vertical-align:middle;
  font-size:21px;border-radius:13px;margin-right:12px;background:linear-gradient(135deg,#d9f8f0,#e5f4ff);
  color:#047f8b;box-shadow:inset 0 0 0 1px #ffffffb3,0 2px 6px #16456608
}
.bulk,.employees,.fields{background:linear-gradient(135deg,#dff4ff,#e5eaff);color:#426dc5}
.reminders{background:linear-gradient(135deg,#cff4ee,#e6f6ff)}
@media(max-width:1050px),(max-height:780px){.page-icon{height:34px;width:34px;margin-right:9px;font-size:18px;border-radius:11px}}
@media(max-width:767px){.page-icon{display:none}}
</style>

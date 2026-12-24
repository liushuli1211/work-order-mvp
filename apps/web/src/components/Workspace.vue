<script setup lang="ts">
import {ref,watch,provide,onMounted,onUnmounted} from 'vue'
import {RouterView,useRoute,useRouter} from 'vue-router'
import {
  Layout as ALayout, LayoutHeader as ALayoutHeader, LayoutSider as ALayoutSider,LayoutContent as ALayoutContent,
  Button as AButton, Drawer as ADrawer, Badge as ABadge, Dropdown as ADropdown, Menu as AMenu,
  MenuItem as AMenuItem, MenuDivider as AMenuDivider, Popover as APopover, Tooltip as ATooltip, Spin as ASpin
} from 'ant-design-vue'
import {
  UserOutlined,BellOutlined,DownOutlined,MenuOutlined,LogoutOutlined,SettingOutlined,
  MenuFoldOutlined,MenuUnfoldOutlined,FullscreenOutlined,FullscreenExitOutlined,RightOutlined
} from '@ant-design/icons-vue'
import {identity,signout} from '../api/client'
import {provideCatalog} from '../api/catalog'
import {provideAssistant} from '../api/assistant'
import AssistantPanel from './AssistantPanel.vue'
import OrderFiles from './OrderFiles.vue'
import OrderFileMenu from './OrderFileMenu.vue'
import type {FileAction} from '../api/orders'
import Brand from './Brand.vue'
import Navigation from './Navigation.vue'

const router=useRouter()
const route=useRoute()
const {pending,busy,error,load}=provideCatalog()
const assistant=provideAssistant()
watch(assistant.open,open=>{if(open)collapsePopups()})
const files=ref<FileAction>(),revision=ref(0)
provide('orderFiles',files)
const drawer=ref(false)
const compact=ref(false)
const showAlerts=ref(false)
const showProfile=ref(false)
const full=ref(false)
const canExpand=ref(false)
function updateFullscreen(){full.value=!!document.fullscreenElement}
onMounted(()=>{
  canExpand.value=!!document.fullscreenEnabled
  updateFullscreen()
  document.addEventListener('fullscreenchange',updateFullscreen)
})
onUnmounted(()=>document.removeEventListener('fullscreenchange',updateFullscreen))
function collapsePopups(){
  showAlerts.value=false
  showProfile.value=false
  drawer.value=false
}
watch(()=>route.fullPath,()=>{
  files.value=undefined
  collapsePopups()
  window.scrollTo(0,0)
})
async function profile({key}:{key:string|number}){
  collapsePopups()
  if(key==='exit'){await signout();await router.replace('/login')}
  if(key==='settings')await router.push('/settings/employee-ids')
  if(key==='collapse')compact.value=!compact.value
  if(key==='fullscreen'){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{canExpand.value=false}
  }
}
function showField(name?:string){
  collapsePopups()
  void router.push({path:'/fields',query:name?{search:name}:{layer:'EXTENSION'}})
}
</script>
<template>
  <ALayout class="console" :class="{compact}" @keydown.esc="collapsePopups">
    <ALayoutHeader class="mast">
      <div class="brand-box"><Brand/></div>
      <AButton class="mobile-menu" type="text" aria-label="打开工作区" @click="drawer=true"><MenuOutlined/></AButton>
      <div class="product">在途工单全流程跟踪与智能督办平台</div>
      <div class="short-product">在途工单督办平台</div>
      <div class="mast-actions">
        <AssistantPanel/>
        <span v-if="!route.path.startsWith('/settings/')&&!route.path.startsWith('/work-orders')" class="import-trigger">
          <OrderFileMenu header @choose="files=$event"/>
        </span>
        <APopover v-model:open="showAlerts" destroy-tooltip-on-hide trigger="click" placement="bottomRight" title="系统提醒">
          <template #content>
            <div class="alerts">
              <ASpin v-if="busy" size="small"/>
              <div v-else-if="error">{{error}} <AButton type="link" @click="load">重试</AButton></div>
              <template v-else-if="pending.length">
                <AButton type="link" class="pending-link" @click="showField()">待映射字段（{{pending.length}}）<RightOutlined/></AButton>
                <AButton v-for="f in pending" :key="f.logical_name" type="text" @click="showField(f.logical_name)">
                  {{f.header}}<RightOutlined/>
                </AButton>
              </template>
              <div v-else>暂无待映射字段</div>
            </div>
          </template>
          <AButton class="notify" type="text" aria-label="系统提醒" @click="showProfile=false">
            <ABadge :dot="pending.length>0" :offset="[-2,2]"><BellOutlined/></ABadge>
          </AButton>
        </APopover>
        <div class="divider"/>
        <ADropdown v-model:open="showProfile" :trigger="['click']" placement="bottomRight">
          <AButton class="profile" type="text" aria-label="管理员菜单" @click="showAlerts=false">
            <UserOutlined/><span>管理员</span><DownOutlined/>
          </AButton>
          <template #overlay>
            <AMenu class="profile-menu" @click="profile">
              <AMenuItem key="current" disabled>{{identity?.username}} · 本地环境</AMenuItem>
              <AMenuDivider/>
              <AMenuItem key="settings"><SettingOutlined/>系统设置</AMenuItem>
              <AMenuItem key="collapse" class="desktop-only">
                <MenuUnfoldOutlined v-if="compact"/><MenuFoldOutlined v-else/>{{compact?'展开工作区':'折叠工作区'}}
              </AMenuItem>
              <AMenuItem v-if="canExpand" key="fullscreen">
                <FullscreenExitOutlined v-if="full"/><FullscreenOutlined v-else/>{{full?'退出全屏':'全屏'}}
              </AMenuItem>
              <AMenuDivider/>
              <AMenuItem key="exit"><LogoutOutlined/>退出登录</AMenuItem>
            </AMenu>
          </template>
        </ADropdown>
      </div>
    </ALayoutHeader>
    <ALayout class="platform">
      <ALayoutSider theme="light" class="sidebar" width="var(--rail)">
        <Navigation :compact="compact" @files="files='import'"/>
        <svg class="side-city" viewBox="0 0 193 250" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="haze" x1="0" y1="0" x2=".88" y2="1">
              <stop stop-color="#f4f9fe"/><stop offset="1" stop-color="#dbeafa"/>
            </linearGradient>
          </defs>
          <path d="M0 175C70 132 114 48 193 2V250H0Z" fill="url(#haze)"/>
          <path fill="#c7def5" opacity=".6" d="M0 222h21v-16h18v5h5v20h7v-47h22v-6h39v52h5v-12h12v-57h-4v-6h4l6-10 2-13h2l2-66 2 66h2l1 13 6 10h4v6h-4v65h13v-41h5v-7h12v4h11v68H0Z"/>
          <path stroke="#edf6ff" stroke-dasharray="3 5" stroke-width="2" d="M61 190v31m9-31v31m9-37v37m9-37v37m9-37v37m9-37v37m32-52v40m5-40v40"/>
        </svg>
      </ALayoutSider>
      <ADrawer v-model:open="drawer" title="工作区" placement="left" :width="250" :body-style="{padding:'10px 12px'}">
        <Navigation @navigate="drawer=false" @files="files='import'"/>
      </ADrawer>
      <ALayoutContent class="workspace"><RouterView :key="$route.fullPath+':'+revision"/>
        <OrderFiles v-if="files&&!route.path.startsWith('/work-orders')" :action="files" :category="route.query.category==='BULK'?'BULK':'SINGLE'" switchable
          @close="files=undefined" @saved="revision++;load()"/></ALayoutContent>
    </ALayout>
  </ALayout>
</template>

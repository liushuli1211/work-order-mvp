import {createApp, h} from 'vue'
import {RouterView, createRouter, createWebHashHistory} from 'vue-router'
import Login from './pages/Login.vue'
import {restore} from './api/client'
import {ConfigProvider} from 'ant-design-vue'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import 'ant-design-vue/dist/reset.css'
import 'dayjs/locale/zh-cn'
import './style.css'
import './workspace.css'
import './platform.css'
import './overlays.css'

const router=createRouter({
  history:createWebHashHistory(),
  routes:[
    {path:'/login',component:Login},
    {path:'/',component:()=>import('./components/Workspace.vue'),children:[
      {path:'',redirect:'/overview'},
      {path:'overview',component:()=>import('./pages/Overview.vue')},
      {path:'work-orders',component:()=>import('./pages/Orders.vue')},
      {path:'work-orders/bulk',component:()=>import('./pages/BulkOrders.vue')},
      {path:'districts',component:()=>import('./pages/Districts.vue')},
      {path:'employees',component:()=>import('./pages/Employees.vue')},
      {path:'reminders',component:()=>import('./pages/Reminders.vue')},
      {path:'settings',redirect:'/settings/employee-ids'},
      {path:'settings/models',component:()=>import('./pages/Models.vue')},
      {path:'settings/employee-ids',component:()=>import('./pages/Mappings.vue')},
      {path:'fields',component:()=>import('./pages/Registry.vue')}
    ]},
    {path:'/:fallback(.*)*',redirect:'/overview'}
  ]
})
router.beforeEach(async to=>{
  const active=await restore()
  if (active && to.path==='/login') return '/overview'
  if (!active && to.path!=='/login') return ['/work-orders','/work-orders/bulk','/districts','/employees','/reminders','/settings/employee-ids','/settings/models'].includes(to.path)?{path:'/login',query:{next:to.path}}:'/login'
  return true
})
const theme={
  token:{
    colorPrimary:'#00788a',colorText:'#203a54',colorTextHeading:'#122e49',colorLink:'#00788a',
    colorBorder:'#d7e3eb',colorBorderSecondary:'#e8eef3',colorTextPlaceholder:'#899bae',
    colorBgMask:'rgba(15,43,62,.24)',colorBgTextHover:'#eef6f9',
    borderRadius:9,borderRadiusLG:15,borderRadiusSM:7,
    boxShadowSecondary:'0 12px 42px -9px rgba(22,49,79,.17), 0 3px 8px rgba(22,49,79,.05)',
    fontFamily:'"Noto Sans SC", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif'
  }
}
createApp({render:()=>h(ConfigProvider,{locale:zhCN,theme,autoInsertSpaceInButton:false},()=>h(RouterView))})
  .use(router).mount('#app')

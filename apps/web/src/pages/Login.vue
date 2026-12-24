<script setup lang="ts">
import {ref} from 'vue'
import {useRouter} from 'vue-router'
import {Form as AForm,Input as AInput,InputPassword as AInputPassword,Button as AButton} from 'ant-design-vue'
import {UserOutlined,LockOutlined,SafetyCertificateOutlined,ArrowRightOutlined} from '@ant-design/icons-vue'
import {signin,loginNote} from '../api/client'
import Brand from '../components/Brand.vue'
import Skyline from '../components/Skyline.vue'
const router=useRouter()
const trial=import.meta.env.MODE==='trial'
const username=ref(trial?import.meta.env.VITE_TRIAL_ACCOUNT:'ADMIN')
const password=ref(trial?import.meta.env.VITE_TRIAL_PASSWORD:'')
const busy=ref(false)
const error=ref('')
async function submit(){
  if(busy.value) return
  loginNote.value=''
  if(!username.value.trim() || !password.value) {error.value='请输入账号和密码。';return}
  busy.value=true
  error.value=''
  try {
    await signin({username:username.value.trim(),password:password.value})
    const next=router.currentRoute.value.query.next
    await router.replace(next==='/work-orders'||next==='/work-orders/bulk'||next==='/districts'||next==='/employees'||next==='/reminders'||next==='/settings/employee-ids'||next==='/settings/models'?next:'/overview')
  } catch(e) {
    error.value=(e as Error).message
  } finally {
    password.value=''
    busy.value=false
  }
}
</script>
<template>
  <main class="login">
    <header class="signin-head">
      <div class="brand"><Brand/><strong>在途工单</strong></div>
      <div class="environment"><i/>{{trial?'本机体验版':'本地环境'}}</div>
    </header>
    <section class="city">
      <div class="hero-title">
        <h1>在途工单全流程跟踪<br>与智能督办平台</h1>
        <div class="login-accent"></div>
      </div>
      <Skyline/>
    </section>
    <section class="account">
      <AForm layout="vertical" :model="{username,password}" @finish="submit" :aria-busy="busy">
        <div class="login-heading"><h2>管理员登录</h2><div class="login-emblem"><SafetyCertificateOutlined/></div></div>
        <p>{{trial?'体验账号已填好，请勿导入真实业务数据':'请使用管理员账号进入工作区'}}</p>
        <label for="username">账号</label>
        <AInput id="username" v-model:value="username" autocomplete="username" placeholder="请输入管理员账号"
          :maxlength="64" :disabled="busy" size="large" @input="error=''">
          <template #prefix><UserOutlined/></template>
        </AInput>
        <label for="password">密码</label>
        <AInputPassword id="password" v-model:value="password" autocomplete="current-password" placeholder="请输入密码"
          :maxlength="256" :disabled="busy" size="large" @input="error=''">
          <template #prefix><LockOutlined/></template>
        </AInputPassword>
        <div class="feedback" :class="{positive:!error && loginNote==='已安全退出。'}" role="status" aria-live="polite">{{ error || loginNote }}</div>
        <AButton :loading="busy" html-type="submit" type="primary" class="submit" size="large" block>
          {{busy?'登录中':'登 录'}}<ArrowRightOutlined v-if="!busy"/>
        </AButton>
        <div class="security"><LockOutlined/>仅限授权管理员访问</div>
      </AForm>
    </section>
    <footer>版本 V0.2.13</footer>
  </main>
</template>

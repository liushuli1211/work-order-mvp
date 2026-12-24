<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {DownloadOutlined,LeftOutlined,RightOutlined} from '@ant-design/icons-vue'
import {layoutNotice,type Notice} from './reminderImage'

const props=defineProps<{notice:Notice}>()
const page=ref(0),scroller=ref<HTMLElement>()
const layout=computed(()=>{
  try{return layoutNotice(props.notice)}
  catch(e){return {error:(e as Error).message}}
})
const picture=computed(()=>{
  const template=layout.value
  if('error' in template)return {error:template.error}
  try{
    const part=template.count>1?'-'+(page.value+1)+'共'+template.count+'张':''
    return {url:template.render(page.value),name:template.title+'-模拟测试'+part+'.png',count:template.count}
  }catch(e){return {error:(e as Error).message}}
})
watch(()=>props.notice.lines,()=>{page.value=0})
watch(page,()=>scroller.value?.scrollTo(0,0))
</script>
<template>
  <div class="notice-image">
    <template v-if="picture.url">
      <div class="image-bar">
        <b>图片通知</b>
        <template v-if="picture.count>1">
          <button type="button" aria-label="上一张图" :disabled="!page" @click="page--"><LeftOutlined/></button>
          {{page+1}} / {{picture.count}}
          <button type="button" aria-label="下一张图" :disabled="page===picture.count-1" @click="page++"><RightOutlined/></button>
        </template>
        <a :href="picture.url" :download="picture.name"><DownloadOutlined/> 保存{{picture.count>1?'本页':'图片'}}</a>
      </div>
      <div class="image-scroll" ref="scroller" tabindex="0" aria-label="模拟催办长图">
        <img :src="picture.url" :alt="notice.recipient_name+'，您有 '+notice.order_count+' 张工单待办理'"/>
      </div>
    </template>
    <div v-else role="alert">{{picture.error}}</div>
  </div>
</template>
<style scoped>
.image-scroll{max-height:clamp(180px,50vh,630px);overflow:auto;overscroll-behavior:contain;border-radius:9px;border:1px solid #dde7ec;scrollbar-width:thin}
img{width:100%;display:block}
.image-bar{display:flex;align-items:center;gap:6px;font-size:13px;color:#47657b;margin-bottom:9px}
.image-bar b{color:#173b54;margin-right:auto}
.image-bar a{color:#007887;padding:3px 0 3px 8px}
.image-bar button{border:0;background:none;padding:5px;color:#007887;cursor:pointer}
.image-bar button:disabled{opacity:.4}
[role=alert]{color:#974f00;font-size:13px}
</style>

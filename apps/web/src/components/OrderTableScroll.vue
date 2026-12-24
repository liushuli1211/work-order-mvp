<script setup lang="ts">
import {onBeforeUnmount,onMounted,ref} from 'vue'

const frame=ref<HTMLElement>()
const limit=ref(0),offset=ref(0),thumb=ref(0)
let body:HTMLElement|undefined,observer:ResizeObserver|undefined

function sync(){offset.value=body?.scrollLeft??0}
function move(event:Event){
  if(body)body.scrollLeft=(event.target as HTMLInputElement).valueAsNumber
}
// Keep the grab point on the wide thumb. Track clicks and keyboard input use the native range behavior.
function drag(event:PointerEvent){
  if(!body||event.button!==0||!event.isPrimary)return
  const bar=event.currentTarget as HTMLInputElement
  const start=event.clientX,initial=body.scrollLeft,scale=body.scrollWidth/body.clientWidth
  const within=start-bar.getBoundingClientRect().left-initial/scale
  if(within<0||within>thumb.value)return
  event.preventDefault()
  bar.focus({preventScroll:true})
  bar.setPointerCapture(event.pointerId)
  const slide=(e:PointerEvent)=>{if(body)body.scrollLeft=initial+(e.clientX-start)*scale}
  bar.addEventListener('pointermove',slide)
  bar.addEventListener('lostpointercapture',()=>bar.removeEventListener('pointermove',slide),{once:true})
}
function measure(){
  if(!body)return
  const {clientWidth,scrollWidth}=body
  limit.value=scrollWidth-clientWidth
  thumb.value=clientWidth*clientWidth/(scrollWidth||1)
  sync()
}
onMounted(()=>{
  // Ant Design 的固定表头和表体各自滚动。只滚动表体，表头由表格同步。
  body=frame.value?.querySelector<HTMLElement>('.ant-table-body')??undefined
  if(!body)return
  body.addEventListener('scroll',sync,{passive:true})
  observer=new ResizeObserver(measure)
  observer.observe(body)
  const table=body.querySelector('table')
  if(table)observer.observe(table)
  measure()
})
onBeforeUnmount(()=>{
  observer?.disconnect()
  body?.removeEventListener('scroll',sync)
})
</script>

<template>
  <div ref="frame" class="order-table-scroll">
    <slot/>
    <input v-if="limit>0" class="order-scrollbar" type="range" aria-label="横向滚动工单列表"
      min="0" :max="limit" :value="offset" :style="{'--thumb':thumb+'px'}" @input="move" @pointerdown="drag"/>
  </div>
</template>

<style scoped>
.order-table-scroll :deep(.ant-table-sticky-holder){top:var(--header)!important}
.order-table-scroll :deep(.ant-table-sticky-scroll){display:none}
.order-table-scroll :deep(.ant-table-body){scrollbar-width:none}
.order-table-scroll :deep(.ant-table-body::-webkit-scrollbar){display:none}
.order-scrollbar{
  position:sticky;bottom:0;z-index:4;display:block;width:100%;height:18px;margin:0;padding:0;
  appearance:none;background:#f0f5f9;border-block:2px solid white;cursor:pointer;box-shadow:0 -3px 9px #153f5c0c;
  touch-action:pan-y;--color:#8dabbf
}
.order-scrollbar:is(:hover,:focus-visible,:active){--color:#438699}
.order-scrollbar:focus-visible{outline:2px solid #00798b;outline-offset:-2px}
.order-scrollbar::-webkit-slider-thumb{appearance:none;width:var(--thumb);height:12px;border-radius:8px;background:var(--color);cursor:grab}
.order-scrollbar::-moz-range-thumb{border:0;width:var(--thumb);height:12px;border-radius:8px;background:var(--color);cursor:grab}
.order-scrollbar:active::-webkit-slider-thumb{cursor:grabbing}
.order-scrollbar:active::-moz-range-thumb{cursor:grabbing}
</style>

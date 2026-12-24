import {ref,watch} from 'vue'
import type {Button,Menu} from 'ant-design-vue'

/** Only the visible popover listens for navigation, including menus portalled outside a table. */
export function usePopupMenu(){
  const open=ref(false)
  const trigger=ref<InstanceType<typeof Button>>()
  const menu=ref<InstanceType<typeof Menu>>()
  function close(){
    open.value=false
    trigger.value?.$el.focus({preventScroll:true})
  }
  function navigate(event:KeyboardEvent){
    if(event.key==='Tab'){open.value=false;return}
    if(!['Escape','ArrowDown','ArrowUp','Home','End'].includes(event.key))return
    event.preventDefault()
    event.stopPropagation()
    if(event.key==='Escape'){close();return}
    const items:HTMLElement[]=Array.from(menu.value?.$el.querySelectorAll('[role="menuitem"]:not([aria-disabled=true])')??[])
    if(!items.length)return
    const i=items.findIndex(item=>item===document.activeElement)
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:
      event.key==='ArrowDown'?(i+1)%items.length:i<=0?items.length-1:i-1
    items[next].focus()
  }
  watch(open,(visible,_,cleanup)=>{
    if(!visible)return
    window.addEventListener('keydown',navigate,true)
    cleanup(()=>window.removeEventListener('keydown',navigate,true))
  })
  return {open,menu,trigger,close}
}

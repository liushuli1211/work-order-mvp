import {computed,ref,shallowRef,watch} from 'vue'

const motion=window.matchMedia('(prefers-reduced-motion: reduce)')

// Run the brief thinking indicator alongside the request, never after it.
export async function withThinking<T>(request:Promise<T>,animate=true){
  if(!animate||motion.matches)return request
  const [answer]=await Promise.all([request,new Promise<void>(resolve=>window.setTimeout(resolve,1050))])
  return answer
}

// Reveal the already verified text in order. Keep numbers and IDs intact.
export function useAssistantText(read:()=>string[],animate:()=>boolean){
  const lines=computed(read)
  const text=shallowRef<string[]>([]),cursor=ref(-1)
  let frame=0
  function finish(){
    cancelAnimationFrame(frame)
    motion.removeEventListener('change',finish)
    text.value=lines.value
    cursor.value=-1
  }
  watch([lines,animate],([parts,enabled],_,cleanup)=>{
    if(!enabled||motion.matches){finish();return}
    const tokens=parts.flatMap((part,index)=>
      (part.match(/[a-z0-9]+(?:[-_.][a-z0-9]+)*|./gisu)??[]).map(value=>({index,value})))
    if(!tokens.length){finish();return}
    const output=parts.map(()=>'')
    const start=performance.now(),step=Math.min(38,2200/tokens.length)
    let shown=0
    function tick(now:number){
      const count=1+Math.floor((now-start)/step)
      if(count>=tokens.length){finish();return}
      if(count>shown){
        while(shown<count){
          const {index,value}=tokens[shown++]
          output[index]+=value
          cursor.value=index
        }
        text.value=output.slice()
      }
      frame=requestAnimationFrame(tick)
    }
    motion.addEventListener('change',finish)
    cleanup(()=>{
      cancelAnimationFrame(frame)
      motion.removeEventListener('change',finish)
    })
    tick(start)
  },{immediate:true})
  return {text,cursor,finish}
}

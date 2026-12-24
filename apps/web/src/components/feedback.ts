import {computed,ref} from 'vue'

// Editable wording only. Choosing a topic never sets a workflow state, deadline or recipient.
export const feedbackTopics=[
  ['尽快办理','请尽快办理以下工单。'],
  ['优先处理','请优先安排处理，尽早办结。'],
  ['排除障碍','请尽快解决影响办理的问题。'],
  ['协调处理','请及时协调相关部门，推进工单办理。'],
  ['再次跟进','请继续跟进，尽快推动工单办结。'],
  ['客户预约','请尽快联系客户，约定上门服务时间。'],
  ['现场核查','请尽快安排现场核查。'],
  ['资料补充','请尽快补齐办理所需的资料。'],
  ['及时办结','请尽快完成剩余事项，及时办结工单。'],
  ['及时回单','请在办理完成后及时回单。']
] as const
const initial:string=feedbackTopics[0][1]
export const maxMessageLength=1000

function wording(ids:number[]){
  if(!ids.length)return initial
  if(ids.length===1)return feedbackTopics[ids[0]][1]
  return ids.map((id,i)=>(i+1)+'. '+feedbackTopics[id][1]).join('\n')
}

export function useFeedback(){
  const message=ref(initial)
  const selected=ref<number[]>([])
  const generated=ref(initial)
  const warning=ref('')
  // A hand-edited block becomes free text. Subsequent selections are appended to it.
  const intact=computed(()=>!!generated.value&&message.value.includes(generated.value))
  const active=computed(()=>intact.value?selected.value:[])
  function choose(id?:number){
    const next=id===undefined?[]:active.value.includes(id)?active.value.filter(n=>n!==id):[...active.value,id]
    const original=message.value
    const start=intact.value?original.indexOf(generated.value):-1
    const prefix=start<0?original:original.slice(0,start)
    const suffix=start<0?'':original.slice(start+generated.value.length)
    const replacement=!next.length&&(prefix+suffix).trim()?'':wording(next)
    const join=start<0&&prefix.trim()&&!prefix.endsWith('\n')?'\n':''
    const updated=prefix+join+replacement+suffix
    if(updated.length>maxMessageLength){
      warning.value='加入后会超过 1000 字，请先缩短正文。'
      return
    }
    warning.value=''
    message.value=replacement?updated:updated.trim()
    selected.value=next
    generated.value=replacement
  }
  return {message,active,choose,warning}
}

import type {Db} from '../db/database.js'
import {list,orderFilter,orderSource} from '../orders/queries.js'
import {bulkList} from '../orders/bulk.js'
import {analyze,type Request,type Report,type Selection} from './analysis.js'

type Kind=NonNullable<Report['queue']>['kind']
type Prior=NonNullable<Selection['queue']>
const pending=/待处理|待办理|待跟进|待办(?!理)|尚未处理|还?(?:没(?:有)?|未)(?:处理|办理|跟进)|没动静|积压/
const queue=/待(?:催办|督办|催单|催)|(?:需要|应该|值得)(?:跟进|催办)的(?:清单|列表|工单|订单)/
const byStatus=/等待处理|(?:按|看|查|是|指|切到|只要)(?:原始?|实际|工单)(?:的)?状态|状态(?:说明)?(?:是|为|等于)?[「“]?待处理/
const listAgain=/^(?:对[的啊]?|是[的啊]?|没错|好[的啊]?|就这些|(?:帮我|给我)?(?:列出来|列一下|看一下|看看|列出|查看)(?:清单|列表|工单|订单|明细)?)(?:吧|下)?[。？?！!]*$/

// A request to see a queue must never be routed as a request to send a reminder.
export function lookup(q:string,prior?:Prior):Kind|undefined{
  if(/回执|催过|收到|催办记录|未催|没催|无需|不催|不用|不要|不需要|取消|停止|超时|逾期|映射|为何|为什么|如何|怎么|(?:天|小时)(?:都|一直)?(?:未|没)|已完成|处理中/.test(q))return
  if(/(?:帮我|替我|给我|发起|直接|执行|去|请|先)(?:再)?(?:催|通知|提醒)|(?:催办|提醒)(?:这|一下|他们)|发给|发送/.test(q))return
  if(byStatus.test(q)&&(prior||/待处理|待办理|待办/.test(q)))return 'STATUS'
  if(queue.test(q))return 'CANDIDATES'
  if(pending.test(q))return 'SUGGEST'
  if(prior&&(listAgain.test(q)||/^(?:那|换成|再看|看看)?[\u4e00-\u9fa5]{2,8}[区县](?:呢|的呢|有多少)?[？?]?$/.test(q)))
    return prior.kind==='STATUS'?'STATUS':'CANDIDATES'
}

export function watchlist(db:Db,input:Request,now:number,intent:Kind,prior?:Prior):Report{
  const bulk=input.category==='BULK'
  const q=input.question!.trim(),base={...(prior?.base??input.filters)}
  const region=bulk?'user_location':'district'
  const originalDistrict=prior?.locked??base[region]??''
  const namedArea=/[\u4e00-\u9fa5]{2,}[区县]/.test(q)&&!/当前区县|这个区县|这个区|本区|各区县/.test(q)
  if(!originalDistrict&&prior&&namedArea)delete base[region]
  const raw=bulk?db.prepare("SELECT 1 FROM bulk_order_records WHERE json_extract(fields_json,'$.order_status')='待处理' LIMIT 1").get()
    :db.prepare("SELECT 1 FROM work_orders WHERE status_text='待处理' LIMIT 1").get()
  const status=q.includes('等待处理')?'等待处理':raw?'待处理':
    !bulk&&db.prepare("SELECT 1 FROM work_orders WHERE status_text='等待处理' LIMIT 1").get()?'等待处理':''
  const kind:Kind=bulk||intent==='STATUS'||(intent==='SUGGEST'&&raw)?'STATUS':intent
  const clean=q.replace(byStatus,'').replace(pending,'').replace(queue,'').replace(/催办|催单|督办/g,'').replace(/([区县])(?:呢|的呢)?[？?\s]*$/,'$1的工单')
  const check=analyze(db,{...input,filters:base,question:clean+' 有多少工单'},now)
  if(check.knowledge||check.feedback||check.unreminded)return check
  if(namedArea&&(!check.filters[region]||!q.includes(check.filters[region])))
    return {category:input.category,filters:base,source:'LOCAL',total:0,knowledge:true,evidence:[],
      headline:'请核对区县名称',detail:'没有在当前范围找到这个区县。请按列表中的区县名称查询。',basis:'未扩大查询范围。'}
  const scope={...check.filters}
  const cutoff=scope.unchanged_before||prior?.cutoff||new Date(now-48*3600000-1).toISOString()
  const filters={...scope}
  const exact=bulk?'order_status':'status_text'
  if(kind==='STATUS'){
    if(!status||filters[exact]&&filters[exact]!==status)
      return analyze(db,{...input,filters:scope,question:(status||'待处理')+'的工单有多少'},now)
    filters[exact]=status
    if(!bulk)filters.summary_status='1'
  }else filters.unchanged_before=cutoff
  const result=analyze(db,{...input,filters,question:kind==='STATUS'?'有多少工单':'有多少工单未见变化'},now)
  if(result.knowledge)return result
  const {total,public_metrics}=result
  const page={...filters,page:'1',page_size:'5'}
  const items=bulk?bulkList(db,{...page,view:'ORDERS'}).items.map(({fields:f})=>({
    number:f.order_no||'—',stage:f.order_stage||'—',owner:f.current_handler_name||'—',status:f.order_status||'—'
  })):list(db,page).items.map(o=>({
    number:o.fields.order_no||'—',stage:o.latest_stage?.stage_name||o.fields.stage_name||'—',
    owner:o.owner.owner_name,status:o.fields.status_text||'—'
  }))
  const place=filters[region]||'当前范围'
  const isTwoDays=Math.abs(now-Date.parse(cutoff)-48*3600000)<60000
  const label=isTwoDays?'超过 2 天未变化':'当前未变化时间范围'
  const owners=public_metrics?.owners?'，涉及 '+public_metrics.owners+' 位责任人':''
  const repeats=public_metrics?.reminded?'其中 '+public_metrics.reminded+' 张已模拟催办过，请留意重复提醒。':''
  const title=kind==='STATUS'?place+'有 '+total+' 张工单的状态是「'+status+'」':
    kind==='SUGGEST'?'你是想看'+place+'待催办的工单吗？':place+'有 '+total+' 张待催办候选工单'
  const detail=kind==='STATUS'?(bulk?'按最新批次的当前节点统计，每个订单只列一次。':'按工单原始状态说明查询，保留当前筛选条件。'):
    (scope.unchanged_before?'沿用':'先按')+'「'+label+'」筛出 '+total+' 张候选工单'+owners+'。'+repeats
  let status_count:number|undefined
  if(!bulk&&kind!=='STATUS'&&status&&!scope.status_text){
    const where=orderFilter({...scope,status_text:status,summary_status:'1'},'list')
    status_count=Number(db.prepare('SELECT count(*) n FROM '+orderSource+' WHERE '+where.sql).get(...where.values)!.n)
  }
  return {...result,headline:title,detail,basis:kind==='STATUS'?'按原始状态统计，未发起催办。':'记录未变化不代表未办理或逾期，尚未发起催办。',
    queue:{kind,items,status:status||undefined,status_count},
    evidence:items.map(o=>({number:o.number,note:o.stage+' · '+o.owner})),
    selection:{ids:result.selection?.ids??[],label:title,queue:{kind,base:scope,cutoff,locked:originalDistrict}}}
}

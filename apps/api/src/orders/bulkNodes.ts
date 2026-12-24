import type {Db} from '../db/database.js'
import {dateValue} from './files/parse.js'

type Node={seq:number,batch:string,line:number,start:string|null,staff:string|null,number:string}
type Order={seqs:number[],handlers:Set<string>}
type Index={snapshot:string,orders:Map<string,Order>,current:Map<number,Order>,currentIds:string}
const indexes=new WeakMap<Db,Index>()

// Imports are append-only. Rank complete orders before applying filters or paging.
// A later import wins even if its source date is earlier. Never rank by a status or stage label.
export function bulkNodes(db:Db,snapshot:string){
  const previous=indexes.get(db)
  if(previous?.snapshot===snapshot)return previous
  const rows=db.prepare(`SELECT seq,coalesce(batch_id,record_id) batch,coalesce(row_number,seq) line,
    json_extract(fields_json,'$.order_no') number,json_extract(fields_json,'$.start_time_raw') start,
    current_handler_no staff FROM bulk_order_records ORDER BY seq DESC`).iterate() as Iterable<unknown> as Iterable<Node>
  const byNumber=new Map<string,Node[]>(),batchRank=new Map<string,number>()
  for(const row of rows){
    if(!batchRank.has(row.batch))batchRank.set(row.batch,row.seq)
    if(!byNumber.has(row.number))byNumber.set(row.number,[])
    row.start=row.start?dateValue(row.start):null
    byNumber.get(row.number)!.push(row)
  }
  const orders=new Map<string,Order>(),current=new Map<number,Order>()
  for(const [number,nodes] of byNumber){
    nodes.sort((a,b)=>batchRank.get(b.batch)!-batchRank.get(a.batch)!||
      (b.start??'').localeCompare(a.start??'')||a.line-b.line||a.seq-b.seq)
    const handlers=new Set<string>()
    for(const r of nodes){
      if(r.batch!==nodes[0].batch)break
      if(r.staff?.trim()&&!/[＊*]/.test(r.staff))handlers.add(r.staff)
    }
    const order={seqs:nodes.map(r=>r.seq),handlers}
    orders.set(number,order)
    current.set(nodes[0].seq,order)
  }
  const index={snapshot,orders,current,currentIds:JSON.stringify([...current.keys()])}
  indexes.set(db,index)
  return index
}

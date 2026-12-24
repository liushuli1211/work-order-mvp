import {dateText,type Models} from '../api/orders'

export type Notice=Omit<Models['ReminderCard'],'confirmed_at'|'legacy'>&{confirmed_at?:string,legacy?:boolean}
const clean=(s?:string|null)=>s?.trim()||'—'
const date=(s?:string|null)=>s&&/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s))?dateText(s):clean(s)

// Measure before painting. Use only the selected recipient's frozen fields, never live order data.
// Limit the pixel count on phones. Long lists paginate between complete orders, never through a row.
export function layoutNotice(card:Notice){
  if(!card.lines.length||card.order_count!==card.lines.length)throw Error('订单数量不一致，请重新核对通知。')
  const bulk=card.category==='BULK'
  const title=(bulk?'大宗':'公众')+'工单催办提醒'
  const primary=bulk?'#235997':'#00777b',pale=bulk?'#eaf2ff':'#dff5f1'
  const navy='#102d47',muted='#546f87',border='#d9e5ef'
  const width=450,scale=2.4,maxHeight=5100
  const tmp=document.createElement('canvas').getContext('2d')!
  const font=(size:number,bold=false)=>(bold?'bold ':'normal ')+size+'px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
  function lines(value:string,w:number,size:number,bold=false){
    tmp.font=font(size,bold)
    const result:string[]=[]
    for(const part of value.split(/\r?\n/)){
      let row=''
      for(const c of part){
        if(tmp.measureText(row+c).width>w&&row){result.push(row);row=''}
        row+=c
      }
      result.push(row)
    }
    return result
  }
  const greeting=lines(card.recipient_name+'，您有 '+card.order_count+' 张工单待办理',406,21,true)
  const message=lines(card.message,406,15)
  const header=74+greeting.length*30+message.length*22
  const time=card.confirmed_at?dateText(card.confirmed_at):'发送前预览'
  const rows=card.lines.map((o,index)=>{
    const status=lines(clean(o.status),103,13,true)
    const number=lines(o.number,224,17,true)
    const kind=lines([o.business,o.type].filter(Boolean).join(' · ')||'—',234,14,true)
    const district=lines(clean(o.district),148,14)
    const details=bulk?[
      ['受理部门',clean(o.department),'当前节点',clean(o.stage)],
      ['接收角色',card.recipient_role,'接收人',card.recipient_name],
      ['开始时间',date(o.started),'是否跨月',clean(o.cross_month)]
    ]:[
      ['流水号',clean(o.serial),'当前环节',clean(o.stage)],
      ['受理时间',date(o.accepted),'最终责任人',card.recipient_name]
    ]
    const fields=details.map(([a,b,c,d],i)=>{
      const left=lines(b,150,13),right=lines(d,90,13,!i)
      return {a,left,c,right,h:Math.max(left.length,right.length)*19+9}
    })
    const first=Math.max(number.length*24,status.length*19+6)
    const second=Math.max(kind.length,district.length)*21
    const height=14+first+7+second+22+fields.reduce((n,f)=>n+f.h,0)+7
    return {index,number,status,kind,district,fields,height,first,second}
  })
  const pages:{rows:typeof rows,height:number}[]=[]
  for(const row of rows){
    if(header+row.height+61>maxHeight)throw Error('单条工单内容过长，请核对原始字段后生成图片。')
    let page=pages.at(-1)
    if(!page||page.height+row.height+10>maxHeight){
      page={rows:[],height:header+51}
      pages.push(page)
    }
    page.rows.push(row);page.height+=row.height+10
  }
  function render(index:number){
    const page=pages[index],canvas=document.createElement('canvas')
    canvas.width=Math.round(width*scale);canvas.height=Math.ceil(page.height*scale)
    const ctx=canvas.getContext('2d')!
    ctx.scale(scale,scale)
    function rect(x:number,y:number,w:number,h:number,fill:string|CanvasGradient,r=0,stroke=''){
      ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()
      if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
    }
    function write(value:string|string[],x:number,y:number,size:number,color=navy,bold=false,dy=20,right=false){
      ctx.font=font(size,bold);ctx.fillStyle=color;ctx.textAlign=right?'right':'left';ctx.textBaseline='middle'
      const values=typeof value==='string'?[value]:value
      values.forEach((v,i)=>ctx.fillText(v,x,y+dy*i))
    }
    rect(0,0,width,page.height,'#f2f6f9')
    const gradient=ctx.createLinearGradient(0,0,width,header)
    gradient.addColorStop(0,'#fff');gradient.addColorStop(1,pale)
    rect(0,0,width,header,gradient);rect(0,0,width,4,primary)
    ctx.globalAlpha=.06
    ;[18,33,24,58,48,34,67,42,30].forEach((h,i)=>rect(307+i*16,header-h,13,h,primary,2))
    ctx.globalAlpha=1
    rect(19,21,4,15,primary,2)
    write(title,30,29,15,primary,true)
    write(time,430,29,12,muted,false,20,true)
    write(greeting,19,65,21,navy,true,30)
    write(message,20,65+greeting.length*30,15,navy,false,22)
    rect(0,header-1,width,1,border)
    let y=header+12
    for(const row of page.rows){
      rect(12,y,426,row.height,'#fff',12,border)
      rect(26,y+14,34,24,pale,6)
      write(String(row.index+1).padStart(2,'0'),31,y+26,12,primary,true)
      write(row.number,68,y+26,17,navy,true,24)
      const w=Math.ceil(Math.max(...row.status.map(s=>{tmp.font=font(13,true);return tmp.measureText(s).width})))+16
      rect(423-w,y+14,w,row.status.length*19+6,pale,6)
      write(row.status,415,y+26,13,primary,true,19,true)
      let top=y+14+row.first+7
      write(row.kind,27,top+10,14,navy,true,21)
      write(row.district,423,top+10,14,muted,false,21,true)
      top+=row.second
      rect(27,top+10,396,1,'#e4ecf2')
      top+=22
      row.fields.forEach((field,i)=>{
        write(field.a,27,top+9,13,muted)
        write(field.left,88,top+9,13,navy,false,19)
        write(field.c,251,top+9,13,muted)
        write(field.right,328,top+9,13,i?navy:primary,!i,19)
        top+=field.h
      })
      y+=row.height+10
    }
    write('在途工单督办助手',20,y+11,12,muted)
    write((pages.length>1?'第 '+(index+1)+' / '+pages.length+' 张图　':'')+'模拟测试 · 无需办理',430,y+11,12,muted,false,20,true)
    const url=canvas.toDataURL('image/png')
    canvas.width=canvas.height=0
    if(!url.startsWith('data:image/png'))throw Error('图片生成失败，请缩小工单范围。')
    return url
  }
  return {render,count:pages.length,title}
}

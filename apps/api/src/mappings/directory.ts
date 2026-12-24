import {sheetFrom} from '../xlsx.js'
import {invalid,OrderError} from '../orders/shared.js'

export type Contact={name:string,no:string,id:string,department:string}
export type Directory=()=>Promise<Contact[]>
export type ConnectDirectory=(appKey:string,appSecret:string)=>Directory
const aliases=[
  ['员工姓名','姓名','名字','受理工号姓名','当前处理人姓名','name'],
  ['钉钉userid','userid','钉钉用户id'],
  ['员工工号','工号','受理工号','当前处理人工号','job_number'],
  ['部门','所属部门','部门名称','department']
]

export async function directoryFile(data:Buffer){
  const sheet=await sheetFrom(data)
  const cols=aliases.map(()=>0)
  sheet.getRow(1).eachCell((c,col)=>{
    const field=aliases.findIndex(names=>names.includes(c.text.replace(/\s/g,'').toLowerCase()))
    if(field<0)return
    if(cols[field])invalid('通讯录有重复含义的表头，请只保留一列。')
    cols[field]=col
  })
  if(!cols[0]||!cols[1])invalid('请提供含「姓名」和「钉钉 UserID」的通讯录，工号和部门可选。')
  const people:Contact[]=[]
  sheet.eachRow((row,n)=>{
    if(n===1)return
    if(row.hidden)invalid('请先检查并取消隐藏第 '+n+' 行。')
    const [name,id,no,department]=cols.map(col=>{
      const value=col?row.getCell(col).value:null
      if(value==null)return ''
      if(typeof value!=='string'||value.length>500)invalid('第 '+n+' 行请使用文本，保留前导零，不能使用公式或数值。')
      return value
    })
    if(!name&&!id&&!no&&!department)return
    if(!name.trim()||!id.trim()||name!==name.trim()||/\s/.test(no+id))
      invalid('第 '+n+' 行缺少姓名、UserID 或包含多余空格，请核对。')
    people.push({name,id,no,department})
  })
  if(!people.length)invalid('通讯录未包含人员。')
  return people
}

// Only read the application's visible departments. Never send order data or local names.
export function dingDirectory(appKey:string,appSecret:string,send:typeof fetch=fetch):Directory{
  return async()=>{
    const signal=AbortSignal.timeout(45000)
    const fail=(message:string):never=>{throw new OrderError(422,'DIRECTORY_ERROR',message)}
    async function post(url:string,payload:object){
      const response=await send(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal,redirect:'error'})
      if(!response.ok)fail('钉钉未允许读取，请核对应用凭据、通讯录权限和可见范围。')
      return await response.json() as Record<string,unknown>
    }
    try{
      const {accessToken}=await post('https://api.dingtalk.com/v1.0/oauth2/accessToken',{appKey,appSecret})
      if(typeof accessToken!=='string'||!accessToken) return fail('无法获得钉钉访问凭证，请检查应用配置。')
      const token=encodeURIComponent(accessToken)
      const call=async(path:string,body:object)=>{
        const data=await post('https://oapi.dingtalk.com/topapi/v2/'+path+'?access_token='+token,body)
        if(data.errcode!==0||!data.result)fail('钉钉通讯录读取不完整，请核对部门、员工读取权限与可见范围。未生成预览。')
        return data.result
      }
      const departments=new Map<number,string>([[1,'根部门']])
      const result:Contact[]=[]
      for(const [dept_id,department] of departments){
        const children=await call('department/listsub',{dept_id})
        if(!Array.isArray(children))return fail('钉钉部门列表格式异常。')
        for(const child of children){
          if(!Number.isSafeInteger(child?.dept_id)||typeof child?.name!=='string')return fail('钉钉部门信息不完整。')
          if(!departments.has(child.dept_id))departments.set(child.dept_id,child.name)
        }
        let cursor=0
        for(;;){
          const page=await call('user/list',{dept_id,cursor,size:100}) as {list?:Record<string,unknown>[],has_more?:boolean,next_cursor?:number}
          if(!Array.isArray(page.list)||typeof page.has_more!=='boolean')return fail('未能确认通讯录已完整读取。')
          for(const person of page.list){
            const {name,userid,job_number}=person
            if(typeof name!=='string'||!name.trim()||typeof userid!=='string'||!userid.trim()||
              job_number!=null&&typeof job_number!=='string')return fail('钉钉员工资料缺失，未生成预览。')
            result.push({name,id:userid,no:job_number??'',department})
          }
          if(!page.has_more)break
          if(!page.next_cursor||!Number.isSafeInteger(page.next_cursor)||page.next_cursor<=cursor)
            return fail('钉钉通讯录分页不完整，未生成预览。')
          cursor=page.next_cursor
        }
      }
      if(!result.length)return fail('应用可见范围内没有员工，请检查通讯录权限。')
      return result
    }catch(e){
      if(e instanceof OrderError)throw e
      return fail(signal.aborted?'读取通讯录超时，请重试或使用通讯录文件。':'无法读取完整通讯录，请检查网络和应用授权。')
    }
  }
}

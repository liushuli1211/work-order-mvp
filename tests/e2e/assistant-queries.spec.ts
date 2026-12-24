import {test,expect} from '@playwright/test'
import ExcelJS from 'exceljs'
import {randomBytes} from 'node:crypto'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import type {Analyst} from '../../apps/api/src/assistant/deepseek.js'
import {seed,seedBulkRecipients} from '../../scripts/seed-bulk.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

test('待处理同义提问、实际清单、系统模型设置及离线同步员工 ID',async({page},info)=>{
  test.setTimeout(75000)
  page.setDefaultTimeout(6000)
  const db=openDatabase(':memory:'),calls:string[]=[],errors:string[]=[]
  const now=new Date(2026,11,23,14)
  const tools:string[]=[]
  const analyst:Analyst=async(_key,q,report)=>{
    calls.push(q)
    return report.category==='BULK'?'先核对待处理订单的当前节点和工号。':'先检查交接记录，再按责任人合并。'
  }
  analyst.plan=async(_key,input)=>{
    tools.push(input.category+'-'+input.selected)
    return {name:'prepare_reminder',recipient:'CURRENT'}
  }
  let reads=0
  let saved=''
  const modelVault={adminId:'',load:()=>saved,save:(v:string)=>{saved=v},clear:()=>{saved=''}}
  const app=makeServer(db,{web:true,clock:()=>now.getTime(),analyst,modelVault,connectDirectory:()=>async()=>{
    reads++;return [{name:'同步甲',no:'000021',id:'00001007',department:'测试部门'}]
  }})
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const bar=page.locator('.insight'),panel=page.locator('.assistant-body')
  const input=panel.getByRole('textbox')
  const detail=panel.locator('.current .result')
  const ask=async(question:string)=>{
    await input.fill(question)
    await input.press('Enter')
    await expect(panel.locator('.current .question')).toHaveText(question)
  }
  const bulkTotal=()=>db.prepare('SELECT COUNT(*) n FROM bulk_reminder_batches').get()!.n
  const singleTotal=()=>db.prepare('SELECT COUNT(*) n FROM ding_notifications').get()!.n
  const shot=async(name:string)=>page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1')errors.push(r.url())})
  try{
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.clock.setFixedTime(now)
    await initAdmin(db,process.env.W1_E2E_PASSWORD!)
    modelVault.adminId=String(db.prepare('SELECT admin_id FROM admin_accounts').get()!.admin_id)
    insertLocalOrders(db,now);await seed(db);seedBulkRecipients(db)
    db.prepare("INSERT INTO employees VALUES ('sync-1','000021','同步甲')").run()
    const url=await app.listen({host:'127.0.0.1',port:0})
    await page.goto(url+'/#/overview')
    await page.locator('#password').fill(process.env.W1_E2E_PASSWORD!)
    await page.locator('button[type=submit]').click()
    await expect(bar).toContainText('108 张')
    expect(calls.length).toBe(0)
    await bar.locator('.insight-main').click()
    await expect(detail.locator('h3')).toContainText('108')
    await ask('金水区有多少工单待处理')
    await expect(detail.locator('h3')).toHaveText('你是想看金水区待催办的工单吗？')
    await expect(detail.locator('.queue tbody tr')).toHaveCount(5)
    await expect(detail.locator('.queue-tools')).toContainText('等待处理')
    await expect(panel.locator('.agent-status')).toHaveCount(0)
    await shot('pending')
    const total=Number((await detail.locator('.queue-title button').innerText()).match(/\d+/)![0])
    await detail.locator('.queue-tools button').click()
    await expect(detail.locator('h3')).toContainText('状态是「等待处理」')
    await detail.locator('.queue-tools button').click()
    await expect(detail.locator('.queue-title button')).toContainText('查看全部 '+total+' 张')
    await detail.locator('.queue-title button').click()
    await expect(page).toHaveURL(/#\/work-orders\?/)
    expect(decodeURIComponent(page.url())).toContain('district=金水区')
    expect(page.url()).toContain('unchanged_before=')
    await expect(page.locator('.orders-main')).toContainText('共 '+total+' 张工单')
    const sidebar=page.locator('.sidebar')
    await sidebar.getByText('系统设置').click()
    await sidebar.getByText('模型设置').click()
    await expect(page.locator('.models .status')).toHaveText('未配置密钥')
    await shot('models')
    const key='sk-'+randomBytes(20).toString('hex')
    await page.locator('#settings-model-key').fill(key)
    await button('本次登录启用').click()
    await expect(page.locator('.models .status')).toHaveText('本次登录已启用')
    await expect(page.locator('#settings-model-key')).toHaveValue('')
    await page.reload()
    await expect(page.locator('.models .status')).toHaveText('本次登录已启用')
    expect(await page.locator('body').innerText()).not.toContain(key)
    await page.getByRole('switch',{name:'云端分析'}).click()
    await expect(page.locator('.models .status')).toHaveText('已暂停')
    await button('移除密钥').click()
    await expect(page.locator('.models .status')).toHaveText('未配置密钥')
    await page.getByText('在本机加密保存，重启后自动启用').click()
    await page.locator('#settings-model-key').fill(key)
    await button('保存并启用').click()
    await expect(page.locator('.models .status')).toHaveText('本机已保存 · 已启用')
    expect(saved===key).toBe(true)
    await page.reload()
    await expect(page.locator('.models .status')).toHaveText('本机已保存 · 已启用')
    await expect(page.locator('#settings-model-key')).toHaveValue('')
    await button('移除本机密钥').click()
    await expect(page.locator('.models .status')).toHaveText('未配置密钥')
    expect(saved).toBe('')
    await sidebar.getByText('员工 ID 映射').click()
    await button('同步 ID').click()
    const sync=page.locator('.sync')
    await expect(sync.locator('.counts')).toContainText('已一致 37')
    await expect(sync.locator('tbody')).toContainText('MOCK-')
    await expect(page.locator('.ant-message-notice')).toHaveCount(0)
    await expect(page.locator('.directory-sync')).toHaveCSS('opacity','1')
    await shot('sync-demo')
    await sync.getByText('钉钉通讯录',{exact:true}).click()
    await expect(sync).toContainText('凭据只用于本次读取')
    expect(reads).toBe(0)
    await shot('sync-connect')
    await sync.getByPlaceholder('应用 AppKey').fill('example')
    await sync.getByPlaceholder('应用 AppSecret').fill(randomBytes(20).toString('hex'))
    await sync.getByRole('button',{name:/读取通讯录/}).click()
    await expect(sync.locator('.counts')).toContainText('可补齐 1')
    expect(reads).toBe(1)
    await button('重新读取').click()
    await expect(sync.getByPlaceholder('应用 AppSecret')).toHaveValue('')
    await sync.getByText('通讯录文件',{exact:true}).click()
    const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('同步测试')
    sheet.addRow(['姓名','UserID','工号','部门'])
    sheet.addRow(['同步甲','00001007','000021','测试部门'])
    await sync.locator('input[type=file]').setInputFiles({name:'通讯录.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await book.xlsx.writeBuffer())})
    await expect(sync.locator('.counts')).toContainText('可补齐 1')
    await expect(sync.locator('tbody')).toContainText('00001007')
    expect(db.prepare("SELECT 1 FROM employee_ding_identities WHERE employee_id='sync-1'").get()).toBeUndefined()
    await button('确认补齐全部 1 条').click()
    await expect(sync).toHaveCount(0)
    await expect(page.locator('.map-table')).toContainText('00001007')
    await page.setViewportSize({width:390,height:844})
    await button('同步 ID').click()
    await expect(sync.locator('.counts')).toContainText('已一致 37')
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await expect(page.locator('.ant-message-notice')).toHaveCount(0)
    await expect(page.locator('.directory-sync')).toHaveCSS('opacity','1')
    await expect(sync.locator('.sync-people article')).toHaveCount(3)
    await expect(sync.locator('.sync-people article').first()).toContainText('已登记 ID')
    await shot('sync-mobile')
    expect(errors).toEqual([])
    expect(calls).toEqual([])
    expect(tools).toEqual([])
    expect([singleTotal(),bulkTotal()]).toEqual([0,0])
  }finally{await app.close();db.close()}
})

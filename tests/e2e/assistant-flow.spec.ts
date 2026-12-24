import {test,expect} from '@playwright/test'
import {randomBytes} from 'node:crypto'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import type {Analyst} from '../../apps/api/src/assistant/deepseek.js'
import {seed,seedBulkRecipients} from '../../scripts/seed-bulk.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

test('首页自动分析、复用、对话跟进及智能体核对，只在确认后写模拟记录',async({page},info)=>{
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
  const app=makeServer(db,{web:true,clock:()=>now.getTime(),analyst})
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
    insertLocalOrders(db,now);await seed(db);seedBulkRecipients(db)
    const url=await app.listen({host:'127.0.0.1',port:0})
    await page.goto(url+'/#/overview')
    await page.locator('#password').fill(process.env.W1_E2E_PASSWORD!)
    await page.locator('button[type=submit]').click()
    await expect(bar).toContainText('108 张')
    expect(calls.length).toBe(0)
    await button('AI 督办助手').click()
    await button('模型设置').click()
    await page.locator('#model-key').fill('sk-'+randomBytes(20).toString('hex'))
    await button('本次登录启用').click()
    await button('关闭助手').click()
    await expect(bar).toContainText('先检查交接记录')
    await shot('public-home')
    await page.reload()
    await expect(bar).toContainText('云端分析')
    await bar.locator('.insight-main').click()
    await expect(detail.locator('.advice')).toContainText('交接记录')
    expect(calls).toHaveLength(1)
    await ask('替我催办吧')
    const modal=page.locator('.reminder-dialog'),inline=panel.locator('.inline-review')
    await expect(inline).toContainText('108 张工单')
    await expect(inline.locator('.recipient')).toHaveCount(16)
    await expect(modal).toHaveCount(0)
    await expect(panel.locator('.agent-status')).toContainText('待确认')
    await inline.locator('.wording .peek').click()
    await expect(inline.locator('img')).toHaveJSProperty('naturalWidth',1080)
    await inline.getByRole('button',{name:'收到',exact:true}).click()
    await expect(inline.getByText('已收到',{exact:true})).toBeDisabled()
    expect(singleTotal()).toBe(0)
    await inline.getByText('取消',{exact:true}).click()
    await expect(panel.locator('.agent-status')).toContainText('已取消')
    await expect(detail.locator('.source')).toHaveText('云端智能体')
    await button('关闭助手').click()
    await page.locator('.category-switch').getByText(/大宗工单/).click()
    await expect(bar).toContainText('先核对待处理订单')
    await button('刷新').click()
    await expect(bar).toContainText('先核对待处理订单')
    await bar.locator('.insight-main').click()
    await expect(detail.locator('.advice')).toContainText('先核对待处理订单')
    expect(calls).toHaveLength(2)
    await button('新对话').click()
    await page.mouse.move(20,20)
    await expect(panel.locator('.intro')).toContainText('已关联')
    await ask('现在有多少工单')
    await expect(detail.locator('h3')).toContainText('36 张大宗工单')
    await ask('哪一个工单该被催办了')
    await expect(detail.locator('h3')).toContainText('6 张「待处理」')
    await shot('agent-shortlist')
    await page.emulateMedia({reducedMotion:'no-preference'})
    await ask('你直接帮我催办吧')
    await expect(panel.getByRole('status')).toContainText('调用智能体中')
    await panel.locator('.agent-status').filter({hasText:'操作中'}).waitFor()
    await expect(inline).toContainText('6 张工单')
    await expect(panel.locator('.agent-status')).toContainText('待确认')
    await expect(modal).toHaveCount(0)
    expect(bulkTotal()).toBe(0)
    await shot('agent-confirm')
    await inline.getByRole('button',{name:'确认催办'}).click()
    await expect(modal).toHaveCount(0)
    await expect(panel.locator('.agent-status')).toContainText('已完成')
    await expect(detail.locator('.source')).toHaveText('云端智能体')
    await expect(detail).not.toContainText('请核对后确认')
    expect(bulkTotal()).toBe(1)
    expect(calls).toHaveLength(4)
    expect(tools).toEqual(['SINGLE-108','BULK-6'])
    await shot('agent-done')
    expect(errors).toEqual([])
  }finally{await app.close();db.close()}
})

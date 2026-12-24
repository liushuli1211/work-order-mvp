import {selectAction} from './select-action.js'
import {test,expect} from '@playwright/test'
import ExcelJS from 'exceljs'
import {openDatabase} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'
import {insertLocalOrders} from '../../scripts/local-orders.js'

test('员工 ID 映射 · 系统设置、样表、预览、查询、增改删、历史、缺失时拦截并补录',async({page},info)=>{
  test.setTimeout(75000)
  page.setDefaultTimeout(6000)
  const now=new Date(2026,11,23,14,35)
  const db=openDatabase(':memory:'),api=makeServer(db,{clock:()=>now.getTime(),web:true})
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(!['127.0.0.1',''].includes(new URL(r.url()).hostname))errors.push(r.url())})
  const shot=async(name:string)=>page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'})
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const rows=page.locator('.map-table tr.ant-table-row'),row=rows.first(),search=page.getByLabel('搜索员工映射')
  const editor=page.locator('.mapping-editor'),panel=page.locator('.mapping-import')
  const metrics=page.locator('.map-metrics b')
  const download=async(label:string)=>{
    const done=page.waitForEvent('download')
    await selectAction(button('导入 / 导出'),label)
    const d=await done
    expect(d.suggestedFilename()).toContain('员工ID映射')
    const book=new ExcelJS.Workbook()
    await book.xlsx.readFile(await d.path())
    return book
  }
  const submit=async()=>{
    await editor.getByRole('button',{name:'保存映射'}).click()
    await expect(editor).toHaveCount(0)
  }
  try{
    await page.clock.setFixedTime(now)
    const pass=process.env.W1_E2E_PASSWORD!
    await initAdmin(db,pass)
    insertLocalOrders(db,now)
    const url=await api.listen({host:'127.0.0.1',port:0})
    await page.setViewportSize({width:1672,height:941})
    await page.goto(url)
    await page.locator('#password').fill(pass)
    await page.locator('button[type=submit]').click()
    await page.locator('.sidebar').getByText('系统设置').click()
    await expect(page.getByRole('heading',{name:'员工 ID 映射'})).toBeVisible()
    await expect(rows).toHaveCount(8)
    await expect(metrics).toHaveText(['16','16','0','100%'])
    await expect(row).toContainText('MOCK-009001')
    await expect(page.locator('.sidebar .ant-menu-item-selected')).toHaveText('员工 ID 映射')
    await expect(page.locator('.sidebar').getByText('字段登记')).toBeVisible()
    await page.mouse.move(2,10)
    await shot('mappings')
    await page.setViewportSize({width:1366,height:768})
    await shot('mapping-laptop')
    await page.setViewportSize({width:390,height:844})
    await expect(page.locator('.map-mobile article')).toHaveCount(8)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await shot('mapping-mobile')
    await page.setViewportSize({width:1440,height:900})
    await page.locator('.map-pager .ant-pagination-next').click()
    await expect(row).toContainText('009009')
    const exported=await download('导出')
    expect(exported.worksheets[0].actualRowCount).toBe(17)
    const blank=await download('下载样表')
    const sheet=blank.worksheets[0]
    expect(sheet.actualRowCount).toBe(1)
    expect(sheet.getCell('A2').numFmt).toBe('@')
    expect(sheet.getCell('C5001').numFmt).toBe('@')
    sheet.getRow(2).values=['009001','沈悦','MOCK-009001','金水区','批量维护']
    sheet.getRow(3).values=['009002','陆晨','MOCK-009002']
    sheet.getRow(4).values=['000071','验收甲','MOCK-0071','中原区','']
    await selectAction(button('导入 / 导出'),'批量导入')
    const upload=async()=>panel.locator('input[type="file"]').setInputFiles({name:'员工ID映射.xlsx',
      mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await blank.xlsx.writeBuffer())})
    sheet.getRow(5).values=['000071','验收乙','MOCK-0072']
    await upload()
    await expect(panel).toContainText('表内员工工号重复')
    await expect(button('确认导入')).toBeDisabled()
    sheet.getRow(5).values=[]
    await upload()
    await expect(panel).toContainText('1 个工号尚未登记')
    await expect(button('确认导入')).toBeEnabled()
    await expect(metrics).toHaveText(['16','16','0','100%'])
    await shot('mapping-preview')
    await button('确认导入').click()
    await expect(metrics).toHaveText(['17','17','0','100%'])
    await button('新增映射').click()
    await editor.getByLabel('员工工号',{exact:true}).fill('000072')
    await editor.getByLabel('员工姓名',{exact:true}).fill('验收乙')
    await editor.getByLabel('钉钉 UserID',{exact:true}).fill('MOCK-0072')
    await submit()
    await expect(metrics).toHaveText(['18','18','0','100%'])
    await search.fill('009001')
    await expect(rows).toHaveCount(1)
    await expect(row).toContainText('金水区')
    await selectAction(row.locator('.action-trigger'),'编辑')
    await expect(editor.getByLabel('员工工号',{exact:true})).toBeDisabled()
    await editor.getByLabel('钉钉 UserID',{exact:true}).fill('MOCK-009001-V2')
    await submit()
    await expect(row).toContainText('MOCK-009001-V2')
    await selectAction(row.locator('.action-trigger'),'删除')
    await button('确认删除').click()
    await expect(row).toContainText('未映射')
    await expect(metrics).toHaveText(['18','17','1','94.4%'])
    await selectAction(row.locator('.action-trigger'),'历史')
    await expect(page.locator('.map-history')).toContainText('已删除')
    await expect(page.locator('.map-history article')).toHaveCount(3)
    await page.keyboard.press('Escape')
    await row.getByRole('link').click()
    await selectAction(page.locator('.row-actions').first(),'催办')
    await button('确认催办').click()
    await expect(page.locator('.reminder-dialog')).toContainText('未配置员工 ID')
    await expect(button('确认催办')).toBeDisabled()
    expect(db.prepare('SELECT count(*) AS n FROM ding_notifications').get()!.n).toBe(0)
    await page.getByRole('link',{name:'去配置员工 ID'}).click()
    await expect(search).toHaveValue('009001')
    await selectAction(row.locator('.action-trigger'),'添加映射')
    await editor.getByLabel('钉钉 UserID',{exact:true}).fill('MOCK-009001-V3')
    await submit()
    await expect(row).toContainText('MOCK-009001-V3')
    await row.getByRole('link').click()
    await selectAction(page.locator('.row-actions').first(),'催办')
    await button('确认催办').click()
    await expect(page.locator('.ant-message-success').getByText(/模拟催办成功/)).toBeVisible()
    expect(db.prepare(`SELECT ding_user_id FROM mock_notification_routes JOIN employee_ding_identities USING(mapping_id)`).get()!.ding_user_id).toBe('MOCK-009001-V3')
    expect(errors).toEqual([])
  }finally{await api.close();db.close()}
})

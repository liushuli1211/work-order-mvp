import {test,expect,type Page} from '@playwright/test'
const capture={animations:'disabled'} as const

async function login(page:Page){
  await page.goto('/')
  await page.locator('#password').fill(process.env.W1_E2E_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.worklist')).toBeVisible()
}
async function account(page:Page,action:string){
  await page.getByRole('button',{name:'管理员菜单'}).click()
  await page.getByText(action,{exact:true}).last().click()
}
test('工作区 · 展开时每个菜单标题完整显示，折叠后可正常还原',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await login(page)
  const nav=page.locator('.sidebar nav')
  const title=nav.getByText('责任人分析',{exact:true})
  await page.addStyleTag({content:'.sidebar, .sidebar * {transition:none!important}'})
  const clipped=()=>nav.locator('.ant-menu-title-content:visible').evaluateAll(items=>items.flatMap(el=>{
    const range=document.createRange()
    range.selectNodeContents(el)
    const text=range.getBoundingClientRect(),box=el.getBoundingClientRect()
    const arrow=el.parentElement?.querySelector('.ant-menu-submenu-arrow')
    const end=Math.min(box.right,arrow?.getBoundingClientRect().left??Infinity)
    return text.right>end+0.25||el.scrollWidth>el.clientWidth?
      [el.textContent+' 需要 '+Math.ceil(text.width)+'px，可用 '+Math.floor(end-box.left)+'px']:[]
  }))
  await title.click()
  await expect(page.locator('.staff-heading h1')).toHaveText('责任人分析')
  await nav.getByText('工单管理',{exact:true}).click()
  await expect(nav.getByText('公众工单',{exact:true})).toBeVisible()
  for(const width of [1041,1160,1200,1280,1291,1366,1440,1672,1920]){
    await page.setViewportSize({width,height:768})
    await expect.poll(clipped,{message:'菜单可用宽度，窗口 '+width,timeout:1500}).toEqual([])
    if(width===1280)await page.locator('.sidebar').screenshot({...capture,path:info.outputPath('navigation-expanded.png')})
  }
  await page.setViewportSize({width:1280,height:720})
  await account(page,'折叠工作区')
  await expect(title).toBeHidden()
  await account(page,'展开工作区')
  await expect(title).toBeVisible()
  await expect.poll(clipped).toEqual([])
  await nav.getByText('系统设置',{exact:true}).click()
  await expect(nav.getByText('员工 ID 映射')).toBeVisible()
  await page.setViewportSize({width:1080,height:450})
  await expect.poll(clipped).toEqual([])
})
test('T13 · 登录、首页、字段登记、系统状态与退出',async({page},info)=>{
  const remote:string[]=[]
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1') remote.push(r.url())})
  await page.goto('/#/fields')
  await expect(page.getByRole('heading',{name:'管理员登录'})).toBeVisible()
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href','/order-mark.svg')
  await expect(page.locator('.signin-head .platform-mark')).toHaveJSProperty('naturalWidth',64)
  await page.screenshot({...capture,path:info.outputPath('login.png')})
  await page.locator('#password').fill('wrong-password')
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.feedback')).toContainText('账号或密码错误')
  await page.locator('#password').fill(process.env.W1_E2E_PASSWORD!)
  await page.locator('#password').press('Enter')
  await expect(page.getByRole('heading',{name:'工单总览'})).toBeVisible()
  await expect(page.locator('.mast .platform-mark')).toHaveAttribute('src','/order-mark.svg')
  await expect(page.locator('.mast .platform-mark')).toBeVisible()
  await expect(page.getByText('暂无工单数据')).toBeVisible()
  await expect(page.locator('.metric-text b')).toHaveText(['0','—','—','—'])
  await expect(page.locator('.donut b')).toHaveText('0')
  await expect(page.locator('.sidebar nav>ul>.ant-menu-item,.sidebar nav>ul>.ant-menu-submenu')).toHaveCount(7)
  await expect(page.locator('.sidebar .ant-menu-item-disabled')).toHaveCount(0)
  await expect(page.locator('.sidebar').getByText('责任人分析')).toBeEnabled()
  await expect(page.locator('.sidebar').getByText('区域分析')).toBeEnabled()
  await page.screenshot({...capture,path:info.outputPath('overview-1440.png')})
  await page.getByRole('tab',{name:'最近导入记录'}).click()
  await expect(page.getByRole('tabpanel',{name:'最近导入记录'}).getByText('暂无导入记录')).toBeVisible()
  await page.getByRole('tab',{name:/待催办工单/}).click()
  await page.getByRole('button',{name:'刷新'}).click()
  await expect(page.getByRole('button',{name:'刷新'})).toBeEnabled()
  await account(page,'折叠工作区')
  await expect(page.locator('.console')).toHaveClass(/compact/)
  await account(page,'展开工作区')
  await expect(page.locator('.console')).not.toHaveClass(/compact/)
  await page.locator('.sidebar').getByText('系统设置').click()
  await expect(page.getByRole('heading',{name:'员工 ID 映射'})).toBeVisible()
  await page.locator('.sidebar').getByText('字段登记').click()
  const rows=page.locator('.field-panel tr.ant-table-row')
  await expect(rows).toHaveCount(32)
  await expect(page.getByRole('heading',{name:'字段登记'})).toBeVisible()
  await page.reload()
  await expect(rows).toHaveCount(32)
  await page.screenshot({...capture,path:info.outputPath('registry.png')})
  await page.getByRole('button',{name:'系统状态'}).click()
  await expect(page.getByText('仅模拟')).toBeVisible()
  await expect(page.getByText('暂无工单变化记录')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog',{name:'系统状态'})).toBeHidden()
  await page.getByRole('tab',{name:/Excel 原始字段/}).click()
  await expect(rows).toHaveCount(20)
  await page.getByRole('tab',{name:/系统扩展字段/}).click()
  await expect(rows).toHaveCount(9)
  await page.getByRole('tab',{name:/补充字段/}).click()
  await expect(rows).toHaveCount(3)
  const filter=page.getByPlaceholder('搜索字段名称或标识')
  await filter.fill('channel_network_raw')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('受理渠道网络')
  await filter.fill('未登记的字段')
  await expect(page.getByText('没有匹配的字段')).toBeVisible()
  await page.getByRole('button',{name:'清除筛选'}).click()
  await expect(rows).toHaveCount(32)
  await account(page,'退出登录')
  await expect(page.locator('#password')).toBeVisible()
  await page.goBack()
  await expect(page.locator('tbody')).toHaveCount(0)
  expect(remote).toEqual([])
  expect(errors).toEqual([])
})

test('移动端 · 登录、抽屉导航和字段登记无整页横向溢出',async({page},info)=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await expect(page.locator('#password')).toBeVisible()
  await page.screenshot({...capture,path:info.outputPath('mobile.png')})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.locator('#password').fill(process.env.W1_E2E_PASSWORD!)
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('暂无工单数据')).toBeVisible()
  await page.screenshot({...capture,path:info.outputPath('mobile-overview.png'),fullPage:true})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button',{name:'打开工作区'}).click()
  await expect(page.getByRole('navigation',{name:'工作区'})).toBeVisible()
  await expect(page.locator('.ant-drawer-content-wrapper')).toBeInViewport()
  await page.screenshot({...capture,path:info.outputPath('mobile-drawer.png')})
  await page.locator('.ant-drawer').getByText('系统设置').click()
  await expect(page.getByRole('heading',{name:'员工 ID 映射'})).toBeVisible()
  await page.getByRole('button',{name:'打开工作区'}).click()
  await page.locator('.ant-drawer').getByText('字段登记').click()
  await expect(page.getByRole('navigation',{name:'工作区'})).not.toBeVisible()
  await expect(page.locator('tr.ant-table-row')).toHaveCount(32)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({...capture,path:info.outputPath('mobile-registry.png')})
})

test('工作区 · 系统提醒联动待映射字段和反向导航',async({page})=>{
  await login(page)
  const rows=page.locator('.field-panel tr.ant-table-row')
  await page.getByRole('button',{name:'系统提醒'}).click()
  await page.getByText('待映射字段（3）').click()
  await expect(rows).toHaveCount(3)
  await page.locator('.sidebar').getByText('首页').click()
  await page.getByRole('button',{name:'系统提醒'}).click()
  await page.locator('.alerts').getByText('受理渠道网络').click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('受理渠道网络')
  await page.goBack()
  await expect(page.getByText('暂无工单数据')).toBeVisible()
  await expect(page.locator('.alerts')).toBeHidden()
  for(const width of [320,768,980,1120,1280,1440,1920]){
    await page.setViewportSize({width,height:800})
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth),{timeout:1800}).toBeLessThanOrEqual(width)
  }
})

test('首页 · 原图尺寸下核对区块定位，空库无虚构数据且不调用导入与催办接口',async({page},info)=>{
  const restricted:string[]=[]
  page.on('request',req=>{
    if(/\/api\/v1\/(imports|notifications)/.test(req.url()))restricted.push(req.url())
  })
  await page.setViewportSize({width:1672,height:941})
  await login(page)
  await page.evaluate(()=>document.fonts.ready)
  await expect(page.locator('.ant-layout-header')).toHaveCount(1)
  await expect(page.locator('.order-table .ant-table-thead th')).toHaveCount(11)
  await expect(page.locator('.order-table .ant-table-row')).toHaveCount(0)
  await expect(page.locator('.import-action')).toBeEnabled()
  await expect(page.locator('.batch')).toBeDisabled()
  await expect(page.locator('.chart-dates span')).toHaveCount(7)
  await expect(page.locator('.chart-note')).toHaveText('暂无趋势数据')
  await expect(page.locator('.data-time')).toContainText('暂无导入记录')
  await expect(page.locator('.reminder-count')).toHaveText('(—)')
  await expect(page.locator('.metric-text span')).toHaveText(['在途工单总数','待跟进工单','处理中工单','已完成工单'])
  const targets:Record<string,number[]>={
    '.mast':[0,0,1672,72],'.sidebar':[0,72,193,869],
    '.import-action':[1282,15,128,40],'.sidebar nav>ul>.ant-menu-item:first-child':[16,98,161,54],
    '.metric.total':[224,197,348,96],'.metric.todo':[594,197,342,96],
    '.metric.running':[959,197,340,96],'.metric.done':[1320,197,340,96],
    '.status-panel':[217,317,454,273],'.trend-panel':[692,317,507,273],
    '.rank-panel':[1221,317,440,273],'.worklist':[217,612,1444,306],
    '.order-table .ant-table-thead':[242,694,1396,47]
  }
  for(const [selector,reference] of Object.entries(targets)){
    const box=(await page.locator(selector).boundingBox())!
    const actual=[box.x,box.y,box.width,box.height]
    for(let i=0;i<4;i++)expect(Math.abs(actual[i]-reference[i]),selector+' '+actual.join(',')).toBeLessThanOrEqual(2)
  }
  await page.screenshot({...capture,path:info.outputPath('overview.png')})
  expect(restricted).toEqual([])
})

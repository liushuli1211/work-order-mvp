import {test,expect} from '@playwright/test'
import {openDatabase,transaction} from '../../apps/api/src/db/database.js'
import {initAdmin} from '../../apps/api/src/auth/session.js'
import {makeServer} from '../../apps/api/src/server.js'

// Test-only, separate loopback port and in-memory data. This never opens the demo database.
test('工作区 · 独立合成库汇总，切换原始状态、区县与业务类型',async({page},info)=>{
  const db=openDatabase(':memory:')
  const app=makeServer(db,{web:true})
  try{
    const pass=process.env.W1_E2E_PASSWORD!
    const admin=await initAdmin(db,pass)
    const stamp='2026-12-01T01:00:00.000Z'
    transaction(db,()=>{
      db.prepare(`INSERT INTO work_order_import_batches
        (batch_id,batch_no,dataset,file_name,storage_key,sha256,rule_version,operator_id,created_at,status)
        VALUES('test','TEST-1','UI-TEST','synthetic.xlsx','fixture',?,1,?,?,'RECEIVED')`).run('1'.repeat(64),admin,stamp)
      for(let k=1;k<=4;k++) db.prepare('INSERT INTO employees VALUES(?,?,?)').run('emp'+k,'00'+k,'示例'+k)
      let line=1
      for(let i=0;i<12;i++){
        const id='synthetic-'+i, k=i%4+1
        const district=['示例甲区','示例乙区','示例丙区'][i%3]
        const code=i<5?'Y':i<9?'B':i<11?'T':'X'
        db.prepare(`INSERT INTO work_orders(work_order_id,origin,current_assignment_id,first_seen_at,district,status_code,business_type)
          VALUES(?,'EXCEL',?,?,?,?,?)`).run(id,id+'-assign',stamp,district,code,i%2?'合成业务甲':'合成业务乙')
        db.prepare(`INSERT INTO work_order_assignments
          (assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
          VALUES(?,?,?,?,?,'EXCEL',?,?)`).run(id+'-assign',id,'emp'+k,'00'+k,'示例'+k,admin,stamp)
        for(const name of i===0?['环节甲','环节乙','环节乙']:['环节甲']){
          line++
          db.prepare(`INSERT INTO work_order_import_rows
            (row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,classification,target_id)
            VALUES(?,'test','合成样例',?,?,?,'["stage_name"]','[]','STAGE_ROW',?)`).run('r'+line,line,JSON.stringify([name]),JSON.stringify({stage_name:name}),id)
          db.prepare(`INSERT INTO work_order_stages
            (stage_record_id,work_order_id,batch_id,row_id,stage_name,source_times,imported_at)
            VALUES(?,?,'test',?,?,'[]',?)`).run('s'+line,id,'r'+line,name,stamp)
        }
      }
      db.prepare(`UPDATE work_order_import_batches SET status='COMMITTED',committed_at=?,receipt_id='test-only',counts_json='{"orders":12,"rows":14}'`).run(stamp)
    })
    const url=await app.listen({host:'127.0.0.1',port:0})
    await page.goto(url)
    await page.locator('#password').fill(pass)
    await page.locator('button[type=submit]').click()
    await expect(page.locator('.metric-text b')).toHaveText(['12','14','3','4'])
    await expect(page.locator('.rank-line b')).toHaveText(['4','4','4'])
    await page.getByRole('button',{name:'查看全部'}).click()
    await expect(page.locator('.detail-metrics .ant-statistic-content-value')).toHaveText(['12','14','3','4'])
    const rows=page.locator('.summary-table .ant-table-row')
    await expect(rows).toHaveCount(3)
    await page.getByRole('tab',{name:'原始状态'}).click()
    await expect(rows.locator('td:first-child')).toHaveText(['Y','B','T','X'])
    await expect(rows.locator('td:last-child')).toHaveText(['5','4','2','1'])
    await page.getByRole('tab',{name:'业务类型'}).click()
    await expect(rows.locator('td:last-child')).toHaveText(['6','6'])
    await page.getByRole('tab',{name:'环节'}).click()
    await expect(rows.last().locator('td')).toHaveText(['环节乙','1','2'])
    await page.getByRole('button',{name:'查看环节乙工单'}).click()
    await expect(page.locator('.result-count')).toHaveText('1')
    await expect(page.locator('.orders-table tr.ant-table-row')).toHaveCount(1)
    await expect(page.locator('.orders-table .recent-stage')).toHaveText('环节乙')
    await page.locator('.orders-table .serial-link').click()
    await page.getByRole('tab',{name:/环节历史/}).click()
    await expect(page.locator('.stage-entry')).toHaveCount(3)
    await expect(page.locator('.stage-entry .stage-head b')).toHaveText(['环节乙','环节乙','环节甲'])
    await expect(page.locator('.stage-entry.latest')).toContainText('第 4 行')
    await page.locator('.ant-drawer-close').click()
    await page.getByRole('button',{name:'返回首页'}).click()
    await expect(page.locator('.metric-text b').first()).toHaveText('12')
    await page.getByRole('button',{name:'管理员菜单'}).click()
    await page.getByText('退出登录',{exact:true}).click()
    await expect(page.locator('#password')).toBeVisible()
  } finally {
    // Release Chrome's speculative and keep-alive sockets on this one-off server.
    await page.close()
    app.server.closeAllConnections()
    await app.close()
    db.close()
  }
})

import { beforeEach, afterEach, test, expect } from 'vitest'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { createHash } from 'node:crypto'
import { openDatabase, transaction, migrate, type Db } from '../../apps/api/src/db/database.js'
import { readRegistry, registerHeaders } from '../../apps/api/src/db/registry.js'
import { identify, identifier, period } from '../../apps/api/src/orders/identity.js'
import { workspaceOverview } from '../../apps/api/src/orders/overview.js'

let db:Db
beforeEach(()=>{
  db=openDatabase(':memory:')
  db.exec(`INSERT INTO admin_accounts(admin_id,username,password_hash) VALUES('admin','ADMIN','disabled-test-value');
    INSERT INTO employees VALUES('e1','001','示例甲'), ('e2','002','示例乙');`)
})
afterEach(()=>db.close())
const t1='2026-12-01T09:00:00Z'
const t2='2026-12-02T10:00:00Z'
function newOrder(id='wo',serial='A',number='DEMO-'+id) {
  db.prepare(`INSERT INTO work_orders(work_order_id,origin,current_assignment_id,first_seen_at,serial_no,order_no)
    VALUES(?,'EXCEL',?,?,?,?)`).run(id,id+'-assign',t1,serial,number)
  db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
    VALUES(?,?,'e1','001','示例甲','EXCEL','admin',?)`).run(id+'-assign',id,t1)
}
function batch(){
  db.prepare(`INSERT INTO work_order_import_batches(batch_id,batch_no,dataset,file_name,storage_key,sha256,rule_version,operator_id,created_at,status)
    VALUES('b','B01','W0-DEMO','sample.xlsx','fixture',?,1,'admin',?,'RECEIVED')`).run('a'.repeat(64),t1)
}
function scalar(q:string){return Object.values(db.prepare(q).get()!)[0]}

test('W1: migration ledger is repeatable, version drift fails, database passes integrity checks',()=>{
  migrate(db)
  expect(scalar('SELECT count(*) FROM schema_migrations')).toBe(10)
  expect(scalar('PRAGMA integrity_check')).toBe('ok')
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  db.exec("UPDATE schema_migrations SET checksum='drift'")
  expect(()=>migrate(db)).toThrow('改写')
})

test('T01: all 20 typed values and source time representations survive a row round trip',()=>{
  const fields=readRegistry(db,1,1,100)!.items.filter(f=>f.layer==='ORIGINAL')
  const contract=parse(readFileSync('packages/contracts/openapi.yaml','utf8'))
  const definitions=contract.components.schemas.OriginalFields.properties
  expect(fields.map(f=>f.logical_name)).toEqual(Object.keys(definitions))
  expect(fields.map(f=>f.header)).toEqual(fields.map(f=>definitions[f.logical_name].title))
  const values = [identifier('000012345678901234567890'),'000123456789012345678901','示例业务','示例订单','合成类型','0.00','Z','原始说明',
    '2026-12-01T08:10:00+08:00',period('202612'),'2026-12-01T08:15:00+08:00','001','示例甲','示例区','示例工单','环节甲','00008','示例渠道','示例部门','示例网格']
  const record=Object.fromEntries(fields.map((f,i)=>[f.logical_name,values[i]]))
  const raw=values.map((value,i)=>({column_number:i+1,value}))
  const times=[8,10].map(i=>({column_number:i+1,header:fields[i].header,raw_value:i===8?'46357.34027777778':'46357.34375',format:'yyyy-mm-dd hh:mm:ss',parsed_at:values[i]}))
  batch()
  db.prepare(`INSERT INTO work_order_import_rows(row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,classification)
    VALUES('r','b','在途单',2,?,?,?,?,'STAGE_ROW')`).run(...[raw,record,Object.keys(record),times].map(v=>JSON.stringify(v)))
  const stored=db.prepare('SELECT * FROM work_order_import_rows').get()!
  expect(Object.keys(record)).toHaveLength(20)
  expect(JSON.parse(String(stored.fields_json))).toEqual(record)
  expect(JSON.parse(String(stored.raw_cells))).toEqual(raw)
  expect(JSON.parse(String(stored.source_times))).toEqual(times)
  expect(()=>identifier(123456789012345600)).toThrow('精度')
  expect(()=>identifier(8)).toThrow('前导零')
  expect(()=>period('202613')).toThrow('YYYYMM')
})

test('T01: read only W0 fixture cells with ExcelJS, including two identical rows',async()=>{
  const fields=readRegistry(db,1,1,100)!.items.slice(0,20)
  for (const [file,n,no] of [['B01-合成首批.xlsx',3,'001'],['B02-合成增量.xlsx',1,'002']] as const) {
    const original = readFileSync(join('tests','fixtures',file))
    expect(createHash('sha256').update(original).digest('hex')).toBe(n===3
      ? 'a16bc36cba48aa01449dd84d164b2c8ce954c9d38058bbb99cb54b12fd0ca2b9'
      : 'cf84a5446b81409c395aa9eb1673600a605a150b07cf096f983302d1db57d91a')
    // Test fixture adapter only. ExcelJS 4.4 expects default SpreadsheetML namespaces.
    const zip=await JSZip.loadAsync(original)
    for(const part of ['workbook','styles','sharedStrings','worksheets/sheet1']) {
      const path='xl/'+part+'.xml'
      const xml=await zip.file(path)!.async('string')
      expect(xml).toContain('xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"')
      zip.file(path,xml.replace('xmlns:x=','xmlns=').replace(/<(\/?)x:/g,'<$1'))
    }
    const book = await new ExcelJS.Workbook().xlsx.load(await zip.generateAsync({type:'arraybuffer'}))
    const sheet=book.worksheets[0]
    expect(sheet.rowCount).toBe(n+1)
    expect(fields.map((_,i)=>sheet.getRow(1).getCell(i+1).value)).toEqual(fields.map(f=>f.header))
    for(const idx of [9,11]) {
      const date=sheet.getRow(2).getCell(idx)
      expect(date.value).toBeInstanceOf(Date)
      expect(date.numFmt).toBe('yyyy-mm-dd hh:mm:ss')
    }
    expect(sheet.getCell('L2').value).toBe(no)
    expect(sheet.getCell('J2').value).toBe('202612')
    expect(sheet.getCell('Q2').value).toBe('00008')
    if(n===3) expect(sheet.getRow(3).values).toEqual(sheet.getRow(4).values)
  }
})

test('T02: immutable 20+9+3 baseline, omitted columns and new header create a traceable version',()=>{
  const registry=readRegistry(db,1,1,100)!
  expect(['ORIGINAL','SYSTEM','EXTENSION'].map(l=>registry.items.filter(f=>f.layer===l).length)).toEqual([20,9,3])
  expect(registry.items.slice(-3).map(f=>f.header)).toEqual(['智家信息','测量室','受理渠道网络'])
  expect(registerHeaders(db,['智家信息','测量室','受理渠道网络','受理渠道网格'],'admin')).toBe(1)
  batch()
  const earlier = [
    {column_number:21,header:'智家信息',raw_value:'合成甲'},
    {column_number:22,header:'测量室',raw_value:'合成乙'},
    {column_number:23,header:'受理渠道网络',raw_value:'示例网络'}
  ]
  const save = db.prepare(`INSERT INTO work_order_import_rows
    (row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,extensions,classification)
    VALUES(?,?,'在途单',2,?,?,?,'[]',?,'STAGE_ROW')`)
  save.run('prior','b',JSON.stringify([{column_number:20,raw_value:'示例网格'},...earlier]),
    '{"channel_grid":"示例网格"}',JSON.stringify(['channel_grid',...earlier.map(e=>e.header)]),JSON.stringify(earlier))
  expect(registerHeaders(db,['订单号','新增列'],'admin')).toBe(2)
  expect(registerHeaders(db,['新增列'],'admin')).toBe(2)
  const next=readRegistry(db,2,1,100)!
  expect(next.total).toBe(33)
  expect(next.items.slice(0,-1).map(f=>({...f,version:'1'}))).toEqual(registry.items)
  expect(next.items.at(-1)).toMatchObject({layer:'EXTENSION',state:'PENDING',header:'新增列'})
  expect(readRegistry(db,1,1,100)).toEqual(registry)
  db.prepare(`INSERT INTO work_order_import_batches(batch_id,batch_no,dataset,file_name,storage_key,sha256,rule_version,operator_id,created_at,status)
    VALUES('b2','B02','W0-DEMO','next.xlsx','fixture2',?,2,'admin',?,'RECEIVED')`).run('b'.repeat(64),t2)
  const extra = [{column_number:2,header:'新增列',raw_value:'009'}]
  save.run('later','b2',JSON.stringify([{column_number:1,raw_value:'001'},...extra]),
    '{"order_no":"001"}','["order_no","新增列"]',JSON.stringify(extra))
  const original = db.prepare("SELECT fields_json,extensions FROM work_order_import_rows WHERE row_id='prior'").get()!
  expect(JSON.parse(String(original.fields_json)).channel_grid).toBe('示例网格')
  expect(JSON.parse(String(original.extensions))).toEqual(earlier)
  expect(JSON.parse(String(scalar("SELECT extensions FROM work_order_import_rows WHERE row_id='later'")))).toEqual(extra)
  expect(()=>registerHeaders(db,['x','x'],'admin')).toThrow('重名')
  expect(()=>registerHeaders(db,['当前责任人工号'],'admin')).toThrow('覆盖')
  expect(()=>registerHeaders(db,['个人'],'e1')).toThrow('ADMIN')
  expect(()=>db.exec('DELETE FROM system_field_registry')).toThrow('retained')
})

test('T03: 公众订单号唯一，流水号可重复，脱敏订单号不能归单',()=>{
  expect(identify('0001')).toEqual({kind:'ORDER',key:'0001'})
  for(const v of [null,'***A','＊＊','',' A',1])expect(identify(v).kind).toBe('UNRESOLVED')
  transaction(db,()=>{newOrder('one','A');newOrder('two','A')})
  expect(()=>transaction(db,()=>newOrder('three','B','DEMO-one'))).toThrow('duplicate public order number')
  expect(()=>db.exec("UPDATE work_orders SET order_no='DEMO-one' WHERE work_order_id='two'")).toThrow('duplicate public order number')
  expect(scalar("SELECT COUNT(*) FROM work_orders WHERE serial_no='A'")).toBe(2)
  batch()
  for(const i of [2,3]){
    db.prepare(`INSERT INTO work_order_import_rows(row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,classification)
      VALUES(?,'b','在途单',?,'["***A"]','{"serial_no":"***A"}','["serial_no"]','[]','INVALID')`).run('r'+i,i)
  }
  expect(scalar("SELECT count(*) FROM work_order_import_rows WHERE target_id IS NULL")).toBe(2)
  expect(()=>db.exec("INSERT INTO work_order_stages(stage_record_id,work_order_id,batch_id,row_id,source_times,imported_at) VALUES('s','one','b','r2','[]','now')")).toThrow('FOREIGN KEY')
  expect(()=>db.exec("DELETE FROM work_order_import_rows")).toThrow('retain')
})

test('W1: one order retains three observations even with identical content',()=>{
  transaction(db,()=>{
    newOrder()
    batch()
    for (const i of [2,3,4]) {
      const name=i===2?'环节甲':'环节乙'
      db.prepare(`INSERT INTO work_order_import_rows(row_id,batch_id,sheet,row_number,raw_cells,fields_json,present_fields,source_times,classification,target_id)
        VALUES(?,'b','在途单',?,?,?,'["stage_name"]','[]','STAGE_ROW','wo')`).run('r'+i,i,JSON.stringify([name]),JSON.stringify({stage_name:name}))
      db.prepare(`INSERT INTO work_order_stages(stage_record_id,work_order_id,batch_id,row_id,stage_name,source_times,imported_at)
        VALUES(?,'wo','b',?,?,'[]',?)`).run('s'+i,'r'+i,name,t1)
    }
  })
  expect(scalar('SELECT count(*) FROM work_order_stages')).toBe(3)
  const snapshot=workspaceOverview(db,Date.parse(t2))
  expect(snapshot).toMatchObject({total:1,employee_count:1,by_stage:[
    {stage_name:'环节乙',order_count:1,record_count:2},{stage_name:'环节甲',order_count:1,record_count:1}
  ]})
  expect(snapshot.by_stage.reduce((n,s)=>n+s.record_count,0)).toBe(3)
  expect(scalar("SELECT count(DISTINCT work_order_id) FROM work_order_stages WHERE stage_name='环节乙'")).toBe(1)
  expect(()=>db.exec("UPDATE work_order_stages SET stage_name='x'")).toThrow('immutable')
  expect(scalar('SELECT count(*) FROM admin_accounts')).toBe(1)
})

test('W1: workspace groups raw values, distinct districts and currently responsible employees without mutating data',()=>{
  transaction(db,()=>{
    newOrder('a','101')
    newOrder('b','101')
    newOrder('c','102')
    db.exec(`UPDATE work_orders SET district='示例区',status_code='Y' WHERE work_order_id IN ('a','b');
      UPDATE work_orders SET district='示例区县',status_code='X' WHERE work_order_id='c'`)
  })
  const before=scalar('SELECT total_changes()')
  const data=workspaceOverview(db,Date.parse(t2))
  expect(data).toMatchObject({
    total:3,employee_count:1,district_count:2,pending_reminders:null,last_imported_at:null,
    by_district:[{value:'示例区',count:2},{value:'示例区县',count:1}],
    by_status:[{value:'Y',count:2},{value:'X',count:1}],
    by_employee_id:[{value:'e1',count:3}]
  })
  expect(scalar('SELECT total_changes()')).toBe(before)
})

test('W1: one current assignee is mandatory. Closing the old record and inserting its successor is atomic',()=>{
  expect(()=>transaction(db,()=>db.exec(`INSERT INTO work_orders(work_order_id,origin,current_assignment_id,first_seen_at)
    VALUES('bad','MANUAL','absent','now')`))).toThrow()
  transaction(db,()=>newOrder())
  const close=()=>db.prepare("UPDATE work_order_assignments SET ended_at=? WHERE assignment_id='wo-assign'").run(t2)
  const assign=()=>db.prepare(`INSERT INTO work_order_assignments(assignment_id,work_order_id,employee_id,owner_no,owner_name,basis,operator_id,recorded_at)
    VALUES('second','wo','e2','002','示例乙','EXCEL','admin',?)`).run(t2)
  expect(()=>transaction(db,assign)).toThrow()
  expect(()=>transaction(db,close)).toThrow()
  expect(scalar('SELECT COUNT(*) FROM work_order_assignments WHERE active=1')).toBe(1)
  transaction(db,()=>{
    close()
    assign()
    db.exec("UPDATE work_orders SET current_assignment_id='second',version=version+1 WHERE work_order_id='wo'")
  })
  expect(scalar('SELECT count(*) FROM work_order_assignments')).toBe(2)
  expect(scalar('SELECT owner_no FROM work_order_assignments WHERE active=1')).toBe('002')
  expect(()=>db.exec("UPDATE work_order_assignments SET owner_name='x' WHERE active=0")).toThrow()
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
})

test('W1: responsibility can exist without DingTalk, simulated records cannot claim delivery',()=>{
  transaction(db,()=>newOrder())
  expect(scalar('SELECT COUNT(*) FROM employee_ding_identities')).toBe(0)
  const log=db.prepare(`INSERT INTO ding_notifications
    (notification_id,group_id,work_order_id,assignment_id,employee_id,recipient_no,recipient_name,
     message,operator_id,mode,status,confirmed_at,receipt_id)
    VALUES(?, 'test','wo','wo-assign','e1','001','示例甲','synthetic','admin','MOCK',?,?,?)`)
  log.run('n1','SIMULATED',t1,null)
  expect(()=>log.run('n2','DELIVERED',t1,null)).toThrow('CHECK')
  expect(()=>log.run('n3','SIMULATED',t1,'fake')).toThrow('CHECK')
})

test('W1: field history is append-only and keeps the earlier assignment snapshot',()=>{
  transaction(db,()=>newOrder())
  db.exec(`INSERT INTO work_order_change_logs
    (change_id,work_order_id,version,object_type,field,before_value,after_value,observed_at,source,operator_id)
    VALUES('c1','wo',1,'ASSIGNMENT','owner_no',NULL,'001','2026-12-01','EXCEL','admin')`)
  expect(()=>db.exec("UPDATE work_order_change_logs SET after_value='new'")).toThrow('append-only')
  expect(()=>db.exec("DELETE FROM work_order_change_logs")).toThrow('append-only')
  expect(scalar('SELECT after_value FROM work_order_change_logs')).toBe('001')
})

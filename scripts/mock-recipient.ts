import {createHash} from 'node:crypto'
import {transaction,type Db} from '../apps/api/src/db/database.js'

// Configures only the original offline fixtures. A replacement mapping gets a new ID and
// never inherits this test destination. No user profile or usable address is retained.
export function setMockRecipient(db:Db,userId:string){
  if(!/^\d{8,64}$/.test(userId))throw Error('请提供完整测试 UserID，含前导零。')
  const key=createHash('sha256').update(userId).digest('hex')
  const hint='****'+userId.slice(-4)
  return transaction(db,()=>{
    const rows=db.prepare(`SELECT DISTINCT i.mapping_id,NULL AS bulk_batch_id
      FROM employee_ding_identities i JOIN employees e USING(employee_id)
      JOIN work_order_assignments a USING(employee_id) JOIN work_order_import_batches b ON a.batch_id=b.batch_id
      WHERE b.dataset='LOCAL-SYNTHETIC' AND i.ended_at IS NULL AND i.version=1
        AND i.mapping_id='local-map-'||e.employee_id AND e.employee_id LIKE 'virtual-employee-%'
        AND i.ding_user_id='MOCK-'||e.employee_no
      UNION
      SELECT DISTINCT i.mapping_id,b.batch_id
      FROM employee_ding_identities i JOIN employees e USING(employee_id)
      JOIN identity_details d USING(mapping_id)
      JOIN order_file_batches b ON b.request_key='LOCAL-SYNTHETIC-BULK-V1' AND b.category='BULK'
      JOIN bulk_order_records r ON r.batch_id=b.batch_id
      WHERE i.ended_at IS NULL AND i.version=1 AND d.remark='本机虚拟大宗员工'
        AND i.ding_user_id='MOCK-'||e.employee_no AND json_extract(r.fields_json,'$.order_source')='本机虚拟工单'
        AND ((r.current_handler_no=e.employee_no AND json_extract(r.fields_json,'$.current_handler_name')=e.name)
          OR json_extract(r.fields_json,'$.acceptor_no')=e.employee_no
          OR json_extract(r.fields_json,'$.account_manager')=e.name)`).all()
    if(!rows.length)throw Error('没有可配置的本机虚拟员工。')
    const save=db.prepare(`INSERT INTO mock_test_routes(mapping_id,bulk_batch_id,recipient_key,hint)
      VALUES(?,?,?,?) ON CONFLICT(mapping_id) DO UPDATE SET recipient_key=excluded.recipient_key,hint=excluded.hint`)
    for(const r of rows)save.run(r.mapping_id,r.bulk_batch_id,key,hint)
    const bulk=rows.filter(r=>r.bulk_batch_id).length
    return {single:rows.length-bulk,bulk,hint}
  })
}

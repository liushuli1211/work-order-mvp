-- Optional spreadsheet fields belong to a particular version, never to an order.
CREATE TABLE identity_details (
  mapping_id TEXT PRIMARY KEY REFERENCES employee_ding_identities,
  district TEXT NOT NULL DEFAULT '', remark TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE INDEX identity_employee_versions ON employee_ding_identities(employee_id,version);
CREATE INDEX active_identity_lookup ON employee_ding_identities(ding_user_id) WHERE ended_at IS NULL;

CREATE TABLE identity_closures (
  mapping_id TEXT PRIMARY KEY REFERENCES employee_ding_identities,
  operator_id TEXT NOT NULL REFERENCES admin_accounts,
  reason TEXT NOT NULL CHECK(reason IN ('REPLACED','DELETED'))
) STRICT;
CREATE TABLE identity_receipts (
  admin_id TEXT NOT NULL REFERENCES admin_accounts, request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL, response_json TEXT NOT NULL CHECK(json_valid(response_json)),
  created_at TEXT NOT NULL, PRIMARY KEY(admin_id,request_key)
) STRICT;
CREATE TRIGGER protect_identity BEFORE DELETE ON employee_ding_identities
BEGIN SELECT RAISE(ABORT,'retain identity history'); END;
CREATE TRIGGER end_identity_once BEFORE UPDATE ON employee_ding_identities
WHEN OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR
  (NEW.mapping_id,NEW.employee_id,NEW.enterprise_id,NEW.ding_user_id,NEW.verified,NEW.version,NEW.started_at,NEW.operator_id)
  IS NOT (OLD.mapping_id,OLD.employee_id,OLD.enterprise_id,OLD.ding_user_id,OLD.verified,OLD.version,OLD.started_at,OLD.operator_id)
BEGIN SELECT RAISE(ABORT,'close an immutable identity only once'); END;

-- Keep MOCK routing evidence separate from real delivery/receipt fields.
CREATE TABLE mock_notification_routes (
  notification_id TEXT PRIMARY KEY REFERENCES ding_notifications,
  mapping_id TEXT NOT NULL REFERENCES employee_ding_identities
) STRICT;
CREATE TRIGGER check_mock_route BEFORE INSERT ON mock_notification_routes
WHEN NOT EXISTS (SELECT 1 FROM ding_notifications n JOIN employee_ding_identities d ON d.employee_id=n.employee_id
  WHERE n.notification_id=NEW.notification_id AND n.mode='MOCK' AND d.mapping_id=NEW.mapping_id AND d.ended_at IS NULL)
BEGIN SELECT RAISE(ABORT,'invalid simulated route'); END;

-- Upgrade only the 16 local demo profiles, once. Never repopulate a retired mapping.
INSERT INTO employee_ding_identities(mapping_id,employee_id,enterprise_id,ding_user_id,verified,version,started_at,operator_id)
SELECT 'local-map-'||e.employee_id,e.employee_id,'LOCAL-MOCK','MOCK-'||e.employee_no,0,1,
       strftime('%Y-%m-%dT%H:%M:%fZ','now'),min(b.operator_id)
FROM employees e JOIN work_order_assignments a ON e.employee_id=a.employee_id
JOIN work_order_import_batches b ON b.batch_id=a.batch_id
WHERE b.dataset='LOCAL-SYNTHETIC' AND e.employee_no BETWEEN '009001' AND '009016'
  AND e.employee_no=printf('%06d',CAST(e.employee_no AS INTEGER))
  AND e.employee_id='virtual-employee-'||(CAST(e.employee_no AS INTEGER)-9001)
  AND NOT EXISTS (SELECT 1 FROM employee_ding_identities i
    WHERE i.employee_id=e.employee_id OR (i.ended_at IS NULL AND i.ding_user_id='MOCK-'||e.employee_no))
GROUP BY e.employee_id;

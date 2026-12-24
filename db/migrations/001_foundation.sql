-- W1 · 只有 ADMIN 是登录主体。员工表不保存任何登录凭据。
CREATE TABLE admin_accounts (
  admin_id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL DEFAULT 'ADMIN' CHECK(role='ADMIN'),
  password_hash TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
  admin_id TEXT NOT NULL REFERENCES admin_accounts,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
  revoked_at INTEGER
) STRICT;
CREATE INDEX session_expiry ON admin_sessions(expires_at);

CREATE TABLE auth_events (
  event_id INTEGER PRIMARY KEY, admin_id TEXT REFERENCES admin_accounts,
  event TEXT NOT NULL CHECK(event IN('CREATED','RESET','LOGIN','DENIED','LOGOUT')),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE registry_versions (
  version INTEGER PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  operator_id TEXT REFERENCES admin_accounts, reason TEXT NOT NULL
) STRICT;
CREATE TABLE system_field_registry (
  version INTEGER NOT NULL REFERENCES registry_versions,
  ordinal INTEGER NOT NULL CHECK(ordinal>0),
  header TEXT NOT NULL CHECK(length(trim(header))>0),
  logical_name TEXT NOT NULL, layer TEXT NOT NULL CHECK(layer IN('ORIGINAL','SYSTEM','EXTENSION')),
  state TEXT NOT NULL CHECK(state IN('ACTIVE','PENDING')),
  data_type TEXT NOT NULL,
  blank_policy TEXT NOT NULL CHECK(blank_policy IN('UNCONFIRMED','KEEP','CLEAR')),
  aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_type(aliases)='array'),
  PRIMARY KEY(version,logical_name), UNIQUE(version,header), UNIQUE(version,ordinal)
) STRICT;
CREATE TRIGGER registry_readonly BEFORE UPDATE ON system_field_registry
BEGIN SELECT RAISE(ABORT,'use a new registry version'); END;
CREATE TRIGGER registry_keep BEFORE DELETE ON system_field_registry
BEGIN SELECT RAISE(ABORT,'registry versions are retained'); END;

CREATE TABLE employees (
  employee_id TEXT PRIMARY KEY,
  employee_no TEXT NOT NULL UNIQUE CHECK(length(trim(employee_no))>0),
  name TEXT NOT NULL CHECK(length(trim(name))>0),
  UNIQUE(employee_id,employee_no)
) STRICT;
CREATE TABLE employee_ding_identities (
  mapping_id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees,
  enterprise_id TEXT NOT NULL, ding_user_id TEXT NOT NULL, verified INTEGER NOT NULL CHECK(verified IN(0,1)),
  version INTEGER NOT NULL CHECK(version>0), started_at TEXT NOT NULL, ended_at TEXT,
  operator_id TEXT NOT NULL REFERENCES admin_accounts,
  UNIQUE(enterprise_id,employee_id,version), UNIQUE(mapping_id,employee_id,version)
) STRICT;
CREATE UNIQUE INDEX current_mapping ON employee_ding_identities(enterprise_id,employee_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX current_recipient ON employee_ding_identities(enterprise_id,ding_user_id) WHERE ended_at IS NULL;

CREATE TABLE work_order_import_batches (
  batch_id TEXT PRIMARY KEY, batch_no TEXT NOT NULL UNIQUE, dataset TEXT NOT NULL,
  file_name TEXT NOT NULL, storage_key TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  rule_version INTEGER NOT NULL REFERENCES registry_versions, preview_version TEXT, source_sequence TEXT,
  operator_id TEXT NOT NULL REFERENCES admin_accounts, created_at TEXT NOT NULL, committed_at TEXT,
  status TEXT NOT NULL CHECK(status IN('RECEIVED','PREVIEWING','READY','BLOCKED','STALE','COMMITTING','COMMITTED','FAILED')),
  counts_json TEXT CHECK(counts_json IS NULL OR json_valid(counts_json)),
  issues_json TEXT NOT NULL DEFAULT '[]' CHECK(json_type(issues_json)='array'),
  receipt_id TEXT UNIQUE, corrects_batch_id TEXT REFERENCES work_order_import_batches,
  UNIQUE(dataset,sha256),
  CHECK(status <> 'COMMITTED' OR (committed_at IS NOT NULL AND receipt_id IS NOT NULL AND counts_json IS NOT NULL))
) STRICT;

-- 复合延迟外键要求提交时 current_assignment_id 必须指向同一工单的有效分配。
CREATE TABLE work_orders (
  work_order_id TEXT PRIMARY KEY, origin TEXT NOT NULL CHECK(origin IN('EXCEL','MANUAL')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  current_assignment_id TEXT NOT NULL,
  required_active INTEGER NOT NULL DEFAULT 1 CHECK(required_active=1),
  first_seen_at TEXT NOT NULL, last_changed_at TEXT, batch_id TEXT REFERENCES work_order_import_batches,
  tracking_state TEXT, serial_no TEXT, order_no TEXT, business_type TEXT, order_raw TEXT, telecom_type TEXT,
  fee_raw TEXT, status_code TEXT, status_text TEXT, accepted_at TEXT, period_ym TEXT,
  created_at_source TEXT, district TEXT, work_order_type TEXT, stage_name TEXT,
  channel_code TEXT, channel_name TEXT, channel_dept TEXT, channel_grid TEXT,
  ambiguous_fields TEXT NOT NULL DEFAULT '[]' CHECK(json_type(ambiguous_fields)='array'),
  CHECK(period_ym IS NULL OR (period_ym GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]' AND substr(period_ym,5) BETWEEN '01' AND '12')),
  FOREIGN KEY(work_order_id,current_assignment_id,required_active)
    REFERENCES work_order_assignments(work_order_id,assignment_id,active) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE INDEX serial_lookup ON work_orders(serial_no);
CREATE INDEX order_lookup ON work_orders(order_no);
CREATE INDEX district_status ON work_orders(district,status_code);

CREATE TABLE work_order_import_rows (
  row_id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES work_order_import_batches,
  sheet TEXT NOT NULL, row_number INTEGER NOT NULL CHECK(row_number>0),
  raw_cells TEXT NOT NULL CHECK(json_type(raw_cells)='array'),
  fields_json TEXT NOT NULL CHECK(json_type(fields_json)='object'),
  present_fields TEXT NOT NULL CHECK(json_type(present_fields)='array'),
  source_times TEXT NOT NULL CHECK(json_type(source_times)='array'),
  extensions TEXT NOT NULL DEFAULT '[]' CHECK(json_type(extensions)='array'),
  classification TEXT NOT NULL CHECK(classification IN('STAGE_ROW','INVALID')),
  order_action TEXT CHECK(order_action IN('NEW','CHANGED','UNCHANGED')),
  target_id TEXT REFERENCES work_orders, target_version INTEGER,
  possible_repeat INTEGER NOT NULL DEFAULT 0 CHECK(possible_repeat IN (0,1)),
  issues_json TEXT NOT NULL DEFAULT '[]' CHECK(json_type(issues_json)='array'),
  UNIQUE(batch_id,sheet,row_number), UNIQUE(batch_id,row_id), UNIQUE(batch_id,row_id,target_id,classification)
) STRICT;
CREATE TRIGGER keep_source BEFORE UPDATE OF row_id,batch_id,sheet,row_number,raw_cells ON work_order_import_rows
BEGIN SELECT RAISE(ABORT,'immutable source'); END;
CREATE TRIGGER retain_source BEFORE DELETE ON work_order_import_rows
BEGIN SELECT RAISE(ABORT,'retain import rows'); END;

-- 不以流水号、环节、时间或内容判重。每条观测都能回查源批次与单元格。
CREATE TABLE work_order_stages (
  stage_record_id TEXT PRIMARY KEY, work_order_id TEXT NOT NULL REFERENCES work_orders,
  batch_id TEXT NOT NULL, row_id TEXT NOT NULL,
  valid_row TEXT NOT NULL DEFAULT 'STAGE_ROW' CHECK(valid_row='STAGE_ROW'),
  stage_name TEXT, status_code TEXT, status_text TEXT,
  accepted_at TEXT, created_at_source TEXT, source_times TEXT NOT NULL CHECK(json_type(source_times)='array'),
  extensions TEXT NOT NULL DEFAULT '[]' CHECK(json_type(extensions)='array'), imported_at TEXT NOT NULL,
  FOREIGN KEY(batch_id,row_id,work_order_id,valid_row)
    REFERENCES work_order_import_rows(batch_id,row_id,target_id,classification)
) STRICT;
CREATE INDEX stage_source ON work_order_stages(work_order_id,batch_id,row_id);
CREATE INDEX stage_lookup ON work_order_stages(stage_name,work_order_id);
CREATE TRIGGER keep_stage BEFORE DELETE ON work_order_stages
BEGIN SELECT RAISE(ABORT,'retain stage history'); END;
CREATE TRIGGER freeze_stage BEFORE UPDATE ON work_order_stages
BEGIN SELECT RAISE(ABORT,'immutable stage observation'); END;

CREATE TABLE work_order_assignments (
  assignment_id TEXT PRIMARY KEY, work_order_id TEXT NOT NULL REFERENCES work_orders,
  employee_id TEXT NOT NULL, owner_no TEXT NOT NULL, owner_name TEXT NOT NULL CHECK(length(trim(owner_name))>0),
  basis TEXT NOT NULL CHECK(basis IN('EXCEL','MANUAL')),
  batch_id TEXT REFERENCES work_order_import_batches,
  row_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_type(row_ids)='array'),
  operator_id TEXT NOT NULL REFERENCES admin_accounts, assigned_at TEXT,
  recorded_at TEXT NOT NULL, ended_at TEXT CHECK(ended_at IS NULL OR ended_at>=recorded_at),
  active INTEGER GENERATED ALWAYS AS (ended_at IS NULL) STORED,
  FOREIGN KEY(employee_id,owner_no) REFERENCES employees(employee_id,employee_no),
  UNIQUE(work_order_id,assignment_id,active),
  UNIQUE(work_order_id,assignment_id,employee_id)
) STRICT;
CREATE UNIQUE INDEX single_active ON work_order_assignments(work_order_id) WHERE ended_at IS NULL;
CREATE INDEX employee_current ON work_order_assignments(employee_id,active);
CREATE TRIGGER prevent_overlap BEFORE INSERT ON work_order_assignments WHEN EXISTS (
  SELECT 1 FROM work_order_assignments a WHERE a.work_order_id=NEW.work_order_id
    AND (NEW.ended_at IS NULL OR a.recorded_at<NEW.ended_at)
    AND (a.ended_at IS NULL OR NEW.recorded_at<a.ended_at)
) BEGIN SELECT RAISE(ABORT,'overlapping assignment'); END;
CREATE TRIGGER retain_assignment BEFORE DELETE ON work_order_assignments
BEGIN SELECT RAISE(ABORT,'retain assignment history'); END;
CREATE TRIGGER end_once BEFORE UPDATE ON work_order_assignments
WHEN OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR
 (NEW.assignment_id, NEW.work_order_id, NEW.employee_id, NEW.owner_no, NEW.owner_name,
  NEW.basis, NEW.recorded_at, NEW.assigned_at, NEW.operator_id, NEW.batch_id, NEW.row_ids)
 IS NOT (OLD.assignment_id, OLD.work_order_id, OLD.employee_id, OLD.owner_no, OLD.owner_name,
  OLD.basis, OLD.recorded_at, OLD.assigned_at, OLD.operator_id, OLD.batch_id, OLD.row_ids)
BEGIN SELECT RAISE(ABORT,'only closing an active assignment is allowed'); END;

CREATE TABLE work_order_change_logs (
  change_id TEXT PRIMARY KEY, work_order_id TEXT NOT NULL REFERENCES work_orders,
  version INTEGER NOT NULL, object_type TEXT NOT NULL CHECK(object_type IN('ORDER','ASSIGNMENT','STAGE')),
  stage_record_id TEXT REFERENCES work_order_stages, field TEXT NOT NULL,
  before_value TEXT, after_value TEXT, observed_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN('EXCEL','MANUAL')), operator_id TEXT NOT NULL REFERENCES admin_accounts,
  batch_id TEXT REFERENCES work_order_import_batches, row_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_type(row_ids)='array')
) STRICT;
CREATE INDEX history ON work_order_change_logs(work_order_id,version);
CREATE TRIGGER keep_change BEFORE UPDATE ON work_order_change_logs
BEGIN SELECT RAISE(ABORT,'append-only history'); END;
CREATE TRIGGER retain_change BEFORE DELETE ON work_order_change_logs
BEGIN SELECT RAISE(ABORT,'append-only history'); END;

CREATE TABLE manual_work_order_notes (
  note_id TEXT PRIMARY KEY, work_order_id TEXT NOT NULL REFERENCES work_orders,
  note TEXT NOT NULL, operator_id TEXT NOT NULL REFERENCES admin_accounts, recorded_at TEXT NOT NULL
) STRICT;
CREATE TABLE ding_notifications (
  notification_id TEXT PRIMARY KEY, group_id TEXT NOT NULL, work_order_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL, employee_id TEXT NOT NULL, recipient_no TEXT NOT NULL, recipient_name TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'DINGTALK_PERSONAL' CHECK(channel='DINGTALK_PERSONAL'),
  mapping_id TEXT, mapping_version INTEGER, message TEXT NOT NULL, operator_id TEXT NOT NULL REFERENCES admin_accounts,
  mode TEXT NOT NULL, status TEXT NOT NULL, confirmed_at TEXT NOT NULL, attempted_at TEXT,
  receipt_id TEXT, error_code TEXT, retry_of TEXT REFERENCES ding_notifications,
  FOREIGN KEY(work_order_id,assignment_id,employee_id) REFERENCES work_order_assignments(work_order_id,assignment_id,employee_id),
  FOREIGN KEY(mapping_id,employee_id,mapping_version) REFERENCES employee_ding_identities(mapping_id,employee_id,version),
  CHECK((mode='MOCK' AND status IN ('SIMULATED','SIMULATION_FAILED')
    AND receipt_id IS NULL AND mapping_id IS NULL AND mapping_version IS NULL) OR
    (mode='REAL' AND status IN ('QUEUED','ACCEPTED','DELIVERED','FAILED','UNKNOWN')
    AND mapping_id IS NOT NULL AND mapping_version IS NOT NULL AND (status!='DELIVERED' OR receipt_id IS NOT NULL)))
) STRICT;

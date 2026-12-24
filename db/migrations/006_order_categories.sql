-- A bulk source row does not have the personal order's confirmed key, stage or owner invariants.
-- Keep the original registry and all historical foreign keys unchanged. Versions start at 1 in each category.
CREATE TABLE bulk_registry_versions (
  version INTEGER PRIMARY KEY CHECK(version>0), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  operator_id TEXT REFERENCES admin_accounts, reason TEXT NOT NULL
) STRICT;
CREATE TABLE bulk_field_registry (
  version INTEGER NOT NULL REFERENCES bulk_registry_versions,
  ordinal INTEGER NOT NULL CHECK(ordinal>0),
  header TEXT NOT NULL CHECK(length(trim(header))>0),
  logical_name TEXT NOT NULL, layer TEXT NOT NULL CHECK(layer IN('ORIGINAL','SYSTEM','EXTENSION')),
  state TEXT NOT NULL CHECK(state IN('ACTIVE','PENDING')),
  data_type TEXT NOT NULL,
  blank_policy TEXT NOT NULL CHECK(blank_policy IN('UNCONFIRMED','KEEP','CLEAR')),
  aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_type(aliases)='array'),
  PRIMARY KEY(version,logical_name), UNIQUE(version,header), UNIQUE(version,ordinal)
) STRICT;
CREATE TRIGGER bulk_registry_readonly BEFORE UPDATE ON bulk_field_registry
BEGIN SELECT RAISE(ABORT,'use a new bulk registry version'); END;
CREATE TRIGGER bulk_registry_keep BEFORE DELETE ON bulk_field_registry
BEGIN SELECT RAISE(ABORT,'bulk registry versions are retained'); END;

INSERT INTO bulk_registry_versions(version,reason) VALUES(1,'大宗工单首批原始字段');
INSERT INTO bulk_field_registry(version,ordinal,header,logical_name,layer,state,data_type,blank_policy) VALUES
  (1,1,'订单号','order_no','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,2,'订单类型','order_type','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,3,'订单来源','order_source','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,4,'订单状态','order_status','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,5,'业务号码','service_no','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,6,'操作类型','operation_type','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,7,'订单环节','order_stage','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,8,'商品名称','product_name','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,9,'客户名称','customer_name','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,10,'客户经理','customer_manager','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,11,'客户经理电话','manager_phone','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,12,'责任客户经理','account_manager','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,13,'责任客户经理电话','account_manager_phone','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,14,'发起方归属','initiator_affiliation','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,15,'受理部门','accepting_department','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,16,'受理工号','acceptor_no','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,17,'开始时间','start_time_raw','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,18,'完成时间','finish_time_raw','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,19,'是否跨月','cross_month_raw','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,20,'当前处理人工号','current_handler_no','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,21,'当前处理人姓名','current_handler_name','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED'),
  (1,22,'用户归属地','user_location','ORIGINAL','ACTIVE','TEXT','UNCONFIRMED');

-- One immutable receipt per confirmed file. The category is part of file identity.
CREATE TABLE order_file_batches (
  batch_id TEXT PRIMARY KEY, category TEXT NOT NULL CHECK(category IN ('SINGLE','BULK')),
  file_hash TEXT NOT NULL, file_name TEXT NOT NULL, sheet TEXT NOT NULL, headers_json TEXT NOT NULL CHECK(json_type(headers_json)='array'),
  registry_version INTEGER NOT NULL, operator_id TEXT NOT NULL REFERENCES admin_accounts, committed_at TEXT NOT NULL,
  row_count INTEGER NOT NULL, group_count INTEGER NOT NULL, request_key TEXT NOT NULL, preview_id TEXT NOT NULL UNIQUE,
  UNIQUE(category,file_hash), UNIQUE(operator_id,request_key)
) STRICT;
CREATE TRIGGER retain_file_receipt BEFORE DELETE ON order_file_batches
BEGIN SELECT RAISE(ABORT,'retain import history'); END;
CREATE TRIGGER keep_file_receipt BEFORE UPDATE ON order_file_batches
BEGIN SELECT RAISE(ABORT,'immutable import history'); END;

-- Internal IDs identify retained rows only. No uniqueness assumptions on source values.
CREATE TABLE bulk_order_records (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id TEXT NOT NULL UNIQUE CHECK(record_id GLOB 'bulk-*'),
  registry_version INTEGER NOT NULL REFERENCES bulk_registry_versions,
  origin TEXT NOT NULL CHECK(origin IN ('MANUAL','EXCEL')),
  group_id TEXT NOT NULL, batch_id TEXT REFERENCES order_file_batches, row_number INTEGER,
  raw_cells TEXT CHECK(raw_cells IS NULL OR (json_type(raw_cells)='object'
    AND json_type(raw_cells,'$.values') IS 'array' AND json_type(raw_cells,'$.formats') IS 'array'
    AND json_array_length(raw_cells,'$.values')=json_array_length(raw_cells,'$.formats'))),
  operator_id TEXT NOT NULL REFERENCES admin_accounts, recorded_at TEXT NOT NULL,
  -- Retain the field names as submitted for this registry version. Projections have no business meaning.
  fields_json TEXT NOT NULL CHECK(json_type(fields_json)='object'),
  accepting_department TEXT GENERATED ALWAYS AS (json_extract(fields_json,'$.accepting_department')) VIRTUAL,
  user_location TEXT GENERATED ALWAYS AS (json_extract(fields_json,'$.user_location')) VIRTUAL,
  current_handler_no TEXT GENERATED ALWAYS AS (json_extract(fields_json,'$.current_handler_no')) VIRTUAL,
  cross_month_raw TEXT GENERATED ALWAYS AS (json_extract(fields_json,'$.cross_month_raw')) VIRTUAL,
  request_key TEXT, request_hash TEXT,
  CHECK((origin='MANUAL' AND request_key IS NOT NULL AND request_hash IS NOT NULL AND batch_id IS NULL) OR
    (origin='EXCEL' AND batch_id IS NOT NULL AND row_number IS NOT NULL AND raw_cells IS NOT NULL)),
  UNIQUE(batch_id,row_number),
  UNIQUE(operator_id,request_key)
) STRICT;
CREATE INDEX bulk_group ON bulk_order_records(group_id);
CREATE INDEX bulk_order_no ON bulk_order_records(json_extract(fields_json,'$.order_no'));
CREATE INDEX bulk_department ON bulk_order_records(accepting_department,seq);
CREATE INDEX bulk_location ON bulk_order_records(user_location,seq);
CREATE INDEX bulk_handler ON bulk_order_records(current_handler_no,seq);
CREATE TRIGGER keep_bulk_record BEFORE DELETE ON bulk_order_records
BEGIN SELECT RAISE(ABORT,'retain bulk source records'); END;
CREATE TRIGGER immutable_bulk_record BEFORE UPDATE ON bulk_order_records
BEGIN SELECT RAISE(ABORT,'retain bulk source records'); END;

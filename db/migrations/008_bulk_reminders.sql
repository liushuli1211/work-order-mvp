-- A bulk reminder links immutable source records directly. It creates no public orders or assignments.
CREATE TABLE bulk_reminder_batches (
  batch_id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL REFERENCES admin_accounts,
  recipient_role TEXT NOT NULL CHECK(recipient_role IN ('HANDLER','ACCEPTOR','ACCOUNT_MANAGER')),
  request_key TEXT NOT NULL, request_hash TEXT NOT NULL, preview_id TEXT NOT NULL UNIQUE,
  confirmed_at TEXT NOT NULL, message TEXT NOT NULL CHECK(length(trim(message))>0),
  UNIQUE(operator_id,request_key)
) STRICT;

CREATE TABLE bulk_reminder_messages (
  message_id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES bulk_reminder_batches,
  employee_id TEXT NOT NULL, recipient_no TEXT NOT NULL, recipient_name TEXT NOT NULL,
  mapping_id TEXT NOT NULL, mapping_version INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'MOCK' CHECK(mode='MOCK'),
  status TEXT NOT NULL DEFAULT 'SIMULATED' CHECK(status='SIMULATED'),
  FOREIGN KEY(employee_id,recipient_no) REFERENCES employees(employee_id,employee_no),
  FOREIGN KEY(mapping_id,employee_id,mapping_version) REFERENCES employee_ding_identities(mapping_id,employee_id,version),
  UNIQUE(batch_id,employee_id)
) STRICT;
CREATE TRIGGER check_bulk_mock_route BEFORE INSERT ON bulk_reminder_messages
WHEN NOT EXISTS (SELECT 1 FROM employee_ding_identities i WHERE i.mapping_id=NEW.mapping_id
  AND i.employee_id=NEW.employee_id AND i.version=NEW.mapping_version AND i.ended_at IS NULL)
BEGIN SELECT RAISE(ABORT,'invalid bulk mock route'); END;
CREATE TABLE bulk_reminder_orders (
  message_id TEXT NOT NULL REFERENCES bulk_reminder_messages,
  record_id TEXT NOT NULL REFERENCES bulk_order_records(record_id),
  order_no TEXT NOT NULL CHECK(length(trim(order_no))>0),
  PRIMARY KEY(message_id,order_no)
) STRICT;
CREATE INDEX bulk_reminder_lookup ON bulk_reminder_orders(order_no,message_id);
CREATE INDEX bulk_reminder_history ON bulk_reminder_batches(confirmed_at DESC);

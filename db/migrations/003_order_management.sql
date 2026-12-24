-- 本地单库按管理员、操作和请求键保存人工补录的首次回执。
CREATE TABLE manual_order_receipts (
  admin_id TEXT NOT NULL REFERENCES admin_accounts, request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL, order_id TEXT NOT NULL UNIQUE REFERENCES work_orders,
  response_json TEXT NOT NULL CHECK(json_valid(response_json)),
  PRIMARY KEY(admin_id, request_key)
) STRICT;
CREATE INDEX order_notes ON manual_work_order_notes(work_order_id,recorded_at);
CREATE INDEX order_notifications ON ding_notifications(work_order_id,confirmed_at);
CREATE INDEX order_accept ON work_order_stages(work_order_id,accepted_at,created_at_source);

-- 回滚时版本也回滚。列表、环节、汇总共用同一数据版本，避免翻页时悄悄跨版本。
CREATE TABLE order_revision (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL
) STRICT;
INSERT INTO order_revision VALUES (1,0);
CREATE TRIGGER rev_work_orders_insert AFTER INSERT ON work_orders
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_work_orders_update AFTER UPDATE ON work_orders
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_work_order_stages_insert AFTER INSERT ON work_order_stages
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_work_order_change_logs_insert AFTER INSERT ON work_order_change_logs
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_work_order_import_batches_update AFTER UPDATE ON work_order_import_batches WHEN NEW.status='COMMITTED'
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_work_order_import_batches_insert AFTER INSERT ON work_order_import_batches WHEN NEW.status='COMMITTED'
BEGIN UPDATE order_revision SET revision=revision+1; END;
CREATE TRIGGER rev_manual_work_order_notes_insert AFTER INSERT ON manual_work_order_notes
BEGIN UPDATE order_revision SET revision=revision+1; END;

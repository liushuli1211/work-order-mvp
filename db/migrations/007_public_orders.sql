-- Historical databases may contain more than one master with the same number.
-- Keep these records intact, reject new collisions, and flag them at import.
CREATE TRIGGER public_order_number_insert BEFORE INSERT ON work_orders
WHEN NEW.order_no IS NOT NULL AND EXISTS (
  SELECT 1 FROM work_orders WHERE order_no=NEW.order_no
)
BEGIN SELECT RAISE(ABORT,'duplicate public order number'); END;
CREATE TRIGGER public_order_number_update BEFORE UPDATE OF order_no ON work_orders
WHEN NEW.order_no IS NOT OLD.order_no AND EXISTS (
  SELECT 1 FROM work_orders WHERE order_no=NEW.order_no
)
BEGIN SELECT RAISE(ABORT,'duplicate public order number'); END;

-- One envelope per employee per confirmed batch. Prior per-order receipts stay readable.
CREATE TABLE mock_reminder_messages (
  group_id TEXT NOT NULL REFERENCES reminder_intents(group_id),
  employee_id TEXT NOT NULL REFERENCES employees(employee_id),
  order_numbers TEXT NOT NULL CHECK(json_type(order_numbers)='array' AND json_array_length(order_numbers)>0),
  order_count INTEGER GENERATED ALWAYS AS (json_array_length(order_numbers)) STORED,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('SIMULATED','SIMULATION_FAILED')),
  PRIMARY KEY(group_id,employee_id)
) STRICT;
CREATE INDEX reminder_message_members ON ding_notifications(group_id,employee_id);

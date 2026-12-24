-- Optional test destinations are attached to exact versions of virtual identities.
-- Only a non-deliverable reference and masked display label are retained.
CREATE TABLE mock_test_routes (
  mapping_id TEXT PRIMARY KEY REFERENCES employee_ding_identities,
  bulk_batch_id TEXT REFERENCES order_file_batches,
  recipient_key TEXT NOT NULL CHECK(length(recipient_key)=64),
  hint TEXT NOT NULL CHECK(length(hint)=8 AND substr(hint,1,4)='****')
) STRICT;
CREATE TRIGGER check_mock_test_mapping BEFORE INSERT ON mock_test_routes
WHEN NOT EXISTS (
  SELECT 1 FROM employee_ding_identities i JOIN employees e USING(employee_id)
  WHERE i.mapping_id=NEW.mapping_id AND i.ended_at IS NULL AND i.enterprise_id='LOCAL-MOCK'
    AND i.verified=0 AND i.ding_user_id='MOCK-'||e.employee_no
)
BEGIN SELECT RAISE(ABORT,'test routes require a virtual mapping'); END;

-- Preserve the confirmed destination independently of later configuration changes.
ALTER TABLE bulk_reminder_messages ADD COLUMN test_recipient TEXT
  CHECK(test_recipient IS NULL OR (length(test_recipient)=8 AND substr(test_recipient,1,4)='****'));

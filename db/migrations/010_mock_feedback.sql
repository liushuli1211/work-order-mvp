-- Acknowledgment belongs to the envelope, not to an order. Never queue historical messages.
CREATE TABLE mock_feedback (
  id INTEGER PRIMARY KEY,
  group_id TEXT, employee_id TEXT,
  message_id TEXT UNIQUE REFERENCES bulk_reminder_messages(message_id),
  created_ms INTEGER NOT NULL,
  received_ms INTEGER,
  next_ms INTEGER,
  UNIQUE(group_id,employee_id),
  FOREIGN KEY(group_id,employee_id) REFERENCES mock_reminder_messages(group_id,employee_id),
  CHECK ((group_id IS NOT NULL AND employee_id IS NOT NULL AND message_id IS NULL) OR
         (group_id IS NULL AND employee_id IS NULL AND message_id IS NOT NULL)),
  CHECK ((received_ms IS NULL) <> (next_ms IS NULL))
) STRICT;
CREATE INDEX mock_pending_feedback ON mock_feedback(next_ms) WHERE next_ms IS NOT NULL;

-- No delivery receipt and no real transport. Each due time is consumed at most once.
CREATE TABLE mock_hourly_reminders (
  feedback_id INTEGER NOT NULL REFERENCES mock_feedback(id),
  due_ms INTEGER NOT NULL, recorded_ms INTEGER NOT NULL CHECK (recorded_ms >= due_ms),
  PRIMARY KEY (feedback_id,due_ms)
) STRICT;

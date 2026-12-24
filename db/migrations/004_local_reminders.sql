-- 仅本机模拟。预览与已确认意图分开，重复请求按登录主体和操作去重。
CREATE TABLE reminder_previews (
  preview_id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admin_accounts,
  request_key TEXT NOT NULL, request_hash TEXT NOT NULL,
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
  preview_version TEXT NOT NULL, expires_at INTEGER NOT NULL,
  UNIQUE(admin_id,request_key), UNIQUE(preview_id,admin_id)
) STRICT;

CREATE TABLE reminder_intents (
  group_id TEXT PRIMARY KEY, preview_id TEXT NOT NULL UNIQUE, admin_id TEXT NOT NULL,
  request_key TEXT NOT NULL, confirmed_at TEXT NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN(0,1)),
  FOREIGN KEY(preview_id,admin_id) REFERENCES reminder_previews(preview_id,admin_id),
  UNIQUE(admin_id,request_key)
) STRICT;
CREATE INDEX notification_groups ON ding_notifications(group_id);
CREATE INDEX notification_history ON ding_notifications(confirmed_at,notification_id);

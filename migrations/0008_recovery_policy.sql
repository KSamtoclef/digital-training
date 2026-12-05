ALTER TABLE checkout_recovery ADD COLUMN policy_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE checkout_recovery ADD COLUMN unsubscribe_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_recovery_token ON checkout_recovery(unsubscribe_token);
CREATE TABLE IF NOT EXISTS email_recovery_optouts (email TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));

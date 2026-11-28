CREATE TABLE IF NOT EXISTS admin_login_attempts (
  identity_hash TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  first_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  locked_until TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_login_locks ON admin_login_attempts(locked_until);
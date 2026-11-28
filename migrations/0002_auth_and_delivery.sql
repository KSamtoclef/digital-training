-- Passwordless login tokens, rate-limited by email and consumed once.
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_tokens_email ON login_tokens(email, created_at);
CREATE INDEX IF NOT EXISTS idx_login_tokens_expiry ON login_tokens(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_purchase_ref ON email_outbox(kind, related_reference) WHERE kind = 'purchase_access';

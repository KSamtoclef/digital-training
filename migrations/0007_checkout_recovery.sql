CREATE TABLE IF NOT EXISTS checkout_recovery (
  reference TEXT PRIMARY KEY REFERENCES orders(reference),
  checkout_url TEXT NOT NULL,
  reminder_opt_in INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_outbox_kind_reference ON email_outbox(kind,related_reference);

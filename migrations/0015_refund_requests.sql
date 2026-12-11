CREATE TABLE IF NOT EXISTS refund_requests (
  reference TEXT PRIMARY KEY REFERENCES orders(reference),
  source TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','submitting','unknown','pending','processing','needs-attention','processed','failed','review_required')),
  refund_reference TEXT UNIQUE,
  provider_refund_id TEXT,
  provider_checked_at TEXT,
  dispute_status TEXT,
  initiated_by TEXT,
  initiated_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_refund_requests_status ON refund_requests(status,received_at);

CREATE TABLE IF NOT EXISTS payment_provider_checks(reference TEXT PRIMARY KEY,provider_status TEXT NOT NULL,checked_at TEXT NOT NULL DEFAULT (datetime('now')));

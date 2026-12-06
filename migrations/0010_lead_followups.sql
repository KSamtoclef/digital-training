CREATE TABLE IF NOT EXISTS lead_followups(email TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), step INTEGER NOT NULL DEFAULT 0, last_sent_at TEXT);

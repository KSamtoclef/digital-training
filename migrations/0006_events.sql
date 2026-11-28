CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL,
  slug TEXT,
  ip_hash TEXT,
  bot INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS events_day_kind ON events(day, kind, slug);

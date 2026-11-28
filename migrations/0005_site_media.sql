CREATE TABLE IF NOT EXISTS site_media (
  sort INTEGER PRIMARY KEY,
  image TEXT NOT NULL,
  caption TEXT DEFAULT '',
  label TEXT DEFAULT '',
  updated_at TEXT DEFAULT (datetime('now'))
);

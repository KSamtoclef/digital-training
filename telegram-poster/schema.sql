CREATE TABLE IF NOT EXISTS post_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK(kind IN ('photo','video','text')),
  media_url TEXT,
  caption TEXT NOT NULL CHECK(length(caption) <= 800),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','sent','failed')),
  slot TEXT UNIQUE,
  attempted_at TEXT,
  sent_at TEXT,
  message_id INTEGER
);

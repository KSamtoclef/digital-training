PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('course','ebook','mentorship')),
  price_kobo INTEGER NOT NULL CHECK (price_kobo >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','paused')),
  resource_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT,
  password_salt TEXT,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  reference TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  student_id TEXT REFERENCES students(id),
  buyer_email TEXT NOT NULL,
  amount_kobo INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','failed','refunded')),
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_transaction_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  fulfilled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_email,created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status,created_at);
CREATE TABLE IF NOT EXISTS enrollments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  order_reference TEXT NOT NULL UNIQUE REFERENCES orders(reference),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE TABLE IF NOT EXISTS student_sessions (
  token_hash TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS mentorship_applications (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','accepted','declined')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  recipient TEXT NOT NULL,
  related_reference TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sent','failed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  delivered_at TEXT
);
INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status)
VALUES('youtube-automation-2026','youtube-automation','YouTube Automation: 30-Day Channel Blueprint','Practical training in channel setup, niche research, original video production, editing, publishing, and monetization rules. No guaranteed income.','course',500000,'NGN','published')
ON CONFLICT(id) DO NOTHING;
INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status)
VALUES('youtube-mentorship-2026','youtube-automation-mentorship','YouTube Automation Live Mentorship','Separate mentorship program with personalized guidance; schedule and availability to be confirmed.','mentorship',2500000,'NGN','draft')
ON CONFLICT(id) DO NOTHING;

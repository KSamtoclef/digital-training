ALTER TABLE orders ADD COLUMN reconcile_checked_at TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_reconcile ON orders(status,reconcile_checked_at,created_at);

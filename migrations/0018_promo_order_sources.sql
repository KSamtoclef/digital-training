CREATE TABLE IF NOT EXISTS promo_order_sources (
  reference TEXT PRIMARY KEY REFERENCES orders(reference),
  source TEXT NOT NULL CHECK (source IN ('promo-skillspark','promo-screen'))
);
CREATE INDEX IF NOT EXISTS promo_order_sources_by_source ON promo_order_sources(source);

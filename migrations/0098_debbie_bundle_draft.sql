-- A new, disabled offer. Never changes a past order or grants access.
INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status,resource_url)
VALUES('debbie-digital-15-courses','debbie-digital-15-courses','Debbie Digital · 15 Courses','Separate Debbie Digital offer. Checkout remains closed pending approval and access testing.','course',300000,'NGN','draft',NULL)
ON CONFLICT(slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS debbie_offer_config (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), manifest TEXT NOT NULL);

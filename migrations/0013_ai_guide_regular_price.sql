-- Deploy the fixed offer pricing code before applying this regular-price update.
-- Existing orders retain their originally quoted amount and payment entitlement.
UPDATE products SET price_kobo=1000000
WHERE slug='ai-digital-marketing-guide' AND type='ebook';

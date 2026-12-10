INSERT INTO products (id,slug,name,description,type,price_kobo,currency,status)
VALUES (
  'ai-digital-marketing-guide-2026',
  'ai-digital-marketing-guide',
  'The Complete Beginner’s Guide to AI Digital Marketing',
  'An 89-page PDF by Agams Digital covering AI-assisted content creation, digital products, and online marketing.',
  'ebook',200000,'NGN','draft'
)
ON CONFLICT(slug) DO NOTHING;

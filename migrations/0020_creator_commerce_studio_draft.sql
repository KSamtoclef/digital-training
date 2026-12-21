-- Register a separate product in the existing Digital Training admin only.
-- This does not grant access, enable Paystack, or change any existing offer.
INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status,resource_url)
VALUES('creator-commerce-studio','creator-commerce-studio','Creator Commerce Studio','14 digital skills. Enrollment closed pending course access testing.','course',150000,'NGN','draft',NULL)
ON CONFLICT(slug) DO NOTHING;

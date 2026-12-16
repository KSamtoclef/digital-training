-- Bucket only post-deployment Digital Training guide traffic; leave older events NULL.
ALTER TABLE events ADD COLUMN country_bucket TEXT;

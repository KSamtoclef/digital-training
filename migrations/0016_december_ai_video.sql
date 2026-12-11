CREATE TABLE IF NOT EXISTS december_video_pdf_parts (part_no INTEGER PRIMARY KEY,data_b64 TEXT NOT NULL);
INSERT INTO products(id,slug,name,description,type,price_kobo,currency,status)
VALUES('december-ai-video-2026','december-ai-video','The $1,000 AI Video Masterclass','A 53-page digital PDF masterclass: AI video creation, three practical projects, client outreach and a 30-day roadmap.','ebook',2000000,'NGN','draft')
ON CONFLICT(slug) DO NOTHING;

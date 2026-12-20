-- Only affirmative source and consent for the opt-in Clef purchase signal.
CREATE TABLE IF NOT EXISTS clef_meta_course_orders (
  reference TEXT PRIMARY KEY REFERENCES orders(reference),
  offer TEXT NOT NULL CHECK (offer IN ('skillspark','screen'))
);

ALTER TABLE products ADD COLUMN image_url TEXT;
ALTER TABLE products ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0;
CREATE TABLE service_logs (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ok INTEGER NOT NULL, topic TEXT,
  message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
-- Autopilot is on from the start: nothing is posted until a product has a link you supplied.
UPDATE autopilot SET enabled=1, note='' WHERE id=1;

CREATE TABLE autopilot (
  id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0, per_day INTEGER NOT NULL DEFAULT 2,
  lock_until TEXT, note TEXT NOT NULL DEFAULT '', started_at TEXT);
INSERT INTO autopilot(id) VALUES(1);
CREATE TABLE autopilot_runs (
  id INTEGER PRIMARY KEY, status TEXT NOT NULL, topic TEXT,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, draft_id INTEGER, post_url TEXT,
  message TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_apruns_created ON autopilot_runs(created_at);
ALTER TABLE products ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE products ADD COLUMN demand INTEGER;

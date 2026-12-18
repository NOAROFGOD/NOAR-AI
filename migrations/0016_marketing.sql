-- Marketing engine: what each post tried (for anti-repetition), what it achieved (for learning), and cached product briefs.
-- Every statement is idempotent; src/marketing.js runs the same DDL lazily, so a missed migration never stops posting.
CREATE TABLE IF NOT EXISTS content_history (
  id INTEGER PRIMARY KEY, draft_id INTEGER UNIQUE, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT '', bucket TEXT NOT NULL DEFAULT '', angle TEXT NOT NULL DEFAULT '',
  hook_type TEXT NOT NULL DEFAULT '', hook TEXT NOT NULL DEFAULT '', cta_type TEXT NOT NULL DEFAULT '', cta TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', visual_style TEXT NOT NULL DEFAULT '', image_source TEXT NOT NULL DEFAULT '',
  fallback INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_history_created ON content_history(id);
-- one latest snapshot per post. NULL means "no data", never zero.
CREATE TABLE IF NOT EXISTS post_metrics (
  draft_id INTEGER PRIMARY KEY, source TEXT NOT NULL DEFAULT 'facebook', synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reach INTEGER, views INTEGER, reactions INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, link_clicks INTEGER,
  conversions INTEGER, sales REAL, errors TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS product_briefs (
  product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE, sig TEXT NOT NULL, brief TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

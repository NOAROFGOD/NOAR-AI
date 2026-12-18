// Tables of the marketing engine, created on first use (same idea as ensure() in store.js). Mirrors migrations/0016_marketing.sql.
const done = new WeakSet();
const DDL = [
  `CREATE TABLE IF NOT EXISTS content_history (id INTEGER PRIMARY KEY, draft_id INTEGER UNIQUE, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT '', bucket TEXT NOT NULL DEFAULT '', angle TEXT NOT NULL DEFAULT '', hook_type TEXT NOT NULL DEFAULT '', hook TEXT NOT NULL DEFAULT '',
    cta_type TEXT NOT NULL DEFAULT '', cta TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', visual_style TEXT NOT NULL DEFAULT '', image_source TEXT NOT NULL DEFAULT '',
    fallback INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  'CREATE INDEX IF NOT EXISTS idx_history_created ON content_history(id)',
  `CREATE TABLE IF NOT EXISTS post_metrics (draft_id INTEGER PRIMARY KEY, source TEXT NOT NULL DEFAULT 'facebook', synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reach INTEGER, views INTEGER, reactions INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, link_clicks INTEGER, conversions INTEGER, sales REAL, errors TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS product_briefs (product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE, sig TEXT NOT NULL, brief TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
];
export async function ensureMarketing(db) {
  if (done.has(db)) return;
  for (const q of DDL) await db.prepare(q).run();
  done.add(db);
}

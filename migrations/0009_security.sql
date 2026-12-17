CREATE TABLE rate_limits (
  key TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(key, win));
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY, method TEXT NOT NULL, path TEXT NOT NULL, status INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_research_query ON research_results(query, id);
CREATE INDEX idx_drafts_product ON drafts(product_id);
CREATE INDEX idx_drafts_link ON drafts(link_id);
CREATE INDEX idx_links_product ON affiliate_links(product_id);
CREATE INDEX idx_price_product ON price_history(product_id, id);
CREATE INDEX idx_contents_product ON contents(product_id);
CREATE INDEX idx_designs_product ON image_designs(product_id);
CREATE INDEX idx_jobs_due ON jobs(active, next_run);

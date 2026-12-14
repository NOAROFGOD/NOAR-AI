-- ไม่บังคับ: แอปสร้างตารางเองอัตโนมัติ
CREATE TABLE IF NOT EXISTS tiktok_accounts (open_id TEXT PRIMARY KEY, display_name TEXT, avatar_url TEXT, encrypted_access_token TEXT NOT NULL, encrypted_refresh_token TEXT NOT NULL, access_token_expires_at INTEGER, refresh_token_expires_at INTEGER, created_at INTEGER, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS posting_jobs (publish_id TEXT PRIMARY KEY, open_id TEXT NOT NULL, size INTEGER, mime TEXT, status TEXT, error_message TEXT, created_at INTEGER, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS saved_scripts (id TEXT PRIMARY KEY, open_id TEXT NOT NULL, name TEXT, lang TEXT, seconds INTEGER, content TEXT NOT NULL, created_at INTEGER);
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate_limits (k TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset_at INTEGER NOT NULL);

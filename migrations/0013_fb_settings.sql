CREATE TABLE fb_settings (id INTEGER PRIMARY KEY CHECK (id = 1), page_id TEXT NOT NULL, page_token TEXT NOT NULL, page_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

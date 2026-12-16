DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE deals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '其他',
  source_url TEXT NOT NULL,
  source_domain TEXT NOT NULL DEFAULT '',
  requirement TEXT NOT NULL DEFAULT '',
  quota TEXT NOT NULL DEFAULT '',
  expires_at INTEGER,
  difficulty INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT '待验证',
  notes TEXT NOT NULL DEFAULT '',
  tip TEXT NOT NULL DEFAULT '',
  is_high_priority INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_claimed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX deals_source_url_unique ON deals (source_url);

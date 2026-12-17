-- Additive: old previews can still edit the existing group row independently.
CREATE TABLE IF NOT EXISTS homepage_news (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0,
  selection TEXT
);

-- Until the first publication the homepage follows the newest public posts.
INSERT OR IGNORE INTO homepage_news (id) VALUES (1);

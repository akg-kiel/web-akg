CREATE TABLE IF NOT EXISTS homepage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0,
  selection TEXT
);

-- Version zero retains the alphabetical preview until the first editorial publication.
INSERT OR IGNORE INTO homepage (id) VALUES (1);

-- Only digests of short-lived sessions. Never persist credentials or profiles.
CREATE TABLE IF NOT EXISTS editorial_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  expires INTEGER NOT NULL
);

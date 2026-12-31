-- One version for the two lists saved together. No CT names, photos or contact fields.
CREATE TABLE IF NOT EXISTS portrait_layout (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0,
  layout TEXT
);

INSERT OR IGNORE INTO portrait_layout (id) VALUES (1);

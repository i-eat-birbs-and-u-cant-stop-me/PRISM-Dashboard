CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  submitter_sub TEXT NOT NULL,
  submitter_email TEXT NOT NULL,
  submitter_name TEXT NOT NULL DEFAULT '',
  suggestion_text TEXT NOT NULL,
  reply_text TEXT,
  created_at TEXT NOT NULL,
  replied_at TEXT
);

CREATE INDEX IF NOT EXISTS suggestions_submitter_created
  ON suggestions (submitter_sub, created_at DESC);

CREATE INDEX IF NOT EXISTS suggestions_created
  ON suggestions (created_at DESC);

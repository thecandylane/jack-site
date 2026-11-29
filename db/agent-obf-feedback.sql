-- agent-obf feedback (D1 database agent-obf-feedback, binding FEEDBACK_DB). No IP address or user agent is kept.
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  surface TEXT NOT NULL,
  version TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  diag TEXT,
  contact TEXT,
  country TEXT
);
CREATE INDEX IF NOT EXISTS feedback_at ON feedback (at);

-- Migrations only add, so that rolling back a tag keeps working.
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  github_id INTEGER UNIQUE,
  created_at INTEGER NOT NULL,
  banned INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- One row per reporter: reporting again only refreshes it. No account means anonymous.
CREATE TABLE reports (
  ip TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bot', 'spam')),
  reporter TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
  network TEXT NOT NULL,
  reported_at INTEGER NOT NULL,
  PRIMARY KEY (ip, category, reporter)
);

CREATE INDEX reports_age ON reports (reported_at);

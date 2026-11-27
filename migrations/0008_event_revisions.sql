CREATE TABLE event_revisions (
  id INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  service TEXT,
  summary TEXT,
  corrected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

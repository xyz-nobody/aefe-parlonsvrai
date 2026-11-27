CREATE TABLE support_queue (
  id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id), request_id TEXT NOT NULL REFERENCES requests(id),
  school_id TEXT NOT NULL REFERENCES schools(id), abbreviated INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE position_proposals (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id), association_id TEXT NOT NULL REFERENCES parent_associations(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), stance TEXT NOT NULL, comment TEXT,
  state TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

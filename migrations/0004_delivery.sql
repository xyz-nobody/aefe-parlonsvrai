ALTER TABLE versions ADD COLUMN snapshot TEXT;
CREATE TABLE whatsapp_outbound (
 id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id), provider_hash TEXT UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('pending','accepted','failed','unconfirmed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE whatsapp_opt_in (
 parent_id TEXT NOT NULL REFERENCES parents(id), recorded_by TEXT NOT NULL REFERENCES accounts(id),
 active INTEGER NOT NULL, method TEXT NOT NULL, recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(parent_id)
);
ALTER TABLE whatsapp_events ADD COLUMN provider_hash TEXT;
CREATE INDEX whatsapp_events_delivery ON whatsapp_events(provider_hash,state);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE schools (
  id TEXT PRIMARY KEY, source_key TEXT UNIQUE, uai TEXT, name TEXT NOT NULL,
  country TEXT NOT NULL, city TEXT NOT NULL, campus TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('direct','convention','partner','unknown')),
  accreditation TEXT, levels TEXT, aliases TEXT, grouping_name TEXT, website TEXT,
  school_year TEXT, source TEXT NOT NULL, imported_at TEXT, verified_at TEXT,
  locked INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX schools_geo ON schools(active,country,city,name);
CREATE TABLE imports (id TEXT PRIMARY KEY, source TEXT NOT NULL, report TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE parent_associations (id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE association_schools (
  association_id TEXT REFERENCES parent_associations(id), school_id TEXT REFERENCES schools(id),
  active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(association_id,school_id)
);
CREATE TABLE accounts (
  id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','association','observer')),
  active INTEGER NOT NULL DEFAULT 1, temporary INTEGER NOT NULL DEFAULT 1, totp TEXT
);
CREATE TABLE mandates (
  account_id TEXT REFERENCES accounts(id), association_id TEXT, school_id TEXT, expires INTEGER,
  active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(account_id,association_id,school_id),
  FOREIGN KEY(association_id,school_id) REFERENCES association_schools(association_id,school_id)
);
CREATE TABLE observers (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id), category TEXT NOT NULL CHECK(category IN ('press','elected','official')),
  identity TEXT NOT NULL, organization TEXT NOT NULL, function TEXT NOT NULL, method TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('verified','refused')), verified_by TEXT NOT NULL REFERENCES accounts(id),
  verified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, expires INTEGER, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE observer_scopes (
  account_id TEXT REFERENCES observers(account_id), kind TEXT CHECK(kind IN ('country','school','case','outreach')),
  value TEXT, PRIMARY KEY(account_id,kind,value)
);
CREATE TABLE parents (
  id TEXT PRIMARY KEY, phone_index TEXT NOT NULL, contact TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  verified_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX parents_index ON parents(phone_index);
CREATE UNIQUE INDEX verified_phone ON parents(phone_index) WHERE verified_at IS NOT NULL AND active=1;
CREATE TABLE parent_schools (
  parent_id TEXT REFERENCES parents(id), school_id TEXT REFERENCES schools(id), verified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(parent_id,school_id)
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY, parent_id TEXT REFERENCES parents(id), account_id TEXT REFERENCES accounts(id),
  expires INTEGER NOT NULL, CHECK((parent_id IS NULL) != (account_id IS NULL))
);
CREATE TABLE parent_links (
  hash TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id), expires INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0, consumed_by TEXT
);
CREATE TABLE requests (
  id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id), school_id TEXT NOT NULL REFERENCES schools(id),
  category TEXT NOT NULL, title TEXT NOT NULL, original TEXT NOT NULL, desired TEXT NOT NULL, relationship TEXT NOT NULL,
  verification TEXT NOT NULL DEFAULT 'pending', publication TEXT NOT NULL DEFAULT 'private', followup TEXT NOT NULL DEFAULT 'open',
  contact_confirmed INTEGER NOT NULL DEFAULT 0, parent_verified INTEGER NOT NULL DEFAULT 0, admissible INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX requests_public ON requests(publication, verification, updated_at);
CREATE INDEX requests_owner ON requests(parent_id);
CREATE TABLE outreach (
  id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id), school_id TEXT NOT NULL REFERENCES schools(id),
  request_id TEXT REFERENCES requests(id), nature TEXT NOT NULL, channel TEXT NOT NULL, subject TEXT NOT NULL, summary TEXT NOT NULL,
  parties TEXT NOT NULL, sent TEXT NOT NULL, verification TEXT NOT NULL DEFAULT 'pending',
  publication TEXT NOT NULL DEFAULT 'private', revision INTEGER NOT NULL DEFAULT 0, stats_revision INTEGER,
  meeting_state TEXT NOT NULL DEFAULT 'waiting', proposed TEXT, planned TEXT, held TEXT,
  accepted INTEGER NOT NULL DEFAULT 0, refused INTEGER NOT NULL DEFAULT 0, meeting_rating TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX outreach_owner ON outreach(parent_id);
CREATE INDEX outreach_cohort ON outreach(sent,school_id);
CREATE TABLE events (
  id TEXT PRIMARY KEY, outreach_id TEXT NOT NULL REFERENCES outreach(id), type TEXT NOT NULL,
  date TEXT NOT NULL, service TEXT, summary TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX events_outreach ON events(outreach_id,type,date);
CREATE TABLE ratings (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), rating TEXT NOT NULL, comment TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE consents (
  kind TEXT NOT NULL CHECK(kind IN ('case','outreach')), record_id TEXT NOT NULL, audience TEXT NOT NULL,
  granted INTEGER NOT NULL, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(kind,record_id,audience)
);
CREATE TABLE consent_history (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, record_id TEXT NOT NULL, audience TEXT NOT NULL,
  granted INTEGER NOT NULL, parent_id TEXT NOT NULL REFERENCES parents(id), changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE versions (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, record_id TEXT NOT NULL, audience TEXT NOT NULL CHECK(audience IN ('shared','public')),
  title TEXT NOT NULL, body TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', revision INTEGER,
  author TEXT NOT NULL, approved_at TEXT, validated_at TEXT, withdrawn_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX versions_record ON versions(kind,record_id,audience,validated_at);
CREATE TABLE verification_log (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, record_id TEXT NOT NULL, admin_id TEXT NOT NULL REFERENCES accounts(id),
  method TEXT NOT NULL, result TEXT NOT NULL, notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE supports (
  request_id TEXT REFERENCES requests(id), parent_id TEXT REFERENCES parents(id), active INTEGER NOT NULL DEFAULT 1,
  abbreviated TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(request_id,parent_id)
);
CREATE TABLE positions (
  request_id TEXT REFERENCES requests(id), association_id TEXT REFERENCES parent_associations(id),
  account_id TEXT REFERENCES accounts(id), stance TEXT NOT NULL, comment TEXT, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(request_id,association_id)
);
CREATE TABLE position_history (
  id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id), association_id TEXT NOT NULL REFERENCES parent_associations(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), stance TEXT NOT NULL, comment TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE actions (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id), account_id TEXT NOT NULL REFERENCES accounts(id),
  type TEXT NOT NULL, organization TEXT NOT NULL, date TEXT NOT NULL, deadline TEXT,
  state TEXT NOT NULL, source TEXT, body TEXT NOT NULL, validated_at TEXT
);
CREATE TABLE corrections (
  id TEXT PRIMARY KEY, parent_id TEXT REFERENCES parents(id), record_id TEXT, type TEXT NOT NULL,
  body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE complements (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id), body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE finance (
  id TEXT PRIMARY KEY, section TEXT NOT NULL, label TEXT NOT NULL, amount REAL NOT NULL, unit TEXT NOT NULL,
  year INTEGER NOT NULL, scope TEXT NOT NULL, basis TEXT NOT NULL, execution TEXT NOT NULL, organization TEXT NOT NULL,
  source TEXT NOT NULL, locator TEXT NOT NULL, methodology TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE whatsapp_events (id TEXT PRIMARY KEY, state TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE idempotency (id TEXT PRIMARY KEY, reference TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE association_country_mandates (
  account_id TEXT NOT NULL REFERENCES accounts(id),
  association_id TEXT NOT NULL REFERENCES parent_associations(id),
  country TEXT NOT NULL,
  expires INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(account_id,association_id,country)
);

CREATE TABLE association_case_reviews (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  association_id TEXT NOT NULL REFERENCES parent_associations(id),
  method TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('confirmed','incomplete','unconfirmed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX association_case_reviews_request ON association_case_reviews(request_id,created_at);

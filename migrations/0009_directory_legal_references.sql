CREATE TABLE directory_legal_references (
  id TEXT PRIMARY KEY,
  country TEXT NOT NULL,
  title TEXT NOT NULL,
  scope TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_label TEXT NOT NULL,
  parliament_url TEXT,
  verified_on TEXT NOT NULL,
  UNIQUE(country,source_url)
);

CREATE INDEX directory_legal_references_country ON directory_legal_references(country);

CREATE TABLE whatsapp_parent_identities (
  provider_identity TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL UNIQUE REFERENCES parents(id)
);
CREATE TABLE whatsapp_signins (
  browser_hash TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL UNIQUE,
  expires INTEGER NOT NULL
);
ALTER TABLE sessions ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'existing';
ALTER TABLE whatsapp_signins ADD COLUMN purpose TEXT NOT NULL DEFAULT 'parent' CHECK(purpose IN ('parent','professional'));
CREATE TABLE whatsapp_professional_numbers (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  phone_index TEXT NOT NULL UNIQUE
);

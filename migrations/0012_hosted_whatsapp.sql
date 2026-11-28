CREATE TABLE whatsapp_hosted_signins (
  browser_hash TEXT PRIMARY KEY,
  state_hash TEXT NOT NULL UNIQUE,
  verifier TEXT NOT NULL,
  expires INTEGER NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('parent','professional')),
  return_to TEXT NOT NULL,
  session_hash TEXT
);
CREATE INDEX whatsapp_hosted_signins_expiry ON whatsapp_hosted_signins(expires);

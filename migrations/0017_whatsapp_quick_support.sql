ALTER TABLE whatsapp_hosted_signins ADD COLUMN support_request_id TEXT;
ALTER TABLE supports ADD COLUMN whatsapp_verified INTEGER NOT NULL DEFAULT 0 CHECK(whatsapp_verified IN (0,1));

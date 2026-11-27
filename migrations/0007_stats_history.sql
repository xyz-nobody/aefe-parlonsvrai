CREATE TABLE stats_validation_history (
  id INTEGER PRIMARY KEY, outreach_id TEXT NOT NULL REFERENCES outreach(id),
  account_id TEXT NOT NULL REFERENCES accounts(id), revision INTEGER NOT NULL,
  active INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER record_stats_validation AFTER UPDATE OF stats_revision ON outreach
WHEN NEW.stats_revision IS NOT OLD.stats_revision AND NEW.stats_revision IS NULL
BEGIN
  INSERT INTO audit(actor,action,target) VALUES('system','stats_withdrawn',NEW.id);
END;

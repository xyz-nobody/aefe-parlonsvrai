CREATE TRIGGER delete_case_dependents AFTER DELETE ON requests
BEGIN
  UPDATE outreach SET request_id=NULL WHERE request_id=OLD.id;
  DELETE FROM idempotency WHERE reference=OLD.id OR reference IN (SELECT id FROM support_queue WHERE request_id=OLD.id);
  DELETE FROM verification_log WHERE kind='support' AND record_id IN (SELECT id FROM support_queue WHERE request_id=OLD.id);
  DELETE FROM support_queue WHERE request_id=OLD.id;
  DELETE FROM supports WHERE request_id=OLD.id;
  DELETE FROM position_proposals WHERE request_id=OLD.id;
  DELETE FROM positions WHERE request_id=OLD.id;
  DELETE FROM position_history WHERE request_id=OLD.id;
  DELETE FROM actions WHERE request_id=OLD.id;
  DELETE FROM complements WHERE request_id=OLD.id;
  DELETE FROM association_case_reviews WHERE request_id=OLD.id;
  DELETE FROM versions WHERE kind='case' AND record_id=OLD.id;
  DELETE FROM consents WHERE kind='case' AND record_id=OLD.id;
  DELETE FROM consent_history WHERE kind='case' AND record_id=OLD.id;
  DELETE FROM verification_log WHERE (kind='case' AND record_id=OLD.id);
  DELETE FROM corrections WHERE record_id=OLD.id;
  DELETE FROM observer_scopes WHERE kind='case' AND value=OLD.id;
END;

CREATE TRIGGER require_case_for_version BEFORE INSERT ON versions
WHEN NEW.kind='case' AND NOT EXISTS(SELECT 1 FROM requests WHERE id=NEW.record_id)
BEGIN SELECT RAISE(ABORT,'Doléance introuvable'); END;

CREATE TRIGGER require_case_for_consent BEFORE INSERT ON consents
WHEN NEW.kind='case' AND NOT EXISTS(SELECT 1 FROM requests WHERE id=NEW.record_id)
BEGIN SELECT RAISE(ABORT,'Doléance introuvable'); END;

CREATE TRIGGER require_case_for_consent_history BEFORE INSERT ON consent_history
WHEN NEW.kind='case' AND NOT EXISTS(SELECT 1 FROM requests WHERE id=NEW.record_id)
BEGIN SELECT RAISE(ABORT,'Doléance introuvable'); END;

CREATE TRIGGER require_case_for_verification BEFORE INSERT ON verification_log
WHEN NEW.kind='case' AND NOT EXISTS(SELECT 1 FROM requests WHERE id=NEW.record_id)
BEGIN SELECT RAISE(ABORT,'Doléance introuvable'); END;

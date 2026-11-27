-- Démonstration uniquement, n’exécuter qu’en local.
INSERT OR IGNORE INTO schools(id,source_key,name,country,city,campus,status,source)
VALUES('10000000-0000-4000-8000-000000000001','demo:school','Établissement de démonstration','Pays fictif','Ville fictive','Campus fictif','unknown','https://aefe.gouv.fr/fr/etablissements');
INSERT OR IGNORE INTO parent_associations(id,name) VALUES('10000000-0000-4000-8000-000000000002','Association de démonstration');
INSERT OR IGNORE INTO association_schools(association_id,school_id) VALUES('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001');

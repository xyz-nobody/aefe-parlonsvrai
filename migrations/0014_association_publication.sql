ALTER TABLE versions ADD COLUMN publication_association_id TEXT REFERENCES parent_associations(id);
ALTER TABLE versions ADD COLUMN publication_association_name TEXT;

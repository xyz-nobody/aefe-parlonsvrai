import importlib.util
import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("directory_import", ROOT / "scripts/import-directory.py")
directory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(directory)


class ImportTest(unittest.TestCase):
    def test_reimport_preserves_corrections_and_campus(self):
        db = sqlite3.connect(":memory:")
        db.executescript((ROOT / "migrations/0001_core.sql").read_text())
        db.executescript((ROOT / "migrations/0006_directory_sources.sql").read_text())
        rows, report = directory.parse(ROOT / "data/annuaire-2026-2027.csv")
        self.assertEqual(report["accepted"], 642)
        self.assertFalse(report["conflicts"])
        self.assertEqual(report["active"], 640)
        self.assertEqual(sum(r["status"] == "partner" for r in rows), 419)
        fields = dict(rows[0])
        fields.update(source_key=rows[0]["source_key"] + ":campus", campus="Deuxième implantation")
        rows.append(fields)
        source = rows[0]["source"]
        cmd = directory.prepare(rows, report, source, False)
        db.executescript(cmd)
        key = rows[0]["source_key"]
        before = db.execute("SELECT id FROM schools WHERE source_key=?", (key,)).fetchone()[0]
        db.execute("UPDATE schools SET name='Correction', locked=1 WHERE id=?", (before,))
        db.executescript(cmd)
        self.assertEqual(db.execute("SELECT id,name FROM schools WHERE source_key=?", (key,)).fetchone(), (before, "Correction"))
        self.assertEqual(db.execute("SELECT count(*) FROM schools").fetchone()[0], 643)
        self.assertEqual(db.execute("SELECT count(*) FROM imports").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core.memory import MemoryService, looks_sensitive
from database.database import Database
from tools.task_manager import TaskManager


class MemoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Database(Path(self.tmp.name) / "t.db")
        self.mem = MemoryService(self.db)

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_save_recall_search_delete(self):
        self.mem.remember("favorite_editor", "VS Code", "preference")
        self.assertEqual(self.mem.recall("favorite_editor")["value"], "VS Code")
        self.mem.remember("city", "London")
        hits = self.mem.search("VS")
        self.assertEqual([h["key"] for h in hits], ["favorite_editor"])
        self.assertTrue(self.mem.forget("city"))
        self.assertIsNone(self.mem.recall("city"))

    def test_upsert_clear_export(self):
        self.mem.remember("a", "1")
        self.mem.remember("a", "2")
        self.assertEqual(self.mem.recall("a")["value"], "2")
        self.assertIn('"a"', self.mem.export())
        self.assertEqual(self.mem.clear(), 1)

    def test_sensitive_detection(self):
        self.assertTrue(looks_sensitive("my password is hunter2"))
        self.assertFalse(looks_sensitive("favorite color is blue"))


class TaskTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Database(Path(self.tmp.name) / "t.db")
        self.tasks = TaskManager(self.db)

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_crud_and_reminder(self):
        t = self.tasks.create("call mom", due_in_minutes=0)
        self.assertEqual(len(self.tasks.list()), 1)
        self.assertEqual(len(self.tasks.due()), 1)
        self.tasks.mark_reminded(t["id"])
        self.assertEqual(len(self.tasks.due()), 0)
        self.tasks.complete(t["id"])
        self.assertEqual(len(self.tasks.list()), 0)
        self.assertTrue(self.tasks.delete(t["id"]))


if __name__ == "__main__":
    unittest.main()

"""Tarefas "zera todo dia" (tasks.py). Rodar: py -3 tests/test_tasks_daily.py"""
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import tasks  # noqa: E402


class Clock:
    def __init__(self):
        self.t = time.mktime((2026, 11, 30, 10, 0, 0, 0, 0, -1))

    def __call__(self):
        return self.t


class Daily(unittest.TestCase):
    def setUp(self):
        self.c = Clock()
        self.d = Path(tempfile.mkdtemp())
        self.t = tasks.TaskList(self.d, self.c)
        self.a = self.t.add("beber água")["items"][0]["id"]
        self.b = self.t.add("alongar")["items"][0]["id"]

    def test_off_by_default_keeps_done(self):
        self.t.toggle(self.a)
        self.c.t += 86400 * 3
        self.assertEqual(self.t.get()["done"], 1)
        self.assertFalse(self.t.get()["daily"])

    def test_resets_on_new_day_without_losing_anything(self):
        self.t.toggle(self.a)
        self.t.set_daily(True)
        self.assertEqual(self.t.get()["done"], 1)      # ligar não zera agora
        self.c.t += 3600                               # mesmo dia
        self.assertEqual(self.t.get()["done"], 1)
        self.c.t += 86400                              # outro dia
        g = self.t.get()
        self.assertEqual((g["done"], g["total"]), (0, 2))
        self.assertEqual({i["text"] for i in g["items"]}, {"beber água", "alongar"})
        self.assertTrue(all(i["done_at"] is None for i in g["items"]))

    def test_resets_once_per_day(self):
        self.t.set_daily(True)
        self.c.t += 86400
        self.t.get()
        self.t.toggle(self.a)                           # feita hoje
        self.c.t += 600
        self.assertEqual(self.t.get()["done"], 1)       # não zera de novo no mesmo dia

    def test_persists_flag_and_day(self):
        self.t.set_daily(True)
        again = tasks.TaskList(self.d, self.c)
        self.assertTrue(again.get()["daily"])
        again.toggle(self.a)
        self.c.t += 86400
        self.assertEqual(tasks.TaskList(self.d, self.c).get()["done"], 0)

    def test_invalid(self):
        for bad in (1, "sim", None):
            with self.assertRaises(ValueError):
                self.t.set_daily(bad)


if __name__ == "__main__":
    unittest.main()

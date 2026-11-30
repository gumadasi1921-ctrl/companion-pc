"""Histórico de foco por dia (pomodoro.days). Rodar: py -3 tests/test_focus_history.py"""
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import pomodoro  # noqa: E402


class Clock:
    def __init__(self):
        self.t = time.mktime((2026, 11, 30, 10, 0, 0, 0, 0, -1))

    def __call__(self):
        return self.t


class FocusHistory(unittest.TestCase):
    def setUp(self):
        self.c = Clock()
        self.d = Path(tempfile.mkdtemp())
        self.p = pomodoro.Pomodoro(self.d, self.c)

    def finish_focus(self):
        self.p.start()
        self.c.t += 25 * 60 + 1
        self.assertEqual(self.p.tick()["finished"], "focus")
        self.p.skip()   # sai da pausa para o próximo foco

    def test_counts_per_day_and_zero_days(self):
        self.finish_focus()
        self.finish_focus()
        self.c.t += 86400
        self.finish_focus()
        days = self.p.get()["days"]
        self.assertEqual(len(days), 14)
        self.assertEqual(days[-1]["n"], 1)      # hoje
        self.assertEqual(days[-2]["n"], 2)      # ontem
        self.assertEqual(days[-3]["n"], 0)      # sem foco = 0
        self.assertLess(days[0]["d"], days[-1]["d"])

    def test_skipped_focus_is_not_counted(self):
        self.p.start()
        self.p.skip()
        self.assertEqual(self.p.get()["days"][-1]["n"], 0)

    def test_persists(self):
        self.finish_focus()
        again = pomodoro.Pomodoro(self.d, self.c)
        self.assertEqual(again.get()["days"][-1]["n"], 1)


if __name__ == "__main__":
    unittest.main()

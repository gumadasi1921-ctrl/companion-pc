"""Timer rápido e cronômetro com relógio injetável. Rodar: py -3 tests/test_timers.py"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import timers  # noqa: E402


class Clock:
    def __init__(self, t=1_000_000.0):
        self.t = t

    def __call__(self):
        return self.t


def make(clock=None):
    d = Path(tempfile.mkdtemp())
    c = clock or Clock()
    return timers.Timers(d, c), c, d


class TimerTests(unittest.TestCase):
    def test_start_tick_done(self):
        tm, c, _ = make()
        s = tm.timer_start(5)["timer"]
        self.assertEqual((s["state"], s["remaining_s"], s["total_s"]), ("running", 300.0, 300))
        self.assertEqual(tm.next_due(), 300.0)
        c.t += 299
        self.assertIsNone(tm.tick())
        c.t += 1
        ev = tm.tick()
        self.assertEqual(ev, {"seq": 1, "total_s": 300})
        self.assertEqual(tm.get()["timer"]["state"], "done")
        self.assertIsNone(tm.tick())   # só avisa uma vez

    def test_pause_resume_keeps_remaining(self):
        tm, c, _ = make()
        tm.timer_start(10)
        c.t += 100
        p = tm.timer_pause()["timer"]
        self.assertEqual((p["state"], p["remaining_s"]), ("paused", 500.0))
        c.t += 9999                       # pausado não corre
        self.assertEqual(tm.get()["timer"]["remaining_s"], 500.0)
        r = tm.timer_resume()["timer"]
        self.assertEqual((r["state"], r["remaining_s"]), ("running", 500.0))

    def test_reset_and_invalid(self):
        tm, c, _ = make()
        tm.timer_start(5)
        self.assertEqual(tm.timer_reset()["timer"]["state"], "idle")
        for bad in (0, 181, -1, 2.5, "5", None, True):
            with self.assertRaises(ValueError):
                tm.timer_start(bad)

    def test_survives_restart_and_expired(self):
        tm, c, d = make()
        tm.timer_start(5)
        c.t += 60
        again = timers.Timers(d, c)
        self.assertEqual(again.get()["timer"]["remaining_s"], 240.0)
        c.t += 1000                        # venceu com o servidor desligado: concluído, sem alarme atrasado
        late = timers.Timers(d, c)
        self.assertTrue(late.restored_expired)
        self.assertEqual(late.get()["timer"]["state"], "done")
        self.assertIsNone(late.tick())

    def test_corrupt_file_is_set_aside(self):
        d = Path(tempfile.mkdtemp())
        (d / "timers.json").write_text("{lixo", encoding="utf-8")
        tm = timers.Timers(d, Clock())
        self.assertEqual(tm.get()["timer"]["state"], "idle")
        self.assertTrue(any(p.name.startswith("timers.json.bad-") for p in d.iterdir()))


class StopwatchTests(unittest.TestCase):
    def test_run_pause_continue(self):
        tm, c, _ = make()
        tm.sw_start()
        c.t += 12.5
        self.assertEqual(tm.get()["sw"]["elapsed_s"], 12.5)
        tm.sw_pause()
        c.t += 100
        self.assertEqual(tm.get()["sw"]["elapsed_s"], 12.5)
        tm.sw_start()
        c.t += 7.5
        self.assertEqual(tm.get()["sw"]["elapsed_s"], 20.0)

    def test_laps(self):
        tm, c, _ = make()
        tm.sw_lap()                         # parado: nada
        self.assertEqual(tm.get()["sw"]["laps"], [])
        tm.sw_start()
        c.t += 10
        tm.sw_lap()
        c.t += 5
        laps = tm.sw_lap()["sw"]["laps"]
        self.assertEqual([(x["n"], x["split_s"], x["total_s"]) for x in laps], [(1, 10.0, 10.0), (2, 5.0, 15.0)])
        self.assertEqual(tm.sw_reset()["sw"]["laps"], [])
        self.assertEqual(tm.get()["sw"]["elapsed_s"], 0)

    def test_lap_limit(self):
        tm, c, _ = make()
        tm.sw_start()
        for _ in range(timers.MAX_LAPS + 5):
            c.t += 1
            tm.sw_lap()
        self.assertEqual(len(tm.get()["sw"]["laps"]), timers.MAX_LAPS)

    def test_keeps_running_across_restart(self):
        tm, c, d = make()
        tm.sw_start()
        c.t += 30
        self.assertEqual(timers.Timers(d, c).get()["sw"]["elapsed_s"], 30.0)

    def test_file_has_only_numbers(self):
        tm, c, d = make()
        tm.timer_start(5)
        tm.sw_start()
        raw = json.loads((d / "timers.json").read_text(encoding="utf-8"))
        self.assertEqual(set(raw), {"v", "timer", "sw"})


if __name__ == "__main__":
    unittest.main()

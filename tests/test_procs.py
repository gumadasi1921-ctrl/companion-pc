"""Encerrar processo (procs.py): regras de segurança e encerramento real de um processo de teste. py -3 tests/test_procs.py"""
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

import psutil

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import procs  # noqa: E402


def sleeper():
    return subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class Safety(unittest.TestCase):
    def test_system_pids_and_names_refused(self):
        fake = mock.Mock(pid=4)
        self.assertEqual(procs.check(fake, set()), "processo do sistema")
        p = mock.Mock(pid=999)
        p.name.return_value = "svchost.exe"
        self.assertEqual(procs.check(p, set()), "processo do sistema")

    def test_system_user_refused(self):
        p = mock.Mock(pid=999)
        p.name.return_value = "algo.exe"
        p.username.return_value = r"NT AUTHORITY\SYSTEM"
        self.assertEqual(procs.check(p, set()), "processo do sistema")

    def test_windows_dir_refused(self):
        me = psutil.Process().username()
        p = mock.Mock(pid=999)
        p.name.return_value = "algo.exe"
        p.username.return_value = me
        p.exe.return_value = r"C:\Windows\System32\algo.exe"
        with mock.patch.dict("os.environ", {"SystemRoot": r"C:\Windows"}):
            self.assertEqual(procs.check(p, set()), "processo do sistema")

    def test_other_user_refused(self):
        p = mock.Mock(pid=999)
        p.name.return_value = "algo.exe"
        p.username.return_value = "OUTRO\alguem"
        self.assertEqual(procs.check(p, set()), "de outro usuário")

    def test_self_and_family_refused(self):
        import os
        self.assertEqual(procs.check(psutil.Process(), None), "o próprio Companion")
        with self.assertRaises(procs.Refused):
            procs.kill(os.getpid(), psutil.Process().name())

    def test_bad_requests(self):
        for pid, name in ((0, "x"), (-1, "x"), (True, "x"), ("5", "x"), (123456, ""), (123456, None)):
            with self.assertRaises(procs.Refused):
                procs.kill(pid, name)

    def test_name_mismatch_refused(self):
        p = sleeper()
        try:
            with mock.patch.object(procs, "_me_and_family", return_value=set()):
                with self.assertRaises(procs.Refused) as c:
                    procs.kill(p.pid, "outro-nome.exe")
            self.assertIn("mudou", str(c.exception))
            self.assertIsNone(p.poll())   # continua vivo
        finally:
            p.kill()
            p.wait()


class RealKill(unittest.TestCase):
    def test_kill_one(self):
        a, b = sleeper(), sleeper()
        try:
            name = psutil.Process(a.pid).name()
            with mock.patch.object(procs, "_me_and_family", return_value={__import__("os").getpid()}):
                r = procs.kill(a.pid, name)
            self.assertEqual(r, {"killed": 1})
            a.wait(timeout=5)
            self.assertIsNone(b.poll())   # o outro não foi tocado
        finally:
            for x in (a, b):
                x.kill()
                x.wait()

    def test_kill_all_same_name_only_mine(self):
        import os
        a, b = sleeper(), sleeper()
        try:
            name = psutil.Process(a.pid).name()
            mine = [psutil.Process(a.pid), psutil.Process(b.pid)]

            def it(attrs=None):
                for p in mine:
                    p.info = {"name": p.name()}
                    yield p
            with mock.patch.object(procs, "_me_and_family", return_value={os.getpid()}), mock.patch.object(psutil, "process_iter", it):
                r = procs.kill(a.pid, name, everything=True)
            self.assertEqual(r, {"killed": 2})
            a.wait(timeout=5)
            b.wait(timeout=5)
        finally:
            for x in (a, b):
                x.kill()
                x.wait()

    def test_already_gone(self):
        a = sleeper()
        name = psutil.Process(a.pid).name()
        a.kill()
        a.wait()
        with self.assertRaises(procs.Refused):
            procs.kill(a.pid, name)


if __name__ == "__main__":
    unittest.main()

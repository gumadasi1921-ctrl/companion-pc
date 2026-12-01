"""Letras (LRCLIB, sem chave, desligado por padrão) e porta-retratos (pasta, IDs opacos, rota com chave).
Rodar: py -3 tests/test_personal.py"""
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "windows" / "server"))
import personal  # noqa: E402

LRC = "[ti:x]\n[00:01.50] Primeira\n[00:05.00]\n[01:02.25] Segunda\nsem marca"


class Lyrics(unittest.TestCase):
    def test_parse(self):
        r = personal.parse_lrc(LRC)
        self.assertEqual(r, [[1.5, "Primeira"], [5.0, ""], [62.25, "Segunda"]])

    def test_desligado_nao_chama_rede(self):
        def boom(url):
            raise AssertionError("rede")
        r = personal.Lyrics(lambda: False, boom).get("a", "b")
        self.assertEqual(r, {"found": False, "off": True})

    def test_achou_e_cache(self):
        calls = []

        def f(url):
            calls.append(url)
            return {"syncedLyrics": LRC, "plainLyrics": "x"}
        L = personal.Lyrics(lambda: True, f)
        r = L.get("Titulo", "Artista", "Alb", 200)
        self.assertTrue(r["found"])
        self.assertEqual(len(r["synced"]), 3)
        self.assertEqual(r["plain"], [])
        L.get("titulo", "ARTISTA")
        self.assertEqual(len(calls), 1)
        self.assertIn("lrclib.net", calls[0])

    def test_sem_dado(self):
        def f(url):
            if "/get?" in url:
                raise urllib.error.HTTPError(url, 404, "nf", {}, None)
            return []
        self.assertEqual(personal.Lyrics(lambda: True, f).get("a", "b"), {"found": False})
        self.assertEqual(personal.Lyrics(lambda: True, f).get("", "b"), {"found": False})

    def test_instrumental_e_erro_de_rede(self):
        self.assertEqual(personal.Lyrics(lambda: True, lambda u: {"instrumental": True}).get("a", "b"), {"found": False})

        def f(url):
            raise OSError("x")
        L = personal.Lyrics(lambda: True, f)
        self.assertEqual(L.get("a", "b"), {"found": False, "err": True})
        self.assertEqual(len(L._c), 0)   # erro não é guardado


class Frame(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = Path(self.tmp.name)
        (d / "a.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 50)
        (d / "b.PNG").write_bytes(b"\x89PNG" + b"0" * 50)
        (d / "c.txt").write_text("nao")
        (d / "grande.jpg").write_bytes(b"0" * (personal.MAX_PHOTO_BYTES + 1))
        self.F = personal.Frame(lambda: self.tmp.name, lambda: "tok")

    def test_lista_so_imagens(self):
        r = self.F.list()
        self.assertTrue(r["on"])
        self.assertEqual(len(r["ids"]), 2)
        self.assertTrue(all(len(i) == 12 for i in r["ids"]))

    def test_sem_pasta(self):
        self.assertEqual(personal.Frame(lambda: "", lambda: "t").list(), {"on": False, "ids": []})
        self.assertEqual(personal.Frame(lambda: r"C:\nao\existe\xyz", lambda: "t").list(), {"on": False, "ids": []})

    def test_rota(self):
        ids = self.F.list()["ids"]
        k = self.F.key()
        s, ct, body, h = self.F.handle(f"/frame/{ids[0]}?k={k}")
        self.assertEqual(s, 200)
        self.assertIn(ct, ("image/jpeg", "image/png"))
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.F.handle(f"/frame/{ids[0]}?k=errada")[0], 403)
        self.assertEqual(self.F.handle(f"/frame/{ids[0]}")[0], 403)
        self.assertEqual(self.F.handle(f"/frame/{'0' * 12}?k={k}")[0], 404)
        self.assertEqual(self.F.handle(f"/frame/..%2f..?k={k}")[0], 404)

    def test_chave_muda_com_token(self):
        self.assertNotEqual(self.F.key(), personal.Frame(lambda: "", lambda: "outro").key())


class Ditado(unittest.TestCase):
    def test_limpa(self):
        self.assertEqual(personal.dictate_clean("  ol\u00e1\n mundo\b\t x "), "ol\u00e1 mundo x")

    def test_recusa(self):
        for v in ("", "   \n ", None, 5, "a" * 501):
            with self.assertRaises(ValueError):
                personal.dictate_clean(v)
        self.assertEqual(len(personal.dictate_clean("a" * 500)), 500)

    def test_servidor_so_com_chave_e_sem_log(self):
        src = (ROOT / "windows" / "server" / "companion_server.py").read_text(encoding="utf-8")
        i = src.index("def dictate_send")
        corpo = src[i:src.index("def _send", i)]
        self.assertLess(corpo.index('CFG.get("allow_dictation") is not True'), corpo.index("type_text("))
        self.assertIn("personal.dictate_clean", corpo)
        for lv in ("log.info", "log.warning", "log.error", "log.debug", "print("):
            self.assertNotIn(lv, corpo)
        self.assertIn('"dictate.send"', src[src.index("QUIET_ACTIONS = {"):][:400])
        self.assertIn('"allow_dictation": False,', src)   # padrão desligado
        self.assertIn('"dictation": CFG.get("allow_dictation") is True', src)


class Fiacao(unittest.TestCase):
    SRC = (ROOT / "windows" / "server" / "companion_server.py").read_text(encoding="utf-8")

    def test_servidor(self):
        for s in ('("/frame/", FRAME.handle)', '"lyrics.get"', '"frame.list"', '"personal": True'):
            self.assertIn(s, self.SRC)


if __name__ == "__main__":
    unittest.main()

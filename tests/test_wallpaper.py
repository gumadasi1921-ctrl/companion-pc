"""Papel de parede (wallpaper.py): só imagem (JPEG/PNG/WEBP pela assinatura), limite de 4 MB, envio em pedaços, rota com chave, log limpo.
Rodar: py -3 tests/test_wallpaper.py"""
import base64
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import wallpaper  # noqa: E402

JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 200
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200
WEBP = b"RIFF\x10\x00\x00\x00WEBPVP8 " + b"\x00" * 200
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
CH = 600_000


def b64(b):
    return base64.b64encode(b).decode()


def send(w, data, sid="abcdef12", chunk=CH):
    parts = [data[i:i + chunk] for i in range(0, len(data), chunk)] or [b""]
    r = None
    for i, p in enumerate(parts):
        r = w.put(sid, i, len(parts), b64(p))
    return r


class WallTests(unittest.TestCase):
    def setUp(self):
        self._d = tempfile.TemporaryDirectory()
        self.base = Path(self._d.name)
        self.w = wallpaper.Wallpaper(self.base, lambda: "tok-de-teste")

    def tearDown(self):
        self._d.cleanup()

    def test_tres_formatos_aceitos_pela_assinatura(self):
        for data, t in ((JPG, "image/jpeg"), (PNG, "image/png"), (WEBP, "image/webp")):
            r = send(self.w, data)
            self.assertTrue(r["done"])
            self.assertEqual((r["type"], r["bytes"], r["on"]), (t, len(data), True))

    def test_so_imagem_svg_texto_e_vazio_recusados(self):
        for bad in (SVG, b"<html>oi</html>", b"MZ\x90\x00" + b"\x00" * 100, b"GIF89a" + b"\x00" * 50):
            with self.assertRaises(ValueError):
                send(self.w, bad)
        self.assertFalse(self.w.status()["on"])

    def test_extensao_ou_tipo_do_aparelho_nao_enganam(self):
        # um executável "chamado" foto.jpg continua sendo executável: só a assinatura vale
        with self.assertRaises(ValueError):
            send(self.w, b"MZ" + b"\x00" * 500)

    def test_limite_de_4_mb(self):
        ok = JPG + b"\x00" * (wallpaper.MAX_BYTES - len(JPG))
        self.assertEqual(send(self.w, ok)["bytes"], wallpaper.MAX_BYTES)
        big = JPG + b"\x00" * (wallpaper.MAX_BYTES - len(JPG) + 1)
        with self.assertRaises(ValueError) as cm:
            send(self.w, big, sid="grande12")
        self.assertIn("4 MB", str(cm.exception))
        self.assertEqual(self.w.status()["bytes"], wallpaper.MAX_BYTES)   # a foto boa anterior continua

    def test_envio_invalido_ou_fora_de_ordem(self):
        for args in (("x", 0, 1, b64(JPG)), ("abcdef12", 0, 0, b64(JPG)), ("abcdef12", 1, 1, b64(JPG)), ("abcdef12", 0, 99, b64(JPG)),
                     ("abcdef12", "0", 1, b64(JPG)), ("abcdef12", 0, 1, ""), ("abcdef12", 0, 1, "***não-base64***"), ("abcdef12", 0, 1, None)):
            with self.assertRaises(ValueError):
                self.w.put(*args)
        self.w.put("abcdef12", 0, 3, b64(JPG))
        with self.assertRaises(ValueError):    # pulou o pedaço 1
            self.w.put("abcdef12", 2, 3, b64(b"x"))
        with self.assertRaises(ValueError):    # envio já descartado
            self.w.put("abcdef12", 1, 3, b64(b"x"))

    def test_envio_expira(self):
        t = [1000.0]
        w = wallpaper.Wallpaper(self.base, lambda: "t", clock=lambda: t[0])
        w.put("abcdef12", 0, 2, b64(JPG))
        t[0] += wallpaper.SESSION_S + 1
        with self.assertRaises(ValueError):
            w.put("abcdef12", 1, 2, b64(b"x"))

    def test_guarda_e_recarrega_e_apaga(self):
        send(self.w, PNG)
        w2 = wallpaper.Wallpaper(self.base, lambda: "tok-de-teste")
        self.assertEqual((w2.status()["on"], w2.status()["v"] == self.w.v, w2.type), (True, True, "image/png"))
        self.w.clear()
        self.assertFalse(self.w.status()["on"])
        self.assertFalse((self.base / "wallpaper.img").exists())
        self.assertFalse(wallpaper.Wallpaper(self.base, lambda: "tok-de-teste").status()["on"])

    def test_rota_exige_chave(self):
        send(self.w, JPG)
        k = self.w.key()
        st, ct, body, hd = self.w.handle(f"/wallpaper?k={k}&v={self.w.v}")
        self.assertEqual((st, ct, body), (200, "image/jpeg", JPG))
        self.assertIn("private", hd["Cache-Control"])
        for t in ("/wallpaper", "/wallpaper?k=errada", f"/wallpaper?k={k}&k={k}", "/wallpaper?k=" + "0" * 24):
            self.assertEqual(self.w.handle(t)[0], 403)
        self.assertEqual(self.w.handle("/wallpaper/outra?k=" + k)[0], 404)
        self.w.clear()
        self.assertEqual(self.w.handle(f"/wallpaper?k={k}")[0], 404)

    def test_chave_nao_e_o_token_nem_a_dos_icones(self):
        self.assertNotIn("tok-de-teste", self.w.key())
        import icons
        self.assertNotEqual(self.w.key(), icons.icon_key("tok-de-teste"))

    def test_log_nunca_cita_conteudo_nem_arquivo(self):
        with self.assertLogs("companion.wallpaper", level="INFO") as cm:
            send(self.w, PNG)
            self.w.clear()
        text = " ".join(cm.output)
        for s in ("wallpaper.img", str(self.base), "PNG"):
            self.assertNotIn(s, text)


class WiringTests(unittest.TestCase):
    SRC = (Path(__file__).resolve().parent.parent / "windows" / "server" / "companion_server.py").read_text(encoding="utf-8")

    def test_fiacao_do_servidor(self):
        for s in ('("/wallpaper", WALL.handle)', '"wallpaper.get", "wallpaper.put", "wallpaper.clear"', '"wp": {"v": WALL.v, "key": WALL.key()}'):
            self.assertIn(s, self.SRC)


if __name__ == "__main__":
    unittest.main()

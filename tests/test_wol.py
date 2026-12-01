"""Wake-on-LAN (wol.py): MAC, pacote mágico, só com a chave ligada, intervalo mínimo, sem log de MAC/nome.
Rodar: py -3 tests/test_wol.py"""
import logging
import socket
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "windows" / "server"))
import wol  # noqa: E402

MAC = "AA:BB:CC:DD:EE:FF"


class FakeSock:
    def __init__(self, fail=()):
        self.sent, self.opts, self.closed, self.fail = [], [], False, fail

    def setsockopt(self, *a):
        self.opts.append(a)

    def sendto(self, data, addr):
        if addr[0] in self.fail:
            raise OSError("x")
        self.sent.append((data, addr))

    def close(self):
        self.closed = True


class Mac(unittest.TestCase):
    def test_formatos(self):
        for v in ("aa:bb:cc:dd:ee:ff", "AA-BB-CC-DD-EE-FF", "aabb.ccdd.eeff", "aabbccddeeff", " aa bb cc dd ee ff "):
            self.assertEqual(wol.clean_mac(v), MAC)

    def test_invalidos(self):
        for v in ("", "aa:bb", "gg:bb:cc:dd:ee:ff", "00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", None, 5, "aa:bb:cc:dd:ee:ff:00"):
            with self.assertRaises(ValueError):
                wol.clean_mac(v)

    def test_pacote(self):
        p = wol.magic_packet(MAC)
        self.assertEqual(len(p), 102)
        self.assertEqual(p[:6], b"\xff" * 6)
        self.assertEqual(p[6:12], bytes.fromhex("AABBCCDDEEFF"))
        self.assertEqual(p[6:12] * 16, p[6:])


class Lista(unittest.TestCase):
    def test_ok(self):
        r = wol.clean_targets([{"name": " Trabalho ", "mac": "aa-bb-cc-dd-ee-ff"}])
        self.assertEqual(r, [{"name": "Trabalho", "mac": MAC}])
        self.assertEqual(wol.clean_targets([]), [])

    def test_recusa(self):
        bad = [None, "x", [{"name": "", "mac": MAC}], [{"name": "a" * 31, "mac": MAC}], [{"name": "a\nb", "mac": MAC}],
               [{"name": "a", "mac": "zz"}], [{"name": "a", "mac": MAC, "extra": 1}], ["x"],
               [{"name": "a", "mac": MAC}, {"name": "b", "mac": MAC.lower()}],
               [{"name": str(i), "mac": f"AA:BB:CC:DD:EE:{i:02X}"} for i in range(9)]]
        for v in bad:
            with self.assertRaises(ValueError, msg=repr(v)):
                wol.clean_targets(v)


class Envio(unittest.TestCase):
    def make(self, allow=True, sock=None, t=None):
        self.clock = [100.0]
        self.sock = sock or FakeSock()
        items = [{"name": "Trabalho", "mac": MAC}] if t is None else t
        return wol.Waker(lambda: items, lambda: allow, lambda: self.sock, lambda: self.clock[0], lambda: ["192.168.1.255", "255.255.255.255"])

    def tid(self):
        return wol.target_id(MAC)

    def test_envia_para_cada_broadcast(self):
        w = self.make()
        r = w.send(self.tid())
        self.assertEqual(r, {"sent": True, "n": 2})
        self.assertEqual([a for _d, a in self.sock.sent], [("192.168.1.255", 9), ("255.255.255.255", 9)])
        self.assertEqual(self.sock.sent[0][0], wol.magic_packet(MAC))
        self.assertTrue(self.sock.closed)
        self.assertIn((socket.SOL_SOCKET, socket.SO_BROADCAST, 1), self.sock.opts)

    def test_desligado_nao_envia(self):
        w = self.make(allow=False)
        with self.assertRaises(ValueError):
            w.send(self.tid())
        self.assertEqual(self.sock.sent, [])
        for v in (None, 1, "true"):   # só o booleano true vale
            w2 = wol.Waker(lambda: [{"name": "a", "mac": MAC}], lambda v=v: v, lambda: FakeSock())
            with self.assertRaises(ValueError):
                w2.send(self.tid())

    def test_id_desconhecido(self):
        with self.assertRaises(ValueError):
            self.make().send("00000000")
        with self.assertRaises(ValueError):
            self.make().send(None)

    def test_intervalo(self):
        w = self.make()
        w.send(self.tid())
        with self.assertRaises(ValueError):
            w.send(self.tid())
        self.clock[0] += 3.5
        w.send(self.tid())

    def test_falha_total(self):
        w = self.make(sock=FakeSock(fail=("192.168.1.255", "255.255.255.255")))
        with self.assertRaises(ValueError):
            w.send(self.tid())
        w.sock_factory = lambda: FakeSock()   # falha não conta como envio: pode tentar de novo já
        self.assertTrue(w.send(self.tid())["sent"])

    def test_view_e_lista_corrompida(self):
        v = self.make().view()
        self.assertEqual(v["on"], True)
        self.assertEqual(v["items"][0]["name"], "Trabalho")
        self.assertEqual(self.make(t=[{"name": "", "mac": "x"}]).view()["items"], [])

    def test_log_sem_mac_nem_nome(self):
        w = self.make()
        with self.assertLogs("companion.wol", level="INFO") as cm:
            w.send(self.tid())
        txt = "\n".join(cm.output).upper()
        self.assertNotIn("AA:BB", txt)
        self.assertNotIn("TRABALHO", txt)
        self.assertNotIn("AABBCC", txt)


class Fiacao(unittest.TestCase):
    SRC = (ROOT / "windows" / "server" / "companion_server.py").read_text(encoding="utf-8")

    def test_servidor(self):
        for s in ('"wol.list"', '"wol.set"', '"wol.send"', '"allow_wol": False,', '"wol": CFG.get("allow_wol") is True',
                  'QUIET_ACTIONS = {"wol.list", "wol.set", "wol.send"', "wol.clean_targets(v)", '"wol": True}'):
            self.assertIn(s, self.SRC)

    def test_nao_registra_mac(self):
        self.assertNotIn("log.info(\"wol", self.SRC)


if __name__ == "__main__":
    logging.disable(logging.NOTSET)
    unittest.main()

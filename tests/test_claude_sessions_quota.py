"""Sessões do Claude Code (só metadados) e cota (consulta, atraso, previsão).
Rodar: py -3 tests/test_claude_sessions_quota.py"""
import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "windows" / "server"))
import claude_quota as cq  # noqa: E402
import claude_sessions as cs  # noqa: E402

SECRET = "SEGREDO-DA-CONVERSA-123"


def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat().replace("+00:00", "Z")


class Sess(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.root = Path(self.d.name)
        (self.root / "C--proj-a").mkdir()
        self.f = self.root / "C--proj-a" / "abc.jsonl"
        self.t0 = time.time() - 600

    def line(self, **k):
        return json.dumps(k) + "\n"

    def fill(self):
        t = self.t0
        with open(self.f, "w", encoding="utf-8") as fh:
            fh.write(self.line(type="user", sessionId="abc", cwd=r"C:\Users\User\Documents\meu-app", timestamp=iso(t),
                               message={"role": "user", "content": SECRET}))
            for i, mid in enumerate(("m1", "m1", "m2")):      # m1 repetido por bloco: conta uma vez
                fh.write(self.line(type="assistant", sessionId="abc", cwd=r"C:\Users\User\Documents\meu-app", timestamp=iso(t + 60 * (i + 1)),
                                   message={"id": mid, "model": "claude-opus-5", "content": [{"type": "text", "text": SECRET}],
                                            "usage": {"input_tokens": 10, "output_tokens": 20, "cache_creation_input_tokens": 5, "cache_read_input_tokens": 100}}))

    def test_metadados(self):
        self.fill()
        r = cs.Sessions(self.root).scan()
        s = r["items"][0]
        self.assertEqual((s["id"], s["project"], s["model"]), ("abc", "meu-app", "claude-opus-5"))
        self.assertEqual(s["tokens"], {"in": 20, "out": 40, "cache": 210})
        self.assertAlmostEqual(s["start"], self.t0, delta=1)
        self.assertAlmostEqual(s["last"], self.t0 + 180, delta=1)

    def test_nunca_devolve_texto(self):
        self.fill()
        r = cs.Sessions(self.root).scan()
        self.assertNotIn(SECRET, json.dumps(r))

    def test_incremental_e_linha_incompleta(self):
        self.fill()
        S = cs.Sessions(self.root)
        S.scan()
        with open(self.f, "a", encoding="utf-8") as fh:
            fh.write('{"type":"assistant","message":{"id":"m3","usage":{"input_tokens":1')   # linha pela metade
        self.assertEqual(S.scan()["items"][0]["tokens"]["in"], 20)
        with open(self.f, "a", encoding="utf-8") as fh:
            fh.write(',"output_tokens":2}}}\n')
        self.assertEqual(S.scan()["items"][0]["tokens"]["in"], 21)

    def test_sessao_parada_nao_aparece_e_sem_dado_vira_none(self):
        self.fill()
        old = time.time() - cs.ACTIVE_S - 60
        os.utime(self.f, (old, old))
        self.assertEqual(cs.Sessions(self.root).scan()["items"], [])
        (self.root / "C--proj-a" / "vazia.jsonl").write_text("lixo\n", encoding="utf-8")
        it = cs.Sessions(self.root).scan()["items"][0]
        self.assertIsNone(it["project"])
        self.assertIsNone(it["model"])

    def test_pasta_inexistente(self):
        self.assertFalse(cs.Sessions(self.root / "nao-existe").scan()["available"])


class Quota(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.base = Path(self.d.name)
        self.creds = self.base / "cred.json"
        self.creds.write_text(json.dumps({"claudeAiOauth": {"accessToken": "TOKEN-X", "expiresAt": int((time.time() + 3600) * 1000)}}), encoding="utf-8")
        self.now = [1_000_000.0]
        self.calls = []
        self.reply = (200, {"five_hour": {"utilization": 10, "resets_at": iso(self.now[0] + 3600)},
                            "seven_day": {"utilization": 3.5, "resets_at": iso(self.now[0] + 86400)}}, None)
        self.cfg = {"on": True, "quota_on": True}
        self.q = self.make()

    def make(self):
        def fetch(token):
            self.calls.append(token)
            return self.reply
        return cq.Quota(self.base, lambda: self.cfg, creds_path=self.creds, fetch=fetch, clock=lambda: self.now[0])

    def test_so_consulta_com_widget_na_tela(self):
        self.assertFalse(self.q.due())                       # ninguém olhando
        self.q.seen()
        self.assertTrue(self.q.due())
        self.now[0] += cq.SEEN_S + 1                          # widget saiu da tela
        self.assertFalse(self.q.due())

    def test_desligado_nao_consulta(self):
        self.cfg = {"on": True, "quota_on": False}
        self.q.seen()
        self.assertFalse(self.q.due())
        self.assertEqual(self.q.state()["state"], "off")

    def test_leitura_e_token_nunca_no_estado(self):
        self.assertTrue(self.q.refresh())
        s = self.q.state()
        self.assertEqual(s["state"], "ok")
        self.assertEqual([w["pct"] for w in s["windows"]], [10.0, 3.5])
        self.assertNotIn("TOKEN-X", json.dumps(s))
        self.assertNotIn("TOKEN-X", (self.base / "claude-quota.json").read_text(encoding="utf-8"))

    def test_falha_mantem_ultimo_valor_desatualizado(self):
        self.q.refresh()
        self.now[0] += 400
        self.reply = (0, None, None)
        self.q.refresh()
        s = self.q.state()
        self.assertEqual(s["state"], "stale")
        self.assertEqual(s["windows"][0]["pct"], 10.0)

    def test_sem_nenhuma_leitura_e_sem_dado(self):
        self.reply = (0, None, None)
        self.q.refresh()
        s = self.q.state()
        self.assertEqual(s["state"], "net")
        self.assertIsNone(s["windows"][0]["pct"])

    def test_login_expirado_e_ausente_sem_rede(self):
        self.creds.write_text(json.dumps({"claudeAiOauth": {"accessToken": "T", "expiresAt": 1}}), encoding="utf-8")
        self.assertFalse(self.q.refresh())
        self.assertEqual((self.q.state()["state"], self.calls), ("expired", []))
        self.creds.unlink()
        self.now[0] += 400
        self.q.refresh()
        self.assertEqual((self.q.state()["state"], self.calls), ("nologin", []))

    def test_limite_429_recua(self):
        self.reply = (429, None, 900.0)
        self.q.refresh()
        self.assertGreaterEqual(self.q.next_at - self.now[0], 900)
        self.assertEqual(self.q.err, "limit")

    def test_refresh_manual_no_maximo_1_por_minuto(self):
        self.assertTrue(self.q.refresh(manual=True))
        self.assertFalse(self.q.refresh(manual=True))
        self.assertEqual(len(self.calls), 1)

    def test_previsao_so_com_duas_medicoes(self):
        reset = self.now[0] + 3 * 3600
        def body(p):
            return (200, {"five_hour": {"utilization": p, "resets_at": iso(reset)}}, None)
        self.reply = body(10)
        self.q.refresh()
        self.assertIsNone(self.q.state()["windows"][0]["eta"])       # 1 medição = nada
        self.now[0] += 1800
        self.reply = body(30)
        self.q.refresh()
        eta = self.q.state()["windows"][0]["eta"]
        self.assertIsNotNone(eta)
        self.assertAlmostEqual(eta - self.now[0], 3.5 * 1800, delta=5)   # 20 pontos em 30 min: faltam 70 -> 105 min
        # reset antes de acabar: não prevê
        self.now[0] += 1800
        self.reply = body(31)
        self.q.refresh()
        self.assertIsNone(self.q.state()["windows"][0]["eta"])

    def test_previsao_exige_intervalo_e_alta(self):
        h = [{"t": 0, "k": "five_hour", "p": 10, "r": 99999}, {"t": 60, "k": "five_hour", "p": 20, "r": 99999}]
        self.assertIsNone(cq.forecast(h, "five_hour", 60))                 # só 1 min entre as duas
        h = [{"t": 0, "k": "five_hour", "p": 20, "r": 99999}, {"t": 1200, "k": "five_hour", "p": 20, "r": 99999}]
        self.assertIsNone(cq.forecast(h, "five_hour", 1200))               # parado
        h = [{"t": 0, "k": "five_hour", "p": 10, "r": 5000}, {"t": 1200, "k": "five_hour", "p": 20, "r": 99999}]
        self.assertIsNone(cq.forecast(h, "five_hour", 1200))               # janelas diferentes

    def test_resposta_estranha_vira_sem_dado(self):
        self.reply = (200, {"five_hour": {"utilization": "alto"}, "seven_day": {"utilization": 400}}, None)
        self.assertFalse(self.q.refresh())
        self.assertIsNone(self.q.state()["windows"][0]["pct"])

    def test_janela_que_virou_nao_mostra_valor_velho(self):
        self.q.refresh()
        self.now[0] += 7200            # passou o reset de 5 h (3600)
        s = self.q.state()
        self.assertIsNone(s["windows"][0]["pct"])
        self.assertEqual(s["windows"][1]["pct"], 3.5)

    def test_recarrega_do_disco(self):
        self.q.refresh()
        q2 = self.make()
        self.assertEqual(q2.state()["windows"][0]["pct"], 10.0)


if __name__ == "__main__":
    unittest.main()

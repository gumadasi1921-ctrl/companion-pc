"""Instalar/remover o hook no settings.json do Claude Code: preserva hooks de outros (graphify), backup,
formato do comando (só curl.exe, sem "timeout" do Unix), prazos, recusa de arquivo inválido.
Rodar: py -3 tests/test_claude_hook.py"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "windows" / "server"))
import claude_hook as ch  # noqa: E402

GRAPHIFY = {"matcher": "Bash", "hooks": [{"type": "command", "command": "graphify hint", "timeout": 5}]}
OTHER_STOP = {"hooks": [{"type": "command", "command": "echo fim"}]}


class T(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.p = Path(self.d.name) / "settings.json"
        self.addCleanup(self.d.cleanup)

    def write(self, obj):
        self.p.write_text(json.dumps(obj), encoding="utf-8")

    def read(self):
        return json.loads(self.p.read_text(encoding="utf-8"))

    def test_instala_preserva_e_backup(self):
        orig = {"model": "x", "hooks": {"PreToolUse": [GRAPHIFY], "Stop": [OTHER_STOP]}}
        self.write(orig)
        st = ch.install(self.p, 8772, 60)
        self.assertTrue(st["installed"] and st["current"] and st["backup"])
        d = self.read()
        self.assertEqual(d["model"], "x")
        self.assertEqual(d["hooks"]["PreToolUse"], [GRAPHIFY])               # graphify intacto
        self.assertIn(OTHER_STOP, d["hooks"]["Stop"])                         # hook alheio do mesmo evento fica
        self.assertEqual(len(d["hooks"]["Stop"]), 2)
        self.assertEqual(json.loads((self.p.with_name(ch.BAK)).read_text(encoding="utf-8")), orig)

    def test_comando_e_prazos(self):
        ch.install(self.p, 8772, 60)
        h = self.read()["hooks"]
        perm = h["PermissionRequest"][0]["hooks"][0]
        self.assertEqual(perm["timeout"], 75)                                 # > timeout_s: o Claude Code não corta antes
        self.assertIn("--max-time 65", perm["command"])                       # timeout_s + 5
        for ev in ("PostToolUse", "Stop", "UserPromptSubmit"):
            e = h[ev][0]["hooks"][0]
            self.assertIn("--max-time 3 ", e["command"])
            self.assertEqual(e["timeout"], 10)
        for ev in h:
            c = h[ev][0]["hooks"][0]["command"]
            self.assertTrue(c.startswith("curl"), c)
            self.assertTrue(c.endswith("|| exit 0"), c)
            self.assertNotRegex(c, r"(^|[\s;&|])timeout(\s|$)")               # nada do comando "timeout"
            self.assertIn("127.0.0.1:8772/hook/claude/", c)

    def test_instalar_de_novo_nao_duplica_e_muda_prazo(self):
        ch.install(self.p, 8772, 60)
        st = ch.install(self.p, 8772, 90)
        d = self.read()["hooks"]
        self.assertTrue(all(len(v) == 1 for v in d.values()))
        self.assertEqual(d["PermissionRequest"][0]["hooks"][0]["timeout"], 105)
        self.assertTrue(st["current"])
        self.assertFalse(ch.status(self.p, 8772, 60)["current"])              # prazo mudou na config: pede reinstalar

    def test_remove_so_o_nosso(self):
        orig = {"hooks": {"PreToolUse": [GRAPHIFY], "Stop": [OTHER_STOP]}}
        self.write(orig)
        ch.install(self.p, 8772, 60)
        st = ch.remove(self.p)
        self.assertFalse(st["installed"] or st["partial"])
        self.assertEqual(self.read(), orig)

    def test_remove_sem_arquivo(self):
        self.assertFalse(ch.remove(self.p)["exists"])
        self.assertFalse(self.p.exists())

    def test_cria_arquivo_novo(self):
        st = ch.install(self.p, 8772, 60)
        self.assertTrue(st["installed"])
        self.assertFalse(st["backup"])                                        # nada para copiar

    def test_recusa_json_invalido_sem_tocar(self):
        self.p.write_text("{ nao e json", encoding="utf-8")
        with self.assertRaises(ValueError):
            ch.install(self.p, 8772, 60)
        self.assertEqual(self.p.read_text(encoding="utf-8"), "{ nao e json")
        self.assertIn("error", ch.status(self.p, 8772, 60))

    def test_recusa_formato_estranho_sem_tocar(self):
        bad = {"hooks": {"Stop": "texto"}}
        self.write(bad)
        with self.assertRaises(ValueError):
            ch.install(self.p, 8772, 60)
        self.assertEqual(self.read(), bad)

    def test_backup_guarda_o_original_da_primeira_vez(self):
        self.write({"a": 1})
        ch.install(self.p, 8772, 60)
        ch.install(self.p, 8772, 90)
        self.assertEqual(json.loads(self.p.with_name(ch.BAK).read_text(encoding="utf-8")), {"a": 1})

    def test_hook_do_repo_do_graphify_nao_e_tocado(self):
        repo = ROOT / ".claude" / "settings.json"
        before = repo.read_bytes() if repo.exists() else None
        ch.install(self.p, 8772, 60)                                          # usa só o arquivo temporário
        self.assertEqual(repo.read_bytes() if repo.exists() else None, before)


if __name__ == "__main__":
    unittest.main()

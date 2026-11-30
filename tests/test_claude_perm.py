"""Permissões do Claude Code pelo celular: broker + ouvinte HTTP com hook SIMULADO (e curl.exe real, se houver).
Casos: Permitir, Negar, tempo esgotado, celular desconectado, desligado, só longe do teclado, 2 pedidos ao
mesmo tempo (o loop não trava), cartão retirado pelo PostToolUse/Stop, hook que some.
Rodar: py -3 tests/test_claude_perm.py"""
import asyncio
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "windows" / "server"))
import claude_perm as cp  # noqa: E402

CFG = {"on": True, "perm_on": True, "timeout_s": 10, "away_only": False, "away_min": 1, "quota_on": False}


def payload(cmd="npm test", sess="s1", tool="Bash", cwd=r"C:\Users\User\Documents\meu-projeto"):
    return {"hook_event_name": "PermissionRequest", "session_id": sess, "cwd": cwd, "tool_name": tool,
            "tool_input": {"command": cmd}}


class Rig:
    def __init__(self, cfg=None, online=True, idle=0):
        self.cfg = dict(CFG, **(cfg or {}))
        self.online, self.idle = online, idle
        self.changes = 0
        self.broker = cp.Broker(lambda: self.cfg, lambda: self.online, lambda: self.idle, notify=self._n)
        self.srv = cp.HookServer(self.broker, port=0)

    def _n(self):
        self.changes += 1

    async def __aenter__(self):
        s = await self.srv.start()
        self.port = s.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *a):
        await self.srv.stop()

    async def hook(self, path, body, keep=False):
        """Hook simulado: POST como o curl faria; devolve (status, corpo) ou (reader, writer) com keep."""
        r, w = await asyncio.open_connection("127.0.0.1", self.port)
        raw = json.dumps(body).encode()
        w.write(f"POST {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {len(raw)}\r\n\r\n".encode() + raw)
        await w.drain()
        if keep:
            return r, w
        data = await r.read()
        w.close()
        head, _, b = data.partition(b"\r\n\r\n")
        return int(head.split()[1]), b

    async def wait_pending(self, n, secs=3):
        for _ in range(int(secs * 100)):
            if len(self.broker.pending) >= n:
                return
            await asyncio.sleep(0.01)
        raise AssertionError("pedido não apareceu")


def run(coro):
    return asyncio.run(coro)


def decision(b):
    return json.loads(b)["hookSpecificOutput"]["decision"]["behavior"]


class Decisions(unittest.TestCase):
    def test_permitir(self):
        async def go():
            async with Rig() as g:
                t = asyncio.create_task(g.hook(cp.PATH_PERM, payload()))
                await g.wait_pending(1)
                card = g.broker.public()[0]
                self.assertEqual((card["project"], card["tool"], card["kind"], card["detail"]), ("meu-projeto", "Bash", "cmd", "npm test"))
                self.assertTrue(g.broker.answer(card["id"], True))
                st, b = await t
                self.assertEqual((st, decision(b)), (200, "allow"))
                self.assertEqual(g.broker.public(), [])
        run(go())

    def test_negar(self):
        async def go():
            async with Rig() as g:
                t = asyncio.create_task(g.hook(cp.PATH_PERM, payload()))
                await g.wait_pending(1)
                g.broker.answer(g.broker.public()[0]["id"], False)
                st, b = await t
                self.assertEqual(decision(b), "deny")
                self.assertEqual(json.loads(b)["hookSpecificOutput"]["hookEventName"], "PermissionRequest")
        run(go())

    def test_tempo_esgotado_nao_decide(self):
        async def go():
            async with Rig({"timeout_s": 10}) as g:
                g.broker.get_cfg = lambda: dict(CFG, timeout_s=10)
                # prazo curto de verdade: relógio normal, mas o cfg mínimo é 10 s; troca o prazo no pedido
                orig = cp.cfg_of
                cp.cfg_of = lambda raw: dict(orig(raw), timeout_s=0.3)
                try:
                    st, b = await g.hook(cp.PATH_PERM, payload())
                finally:
                    cp.cfg_of = orig
                self.assertEqual((st, b), (200, b""))          # resposta vazia = o terminal pergunta
                self.assertEqual(g.broker.stats["timeout"], 1)
                self.assertEqual(g.broker.pending, {})
        run(go())

    def test_celular_desconectado(self):
        async def go():
            async with Rig(online=False) as g:
                st, b = await asyncio.wait_for(g.hook(cp.PATH_PERM, payload()), 2)   # responde na hora
                self.assertEqual((st, b), (200, b""))
                self.assertEqual(g.broker.stats["skipped"], 1)
        run(go())

    def test_desligado(self):
        for cfg in ({"on": False}, {"perm_on": False}):
            async def go():
                async with Rig(cfg) as g:
                    st, b = await asyncio.wait_for(g.hook(cp.PATH_PERM, payload()), 2)
                    self.assertEqual(b, b"")
            run(go())

    def test_so_longe_do_teclado(self):
        async def go():
            async with Rig({"away_only": True}, idle=20) as g:      # mexeu há 20 s: não decide
                st, b = await asyncio.wait_for(g.hook(cp.PATH_PERM, payload()), 2)
                self.assertEqual(b, b"")
            async with Rig({"away_only": True}, idle=90) as g:      # parado há 90 s: pergunta no celular
                t = asyncio.create_task(g.hook(cp.PATH_PERM, payload()))
                await g.wait_pending(1)
                g.broker.answer(g.broker.public()[0]["id"], True)
                self.assertEqual(decision((await t)[1]), "allow")
        run(go())

    def test_dois_pedidos_ao_mesmo_tempo(self):
        async def go():
            async with Rig() as g:
                t1 = asyncio.create_task(g.hook(cp.PATH_PERM, payload("cmd um", sess="a")))
                t2 = asyncio.create_task(g.hook(cp.PATH_PERM, payload("cmd dois", sess="b")))
                await g.wait_pending(2)
                # o loop segue livre: outro pedido e a lista respondem enquanto os dois esperam
                st, _ = await asyncio.wait_for(g.hook(cp.PATH_DONE, {"hook_event_name": "Stop", "session_id": "zzz"}), 1)
                self.assertEqual(st, 200)
                cards = {c["detail"]: c["id"] for c in g.broker.public()}
                self.assertEqual(set(cards), {"cmd um", "cmd dois"})
                g.broker.answer(cards["cmd dois"], False)          # responde fora de ordem
                self.assertEqual(decision((await t2)[1]), "deny")
                self.assertFalse(t1.done())
                g.broker.answer(cards["cmd um"], True)
                self.assertEqual(decision((await t1)[1]), "allow")
        run(go())


class Withdraw(unittest.TestCase):
    def test_post_tool_use_so_o_mesmo_pedido(self):
        async def go():
            async with Rig() as g:
                t1 = asyncio.create_task(g.hook(cp.PATH_PERM, payload("a")))
                t2 = asyncio.create_task(g.hook(cp.PATH_PERM, payload("b")))
                await g.wait_pending(2)
                done = {"hook_event_name": "PostToolUse", "session_id": "s1", "tool_name": "Bash", "tool_input": {"command": "a"}}
                await g.hook(cp.PATH_DONE, done)
                self.assertEqual((await t1)[1], b"")
                self.assertEqual([c["detail"] for c in g.broker.public()], ["b"])
                await g.hook(cp.PATH_DONE, {"hook_event_name": "Stop", "session_id": "s1"})
                self.assertEqual((await t2)[1], b"")
                self.assertEqual(g.broker.public(), [])
        run(go())

    def test_hook_que_some_retira_o_cartao(self):
        async def go():
            async with Rig() as g:
                r, w = await g.hook(cp.PATH_PERM, payload(), keep=True)
                await g.wait_pending(1)
                w.close()                                            # terminal respondeu: o Claude Code matou o curl
                for _ in range(200):
                    if not g.broker.pending:
                        break
                    await asyncio.sleep(0.01)
                self.assertEqual(g.broker.pending, {})
        run(go())


class Safety(unittest.TestCase):
    def test_recusa_origin_get_e_lixo(self):
        async def go():
            async with Rig() as g:
                for raw in (b"GET /hook/claude/perm HTTP/1.1\r\n\r\n",
                            b"POST /hook/claude/perm HTTP/1.1\r\nOrigin: https://x.com\r\nContent-Length: 2\r\n\r\n{}",
                            b"POST /hook/claude/perm HTTP/1.1\r\nContent-Length: 3\r\n\r\nxxx"):
                    r, w = await asyncio.open_connection("127.0.0.1", g.port)
                    w.write(raw)
                    await w.drain()
                    self.assertIn(b" 400 ", await r.read())
                    w.close()
                self.assertEqual(g.broker.pending, {})
        run(go())

    def test_cartao_sem_segredo_alem_do_pedido(self):
        async def go():
            async with Rig() as g:
                t = asyncio.create_task(g.hook(cp.PATH_PERM, {**payload("x" * 900), "transcript_path": "C:/secreto.jsonl"}))
                await g.wait_pending(1)
                card = g.broker.public()[0]
                self.assertLessEqual(len(card["detail"]), cp.DETAIL_MAX)
                self.assertNotIn("secreto", json.dumps(card))
                g.broker.answer(card["id"], True)
                await t
        run(go())

    def test_clean_cfg_padrao_desligado(self):
        c = cp.clean_cfg(None)
        self.assertEqual((c["on"], c["perm_on"], c["quota_on"], c["timeout_s"]), (False, False, False, 60))
        for bad in ({"timeout_s": 5}, {"on": 1}, {"x": 1}, {"away_min": 0}):
            with self.assertRaises(ValueError):
                cp.clean_cfg(bad)


@unittest.skipUnless(shutil.which("curl.exe") or shutil.which("curl"), "sem curl")
class CurlReal(unittest.TestCase):
    def test_curl_com_o_comando_do_hook(self):
        import claude_hook as ch

        async def go():
            async with Rig() as g:
                cmd = ch.command(g.port, cp.PATH_PERM, 15)
                self.assertNotIn("timeout ", cmd.replace("--max-time", ""))
                self.assertTrue(cmd.endswith("|| exit 0"))
                loop = asyncio.get_running_loop()
                proc = await loop.run_in_executor(None, lambda: subprocess.Popen(
                    cmd, shell=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE))
                proc.stdin.write(json.dumps(payload()).encode())
                proc.stdin.close()
                await g.wait_pending(1)
                g.broker.answer(g.broker.public()[0]["id"], True)
                out = await loop.run_in_executor(None, proc.stdout.read)
                self.assertEqual(decision(out), "allow")
                await loop.run_in_executor(None, proc.wait)
                proc.stdout.close()
                proc.stderr.close()
        run(go())


if __name__ == "__main__":
    unittest.main()

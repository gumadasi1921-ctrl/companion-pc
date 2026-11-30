"""Claude Code pelo celular, ao vivo numa CÓPIA do servidor (pasta temporária, portas de teste): celular de verdade
(WebSocket), hook de verdade (o MESMO comando curl.exe que o instalador grava). Permitir, Negar, 2 pedidos ao
mesmo tempo (o servidor segue respondendo), celular desconectado (resposta na hora), tempo esgotado (10 s),
e o log sem comando nem token. Não toca no ~/.claude real.
Rodar: py -3 tests/test_claude_live.py"""
import asyncio
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "windows" / "server"
sys.path.insert(0, str(SRC))
import claude_hook as ch  # noqa: E402
import claude_perm as cp  # noqa: E402

PORT, HPORT = 8798, 8799
TOKEN, PANEL = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
SECRET_CMD = "echo SEGREDO-NO-COMANDO-987"


def hook_cmd(path, tmax):
    return subprocess.Popen(ch.command(HPORT, path, tmax), shell=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def feed(proc, body):
    proc.stdin.write(json.dumps(body).encode())
    proc.stdin.close()


def out(proc):
    o = proc.stdout.read()
    proc.wait()
    proc.stdout.close()
    proc.stderr.close()
    return o


def req_body(cmd, sess="live1"):
    return {"hook_event_name": "PermissionRequest", "session_id": sess, "cwd": r"C:\Users\User\Documents\proj-teste",
            "tool_name": "Bash", "tool_input": {"command": cmd}}


async def recv_until(ws, pred, timeout):
    end = time.time() + timeout
    while time.time() < end:
        try:
            m = json.loads(await asyncio.wait_for(ws.recv(), max(0.1, end - time.time())))
        except asyncio.TimeoutError:
            break
        if pred(m):
            return m
    return None


async def call(ws, n, a, **p):
    await ws.send(json.dumps({"t": "req", "id": n, "a": a, "p": p}))
    return await recv_until(ws, lambda m: m.get("t") == "res" and m.get("id") == n, 10)


async def connect():
    ws = await websockets.connect(f"ws://127.0.0.1:{PORT}")
    await ws.send(json.dumps({"t": "hello", "token": TOKEN}))
    return ws


async def run():
    fails = []
    loop = asyncio.get_running_loop()

    def check(name, cond, extra=""):
        print(("OK   " if cond else "FALHA"), name, extra)
        if not cond:
            fails.append(name)

    async def finish(proc):
        return await loop.run_in_executor(None, out, proc)

    ph = await connect()
    w = await recv_until(ph, lambda m: m.get("t") == "welcome", 8)
    check("welcome anuncia features.claude", bool(w) and w["features"].get("claude") is True)
    m = await recv_until(ph, lambda m: m.get("t") == "claude", 8)
    check("celular recebe o estado ao conectar (ligado, sem pendentes)", bool(m) and m["d"]["on"] and m["d"]["pending"] == [])

    # Permitir
    p = hook_cmd(cp.PATH_PERM, 15)
    feed(p, req_body(SECRET_CMD))
    m = await recv_until(ph, lambda m: m.get("t") == "claude" and m["d"]["pending"], 8)
    check("cartão chega ao celular com projeto, ferramenta e comando", bool(m) and m["d"]["pending"][0]["project"] == "proj-teste"
          and m["d"]["pending"][0]["detail"] == SECRET_CMD and m["d"]["pending"][0]["tool"] == "Bash")
    pid = m["d"]["pending"][0]["id"]
    r = await call(ph, 1, "claude.answer", id=pid, allow=True)
    check("claude.answer ok", bool(r) and r["ok"] and r["d"]["ok"] if r and "d" in r else bool(r and r.get("ok")), str(r))
    o = await finish(p)
    check("hook recebe allow", b'"behavior": "allow"' in o, o.decode()[:120])
    m = await recv_until(ph, lambda m: m.get("t") == "claude" and not m["d"]["pending"], 5)
    check("cartão some do celular", bool(m))

    # Negar
    p = hook_cmd(cp.PATH_PERM, 15)
    feed(p, req_body("rm -rf x"))
    m = await recv_until(ph, lambda m: m.get("t") == "claude" and m["d"]["pending"], 8)
    await call(ph, 2, "claude.answer", id=m["d"]["pending"][0]["id"], allow=False)
    o = await finish(p)
    check("hook recebe deny", b'"behavior": "deny"' in o, o.decode()[:120])

    # 2 pedidos ao mesmo tempo
    pa, pb = hook_cmd(cp.PATH_PERM, 15), hook_cmd(cp.PATH_PERM, 15)
    feed(pa, req_body("um", "A"))
    feed(pb, req_body("dois", "B"))
    m = await recv_until(ph, lambda m: m.get("t") == "claude" and len(m["d"]["pending"]) == 2, 8)
    check("2 cartões ao mesmo tempo", bool(m))
    t0 = time.time()
    r = await call(ph, 3, "claude.get")
    check("servidor segue respondendo com 2 pedidos esperando", bool(r) and time.time() - t0 < 2, f"{time.time() - t0:.2f}s")
    ids = {c["detail"]: c["id"] for c in m["d"]["pending"]}
    await call(ph, 4, "claude.answer", id=ids["dois"], allow=False)
    await call(ph, 5, "claude.answer", id=ids["um"], allow=True)
    oa, ob = await asyncio.gather(finish(pa), finish(pb))
    check("cada hook recebe a sua resposta", b'"allow"' in oa and b'"deny"' in ob)

    # tempo esgotado (cfg timeout_s = 10)
    p = hook_cmd(cp.PATH_PERM, 15)
    feed(p, req_body("ninguem responde"))
    t0 = time.time()
    o = await finish(p)
    dt = time.time() - t0
    check("tempo esgotado: resposta vazia (terminal pergunta)", o == b"" and 8 < dt < 14, f"{dt:.1f}s")

    # celular desconectado
    await ph.close()
    await asyncio.sleep(1.0)
    t0 = time.time()
    p = hook_cmd(cp.PATH_PERM, 15)
    feed(p, req_body("sem celular"))
    o = await finish(p)
    check("celular desconectado: vazio e na hora", o == b"" and time.time() - t0 < 3, f"{time.time() - t0:.1f}s")
    return fails


def main():
    tmp = Path(tempfile.mkdtemp(prefix="companion-test-"))
    srv = tmp / "server"
    shutil.copytree(SRC, srv, ignore=shutil.ignore_patterns("__pycache__", "*.log", "config.json", "tasks.json", "work*.json", "pomodoro*.json", "claude-quota.json"))
    (srv / "config.json").write_text(json.dumps({
        "token": TOKEN, "panel_token": PANEL, "claude": {"on": True, "perm_on": True, "timeout_s": 10},
        "web": {"host": "127.0.0.1", "port": PORT, "adb_reverse": False, "adb_path": ""}}), encoding="utf-8")
    env = dict(os.environ, COMPANION_CLAUDE_PORT=str(HPORT), COMPANION_INSTANCE_SUFFIX="-claudetest")
    p = subprocess.Popen([sys.executable, "companion_server.py", "--console"], cwd=srv, env=env,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                socket.create_connection(("127.0.0.1", PORT), 0.5).close()
                socket.create_connection(("127.0.0.1", HPORT), 0.5).close()
                break
            except OSError:
                time.sleep(0.5)
        else:
            print("servidor de teste não subiu")
            return 2
        fails = asyncio.run(run())
        log = (srv / "companion-server.log").read_text(encoding="utf-8", errors="replace")
        for secret, what in ((TOKEN, "token"), (PANEL, "panel_token"), ("SEGREDO-NO-COMANDO", "comando do cartão"), ("proj-teste", "projeto")):
            ok = secret not in log
            print(("OK   " if ok else "FALHA"), f"log sem {what}")
            if not ok:
                fails.append("log " + what)
        print("\n".join(ln for ln in log.splitlines() if "Claude" in ln or "Traceback" in ln))
        return 1 if fails else 0
    finally:
        p.kill()
        p.wait()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())

"""Teste ao vivo (cópia do servidor em outra porta): o aviso da agenda ESPERA o foco do Pomodoro.
agenda.json já traz um compromisso que começa em 10 min (aviso de 15 min); o endereço do calendário é falso (a releitura falha e mantém
a leitura salva). Com o foco rodando nenhum agenda.soon pode chegar (o loop passa a cada 20 s); ao pausar, ele chega uma vez só.
Só log/estado, sem tela. ~90 s. Rodar: py -3 tests/test_agenda_focus_live.py"""
import asyncio
import hashlib
import json
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import websockets

SRC = Path(__file__).resolve().parent.parent / "windows" / "server"
PORT = 8797
TOKEN, PANEL = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
FAKE_URL = "https://127.0.0.1:1/segredo-agenda/basic.ics"
TITLE = "Titulo-secreto-da-reuniao"


async def recv_until(ws, pred, timeout):
    end = time.time() + timeout
    seen = []
    while time.time() < end:
        try:
            m = json.loads(await asyncio.wait_for(ws.recv(), max(0.1, end - time.time())))
        except asyncio.TimeoutError:
            break
        seen.append(m)
        if pred(m):
            return m, seen
    return None, seen


async def req(ws, a, **p):
    await ws.send(json.dumps({"t": "req", "id": 7, "a": a, "p": p}))
    m, _ = await recv_until(ws, lambda m: m.get("t") == "res" and m.get("id") == 7, 5)
    return m


async def run():
    fails = []

    def check(name, cond, extra=""):
        print(("OK   " if cond else "FALHA"), name, extra)
        if not cond:
            fails.append(name)

    phone = await websockets.connect(f"ws://127.0.0.1:{PORT}")
    await phone.send(json.dumps({"t": "hello", "token": TOKEN}))
    m, _ = await recv_until(phone, lambda m: m.get("t") == "agenda", 8)
    check("agenda carregada do agenda.json (compromisso em 10 min)", bool(m) and bool(m["d"]["next"]) and m["d"]["next"]["title"] == TITLE and 0 < m["d"]["next"]["start"] - m["d"]["now"] <= 700)
    r = await req(phone, "pomo.start")
    check("foco rodando", bool(r) and r["ok"] and r["d"]["phase"] == "focus" and r["d"]["running"] and r["d"]["focus"]["on"] is True, str(r and r["d"].get("focus")))
    t0 = time.time()
    soon, seen = await recv_until(phone, lambda m: m.get("kind") == "agenda.soon", 50)   # >= 2 passadas do loop (20 s)
    check("durante o foco NENHUM aviso da agenda chega (50 s)", soon is None, f"{time.time() - t0:.0f}s, {len(seen)} mensagens")
    r = await req(phone, "pomo.pause")
    check("foco pausado", bool(r) and r["ok"] and not r["d"]["running"] and r["d"]["focus"]["on"] is False)
    soon, _ = await recv_until(phone, lambda m: m.get("kind") == "agenda.soon", 35)
    check("na pausa o aviso chega (compromisso ainda não começou)", bool(soon) and soon.get("title") == TITLE and 1 <= soon.get("minutes", 0) <= 15, str(soon and soon.get("minutes")))
    again, _ = await recv_until(phone, lambda m: m.get("kind") == "agenda.soon", 25)
    check("e só uma vez", again is None)
    return fails


def main():
    tmp = Path(tempfile.mkdtemp(prefix="companion-test-"))
    srv = tmp / "server"
    shutil.copytree(SRC, srv, ignore=shutil.ignore_patterns("__pycache__", "*.log", "config.json", "tasks.json", "work*.json", "pomodoro*.json", "agenda.json"))
    (srv / "config.json").write_text(json.dumps({
        "token": TOKEN, "panel_token": PANEL, "web": {"host": "127.0.0.1", "port": PORT, "adb_reverse": False, "adb_path": ""},
        "agenda": {"on": True, "notify_min": 15, "sources": [{"id": "t1", "name": "", "url": FAKE_URL, "on": True}]}}), encoding="utf-8")
    now = int(time.time())
    (srv / "agenda.json").write_text(json.dumps({"v": 1, "at": now, "name": "", "skipped": 0, "cal": [],
        "items": [{"id": hashlib.sha1(b"x").hexdigest()[:10], "title": TITLE, "start": now + 600, "end": now + 2400, "link": None}]}), encoding="utf-8")
    p = subprocess.Popen([sys.executable, "companion_server.py", "--console"], cwd=srv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                socket.create_connection(("127.0.0.1", PORT), 0.5).close()
                break
            except OSError:
                time.sleep(0.5)
        else:
            print("servidor de teste não subiu")
            return 2
        fails = asyncio.run(run())
        log = (srv / "companion-server.log").read_text(encoding="utf-8", errors="replace")
        for secret, what in ((TOKEN, "token"), (PANEL, "panel_token"), ("segredo-agenda", "URL do calendário"), (TITLE, "título da reunião")):
            ok = secret not in log
            print(("OK   " if ok else "FALHA"), f"log sem {what}")
            if not ok:
                fails.append("log " + what)
        print("\n".join(ln for ln in log.splitlines() if "genda" in ln or "reunião" in ln or "Traceback" in ln))
        return 1 if fails else 0
    finally:
        p.kill()
        p.wait()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())

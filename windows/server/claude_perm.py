"""Permissões do Claude Code pelo celular (hook PermissionRequest).

Lógica traduzida da ideia do PhoneBox (MIT, © 2026 Ersin KOÇ; ver docs/DESIGN.md), reescrita em Python:
o hook do Claude Code chama o PC por curl.exe, o PC mostra um cartão no celular e devolve a decisão.
Sem celular, sem resposta no prazo, desligado ou "só longe do teclado" sem estar longe = SEM decisão
(resposta vazia): o Claude Code pergunta no terminal como sempre.

Tudo roda no loop asyncio (nada trava o servidor; vários pedidos ao mesmo tempo). O ouvinte HTTP é próprio
(só 127.0.0.1, POST com corpo) porque o servidor do app (websockets) não lê corpo de POST.
Texto do comando/arquivo só vai ao celular pareado; nunca ao log.
"""
import asyncio
import hashlib
import json
import os
import time
import uuid

DEFAULT_PORT = 8772
PATH_PERM = "/hook/claude/perm"
PATH_DONE = "/hook/claude/done"
MAX_BODY = 1_000_000
DETAIL_MAX = 400

DEFAULTS = {"on": False, "perm_on": False, "timeout_s": 60, "away_only": False, "away_min": 1, "quota_on": False}


def clean_cfg(v, cur=None):
    """Valida o config.json "claude". Tudo desligado por padrão."""
    base = dict(DEFAULTS)
    if isinstance(cur, dict):
        base.update({k: cur[k] for k in DEFAULTS if k in cur})
    if v is None:
        return {k: base[k] for k in DEFAULTS}
    if not isinstance(v, dict) or set(v) - set(DEFAULTS):
        raise ValueError("Claude: formato inválido")
    out = dict(base)
    for k in ("on", "perm_on", "away_only", "quota_on"):
        if k in v:
            if not isinstance(v[k], bool):
                raise ValueError("Claude: valor inválido")
            out[k] = v[k]
    for k, lo, hi in (("timeout_s", 10, 600), ("away_min", 1, 60)):
        if k in v:
            if isinstance(v[k], bool) or not isinstance(v[k], int) or not lo <= v[k] <= hi:
                raise ValueError(f"Claude: {k} fora de {lo}-{hi}")
            out[k] = v[k]
    return {k: out[k] for k in DEFAULTS}


def cfg_of(raw):
    try:
        return clean_cfg(None, raw if isinstance(raw, dict) else None)
    except ValueError:
        return dict(DEFAULTS)


def _s(v, n=DETAIL_MAX):
    v = v if isinstance(v, str) else ""
    v = " ".join(v.split())
    return v if len(v) <= n else v[: n - 1] + "…"


def input_key(tool, tool_input):
    """Identifica o MESMO pedido no PostToolUse (mesma ferramenta e mesma entrada)."""
    try:
        raw = json.dumps(tool_input, sort_keys=True, ensure_ascii=False)
    except (TypeError, ValueError):
        raw = repr(tool_input)
    return hashlib.sha1((str(tool) + "\0" + raw).encode("utf-8", "replace")).hexdigest()[:16]


def describe(tool, ti):
    """(tipo, texto) para o cartão: o comando, o arquivo ou, no resto, os nomes dos campos (nunca inventa)."""
    ti = ti if isinstance(ti, dict) else {}
    if isinstance(ti.get("command"), str):
        return "cmd", _s(ti["command"])
    for k in ("file_path", "path", "notebook_path"):
        if isinstance(ti.get(k), str):
            return "file", _s(ti[k])
    for k in ("url", "pattern", "query", "description"):
        if isinstance(ti.get(k), str):
            return "other", _s(ti[k])
    return "other", ""


class Broker:
    """Pedidos pendentes. clock injetável (testes). notify() é chamado (sem await) quando a lista muda."""

    def __init__(self, get_cfg, online_fn, idle_fn, notify=None, clock=time.time):
        self.get_cfg, self.online_fn, self.idle_fn = get_cfg, online_fn, idle_fn
        self.notify = notify or (lambda: None)
        self.clock = clock
        self.pending = {}     # id -> {card..., fut, session, key}
        self.stats = {"allow": 0, "deny": 0, "timeout": 0, "skipped": 0, "withdrawn": 0}

    # ---- decisão sobre o pedido do hook ----
    def skip_reason(self):
        c = cfg_of(self.get_cfg())
        if not (c["on"] and c["perm_on"]):
            return "desligado"
        if not self.online_fn():
            return "sem celular"
        if c["away_only"]:
            try:
                idle = float(self.idle_fn())
            except Exception:  # noqa: BLE001
                idle = 0.0
            if idle < c["away_min"] * 60:
                return "no teclado"
        return None

    async def request(self, payload, gone=None):
        """Devolve "allow" | "deny" | None (= sem decisão). `gone` = awaitable que termina se o hook sumiu."""
        if not isinstance(payload, dict) or payload.get("hook_event_name") not in (None, "PermissionRequest"):
            return None
        why = self.skip_reason()
        if why:
            self.stats["skipped"] += 1
            return None
        c = cfg_of(self.get_cfg())
        tool = _s(payload.get("tool_name"), 60) or "?"
        ti = payload.get("tool_input")
        kind, detail = describe(tool, ti)
        cwd = payload.get("cwd") if isinstance(payload.get("cwd"), str) else ""
        project = os.path.basename(cwd.rstrip("\\/")) if cwd else ""
        now = self.clock()
        pid = uuid.uuid4().hex[:12]
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        self.pending[pid] = {"id": pid, "project": _s(project, 60), "tool": tool, "kind": kind, "detail": detail,
                             "at": now, "ends_at": now + c["timeout_s"], "fut": fut,
                             "session": _s(payload.get("session_id"), 80), "key": input_key(tool, ti)}
        self.notify()
        waiters = [fut]
        gone_task = asyncio.ensure_future(gone) if gone is not None else None
        if gone_task:
            waiters.append(gone_task)
        try:
            done, _ = await asyncio.wait(waiters, timeout=c["timeout_s"], return_when=asyncio.FIRST_COMPLETED)
            if fut in done and not fut.cancelled():
                res = fut.result()
                self.stats[res] = self.stats.get(res, 0) + 1
                return res
            if not done:
                self.stats["timeout"] += 1
            return None
        finally:
            if gone_task and not gone_task.done():
                gone_task.cancel()
            self.pending.pop(pid, None)
            self.notify()

    def answer(self, pid, allow):
        p = self.pending.get(pid)
        if not p or p["fut"].done():
            return False
        p["fut"].set_result("allow" if allow else "deny")
        return True

    def withdraw(self, session, key=None):
        """O Claude Code seguiu em frente (terminal respondeu, ferramenta rodou, turno acabou): o cartão some."""
        n = 0
        for p in list(self.pending.values()):
            if p["session"] == session and (key is None or p["key"] == key) and not p["fut"].done():
                p["fut"].cancel()
                n += 1
        self.stats["withdrawn"] += n
        return n

    def public(self):
        now = self.clock()
        return [{"id": p["id"], "project": p["project"], "tool": p["tool"], "kind": p["kind"],
                 "detail": p["detail"], "ends_in": max(0, int(p["ends_at"] - now))}
                for p in sorted(self.pending.values(), key=lambda x: x["at"])]

    def count_for(self, session):
        return sum(1 for p in self.pending.values() if p["session"] == session)


def decision_body(res):
    """O JSON que o hook imprime; vazio = sem decisão."""
    if res == "allow":
        d = {"behavior": "allow"}
    elif res == "deny":
        d = {"behavior": "deny", "message": "Negado pelo celular (Companion)."}
    else:
        return b""
    return json.dumps({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": d}}).encode()


class HookServer:
    """Ouvinte HTTP mínimo só em 127.0.0.1 (sem Origin, sem X-Forwarded-For, só POST, corpo ≤ 1 MB)."""

    def __init__(self, broker, host="127.0.0.1", port=DEFAULT_PORT):
        self.broker, self.host, self.port = broker, host, port
        self.server = None

    async def start(self):
        self.server = await asyncio.start_server(self._conn, self.host, self.port)
        return self.server

    async def stop(self):
        if self.server:
            self.server.close()
            await self.server.wait_closed()

    @staticmethod
    async def _reply(writer, status, body=b""):
        head = f"HTTP/1.1 {status}\r\nContent-Length: {len(body)}\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n"
        try:
            writer.write(head.encode() + body)
            await writer.drain()
        except (ConnectionError, OSError):
            pass

    async def _conn(self, reader, writer):
        try:
            peer = writer.get_extra_info("peername")
            if not peer or peer[0] not in ("127.0.0.1", "::1"):
                return
            try:
                line = await asyncio.wait_for(reader.readline(), 5)
                parts = line.decode("latin-1").split()
                headers = {}
                for _ in range(64):
                    h = await asyncio.wait_for(reader.readline(), 5)
                    if h in (b"\r\n", b"\n", b""):
                        break
                    k, _, v = h.decode("latin-1").partition(":")
                    headers[k.strip().lower()] = v.strip()
                n = int(headers.get("content-length", "0") or 0)
                if len(parts) < 2 or parts[0] != "POST" or not 0 <= n <= MAX_BODY \
                        or "origin" in headers or "x-forwarded-for" in headers:
                    await self._reply(writer, "400 Bad Request")
                    return
                body = await asyncio.wait_for(reader.readexactly(n), 10) if n else b""
                payload = json.loads(body.decode("utf-8", "replace") or "null")
            except (asyncio.TimeoutError, asyncio.IncompleteReadError, ValueError, ConnectionError):
                await self._reply(writer, "400 Bad Request")
                return
            path = parts[1].split("?", 1)[0]
            if path == PATH_PERM:
                gone = asyncio.ensure_future(reader.read(1))   # o hook morreu (terminal respondeu): EOF
                try:
                    res = await self.broker.request(payload, gone=gone)
                finally:
                    if not gone.done():
                        gone.cancel()
                await self._reply(writer, "200 OK", decision_body(res))
            elif path == PATH_DONE:
                self.done(payload)
                await self._reply(writer, "200 OK")
            else:
                await self._reply(writer, "404 Not Found")
        finally:
            try:
                writer.close()
            except Exception:  # noqa: BLE001
                pass

    def done(self, payload):
        """PostToolUse (só o cartão do mesmo pedido), Stop e UserPromptSubmit (todos da sessão)."""
        if not isinstance(payload, dict):
            return 0
        sess = _s(payload.get("session_id"), 80)
        if payload.get("hook_event_name") == "PostToolUse":
            return self.broker.withdraw(sess, input_key(_s(payload.get("tool_name"), 60) or "?", payload.get("tool_input")))
        return self.broker.withdraw(sess)

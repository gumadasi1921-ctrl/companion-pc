"""Sessões abertas do Claude Code: SÓ metadados de ~/.claude/projects/*/*.jsonl.

Lido por linha e descartado na hora: projeto (pasta do cwd), modelo, início, última atividade e tokens.
O texto da conversa (message.content, prompts, respostas, resultados de ferramenta) nunca é guardado,
mostrado nem escrito no log. Leitura incremental (só o que foi acrescentado desde a última vez).
Campo ausente = None ("sem dado"), nunca estimado.
"""
import json
import os
import time
from datetime import datetime
from pathlib import Path

ACTIVE_S = 30 * 60        # "aberta" = atividade nos últimos 30 min
MAX_LIST = 8
MAX_FILE = 80 * 2**20     # arquivo maior que isso: sem total de tokens
MAX_CACHE = 200


def default_dir():
    base = os.environ.get("CLAUDE_CONFIG_DIR")
    return (Path(base) if base else Path.home() / ".claude") / "projects"


def _ts(s):
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        return None


class _F:
    __slots__ = ("pos", "size", "cwd", "model", "first", "last", "usage", "sid", "big")

    def __init__(self):
        self.pos = 0
        self.size = 0
        self.cwd = self.model = self.first = self.last = self.sid = None
        self.usage = {}      # id da mensagem -> (in, out, cache_criado, cache_lido): o mesmo id repete por bloco
        self.big = False


class Sessions:
    def __init__(self, root=None, clock=time.time):
        self.root = Path(root) if root else default_dir()
        self.clock = clock
        self.cache = {}   # caminho -> _F

    def _feed(self, f, chunk):
        for line in chunk.splitlines():
            if not line.strip():
                continue
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if not isinstance(r, dict):
                continue
            t = _ts(r.get("timestamp"))
            if t is not None:
                f.first = t if f.first is None else min(f.first, t)
                f.last = t if f.last is None else max(f.last, t)
            if isinstance(r.get("cwd"), str):
                f.cwd = r["cwd"]
            if isinstance(r.get("sessionId"), str):
                f.sid = r["sessionId"]
            m = r.get("message")
            if isinstance(m, dict) and r.get("type") == "assistant":
                if isinstance(m.get("model"), str) and not m["model"].startswith("<"):
                    f.model = m["model"]
                u = m.get("usage")
                if isinstance(u, dict):
                    def n(k):
                        v = u.get(k)
                        return v if isinstance(v, int) and not isinstance(v, bool) and v >= 0 else 0
                    f.usage[str(m.get("id") or r.get("uuid") or len(f.usage))] = (
                        n("input_tokens"), n("output_tokens"), n("cache_creation_input_tokens"), n("cache_read_input_tokens"))

    def _read(self, path, st):
        f = self.cache.get(path)
        if f is None or st.st_size < f.pos:
            f = self.cache[path] = _F()
        if st.st_size > MAX_FILE:
            f.big = True
        if f.big:
            return f
        if st.st_size > f.pos:
            try:
                with open(path, "rb") as fh:
                    fh.seek(f.pos)
                    data = fh.read(st.st_size - f.pos)
            except OSError:
                return f
            cut = data.rfind(b"\n")          # só linhas completas; o resto fica para a próxima leitura
            if cut >= 0:
                self._feed(f, data[: cut + 1].decode("utf-8", "replace"))
                f.pos += cut + 1
        return f

    def scan(self):
        """Lista de sessões abertas, mais recente primeiro (≤ 8)."""
        now = self.clock()
        out = []
        try:
            dirs = [d for d in self.root.iterdir() if d.is_dir()]
        except OSError:
            return {"available": False, "items": []}
        seen = set()
        for d in dirs:
            try:
                files = list(d.glob("*.jsonl"))
            except OSError:
                continue
            for p in files:
                try:
                    st = p.stat()
                except OSError:
                    continue
                if now - st.st_mtime > ACTIVE_S:
                    continue
                key = str(p)
                seen.add(key)
                f = self._read(key, st)
                last = f.last if f.last is not None else st.st_mtime
                tok = None if f.big else {
                    "in": sum(u[0] for u in f.usage.values()), "out": sum(u[1] for u in f.usage.values()),
                    "cache": sum(u[2] + u[3] for u in f.usage.values())}
                cwd = f.cwd or ""
                out.append({"id": f.sid or p.stem, "project": os.path.basename(cwd.rstrip("\\/")) or None,
                            "model": f.model, "start": f.first, "last": last, "tokens": tok})
        for k in list(self.cache):            # arquivo velho/sumido sai da memória
            if k not in seen and len(self.cache) > MAX_CACHE:
                del self.cache[k]
        out.sort(key=lambda x: x["last"], reverse=True)
        return {"available": True, "items": out[:MAX_LIST], "now": now}

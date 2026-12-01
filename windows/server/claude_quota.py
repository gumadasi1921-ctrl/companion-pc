"""Cota (uso) do Claude Code: janela de 5 h e semanal, % e reset.

O login de ~/.claude/.credentials.json é lido SÓ aqui no PC e só para este pedido: o token nunca vai ao celular,
ao log nem ao disco; o login NÃO é renovado (expirado = "login expirado", abra o Claude Code no PC).
Só consulta enquanto um widget de cota estiver na tela (`seen()` a cada vista; vale 3 min) e com a chave ligada.
Consulta no máx. a cada 5 min (manual ≥ 60 s); falhou = último valor, marcado "desatualizado".
Previsão "acaba em X" só com 2+ medições reais da MESMA janela. Resposta sem campo = "sem dado".
Endereço e cabeçalhos conferidos no PhoneBox (MIT, © 2026 Ersin KOÇ; ver docs/DESIGN.md).
"""
import json
import logging
import os
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

log = logging.getLogger("companion.quota")
URL = "https://api.anthropic.com/api/oauth/usage"
EVERY_S = 300
MANUAL_S = 60
SEEN_S = 180
BACKOFF_S = 300
HIST_MAX = 60
MIN_SPAN_S = 600     # a previsão pede pelo menos 10 min entre a 1ª e a última medição
WINDOWS = (("five_hour", "5 horas"), ("seven_day", "Semana"))


def default_creds():
    base = os.environ.get("CLAUDE_CONFIG_DIR")
    return (Path(base) if base else Path.home() / ".claude") / ".credentials.json"


def read_token(path, now_ms=None):
    """(token, estado): estado "ok" | "nologin" | "expired". O token fica só na memória deste frame."""
    try:
        o = json.loads(Path(path).read_text(encoding="utf-8")).get("claudeAiOauth")
    except (OSError, ValueError, AttributeError):
        return None, "nologin"
    if not isinstance(o, dict) or not isinstance(o.get("accessToken"), str) or not o["accessToken"]:
        return None, "nologin"
    exp = o.get("expiresAt")
    now_ms = int(time.time() * 1000) if now_ms is None else now_ms
    if isinstance(exp, (int, float)) and not isinstance(exp, bool) and exp <= now_ms:
        return None, "expired"
    return o["accessToken"], "ok"


def http_get(token, timeout=8):
    """(status, corpo json|None, retry_after_s|None). Erro de rede = (0, None, None)."""
    req = urllib.request.Request(URL, headers={"Authorization": "Bearer " + token, "anthropic-beta": "oauth-2025-04-20",
                                               "User-Agent": "companion-pc"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8", "replace")), None
    except urllib.error.HTTPError as e:
        ra = None
        try:
            ra = float(e.headers.get("Retry-After"))
        except (TypeError, ValueError):
            pass
        return e.code, None, ra
    except (urllib.error.URLError, OSError, ValueError):
        return 0, None, None


def parse(body):
    """{key: {pct, resets}}; só o que veio e é número de 0 a 100."""
    out = {}
    if not isinstance(body, dict):
        return out
    for key, _ in WINDOWS:
        o = body.get(key)
        if not isinstance(o, dict):
            continue
        u = o.get("utilization")
        if isinstance(u, bool) or not isinstance(u, (int, float)) or not 0 <= u <= 100:
            continue
        r = None
        if isinstance(o.get("resets_at"), str):
            try:
                r = datetime.fromisoformat(o["resets_at"].replace("Z", "+00:00")).timestamp()
            except ValueError:
                r = None
        out[key] = {"pct": float(u), "resets": r}
    return out


def forecast(hist, key, now):
    """Epoch em que chega a 100% (só com 2+ medições da mesma janela, em alta e com ≥ 10 min entre elas),
    ou None. Também None se o reset vem antes."""
    pts = [h for h in hist if h.get("k") == key]
    if not pts:
        return None
    reset = pts[-1].get("r")
    # o reset vem com pequena variação de uma leitura para outra: mesma janela = reset a menos de 5 min
    same = [h for h in pts if (h.get("r") is None) == (reset is None)
            and (reset is None or abs(h["r"] - reset) < 300)]
    if len(same) < 2:
        return None
    a, b = same[0], same[-1]
    span = b["t"] - a["t"]
    if span < MIN_SPAN_S or b["p"] <= a["p"]:
        return None
    rate = (b["p"] - a["p"]) / span          # pontos percentuais por segundo
    eta = b["t"] + (100.0 - b["p"]) / rate
    if reset is not None and eta >= reset:
        return None
    return eta if eta > now else now


class Quota:
    def __init__(self, base, get_cfg, creds_path=None, fetch=None, clock=time.time):
        self.path = Path(base) / "claude-quota.json"
        self.get_cfg, self.fetch, self.clock = get_cfg, fetch or http_get, clock
        self.creds = Path(creds_path) if creds_path else default_creds()
        self.seen_at = 0.0
        self.next_at = 0.0
        self.last_try = 0.0
        self._err = None      # "nologin" | "expired" | "refused" | "net" | "limit"
        self.cur = {}         # última leitura boa: {key: {pct, resets}}
        self.at = None        # quando foi a última leitura boa
        self.hist = []
        self._load()

    @property
    def err(self):
        return self._err

    @err.setter
    def err(self, code):
        if code != self._err and code is not None:
            log.info("cota do Claude Code: %s", code)    # só o código; nunca token nem resposta
        self._err = code

    def _load(self):
        try:
            d = json.loads(self.path.read_text(encoding="utf-8"))
            self.cur = {k: v for k, v in (d.get("cur") or {}).items() if k in dict(WINDOWS) and isinstance(v, dict)}
            self.at = d.get("at") if isinstance(d.get("at"), (int, float)) else None
            self.hist = [h for h in (d.get("hist") or []) if isinstance(h, dict) and isinstance(h.get("t"), (int, float))][-HIST_MAX:]
        except (OSError, ValueError, AttributeError):
            pass

    def _save(self):
        try:
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps({"cur": self.cur, "at": self.at, "hist": self.hist[-HIST_MAX:]}), encoding="utf-8")
            tmp.replace(self.path)
        except OSError:
            pass

    def seen(self):
        """Um widget de cota está na tela agora."""
        self.seen_at = self.clock()

    def enabled(self):
        c = self.get_cfg()
        return isinstance(c, dict) and bool(c.get("on")) and bool(c.get("quota_on"))

    def due(self):
        now = self.clock()
        return self.enabled() and now - self.seen_at <= SEEN_S and now >= self.next_at

    def refresh(self, manual=False):
        """Uma consulta (bloqueia na rede: rode na fila de disco). Devolve True se leu."""
        now = self.clock()
        if manual and now - self.last_try < MANUAL_S:
            return False
        self.last_try = now
        token, st = read_token(self.creds, int(now * 1000))
        if token is None:
            self.err = st
            self.next_at = now + EVERY_S
            return False
        status, body, retry = self.fetch(token)
        token = None
        if status == 200:
            got = parse(body)
            if not got:
                self.err = "net"
                self.next_at = now + EVERY_S
                return False
            self.err = None
            self.cur, self.at = got, now
            for k, v in got.items():
                self.hist.append({"t": now, "k": k, "p": v["pct"], "r": v["resets"]})
            self.hist = self.hist[-HIST_MAX:]
            self.next_at = now + EVERY_S
            self._save()
            return True
        if status in (401, 403):
            self.err, self.next_at = "refused", now + EVERY_S
        elif status in (429, 503):
            self.err, self.next_at = "limit", now + max(BACKOFF_S, retry or 0)
        else:
            self.err, self.next_at = "net", now + 60
        return False

    def state(self):
        now = self.clock()
        c = self.get_cfg()
        if not (isinstance(c, dict) and c.get("on") and c.get("quota_on")):
            return {"state": "off", "windows": [], "now": now}
        wins = []
        for key, label in WINDOWS:
            v = self.cur.get(key)
            if not v:
                wins.append({"key": key, "label": label, "pct": None, "resets": None, "eta": None})
                continue
            alive = v["resets"] is None or v["resets"] > now     # janela já virou: o valor guardado não vale mais
            wins.append({"key": key, "label": label, "pct": v["pct"] if alive else None,
                         "resets": v["resets"] if alive else None,
                         "eta": forecast(self.hist, key, now) if alive else None})
        stale = self.err is not None and self.at is not None
        if self.at is None:
            st = self.err or "pending"
        else:
            st = "stale" if stale else "ok"
        return {"state": st, "err": self.err, "at": self.at, "windows": wins, "now": now}

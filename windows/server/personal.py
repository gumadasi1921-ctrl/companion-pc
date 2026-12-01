"""Mídia e pessoal (Lote 8): letras da música tocando e porta-retratos.

- Letras: fonte LRCLIB (lrclib.net), gratuita e SEM chave. Só roda com `lyrics_on` ligado no painel do PC
  (padrão: desligado), porque o PC envia título e artista da faixa ao serviço. Nada mais sai daqui.
  Sem resultado, sem rede ou desligado = {"found": False} (o app mostra "sem dado"). Nunca inventa letra.
- Porta-retratos: fotos (jpg/png/webp/gif) de UMA pasta escolhida no painel do PC (`frame_dir`, vazio = desligado).
  O celular só conhece IDs opacos (12 hex); rota GET /frame/<id>?k=<chave> (HMAC do token, tempo constante).
  Nenhum caminho nem nome de arquivo vai ao celular nem ao log.
- Log: só o tipo do erro.
"""
import hashlib
import hmac
import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict
from pathlib import Path

log = logging.getLogger("companion.personal")

LRCLIB = "https://lrclib.net/api"
UA = "companion-pc"
KEY_LABEL = b"frame-v1"
EXTS = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}
MAX_PHOTOS = 200
MAX_PHOTO_BYTES = 8 * 1024 * 1024
LYR_CACHE = 40
NEG_TTL_S = 600
LRC_LINE = re.compile(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$")
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


def _s(v, n):
    return _CTRL.sub(" ", v).strip()[:n] if isinstance(v, str) else ""


DICTATE_MAX = 500


def dictate_clean(text):
    """Texto ditado que pode ser digitado no PC: só texto (controles viram espaço, nada de Enter nem Backspace),
    até 500 caracteres. Vazio = erro."""
    if not isinstance(text, str):
        raise ValueError("texto inválido")
    t = re.sub(r"\s+", " ", _CTRL.sub(" ", text)).strip()
    if not t:
        raise ValueError("nada para digitar")
    if len(t) > DICTATE_MAX:
        raise ValueError(f"texto longo demais (máximo {DICTATE_MAX} caracteres)")
    return t


def parse_lrc(text):
    """LRC -> [[segundos, linha]] em ordem; linhas sem marca de tempo e vazias no início são ignoradas."""
    out = []
    for raw in (text or "").splitlines():
        m = LRC_LINE.match(raw.strip())
        if not m:
            continue
        frac = m.group(3) or "0"
        sec = int(m.group(1)) * 60 + int(m.group(2)) + int(frac) / (10 ** len(frac))
        out.append([round(sec, 2), m.group(4).strip()[:300]])
    out.sort(key=lambda x: x[0])
    while out and not out[0][1]:
        out.pop(0)
    return out[:600]


def _http_json(url, timeout=6):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:   # noqa: S310 (https fixo)
        return json.loads(r.read(400_000).decode("utf-8"))


class Lyrics:
    def __init__(self, enabled_fn, fetch=_http_json, clock=time.time):
        self.enabled, self.fetch, self.clock = enabled_fn, fetch, clock
        self._c = OrderedDict()
        self._lock = threading.Lock()

    def get(self, title, artist, album="", dur=0):
        if not self.enabled():
            return {"found": False, "off": True}
        title, artist, album = _s(title, 120), _s(artist, 120), _s(album, 120)
        try:
            dur = int(round(float(dur)))
        except (TypeError, ValueError):
            dur = 0
        if not title or not artist:
            return {"found": False}
        key = (title.casefold(), artist.casefold())
        now = self.clock()
        with self._lock:
            hit = self._c.get(key)
            if hit and now < hit[0]:
                self._c.move_to_end(key)
                return hit[1]
        res = self._lookup(title, artist, album, dur)
        if res is None:   # erro de rede: não guarda (tenta de novo na próxima)
            return {"found": False, "err": True}
        ttl = 86400 if res.get("found") else NEG_TTL_S
        with self._lock:
            self._c[key] = (now + ttl, res)
            while len(self._c) > LYR_CACHE:
                self._c.popitem(last=False)
        return res

    def _lookup(self, title, artist, album, dur):
        q = {"track_name": title, "artist_name": artist}
        if album:
            q["album_name"] = album
        if dur > 0:
            q["duration"] = str(dur)
        try:
            try:
                d = self.fetch(f"{LRCLIB}/get?{urllib.parse.urlencode(q)}")
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    raise
                d = None
            if not isinstance(d, dict):
                r = self.fetch(f"{LRCLIB}/search?{urllib.parse.urlencode({'track_name': title, 'artist_name': artist})}")
                d = next((x for x in r if isinstance(x, dict) and (x.get("syncedLyrics") or x.get("plainLyrics"))), None) if isinstance(r, list) else None
        except (OSError, ValueError) as e:
            log.info("letras: falha (%s)", type(e).__name__)
            return None
        if not isinstance(d, dict) or d.get("instrumental"):
            return {"found": False}
        synced = parse_lrc(d.get("syncedLyrics"))
        plain = [ln.strip()[:300] for ln in str(d.get("plainLyrics") or "").splitlines()][:600]
        if not synced and not any(plain):
            return {"found": False}
        return {"found": True, "synced": synced, "plain": [] if synced else plain}


class Frame:
    def __init__(self, dir_fn, token_fn):
        self.dir_fn, self._token = dir_fn, token_fn
        self._map = {}
        self._lock = threading.Lock()

    def key(self):
        return hmac.new(str(self._token()).encode("utf-8"), KEY_LABEL, hashlib.sha256).hexdigest()[:24]

    def _root(self):
        d = os.path.expandvars(self.dir_fn() or "")
        return Path(d) if d and os.path.isdir(d) else None

    def status(self):
        return {"on": self._root() is not None, "key": self.key()}

    def list(self):
        """IDs das fotos (mais novas primeiro, até 200). Sem pasta, ou pasta sem foto = lista vazia."""
        root = self._root()
        if root is None:
            return {"on": False, "ids": []}
        items = []
        try:
            for e in os.scandir(root):
                if e.is_file() and Path(e.name).suffix.lower() in EXTS:
                    st = e.stat()
                    if 0 < st.st_size <= MAX_PHOTO_BYTES:
                        items.append((st.st_mtime, e.path))
        except OSError as ex:
            log.info("porta-retratos: falha ao ler a pasta (%s)", type(ex).__name__)
            return {"on": True, "ids": []}
        items.sort(reverse=True)
        m = {hashlib.sha1(p.encode("utf-8", "replace")).hexdigest()[:12]: p for _t, p in items[:MAX_PHOTOS]}
        with self._lock:
            self._map = m
        return {"on": True, "ids": list(m)}

    def handle(self, target):
        """(status, content-type, corpo, cabeçalhos) para /frame/<id>?k=<chave>."""
        path, _, query = target.partition("?")
        m = re.fullmatch(r"/frame/([0-9a-f]{12})", path)
        if not m:
            return 404, "text/plain", b"", {}
        try:
            q = urllib.parse.parse_qs(query, keep_blank_values=True, max_num_fields=4)
        except ValueError:
            return 400, "text/plain", b"", {}
        ks = q.get("k", [])
        if len(ks) != 1 or not hmac.compare_digest(ks[0].encode("utf-8"), self.key().encode("utf-8")):
            return 403, "text/plain", b"", {}
        with self._lock:
            p = self._map.get(m.group(1))
        root = self._root()
        if not p or root is None or Path(p).parent != root:
            return 404, "text/plain", b"", {}
        try:
            body = Path(p).read_bytes()
        except OSError:
            return 404, "text/plain", b"", {}
        if len(body) > MAX_PHOTO_BYTES:
            return 404, "text/plain", b"", {}
        return 200, EXTS[Path(p).suffix.lower()], body, {"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"}

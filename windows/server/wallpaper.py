"""Papel de parede do app: UMA foto (JPEG, PNG ou WEBP, até 4 MB) guardada só neste PC e servida ao aparelho por uma rota autenticada.

- Envio em pedaços (o WebSocket aceita 4 MiB por mensagem e 4 MB de foto viram ~5,4 MB em base64): `put(sid, seq, total, b64)`; o último
  pedaço fecha o arquivo. Só um envio de cada vez (um novo descarta o anterior) e ele expira em 2 min.
- O tipo vem dos primeiros bytes (assinatura), nunca do nome nem do que o aparelho diz. SVG e qualquer outra coisa são recusados.
- Rota: GET /wallpaper?k=<chave>&v=<versão>. A chave é um HMAC do token (rótulo próprio); comparação em tempo constante. `v` só serve
  para o navegador trocar o cache quando a foto muda.
- Escurecer (0–90 %) e desfocar (0–20 px) são do aparelho (nada é processado aqui); a foto não é alterada.
- Log: nunca nome de arquivo, caminho nem conteúdo; só "enviado/removido".
"""
import base64
import binascii
import hashlib
import hmac
import logging
import os
import re
import threading
import time
import urllib.parse
from pathlib import Path

log = logging.getLogger("companion.wallpaper")

MAX_BYTES = 4 * 1024 * 1024
MAX_CHUNK_B64 = 1_000_000          # um pedaço de ~700 KB brutos
MAX_CHUNKS = 16
SESSION_S = 120
KEY_LABEL = b"app-wallpaper-v1"
SID = re.compile(r"^[A-Za-z0-9_-]{6,40}$")
VER = re.compile(r"^[0-9a-f]{10}$")


def kind(data):
    """Tipo da imagem pela assinatura: 'image/jpeg' | 'image/png' | 'image/webp' | None."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def wallpaper_key(token):
    return hmac.new(str(token).encode("utf-8"), KEY_LABEL, hashlib.sha256).hexdigest()[:24]


class Wallpaper:
    def __init__(self, base, token_fn, clock=time.time):
        self.dir = Path(base)
        self.img, self.meta = self.dir / "wallpaper.img", self.dir / "wallpaper.json"
        self._token, self.clock = token_fn, clock
        self.lock = threading.Lock()
        self.up = None            # envio em andamento: {sid, total, next, parts[], size, t}
        self.v, self.type, self.size = "", "", 0
        self._load()

    def _load(self):
        try:
            import json
            d = json.loads(self.meta.read_text(encoding="utf-8"))
            if VER.fullmatch(str(d.get("v"))) and d.get("type") in ("image/jpeg", "image/png", "image/webp") and self.img.is_file():
                self.v, self.type, self.size = d["v"], d["type"], int(self.img.stat().st_size)
        except (OSError, ValueError, TypeError):
            pass

    def key(self):
        return wallpaper_key(self._token())

    def status(self):
        return {"on": bool(self.v), "v": self.v, "bytes": self.size, "type": self.type, "max": MAX_BYTES}

    # -- envio ------------------------------------------------------------
    def put(self, sid, seq, total, b64):
        """Recebe o pedaço `seq` (0..total-1) em ordem. Devolve {done: False} ou, no último, {done: True, ...status}. Erro = ValueError (texto fixo)."""
        with self.lock:
            if not isinstance(sid, str) or not SID.fullmatch(sid):
                raise ValueError("envio inválido")
            if type(seq) is not int or type(total) is not int or not 1 <= total <= MAX_CHUNKS or not 0 <= seq < total:
                raise ValueError("envio inválido")
            if not isinstance(b64, str) or not b64 or len(b64) > MAX_CHUNK_B64:
                raise ValueError("pedaço inválido")
            now = self.clock()
            if seq == 0:
                self.up = {"sid": sid, "total": total, "next": 0, "parts": [], "size": 0, "t": now}
            u = self.up
            if not u or u["sid"] != sid or u["total"] != total or u["next"] != seq or now - u["t"] > SESSION_S:
                self.up = None
                raise ValueError("envio interrompido: tente de novo")
            try:
                raw = base64.b64decode(b64, validate=True)
            except (binascii.Error, ValueError):
                self.up = None
                raise ValueError("pedaço inválido") from None
            u["size"] += len(raw)
            if u["size"] > MAX_BYTES:
                self.up = None
                raise ValueError("A foto passa de 4 MB")
            if seq == 0 and not kind(raw[:16]):
                self.up = None
                raise ValueError("Só JPEG, PNG ou WEBP")
            u["parts"].append(raw)
            u["next"] += 1
            if u["next"] < total:
                return {"done": False}
            data = b"".join(u["parts"])
            self.up = None
        return self._save(data)

    def _save(self, data):
        t = kind(data)
        if not t or not data:
            raise ValueError("Só JPEG, PNG ou WEBP")
        v = hashlib.sha1(data).hexdigest()[:10]
        try:
            import json
            tmp = self.img.with_name(self.img.name + ".tmp")
            tmp.write_bytes(data)
            os.replace(tmp, self.img)
            tm = self.meta.with_name(self.meta.name + ".tmp")
            tm.write_text(json.dumps({"v": v, "type": t}), encoding="utf-8")
            os.replace(tm, self.meta)
        except OSError:
            raise ValueError("Não consegui guardar a foto neste PC") from None
        self.v, self.type, self.size = v, t, len(data)
        log.info("papel de parede enviado")
        return {"done": True, **self.status()}

    def clear(self):
        for f in (self.img, self.meta):
            try:
                f.unlink()
            except OSError:
                pass
        self.v, self.type, self.size, self.up = "", "", 0, None
        log.info("papel de parede removido")
        return self.status()

    # -- rota -------------------------------------------------------------
    def handle(self, target):
        """(status, content-type, corpo, cabeçalhos) para /wallpaper?k=<chave>&v=<versão>."""
        path, _, query = target.partition("?")
        if path != "/wallpaper":
            return 404, "text/plain", b"", {}
        try:
            q = urllib.parse.parse_qs(query, keep_blank_values=True, max_num_fields=4)
        except ValueError:
            return 400, "text/plain", b"", {}
        keys = q.get("k", [])
        if len(keys) != 1 or not hmac.compare_digest(keys[0].encode("utf-8"), self.key().encode("utf-8")):
            return 403, "text/plain", b"", {}
        try:
            body = self.img.read_bytes() if self.v else b""
        except OSError:
            body = b""
        if not body:
            return 404, "text/plain", b"", {}
        return 200, self.type, body, {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}

"""Wake-on-LAN (Lote 10, item 1): o PC de casa envia o pacote mágico UDP para ligar outro PC da MESMA rede.

- Desligado por padrão (`allow_wol` só liga no painel do PC). Lista de alvos em config.json (`wol`: até 8 {name, mac}).
- O servidor só diz "enviado": o pacote não confirma que o PC ligou. Nada de confirmação falsa.
- Pacote mágico = 6 x 0xFF + 16 x MAC (102 bytes), UDP porta 9, para o broadcast de cada placa ativa e 255.255.255.255.
  Não mexe em rede nem em firewall: só envia um datagrama.
- Log: só "enviado" e quantos destinos; nunca MAC nem nome.
"""
import hashlib
import logging
import re
import socket
import time

log = logging.getLogger("companion.wol")

MAX_TARGETS = 8
PORT = 9
MIN_GAP_S = 3.0
_HEX = re.compile(r"^[0-9a-f]{12}$")
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


def clean_mac(v):
    """'aa-bb-cc-dd-ee-ff' / 'AA:BB:..' / 'aabb.ccdd.eeff' / 12 hex -> 'AA:BB:CC:DD:EE:FF'. Inválido, todo zero ou broadcast = erro."""
    if not isinstance(v, str):
        raise ValueError("MAC inválido")
    h = re.sub(r"[:\-.\s]", "", v).lower()
    if not _HEX.match(h) or h in ("0" * 12, "f" * 12):
        raise ValueError("MAC inválido (use 6 pares de hexadecimais, ex.: AA:BB:CC:DD:EE:FF)")
    return ":".join(h[i:i + 2] for i in range(0, 12, 2)).upper()


def target_id(mac):
    return hashlib.sha1(mac.encode("ascii")).hexdigest()[:8]


def clean_targets(v):
    """Lista de alvos validada: nome 1 a 30 caracteres, MAC normalizado, sem MAC repetido, até 8."""
    if not isinstance(v, list) or len(v) > MAX_TARGETS:
        raise ValueError(f"lista de PCs inválida (até {MAX_TARGETS})")
    out, seen = [], set()
    for it in v:
        if not isinstance(it, dict) or set(it) - {"name", "mac"}:
            raise ValueError("PC inválido")
        name = it.get("name")
        if not isinstance(name, str) or _CTRL.search(name) or not 1 <= len(name.strip()) <= 30:
            raise ValueError("nome do PC: 1 a 30 caracteres")
        mac = clean_mac(it.get("mac"))
        if mac in seen:
            raise ValueError("esse MAC já está na lista")
        seen.add(mac)
        out.append({"name": name.strip(), "mac": mac})
    return out


def magic_packet(mac):
    b = bytes.fromhex(clean_mac(mac).replace(":", ""))
    return b"\xff" * 6 + b * 16


def broadcasts(psutil_mod=None):
    """Endereços de broadcast das placas IPv4 ativas (sem repetir) + o geral."""
    out = []
    try:
        ps = psutil_mod
        if ps is None:
            import psutil as ps
        up = ps.net_if_stats()
        for nic, addrs in ps.net_if_addrs().items():
            if nic in up and not up[nic].isup:
                continue
            for a in addrs:
                if a.family == socket.AF_INET and getattr(a, "broadcast", None) and a.broadcast not in out:
                    out.append(a.broadcast)
    except Exception as e:   # noqa: BLE001 (sem psutil/placa: cai no broadcast geral)
        log.info("wol: broadcasts (%s)", type(e).__name__)
    if "255.255.255.255" not in out:
        out.append("255.255.255.255")
    return out[:8]


class Waker:
    def __init__(self, targets_fn, allow_fn, sock_factory=None, clock=time.monotonic, bcast_fn=broadcasts):
        self.targets_fn, self.allow_fn, self.clock, self.bcast_fn = targets_fn, allow_fn, clock, bcast_fn
        self.sock_factory = sock_factory or (lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
        self._last = {}

    def items(self):
        try:
            return clean_targets(self.targets_fn() or [])
        except ValueError:
            return []

    def view(self):
        """O que o celular vê: se está ligado no PC e a lista (nome, MAC e id)."""
        return {"on": self.allow_fn() is True, "items": [{"id": target_id(t["mac"]), **t} for t in self.items()]}

    def send(self, tid):
        if self.allow_fn() is not True:
            raise ValueError("Wake-on-LAN desligado (ligue em Configurações no painel do PC)")
        t = next((x for x in self.items() if target_id(x["mac"]) == tid), None)
        if t is None:
            raise ValueError("PC não está na lista")
        now = self.clock()
        if now - self._last.get(tid, -1e9) < MIN_GAP_S:
            raise ValueError("aguarde alguns segundos antes de enviar de novo")
        pkt, sent = magic_packet(t["mac"]), 0
        s = self.sock_factory()
        try:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            for b in self.bcast_fn():
                try:
                    s.sendto(pkt, (b, PORT))
                    sent += 1
                except OSError:
                    pass
        finally:
            s.close()
        if not sent:
            raise ValueError("não consegui enviar o pacote (sem rede?)")
        self._last[tid] = now
        log.info("wol: enviado (%d destino%s)", sent, "" if sent == 1 else "s")
        return {"sent": True, "n": sent}

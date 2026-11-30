"""Orçamento de chamadas do OpenDota (dota_od.py): intervalos novos, recuo 1/2/4/8/10 min, falha de rede fora do limite do dia e
pausa do perfil sem tela Dota aberta/partida. Sem rede (fetch falso, relógio falso). Rodar: py -3 tests/test_dota_budget.py"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "windows" / "server"))
import dota_od  # noqa: E402

FIX = ROOT / "fixtures"
fails = []


def check(name, cond, extra=""):
    print(("OK   " if cond else "FALHA"), name, extra)
    if not cond:
        fails.append(name)


fx = lambda n: json.loads((FIX / f"od-{n}.json").read_text(encoding="utf-8"))  # noqa: E731


class Net:
    def __init__(self):
        self.calls, self.fail, self.code = [], None, None

    def __call__(self, url, timeout=None):
        path = url[len(dota_od.BASE):]
        self.calls.append(path)
        if self.fail:
            raise dota_od.OdError(self.fail, self.code)
        if path == "/players/1":
            return fx("player")
        if path.endswith("/recentMatches"):
            return fx("recent")
        if path == "/players/1/heroes":
            return fx("heroes")
        if path == "/players/1/wl":
            return fx("wl")
        if path == "/constants/heroes":
            return fx("constants-heroes")
        if path == "/constants/items":
            return fx("constants-items")
        if path.startswith("/matches/"):
            d = fx("match")
            d["match_id"] = int(path.rsplit("/", 1)[1])
            return d
        raise AssertionError(path)


class Clock:
    t = 1795200000.0

    def __call__(self):
        return self.t


def mk(d):
    net, clock = Net(), Clock()
    return dota_od.OpenDota(Path(d, "dota-od.json"), lambda: "1", net, clock), net, clock


def settle(od, clock):
    """Carrega tudo (constantes, perfil, partidas) e devolve com o relógio 1 s depois."""
    for _ in range(6):
        od.refresh()
        clock.t += 700
    clock.t += 1


def main():
    check("limite diário 1000", dota_od.DAILY_MAX == 1000)
    check("intervalos: recentes 10 min; perfil, heróis e V/D 1 h", dota_od.SEC_TTL == {"recent": 600, "profile": 3600, "heroes": 3600, "wl": 3600})
    check("escada do recuo 1/2/4/8/10 min", dota_od.BACKOFF_LADDER_S == (60, 120, 240, 480, 600))

    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        settle(od, clock)
        for e in od.data["sec"].values():
            e["at"] = int(clock.t)          # tudo lido "agora"
        base = {k: od.data["sec"][k]["at"] for k in od.data["sec"]}
        clock.t = max(base.values()) + 601
        check("10 min depois só as partidas recentes vencem", [t for t in od.needs(True) if t[0] == "sec"] == [("sec", "recent")], str(od.needs(True)))
        clock.t = max(base.values()) + 3601
        check("1 h depois as 4 partes vencem", sorted(t[1] for t in od.needs(True) if t[0] == "sec") == ["heroes", "profile", "recent", "wl"])
        # contas do dia: 24 h com 1 celular = 144 de recentes + 24 de cada um dos outros 3 (era 576)
        od2, net2, clock2 = mk(d)
        od2.data["calls"] = {"day": "", "n": 0}
        start = clock2.t
        while clock2.t < start + 86400:
            clock2.t += 1.0
            if od2.due(True):
                od2.refresh()
        sec = [c for c in net2.calls if c.startswith("/players/")]
        check("24 h conectado: perfil cai de 576 para ~216 chamadas", 200 <= len(sec) <= 232, str(len(sec)))

    # ---- recuo
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        net.fail = "rede"
        waits = []
        for _ in range(7):
            t0 = clock.t
            od.refresh()
            waits.append(round(od.blocked_until - t0))
            clock.t = od.blocked_until + 0.1
        check("recuo por erro seguido: 60, 120, 240, 480, 600, 600 s", waits == [60, 120, 240, 480, 600, 600, 600], str(waits))
        net.fail = None
        od.refresh()
        check("um sucesso zera a escada", od.err_streak == 0)
        net.fail, net.code = "http", 500
        clock.t += 4000
        t0 = clock.t
        od.refresh()
        check("depois do sucesso volta a 60 s", round(od.blocked_until - t0) == 60)
        net.code = 404
        od2, net2, clock2 = mk(d)
        net2.fail, net2.code = "limite", 429
        od2.refresh()
        check("429 segue com recuo de 5 min", round(od2.blocked_until - clock2.t) == dota_od.BACKOFF_429_S)

    # ---- falha de rede não gasta o limite; resposta de erro gasta
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        net.fail = "rede"
        for _ in range(5):
            od.refresh()
            clock.t = od.blocked_until + 0.1
        check("5 falhas de rede: contador do dia continua 0", od.calls_today() == 0, str(od.calls_today()))
        net.fail, net.code = "http", 500
        clock.t = od.blocked_until + 0.1
        od.refresh()
        check("erro HTTP (chegou ao servidor) conta", od.calls_today() == 1)
        net.fail = None
        clock.t = od.blocked_until + 0.1
        n0 = od.calls_today()
        od.refresh()
        check("chamada boa conta 1", od.calls_today() > n0)

    # ---- pausa sem tela Dota/partida
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        settle(od, clock)
        clock.t += 7200
        od.set_active(False)
        check("sem tela Dota e sem partida: nenhuma parte do perfil é relida", [t for t in od.needs(True) if t[0] == "sec"] == [])
        n = len(net.calls)
        check("e o refresh não faz chamada de perfil", not od.refresh() or not [c for c in net.calls[n:] if c.startswith("/players/")])
        od.set_active(True)
        check("tela Dota aberta/partida: volta a reler", sorted(t[1] for t in od.needs(True) if t[0] == "sec") == ["heroes", "profile", "recent", "wl"])
        od.set_active(False)
        od.watch_match(9000000001)
        check("pós-jogo (resultado oficial) continua mesmo pausado", ("sec", "recent") in od.needs(True))
        check("padrão é ativo (testes e primeira abertura)", dota_od.OpenDota(Path(d, "x.json"), lambda: "1", Net(), Clock()).active is True)

    src = (ROOT.parent / "windows" / "server" / "companion_server.py").read_text(encoding="utf-8")
    check("servidor: dota.get marca a tela Dota vista e o loop liga/desliga o perfil", "DOTA_SEEN[0] = time.monotonic()" in src and "OD.set_active(" in src and "DOTA_SEEN_S = 900" in src)


main()
print()
print("Tudo certo." if not fails else f"FALHARAM: {fails}")
sys.exit(1 if fails else 0)

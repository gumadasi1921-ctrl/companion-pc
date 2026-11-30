"""Build do herói na tela Dota (dota_od.py: Explorer SQL do OpenDota, sem token): consultas, agregação, janela de patch, N mínimo,
Turbo, próximo item/nível na partida, ícone de habilidade e a junção em dota.compose. Fixture tests/fixtures/od-hb.json =
respostas PÚBLICAS reais do herói 1 enxugadas (patch 7.41–7.42); sem rede. Rodar: py -3 tests/test_dota_build.py"""
import copy
import json
import re
import sys
import tempfile
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "windows" / "server"))
import dota  # noqa: E402
import dota_gsi  # noqa: E402
import dota_img  # noqa: E402
import dota_od  # noqa: E402

FX = json.loads((ROOT / "fixtures" / "od-hb.json").read_text(encoding="utf-8"))
PT = dota_od.trim_const_patch(FX["patch"])
TAL, ATT = dota_od.talent_ids(FX["ability_ids"]), dota_od.attr_ids(FX["ability_ids"])
fails = []


def check(name, cond, extra=""):
    print(("OK   " if cond else "FALHA"), name, extra)
    if not cond:
        fails.append(name)


def sql_key(sql):
    return ("a" if "ability_upgrades_arr" in sql else "s" if "string_agg" in sql else "t" if "avg(t)" in sql
            else "f" if "union all" in sql else "n" if "neutral_item_history" in sql else "?")


class Net:
    """Rede falsa: constantes da fixture; o Explorer devolve poucas linhas no patch atual e as da fixture na janela ampliada."""
    def __init__(self):
        self.calls, self.explorer, self.fail_explorer = [], [], None

    def __call__(self, url, timeout=None):
        path = url[len(dota_od.BASE):]
        self.calls.append(path)
        if path.startswith("/explorer"):
            sql = urllib.parse.unquote(path.split("sql=", 1)[1])
            since = int(re.search(r"start_time>=(\d+)", sql).group(1))
            k = sql_key(sql)
            self.explorer.append((k, since, timeout))
            if self.fail_explorer:
                raise dota_od.OdError(self.fail_explorer)
            rows = FX["explorer"][k]["rows"]
            if since == PT["ts"]:      # patch novo: quase nada parseado
                rows = [{**r, "c": 1} for r in rows] if k == "a" else rows[:1]
            return {"rows": rows}
        if path == "/constants/patch":
            return FX["patch"]
        if path == "/constants/heroes":
            return FX["heroes"]
        if path == "/constants/items":
            return FX["items"]
        if path == "/constants/ability_ids":
            return FX["ability_ids"]
        if path == "/constants/hero_abilities":
            return FX["hero_abilities"]
        if path == "/constants/abilities":
            return FX["abilities"]
        if path == "/heroes/1/itemPopularity":
            return json.loads((ROOT / "fixtures" / "od-coach-pop.json").read_text(encoding="utf-8"))
        if path == "/benchmarks?hero_id=1":
            return json.loads((ROOT / "fixtures" / "od-coach-bench.json").read_text(encoding="utf-8"))
        raise AssertionError(path)


class Clock:
    t = 1795200000.0

    def __call__(self):
        return self.t


def mk(d):
    net, clock = Net(), Clock()
    return dota_od.OpenDota(Path(d, "dota-od.json"), lambda: "", net, clock), net, clock


def loaded(d):
    od, net, clock = mk(d)
    od.want_hero(1)
    for _ in range(3):
        od.refresh()
    return od, net, clock


def main():
    # ---- constantes
    check("patch: o mais novo e o anterior (UTC)", PT["name"] == "7.42" and PT["prev"]["name"] == "7.41" and PT["ts"] > PT["prev"]["ts"] > 1.7e9, str(PT))
    heroes = dota_od.trim_const_heroes(FX["heroes"])
    check("heróis guardam o nome interno (npc_dota_hero_*)", heroes["1"]["k"] == "npc_dota_hero_antimage")
    ab = dota_od.trim_abil(FX["ability_ids"], FX["hero_abilities"], FX["abilities"], heroes)["1"]
    names = [x[1] for x in ab["a"]]
    check("habilidades: sem generic_hidden, só com id conhecido, na ordem do herói", names[0] == "antimage_mana_break" and "generic_hidden" not in names and len(ab["a"]) == 5, str(names))
    check("8 talentos com nível 1..4 e texto do jogo", len(ab["t"]) == 8 and {x[3] for x in ab["t"]} == {1, 2, 3, 4} and all(x[2] for x in ab["t"]))
    items = dota_od.trim_const_items(FX["items"])
    check("catálogo de itens NÃO tem campo de tier de neutros (por isso não há agrupamento por tier)", all("tier" not in v for v in items.values()) and "tier" not in json.dumps(FX["items"]))

    # ---- consultas: só inteiros, só SELECT
    q = dota_od.hb_sql(1, PT["ts"])
    check("5 consultas SELECT", sorted(q) == ["a", "f", "n", "s", "t"] and all(v.lstrip().lower().startswith("select") for v in q.values()))
    check("filtro: herói, lobby_type e início do patch (inteiros)", all(f"pm.hero_id=1 and m.lobby_type={dota_od.LOBBY_TYPE} and m.start_time>={PT['ts']}" in v for v in q.values()))
    check("sem ; nem comentário nem DML", all(not re.search(r";|--|\b(insert|update|delete|drop|alter)\b", v, re.I) for v in q.values()))
    try:
        dota_od.hb_sql("1; drop table x", PT["ts"])
        check("hb_sql recusa id que não é número", False)
    except ValueError:
        check("hb_sql recusa id que não é número", True)

    # ---- agregação
    win = {"label": "7.41–7.42", "since": PT["prev"]["ts"]}
    hb = dota_od.trim_hb(FX["explorer"], items, ab, PT, win, TAL, ATT)
    sk = hb["skills"]
    check("habilidades: 18 níveis, nível 1 = Mana Break (Q) e nível 6 = Mana Void (R)", len(sk["seq"]) == 18 and sk["seq"][0]["id"] == 5003 and sk["seq"][0]["k"] == "Q" and sk["seq"][5]["k"] == "R", str([(x["id"], x["k"]) for x in sk["seq"]]))
    check("QWER só porque o herói tem exatamente 4 habilidades que sobem", sk["letters"] and [x["k"] for x in sk["abil"]] == ["Q", "W", "E", "R"])
    check("+atributos não é talento", ATT == [730] and 730 not in TAL)
    check("talento de outro patch na ordem vira marca de talento (sem nome)", sk["seq"][10]["tal"] and sk["seq"][10]["id"] == 966)
    check("talentos: só níveis com >= 100 jogadores, lado mais escolhido marcado", hb["talents"] and all(t["o"][t["top"]]["pct"] >= 50 and sum(o["pct"] for o in t["o"]) in (99, 100, 101) for t in hb["talents"]), json.dumps(hb["talents"])[:200])
    check("início: conjunto mais comum com % e quantidades", hb["start"][0]["items"][0] == {"id": 16, "n": "Iron Branch", "q": 2} and hb["start"][0]["pct"] > hb["start"][1]["pct"])
    check("principais em ordem do minuto médio", [x["n"] for x in hb["core"]][:3] == ["Power Treads", "Battle Fury", "Manta Style"] and [x["min"] for x in hb["core"]] == sorted(x["min"] for x in hb["core"]), str([(x["n"], x["min"]) for x in hb["core"]]))
    check("principais >= 40% e situacionais 10–39% (com % e minuto)", all(x["pct"] >= 40 for x in hb["core"]) and hb["sit"] and all(10 <= x["pct"] < 40 and x["min"] for x in hb["sit"]))
    check("só itens com custo >= 1000 (sem poções/componentes baratos)", all(x["cost"] >= 1000 for x in hb["core"] + hb["sit"]))
    check("neutros: mais escolhidos primeiro, com encantamento mais comum, SEM tier", hb["neutrals"][0]["pct"] >= hb["neutrals"][-1]["pct"] and hb["neutrals"][0]["en"] and not any("tier" in n for n in hb["neutrals"]))
    check("rótulo da amostra", hb["win"] == "7.41–7.42" and hb["n_a"] >= 100 and hb["n_p"] >= 100 and hb["since"] == PT["prev"]["ts"])

    # ---- N mínimo: abaixo de 100 o bloco some
    low = copy.deepcopy(FX["explorer"])
    for r in low["a"]["rows"]:
        r["c"] = 1
    h2 = dota_od.trim_hb(low, items, ab, PT, win, TAL, ATT)
    check("N < 100 nas habilidades: habilidades e talentos somem, itens ficam (outra amostra)", h2["skills"] is None and h2["talents"] is None and h2["core"])
    low = copy.deepcopy(FX["explorer"])
    for r in low["t"]["rows"]:
        r["n"] = 50
    h3 = dota_od.trim_hb(low, items, ab, PT, win, TAL, ATT)
    check("N < 100 nas compras: início, itens e neutros somem", not (h3["start"] or h3["core"] or h3["sit"] or h3["neutrals"]) and h3["skills"])
    for bad in ({"a": {"rows": 1}, "s": {}, "t": {}, "f": {}, "n": {}},):
        try:
            dota_od.trim_hb(bad, items, ab, PT, win)
            check("formato errado do Explorer = erro, nunca dado", False)
        except dota_od.OdError:
            check("formato errado do Explorer = erro, nunca dado", True)

    # ---- leitura: janela de patch, cache, erros
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        od.want_hero(1)
        need = od.needs(True)
        check("com herói da partida entram patch, habilidades e build no pedido", ("consts", "patch") in need and ("consts", "abil") in need and ("hb", "1") in need, str(need))
        for _ in range(3):
            od.refresh()
        exp = net.explorer
        check("patch atual com poucos jogadores: 1 consulta de teste e depois as 5 na janela ampliada (7.41–7.42)",
              [k for k, s, _ in exp] == ["a", "a", "s", "t", "f", "n"] and exp[0][1] == PT["ts"] and all(s == PT["prev"]["ts"] for _, s, _ in exp[1:]), str(exp))
        check("Explorer com prazo próprio (mais longo que o das outras leituras)", all(t == dota_od.EXPLORER_TIMEOUT_S for _, _, t in exp))
        b = od.hero_build(1)
        check("build guardada com o rótulo da amostra e o filtro", b and b["win"] == "7.41–7.42" and b["label"] == "Prática/torneio" and b["core"])
        n = len(net.calls)
        od.refresh()
        check("dentro de 24 h nada é relido", len(net.calls) == n and not [t for t in od.needs(True) if t[0] == "hb"])
        clock.t += dota_od.HERO_TTL_S + 1
        check("depois de 24 h só a build vence (as constantes duram 7 dias)", [t for t in od.needs(True) if t[0] in ("hb", "consts")] == [("hb", "1")], str(od.needs(True)))
        saved = json.loads(Path(d, "dota-od.json").read_text(encoding="utf-8"))
        check("cache em disco sem Steam ID nem token", "hb" in saved and "1" in saved["hb"] and "token" not in json.dumps(saved).lower())
        od.data["hb"]["1"]["d"]["t0"] -= 1
        check("cópia de outro patch não é mostrada", od.hero_build(1) is None)

    # ---- cache antigo (heróis guardados sem o nome interno k): relê os heróis e a build sai, sem esperar 7 dias
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        od.want_hero(1)
        od.refresh()
        od.refresh()
        od.refresh()
        check("base: build montada", od.hero_build(1) is not None)
        for h in od.data["consts"]["heroes"]["d"].values():
            h.pop("k", None)               # como o dota-od.json instalado antes desta mudança
        od.data["hb"].clear()
        od.data["consts"].pop("abil", None)
        net.calls.clear()
        need = od.needs(True)
        check("heróis sem k: entram no pedido mesmo dentro dos 7 dias", ("consts", "heroes") in need and need.index(("consts", "heroes")) < need.index(("consts", "abil")) < need.index(("hb", "1")), str(need))
        for _ in range(3):
            od.refresh()
        check("relê constantes de heróis uma vez e a build aparece", net.calls.count("/constants/heroes") == 1 and od.hero_build(1) is not None and "k" in next(iter(od.data["consts"]["heroes"]["d"].values())), str(net.calls))
        net.calls.clear()
        od.refresh()
        check("depois disso não relê os heróis de novo", "/constants/heroes" not in net.calls)
        od2, net2, _ = mk(d)               # sem herói da partida: nada de ler heróis só por causa do k
        for h in od2.data["consts"]["heroes"]["d"].values():
            h.pop("k", None)
        check("sem herói da partida não força releitura", ("consts", "heroes") not in od2.needs(True))

    # ---- Explorer fora do ar / lento: sem dado, sem travar o resto
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = mk(d)
        net.fail_explorer = "rede"
        od.want_hero(1)
        for _ in range(3):
            od.refresh()
        check("Explorer fora do ar: nenhuma build (nunca estimativa)", od.hero_build(1) is None and od.data["hb"] == {})
        check("a falha do Explorer não trava as outras leituras (blocked_until)", od.blocked_until == 0.0 and od.hb_blocked_until > clock.t)
        check("recuo: não insiste durante 5 min", not [t for t in od.needs(True) if t[0] == "hb"])
        clock.t += dota_od.BUILD_BACKOFF_S + 1
        net.fail_explorer = None
        for _ in range(3):
            od.refresh()
        check("depois do recuo, volta sozinho", od.hero_build(1) is not None)

    # ---- Turbo, próximo nível/item e compose
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = loaded(d)
        tb = od.hero_build(1, turbo=True)
        check("Turbo: build sem minutos (itens e % ficam)", tb["core"] and all(x["min"] is None for x in tb["core"]) and tb["start"] and tb["skills"] and tb["neutrals"])
        check("fora do Turbo os minutos existem", all(x["min"] for x in od.hero_build(1)["core"]))
        lv = {"clock_s": 900, "gold": 500, "gpm": 400, "xpm": 500, "last_hits": 50, "level": 7, "items_detail": [{"item": "Power Treads", "item_id": 63, "slot": 0}]}
        now = od.hb_now(1, lv)
        check("na partida: nível do herói, 1º principal que falta e os já prontos", now == {"level": 7, "next_id": 145, "done": [63]}, str(now))
        lv2 = {**lv, "items_detail": [{"item": "x", "item_id": 63, "slot": 0}, {"item": "x", "item_id": 145, "slot": 1}]}
        check("o próximo item avança quando eu compro", od.hb_now(1, lv2)["next_id"] == 147 and od.hb_now(1, lv2)["done"] == [63, 145])
        check("nível fora de 1..30 = None", od.hb_now(1, {**lv, "level": 99})["level"] is None and od.hb_now(1, {**lv, "level": None})["level"] is None)
        check("coach (minutos, percentis, meta de LH): Turbo = None", od.coach(1, {**lv, "game_mode": dota_od.TURBO_MODE}) is None)

        gs = {"v": 1, "phase": "game", "lobby": None, "hero": {"hero_id": 1, "hero": "Anti-Mage", "mine": None}, "live": dict(lv), "result": None}
        st = dota.compose(None, False, gs, od, od, True, 1, None)
        hbd = st.get("hbuild")
        check("compose: hbuild na partida com now e turbo=False (modo não informado = não é Turbo)", hbd and hbd["turbo"] is False and hbd["now"]["next_id"] == 145 and hbd["core"][0]["min"])
        tgs = {**gs, "live": {**lv, "game_mode": dota_od.TURBO_MODE}}
        tst = dota.compose(None, False, tgs, od, od, True, 1, None)
        check("compose Turbo (só pelo game_mode da GSI): turbo=True, sem minutos e sem coach", tst["hbuild"]["turbo"] is True and all(x["min"] is None for x in tst["hbuild"]["core"]) and "coach" not in tst["live"])
        pre = dota.compose(None, False, {**gs, "phase": "pregame"}, od, od, True, 1, None)
        check("pré-jogo: build completa, sem 'now'", pre["hbuild"]["now"] is None and pre["hbuild"]["skills"])
        dra = dota.compose(None, False, {**gs, "phase": "draft", "live": None}, od, od, True, 1, None)
        check("na escolha do herói não mostra build", "hbuild" not in dra)
        od.data["hb"].clear()
        check("sem cópia: nada de hbuild", "hbuild" not in dota.compose(None, False, gs, od, od, True, 1, None))

    # ---- GSI: game_mode
    p = {"auth": {"token": "x"}, "map": {"game_state": "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS", "clock_time": 10, "game_mode": 23},
         "player": {"steamid": "1", "team_name": "radiant"}, "hero": {"id": 1, "level": 3}, "items": {}}
    check("sanitize guarda game_mode (inteiro) do map", dota_gsi.sanitize(p)["map"]["mode"] == 23)
    no = dota_gsi.sanitize({**p, "map": {k: v for k, v in p["map"].items() if k != "game_mode"}})
    check("sem game_mode = None (modo desconhecido, nada é adivinhado)", no["map"]["mode"] is None)
    check("game_mode que não é inteiro é descartado", dota_gsi.sanitize({**p, "map": {**p["map"], "game_mode": "turbo"}})["map"]["mode"] is None)
    g = dota_gsi.GSI(lambda: "x", lambda: "")
    g.accept(p)
    check("GSI.state leva game_mode para live", g.state()["live"]["game_mode"] == 23)

    # ---- imagem de habilidade
    with tempfile.TemporaryDirectory() as d:
        od, net, clock = loaded(d)
        check("img_path abil: só id conhecido", od.img_path("abil", 5003).endswith("antimage_mana_break.png") and od.img_path("abil", 1) is None)
        got = []

        class Resp:
            def __init__(self, b): self.b = b
            def read(self, n): return self.b
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def opener(req, timeout=0):
            got.append(req.full_url)
            return Resp(dota_img.PNG + b"x")
        px = dota_img.ImageProxy(Path(d, "img"), lambda: "tok", lambda: None, cdn_path=od.img_path, cdn_opener=opener)
        k = px.key()
        st, ct, body, _ = px.handle(f"/dota/img/abil/5003?k={k}")
        check("proxy: ícone de habilidade vem só do CDN da Valve (host fixo)", st == 200 and got == [dota_img.CDN_HOST + "/apps/dota2/images/dota_react/abilities/antimage_mana_break.png"], str(got))
        check("proxy: id desconhecido = 404, sem chave = 403", px.handle(f"/dota/img/abil/1?k={k}")[0] == 404 and px.handle("/dota/img/abil/5003?k=zzz")[0] == 403)


main()
print()
print("Tudo certo." if not fails else f"FALHARAM: {fails}")
sys.exit(1 if fails else 0)

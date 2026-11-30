"""OpenDota (https://api.opendota.com, sem chave, SOMENTE GET) para a aba Dota sem o DotaCopilot.

Só o Steam ID público configurado no painel (SteamID64 ou o número de 32 bits). Endpoints:
  /players/{id}               perfil e medalha (rank_tier)
  /players/{id}/recentMatches últimas partidas (herói, V/D, KDA, duração, GPM/XPM; também serve de "resultado oficial")
  /players/{id}/heroes        mais jogados
  /players/{id}/wl            vitórias e derrotas totais
  /constants/heroes           id -> nome (e caminho da imagem no CDN da Valve)
  /constants/items            nome interno -> id, nome, custo, componentes (e imagem)
  /heroes/{id}/itemPopularity itens mais comprados do herói por fase (tela da partida; a chave é o id do item)
  /benchmarks?hero_id=        percentis de GPM, XPM e last hits/min do herói (média da partida inteira)
  /explorer?sql=              SQL público (só SELECT montado aqui, só ids numéricos): build do herói no patch atual (habilidades,
                              talentos, itens iniciais, itens principais e neutros) das partidas PARSEADAS do OpenDota
  /constants/patch, ability_ids, hero_abilities, abilities   patch atual e nomes/ícones das habilidades e talentos
Cache em disco (dota-od.json ao lado do config.json, atômico, corrompido vira .bad-<data-hora>): perfil/recentes/heróis/wl
renovam só com aparelho conectado E alguém olhando o Dota (tela Dota vista há < 15 min ou partida em curso): recentes a cada 10 min,
perfil/heróis/V-D a cada 1 h; as constantes a cada 7 dias. Limite próprio de 1000 chamadas por dia (o plano grátis dá 2000/dia e
60/min); falha de rede não conta no limite; erro seguido = recuo 1/2/4/8/10 min, 429 = 5 min; a última cópia continua valendo, com a data.
No log só "OpenDota ok/erro" (nunca ID, nome ou conteúdo). Nada é escrito em nenhuma API."""
import calendar
import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from dota_gsi import steam64, STEAM64_BASE

log = logging.getLogger("companion.dota.od")

BASE = os.environ.get("COMPANION_OD_BASE") or "https://api.opendota.com/api"   # a variável é só dos testes
CDN_HOST = "https://cdn.cloudflare.steamstatic.com"
TTL_S = 600
# Releitura do perfil: só as partidas recentes a cada 10 min (também servem ao resultado oficial); medalha, mais jogados e V/D
# mudam devagar, 1 h. (O servidor relia as 4 partes a cada 10 min o dia todo: 576 chamadas/dia, mais que o limite.)
SEC_TTL = {"recent": 600, "profile": 3600, "heroes": 3600, "wl": 3600}
CONST_TTL_S = 7 * 86400
DAILY_MAX = 1000
TIMEOUT_S = 8
MAX_BYTES = 8 * 1024 * 1024
BACKOFF_429_S = 300
BACKOFF_ERR_S = 60
BACKOFF_LADDER_S = (60, 120, 240, 480, 600)   # erro de rede/servidor repetido: 1, 2, 4, 8 e 10 min (volta ao 1 º com um sucesso)
WATCH_EVERY_S, WATCH_MAX_S, WATCH_MAX_CALLS = 30, 600, 20
MATCH_BATCH = 3            # itens das partidas: no máximo 3 leituras de /matches/{id} por ciclo (10 min); cada partida é lida uma vez
MATCH_TRIES = 3            # partida sem os itens do jogador: desiste depois de 3 tentativas
EXT_HOSTS = "https://www.opendota.com/assets/images/dota2/rank_icons/"   # medalhas e estrelas (a Valve não serve esses PNG pelo CDN dela)
AVATAR_HOST = "https://avatars.steamstatic.com/"
_AVATAR = re.compile(r"https://avatars\.[a-z.]*steamstatic\.com/([0-9a-f]{40})(?:_full)?\.jpg")
RECENT_KEEP = 10
TOP_KEEP = 10
MEDALS = ("Arauto", "Guardião", "Cruzado", "Arconte", "Lenda", "Ancião", "Divino", "Imortal")
_IMG_PATH = re.compile(r"/apps/dota2/images/[a-z0-9_/\-]{1,120}\.png")
SECTIONS = ("profile", "recent", "heroes", "wl")
HERO_TTL_S = 86400          # itemPopularity e benchmarks por herói: 1 leitura por dia (2 chamadas)
HERO_KEEP = 40              # heróis guardados no disco (os mais recentes)
# Corte das fases do itemPopularity, conferido no código do OpenDota (svc/util/queries.ts, getHeroItemPopularity; usa as 100
# partidas mais novas do herói no banco deles): start = compra em t <= 0 e custo <= 600; early = 0 < t < 10 min e custo >= 500;
# mid = 10 <= t < 25 min e custo >= 1000; late = t >= 25 min e custo >= 2000. A descrição da API diz "partidas profissionais".
POP_PHASES = (("start_game_items", "start"), ("early_game_items", "early"), ("mid_game_items", "mid"), ("late_game_items", "late"))
PH_ORDER = [p for _, p in POP_PHASES]
BENCH_KEYS = (("gpm", "gold_per_min"), ("xpm", "xp_per_min"), ("lh", "last_hits_per_min"))
COACH_MIN_S = 300           # antes de 5 min de jogo o ritmo ainda não diz nada
COACH_ITEMS = 4
# Build do herói (Explorer SQL). O Explorer só tem detalhe (habilidades, compras, neutros) das partidas parseadas, e no patch
# atual TODAS são lobby_type=1 (prática/torneio, quase tudo Captain's Mode): não há nenhuma ranked (lobby_type=7) lá, conferido
# por consulta. O card diz isso; nunca "ranked".
LOBBY_TYPE = 1
LOBBY_LABEL = "Prática/torneio"
BUILD_MIN_N = 100           # abaixo disso o bloco inteiro some
EXPLORER_TIMEOUT_S = 25
BUILD_BACKOFF_S = 300       # Explorer lento/fora: tenta de novo em 5 min, sem travar as outras leituras
SKILL_LEVELS = 18
CORE_MIN_PCT, SIT_MIN_PCT, MAIN_MIN_COST = 40, 10, 1000   # principal = no inventário final de >= 40% (situacional >= 10%), custo >= 1000
ATTR_NAME = "special_bonus_attributes"   # o ponto de habilidade gasto em +2 atributos
TURBO_MODE = 23             # DOTA_GameMode / OpenDota constants/game_mode: "game_mode_turbo"


class OdError(Exception):
    def __init__(self, kind, code=None):
        super().__init__(kind)
        self.kind, self.code = kind, code


def account_id(value):
    """Número de 32 bits (account_id do OpenDota) a partir do que o painel guarda, ou None."""
    s = steam64(value)
    return None if s is None else s - STEAM64_BASE


def medal(rank_tier):
    """'Lenda 3' a partir do rank_tier do OpenDota (dezena = medalha, unidade = estrelas); None se não houver."""
    if not isinstance(rank_tier, int) or isinstance(rank_tier, bool) or rank_tier < 10:
        return None
    tier, stars = divmod(rank_tier, 10)
    if not 1 <= tier <= len(MEDALS):
        return None
    name = MEDALS[tier - 1]
    return f"{name} {stars}" if 1 <= stars <= 5 and tier < 8 else name


def http_get(url, timeout=TIMEOUT_S):
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "companion-pc"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        raise OdError("limite" if e.code == 429 else "http", e.code) from None
    except (urllib.error.URLError, OSError, TimeoutError):
        raise OdError("rede") from None
    if len(raw) > MAX_BYTES:
        raise OdError("grande")
    try:
        return json.loads(raw.decode("utf-8"))
    except ValueError:
        raise OdError("formato") from None


def _i(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def trim_profile(d):
    if not isinstance(d, dict):
        raise OdError("formato")
    p = d.get("profile") if isinstance(d.get("profile"), dict) else {}
    name = p.get("personaname")
    av = _AVATAR.fullmatch(p.get("avatarfull")) if isinstance(p.get("avatarfull"), str) else None
    return {"name": name[:40] if isinstance(name, str) else None, "avatar": av.group(1) if av else None, "rank_tier": _i(d.get("rank_tier")),
            "leaderboard": _i(d.get("leaderboard_rank")), "has_profile": bool(p)}


def trim_recent(d):
    if not isinstance(d, list):
        raise OdError("formato")
    out = []
    for m in d[:RECENT_KEEP]:
        if not isinstance(m, dict) or _i(m.get("match_id")) is None:
            continue
        slot, rw = _i(m.get("player_slot")), m.get("radiant_win")
        out.append({"match_id": m["match_id"], "hero_id": _i(m.get("hero_id")),
                    "win": (slot < 128) == rw if slot is not None and isinstance(rw, bool) else None,
                    "k": _i(m.get("kills")), "d": _i(m.get("deaths")), "a": _i(m.get("assists")),
                    "duration_s": _i(m.get("duration")), "start": _i(m.get("start_time")),
                    "gpm": _i(m.get("gold_per_min")), "xpm": _i(m.get("xp_per_min")),
                    "last_hits": _i(m.get("last_hits")), "hero_damage": _i(m.get("hero_damage"))})
    return out


def trim_heroes(d):
    if not isinstance(d, list):
        raise OdError("formato")
    out = []
    for h in d[:TOP_KEEP]:
        try:
            hid, g, w = int(h["hero_id"]), _i(h.get("games")), _i(h.get("win"))
        except (KeyError, TypeError, ValueError):
            continue
        if g:
            out.append({"hero_id": hid, "games": g, "win": w, "last_played": _i(h.get("last_played"))})
    return out


def trim_wl(d):
    if not isinstance(d, dict) or _i(d.get("win")) is None or _i(d.get("lose")) is None:
        raise OdError("formato")
    return {"win": d["win"], "lose": d["lose"]}


def trim_match(d, acc):
    """Itens do jogador numa partida (/matches/{id}): ([6 ids ou None], item neutro ou None), ou (None, None) se ele não aparece."""
    if not isinstance(d, dict) or not isinstance(d.get("players"), list):
        raise OdError("formato")
    for p in d["players"]:
        if isinstance(p, dict) and p.get("account_id") == acc:
            its = [_i(p.get(f"item_{n}")) or None for n in range(6)]
            return its, _i(p.get("item_neutral")) or None
    return None, None


def _img(v):
    p = v.split("?", 1)[0] if isinstance(v, str) else ""
    return p if _IMG_PATH.fullmatch(p) else None


def trim_const_heroes(d):
    if not isinstance(d, dict):
        raise OdError("formato")
    out = {}
    for h in d.values():
        if isinstance(h, dict) and _i(h.get("id")) and isinstance(h.get("localized_name"), str):
            k = h.get("name")
            out[str(h["id"])] = {"n": h["localized_name"][:40], "img": _img(h.get("img")), "icon": _img(h.get("icon")),
                                 "k": k if isinstance(k, str) and re.fullmatch(r"npc_dota_hero_[a-z0-9_]{1,40}", k) else None}
    if not out:
        raise OdError("formato")
    return out


def trim_const_items(d):
    if not isinstance(d, dict):
        raise OdError("formato")
    out = {}
    for key, it in d.items():
        if isinstance(it, dict) and _i(it.get("id")) and isinstance(it.get("dname"), str) and re.fullmatch(r"[a-z0-9_]{1,60}", key):
            comp = it.get("components")
            out[key] = {"id": it["id"], "n": it["dname"][:40], "cost": _i(it.get("cost")), "img": _img(it.get("img")),
                        "c": [c for c in comp if isinstance(c, str) and re.fullmatch(r"[a-z0-9_]{1,60}", c)] if isinstance(comp, list) else []}
    if not out:
        raise OdError("formato")
    return out


def trim_pop(d):
    """itemPopularity -> {fase: [[id, vezes], ...]} (as 12 mais compradas de cada fase)."""
    if not isinstance(d, dict):
        raise OdError("formato")
    out = {}
    for field, ph in POP_PHASES:
        v = d.get(field)
        if not isinstance(v, dict):
            raise OdError("formato")
        rows = [[int(k), n] for k, n in v.items() if str(k).isdigit() and _i(n) is not None and n > 0]
        out[ph] = sorted(rows, key=lambda r: -r[1])[:12]
    return out


def trim_bench(d):
    """benchmarks -> {gpm|xpm|lh: [[percentil, valor], ...]} em ordem crescente; faltar uma série = formato inválido."""
    r = d.get("result") if isinstance(d, dict) else None
    if not isinstance(r, dict):
        raise OdError("formato")
    out = {}
    for k, field in BENCH_KEYS:
        rows = [[x["percentile"], x["value"]] for x in r.get(field) or []
                if isinstance(x, dict) and isinstance(x.get("percentile"), (int, float)) and isinstance(x.get("value"), (int, float))
                and not isinstance(x.get("value"), bool)]
        if not rows:
            raise OdError("formato")
        out[k] = sorted(rows)
    return out


_NAME = re.compile(r"[a-z0-9_]{1,80}")


def trim_const_patch(d):
    """constants/patch -> {name, ts, prev: {name, ts}|None}: o patch mais novo e o anterior (lançamento em epoch s, UTC)."""
    if not isinstance(d, list):
        raise OdError("formato")
    ok = []
    for p in d:
        if not isinstance(p, dict) or not isinstance(p.get("name"), str) or not isinstance(p.get("date"), str):
            continue
        try:
            ts = calendar.timegm(time.strptime(p["date"][:19], "%Y-%m-%dT%H:%M:%S"))
        except ValueError:
            continue
        if re.fullmatch(r"[0-9]{1,2}\.[0-9]{2}[a-z]?", p["name"]):
            ok.append({"name": p["name"], "ts": ts})
    ok.sort(key=lambda x: x["ts"])
    if not ok:
        raise OdError("formato")
    return {**ok[-1], "prev": ok[-2] if len(ok) > 1 else None}


def trim_abil(ids, habs, abilities, heroes):
    """{id do herói: {"a": [[id, nome, texto, img] das habilidades que sobem de nível, na ordem do herói],
    "t": [[id, nome, texto, nível 1..4] dos talentos]}} juntando ability_ids, hero_abilities e abilities.
    Habilidade sem id conhecido fica de fora (nada é adivinhado)."""
    if not (isinstance(ids, dict) and isinstance(habs, dict) and isinstance(abilities, dict) and isinstance(heroes, dict)):
        raise OdError("formato")
    name2id = {v: int(k) for k, v in ids.items() if isinstance(v, str) and k.isdigit() and _NAME.fullmatch(v)}

    def dn(nm):
        a = abilities.get(nm)
        t = a.get("dname") if isinstance(a, dict) else None
        return (t[:80] if isinstance(t, str) else None), (_img(a.get("img")) if isinstance(a, dict) else None)

    out = {}
    for hid, h in heroes.items():
        e = habs.get(h.get("k")) if isinstance(h, dict) and h.get("k") else None
        if not isinstance(e, dict):
            continue
        a, t = [], []
        for nm in e.get("abilities") or []:
            if isinstance(nm, str) and nm != "generic_hidden" and nm in name2id:
                text, img = dn(nm)
                a.append([name2id[nm], nm, text, img])
        for x in e.get("talents") or []:
            nm, lvl = (x.get("name"), x.get("level")) if isinstance(x, dict) else (None, None)
            if isinstance(nm, str) and nm in name2id and _i(lvl) in (1, 2, 3, 4):
                t.append([name2id[nm], nm, dn(nm)[0], lvl])
        if a:
            out[hid] = {"a": a, "t": t}
    if not out:
        raise OdError("formato")
    return out


def hb_sql(hid, t0):
    """As 5 consultas SELECT da build do herói (só inteiros entram no texto): habilidades por nº do ponto gasto, itens
    iniciais (tudo comprado em t <= 0), 1ª compra de cada item (tempo médio), inventário final e neutros com encantamento."""
    f = f"pm.hero_id={int(hid)} and m.lobby_type={LOBBY_TYPE} and m.start_time>={int(t0)}"
    j = "from player_matches pm join matches m using(match_id)"
    return {
        "a": f"select u.o n,u.a,count(*) c {j}, unnest(pm.ability_upgrades_arr) with ordinality as u(a,o) where {f} and u.o<=30 group by 1,2",
        "s": ("select s,count(*) c from (select (select string_agg(x.v->>'key',',' order by x.v->>'key') from unnest(pm.purchase_log) as x(v) "
              f"where (x.v->>'time')::int<=0) s {j} where {f} and pm.purchase_log is not null) y group by 1 order by 2 desc limit 5"),
        "t": ("select k,count(*) n,avg(t) a from (select e.v->>'key' k,min((e.v->>'time')::int) t "
              f"{j}, unnest(pm.purchase_log) as e(v) where {f} and pm.purchase_log is not null group by pm.match_id,pm.player_slot,e.v->>'key') x "
              "group by k order by n desc limit 80"),
        "f": "select i,count(*) c from (" + " union all ".join(f"select item_{n} i {j} where {f}" for n in range(6)) + ") x group by 1 order by 2 desc limit 60",
        "n": ("select e.v->>'item_neutral' k,e.v->>'item_neutral_enhancement' en,count(distinct (pm.match_id,pm.player_slot)) c "
              f"{j}, unnest(pm.neutral_item_history) as e(v) where {f} group by 1,2 order by 3 desc limit 80"),
    }


def _rows(d):
    r = d.get("rows") if isinstance(d, dict) else None
    if not isinstance(r, list):
        raise OdError("formato")
    return [x for x in r if isinstance(x, dict)]


def _num(v):
    try:
        return float(v) if not isinstance(v, bool) and v is not None else None
    except (TypeError, ValueError):
        return None


def _en_label(k):
    """'enhancement_alert' -> 'Alert' (o nome do jogo, em inglês; só tira o prefixo)."""
    if not isinstance(k, str) or not re.fullmatch(r"enhancement_[a-z0-9_]{1,40}", k):
        return None
    return k[len("enhancement_"):].replace("_", " ").capitalize()


def talent_ids(ids):
    """Ids de TODOS os talentos (special_bonus_*) do ability_ids: um talento de outro patch ainda é um talento na ordem de habilidades."""
    if not isinstance(ids, dict):
        raise OdError("formato")
    return sorted(int(k) for k, v in ids.items() if k.isdigit() and isinstance(v, str) and v.startswith("special_bonus") and v != ATTR_NAME)


def attr_ids(ids):
    """Id do "Bônus de atributos" (ponto gasto em +2 atributos): não é talento nem habilidade."""
    return sorted(int(k) for k, v in ids.items() if k.isdigit() and v == ATTR_NAME) if isinstance(ids, dict) else []


def trim_hb(raw, cat, ab, patch, win=None, tal_ids=(), attr=()):
    """Linhas do Explorer -> build agregada do herói. cat = catálogo de itens {chave: {id, n, cost}}, ab = {"a","t"} do herói.
    Cada bloco só existe com >= BUILD_MIN_N jogadores na amostra dele; sem isso o campo fica None (a tela esconde)."""
    ra, rs, rt, rf, rn = (_rows(raw[k]) for k in ("a", "s", "t", "f", "n"))
    byid = {v["id"]: k for k, v in cat.items()}
    by_o = {}
    for r in ra:
        o, a, c = _i(r.get("n")), _i(r.get("a")), _i(r.get("c"))
        if o and a and c:
            by_o.setdefault(o, {})[a] = c
    n_a = sum(by_o.get(1, {}).values())
    abil = {x[0]: x for x in ab["a"]}
    tal = {x[0]: x for x in ab["t"]}
    tal_set = set(tal_ids)
    out = {"n_a": n_a, "n_p": 0, "skills": None, "talents": None, "start": None, "core": None, "sit": None, "neutrals": None}
    if n_a >= BUILD_MIN_N:
        seq = []
        for n in range(1, SKILL_LEVELS + 1):
            row = by_o.get(n) or {}
            tot = sum(row.values())
            if not row or tot < BUILD_MIN_N:
                seq = None
                break
            a, c = max(row.items(), key=lambda kv: kv[1])
            is_t, is_a = a in tal or a in tal_set, a in attr       # talento (mesmo de outro patch) ou +atributos = marca, sem nome
            if a not in abil and not is_t and not is_a:
                seq = None            # líder sem identificação: a linha some em vez de chutar
                break
            seq.append({"id": a, "pct": round(100 * c / tot), "tal": is_t, "attr": is_a})
        if seq:
            leveled = [x for x in ab["a"] if sum(by_o.get(o, {}).get(x[0], 0) for o in by_o) >= 0.05 * n_a]
            letters = len(leveled) == 4          # Q W E R só quando o herói tem exatamente 4 habilidades que sobem
            key = {x[0]: "QWER"[i] for i, x in enumerate(leveled)} if letters else {}
            for q in seq:
                q["k"] = key.get(q["id"])
            out["skills"] = {"seq": seq, "letters": letters,
                             "abil": [{"id": x[0], "n": x[2], "k": key.get(x[0])} for x in leveled]}
        rows = []
        for lv in (1, 2, 3, 4):
            pair = [x for x in ab["t"] if x[3] == lv]
            if len(pair) != 2:
                continue
            cs = [sum(by_o.get(o, {}).get(x[0], 0) for o in by_o) for x in pair]
            if sum(cs) < BUILD_MIN_N:
                continue
            rows.append({"lvl": 10 + 5 * (lv - 1), "top": 0 if cs[0] >= cs[1] else 1,
                         "o": [{"id": x[0], "n": x[2], "pct": round(100 * c / sum(cs))} for x, c in zip(pair, cs)]})
        out["talents"] = rows or None
    n_p = max((_i(r.get("n")) or 0 for r in rt), default=0)
    out["n_p"] = n_p
    if n_p >= BUILD_MIN_N:
        avg = {r.get("k"): _num(r.get("a")) for r in rt if isinstance(r.get("k"), str)}
        sets = []
        for r in rs:
            c, s = _i(r.get("c")), r.get("s")
            if not c or not isinstance(s, str) or not s:
                continue
            cnt = {}
            for k in s.split(","):
                cnt[k] = cnt.get(k, 0) + 1
            if any(k not in cat for k in cnt):
                continue
            sets.append({"pct": round(100 * c / n_p), "items": [{"id": cat[k]["id"], "n": cat[k]["n"], "q": q} for k, q in cnt.items()]})
        out["start"] = sets[:2] or None
        core, sit = [], []
        for r in rf:
            iid, c = _i(r.get("i")), _i(r.get("c"))
            k = byid.get(iid)
            if not k or not c or k.startswith("recipe_") or (cat[k]["cost"] or 0) < MAIN_MIN_COST:
                continue
            pct, t = round(100 * c / n_p), avg.get(k)
            e = {"id": iid, "n": cat[k]["n"], "cost": cat[k]["cost"], "pct": pct, "min": round(t / 60) if t is not None and t > 0 else None}
            if pct >= CORE_MIN_PCT:
                core.append(e)
            elif pct >= SIT_MIN_PCT:
                sit.append(e)
        core.sort(key=lambda e: (e["min"] is None, e["min"] or 0, -e["pct"]))
        sit.sort(key=lambda e: -e["pct"])
        out["core"], out["sit"] = core[:8] or None, sit[:6] or None
        agg = {}
        for r in rn:
            k, en, c = r.get("k"), r.get("en"), _i(r.get("c"))
            if not isinstance(k, str) or k not in cat or not c:
                continue
            g = agg.setdefault(k, {"c": 0, "ens": {}})
            g["c"] += c
            lab = _en_label(en)
            if lab:
                g["ens"][lab] = g["ens"].get(lab, 0) + c
        neu = []
        for k, g in agg.items():
            en = max(g["ens"].items(), key=lambda kv: kv[1]) if g["ens"] else None
            neu.append({"id": cat[k]["id"], "n": cat[k]["n"], "pct": round(100 * g["c"] / n_p),
                        "en": en[0] if en else None, "en_pct": round(100 * en[1] / g["c"]) if en else None})
        neu.sort(key=lambda e: -e["pct"])
        out["neutrals"] = neu[:6] or None     # sem tier: o constants/items do OpenDota não tem o campo (conferido), nada de agrupar
    out["patch"], out["t0"] = patch["name"], patch["ts"]
    out["win"] = (win or {}).get("label") or patch["name"]      # patch(es) da amostra, p.ex. "7.41–7.42"
    out["since"] = (win or {}).get("since") or patch["ts"]
    return out


class OpenDota:
    def __init__(self, path, steam_fn, fetch=http_get, clock=time.time):
        self.path, self.steam_fn, self.fetch, self.clock = path, steam_fn, fetch, clock
        self.lock = threading.Lock()
        self.data = self._load()
        self.blocked_until = 0.0
        self.hb_err = None
        self.hb_blocked_until = 0.0  # Explorer (build do herói) fora/lento: recuo próprio
        self.error = None           # tipo do último erro (None = ok)
        self.err_streak = 0         # erros seguidos (escada do recuo)
        self.active = True          # False = ninguém olha o Dota (tela fechada e sem partida): o perfil não é relido (o servidor liga/desliga)
        self.watch = None            # {"id", "since", "last", "calls"}
        self.official = None         # entrada de recentMatches da partida observada, quando aparece
        self.match_batch_at = -1e12  # última leitura em lote de /matches/{id}
        self.want = None             # herói da partida em curso: só ele gera leituras de /heroes e /benchmarks
        self._idx = None             # (marca, {id: chave}) do catálogo de itens
        self.on_recent = None        # função(lista de recentMatches já limpa): o servidor arquiva as partidas do mês (recap.DotaMonth)
        self._sync_account()

    # ------------------------------------------------------------ disco
    def _load(self):
        try:
            d = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(d, dict) and d.get("v") == 1:
                d.setdefault("sec", {})
                d.setdefault("consts", {})
                d.setdefault("calls", {"day": "", "n": 0})
                d.setdefault("matches", {})
                d.setdefault("pop", {})
                d.setdefault("bench", {})
                d.setdefault("hb", {})
                return d
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            try:
                os.replace(self.path, self.path.with_name(self.path.name + ".bad-" + time.strftime("%Y%m%d-%H%M%S")))
            except OSError:
                pass
        return {"v": 1, "account": None, "sec": {}, "consts": {}, "matches": {}, "pop": {}, "bench": {}, "hb": {}, "calls": {"day": "", "n": 0}}

    def _save(self):
        try:
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps(self.data, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, self.path)
        except OSError:
            pass

    def _sync_account(self):
        """Steam ID trocado: esquece perfil/partidas da conta anterior (as constantes ficam)."""
        acc = account_id(self.steam_fn())
        if self.data.get("account") != acc:
            self.data["account"] = acc
            self.data["sec"] = {}
            self.data["matches"] = {}
            self.watch = self.official = None
            self._save()
        return acc

    # ------------------------------------------------------------ chamadas
    def _day(self):
        return time.strftime("%Y-%m-%d", time.localtime(self.clock()))

    def calls_today(self):
        c = self.data["calls"]
        return c["n"] if c.get("day") == self._day() else 0

    def _get(self, path):
        now = self.clock()
        if now < self.blocked_until:
            raise OdError("espera")
        c = self.data["calls"]
        if c.get("day") != self._day():
            c["day"], c["n"] = self._day(), 0
        if c["n"] >= DAILY_MAX:
            raise OdError("cota")
        c["n"] += 1
        try:
            out = self.fetch(BASE + path, timeout=EXPLORER_TIMEOUT_S) if path.startswith("/explorer") else self.fetch(BASE + path)
            self.err_streak = 0
            return out
        except OdError as e:
            if e.kind == "rede":
                c["n"] -= 1       # nem chegou ao OpenDota (sem rede/prazo): não gasta o limite do dia
            if path.startswith("/explorer") and e.kind != "limite":
                self.hb_blocked_until = now + BUILD_BACKOFF_S     # Explorer lento/fora só segura a build; o resto segue
            elif e.code != 404:   # 404 = esta partida/perfil não existe lá; não é motivo para parar as outras leituras
                if e.kind == "limite":
                    self.blocked_until = now + BACKOFF_429_S
                else:
                    self.blocked_until = now + BACKOFF_LADDER_S[min(self.err_streak, len(BACKOFF_LADDER_S) - 1)]
                    self.err_streak += 1
            raise

    def _store(self, group, key, d):
        self.data[group][key] = {"at": int(self.clock()), "d": d}
        if group in ("pop", "bench", "hb") and len(self.data[group]) > HERO_KEEP:
            for k in sorted(self.data[group], key=lambda k: self.data[group][k]["at"])[:-HERO_KEEP]:
                del self.data[group][k]
        self._save()

    def _fill(self, group, key, path, trim):
        d = trim(self._get(path))
        self._store(group, key, d)
        if group == "sec" and key == "recent" and self.on_recent:
            try:
                self.on_recent(d)
            except Exception:  # noqa: BLE001  (o arquivo da retrospectiva nunca derruba a leitura do OpenDota)
                pass

    def _stale(self, group, key, ttl):
        e = self.data[group].get(key)
        return not e or self.clock() - e["at"] >= ttl

    # ------------------------------------------------------------ agenda de leituras
    def watch_match(self, match_id):
        """Pós-jogo: procura essa partida em recentMatches (a cada 30 s, até 10 min e 20 chamadas)."""
        mid = _i(match_id)
        if mid is None or (self.watch and self.watch["id"] == mid) or (self.official and self.official["match_id"] == mid):
            return
        self.official = None
        self.watch = {"id": mid, "since": self.clock(), "last": 0.0, "calls": 0}

    def _watching(self):
        w = self.watch
        if not w:
            return False
        if self.clock() - w["since"] > WATCH_MAX_S or w["calls"] >= WATCH_MAX_CALLS:
            self.watch = None
            return False
        return bool(account_id(self.steam_fn()))

    def needs(self, has_clients=True):
        """Lista do que está vencido (vazia = nada a fazer agora)."""
        if not has_clients or self.clock() < self.blocked_until:
            return []
        acc = self._sync_account()
        todo = []
        if self._stale("consts", "heroes", CONST_TTL_S) or (self.want and not self._heroes_have_key()):
            todo.append(("consts", "heroes"))      # cópia antiga sem o nome interno (k): a build precisa dela, então relê já (não espera os 7 dias)
        if self._stale("consts", "items", CONST_TTL_S) or not self._items_have_components():
            todo.append(("consts", "items"))
        if self.want:
            k = str(self.want)
            if self._stale("pop", k, HERO_TTL_S):
                todo.append(("pop", k))
            if self._stale("bench", k, HERO_TTL_S):
                todo.append(("bench", k))
            if self.clock() >= self.hb_blocked_until:
                if self._stale("consts", "patch", CONST_TTL_S):
                    todo.append(("consts", "patch"))
                if self._stale("consts", "abil", CONST_TTL_S) or not self._heroes_have_key():
                    todo.append(("consts", "abil"))
                if self._hb_stale(k):
                    todo.append(("hb", k))
        if acc:
            if self.active or self._watching():     # ninguém olhando o Dota e sem partida: não relê o perfil
                todo += [("sec", s) for s in SECTIONS if self._stale("sec", s, SEC_TTL[s])]
            if self._watching() and self.clock() - self.watch["last"] >= WATCH_EVERY_S and ("sec", "recent") not in todo:
                todo.append(("sec", "recent"))
            if self._batch_ok() and self._missing_matches():
                todo.append(("match", None))
        return todo

    def _heroes_have_key(self):
        d = (self.data["consts"].get("heroes") or {}).get("d")
        return not d or "k" in next(iter(d.values()))      # cópia antiga (sem o nome interno) = relê uma vez

    def _patch(self):
        return (self.data["consts"].get("patch") or {}).get("d")

    def _hb_stale(self, k):
        e, p = self.data["hb"].get(k), self._patch()
        return not e or self.clock() - e["at"] >= HERO_TTL_S or (p is not None and e["d"].get("t0") != p["ts"])

    def _items_have_components(self):
        d = (self.data["consts"].get("items") or {}).get("d")
        return not d or "c" in next(iter(d.values()))     # cópia antiga (sem componentes) = relê uma vez

    def set_active(self, on):
        """O servidor diz se alguém está olhando o Dota (tela aberta há pouco ou partida em curso)."""
        self.active = bool(on)

    def want_hero(self, hid):
        """O herói da partida em curso (id numérico) ou None."""
        self.want = hid if isinstance(hid, int) and not isinstance(hid, bool) and hid > 0 else None

    def _missing_matches(self):
        """Partidas recentes sem itens guardados (a mais nova primeiro). Guardadas para sempre: uma leitura por partida."""
        out = []
        for m in self._sec("recent") or []:
            e = self.data["matches"].get(str(m["match_id"]))
            if e is None or (e.get("i") is None and e.get("n", 0) < MATCH_TRIES):
                out.append(m["match_id"])
        return out

    def _batch_ok(self):
        return self.clock() - self.match_batch_at >= TTL_S

    def due(self, has_clients=True):
        return bool(self.needs(has_clients))

    def refresh(self, force=False, has_clients=True):
        """Faz as leituras vencidas (uma por vez, parando no primeiro erro). True se algo mudou."""
        with self.lock:
            acc = self._sync_account()
            todo = self.needs(has_clients) if not force else [("sec", s) for s in SECTIONS] if acc else []
            changed = False
            for group, key in [t for t in todo if t[0] != "match"]:
                try:
                    if group in ("pop", "bench"):
                        self._fill(group, key, f"/heroes/{key}/itemPopularity" if group == "pop" else f"/benchmarks?hero_id={key}",
                                   trim_pop if group == "pop" else trim_bench)
                    elif group == "hb":
                        self._fill_hb(key)
                    elif group == "consts" and key == "abil":
                        self._fill_abil()
                    elif group == "consts":
                        self._fill("consts", key, f"/constants/{key}", {"heroes": trim_const_heroes, "items": trim_const_items, "patch": trim_const_patch}[key])
                    else:
                        path = {"profile": f"/players/{acc}", "recent": f"/players/{acc}/recentMatches",
                                "heroes": f"/players/{acc}/heroes", "wl": f"/players/{acc}/wl"}[key]
                        trim = {"profile": trim_profile, "recent": trim_recent, "heroes": trim_heroes, "wl": trim_wl}[key]
                        if key == "recent" and self.watch:
                            self.watch["last"], self.watch["calls"] = self.clock(), self.watch["calls"] + 1
                        self._fill("sec", key, path, trim)
                        if key == "recent":
                            self._check_watch()
                    changed = True
                    if self.error:
                        log.info("OpenDota ok")
                    self.error = None
                except OdError as e:
                    if group == "hb" or (group == "consts" and key in ("patch", "abil")):
                        if self.hb_err != e.kind:
                            if e.kind == "espera":
                                log.info("OpenDota build adiada (constantes incompletas)")
                            else:
                                log.warning("OpenDota build erro (%s)", e.kind)
                        self.hb_err = e.kind          # só a build do herói fica sem dado; perfil/partidas seguem
                        self.hb_blocked_until = max(self.hb_blocked_until, self.clock() + 60)
                        continue
                    if e.kind != "espera" and self.error != e.kind:
                        log.warning("OpenDota erro (%s)", e.kind)
                    self.error = e.kind
                    self._save()
                    return changed
            if acc and self._batch_ok() and self._missing_matches():
                changed = self._fetch_matches(acc) or changed
            return changed

    def _fill_abil(self):
        """Nomes/ícones de habilidades e talentos (3 leituras de constantes; renova a cada 7 dias com o resto)."""
        hs = (self.data["consts"].get("heroes") or {}).get("d")
        if not hs or not self._heroes_have_key():
            raise OdError("espera")
        ids = self._get("/constants/ability_ids")
        d = trim_abil(ids, self._get("/constants/hero_abilities"), self._get("/constants/abilities"), hs)
        self.data["consts"]["abil"] = {"at": int(self.clock()), "d": d, "tal": talent_ids(ids), "attr": attr_ids(ids)}
        self._save()

    def _fill_hb(self, key):
        """Build do herói: SELECTs no Explorer (sem token). Amostra = o patch atual; com menos de BUILD_MIN_N jogadores nele
        (patch novo, quase só torneio) amplia para "patch anterior + atual", dito no card. Falha = a cópia anterior fica
        (ou nada); nunca estimativa."""
        patch, cat = self._patch(), (self.data["consts"].get("items") or {}).get("d")
        ab = ((self.data["consts"].get("abil") or {}).get("d") or {}).get(key)
        if not patch or not cat or not ab:
            raise OdError("espera")
        wins = [{"label": patch["name"], "since": patch["ts"]}]
        if patch.get("prev"):
            wins.append({"label": f'{patch["prev"]["name"]}–{patch["name"]}', "since": patch["prev"]["ts"]})
        q = lambda sql: self._get("/explorer?sql=" + urllib.parse.quote(sql, safe=""))   # noqa: E731
        for i, w in enumerate(wins):
            sqls = hb_sql(int(key), w["since"])
            a = q(sqls["a"])
            enough = sum(r.get("c") or 0 for r in _rows(a) if r.get("n") == 1) >= BUILD_MIN_N
            if enough or i == len(wins) - 1:
                raw = {"a": a, **({k: q(sqls[k]) for k in ("s", "t", "f", "n")} if enough else {k: {"rows": []} for k in ("s", "t", "f", "n")})}
                self._store("hb", key, trim_hb(raw, cat, ab, patch, w, (self.data["consts"].get("abil") or {}).get("tal") or (), (self.data["consts"].get("abil") or {}).get("attr") or ()))
                self.hb_err = None
                return

    def _fetch_matches(self, acc):
        """Até MATCH_BATCH partidas por ciclo, da mais nova para a mais velha."""
        self.match_batch_at = self.clock()
        got = False
        for mid in self._missing_matches()[:MATCH_BATCH]:
            prev = self.data["matches"].get(str(mid)) or {}
            try:
                its, neutral = trim_match(self._get(f"/matches/{mid}"), acc)
                self.data["matches"][str(mid)] = {"i": its, "nt": neutral, "n": prev.get("n", 0) + 1}
                got = True
            except OdError as e:
                if e.code == 404:        # a partida não está disponível lá (ainda): conta a tentativa, as outras seguem
                    self.data["matches"][str(mid)] = {"i": None, "nt": None, "n": prev.get("n", 0) + 1}
                    got = True
                    continue
                if e.kind != "espera" and self.error != e.kind:
                    log.warning("OpenDota erro (%s)", e.kind)
                self.error = e.kind
                break
        if got:
            self._save()
        return got

    def refresh_manual(self):
        """Botão 'atualizar': no mínimo 60 s entre pedidos. Devolve (mudou, segundos_para_poder_de_novo)."""
        wait = 60 - (self.clock() - getattr(self, "_manual_at", -1e9))
        if wait > 0:
            return False, int(wait) + 1
        self._manual_at = self.clock()
        return self.refresh(force=True), 0

    def _check_watch(self):
        w = self.watch
        if not w:
            return
        for m in self.data["sec"]["recent"]["d"]:
            if m["match_id"] == w["id"]:
                self.official = {**m, "source": "opendota"}
                self.watch = None
                return

    # ------------------------------------------------------------ consulta (usado pelo servidor)
    def hero_name(self, hid):
        h = (self.data["consts"].get("heroes") or {}).get("d", {}).get(str(hid))
        return h["n"] if h else None

    def item(self, raw):
        """Item da GSI ('item_blink') -> {'id','name','cost'} do catálogo, ou None."""
        key = raw[5:] if isinstance(raw, str) and raw.startswith("item_") else raw
        it = (self.data["consts"].get("items") or {}).get("d", {}).get(key)
        return {"id": it["id"], "name": it["n"], "cost": it["cost"]} if it else None

    def _item_index(self):
        """{id: chave interna} do catálogo (refeito só quando o catálogo muda)."""
        e = self.data["consts"].get("items") or {}
        if not self._idx or self._idx[0] != e.get("at"):
            self._idx = (e.get("at"), {v["id"]: k for k, v in (e.get("d") or {}).items()})
        return self._idx[1]

    def _owned(self, ids):
        """Chaves dos itens que tenho + tudo o que eles contêm, direta ou indiretamente (components do constants/items)."""
        cat, byid, seen = (self.data["consts"].get("items") or {}).get("d") or {}, self._item_index(), set()
        stack = [byid[i] for i in ids if i in byid]
        while stack:
            k = stack.pop()
            if k in seen:
                continue
            seen.add(k)
            stack += [c for c in (cat.get(k) or {}).get("c", []) if c not in seen]
        return seen

    def coach(self, hid, live):
        """Bloco da partida: próximos itens, farm e meta de last hits. Só dado real do OpenDota + a GSI; sem cópia = None.
        {'items': {...}|None, 'farm': {...}|None, 'goal': {...}|None}."""
        if not (isinstance(live, dict) and isinstance(hid, int)) or live.get("game_mode") == TURBO_MODE:
            return None      # Turbo: o ritmo (minutos, percentis, meta de LH) é outro; nada é comparado com as outras partidas
        pop, bench = (self.data["pop"].get(str(hid)) or {}).get("d"), (self.data["bench"].get(str(hid)) or {}).get("d")
        cat, byid = (self.data["consts"].get("items") or {}).get("d"), self._item_index()
        clock, gold = live.get("clock_s"), live.get("gold")
        out = {"items": None, "farm": None, "goal": None}
        if pop and cat and isinstance(clock, (int, float)):
            cur = "start" if clock <= 0 else "early" if clock < 600 else "mid" if clock < 1500 else "late"
            order = PH_ORDER[PH_ORDER.index(cur):]
            have = [d.get("item_id") for d in live.get("items_detail") or [] if isinstance(d, dict) and isinstance(d.get("item_id"), int)]
            owned, rows = self._owned(have), []
            for ph in order:
                for iid, n in pop.get(ph, []):
                    k = byid.get(iid)
                    if not k or k.startswith("recipe_") or k in owned or any(r["id"] == iid for r in rows):
                        continue
                    c = cat[k]["cost"]
                    if not c:
                        continue
                    rows.append({"id": iid, "name": cat[k]["n"], "cost": c, "phase": ph, "n": n,
                                 "missing": max(0, c - gold) if isinstance(gold, (int, float)) else None})
                    if len(rows) >= COACH_ITEMS:
                        break
                if len(rows) >= COACH_ITEMS or (len(rows) >= 3 and ph != cur):
                    break
            if rows:
                out["items"] = {"phase": cur, "list": rows}
        if bench and isinstance(clock, (int, float)):
            if clock < COACH_MIN_S:
                out["farm"] = {"early": True, "from": COACH_MIN_S}
            else:
                mins, lh = clock / 60, live.get("last_hits")
                mine = {"gpm": live.get("gpm"), "xpm": live.get("xpm"), "lh": round(lh / mins, 2) if isinstance(lh, (int, float)) else None}
                meters = []
                for k, _ in BENCH_KEYS:
                    v = mine[k]
                    if not isinstance(v, (int, float)):
                        continue
                    reached = [p for p, x in bench[k] if v >= x]       # último ponto alcançado, sem interpolar
                    r = max(reached) if reached else 0
                    meters.append({"k": k, "v": v, "pct": round(r * 100), "tone": "lo" if r < 0.3 else "mid" if r <= 0.6 else "ok"})
                out["farm"] = {"early": False, "meters": meters} if meters else None
                med = next((x for p, x in bench["lh"] if abs(p - 0.5) < 1e-9), None)
                if med is not None and isinstance(lh, (int, float)):
                    need = med * mins
                    out["goal"] = {"median_lpm": round(med, 2), "my_lpm": mine["lh"], "need": round(need), "have": lh,
                                   "pct": max(0, min(100, round(100 * lh / need))) if need > 0 else None}
        return out if any(out.values()) else None

    def hero_build(self, hid, turbo=False):
        """Build agregada do herói (habilidades, talentos, itens, neutros) do patch ATUAL, ou None (sem cópia, cópia de outro
        patch, ou nenhum bloco com amostra suficiente). turbo=True tira os minutos (o ritmo do Turbo é outro)."""
        e, p = self.data["hb"].get(str(hid)), self._patch()
        d = e["d"] if e else None
        if not d or not p or d.get("t0") != p["ts"] or not any(d.get(k) for k in ("skills", "talents", "start", "core", "sit", "neutrals")):
            return None
        out = {**d, "label": LOBBY_LABEL, "at": e["at"]}
        if turbo:
            for k in ("core", "sit"):
                out[k] = [{**x, "min": None} for x in d[k]] if d.get(k) else None
        return out

    def hb_now(self, hid, live):
        """Na partida: nível do herói (GSI), o próximo item principal que ainda não tenho e os principais já prontos.
        Só leitura da build guardada + inventário da GSI; sem nada de novo, None."""
        d = (self.data["hb"].get(str(hid)) or {}).get("d")
        if not d or not isinstance(live, dict):
            return None
        byid = self._item_index()
        have = [x.get("item_id") for x in live.get("items_detail") or [] if isinstance(x, dict) and isinstance(x.get("item_id"), int)]
        owned = self._owned(have)
        core = d.get("core") or []
        done = [x["id"] for x in core if byid.get(x["id"]) in owned]
        nxt = next((x["id"] for x in core if byid.get(x["id"]) not in owned), None)
        lv = live.get("level")
        return {"level": lv if isinstance(lv, int) and 1 <= lv <= 30 else None, "next_id": nxt, "done": done}

    def abil_img(self, aid):
        for h in ((self.data["consts"].get("abil") or {}).get("d") or {}).values():
            for x in h["a"]:
                if x[0] == aid:
                    return x[3]
        return None

    def img_path(self, kind, ident):
        """Caminho da imagem no CDN da Valve para um id JÁ conhecido (hero icon|portrait|loadout, ou item); senão None."""
        if kind == "abil":
            return self.abil_img(ident)
        if kind == "item":
            for it in list(((self.data["consts"].get("items") or {}).get("d", {})).values()):
                if it["id"] == ident:
                    return it["img"]
            return None
        h = (self.data["consts"].get("heroes") or {}).get("d", {}).get(str(ident))
        return (h["icon"] if kind == "icon" else h["img"]) if h else None

    def _sec(self, key):
        e = self.data["sec"].get(key)
        return e["d"] if e else None

    def hero_mine(self, hid):
        """{'matches','winrate','last_played','avg_kda'} do herói nos mais jogados, ou None (só os top; nunca estima)."""
        for h in self._sec("heroes") or []:
            if h["hero_id"] == hid:
                return {"matches": h["games"], "winrate": round(h["win"] / h["games"], 3) if h["win"] is not None else None,
                        "last_played": h["last_played"], "avg_kda": None}
        return None

    def lobby(self):
        """Bloco 'lobby' no formato da ponte, ou None sem dado (nunca inventa)."""
        prof, rec, top, wl = (self._sec(k) for k in SECTIONS)
        if not self.steam_fn() or (prof is None and rec is None and top is None):
            return None
        out = {"mmr": None, "today": None, "streak": None, "recent": [], "top_heroes": [], "source": "opendota"}
        if prof:
            md = medal(prof["rank_tier"])
            if md:
                tier, stars = divmod(prof["rank_tier"], 10)
                out["mmr"] = {"value": None, "estimated": False, "medal": md, "tier": tier, "stars": stars if 1 <= stars <= 5 and tier < 8 else None,
                              "leaderboard": prof["leaderboard"] if tier == 8 else None}
            out["profile"] = {"name": prof["name"], "avatar": prof.get("avatar")}
        if wl:
            out["record"] = wl
        if rec is not None:
            byid = {v["id"]: v["n"] for v in list(((self.data["consts"].get("items") or {}).get("d", {})).values())}
            out["recent"] = [{"match_id": m["match_id"], "hero_id": m["hero_id"], "hero": self.hero_name(m["hero_id"]), "win": m["win"],
                              "k": m["k"], "d": m["d"], "a": m["a"], "duration_s": m["duration_s"],
                              "ended_at": m["start"] + m["duration_s"] if m["start"] is not None and m["duration_s"] is not None else None,
                              "gpm": m.get("gpm"), "xpm": m.get("xpm"), "last_hits": m.get("last_hits"), "hero_damage": m.get("hero_damage"),
                              **self._items_of(m["match_id"], byid)} for m in rec]
            lt = time.localtime(self.clock())
            midnight = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, 0, 0, 0, 0, 0, -1))
            day = [m for m in out["recent"] if m["ended_at"] is not None and m["ended_at"] >= midnight and m["win"] is not None]
            out["today"] = {"wins": sum(1 for m in day if m["win"]), "losses": sum(1 for m in day if not m["win"])}
            wins = [m["win"] for m in out["recent"] if m["win"] is not None]
            if wins:
                n = next((i for i, w in enumerate(wins) if w != wins[0]), len(wins))
                out["streak"] = n if wins[0] else -n
        out["top_heroes"] = [{"hero_id": h["hero_id"], "hero": self.hero_name(h["hero_id"]), "matches": h["games"],
                              "winrate": round(h["win"] / h["games"], 3) if h["win"] is not None else None, "last_played": h.get("last_played") or None}
                             for h in (top or [])[:5]]
        ats = [e["at"] for e in list(self.data["sec"].values())]
        out["fetched_at"] = min(ats) if ats else None
        out["stale"] = bool(self.error) or False
        return out

    def _items_of(self, match_id, byid):
        """{'items': [{'id','name'}|None ×6], 'neutral': {...}|None} só de partida já lida em /matches/{id}; senão nada (sem chave)."""
        e = self.data["matches"].get(str(match_id))
        if not e or e.get("i") is None:
            return {}
        mk = lambda i: {"id": i, "name": byid.get(i)} if i else None  # noqa: E731
        return {"items": [mk(i) for i in e["i"]], "neutral": mk(e.get("nt"))}

    def ext_url(self, kind, ident):
        """URL externa de uma imagem JÁ conhecida (medalha/estrela do OpenDota, avatar do Steam do perfil), ou None."""
        if kind == "rank" and isinstance(ident, int) and 0 <= ident <= 8:
            return f"{EXT_HOSTS}rank_icon_{ident}.png"
        if kind == "star" and isinstance(ident, int) and 1 <= ident <= 5:
            return f"{EXT_HOSTS}rank_star_{ident}.png"
        if kind == "avatar" and isinstance(ident, str) and ident and ident == (self._sec("profile") or {}).get("avatar"):
            return f"{AVATAR_HOST}{ident}_medium.jpg"
        return None

    def status(self):
        acc = account_id(self.steam_fn())
        prof, rec = self._sec("profile"), self._sec("recent")
        if not acc:
            state = "no_id"
        elif prof is None and rec is None:
            state = "error" if self.error else "pending"
        elif not (prof and (prof["rank_tier"] or prof["has_profile"])) and not rec:
            state = "empty"      # perfil privado ou sem partidas públicas
        else:
            state = "ok"
        ats = [e["at"] for e in list(self.data["sec"].values())]
        return {"configured": bool(acc), "state": state, "error": self.error, "fetched_at": min(ats) if ats else None,
                "calls_today": self.calls_today(), "calls_max": DAILY_MAX,
                "blocked_s": max(0, int(self.blocked_until - self.clock()))}

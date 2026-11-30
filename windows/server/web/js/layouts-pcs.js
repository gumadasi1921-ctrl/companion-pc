"use strict";
// ---------------------------------------------------------------- perfis de layout (do APARELHO, não do PC)
// Um perfil guarda tema, modo, destaque, widgets do Início e a última tela. As chaves de hoje (theme, home...) continuam sendo a
// cópia de trabalho do perfil em uso (o script do tema, antes da primeira tela, e todo o resto seguem lendo as mesmas chaves);
// um gancho em store.set espelha cada mudança no perfil ativo. "Padrão" (id default) sempre existe. Nada aqui leva token,
// endereço de PC ou caminho: o pacote de compartilhar usa uma lista de campos permitidos (SHARE).
/* HG:begin */
// Grade do Início (pura, sem DOM; testada em tests/test_homegrid.js). Cada widget tem posição própria {id,size,page,c,r}.
// Modos: land (celular deitado, 3×2 por página, até 3 páginas), tablet (4×3) e port (em pé: 2 colunas × linhas que rolam, 1 "página").
// Regras: soltar põe o widget na célula-alvo; quem estava no caminho vai para o primeiro espaço livre (troca de lugar);
// depois todos "sobem" dentro da própria coluna (gravidade vertical, nunca para o lado: coluna livre continua livre).
const HG = (() => {
  const SZ = { P: [1, 1], A: [1, 2], L: [2, 1], G: [2, 2] };
  const GRID = { land: [3, 2], tablet: [4, 3], port: [2, 60] }, PAGES = 3, MODES = ["land", "port", "tablet"];
  const dims = (mode) => { const g = GRID[mode] || GRID.land; return { C: g[0], R: g[1], pages: mode === "port" ? 1 : PAGES }; };
  const wh = (it) => SZ[it.size] || SZ.P;
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const has = (it) => int(it.page, 0, 2) && int(it.c, 1, 4) && int(it.r, 1, 60);
  const key = (it) => it.page * 1e6 + it.r * 1000 + it.c;
  const order = (l) => [...l].sort((a, b) => key(a) - key(b));
  const grid = (mode) => ({ d: dims(mode), pg: [] });
  const cells = (g, p) => (g.pg[p] ||= Array.from({ length: g.d.R }, () => Array(g.d.C).fill(0)));
  const free = (g, p, c, r, w, h) => {
    if (p < 0 || p >= g.d.pages || c < 1 || r < 1 || c + w - 1 > g.d.C || r + h - 1 > g.d.R) return false;
    const m = cells(g, p);
    for (let y = r - 1; y < r - 1 + h; y++) for (let x = c - 1; x < c - 1 + w; x++) if (m[y][x]) return false;
    return true;
  };
  const mark = (g, it, v = 1) => { const [w, h] = wh(it), m = cells(g, it.page); for (let y = it.r - 1; y < it.r - 1 + h; y++) for (let x = it.c - 1; x < it.c - 1 + w; x++) m[y][x] = v; };
  const spot = (g, w, h, first = 0) => {
    const ps = [first, ...Array.from({ length: g.d.pages }, (_, i) => i).filter((i) => i !== first)].filter((p) => p >= 0 && p < g.d.pages);
    for (const p of ps) for (let r = 1; r + h - 1 <= g.d.R; r++) for (let c = 1; c + w - 1 <= g.d.C; c++) if (free(g, p, c, r, w, h)) return { page: p, c, r };
    return null;
  };
  const clean = (it) => ({ id: it.id, size: SZ[it.size] ? it.size : "P", page: it.page, c: it.c, r: it.r });
  const renum = (l) => { const used = [...new Set(l.map((x) => x.page))].sort((a, b) => a - b); return l.map((x) => ({ ...x, page: used.indexOf(x.page) })); };
  // Arruma uma lista qualquer: o que tem posição válida e livre fica onde está (na ordem de leitura); o resto vai para o 1º espaço livre.
  function settle(list, mode) {
    const g = grid(mode), seen = new Set(), items = [];
    for (const it of list || []) { if (!it || typeof it.id !== "string" || seen.has(it.id)) continue; seen.add(it.id); items.push({ id: it.id, size: SZ[it.size] ? it.size : "P", page: it.page, c: it.c, r: it.r }); }
    const placed = [], pending = [];
    for (const it of order(items.filter(has).map((x) => ({ ...x, page: x.page })))) {
      const [w, h] = wh(it);
      if (free(g, it.page, it.c, it.r, w, h)) { mark(g, it); placed.push(it); } else pending.push(it);
    }
    for (const it of items) if (!has(it)) pending.push(it);
    const over = [];
    for (const it of pending) {
      const [w, h] = wh(it), s = spot(g, w, h);
      if (!s) { over.push(it.id); continue; }
      const n = { ...clean(it), ...s }; mark(g, n); placed.push(n);
    }
    return { list: order(renum(placed)), over };
  }
  // Pela ordem da lista (como a distribuição antiga): migração, "Organizar por lista" e padrão.
  const fromOrder = (list, mode) => settle((list || []).map((x) => ({ id: x.id, size: x.size })), mode);
  function gravity(list, mode) {
    const g = grid(mode), out = [];
    for (const it of order(list)) { let r = it.r; const [w, h] = wh(it); while (r > 1 && free(g, it.page, it.c, r - 1, w, h)) r--; const n = { ...it, r }; mark(g, n); out.push(n); }
    return order(out);
  }
  const hit = (a, b) => { const [aw, ah] = wh(a), [bw, bh] = wh(b); return a.page === b.page && a.c < b.c + bw && b.c < a.c + aw && a.r < b.r + bh && b.r < a.r + ah; };
  // Põe `it` (já com o tamanho novo) em tgt; quem estava no caminho vai para o 1º espaço livre. null = não cabe.
  function put(list, it, tgt, mode, keep) {
    const d = dims(mode), [w, h] = wh(it);
    const m = { ...clean(it), page: Math.max(0, Math.min(d.pages - 1, tgt.page | 0)), c: Math.max(1, Math.min(d.C - w + 1, tgt.c | 0)), r: Math.max(1, Math.min(d.R - h + 1, tgt.r | 0)) };
    const g = grid(mode); mark(g, m);
    const out = [m], disp = [];
    for (const x of order(list.filter((y) => y.id !== it.id))) { if (hit(m, x)) disp.push(x); else { mark(g, x); out.push(x); } }
    for (const x of disp) { const [xw, xh] = wh(x), s = spot(g, xw, xh); if (!s) return null; const n = { ...x, ...s }; mark(g, n); out.push(n); }
    return keep ? order(gravity(out, mode)) : order(renum(gravity(out, mode)));   // keep: durante o arraste as páginas não mudam de número (só ao soltar)
  }
  const move = (list, id, tgt, mode, keep) => { const it = list.find((x) => x.id === id); return it ? put(list, it, tgt, mode, keep) : null; };
  const resize = (list, id, size, mode) => { const it = list.find((x) => x.id === id); return it && SZ[size] ? put(list, { ...it, size }, it, mode) : null; };
  function add(list, id, size, mode, page = 0) {
    if (list.some((x) => x.id === id) || !SZ[size]) return null;
    const g = grid(mode); for (const x of list) mark(g, x);
    const s = spot(g, ...SZ[size], page); return s ? order(renum([...list, { id, size, ...s }])) : null;
  }
  const removeIn = (list, id, mode) => order(renum(gravity(list.filter((x) => x.id !== id), mode)));
  const pagesUsed = (list) => list.reduce((a, x) => Math.max(a, x.page + 1), 0);
  return { SZ, GRID, PAGES, MODES, dims, settle, fromOrder, gravity, move, resize, add, remove: removeIn, order, pagesUsed, has };
})();
/* HG:end */
/* LOOK:begin */
// Aparência por escopo (global → página → widget), pilha e papel de parede: só dados e regras, sem DOM (testes: node tests/test_look.js).
// Nada de CSS livre: cada campo tem uma lista ou uma faixa fechada. Campo ausente = herda do escopo de cima; sem nada = o tema como está.
const LOOK = (() => {
  const FONTS = ["sans", "rounded", "condensed", "serif", "mono"];
  const FONT_CSS = { sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif', condensed: '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", sans-serif-condensed, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "SF Mono", Consolas, monospace' };
  const RANGE = { fs: [50, 200], r: [0, 32], gap: [0, 24] };       // % do tamanho, px dos cantos, px entre widgets
  const WF = ["font", "fs", "r", "bd", "sh", "gl"], PF = [...WF, "gap"];   // gap só vale para página e global (é da grade)
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const one = (o, fields) => {
    const r = {}; if (!isObj(o)) return r;
    for (const f of fields) {
      const v = o[f]; if (v === undefined || v === null) continue;
      if (f === "font") { if (FONTS.includes(v)) r.font = v; }
      else if (RANGE[f]) { if (int(v, RANGE[f][0], RANGE[f][1])) r[f] = v; }
      else if (typeof v === "boolean") r[f] = v;   // bd borda, sh sombra, gl vidro: true = ligado, false = desligado
    }
    return r;
  };
  const PGKEY = /^(land|port|tablet)\.[0-2]$/, WID = /^[a-z0-9_]{1,24}$/;
  const empty = () => ({ v: 1, g: {}, pg: {}, w: {} });
  function clean(raw) {
    const out = empty(); if (!isObj(raw)) return out;
    out.g = one(raw.g, PF);
    if (isObj(raw.pg)) for (const k of Object.keys(raw.pg).slice(0, 12)) if (PGKEY.test(k)) { const o = one(raw.pg[k], PF); if (Object.keys(o).length) out.pg[k] = o; }
    if (isObj(raw.w)) for (const k of Object.keys(raw.w).slice(0, 60)) if (WID.test(k)) { const o = one(raw.w[k], WF); if (Object.keys(o).length) out.w[k] = o; }
    return out;
  }
  const isEmpty = (ap) => !Object.keys(ap.g).length && !Object.keys(ap.pg).length && !Object.keys(ap.w).length;
  // valor que vale para o widget `id` na página `pgk` ("land.0"): o do widget, senão o da página, senão o global; undefined = o do tema
  const get = (ap, id, pgk, f) => { for (const o of [ap.w[id], ap.pg[pgk], ap.g]) if (o && o[f] !== undefined) return o[f]; return undefined; };
  const resolve = (ap, id, pgk) => { const r = {}; for (const f of PF) { const v = get(ap, id, pgk, f); if (v !== undefined) r[f] = v; } return r; };
  // gap é da página: página, senão global
  const pageGap = (ap, pgk) => { const v = ap.pg[pgk] && ap.pg[pgk].gap; return v !== undefined ? v : ap.g.gap; };
  const scopeObj = (ap, sc) => (sc.k === "g" ? ap.g : sc.k === "pg" ? ap.pg[sc.key] : ap.w[sc.id]);
  const fieldsOf = (sc) => (sc.k === "w" ? WF : PF);
  // de onde o escopo `sc` herdaria o campo `f` (o nível de cima que o define): "pg" | "g" | null (tema)
  function inherited(ap, sc, f, pgk) {
    if (sc.k === "w") { if (ap.pg[pgk] && ap.pg[pgk][f] !== undefined) return "pg"; if (ap.g[f] !== undefined) return "g"; return null; }
    if (sc.k === "pg") return ap.g[f] !== undefined ? "g" : null;
    return null;
  }
  function set(ap, sc, f, val) {   // imutável; val undefined = voltar a herdar esse campo
    const n = JSON.parse(JSON.stringify(ap));
    if (!fieldsOf(sc).includes(f)) return clean(n);
    const key = sc.k === "pg" ? sc.key : sc.id;
    const o = sc.k === "g" ? n.g : (n[sc.k][key] ||= {});
    if (val === undefined) delete o[f]; else o[f] = val;
    if (sc.k !== "g" && !Object.keys(o).length) delete n[sc.k][key];
    return clean(n);
  }
  function reset(ap, sc) {   // "voltar ao padrão": tira SÓ os ajustes desse escopo (os de cima continuam herdados)
    const n = JSON.parse(JSON.stringify(ap));
    if (sc.k === "g") n.g = {}; else if (sc.k === "pg") delete n.pg[sc.key]; else delete n.w[sc.id];
    return clean(n);
  }
  const pageKey = (mode, page) => mode + "." + page;
  // Pilha: até 8 widgets do catálogo (sem a própria pilha), sem repetir; girar sozinho: 0 = desligado
  const STACK_MAX = 8, STACK_AUTO = [0, 5, 8, 12, 20, 30];
  function cleanStack(raw, knownId) {
    const out = { ids: [], auto: 0 }; if (!isObj(raw)) return out;
    if (Array.isArray(raw.ids)) for (const id of raw.ids) if (typeof id === "string" && id !== "stack" && knownId(id) && !out.ids.includes(id) && out.ids.length < STACK_MAX) out.ids.push(id);
    if (STACK_AUTO.includes(raw.auto)) out.auto = raw.auto;
    return out;
  }
  const stackStep = (i, n, dir) => (n < 1 ? 0 : (((i + dir) % n) + n) % n);
  // Papel de parede: o aparelho guarda só os ajustes (a foto fica no PC)
  function cleanWp(raw) {
    const o = isObj(raw) ? raw : {};
    return { on: o.on === true, dark: int(o.dark, 0, 90) ? o.dark : 40, blur: int(o.blur, 0, 20) ? o.blur : 0 };
  }
  // Modelos de página: só widgets que existem. plan() põe numa página NOVA o que ainda não está no Início; nunca move nem apaga o que já está.
  const TPL = [
    { id: "work", name: "Trabalho", land: [["work", "G"], ["trello", "A"]], tablet: [["work", "G"], ["trello", "A"], ["agendalist", "A"], ["tasks", "A"], ["pomo", "L"]], port: [["work", "L"], ["trello", "A"], ["agendalist", "A"]] },
    { id: "focus", name: "Foco", land: [["pomo", "G"], ["tasks", "A"]], tablet: [["pomo", "G"], ["tasks", "A"], ["focushist", "A"], ["timer", "L"]], port: [["pomo", "G"], ["tasks", "A"]] },
    { id: "games", name: "Jogos", land: [["games", "G"], ["dota", "A"]], tablet: [["games", "G"], ["dota", "G"], ["now", "L"], ["cpu", "L"]], port: [["games", "G"], ["dota", "A"]] },
    { id: "night", name: "Mesa à noite", land: [["worldclock", "G"], ["weather", "A"]], tablet: [["worldclock", "G"], ["weather", "A"], ["sunmoon", "A"], ["now", "L"], ["agendalist", "L"]], port: [["worldclock", "G"], ["weather", "A"]] },
    { id: "system", name: "Sistema", land: [["cpu", "A"], ["mem", "A"], ["net", "A"]], tablet: [["cpu", "A"], ["mem", "A"], ["net", "A"], ["procs", "G"], ["pcquick", "P"]], port: [["cpu", "L"], ["mem", "L"], ["net", "L"], ["procs", "G"]] },
    { id: "music", name: "Música", land: [["now", "G"], ["quick", "A"]], tablet: [["now", "G"], ["quick", "A"], ["pcquick", "P"], ["weather", "L"]], port: [["now", "G"], ["quick", "L"]] },
  ];
  function plan(list, tpl, mode, HG, can) {
    const used = HG.pagesUsed(list), np = mode === "port" ? 0 : used;
    if (mode !== "port" && np >= HG.PAGES) return { error: "As " + HG.PAGES + " páginas já estão em uso. Esvazie uma página para criar outra." };
    let cur = list.map((x) => ({ ...x })); const added = [], skipped = [];
    for (const [id, size] of tpl[mode] || tpl.land) {
      if (!can(id, size)) { skipped.push({ id, why: "não existe neste app" }); continue; }
      if (cur.some((x) => x.id === id)) { skipped.push({ id, why: "já está no Início" }); continue; }
      const n = HG.add(cur, id, size, mode, np), it = n && n.find((x) => x.id === id);
      if (!it || (mode !== "port" && it.page !== np)) { skipped.push({ id, why: "não coube" }); continue; }
      cur = n; added.push(id);
    }
    if (!added.length) return { error: "Todos os widgets desse modelo já estão no Início." };
    return { list: cur, added, skipped, page: mode === "port" ? null : np };
  }
  return { FONTS, FONT_CSS, RANGE, WF, PF, clean, empty, isEmpty, get, resolve, pageGap, inherited, set, reset, pageKey, scopeObj, STACK_MAX, STACK_AUTO, cleanStack, stackStep, cleanWp, TPL, plan };
})();
/* LOOK:end */
/* KEYS:begin */
// Lista fechada do estado do aparelho: UMA fonte para o backup no PC (BK) e para a exportação/importação completa (PCL2, FULL). Espelha devbackup.KEYS (teste confere).
const DEVKEYS = Object.freeze(["pchome", "pcauto", "theme", "variant", "mode", "accent", "crt", "home", "homepg", "tab", "views", "nav", "layouts", "mascot", "alerts", "snd", "vib", "wake", "dock", "idleMode", "land", "sens", "scrFast", "micFab", "micfab", "lumepos", "dotaOpen", "deckAuto", "pcnotif", "wmode", "tkmode", "liqLight", "wclocks", "cdown", "calOnly", "pgbar", "pgnames", "pgidle", "appSw", "appear", "stack", "wallp"]);
/* KEYS:end */
/* LAY:begin */
function makeLayouts(store, rid, now, defaults) {
  const KEYS = ["theme", "variant", "mode", "accent", "crt", "home", "homepg", "tab", "views", "nav"];
  const SHARE = ["theme", "variant", "mode", "accent", "crt", "home", "nav"];
  const ENUM = { theme: ["modern", "fallout", "liquid"], variant: ["green", "amber", "cyan"], mode: ["auto", "light", "dark"], accent: ["blue", "purple", "green", "orange", "pink"] };
  const MAX = 10, MAX_NAME = 30, MAX_CODE = 8192, PREFIX = "PCL1.", SIZES = ["P", "A", "L", "G"];
  let applying = false, timer = 0;
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const cleanName = (n) => {
    const t = String(n == null ? "" : n).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (!t || t.length > MAX_NAME) throw new Error(`O nome precisa ter de 1 a ${MAX_NAME} letras`);
    return t;
  };
  const validHome = (h) => {
    if (!isObj(h) || (h.v !== 1 && h.v !== 2 && h.v !== 3)) return null;
    const out = { v: h.v }, intIn = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
    for (const dev of h.v === 3 ? ["land", "port", "tablet"] : ["phone", "tablet"]) {
      if (!(dev in h)) continue;
      if (!Array.isArray(h[dev]) || h[dev].length > 40) return null;
      const list = [];
      for (const it of h[dev]) {
        if (!isObj(it) || typeof it.id !== "string" || !/^[a-z0-9_]{1,24}$/.test(it.id) || !SIZES.includes(it.size)) return null;
        const o = { id: it.id, size: it.size };
        if (h.v === 3 && intIn(it.page, 0, 2) && intIn(it.c, 1, 4) && intIn(it.r, 1, 60)) { o.page = it.page; o.c = it.c; o.r = it.r; }   // posição torta: some, o app reempacota
        list.push(o);
      }
      out[dev] = list;
    }
    return out;
  };
  // barra de navegação: {v:1, order:[todos os ids, por prioridade], hidden:[ids fora da barra]}; em pé a barra mostra os NAV_CAP primeiros itens visíveis (o resto fica em Mais); no trilho (deitado/tablet) aparecem todos os visíveis, rolando
  const NAV_IDS = ["inicio", "ctrl", "deck", "tasks", "dash", "media", "games", "dota", "work", "weather", "send", "power", "widgets", "sys", "mascot", "reminders", "calendar", "recap"], NAV_CAP = 4;
  const navDef = () => ({ v: 1, order: NAV_IDS.slice(), hidden: NAV_IDS.slice(NAV_CAP) });
  const validNav = (n) => {
    if (!isObj(n) || n.v !== 1 || !Array.isArray(n.order) || !Array.isArray(n.hidden) || n.order.length > 40 || n.hidden.length > 40) return null;
    const order = [], seen = new Set(), hide = new Set();
    for (const id of n.order) if (typeof id === "string" && NAV_IDS.includes(id) && !seen.has(id)) { seen.add(id); order.push(id); }
    for (const id of NAV_IDS) if (!seen.has(id)) { order.push(id); hide.add(id); }   // item que este layout não conhecia: entra no fim, em Mais
    for (const id of n.hidden) if (typeof id === "string" && NAV_IDS.includes(id)) hide.add(id);
    let vis = order.filter((id) => !hide.has(id));
    if (!vis.length) { hide.delete(order[0]); vis = [order[0]]; }
    return { v: 1, order, hidden: order.filter((id) => hide.has(id)) };
  };
  const validOne = (k, v) => {
    if (ENUM[k]) return ENUM[k].includes(v) ? v : undefined;
    if (k === "crt") return typeof v === "boolean" ? v : undefined;
    if (k === "home") { const h = validHome(v); return h || undefined; }
    if (k === "nav") return validNav(v) || undefined;
    if (k === "homepg") {
      if (!isObj(v)) return undefined;
      const o = {}; for (const m of Object.keys(v).slice(0, 6)) if (/^[a-z]{1,10}$/.test(m) && Number.isInteger(v[m]) && v[m] >= 0 && v[m] < 3) o[m] = v[m];
      return o;
    }
    if (k === "tab") return typeof v === "string" && /^[a-z]{2,12}$/.test(v) ? v : undefined;
    if (k === "views") {
      if (!isObj(v)) return undefined;
      const o = {}; for (const m of Object.keys(v).slice(0, 12)) if (/^[a-z]{2,12}$/.test(m) && typeof v[m] === "string" && /^[a-z]{2,12}$/.test(v[m])) o[m] = v[m];
      return o;
    }
    return undefined;
  };
  const validData = (d, keys) => { const o = {}; if (!isObj(d)) return o; for (const k of keys) if (k in d) { const v = validOne(k, d[k]); if (v !== undefined) o[k] = v; } return o; };
  const capture = () => { const d = {}; for (const k of KEYS) { const v = store.get(k, null); if (v !== null) d[k] = v; } return validData(d, KEYS); };
  const write = (s) => store.set("layouts", s);
  const state = () => {
    let s = store.get("layouts", null), ok = isObj(s) && s.v === 1 && Array.isArray(s.list);
    if (ok) {
      const seen = new Set(); s.list = s.list.filter((p) => isObj(p) && typeof p.id === "string" && /^[a-z0-9]{1,16}$/.test(p.id) && !seen.has(p.id) && seen.add(p.id) && typeof p.name === "string" && p.name.length >= 1 && p.name.length <= MAX_NAME)
        .map((p) => ({ id: p.id, name: p.name, data: validData(p.data, KEYS), updated: Number(p.updated) || 0 }));
      ok = s.list.length > 0;
    }
    if (!ok) { s = { v: 1, active: "default", list: [] }; }
    if (!s.list.some((p) => p.id === "default")) s.list.unshift({ id: "default", name: "Padrão", data: capture(), updated: now() });   // migração: o layout de hoje vira o Padrão
    s.list.find((p) => p.id === "default").name = "Padrão";
    if (!s.list.some((p) => p.id === s.active)) s.active = "default";
    return s;
  };
  const find = (s, id) => s.list.find((p) => p.id === id);
  const unique = (s, name, exceptId, auto) => {
    let n = name, i = 2;
    const taken = (x) => s.list.some((p) => p.id !== exceptId && p.name.toLowerCase() === x.toLowerCase());
    if (!taken(n)) return n;
    if (!auto) throw new Error("Já existe um layout com esse nome");
    const base = name.replace(/ \(\d+\)$/, "");
    do { const suf = ` (${i++})`; n = base.slice(0, MAX_NAME - suf.length) + suf; } while (taken(n));
    return n;
  };
  const b64 = (str) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64 = (t) => { const bin = atob(t.replace(/-/g, "+").replace(/_/g, "/")); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); };
  const api = {
    KEYS, SHARE, MAX, MAX_NAME, validData, validOne, b64, unb64, NAV: { IDS: NAV_IDS, CAP: NAV_CAP, def: navDef, norm: validNav },
    init() { const s = state(); write(s); return s; },
    list() { const s = state(); return s.list.map((p) => ({ id: p.id, name: p.name, active: p.id === s.active, isDefault: p.id === "default" })); },
    active() { const s = state(); const p = find(s, s.active); return { id: p.id, name: p.name, isDefault: p.id === "default" }; },
    sync() { clearTimeout(timer); timer = 0; const s = state(), p = find(s, s.active); p.data = capture(); p.updated = now(); write(s); },
    flush() { if (timer) api.sync(); },
    hook() {   // toda mudança de uma chave de layout é espelhada no perfil ativo (com um pequeno atraso)
      const set = store.set.bind(store), del = store.del.bind(store), later = () => { if (!applying && !timer) timer = setTimeout(api.sync, 500); };
      store.set = (k, v) => { set(k, v); if (KEYS.includes(k)) later(); };
      store.del = (k) => { del(k); if (KEYS.includes(k)) later(); };
    },
    create(name) {
      api.sync();
      const s = state(); if (s.list.length >= MAX) throw new Error(`No máximo ${MAX} layouts`);
      const e = { id: rid(), name: unique(s, cleanName(name), null, false), data: capture(), updated: now() };
      s.list.push(e); s.active = e.id; write(s); return e;
    },
    apply(id) {   // grava os dados do perfil nas chaves de trabalho; quem chama recarrega a tela
      api.sync();
      const s = state(), p = find(s, id); if (!p) throw new Error("Layout não encontrado");
      applying = true;
      try { for (const k of KEYS) { if (k in p.data) store.set(k, p.data[k]); else store.del(k); } } finally { applying = false; }
      s.active = id; write(s); return p;
    },
    rename(id, name) {
      const s = state(), p = find(s, id); if (!p || id === "default") throw new Error("O Padrão não pode ser renomeado");
      p.name = unique(s, cleanName(name), id, false); write(s); return p;
    },
    duplicate(id) {
      api.sync();
      const s = state(), p = find(s, id); if (!p) throw new Error("Layout não encontrado");
      if (s.list.length >= MAX) throw new Error(`No máximo ${MAX} layouts`);
      const e = { id: rid(), name: unique(s, p.name, null, true), data: JSON.parse(JSON.stringify(p.data)), updated: now() };
      s.list.splice(s.list.indexOf(p) + 1, 0, e); write(s); return e;
    },
    remove(id) {   // devolve o que foi apagado (para o Desfazer); apagar o que está em uso volta ao Padrão (recarregar)
      const s = state(), i = s.list.findIndex((p) => p.id === id); if (i < 0 || id === "default") throw new Error("O Padrão não pode ser apagado");
      const [entry] = s.list.splice(i, 1), wasActive = s.active === id;
      write(s);
      if (wasActive) api.apply("default");
      return { entry, index: i, wasActive };
    },
    restore(rm) {
      const s = state(); if (s.list.length >= MAX || s.list.some((p) => p.id === rm.entry.id)) return false;
      rm.entry.name = unique(s, rm.entry.name, null, true); s.list.splice(Math.min(rm.index, s.list.length), 0, rm.entry); write(s); return true;
    },
    // ---- compartilhar (sem nuvem): só os campos de SHARE; nunca token, endereço de PC ou caminho
    pack(id) {
      api.sync(); const p = find(state(), id); if (!p) throw new Error("Layout não encontrado");
      return { name: p.name, data: { ...validData(defaults || {}, SHARE), ...validData(p.data, SHARE) } };   // o que o aparelho nunca mexeu sai com o valor padrão (senão o pacote ficaria vazio)
    },
    code(id) { const k = api.pack(id); return PREFIX + b64(JSON.stringify({ v: 1, n: k.name, d: k.data })); },
    file(id) { const k = api.pack(id); return JSON.stringify({ companion_layout: 1, name: k.name, data: k.data }, null, 1); },
    parse(text) {
      const t = String(text == null ? "" : text).trim();
      if (!t) throw new Error("Cole o código ou abra um arquivo de layout");
      if (t.length > MAX_CODE) throw new Error("Esse conteúdo é grande demais para ser um layout");
      let raw;
      try {
        if (t.startsWith(PREFIX)) { const o = JSON.parse(unb64(t.slice(PREFIX.length))); if (!isObj(o) || o.v !== 1) throw 0; raw = { name: o.n, data: o.d }; }
        else { const o = JSON.parse(t); if (!isObj(o) || o.companion_layout !== 1) throw 0; raw = { name: o.name, data: o.data }; }
      } catch { throw new Error("Isso não parece um layout do Companion PC"); }
      const data = validData(raw.data, SHARE);
      if (!Object.keys(data).length) throw new Error("Esse layout está vazio ou inválido");
      let name; try { name = cleanName(raw.name); } catch { name = "Importado"; }
      return { name, data };
    },
    import(text, name) {
      const k = api.parse(text), s = state(); if (s.list.length >= MAX) throw new Error(`No máximo ${MAX} layouts`);
      const e = { id: rid(), name: unique(s, name ? cleanName(name) : k.name, null, true), data: k.data, updated: now() };
      s.list.push(e); write(s); return e;
    },
  };
  return api;
}
/* LAY:end */
/* PCX:begin */
// Exportar/importar o estado COMPLETO do aparelho (PCL2). Usa a mesma lista fechada do backup (DEVKEYS); nunca token, PCs, devid, credenciais nem histórico.
function makeFull(store, KEYS, lay, defaults, now) {
  const PREFIX = "PCL2.", MAX_CODE = 32768, EXCLUDE = ["layouts", "pchome", "pcauto"];
  const LAYOUT_DEFAULTS = defaults || {};
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const SHARED = KEYS.filter((k) => !EXCLUDE.includes(k));
  const G0 = [
    { id: "home", label: "Início", keys: ["home", "homepg", "stack", "wclocks", "cdown", "calOnly", "pgbar", "pgnames", "pgidle", "appSw"] },
    { id: "menu", label: "Menu", keys: ["nav"] },
    { id: "look", label: "Aparência", keys: ["theme", "variant", "mode", "accent", "crt", "liqLight", "appear", "wallp"] },
    { id: "idle", label: "Tela de espera", keys: ["idleMode", "dock", "wake", "land"] },
    { id: "lume", label: "Lume e avisos", keys: ["mascot", "lumepos", "alerts", "pcnotif", "snd", "vib", "micFab", "micfab"] },
  ];
  const used = new Set(G0.flatMap((g) => g.keys));
  const GROUPS = G0.map((g) => ({ ...g, keys: g.keys.filter((k) => SHARED.includes(k)) })).filter((g) => g.keys.length)
    .concat([{ id: "other", label: "Outros", keys: SHARED.filter((k) => !used.has(k)) }]);   // chave nova da lista cai em Outros
  const BOOL = ["snd", "vib", "wake", "liqLight", "micFab", "dotaOpen", "deckAuto", "pcnotif", "scrFast", "land", "calOnly", "pgbar", "appSw"];
  const AL_B = ["net", "download", "export", "misplaced", "trello", "monday", "gpu", "cpu", "ram", "impGeneric", "impOutside", "impLink", "impUnident", "impBattery"], AL_V = ["gpuV", "cpuV", "ramV"];
  const unit = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  const posMap = (v) => {
    if (!isObj(v)) return undefined; const o = {};
    for (const m of Object.keys(v).slice(0, 4)) if (/^[pl]$/.test(m) && isObj(v[m]) && unit(v[m].x) && unit(v[m].y)) o[m] = { x: v[m].x, y: v[m].y };
    return Object.keys(o).length ? o : undefined;
  };
  const mascotLite = (v) => {   // só skin + cfg (ajustes e lembretes); medidores e histórico do Lume ficam de fora
    if (!isObj(v) || !isObj(v.cfg)) return undefined;
    const skin = typeof v.skin === "string" && /^[a-z0-9_-]{1,24}$/.test(v.skin) ? v.skin : "lume";
    let cfg; try { cfg = JSON.parse(JSON.stringify(v.cfg)); } catch { return undefined; }
    if (JSON.stringify(cfg).length > 4000) return undefined;
    return { v: 1, skin, cfg };
  };
  function valid(k, v) {
    if (BOOL.includes(k)) return typeof v === "boolean" ? v : undefined;
    switch (k) {
      case "dock": return Number.isInteger(v) && v >= 1 && v <= 240 ? v : undefined;
      case "sens": return typeof v === "number" && Number.isFinite(v) && v >= 0.5 && v <= 4 ? v : undefined;
      case "idleMode": return ["cycle", "clock", "off"].includes(v) ? v : undefined;
      case "wmode": return ["week", "month"].includes(v) ? v : undefined;
      case "tkmode": return ["list", "foco"].includes(v) ? v : undefined;
      case "micfab": case "lumepos": return posMap(v);
      case "alerts": {
        if (!isObj(v)) return undefined; const o = {};
        for (const a of AL_B) if (typeof v[a] === "boolean") o[a] = v[a];
        for (const a of AL_V) if (typeof v[a] === "number" && Number.isFinite(v[a]) && v[a] >= 1 && v[a] <= 100) o[a] = v[a];
        return o;
      }
      case "mascot": return mascotLite(v);
      case "pgidle": return [0, 1, 2, 5, 10].includes(v) ? v : undefined;
      case "appear": { if (typeof LOOK === "undefined") return undefined; const c = LOOK.clean(v); return LOOK.isEmpty(c) ? undefined : c; }
      case "stack": { if (typeof LOOK === "undefined") return undefined; const c = LOOK.cleanStack(v, (id) => /^[a-z0-9_]{1,24}$/.test(id)); return c.ids.length ? c : undefined; }
      case "wallp": return typeof LOOK === "undefined" ? undefined : LOOK.cleanWp(v);
      case "pgnames": return Array.isArray(v) ? v.slice(0, 3).map((x) => (typeof x === "string" ? x.slice(0, 20) : "")) : undefined;
      case "wclocks": return Array.isArray(v) ? v.filter((c) => c && typeof c.n === "string" && c.n.length <= 40 && typeof c.tz === "string" && c.tz.length <= 60 && /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(c.tz)).slice(0, 6).map((c) => ({ n: c.n, tz: c.tz })) : undefined;
      case "cdown": return isObj(v) && typeof v.name === "string" && v.name.length >= 1 && v.name.length <= 30 && /^\d{4}-\d{2}-\d{2}$/.test(v.date || "") ? { name: v.name, date: v.date } : undefined;
      default: return lay.validOne(k, v);
    }
  }
  const cur = (k) => { const v = store.get(k, null); return v === null ? null : valid(k, v) === undefined ? null : valid(k, v); };
  function pack() {
    const d = {};
    for (const k of SHARED) {
      let v = store.get(k, null); v = v === null ? undefined : valid(k, v);
      if (v === undefined && k in LAYOUT_DEFAULTS) v = valid(k, LAYOUT_DEFAULTS[k]);   // o que o aparelho nunca mexeu sai com o valor padrão
      if (v !== undefined) d[k] = v;
    }
    return { name: lay.active().name, data: d };
  }
  const code = () => { const k = pack(); return PREFIX + lay.b64(JSON.stringify({ v: 2, n: k.name, d: k.data })); };
  const file = () => { const k = pack(); return JSON.stringify({ companion_layout: 2, name: k.name, data: k.data }, null, 1); };
  const isFull = (text) => {
    const t = String(text == null ? "" : text).trim();
    if (t.startsWith(PREFIX)) return true;
    if (t[0] !== "{") return false;
    try { const o = JSON.parse(t); return isObj(o) && o.companion_layout === 2; } catch { return false; }
  };
  function parse(text) {
    const t = String(text == null ? "" : text).trim();
    if (!t) throw new Error("Cole o código ou abra um arquivo de layout");
    if (t.length > MAX_CODE) throw new Error("Esse conteúdo é grande demais para ser um layout");
    let raw;
    try {
      if (t.startsWith(PREFIX)) { const o = JSON.parse(lay.unb64(t.slice(PREFIX.length))); if (!isObj(o) || o.v !== 2) throw 0; raw = { name: o.n, data: o.d }; }
      else { const o = JSON.parse(t); if (!isObj(o) || o.companion_layout !== 2) throw 0; raw = { name: o.name, data: o.data }; }
      if (!isObj(raw.data)) throw 0;
    } catch { throw new Error("Isso não parece um layout completo do Companion PC"); }
    const data = {}, ignored = [];
    for (const k of Object.keys(raw.data).slice(0, 80)) {
      const label = String(k).replace(/[^A-Za-z0-9_]/g, "").slice(0, 24) || "?";
      if (!SHARED.includes(k)) { ignored.push({ k: label, why: "não faz parte do layout" }); continue; }
      const v = valid(k, raw.data[k]);
      if (v === undefined) ignored.push({ k: label, why: "valor inválido" }); else data[k] = v;
    }
    if (!Object.keys(data).length) throw new Error("Esse layout está vazio ou inválido");
    const name = typeof raw.name === "string" ? raw.name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30) : "";
    return { name: name || "Importado", data, ignored };
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function preview(parsed) {   // "o que vai mudar": só grupos que vieram no código; changed = chaves que diferem do estado atual
    return GROUPS.map((g) => {
      const ks = g.keys.filter((k) => k in parsed.data);
      return { id: g.id, label: g.label, keys: ks, changed: ks.filter((k) => !same(parsed.data[k], k === "mascot" ? mascotLite(store.get(k, null)) : cur(k))).length };
    }).filter((g) => g.keys.length);
  }
  const setKey = (k, v) => {
    if (k === "mascot") { const old = store.get("mascot", null); store.set("mascot", isObj(old) && old.v === 1 ? { ...old, skin: v.skin, cfg: v.cfg } : v); }
    else store.set(k, v);
  };
  function snapshot() { const s = {}; for (const k of KEYS) { const v = store.get(k, null); if (v !== null) s[k] = v; } return s; }
  function apply(parsed, ids) {
    try { lay.flush(); } catch {}
    const picked = GROUPS.filter((g) => ids.includes(g.id));
    if (!picked.length) throw new Error("Marque pelo menos um grupo");
    store.set("impundo", { at: now(), snap: snapshot() });   // cópia do estado de antes (Desfazer importação)
    let n = 0;
    for (const g of picked) for (const k of g.keys) if (k in parsed.data) { setKey(k, parsed.data[k]); n++; }
    try { lay.sync(); } catch {}
    return n;
  }
  const undoInfo = () => { const u = store.get("impundo", null); return isObj(u) && typeof u.at === "number" && isObj(u.snap) ? { at: u.at } : null; };
  function undo() {
    const u = store.get("impundo", null); if (!undoInfo()) throw new Error("Não há importação para desfazer");
    for (const k of KEYS) { if (k in u.snap) store.set(k, u.snap[k]); else store.del(k); }
    store.del("impundo"); try { lay.sync(); } catch {}
  }
  return { PREFIX, GROUPS, SHARED, pack, code, file, isFull, parse, preview, apply, undo, undoInfo, snapshot };
}
/* PCX:end */
const LAY = makeLayouts(store, () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join(""), () => Date.now(),
  { theme: "modern", variant: "green", mode: "auto", accent: "blue", crt: true });
const FULL = makeFull(store, DEVKEYS, LAY, { theme: "modern", variant: "green", mode: "auto", accent: "blue", crt: true }, () => Date.now());
if (!window.PCC_PANEL) {
  LAY.hook(); LAY.init();
  addEventListener("pagehide", () => LAY.flush());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") LAY.flush(); });
}

// ---------------------------------------------------------------- vários PCs (perfil único neste aparelho)
// A lista de PCs (nome, endereço, token, pc_id) fica SÓ aqui, no localStorage deste aparelho: nunca em log, URL, backup ou outro PC.
// Tema, widgets e ajustes visuais são do perfil e valem para todos; deck e Dota visto são por PC (pk()).
const PCL = (() => {
  const ORIGIN = location.origin, MIN_PROTO = 1, COLORS = 6;
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
  let d = store.get("pcs", null);
  const fresh = !d || !Array.isArray(d.list) || !d.list.length;
  if (fresh) {    // primeira vez (ou migração do app de um PC só): uma entrada com o endereço e o token que já existiam
    d = { v: 1, list: [{ id: rid(), name: "Este PC", base: ORIGIN, token: store.get("token", ""), pcid: null, color: 0 }], active: null };
    d.active = d.list[0].id;
  }
  const save = () => { store.set("pcs", d); if (store.get("token", "")) store.set("token", ""); };   // o token só vive dentro da lista
  if (fresh && !window.PCC_PANEL) save();   // grava já: o id do PC precisa ser o mesmo a cada abertura (chaves por PC)
  const norm = (b) => {   // https://nome[:porta] ou http://nome[:porta]; sem caminho; senão null
    const m = String(b || "").trim().toLowerCase().replace(/\/+$/, "").match(/^(https?):\/\/([a-z0-9]([a-z0-9.-]{0,98}[a-z0-9])?)(:\d{1,5})?$/);
    return m ? `${m[1]}://${m[2]}${m[4] || ""}` : null;
  };
  const api = {
    MIN_PROTO, COLORS, ORIGIN, norm, fresh,
    list: () => d.list.map((x) => ({ ...x, token: undefined, hasToken: !!x.token })),   // a tela da lista nunca recebe o token
    listFull: () => d.list.map((x) => ({ ...x })),   // só para o teste de PC (pcProbe): o token nunca chega à tela
    active: () => d.list.find((x) => x.id === d.active) || d.list[0],
    base: () => api.active().base || ORIGIN,
    isOrigin: () => api.base() === ORIGIN,
    url: (path) => (typeof path === "string" && path.startsWith("/") && !api.isOrigin() ? api.base() + path : path),
    wsUrl: () => api.base().replace(/^http/, "ws") + "/ws",
    token: () => api.active().token || "",
    tokenOf: (id) => (d.list.find((x) => x.id === id) || {}).token || "",   // só para o hello: o token nunca chega à tela
    setToken(t, id) { const e = d.list.find((x) => x.id === (id || api.active().id)); if (e) { e.token = t || ""; save(); } },
    update(id, patch) { const e = d.list.find((x) => x.id === id); if (!e) return; for (const k of ["name", "color", "pcid"]) if (k in patch) e[k] = patch[k]; save(); },
    add({ name, base, pcid }) {
      const b = norm(base); if (!b) throw new Error("Endereço inválido (https://nome-do-pc.ts.net)");
      if (d.list.length >= 8) throw new Error("No máximo 8 PCs");
      if (d.list.some((x) => x.base === b && !x.pcid && !x.token)) throw new Error("Já existe um PC desse endereço esperando pareamento");   // vários PCs podem responder pelo mesmo endereço (Tailscale Service)
      const e = { id: rid(), name: String(name || "").trim().slice(0, 30) || "PC", base: b, token: "", pcid: /^[0-9a-f]{16}$/.test(pcid || "") ? pcid : null, color: [...Array(COLORS).keys()].find((c) => !d.list.some((x) => x.color % COLORS === c)) ?? d.list.length % COLORS };
      d.list.push(e); save(); return e;
    },
    remove(id) { if (d.list.length < 2) return false; d.list = d.list.filter((x) => x.id !== id); if (d.active === id) d.active = d.list[0].id; save(); return true; },
    forOrigin() { return d.list.find((x) => x.base === ORIGIN) || null; },
    setActive(id) { if (!d.list.some((x) => x.id === id)) return; d.active = id; save(); },
  };
  return api;
})();
const pk = (k) => k + "." + PCL.active().id;   // chave por PC (deck, Dota visto)
/* PCH:begin */
// Layout do Início por PC (chave `pchome` = {<id do PC>: {home, homepg}}). `home`/`homepg` continuam sendo as chaves de trabalho do PC ATIVO
// (perfis de layout, backup e script do tema não mudam); ao trocar de PC o layout que sai é guardado e o do que entra vira o de trabalho.
// PC sem layout próprio (1ª vez) mantém o atual e passa a tê-lo. Pura: sem DOM, testada em tests/test_pchome.js.
function makePcHome(store, validHome) {
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const cleanPg = (o) => { const r = {}; if (isObj(o)) for (const k of ["land", "port", "tablet"]) if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] < 10) r[k] = o[k]; return r; };
  const entry = (e) => {
    if (!isObj(e)) return null;
    const h = e.home == null ? null : validHome(e.home);
    if (e.home != null && !h) return null;
    return { home: h, homepg: cleanPg(e.homepg) };
  };
  const all = () => { const raw = store.get("pchome", {}), out = {}; if (isObj(raw)) for (const id of Object.keys(raw).slice(0, 12)) { const e = entry(raw[id]); if (e) out[id] = e; } return out; };
  const put = (m) => store.set("pchome", m);
  const current = () => ({ home: store.get("home", null), homepg: store.get("homepg", {}) });
  const write = (e) => { if (e.home) store.set("home", e.home); else store.del("home"); if (Object.keys(e.homepg).length) store.set("homepg", e.homepg); else store.del("homepg"); };
  const save = (id) => { const m = all(); m[id] = entry(current()) || { home: null, homepg: {} }; put(m); };
  return {
    all, save, has: (id) => !!all()[id],
    activate(from, to) {   // chamado antes de trocar o PC ativo; devolve true se o PC que entra já tinha layout próprio
      if (from === to) return true;
      save(from);
      const e = all()[to];
      if (e) { write(e); return true; }
      save(to); return false;   // 1ª vez: copia o layout atual
    },
    copy(src, dst, activeId) {   // layout de `src` passa a ser o de `dst`; false se `src` ainda não tem layout próprio
      if (src === dst) return false;
      const m = all(), e = src === activeId ? (entry(current()) || { home: null, homepg: {} }) : m[src];
      if (!e) return false;
      m[dst] = { home: e.home, homepg: { ...e.homepg } }; put(m);
      if (dst === activeId) write(m[dst]);
      return true;
    },
    remove(id) { const m = all(); if (id in m) { delete m[id]; put(m); } },
  };
}
/* PCH:end */
const PCH = makePcHome(store, (v) => LAY.validOne("home", v));
// única porta para trocar de PC (o chamador recarrega a página): guarda o layout de quem sai e põe o de quem entra
function pcActivate(id) {
  const from = PCL.active().id;
  if (from !== id) { try { PCH.activate(from, id); LAY.sync(); } catch {} store.set("pcprev", from); }
  PCL.setActive(id);
}
/* APC:begin */
// Entrar sozinho no PC que está ligado (só ao abrir o app, 1× por página). Pura: sem DOM, testada em tests/test_autopc.js.
// Regra: o PC atual NUNCA é trocado se está conectado (conferido de novo antes de trocar), nem em erro de login, nem 2× em 60 s.
function makeAutoPc(d) {
  const WAIT = 3000, PROBE = 4000;
  let started = false;
  return {
    WAIT, PROBE,
    async run() {
      if (started) return "again"; started = true;
      if (!d.enabled()) return "off";
      const act = d.activeId(), others = d.list().filter((x) => x.id !== act && x.hasToken);
      if (!others.length) return "alone";
      if (d.recent()) return "recent";
      await new Promise((res) => d.setT(res, WAIT));
      if (d.connected()) return "connected";
      if (d.fatal()) return "fatal";
      const win = await new Promise((res) => {
        let left = others.length;
        for (const e of others) {
          Promise.resolve().then(() => d.probe(e, PROBE)).catch(() => false).then((ok) => { if (ok) res(e); else if (--left === 0) res(null); });
        }
        d.setT(() => res(null), PROBE + 500);
      });
      if (!win) return "none";
      if (d.connected() || d.fatal() || d.activeId() !== act) return "connected";   // o atual voltou durante o teste
      d.onSwitch(win); return "switched";
    },
  };
}
/* APC:end */
// teste de um PC salvo: abre um WebSocket só para ele, manda o hello com o token dele e espera o welcome do pc_id certo; fecha em seguida
function pcProbe(e, ms) {
  return new Promise((res) => {
    const full = PCL.listFull().find((x) => x.id === e.id);
    if (!full || !full.token || (location.protocol === "https:" && full.base.startsWith("http:"))) { res(false); return; }
    let ws2, done = false;
    const end = (ok) => { if (done) return; done = true; clearTimeout(tm); try { ws2 && ws2.close(); } catch {} res(ok); };
    const tm = setTimeout(() => end(false), ms);
    try { ws2 = new WebSocket(full.base.replace(/^http/, "ws") + "/ws"); } catch { end(false); return; }
    ws2.onopen = () => ws2.send(JSON.stringify({ t: "hello", token: full.token, client: "probe", screen: "probe" }));
    ws2.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.t === "welcome") end(!(full.pcid && m.pc_id && full.pcid !== m.pc_id)); else end(false); } catch { end(false); } };
    ws2.onclose = ws2.onerror = () => end(false);
  });
}
function autoNotice() {   // depois da troca automática: "Conectado em Casa" (uma vez)
  try { const f = JSON.parse(sessionStorage.getItem("pcc.autosw") || "null"); if (f && !f.shown && f.id === PCL.active().id) { f.shown = 1; sessionStorage.setItem("pcc.autosw", JSON.stringify(f)); toast("Conectado em " + PCL.active().name, "ok"); } } catch {}
}
// token via QR/link: http://pc:8770/#t=TOKEN  (o # não vai pela rede): vale para o PC deste endereço
(() => {
  const m = location.hash.match(/[#&]t=([^&]+)/);
  if (m) { const e = PCL.forOrigin(); if (e) { PCL.setToken(decodeURIComponent(m[1]), e.id); pcActivate(e.id); } }
  const tab = location.hash.match(/[#&]tab=(\w+)/);   // link direto para uma aba: #tab=mouse
  if (tab) store.set("tab", tab[1]);
  if (m || tab) history.replaceState(null, "", location.pathname);
})();
const prefs = { pgbar: store.get("pgbar", false), pgidle: store.get("pgidle", 0), appSw: store.get("appSw", false), calOnly: store.get("calOnly", false), pcauto: store.get("pcauto", true), micFab: store.get("micFab", true), dotaOpen: store.get("dotaOpen", true), snd: store.get("snd", true), wake: store.get("wake", true), vib: store.get("vib", true), sens: store.get("sens", 1.8), tab: store.get("tab", "inicio") };


"use strict";
// ---------------------------------------------------------------- Dota (ponte do DotaCopilot; contrato em docs/dota-bridge.md)
// O Companion não calcula nada: mostra o que a ponte manda (campo null = item escondido). Entre uma atualização e
// outra, relógio e tempos contam localmente (no máximo 3 s). A barra de cada tempo usa o maior valor visto no ciclo.
// A tela é feita de SEÇÕES com assinatura: o HTML (e as <img>) de uma seção só é refeito quando o que ela mostra
// muda; a cada segundo só mudam texto, anéis, barras e classes (dotaTick). Imagens: proxy do servidor
// (/dota/img/..., chave k vinda da mensagem dota); sem id ou sem chave = só o nome em texto.
const dota = { d: null, t: 0, auto: true, max: {}, prev: {}, k: "", layout: "", sig: {}, tal: null };
const DOTA_PH = { offline: "fechado", menu: "no menu", draft: "escolha de herói", pregame: "pré-jogo", game: "em partida", postgame: "fim de partida" };
const DOTA_STAGE = [["start", "Início"], ["early", "Early"], ["core", "Core"], ["late", "Late"]];
const DOTA_TIMERS = [["power_rune_in_s", "Runa de poder"], ["bounty_rune_in_s", "Runa de recompensa"], ["wisdom_rune_in_s", "Sabedoria"], ["neutral_next_in_s", "Próximo tier de neutros"]];
const DOTA_IMG_MAX = 40;   // no máximo ~40 imagens por tela
const nn = (v) => v !== null && v !== undefined;
const dNum = (n) => Number(n).toLocaleString("pt-BR");
const dPct = (x) => Math.round(x * 100) + "%";
const dAge = () => Math.min(3, (performance.now() - dota.t) / 1000);
const dClock = (s) => (s < 0 ? "−" : "") + fmtTime(Math.abs(s));
const dKda = (o) => (o && nn(o.k) && nn(o.d) && nn(o.a) ? `${o.k}/${o.d}/${o.a}` : "");
const dWin = (w, yes, no, none) => `<span class="${w === true ? "dwin" : w === false ? "dloss" : ""}">${w === true ? yes : w === false ? no : none}</span>`;
const dId = (v) => Number.isInteger(v) && v > 0;
const dResult = (w) => (w === true ? "w" : w === false ? "l" : "");
// imagem com o tamanho reservado (o layout não pula), esqueleto até carregar e, se faltar id/chave ou falhar, o nome em texto
function dImg(kind, id, variant, name, w, h, cls = "", noImg = false) {
  const okId = kind === "avatar" ? /^[0-9a-f]{40}$/.test(String(id)) : dId(id);
  const src = !noImg && dota.k && okId ? PCL.url(`/dota/img/${kind}/${id}?${kind === "hero" ? `kind=${variant}&` : ""}k=${dota.k}`) : "";
  return `<span class="dimg ${src ? "" : "nf "}${cls}" style="width:${w}px;height:${h}px" title="${esc(name || "")}">${src ? `<img src="${src}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async">` : ""}<b class="dfb">${esc(name || "")}</b></span>`;
}
document.addEventListener("load", (e) => { const p = e.target.parentNode; if (e.target.tagName === "IMG" && p?.classList?.contains("dimg")) p.classList.add("ok"); }, true);
document.addEventListener("error", (e) => { const p = e.target.parentNode; if (e.target.tagName === "IMG" && p?.classList?.contains("dimg")) p.classList.add("fail"); }, true);

function dotaSet(d, auto, key) {
  if (!d || typeof d !== "object") return;
  dota.d = d; dota.t = performance.now(); if (typeof auto === "boolean") dota.auto = auto;
  if (typeof key === "string" && /^[0-9a-f]{24}$/.test(key)) dota.k = key;
  // abrir sozinho: uma vez por abertura do jogo (dota_started novo, vindo do games.py no PC), com auto_open no
  // config.json do PC E a chave em Ajustes deste aparelho; o último tratado fica no aparelho (recarregar não reabre)
  const started = d.companion?.dota_running ? d.companion.dota_started : null;
  if (started && started !== store.get(pk("dotaSeen"), store.get("dotaSeen", null))) {
    store.set(pk("dotaSeen"), started);
    if (dota.auto && prefs.dotaOpen && !vis("dota")) {
      const back = prefs.tab;
      showView("dota", true);
      undoToast("Dota aberto", () => showView(back), "Voltar");
    }
  }
  const t = d.live?.timers || {};
  for (const [k] of DOTA_TIMERS) {
    const v = t[k];
    if (!nn(v)) { delete dota.max[k]; delete dota.prev[k]; continue; }
    if (!(k in dota.max) || v > dota.prev[k]) dota.max[k] = v;   // subiu = ciclo novo
    dota.prev[k] = v;
  }
  if (vis("dota")) renderDota();
  homeUpd("dota");
}
async function dotaShow() {
  renderDota();
  if (!ws || ws.readyState !== 1) return;
  try { const r = await send("dota.get"); dotaSet(r.d, r.auto_open, r.img_key); } catch {}
}

// ---- seções: [nome, assinatura, função que devolve o HTML (ou "" = some)]
const dSec = (name, sig, html) => [name, String(sig), html];
// ---- lobby (OpenDota ou Copilot): medalha, resumo, últimas partidas e mais jogados (só dados que vieram; nada estimado)
const DOTA_TONE = ["", "#a89580", "#6fb37f", "#d9b84f", "#5aa9e0", "#b07ae8", "#e8943c", "#4fd0c0", "#e0605a"];   // brilho atrás da medalha, por tier (só enfeite)
const dAgoTxt = (ts) => humanAgo(Date.now() / 1000 - ts);
const dKdaHtml = (m) => (nn(m.k) && nn(m.d) && nn(m.a) ? `<span class="dkda"><b>${m.k}</b><i>/</i><b class="dd">${m.d}</b><i>/</i><b>${m.a}</b></span>` : "");
const dBar = (wr) => (nn(wr) ? `<span class="dbar" role="img" aria-label="${dPct(wr)} de vitórias"><i class="${wr >= 0.5 ? "w" : "l"}" style="width:${Math.max(2, Math.round(wr * 100))}%"></i></span>` : "");
function dotaMedal(l) {
  const mm = l.mmr, pr = l.profile || {}, tier = mm?.tier, name = mm?.medal;
  if (!mm && !pr.name) return null;
  return dSec("medal", JSON.stringify([mm, pr]) + dota.k, () => {
    const tone = DOTA_TONE[tier] || "var(--accent-fill, var(--p))";
    const badge = mm && dId(tier) ? `<div class="dmb" style="--mc:${tone}">${dImg("rank", tier, "", name, 88, 88, "dbadge")}${dId(mm.stars) ? dImg("star", mm.stars, "", "", 88, 88, "dstars") : ""}</div>` : "";
    const who = pr.name ? `<div class="dprof">${pr.avatar ? dImg("avatar", pr.avatar, "", pr.name, 26, 26, "circ") : ""}<span>${esc(pr.name)}</span></div>` : "";
    return `<div class="card dmedalc">${badge}<div class="dmt"><span class="dlab">Medalha</span>${name ? `<b class="dthin">${esc(name)}</b>` : '<b class="dthin dim">Sem medalha</b>'}${nn(mm?.leaderboard) ? `<span class="dlb">posição #${dNum(mm.leaderboard)}</span>` : ""}${who}</div></div>`;
  });
}
function dotaSummary(l) {
  const rec = (l.recent || []).slice(0, 10), st = l.streak, r = l.record;
  if (!l.today && !(nn(st) && st !== 0) && !(r && nn(r.win)) && !rec.length) return null;
  return dSec("sum", JSON.stringify([l.today, st, r, rec.map((m) => m.win)]), () => {
    const tot = r && nn(r.win) && nn(r.lose) ? r.win + r.lose : 0, wr = tot ? r.win / tot : null, C = (2 * Math.PI * 42).toFixed(1);
    const ring = tot ? `<div class="dring" role="img" aria-label="${(wr * 100).toFixed(1).replace(".", ",")}% de vitórias no total"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" class="dr-t"/><circle cx="50" cy="50" r="42" class="dr-f ${wr >= 0.5 ? "w" : "l"}" style="stroke-dasharray:${C};stroke-dashoffset:${(C * (1 - wr)).toFixed(1)}" transform="rotate(-90 50 50)"/></svg><div><b>${(wr * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</b><small>${dNum(r.win)}V · ${dNum(r.lose)}D</small></div></div>` : "";
    const kpi = (lab, val) => `<div class="dkpi"><span class="dlab">${lab}</span>${val}</div>`;
    const today = l.today ? kpi("Hoje", `<b class="dthin"><span class="dwin">${l.today.wins}V</span> – <span class="dloss">${l.today.losses}D</span></b>`) : "";
    const streak = nn(st) && st !== 0 ? kpi("Sequência", `<b class="dthin ${st > 0 ? "dwin" : "dloss"}">${Math.abs(st)}${st > 0 ? "V" : "D"}</b>`) : "";
    const dots = rec.length ? `<div class="ddots" role="img" aria-label="Últimas ${rec.length} partidas">${rec.map((m) => `<i class="${m.win === true ? "w" : m.win === false ? "l" : ""}"></i>`).join("")}</div>` : "";
    return `<div class="card dsumc"><div class="dsum1">${ring}<div class="dkpis">${today}${streak}</div></div>${dots ? `<span class="dlab">Últimas ${rec.length}</span>${dots}` : ""}</div>`;
  });
}
function dotaRecent(l) {
  const rec = (l.recent || []).slice(0, 10);
  if (!rec.length) return null;
  return dSec("recent", JSON.stringify(rec) + dota.k, () => `<div class="card"><h3><span>Últimas partidas</span></h3>${rec.map((m) => {
    const img = dId(m.hero_id) ? dImg("hero", m.hero_id, "portrait", m.hero, 72, 40) : '<span class="dsp"></span>';
    const stats = [nn(m.gpm) && `GPM ${dNum(m.gpm)}`, nn(m.xpm) && `XPM ${dNum(m.xpm)}`, nn(m.last_hits) && `${dNum(m.last_hits)} LH`].filter(Boolean).join(" · ");
    const items = m.items ? `<div class="dits" aria-label="Itens finais">${m.items.map((x) => (x ? dImg("item", x.id, "", x.name, 30, 22) : '<span class="dimg empty" style="width:30px;height:22px"></span>')).join("")}</div>` : "";
    return `<div class="dmatch ${dResult(m.win)}">${img}<div class="dmx"><div class="dm1"><b>${esc(m.hero || "Herói")}</b><span class="dtime">${nn(m.duration_s) ? humanDur(m.duration_s) : ""}${nn(m.ended_at) ? `${nn(m.duration_s) ? " · " : ""}<span data-ago="${m.ended_at}"></span>` : ""}</span></div><div class="dm2">${nn(m.win) ? `<b class="${m.win ? "dwin" : "dloss"}">${m.win ? "V" : "D"}</b>` : ""}${dKdaHtml(m)}${stats ? `<span class="dst">${stats}</span>` : ""}</div>${items}</div></div>`;
  }).join("")}</div>`);
}
function dotaTop(l) {
  const top = (l.top_heroes || []).slice(0, 5);
  if (!top.length) return null;
  return dSec("top", JSON.stringify(top) + dota.k, () => `<div class="card"><h3><span>Mais jogados</span></h3>${top.map((m) => {
    const img = dId(m.hero_id) ? dImg("hero", m.hero_id, "portrait", m.hero, 72, 40) : '<span class="dsp"></span>';
    return `<div class="dtop">${img}<div class="dmx"><div class="dm1"><b>${esc(m.hero || "Herói")}</b>${nn(m.winrate) ? `<span class="dtime ${m.winrate >= 0.5 ? "dwin" : "dloss"}">${dPct(m.winrate)}</span>` : ""}</div>${dBar(m.winrate)}<div class="dm2"><span class="dst">${m.matches} ${m.matches === 1 ? "partida" : "partidas"}${nn(m.last_played) ? ` · última vez <span data-ago="${m.last_played}"></span>` : ""}</span></div></div></div>`;
  }).join("")}</div>`);
}
function dotaLobbyCols(l) {
  if (!l) return [];
  const cols = [];
  const first = [dotaMedal(l), dotaSummary(l)].filter(Boolean);
  if (l.source === "opendota" && nn(l.fetched_at)) first.push(dSec("src", JSON.stringify([l.fetched_at, l.stale]), () => {
    const d = new Date(l.fetched_at * 1000), t = d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return `<div class="dnote dsrc${l.stale ? " old" : ""}">${l.stale ? `Sem conexão · dados de ${esc(t)}` : `Atualizado ${esc(t)}`}</div>`;
  }));
  if (first.length) cols.push({ c: "dc1", s: first });
  const r = dotaRecent(l), t = dotaTop(l);
  if (r) cols.push({ c: "dc2", s: [r] });
  if (t) cols.push({ c: "dc3", s: [t] });
  return cols;
}
const dLine = (sig, html) => dSec("head", sig, () => `<div class="dline" role="status">${html}</div>`);
// build por estágio: ícone + custo embaixo; na partida os já comprados ganham o check (dotaTick). limit = imagens permitidas
function dotaBuild(h, game, limit) {
  const b = h?.build;
  if (!b) return `<div class="card"><h3><span>Build</span></h3><div class="empty">Sem build para este herói</div>${h?.position_source === "historico" ? '<div class="dnote">O DotaCopilot busca a build na STRATZ em segundo plano (precisa do token da STRATZ salvo nele)</div>' : ""}</div>`;
  const src = h.position_source === "historico" ? `<div class="dnote">build da sua posição mais jogada${nn(h.position) ? ` (posição ${h.position})` : ""}</div>` : "";
  let used = 0;
  const list = DOTA_STAGE.map(([st, label]) => {
    const items = (b.items || []).filter((i) => i.stage === st); if (!items.length) return "";
    return `<div class="dstage">${label}</div><div class="dbrow">${items.map((i) => {
      const img = dImg("item", i.item_id, "", i.item, 44, 32, "", used++ >= limit);
      return `<div class="dbi" data-n="${esc(i.item)}">${img}${game ? ic("check-check", "dchk") : ""}<small>${nn(i.cost) ? dNum(i.cost) : ""}</small></div>`;
    }).join("")}</div>`;
  }).join("");
  return `<div class="card"><h3><span>Build</span>${b.source ? `<span>${esc(b.source)}</span>` : ""}</h3>${src}${list}</div>`;
}
function dotaOfficial(o, cop) {
  if (o) {
    const bits = [dKda(o) && `KDA ${dKda(o)}`, nn(o.gpm) && `GPM ${o.gpm}`, nn(o.xpm) && `XPM ${o.xpm}`, nn(o.last_hits) && `${o.last_hits} LH`, nn(o.duration_s) && humanDur(o.duration_s)].filter(Boolean);
    return `<div class="dofc"><div class="dnote">Resultado oficial · OpenDota</div><div class="sub wrap">${dWin(o.win, "Vitória", "Derrota", "")}${bits.length ? " · " + bits.join(" · ") : ""}</div></div>`;
  }
  return cop ? '<div class="dnote">Análise completa no DotaCopilot (no PC)</div>' : '<div class="dnote">Resultado oficial: aguardando o OpenDota (pode levar alguns minutos)</div>';
}
const dotaBuildSec = (h, game, limit) => dSec("build", JSON.stringify([h?.build, h?.position_source, h?.position, game, limit]) + dota.k, () => dotaBuild(h, game, limit));
function dotaSkills(b) {
  const s = b?.skills; if (!s || !s.length) return null;
  return dSec("skills", JSON.stringify(s), () => `<div class="card"><h3><span>Ordem de skills</span><span>nível</span></h3><div class="dskills">${s.map((k, i) => `<span>${esc(k)}<small>${i + 1}</small></span>`).join("")}</div></div>`);
}
// inventário 0–5, mochila 6–8 (menor, 60%) e o item neutro (9) num círculo ao lado; item_id null = só o nome
function dotaInventory(L) {
  const det = Array.isArray(L.items_detail) ? L.items_detail.filter((x) => x && Number.isInteger(x.slot) && x.slot >= 0 && x.slot <= 9) : null;
  const names = L.items || [];
  if (!(det ? det.length : names.length)) return null;   // sem itens: nada a mostrar
  return dSec("inv", JSON.stringify(det || names) + dota.k, () => {
    if (!det) return `<div class="card"><h3><span>Itens</span></h3><div class="dnote">${names.map(esc).join(" · ")}</div></div>`;
    const at = {}; for (const x of det) at[x.slot] = x;
    const cell = (n, w, h, cls) => { const x = at[n]; return x ? dImg("item", x.item_id, "", x.item, w, h, cls) : `<span class="dimg empty ${cls}" style="width:${w}px;height:${h}px"></span>`; };
    const slots = (from, to, w, h) => Array.from({ length: to - from }, (_, i) => cell(from + i, w, h, "")).join("");
    return `<div class="card"><h3><span>Itens</span></h3><div class="dinv"><div class="dgrid">${slots(0, 6, 44, 32)}</div>${cell(9, 40, 40, "circ")}</div>
      <div class="dback" aria-label="Mochila">${slots(6, 9, 32, 23)}</div></div>`;
  });
}
function dotaNext(L) {
  const n = L.next_item; if (!n) return null;
  const ring = nn(n.cost) && n.cost > 0 && nn(n.missing_gold);
  return dSec("next", JSON.stringify([n.item, n.item_id, ring]) + dota.k, () => {
    const R = 44, C = (2 * Math.PI * R).toFixed(1);
    const svg = ring ? `<svg viewBox="0 0 100 100" role="img" aria-label="Ouro para o próximo item" data-d="ring"><circle cx="50" cy="50" r="${R}" class="hring-t"/><circle cx="50" cy="50" r="${R}" class="hring-f" data-d="arc" style="stroke:var(--accent-fill, var(--p));stroke-dasharray:${C};stroke-dashoffset:${C}" transform="rotate(-90 50 50)"/></svg>` : "";
    return `<div class="card"><h3><span>Próximo item</span></h3><div class="dnext"><div class="dnring" data-c="${C}">${svg}${dImg("item", n.item_id, "", n.item, 44, 32)}</div><div><div class="dname sm">${esc(n.item)}</div><div class="sub" data-d="nextsub"></div></div></div></div>`;
  });
}
const DOTA_KV = [["gold", "Ouro"], ["gx", "GPM / XPM"], ["kda", "KDA"], ["lh", "LH / DN"], ["level", "Nível"]];
function dotaKv(L, slim) {
  const has = { gold: nn(L.gold), gx: !slim && (nn(L.gpm) || nn(L.xpm)), kda: !slim && !!dKda(L), lh: nn(L.last_hits) || nn(L.denies), level: nn(L.level) };
  const keys = DOTA_KV.filter(([k]) => has[k]);
  if (!keys.length) return null;
  return dSec("kv", keys.map(([k]) => k).join(), () => `<div class="card"><div class="dkv">${keys.map(([k, l]) => `<div><span>${l}</span><b data-d="kv-${k}"></b></div>`).join("")}</div></div>`);
}
// Partida com dados do OpenDota (live.coach, calculado no PC): próximos itens, farm por percentil e meta de last hits.
// O que muda a cada segundo (números, barras, tons) é atualizado em dotaTick; a estrutura só refaz quando a lista muda.
const DOTA_CPH = { start: "Início", early: "Começo", mid: "Meio de jogo", late: "Final" };
const DOTA_FM = [["gpm", "GPM"], ["xpm", "XPM"], ["lh", "LH/min"]];
const dDec = (x) => Number(x).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function dotaCoachItems(L) {
  const it = L.coach?.items; if (!it || !Array.isArray(it.list) || !it.list.length) return null;
  return dSec("citems", JSON.stringify([it.phase, it.list.map((r) => [r.id, r.name, r.cost])]) + dota.k, () => `<div class="card dcoach"><h3><span>Próximos itens</span><span class="dnote">${esc(DOTA_CPH[it.phase] || "")}</span></h3>${it.list.map((r) =>
    `<div class="dci" data-ci="${r.id}">${dImg("item", r.id, "", r.name, 44, 32)}<div class="dcin"><b>${esc(r.name)}</b><span>${dNum(r.cost)} de ouro</span></div><span class="dcim" data-d="ci-${r.id}"></span></div>`).join("")}<div class="dnote dcsrc">Mais comprados do herói · OpenDota</div></div>`);
}
function dotaFarm(L) {
  const f = L.coach?.farm; if (!f) return null;
  const ms = Array.isArray(f.meters) ? f.meters.filter((m) => DOTA_FM.some(([k]) => k === m.k)) : [];
  if (!f.early && !ms.length) return null;
  return dSec("farm", JSON.stringify([!!f.early, ms.map((m) => m.k)]), () => `<div class="card dcoach"><h3><span>Farm</span><span class="dnote">vs média da partida</span></h3>${f.early
    ? '<div class="dnote dcearly" data-d="fm-early"></div>'
    : ms.map((m) => `<div class="dmeter" data-m="${m.k}"><div class="dmrow"><span>${DOTA_FM.find(([k]) => k === m.k)[1]}</span><b data-d="fm-${m.k}-v"></b></div><div class="dmbar" role="progressbar" aria-label="${DOTA_FM.find(([k]) => k === m.k)[1]}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><small data-d="fm-${m.k}-t"></small></div>`).join("")}</div>`);
}
function dotaGoal(L) {
  const g = L.coach?.goal; if (!g || !nn(g.median_lpm)) return null;
  return dSec("goal", JSON.stringify([g.median_lpm]), () => `<div class="card dcoach"><h3><span>Meta de last hits</span><span class="dnote">mediana da partida</span></h3>
    <div class="dmrow"><span>Ritmo da mediana</span><b>${dDec(g.median_lpm)} LH/min</b></div>
    <div class="dmbar" role="progressbar" aria-label="Last hits em relação à mediana" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
    <small data-d="gl-t"></small><small class="dnote" data-d="gl-s"></small></div>`);
}
// ---- Build do herói (d.hbuild: OpenDota Explorer, agregado no PC; cada bloco já vem filtrado por N >= 100). Na partida o mesmo
// desenho ganha o destaque: nível atual (habilidade/talento) e o próximo item principal; no Turbo os minutos já vêm vazios.
const D_TAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l8 4.6v9.6l-8 4.6-8-4.6V7.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 7.4l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z" fill="currentColor"/></svg>';
const D_ATTR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const dHbN = (n) => `${dNum(n)} ${n === 1 ? "partida" : "partidas"}`;
const dMin = (m) => (nn(m) ? `~${m} min` : "");
function dotaHbSkills(hb, now) {
  const s = hb.skills; if (!s) return null;
  const lv = now?.level, byId = {}; for (const a of s.abil) byId[a.id] = a;
  return dSec("hbsk", JSON.stringify([s.seq.map((q) => [q.id, q.pct]), lv, hb.n_a]) + dota.k, () => {
    const cell = (q, i) => {
      const st = !lv ? "" : i + 1 < lv ? "past" : i + 1 === lv ? "now" : "";
      const nm = q.tal ? "Talento" : q.attr ? "+2 atributos" : byId[q.id]?.n || "Habilidade";
      const face = q.tal ? `<span class="dskt">${D_TAL}</span>` : q.attr ? `<span class="dskt">${D_ATTR}</span>` : dImg("abil", q.id, "", nm, 30, 30, "dska");
      return `<div class="dsk ${st}" role="img" aria-label="Nível ${i + 1}: ${esc(nm)}, ${q.pct}% escolhem${st === "now" ? ", seu nível agora" : ""}">${q.k ? `<b class="dskk">${q.k}</b>` : ""}${face}<small>${i + 1}</small></div>`;
    };
    const legend = s.letters ? `<div class="dlegend">${s.abil.map((a) => `<span title="${esc(a.n || "")}">${dImg("abil", a.id, "", a.n, 24, 24, "dska")}<b>${a.k}</b></span>`).join("")}</div>` : "";
    return `<div class="card dhb"><h3><span>Habilidades</span><span class="dnote">${dHbN(hb.n_a)}</span></h3>${legend}<div class="dskw"><div class="dskg">${s.seq.map(cell).join("")}</div></div></div>`;
  });
}
function dotaHbTalents(hb, now) {
  const t = hb.talents; if (!t) return null;
  const lv = now?.level, nextLv = nn(lv) ? (t.find((r) => r.lvl >= lv) || {}).lvl : null;
  return dSec("hbtal", JSON.stringify([t.map((r) => [r.lvl, r.top, r.o.map((o) => [o.id, o.pct])]), nextLv, hb.n_a]), () => {
    const opt = (r, k) => { const o = r.o[k], top = r.top === k;
      return `<button type="button" class="dtal${top ? " top" : ""}" data-tid="${o.id}" data-tx="${esc(o.n || "")}" aria-label="Nível ${r.lvl}: ${esc(o.n || "talento")}, ${o.pct}% escolhem">${D_TAL}<b>${o.pct}%</b></button>`; };
    const rows = [...t].sort((a, b) => b.lvl - a.lvl).map((r) =>
      `<div class="dtr${nn(lv) ? (r.lvl < lv ? " past" : r.lvl === nextLv ? " next" : "") : ""}">${opt(r, 0)}<span class="dtl">${r.lvl}</span>${opt(r, 1)}</div>`).join("");
    return `<div class="card dhb"><h3><span>Talentos</span><span class="dnote">${nn(nextLv) ? `próximo: nível ${nextLv}` : "lado mais escolhido"}</span></h3><div class="dtree">${rows}</div><div class="dnote dtalx" data-d="talx" aria-live="polite">Toque num talento para ver o texto</div></div>`;
  });
}
function dotaHbStart(hb) {
  const st = hb.start; if (!st) return null;
  return dSec("hbst", JSON.stringify(st.map((s) => [s.pct, s.items.map((i) => [i.id, i.q])])) + dota.k, () => `<div class="card dhb"><h3><span>Itens iniciais</span><span class="dnote">${dHbN(hb.n_p)}</span></h3>${st.map((s, n) =>
    `<div class="dset${n ? " alt" : ""}"><div class="dbrow">${s.items.map((i) => `<div class="dbi" title="${esc(i.n)}">${dImg("item", i.id, "", i.n, n ? 36 : 44, n ? 26 : 32)}${i.q > 1 ? `<em class="dq">×${i.q}</em>` : ""}</div>`).join("")}</div><span class="dnote">${n ? "Alternativa" : "Mais comum"} · ${s.pct}% dos jogadores</span></div>`).join("")}</div>`);
}
function dotaHbItems(hb, now) {
  const core = hb.core || [], sit = hb.sit || []; if (!core.length && !sit.length) return null;
  const done = new Set(now?.done || []), nx = now?.next_id;
  return dSec("hbit", JSON.stringify([core.map((x) => [x.id, x.pct, x.min]), sit.map((x) => [x.id, x.pct, x.min]), nx, [...done], hb.turbo]) + dota.k, () => {
    const row = (x, mode) => {
      const isDone = mode === "core" && done.has(x.id), isNext = mode === "core" && x.id === nx;
      const meta = isNext ? "Próximo" : isDone ? "" : dMin(x.min);
      return `<div class="dci dhi${isDone ? " done" : ""}${isNext ? " next" : ""}" title="${esc(x.n)}">${dImg("item", x.id, "", x.n, mode === "core" ? 44 : 38, mode === "core" ? 32 : 28)}<div class="dcin"><b>${esc(x.n)}</b><span>${x.pct}% · ${dNum(x.cost)}${isNext && dMin(x.min) ? ` · ${dMin(x.min)}` : ""}</span></div><span class="dcim">${isDone ? ic("check-check", "dchk2") : esc(meta)}</span></div>`;
    };
    return `<div class="card dhb"><h3><span>Itens em ordem</span><span class="dnote">${dHbN(hb.n_p)}</span></h3>${core.map((x) => row(x, "core")).join("")}${sit.length ? `<div class="dstage">Situacionais</div>${sit.map((x) => row(x, "sit")).join("")}` : ""}${hb.turbo ? '<div class="dnote dcsrc">Turbo: minutos ocultos (o ritmo é outro)</div>' : ""}</div>`;
  });
}
function dotaHbNeutrals(hb, max) {
  const ne = (hb.neutrals || []).slice(0, max || 6); if (!ne.length) return null;
  return dSec("hbne", JSON.stringify(ne.map((n) => [n.id, n.pct, n.en, n.en_pct])) + dota.k, () => `<div class="card dhb"><h3><span>Itens neutros</span><span class="dnote">${dHbN(hb.n_p)}</span></h3>${ne.map((n) =>
    `<div class="dci" title="${esc(n.n)}">${dImg("item", n.id, "", n.n, 38, 28)}<div class="dcin"><b>${esc(n.n)}</b><span title="${n.en ? `Encantamento mais usado: ${esc(n.en)} (${n.en_pct}% de quem usa)` : ""}">${n.pct}%${n.en ? ` · ${esc(n.en)} ${n.en_pct}%` : ""}</span></div></div>`).join("")}</div>`);
}
function dotaHbSrc(hb) {
  const wide = String(hb.win || "").includes("–");
  return dSec("hbsrc", JSON.stringify([hb.label, hb.win, hb.patch, hb.at]), () =>
    `<div class="dnote dsrc dhbsrc">${esc(hb.label)} · patch ${esc(hb.win)} · OpenDota${wide ? `<br>Poucas partidas parseadas no ${esc(hb.patch)}: a amostra inclui o patch anterior` : ""}</div>`);
}
// colunas da build (pré-jogo e partida); null quando o PC não mandou build (sem OpenDota, Explorer fora, N < 100 em tudo)
function dotaHbCols(d, game, slim) {
  const hb = d.hbuild; if (!hb) return null;
  const now = game ? hb.now : null, L = d.live || {};
  const some = (arr) => arr.filter(Boolean);
  if (!game) return { cls: "c3", cols: [
    { c: "", s: some([dotaStrip(d, "pick"), dotaHbStart(hb), dotaHbNeutrals(hb)]) },
    { c: "", s: some([dotaHbSkills(hb, null), dotaHbTalents(hb, null)]) },
    { c: "", s: some([dotaHbItems(hb, null), dotaHbSrc(hb)]) }] };
  return { cls: "c3", cols: [
    { c: "", s: some([dotaStrip(d, "game", true), dotaFarm(L), dotaGoal(L), dotaTimers(L.timers || {})]) },   // colunas estreitas: herói e relógio sempre no tamanho "slim"
    { c: "", s: some([dotaHbSkills(hb, now), dotaHbTalents(hb, now), dotaHbNeutrals(hb, 4)]) },
    { c: "", s: some([dotaHbItems(hb, now) || dotaCoachItems(L), dotaInventory(L), dotaKv(L, slim), dotaHbSrc(hb)]) }] };
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".dota .dtal"); if (!b) return;
  dota.tal = b.dataset.tid; dotaTalShow();
});
function dotaTalShow() {
  const root = $("dota"); if (!root) return;
  for (const b of root.querySelectorAll(".dtal")) b.classList.toggle("sel", b.dataset.tid === dota.tal);
  const sel = dota.tal && root.querySelector(`.dtal[data-tid="${dota.tal}"]`);
  dSet(root, "talx", sel ? sel.dataset.tx || "Sem texto para este talento" : "Toque num talento para ver o texto");
}
function dotaTimers(t) {
  const keys = DOTA_TIMERS.filter(([k]) => nn(t[k])), tier = nn(t.neutral_tier);
  if (!keys.length && !tier) return null;
  return dSec("timers", JSON.stringify([keys.map(([k]) => k), tier, t.patch]), () => `<div class="card"><h3><span>Tempos</span>${t.patch ? `<span class="dnote">patch ${esc(t.patch)}</span>` : ""}</h3>${keys.map(([k, l]) =>
    `<div class="dtimer" data-t="${k}"><div class="row"><span>${esc(l)}</span><span data-d="tv-${k}"></span></div><div class="bar" role="progressbar" aria-label="${esc(l)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-d="tb-${k}" style="width:0"></i></div></div>`).join("")}${tier ? '<div class="row"><span>Neutros liberados</span><span data-d="tier"></span></div>' : ""}</div>`);
}
// faixa do herói: loadout (448×678) recortado pelo topo (rosto), sem esticar
function dotaStrip(d, mode, slim) {
  const h = d.hero || {}, L = d.live, r = d.result || {};
  const id = mode === "end" && nn(r.hero_id) ? r.hero_id : h.hero_id, name = h.hero || "";
  const clock = nn(L?.clock_s), day = nn(L?.daytime);
  const pic = (w, hh, cls) => (dId(id) || name ? dImg("hero", id, "loadout", name, w, hh, cls) : "");
  const sl = !!slim && mode === "game";   // com os cards de farm/itens o herói e o relógio encolhem (o jogo já mostra o relógio grande)
  const cop = d.companion?.source === "copilot";
  return dSec("hero", JSON.stringify([mode, d.phase, id, name, clock, day, !!h.mine, h.mine?.avg_kda, r.win, dKda(r), mode, cop, r.official, sl]) + dota.k, () => {
    if (mode === "end") return `<div class="card dres ${dResult(r.win)}">${pic(132, 176, `ld ${dResult(r.win)}`)}<div class="dresx">
      <div class="dbig">${dWin(r.win, "Vitória", "Derrota", "Partida encerrada")}</div>${dKda(r) ? `<div class="dname">${dKda(r)}</div>` : ""}${name ? `<div class="sub">${esc(name)}</div>` : ""}
      ${dotaOfficial(r.official, cop)}</div></div>`;
    const right = mode === "game"
      ? `<div class="dname sm">${esc(name || "Herói escolhido")}</div>${clock ? '<div class="dclock" role="timer" data-d="clock"></div>' : ""}${day ? '<div class="sub" data-d="day"></div>' : ""}`
      : `<div class="dname">${esc(name || "Herói escolhido")}</div>${h.mine ? '<div class="sub wrap" data-d="mine"></div>' : ""}${h.mine?.avg_kda ? '<div class="dnote" data-d="avgkda"></div>' : ""}${clock ? '<div class="row"><span>Relógio</span><span data-d="clock"></span></div>' : ""}`;
    return `<div class="card"><h3><span>Herói</span><span>${DOTA_PH[d.phase]}</span></h3><div class="dstrip${sl ? " slim" : ""}">${pic(sl ? 48 : 72, sl ? 64 : 96, "ld")}<div class="dstx">${right}</div></div></div>`;
  });
}
// sem lobby: diz o motivo real (nunca "ainda não enviou" do Copilot se ele nem existe)
function dotaNoLobby(d) {
  const od = d.companion?.opendota, src = d.companion?.source;
  const [a, b] = src === "copilot" ? ["Sem dados do lobby ainda", "O DotaCopilot ainda não enviou MMR nem partidas recentes"]
    : !od || od.state === "no_id" ? ["Sem perfil ainda", "Informe o Steam ID no painel do PC (Ajustes › Dota) para ver medalha e partidas"]
    : od.state === "empty" ? ["Perfil sem partidas públicas", "No Dota, ligue “Expor dados públicos de partidas” (Opções › Social) e aguarde alguns minutos"]
    : od.state === "error" ? ["OpenDota indisponível", "Sem conexão e sem cópia guardada; tentando de novo"] : ["Carregando o perfil…", "Buscando no OpenDota"];
  return { c: "dfull", s: [dSec("nolobby", a + b, () => `<div class="card dmsg"><span>${esc(a)}</span><small>${esc(b)}</small></div>`)] };
}
const dMsg = (sig, html) => ({ cls: "", cols: [{ c: "dfull", s: [dSec("msg", sig, () => html)] }] });
function dotaPlan0(d) {
  if (!d) return dMsg("load", '<div class="card dmsg">Carregando…</div>');
  const ph = d.phase, h = d.hero, L = d.live;
  const some = (arr) => arr.filter(Boolean);
  if (ph === "offline") {
    const msg = d.reason ? dLine("r" + d.reason, `<i class="dot"></i><b>Abra o DotaCopilot para ver a partida</b><span>${esc(d.reason)}</span>`) : dLine("off", '<i class="dot"></i><b>Dota fechado</b><span>Abra o Dota para ver a partida</span>');
    const lob = dotaLobbyCols(d.lobby);
    return { cls: "c3", cols: [{ c: "dfull", s: [msg] }, ...(lob.length || d.companion?.source === "copilot" ? lob : [dotaNoLobby(d)])] };
  }
  if (ph === "menu") {
    const lob = dotaLobbyCols(d.lobby);
    return { cls: "c3", cols: [{ c: "dfull", s: [dLine("menu", '<i class="dot on"></i><b>No menu do Dota</b>')] }, ...(lob.length ? lob : [dotaNoLobby(d)])] };
  }
  if (ph === "draft" || ph === "pregame") {
    if (!h) return dMsg("pick", '<div class="card dmsg">Escolhendo o herói…</div>');
    if (ph === "pregame") { const hc = dotaHbCols(d, false); if (hc) return hc; }   // build do OpenDota (Explorer)
    if (!h.build && d.companion?.source !== "copilot") return { cls: "", cols: [{ c: "", s: [dotaStrip(d, "pick")] }] };   // sem fonte de build: o card fica escondido
    return { cls: "c2", cols: [{ c: "", s: some([dotaStrip(d, "pick"), dotaSkills(h.build)]) }, { c: "", s: [dotaBuildSec(h, false, DOTA_IMG_MAX - 1)] }] };
  }
  if (ph === "game") {
    if (!L) return dMsg("run", '<div class="card dmsg">Partida em andamento</div>');
    const slim = !!L.coach?.farm?.meters;   // farm por percentil na tela: GPM/XPM/KDA saem dos números soltos (o KDA já está no HUD do jogo)
    const hc = dotaHbCols(d, true, slim);   // build do herói com o nível e o próximo item destacados (no lugar do texto)
    if (hc) return hc;
    const cols = [{ c: "", s: some([dotaStrip(d, "game", slim), dotaFarm(L), dotaGoal(L), dotaTimers(L.timers || {})]) }, { c: "", s: some([dotaCoachItems(L), dotaNext(L), dotaInventory(L), dotaKv(L, slim)]) }];
    if (h && (h.build || d.companion?.source === "copilot")) cols.push({ c: "", s: [dotaBuildSec(h, true, DOTA_IMG_MAX - 12)] });   // 1 herói + até 10 do inventário + 1 próximo item
    return { cls: cols.length === 2 ? "c2" : "c3", cols };
  }
  if (ph === "postgame") return { cls: "c3", cols: [{ c: "dfull", s: [dotaStrip(d, "end")] }, ...dotaLobbyCols(d.lobby)] };
  return dMsg("unk", '<div class="card dmsg">Estado desconhecido</div>');
}
// trilho de fases (só a fase que a ponte informa; "Escolha" vira "Pré-jogo" quando a ponte diz pregame)
const DOTA_STEP_OF = { menu: 0, draft: 1, pregame: 1, game: 2, postgame: 3 };
function dotaSteps(ph) {
  const at = DOTA_STEP_OF[ph], names = ["Menu", ph === "pregame" ? "Pré-jogo" : "Escolha", "Partida", "Fim"];
  return dSec("steps", ph, () => `<ol class="dsteps" aria-label="Fase da partida">${names.map((n, i) => `<li class="${i < at ? "done" : i === at ? "on" : ""}"${i === at ? ' aria-current="step"' : ""}>${n}</li>`).join("")}</ol>`);
}
function dotaPlan(d) {
  const plan = dotaPlan0(d);
  if (d && nn(DOTA_STEP_OF[d.phase])) plan.cols.unshift({ c: "dfull", s: [dotaSteps(d.phase)] });
  return plan;
}
function renderDota() {
  const root = $("dota"); if (!root) return;
  const plan = dotaPlan(dota.d);
  const layout = [dota.k, plan.cls, plan.cols.map((c) => c.c + ":" + c.s.map((s) => s[0]).join()).join(";")].join("|");
  if (layout !== dota.layout) {          // estrutura nova: refaz só as colunas vazias (as seções se enchem abaixo)
    root.className = "dota " + plan.cls;
    root.innerHTML = plan.cols.map((c) => `<div class="dcol ${c.c}">${c.s.map((s) => `<div class="dsec" data-sec="${s[0]}"></div>`).join("")}</div>`).join("");
    dota.layout = layout; dota.sig = {};
  }
  for (const c of plan.cols) for (const [name, sig, html] of c.s) {
    if (dota.sig[name] === sig) continue;
    const el = root.querySelector(`[data-sec="${name}"]`);
    if (el) { el.innerHTML = html(); dota.sig[name] = sig; }
  }
  dotaTick();
}
// a cada segundo (e a cada mensagem): só texto, barras, anéis e classes; nenhuma <img> é recriada
const dSet = (root, key, text) => { for (const el of root.querySelectorAll(`[data-d="${key}"]`)) setText(el, text); };
function dotaTick() {
  const d = dota.d, root = $("dota"); if (!d || !root) return;
  dotaTalShow();
  for (const el of root.querySelectorAll("[data-ago]")) setText(el, dAgoTxt(Number(el.dataset.ago)));
  const L = d.live, h = d.hero, age = dAge(), t = L?.timers || {};
  if (nn(L?.clock_s)) dSet(root, "clock", dClock(L.clock_s + age));
  if (nn(L?.daytime)) dSet(root, "day", L.daytime ? "Dia" : "Noite");
  if (h?.mine) {
    const m = h.mine, parts = [m.matches === 1 ? "1 partida" : `${m.matches} partidas`];
    if (nn(m.winrate)) parts.push(`${dPct(m.winrate)} vitórias`);
    if (nn(m.last_played)) parts.push(`última vez ${humanAgo(Date.now() / 1000 - m.last_played)}`);
    dSet(root, "mine", `Você com ${h.hero || "este herói"}: ${parts.join(" · ")}`);
    if (m.avg_kda) dSet(root, "avgkda", `KDA médio ${m.avg_kda}`);
  }
  if (L) {
    const kv = { gold: nn(L.gold) ? dNum(L.gold) : "", gx: `${L.gpm ?? "–"} / ${L.xpm ?? "–"}`, kda: dKda(L), lh: `${L.last_hits ?? "–"} / ${L.denies ?? "–"}`, level: nn(L.level) ? String(L.level) : "" };
    for (const [k] of DOTA_KV) dSet(root, `kv-${k}`, kv[k]);
    for (const [k] of DOTA_TIMERS) {
      const v = t[k]; if (!nn(v)) continue;
      const left = Math.max(0, v - age), max = dota.max[k] || 0, pct = max ? (1 - left / max) * 100 : 0;
      dSet(root, `tv-${k}`, left < 0.5 ? "agora" : fmtTime(left));
      const row = root.querySelector(`.dtimer[data-t="${k}"]`);
      if (row) {
        row.classList.toggle("soon", left <= 15);
        const bar = row.querySelector(".bar"), fill = row.querySelector("i");
        if (bar) bar.setAttribute("aria-valuenow", String(Math.round(pct)));
        if (fill) fill.style.width = pct.toFixed(1) + "%";
      }
    }
    if (nn(t.neutral_tier)) dSet(root, "tier", `tier ${t.neutral_tier}`);
    const co = L.coach;
    if (co?.items?.list) for (const r of co.items.list) {
      dSet(root, `ci-${r.id}`, nn(r.missing) ? (r.missing > 0 ? `faltam ${dNum(r.missing)}` : "dá para comprar") : "");
      root.querySelector(`.dci[data-ci="${r.id}"]`)?.classList.toggle("ready", r.missing === 0);
    }
    if (co?.farm?.early) dSet(root, "fm-early", `Cedo demais: o ritmo só vale a partir dos ${Math.round(co.farm.from / 60)} min (faltam ${fmtTime(Math.max(0, co.farm.from - (L.clock_s + age)))})`);
    else if (co?.farm?.meters) for (const m of co.farm.meters) {
      const box = root.querySelector(`.dmeter[data-m="${m.k}"]`); if (!box) continue;
      box.dataset.tone = m.tone;
      dSet(root, `fm-${m.k}-v`, m.k === "lh" ? dDec(m.v) : dNum(m.v));
      dSet(root, `fm-${m.k}-t`, m.pct > 0 ? `melhor que ${m.pct}% dos jogadores` : "abaixo de 10% dos jogadores");
      box.querySelector(".dmbar i").style.width = Math.max(m.pct, 3) + "%";
      box.querySelector(".dmbar").setAttribute("aria-valuenow", String(m.pct));
    }
    const gl = co?.goal;
    if (gl) {
      const bar = root.querySelector('[data-sec="goal"] .dmbar');
      if (bar) { bar.querySelector("i").style.width = (nn(gl.pct) ? gl.pct : 0) + "%"; bar.setAttribute("aria-valuenow", String(gl.pct ?? 0)); }
      dSet(root, "gl-t", `Você: ${gl.have} LH${nn(gl.my_lpm) ? ` (${dDec(gl.my_lpm)}/min)` : ""} · mediana agora: ${gl.need}`);
      dSet(root, "gl-s", gl.have >= gl.need ? "No ritmo da mediana ou acima" : `Faltam ${gl.need - gl.have} LH para o ritmo da mediana`);
    }
    const n = L.next_item;
    if (n) {
      const miss = n.missing_gold, ok = nn(n.cost) && n.cost > 0 && nn(miss);
      dSet(root, "nextsub", nn(n.cost) ? `custa ${dNum(n.cost)}${nn(miss) && miss > 0 ? ` · falta ${dNum(miss)} de ouro` : ""}` : "");
      const arc = root.querySelector('[data-d="arc"]'), box = root.querySelector(".dnring");
      if (arc && box && ok) {
        const C = Number(box.dataset.c), pct = Math.max(0, Math.min(100, ((n.cost - miss) / n.cost) * 100));
        arc.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(1);
        arc.closest("svg").setAttribute("aria-label", miss > 0 ? `Faltam ${miss} de ouro` : "Ouro suficiente");
      }
    }
  }
  // build: na partida, o que já está no inventário ganha o check e o resto fica a 40%
  const have = {}; for (const nm of d.phase === "game" ? L?.items || [] : []) have[nm] = (have[nm] || 0) + 1;
  for (const el of root.querySelectorAll(".dbi")) {
    const g = d.phase === "game" && have[el.dataset.n] > 0; if (g) have[el.dataset.n]--;
    el.classList.toggle("got", g); el.classList.toggle("not", d.phase === "game" && !g);
  }
}
setInterval(() => { if (dota.d && (dota.d.phase === "game" || dota.d.phase === "pregame")) { if (vis("dota")) dotaTick(); homeUpd("dota"); } }, 1000);

// ---------------------------------------------------------------- Jogos: semana e biblioteca
let libT = 0, libData = [];
// Downloads da Steam (lidos dos arquivos da própria Steam no PC; sem velocidade nem tempo restante, só bytes reais)
let steamD = null;
function steamSet(d) { steamD = d; renderSteam(); }
function renderSteam() {
  const card = $("steam-card"), el = $("steam-list"); if (!card || !steamD) return;
  if (!steamD.available) { card.classList.remove("hidden"); setHtml(el, '<div class="empty">Steam indisponível</div>'); return; }
  card.classList.toggle("hidden", !steamD.items.length);
  const mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : Math.round(n / 1048576) + " MB");
  setHtml(el, steamD.items.map((i) => {
    const lab = i.phase === "paused" ? "pausado" : i.phase === "stage" ? "instalando arquivos" : "baixando";
    return `<div style="padding:6px 14px"><div class="row" style="padding:0"><span>${gic(i.icon)}${esc(i.name || "Jogo " + i.appid)}</span><span>${i.pct.toFixed(0)}%</span></div><div class="bar"><i style="width:${Math.min(100, i.pct)}%"></i></div><div class="sub">${lab} · ${mb(i.done)} de ${mb(i.total)}</div></div>`;
  }).join(""));
  hydrateIcons(el);
}
async function loadSteam() {
  if (!ws || ws.readyState !== 1 || !welcome.features?.library) return;
  try { const r = await send("steam.get"); if (r?.d) steamSet(r.d); } catch {}
}
async function loadGamesExtra() {
  loadSteam();
  if (!ws || ws.readyState !== 1 || !welcome.features?.library || Date.now() - libT < 60000) return;
  libT = Date.now();
  try {
    const [lib, h] = await Promise.all([send("games.library"), send("games.history")]);
    libData = lib || []; renderLib(); renderWeek(h);
  } catch { libT = 0; }
}
// Trello concluído por cliente (regra "CLIENTE - JOB" feita no PC; sem casamento = "Sem cliente"); só aparece com Trello ligado
const wDone = (c) => (c.done ? ` <span class="wdone" title="Cards do Trello em Aprovar neste período">✓ ${c.done}</span>` : "");
const wDoneOther = (r) => (r && r.done_other ? `<div class="hsub1 wdone-o">Sem cliente: ${r.done_other} ${r.done_other === 1 ? "card concluído" : "cards concluídos"} no Trello</div>` : "");
function renderWeek(h) {
  if (!h) return;
  const max = Math.max(3600, ...h.days.map((d) => d.s));
  $("gh-total").textContent = h.week_s ? humanDur(h.week_s) : "";
  $("gh-days").innerHTML = h.days.map((d, i) => `<div class="wk${i === h.days.length - 1 ? " today" : ""}" title="${humanDur(d.s)}">
    <small>${d.s >= 3600 ? Math.round(d.s / 360) / 10 + "h" : d.s >= 60 ? Math.round(d.s / 60) + "m" : ""}</small>
    <i style="height:${Math.round((d.s / max) * 62)}px"></i>${d.d}</div>`).join("");
  const top = h.top[0]?.s || 1;
  $("gh-top").innerHTML = h.top.length ? h.top.map((g) => `<div class="toprow"><div class="row"><span>${gic(g.icon)}${esc(g.name)}</span><span>${humanDur(g.s)}</span></div>
    <div class="bar"><i style="width:${(g.s / top) * 100}%"></i></div></div>`).join("") : '<div class="empty">Nenhum jogo nos últimos 7 dias</div>';
  hydrateIcons($("gh-top"));
}
function renderLib() {
  setHtml($("g-lib"), libData.length ? libData.map((g, i) => `<button class="lgame${g.running ? " run" : ""}" data-g="${i}">
    <div class="gart"${g.art ? ` style="background-image:url(data:image/jpeg;base64,${g.art})"` : ""}>${g.art ? "" : esc(g.name)}</div>
    <div class="ln"><span>${gic(g.icon)}${esc(g.name)}</span><span>${g.running ? "aberto" : g.ago != null ? humanAgo(g.ago) : esc(g.store)}</span></div></button>`).join("")
    : '<div class="empty full">Nenhum jogo da Steam, Epic ou GOG encontrado no PC</div>');
  hydrateIcons($("g-lib"));
}
$("g-lib").onclick = (e) => {
  const b = e.target.closest("[data-g]"); if (!b) return;
  const g = libData[+b.dataset.g]; buzz();
  if (g.running) return toast(g.name + " já está aberto", "ok");
  confirmAsk(`Abrir ${g.name}?`, () => act("games.launch", { id: g.id }, "Abrindo " + g.name).then(() => { libT = 0; setTimeout(loadGamesExtra, 8000); }));
};
setInterval(() => { if (vis("games")) loadGamesExtra(); }, 15000);


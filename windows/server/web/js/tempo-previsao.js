"use strict";
// ---------------------------------------------------------------- Tempo: a previsão vem do servidor (Open-Meteo) só para a cidade que o usuário escolheu em Ajustes › Tempo
const wx = { d: null, busy: false, res: [] };
const wxT = (v) => (Number.isFinite(v) ? Math.round(v) + "°" : "–");
const wxHm = (iso) => (typeof iso === "string" && iso.length >= 16 ? iso.slice(11, 16) : "");
const wxPlace = (p) => [p?.name, p?.admin, p?.country].filter(Boolean).join(", ");
const wxIc = (name, cls = "wxi") => (name ? ic(name, cls) : "");
const wxData = () => (wx.d?.place && wx.d.current ? wx.d : null);
const wxAt = (d) => (d?.updated_at ? new Date(d.updated_at * 1000).toTimeString().slice(0, 5) : "");
const WX_DAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function wxSet(d) {
  if (!d || typeof d !== "object") return;
  wx.d = d; homeUpd("weather"); if (vis("weather")) wxRender(); wxSetUpd();
}
// widget do Início (P ícone + temperatura; A e L com condição, mín/máx, chance de chuva e cidade); campo ausente = escondido
const wxFin = (hs) => hs.filter((h) => Number.isFinite(h.temp));
// curva de temperatura (só os pontos que existem; menos de 2 = sem gráfico) e a escala embaixo
function wxCurve(hs, label, h) {
  const f = wxFin(hs); if (f.length < 2) return "";
  const lo = Math.min(...f.map((x) => x.temp)), hi = Math.max(...f.map((x) => x.temp)), sp = hi - lo || 1, W = 120, H = 40;
  const pts = f.map((x, i) => `${((i / (f.length - 1)) * W).toFixed(1)},${(3 + (1 - (x.temp - lo) / sp) * (H - 6)).toFixed(1)}`).join(" ");
  return `<div class="wxcb"><div style="${h ? `height:${h}px` : "flex:1;min-height:48px"}"><svg class="wxcurve" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: de ${wxT(lo)} a ${wxT(hi)}"><polygon class="harea" points="0,${H} ${pts} ${W},${H}"/><polyline class="hline" points="${pts}"/></svg></div>`
    + `<div class="hscale"><span>Agora</span><span>${wxT(lo)} – ${wxT(hi)}</span><span>${esc(wxHm(f[f.length - 1].t))}</span></div></div>`;
}
function wxHrs(hs, step) {
  const it = hs.filter((_, i) => i % step === 0); if (!it.length) return "";
  return `<div class="wxhrs" style="--n:${it.length}">${it.map((h) => `<div><span>${h === hs[0] ? "Agora" : esc(wxHm(h.t).slice(0, 2)) + "h"}</span>${wxIc(h.icon, "wxi") || '<i class="wxi"></i>'}<b>${wxT(h.temp)}</b></div>`).join("")}</div>`;
}
function wxDays(days, k, fit) {
  const ok = days.filter((x) => Number.isFinite(x.min) && Number.isFinite(x.max)); if (!ok.length) return "";
  const lo = Math.min(...ok.map((x) => x.min)), hi = Math.max(...ok.map((x) => x.max)), sp = hi - lo || 1;
  const rows = days.slice(0, k).map((x, i) => {
    const [yy, mm, dd] = String(x.d).split("-").map(Number), nm = i === 0 ? "Hoje" : WX_DAY[new Date(yy, mm - 1, dd).getDay()] || "";
    const bar = Number.isFinite(x.min) && Number.isFinite(x.max) ? `<i style="left:${(((x.min - lo) / sp) * 100).toFixed(1)}%;width:${Math.max(4, ((x.max - x.min) / sp) * 100).toFixed(1)}%"></i>` : "";
    return `<div class="wxdb"><span>${nm}</span>${wxIc(x.icon, "wxi") || '<i class="wxi"></i>'}<span>${wxT(x.min)}</span><div class="wxd-bar" aria-hidden="true">${bar}</div><span>${wxT(x.max)}</span></div>`;
  }).join("");
  return fit ? `<div class="wxdl" data-fit>${rows}</div>` : rows;   // nas páginas do Início os dias que cabem na altura aparecem (hwFit)
}
// widget do Início: P ícone + temperatura; L números + curva das próximas 12 h; A e G com as 24 h (ícones) e a barra mín→máx dos próximos dias; campo ausente = escondido
function wxWidgetHtml(z, d, pg) {
  if (!d.place) return z === "P" ? `<div class="wxp" data-wx="go">${ic("cloud-sun")}<span>Escolher cidade</span></div>` : '<div class="hw-na" data-wx="go">Escolha sua cidade em Ajustes › Tempo</div>';
  const c = d.current, t0 = d.daily?.[0];
  if (!c) return z === "P" ? `<div class="wxp">${ic("cloud")}<b>–</b></div>` : '<div class="hw-na">Sem previsão agora (sem conexão com o serviço)</div>';
  if (z === "P") {   // vertical: ícone + temperatura, depois condição / mín·máx / chuva (somem de baixo para cima se faltar altura) e as 3 horas fixas na base
    const hasR = t0 && Number.isFinite(t0.min) && Number.isFinite(t0.max), pop = Number.isFinite(t0?.pop), hr = wxHrs((d.hourly || []).slice(0, 9), 4);
    return `<div class="wxp2 pq" data-clip><div class="wxtop">${wxIc(c.icon, "wxi big")}<b class="wxt">${wxT(c.temp)}</b>${d.place.name ? `<span class="wxcs">${esc(d.place.name)}</span>` : ""}</div>`
      + `<div class="pq-mid" data-clip>${c.text ? `<div class="wxc1">${esc(c.text)}</div>` : ""}${hasR ? `<div class="wxr"><span>mín ${wxT(t0.min)} · máx ${wxT(t0.max)}</span></div>` : ""}${pop ? `<div class="wxr">${ic("droplets")}<span>Chuva ${Math.round(t0.pop)}%</span></div>` : ""}${d.stale && d.updated_at ? `<div class="wxr wxold">Desatualizado desde ${wxAt(d)}</div>` : ""}</div>${hr}</div>`;
  }
  const rng = t0 && (Number.isFinite(t0.min) || Number.isFinite(t0.max)) ? `<div class="wxr">mín ${wxT(t0.min)} · máx ${wxT(t0.max)}</div>` : "";
  const rain = Number.isFinite(t0?.pop) ? `<div class="wxr">${ic("droplets")}<span>Chuva ${Math.round(t0.pop)}%</span></div>` : "";
  const old = d.stale && d.updated_at ? `<div class="wxr wxold">Desatualizado desde ${wxAt(d)}</div>` : "";
  const cond = c.text ? `<div class="wxc">${esc(c.text)}</div>` : "";
  const big = `<div class="wxn">${wxIc(c.icon, "wxi big")}<b class="wxt">${wxT(c.temp)}</b></div>`, hs = d.hourly || [], days = d.daily || [];
  if (z === "L") { const cv = wxCurve(hs.slice(0, 13), "Próximas 12 horas"); return `<div class="${cv ? "wxl2" : "wxl"}"><div class="wxm">${big}${cond}${rng}${rain}${old}</div>${cv}</div>`; }
  if (z === "G") return `<div class="wxl2"><div class="wxa2">${big}${cond}${rng}${rain}${old}${wxDays(days, pg ? 7 : 4, pg)}</div><div class="wxa2">${wxCurve(hs.slice(0, 24), "Próximas 24 horas", 70)}${wxHrs(hs.slice(0, 24), 4)}</div></div>`;
  return `<div class="wxa2"><div class="wxn">${wxIc(c.icon, "wxi big")}<b class="wxt">${wxT(c.temp)}</b></div>${cond}${rng}${rain}${wxHrs(hs.slice(0, 24), 4)}${wxDays(days, pg ? 7 : 3, pg)}${old}</div>`;
}
Object.assign(HOME_W, {
  weather: {
    name: "Tempo", icon: "cloud-sun", sizes: "PALG", def: "A",
    html: (z) => (z === "P" ? '<div data-k="body"></div>' : '<div class="hw-t"><span>Tempo</span><span data-k="city"></span></div><div data-k="body"></div>'),
    ready: () => !!wx.d && !(wx.d.place && wx.d.pending && !wx.d.stale),   // cidade escolhida e primeira busca em andamento = esqueleto
    upd(el) {
      setText(hk(el, "city"), wx.d.place?.name || "");
      setHtml(hk(el, "body"), wxWidgetHtml(el.dataset.z, wx.d, !!el.closest(".pager")));
    },
  },
});

// tela Mais › Tempo
function wxRender() {
  const root = $("t-weather"), d = wx.d;
  const head = '<div class="home-head"><h2>Tempo</h2><button class="btn sm" id="wx-ref">Atualizar</button></div>';
  if (!d) { setHtml(root, head + '<div class="card"><div class="hw-sk" style="display:flex" aria-hidden="true"><i></i><i></i><i></i></div></div>'); return; }
  if (!d.place) { setHtml(root, `${head}<div class="card wx-empty"><p>Nenhuma cidade escolhida.</p><button class="btn primary" data-wx="go">Escolher a cidade em Ajustes</button></div>`); return; }
  const c = d.current;
  if (!c) { setHtml(root, `${head}<div class="card wx-empty"><p>${d.stale ? "Sem previsão agora: o PC está sem conexão com o serviço." : "Buscando a previsão…"}</p></div>`); return; }
  const days = d.daily || [], t0 = days[0], u = d.units || {};
  const facts = [["droplets", "Umidade", Number.isFinite(c.humidity) ? Math.round(c.humidity) + "%" : ""], ["wind", "Vento", Number.isFinite(c.wind) ? Math.round(c.wind) + " " + (u.wind || "km/h") : ""],
    ["sunrise", "Nascer do sol", wxHm(t0?.sunrise)], ["sunset", "Pôr do sol", wxHm(t0?.sunset)]].filter((f) => f[2]);
  const now = `<div class="card wx-now"><div class="wx-city">${esc(wxPlace(d.place))}</div>
    <div class="wx-big">${wxIc(c.icon, "wxi huge")}<b>${wxT(c.temp)}</b></div>
    ${c.text ? `<div class="wx-cond">${esc(c.text)}</div>` : ""}
    ${Number.isFinite(c.feels) ? `<div class="wx-feels">Sensação ${wxT(c.feels)}</div>` : ""}
    ${facts.length ? `<div class="wx-facts">${facts.map(([i, l, v]) => `<div>${ic(i)}<span>${l}</span><b>${esc(v)}</b></div>`).join("")}</div>` : ""}</div>`;
  const hrs = (d.hourly || []).length ? `<h3 class="wd-h">Próximas 24 horas</h3><div class="wx-hours" role="list" tabindex="0" aria-label="Próximas 24 horas">${d.hourly.map((h, i) => `<div class="wxh" role="listitem"><span>${i === 0 ? "Agora" : esc(wxHm(h.t).slice(0, 2)) + "h"}</span>${wxIc(h.icon, "wxi md") || '<i class="wxi md"></i>'}<b>${wxT(h.temp)}</b><small>${Number.isFinite(h.pop) && h.pop > 0 ? Math.round(h.pop) + "%" : ""}</small></div>`).join("")}</div>` : "";
  const lo = Math.min(...days.map((x) => x.min).filter(Number.isFinite)), hi = Math.max(...days.map((x) => x.max).filter(Number.isFinite)), span = hi - lo || 1;
  const wk = days.length ? `<h3 class="wd-h">Próximos ${days.length} dias</h3><div class="card wx-days">${days.map((x, i) => {
    const [yy, mm, dd] = String(x.d).split("-").map(Number), nm = i === 0 ? "Hoje" : WX_DAY[new Date(yy, mm - 1, dd).getDay()] || "";
    const bar = Number.isFinite(x.min) && Number.isFinite(x.max) ? `<i style="left:${(((x.min - lo) / span) * 100).toFixed(1)}%;width:${Math.max(4, ((x.max - x.min) / span) * 100).toFixed(1)}%"></i>` : "";
    return `<div class="wxd"><span class="wxd-n">${nm}</span>${wxIc(x.icon, "wxi sm") || '<i class="wxi sm"></i>'}<small class="wxd-p">${Number.isFinite(x.pop) && x.pop > 0 ? Math.round(x.pop) + "%" : ""}</small>
      <span class="wxd-t">${wxT(x.min)}</span><div class="wxd-bar" aria-hidden="true">${bar}</div><span class="wxd-t">${wxT(x.max)}</span></div>`;
  }).join("")}</div>` : "";
  const foot = `<div class="wx-foot">${d.stale ? `Desatualizado desde ${wxAt(d)}: sem conexão com o serviço de previsão.` : `Atualizado às ${wxAt(d)}`}</div>`;
  setHtml(root, head + now + hrs + wk + foot);
}
async function wxRefresh() {
  const b = $("wx-ref"); if (wx.busy) return; wx.busy = true; if (b) b.disabled = true;
  try {
    const r = await send("weather.refresh"); wxSet(r.d);
    if (r.wait_s > 0) toast(`Já atualizou agora há pouco. Tente de novo em ${r.wait_s} s`, "ok"); else toast("Previsão atualizada", "ok");
  } catch (e) { if (e.message !== "offline") toast(e.message, "bad"); }
  finally { wx.busy = false; const nb = $("wx-ref"); if (nb) nb.disabled = false; }
}
function wxGoSettings() { buzz(8); showView("sys"); stGo("wx"); }
$("t-weather").addEventListener("click", (e) => { if (e.target.closest("#wx-ref")) { buzz(8); wxRefresh(); } else if (e.target.closest("[data-wx]")) wxGoSettings(); });
function wxShow() {
  wxRender();
  if (ws && ws.readyState === 1) send("weather.get").then((r) => wxSet(r.d)).catch(() => {});
}

// Ajustes › Tempo: busca de cidade (nome, estado, país); a escolhida fica salva no servidor e vale para todos os aparelhos
function wxSetUpd() {
  const d = wx.d, cur = $("wx-cur"); if (!cur) return;
  cur.textContent = d?.place ? wxPlace(d.place) : "Nenhuma cidade escolhida";
  $("wx-del").classList.toggle("hidden", !d?.place);
}
function wxResults(list, msg) {
  wx.res = list || [];
  $("wx-res").innerHTML = msg ? `<div class="hw-na">${esc(msg)}</div>` : wx.res.map((r, i) => `<button class="wx-r" data-i="${i}"><b>${esc(r.name)}</b><span>${esc([r.admin, r.country].filter(Boolean).join(", "))}</span></button>`).join("");
}
$("wx-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("wx-q").value.trim(); if (q.length < 2) return toast("Digite o nome da cidade", "bad");
  buzz(8); wxResults([], "Buscando…");
  try { const r = await send("weather.search", { q }); wxResults(r.results, r.results.length ? "" : "Nenhuma cidade encontrada"); }
  catch (err) { wxResults([], err.message === "offline" ? "Sem conexão com o PC" : err.message); }
});
$("wx-res").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-i]"), place = b && wx.res[+b.dataset.i]; if (!place) return;
  buzz(8);
  try { const r = await send("weather.set_place", { place }); wxSet(r.d); wxResults([]); $("wx-q").value = ""; toast("Cidade salva", "ok"); }
  catch (err) { if (err.message !== "offline") toast(err.message, "bad"); }
});
$("wx-del").onclick = async () => {
  buzz(8);
  try { const r = await send("weather.set_place", { place: null }); wxSet(r.d); toast("Cidade removida", "ok"); }
  catch (err) { if (err.message !== "offline") toast(err.message, "bad"); }
};

const HOME_DEF = {
  phone: [["now", "L"], ["weather", "P"], ["tasks", "L"], ["pcquick", "P"]].map(([id, size]) => ({ id, size })),
  tablet: [["cpu", "L"], ["net", "L"], ["now", "G"], ["tasks", "A"], ["mem", "A"], ["work", "L"], ["games", "L"], ["procs", "L"], ["notif", "L"], ["quick", "L"], ["weather", "L"]].map(([id, size]) => ({ id, size })),
};
const szFix = (id, z) => { const ok = HOME_W[id].sizes; return ok.includes(z) ? z : [...SZ_FALL[SZ[z] ? z : HOME_W[id].def]].find((x) => ok.includes(x)); };
const homeMode = () => (wideMQ.matches ? "tablet" : matchMedia("(orientation: landscape)").matches ? "land" : "port");
const homeDevOf = (mode) => (mode === "tablet" ? "tablet" : "phone");     // html(z, dev) dos widgets só conhece celular/tablet
const homeDef = (mode) => HG.fromOrder(HOME_DEF[homeDevOf(mode)], mode).list;

// layout salvo (store "home"): v3 = {land,port,tablet: [{id,size,page,c,r}]} (posição por widget, por orientação).
// v2 (antigo) = {phone, tablet} só com a ordem: a posição sai da distribuição antiga (HG.fromOrder), nada se perde; só vira v3 no 1º ajuste.
// v1: celular = widgets altos ("A"); tablet: Grande → "G", Pequeno → "P".
function homeLayout(mode) {
  const raw = store.get("home", null), v = raw && typeof raw === "object" ? raw.v : 0;
  const arr = v === 3 ? raw[mode] : v === 1 || v === 2 ? raw[homeDevOf(mode)] : null;
  if (!Array.isArray(arr)) return homeDef(mode);
  const seen = new Set(), out = [];
  for (const it of arr) {                       // item desconhecido, repetido ou torto: ignora
    const id = it && typeof it === "object" ? it.id : null;
    if (typeof id !== "string" || !Object.hasOwn(HOME_W, id) || seen.has(id)) continue;
    const z = v === 1 ? (mode === "tablet" ? (it.size === "L" ? "G" : "P") : "A") : SZ[it.size] ? it.size : HOME_W[id].def;
    seen.add(id); out.push({ id, size: szFix(id, z), page: it.page, c: it.c, r: it.r });
  }
  if (arr.length && !out.length) return homeDef(mode);
  const st = HG.settle(out, mode);
  return st.over.length ? homeDef(mode) : st.list;
}
function homeSave(mode, list) {
  const cur = { v: 3 }, strip = (l) => l.map((w) => ({ id: w.id, size: w.size, page: w.page, c: w.c, r: w.r }));
  for (const m of HG.MODES) cur[m] = strip(m === mode ? list : homeLayout(m));
  store.set("home", cur);
}
let homeList = [], homeCur = "phone", homePk = null;
const ed = { on: false, mode: "land", drag: null, press: null, sup: 0 };   // modo edição do Início (gestos mais abaixo)
const homePg = () => { const o = store.get("homepg", {}); return o && typeof o === "object" ? o : {}; };
function homeBuild() {
  const root = $("home"), mode = homeMode(), dev = (homeCur = homeDevOf(mode)), cell = ({ id, size }, st = "") => `<div class="card hw z-${size} sk" data-w="${id}" data-z="${size}"${st ? ` style="${st}"` : ""}>
    <div class="hw-sk" aria-hidden="true"><i></i><i></i><i></i></div><div class="hw-b">${HOME_W[id].html(size, dev)}</div></div>`;
  const place = (w) => `grid-column:${w.c} / span ${SZ[w.size][0]};grid-row:${w.r} / span ${SZ[w.size][1]}`;
  if (ed.on && ed.mode !== mode) ed.on = false;   // girou o aparelho: sai da edição
  homeList = homeLayout(mode); homePk = null;
  const paged = mode !== "port" && homeList.length > 0;
  $("t-inicio").classList.toggle("paged", paged); pcPlace();
  if (!homeList.length) { root.className = "home port"; root.innerHTML = '<div class="card hw" style="grid-column:1 / -1"><div class="hw-na">Nenhum widget na tela.</div></div>'; }
  else if (!paged) { root.className = "home port"; root.innerHTML = homeList.map((w) => cell(w, place(w))).join(""); }
  else {
    const [C, R] = HG.GRID[mode], used = HG.pagesUsed(homeList), pages = Math.max(1, used) + (ed.on && used < HOME_PAGES ? 1 : 0);   // editando: uma página vazia no fim para soltar
    homePk = { pages };
    root.className = "home pager " + mode;
    root.innerHTML = Array.from({ length: pages }, (_, p) => `<div class="hpage" style="--c:${C};--r:${R}">${homeList.filter((w) => w.page === p).map((w) => cell(w, place(w))).join("")}</div>`).join("");
    const want = Math.min(pages - 1, Math.max(0, +homePg()[mode] || 0));
    root.scrollLeft = want * root.clientWidth;
    requestAnimationFrame(() => { root.scrollLeft = want * root.clientWidth; });
  }
  root.classList.toggle("editing", ed.on); $("t-inicio").classList.toggle("editing", ed.on);
  $("home-edit").textContent = ed.on ? "OK" : "Editar"; $("home-edit").classList.toggle("primary", ed.on); $("home-add").classList.toggle("hidden", !ed.on);
  if (ed.on) edDecor();
  if (hwRO) { hwRO.disconnect(); root.querySelectorAll(".hw[data-w]").forEach((e) => hwRO.observe(e)); }
  homeDots(paged && homePk.pages > 1 ? homePk.pages : 0, paged ? Math.min((homePk?.pages || 1) - 1, Math.max(0, +homePg()[mode] || 0)) : 0);
  lookApply();
  homeUpd();
}
function homeDots(n, cur) {
  homeFxPg = cur;
  const d = $("home-dots"); d.classList.toggle("hidden", !n);
  d.classList.toggle("named", !!prefs.pgbar); $("t-inicio").classList.toggle("pgbar", !!(prefs.pgbar && n > 1));
  d.innerHTML = Array.from({ length: n }, (_, i) => `<button data-pg="${i}" aria-label="${esc(pgName(i))}, página ${i + 1} de ${n}"${i === cur ? ' aria-current="true"' : ""}>${prefs.pgbar ? `<span>${esc(pgName(i))}</span>` : "<i></i>"}</button>`).join("");
}
var homeFxPg = -1; let homeScrollT = 0;
function fxPage(i) {   // Líquido: a página do Início que acabou de assentar respira (fade + escala 0,985 → 1)
  if (!fxOn() || fxStill()) return;
  const pg = $("home").querySelectorAll(".hpage")[i]; if (!pg) return;
  pg.classList.remove("fx-pg"); void pg.offsetWidth; pg.classList.add("fx-pg"); clearTimeout(pg._fx); pg._fx = setTimeout(() => pg.classList.remove("fx-pg"), 320);
}
$("home").addEventListener("scroll", () => {
  if (!homePk) return;
  clearTimeout(homeScrollT);
  homeScrollT = setTimeout(() => {
    const root = $("home"), i = Math.max(0, Math.min(homePk.pages - 1, Math.round(root.scrollLeft / Math.max(1, root.clientWidth))));
    for (const b of $("home-dots").children) { if (+b.dataset.pg === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }
    if (homeFxPg !== i) { if (homeFxPg >= 0) fxPage(i); homeFxPg = i; }
    store.set("homepg", { ...homePg(), [homeMode()]: i });
  }, 90);
}, { passive: true });
$("home-dots").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pg]"); if (!b) return; buzz(8);
  const root = $("home"); root.scrollTo({ left: +b.dataset.pg * root.clientWidth, behavior: REDUCED ? "auto" : "smooth" });
});
matchMedia("(orientation: landscape)").addEventListener("change", () => { if (vis("inicio")) homeBuild(); });
// funcionalidade do servidor de que cada widget depende: sem ela neste PC o widget fica no lugar, com "indisponível neste PC"
const HOME_NEEDS = { claude: "claude", quota: "claude", battery: "battery", agenda: "agenda", agendalist: "agenda", calendar: "agenda", reminders: "reminders", timer: "timers", stopwatch: "timers", focushist: "pomo", now: "media", work: "work", today: "work", games: "library", notif: "notif", trello: "trello", monday: "monday", pomo: "pomo", dota: "dota", lyrics: "personal", frame: "personal", wol: "wol" };
// Início em páginas (deitado/tablet): nos tamanhos A e G as listas ocupam a altura que sobra e mostram quantos itens couberem
// (só dados que já existem; o que não cabe fica escondido com .fx e volta quando a altura cresce).
const HW_FIT = "[data-fit], [data-clip]";
function hwFit(el) {
  if (!el.closest(".pager")) return;
  for (const t of el.querySelectorAll("[data-lc]")) {   // texto longo: tantas linhas quantas cabem na altura que sobra (nada de linha cortada pela metade)
    const c = t.parentElement; t.style.webkitLineClamp = "1";
    const others = [...c.children].filter((x) => x !== t && x.offsetHeight).reduce((a, x) => a + x.offsetHeight, 0), gap = parseFloat(getComputedStyle(c).rowGap) || 0;
    const lh = parseFloat(getComputedStyle(t).lineHeight) || 16, room = c.clientHeight - others - gap * (c.children.length - 1);
    t.style.webkitLineClamp = String(Math.max(1, Math.min(6, Math.floor(room / lh))));
  }
  for (const c of el.querySelectorAll("[data-trw]")) trwFit(c);
  for (const c of el.querySelectorAll("[data-calfit]")) trwFit(c, "cal");
  for (const c of el.querySelectorAll(HW_FIT)) {
    const kids = [...c.children]; kids.forEach((k) => k.classList.remove("fx"));
    if (kids.length < 2) continue;
    const lim = c.clientHeight + 1;
    for (let i = 1; i < kids.length; i++) if (kids[i].offsetTop + kids[i].offsetHeight > lim) { for (let j = i; j < kids.length; j++) kids[j].classList.add("fx"); break; }
  }
}
const hwRO = typeof ResizeObserver === "function" ? new ResizeObserver((es) => es.forEach((e) => { hwFit(e.target); const w = e.target.dataset.w; const z = e.target.dataset.z; if ((z === "P" && (w === "work" || w === "games")) || (z === "L" && w === "work")) homeUpd(w); })) : null;   // gráfico do P: a altura vem do espaço que sobrou
function homeUpd(only) {
  if (!vis("inicio")) return;
  if (!only || only === "pomo") homeStrip();
  if (!only || only === "agenda") agStrip();
  const feats = welcome.features;   // ainda não chegou = não se sabe: segue o esqueleto de carregamento
  for (const el of $("home").querySelectorAll(".hw[data-w]")) {
    const id = el.dataset.w; if (only && only !== id) continue;
    const need = HOME_NEEDS[id], na = !!(need && feats && !feats[need]);
    el.classList.toggle("na", na);
    if (na) { el.dataset.na = `${HOME_W[id].name}: indisponível neste PC`; el.classList.remove("sk"); continue; }
    const w = HOME_W[id], ok = w.ready();
    el.classList.toggle("sk", !ok);
    if (ok) { w.upd(el, homeCur); hwFit(el); }
  }
}
// dados que não chegam sozinhos: busca só o que o layout usa, com o Início visível, e tenta de novo em 5 s se falhar
async function homeFetch() {
  if (!vis("inicio") || homeData.busy || !ws || ws.readyState !== 1) return;
  const ids = new Set(homeList.map((w) => w.id)), now = Date.now(), f = welcome.features || {};
  homeData.busy = true;
  try {
    if ((ids.has("work") || ids.has("today")) && f.work && now - homeData.t.work > 20000) {
      homeData.t.work = now;
      try { [homeData.work, homeData.week] = await Promise.all([send("work.get"), send("work.week", { offset: 0 })]); homeUpd("work"); homeUpd("today"); }
      catch { homeData.t.work = now - 15000; }
    }
    if (ids.has("games") && f.library && now - homeData.t.hist > 60000) {
      homeData.t.hist = now;
      try { homeData.hist = await send("games.history"); homeUpd("games"); } catch { homeData.t.hist = now - 55000; }
    }
  } finally { homeData.busy = false; }
}


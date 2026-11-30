"use strict";
function bindSwitch(id, key, onChange) {
  const sw = $(id); sw.classList.toggle("on", !!prefs[key]);
  sw.onclick = () => { prefs[key] = !prefs[key]; store.set(key, prefs[key]); sw.classList.toggle("on", prefs[key]); onChange && onChange(); };
}
/* TF:begin */
// ---- Tempo e foco: funções puras (sem DOM; testes: node tests/test_timewidgets.js)
const TF_CITIES = [["São Paulo", "America/Sao_Paulo"], ["Manaus", "America/Manaus"], ["Lisboa", "Europe/Lisbon"], ["Londres", "Europe/London"], ["Paris", "Europe/Paris"], ["Berlim", "Europe/Berlin"], ["Madri", "Europe/Madrid"], ["Roma", "Europe/Rome"], ["Moscou", "Europe/Moscow"], ["Istambul", "Europe/Istanbul"], ["Dubai", "Asia/Dubai"], ["Mumbai", "Asia/Kolkata"], ["Bangkok", "Asia/Bangkok"], ["Xangai", "Asia/Shanghai"], ["Seul", "Asia/Seoul"], ["Tóquio", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"], ["Auckland", "Pacific/Auckland"], ["Honolulu", "Pacific/Honolulu"], ["Los Angeles", "America/Los_Angeles"], ["Denver", "America/Denver"], ["Chicago", "America/Chicago"], ["Nova York", "America/New_York"], ["Toronto", "America/Toronto"], ["Cidade do México", "America/Mexico_City"], ["Bogotá", "America/Bogota"], ["Buenos Aires", "America/Argentina/Buenos_Aires"], ["Santiago", "America/Santiago"], ["Cairo", "Africa/Cairo"], ["Joanesburgo", "Africa/Johannesburg"]];
const tfPad = (n) => String(n).padStart(2, "0");
function tfTzOk(tz) { try { new Intl.DateTimeFormat("pt-BR", { timeZone: tz }); return typeof tz === "string" && tz.length <= 60; } catch { return false; } }
// hora de um fuso (Intl) e a diferença de dia em relação ao dia do aparelho: {hm, day -1|0|1, date}
function tfClock(ms, tz) {
  const f = (z) => { const o = {}; for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: z, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms))) o[p.type] = p.type === "literal" ? p.value : +p.value; return o; };
  const a = f(tz), b = new Date(ms), mine = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()), theirs = Date.UTC(a.year, a.month - 1, a.day);
  const dd = Math.round((theirs - mine) / 86400000);
  return { hm: tfPad(a.hour) + ":" + tfPad(a.minute), day: dd < 0 ? -1 : dd > 0 ? 1 : 0 };
}
// progresso do dia, semana (segunda a domingo), mês e ano, em fração 0..1, pelo relógio e calendário do aparelho
function tfProgress(ms) {
  const n = new Date(ms), y = n.getFullYear(), m = n.getMonth(), d = n.getDate(), dow = (n.getDay() + 6) % 7;
  const fr = (a, b) => Math.max(0, Math.min(1, (ms - a.getTime()) / (b.getTime() - a.getTime())));
  return { day: fr(new Date(y, m, d), new Date(y, m, d + 1)), week: fr(new Date(y, m, d - dow), new Date(y, m, d - dow + 7)), month: fr(new Date(y, m, 1), new Date(y, m + 1, 1)), year: fr(new Date(y, 0, 1), new Date(y + 1, 0, 1)) };
}
// contagem regressiva até o INÍCIO do dia "AAAA-MM-DD" (hora local do aparelho); null se a data não for válida
function tfCountdown(ms, iso) {
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); if (!mt) return null;
  const y = +mt[1], mo = +mt[2] - 1, d = +mt[3], t = new Date(y, mo, d);
  if (t.getFullYear() !== y || t.getMonth() !== mo || t.getDate() !== d) return null;
  const n = new Date(ms), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()), days = Math.round((t - today) / 86400000), left = t.getTime() - ms;
  const s = Math.max(0, Math.floor(left / 1000));
  return { days, past: days < 0, today: days === 0, dd: Math.floor(s / 86400), hh: Math.floor(s / 3600) % 24, mm: Math.floor(s / 60) % 60 };
}
// hora "naiva" ("AAAA-MM-DDTHH:MM") -> segundos de um relógio UTC fictício (só serve para diferenças)
function tfNaive(s) { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ""); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 1000 : null; }
// o Open-Meteo dá a hora no fuso da cidade sem informar o fuso: deslocamento = hora da leitura (múltiplo de 15 min) menos o instante real da busca
function tfPlaceNow(curTime, updatedAt, nowS) {
  const c = tfNaive(curTime); if (c == null || !Number.isFinite(updatedAt)) return null;
  const off = Math.ceil((c - updatedAt) / 900) * 900;
  return nowS + off;
}
const tfHm = (s) => { s = Math.max(0, Math.round(s / 60)); return s >= 60 ? Math.floor(s / 60) + " h " + tfPad(s % 60) + " min" : s + " min"; };
// sol: {state: before|day|after, left_s (para o próximo evento), frac (0..1 do dia de sol)}; sem nascer/pôr = null
function tfSun(rise, set, placeNow) {
  const r = tfNaive(rise), s = tfNaive(set); if (r == null || s == null || placeNow == null || s <= r) return null;
  if (placeNow < r) return { state: "before", left_s: r - placeNow, frac: 0 };
  if (placeNow >= s) return { state: "after", left_s: 0, frac: 1 };
  return { state: "day", left_s: s - placeNow, frac: (placeNow - r) / (s - r) };
}
const TF_UV = [[3, "Baixo"], [6, "Moderado"], [8, "Alto"], [11, "Muito alto"], [Infinity, "Extremo"]];
const tfUv = (v) => (Number.isFinite(v) ? (TF_UV.find((x) => v < x[0]) || [])[1] : null);
const TF_AQI_TONE = { "Boa": "var(--success, #30D158)", "Razoável": "#A7D640", "Moderada": "var(--warning, #FF9F0A)", "Ruim": "#FF6B3D", "Muito ruim": "var(--alert, #ff5a4f)", "Extremo": "#B5179E" };
// lua: caminho da parte iluminada (círculo r=40 em 100x100) e se espelha (minguante, ou hemisfério sul)
function tfMoon(phase, south) {
  const k = Math.cos(2 * Math.PI * phase), rx = (40 * Math.abs(k)).toFixed(1);
  return { d: `M50 10A40 40 0 0 1 50 90A${rx} 40 0 0 ${k > 0 ? 0 : 1} 50 10Z`, flip: (phase > 0.5) !== !!south };
}
const tfClk = (s, tenth) => { s = Math.max(0, s); const t = Math.floor(s * 10) / 10, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = Math.floor(t % 60); return (h ? h + ":" + tfPad(m) : tfPad(m)) + ":" + tfPad(sec) + (tenth ? "," + Math.floor((t * 10) % 10) : ""); };
/* TF:end */

// ---- Tempo e foco: widgets do Início (timer e cronômetro vêm do servidor: o mesmo valor em todos os aparelhos, como o Pomodoro)
const tm = { d: null, off: 0 };
function tmSet(d) {
  if (!d || typeof d !== "object" || !d.timer || !d.sw) return;
  tm.d = d; tm.off = d.server_now - Date.now() / 1000; homeUpd("timer"); homeUpd("stopwatch");
}
const tmNow = () => Date.now() / 1000 + tm.off;
const tmRem = () => { const t = tm.d.timer; return t.state === "running" ? Math.max(0, t.ends_at - tmNow()) : t.state === "idle" ? 0 : t.remaining_s; };
const swEl = () => { const s = tm.d.sw; return s.running ? s.acc_s + Math.max(0, tmNow() - s.started_at) : s.acc_s; };
function tmCall(a, p) { return send(a, p).then(tmSet).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); }); }
function tmDone(m) {
  try { snd("note"); } catch {}
  if (prefs.vib && navigator.vibrate) try { navigator.vibrate([200, 100, 200, 100, 200]); } catch {}
  undoToast(`Timer de ${Math.round((m.total_s || 0) / 60)} min acabou`, () => {}, "OK", null, 15000);
}
const tfWc = () => { const v = store.get("wclocks", []); return Array.isArray(v) ? v.filter((c) => c && typeof c.n === "string" && tfTzOk(c.tz)).slice(0, 6) : []; };
const tfCd = () => { const v = store.get("cdown", null); return v && typeof v.name === "string" && tfCountdown(Date.now(), v.date) ? v : null; };
const tfEmpty = (msg) => `<div class="tf-emp">${esc(msg)}</div>`;
const tfDayTxt = (d) => (d < 0 ? "Ontem" : d > 0 ? "Amanhã" : "Hoje");
const tfBar = (f, c) => `<div class="hbar"><i style="width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%;--c:${c || "var(--accent-fill, var(--p))"}"></i></div>`;
const tfBtn = (attr, label, cls = "", dis = false) => `<button class="btn tf-bt ${cls}" ${attr}${dis ? " disabled" : ""}>${label}</button>`;
const tfWday = (iso) => "DSTQQSS"[new Date(iso + "T12:00:00").getDay()];

Object.assign(HOME_W, {
  worldclock: {
    name: "Relógios mundiais", icon: "globe", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Mundo</span><span></span></div><div class="pq tf-b tf-wc" data-clip data-k="b"></div>`; },
    ready: () => true,
    upd(el) {
      const z = el.dataset.z, wc = tfWc(), now = Date.now(), n = { P: 2, A: 4, L: 4, G: 6 }[z];
      if (!wc.length) return setHtml(hk(el, "b"), tfEmpty("Escolha cidades em Ajustes › Início e widgets › Tempo e foco"));
      const r = wc.slice(0, n).map((c) => { const k = tfClock(now, c.tz); return `<div class="tf-r${z === "L" ? " col" : ""}"><span class="tf-n">${esc(c.n)}</span><b class="tf-t">${k.hm}</b><span class="tf-d">${tfDayTxt(k.day)}</span></div>`; }).join("");
      setHtml(hk(el, "b"), `<div class="tf-rows tf-${z}">${r}</div>`);
    },
  },
  progress: {
    name: "Progresso do tempo", icon: "clock", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Progresso</span><span></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => true,
    upd(el) {
      const z = el.dataset.z, p = tfProgress(Date.now()), L = [["Dia", p.day], ["Semana", p.week], ["Mês", p.month], ["Ano", p.year]], pc = (f) => Math.floor(f * 100);
      if (z === "P") return setHtml(hk(el, "b"), `<div class="hmain"><b>${pc(p.day)}%</b><span>do dia</span></div>${tfBar(p.day)}<div class="hsub1">Semana ${pc(p.week)}% · Mês ${pc(p.month)}%</div>`);
      if (z === "G") return setHtml(hk(el, "b"), `<div class="tf-rings">${L.map(([n, f]) => `<div class="tf-ring">${ringSvg(pc(f), "--accent", pc(f) + "%", "", n + " " + pc(f) + "%")}<span>${n}</span></div>`).join("")}</div>`);
      setHtml(hk(el, "b"), `<div class="tf-prog tf-${z}">${L.map(([n, f]) => `<div class="tf-pr"><span>${n}</span><b>${pc(f)}%</b>${tfBar(f)}</div>`).join("")}</div>`);
    },
  },
  countdown: {
    name: "Contagem regressiva", icon: "flag", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Contagem</span><span></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => true,
    upd(el) {
      const z = el.dataset.z, c = tfCd();
      if (!c) return setHtml(hk(el, "b"), tfEmpty("Defina o nome e a data em Ajustes › Início e widgets › Tempo e foco"));
      const k = tfCountdown(Date.now(), c.date), word = k.today ? "É hoje!" : k.past ? (-k.days === 1 ? "dia atrás" : "dias atrás") : k.days === 1 ? "dia" : "dias";
      const big = k.today ? "Hoje" : Math.abs(k.days), dt = new Date(c.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
      const hm = !k.past && !k.today && z !== "P" ? `<div class="hsub1">${k.dd} d ${k.hh} h ${tfPad(k.mm)} min</div>` : "";
      setHtml(hk(el, "b"), `<div class="hmain tf-cd"><b>${big}</b>${k.today ? "" : `<span>${word}</span>`}</div><div class="tf-cdn">${esc(c.name)}</div>${z === "P" ? "" : `<div class="hsub1">${esc(dt)}</div>`}${z === "G" || z === "L" ? hm : ""}`);
    },
  },
  timer: {
    name: "Timer rápido", icon: "hourglass", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Timer</span><span data-k="st"></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => !!tm.d,
    upd(el) {
      const z = el.dataset.z, t = tm.d.timer, rem = tmRem(), chips = [5, 10, 15, 25].map((m) => tfBtn(`data-tm="start" data-min="${m}"`, m + " min")).join("");
      setText(hk(el, "st"), { running: "rodando", paused: "pausado", done: "acabou", idle: "" }[t.state]);
      const box = hk(el, "b");
      if (t.state === "idle") return setHtml(box, `<div class="tf-chips tf-${z}">${chips}</div>`);
      const main = t.state === "running" ? tfBtn('data-tm="pause"', ic("pause") + "<span>Pausar</span>", "primary") : t.state === "paused" ? tfBtn('data-tm="resume"', ic("play") + "<span>Continuar</span>", "primary") : "";
      const sig = z + "|" + t.state;   // só refaz o HTML quando a estrutura muda: a cada segundo mexe só no texto e na barra (um toque nunca cai num botão recriado)
      if (box._sig !== sig || !box.querySelector("[data-tf-rem]")) {
        box._sig = sig; box._h = null;
        box.innerHTML = `<div class="hmain tf-big"><b role="timer" data-tf-rem></b></div>${z === "P" ? "" : tfBar(1)}<div class="tf-btns">${main}${tfBtn('data-tm="reset"', t.state === "done" ? "Zerar" : ic("rotate-ccw") + "<span>Zerar</span>")}</div>`;
      }
      setText(box.querySelector("[data-tf-rem]"), tfClk(Math.ceil(rem - 0.001), false));
      const bi = box.querySelector(".hbar > i"); if (bi) bi.style.width = (t.total_s ? Math.max(0, Math.min(1, rem / t.total_s)) * 100 : 0).toFixed(1) + "%";
    },
  },
  stopwatch: {
    name: "Cronômetro", icon: "timer", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Cronômetro</span><span data-k="st"></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => !!tm.d,
    upd(el) {
      const z = el.dataset.z, s = tm.d.sw, e = swEl(), laps = [...s.laps].reverse(), nl = { P: 0, A: 2, L: 1, G: 6 }[z];
      setText(hk(el, "st"), s.laps.length ? s.laps.length + " volta" + (s.laps.length === 1 ? "" : "s") : "");
      let box = hk(el, "b"), tx = box.querySelector("[data-tf-sw]");
      const btns = tfBtn('data-sw="toggle"', s.running ? ic("pause") + "<span>Pausar</span>" : ic("play") + `<span>${e > 0 ? "Continuar" : "Iniciar"}</span>`, "primary") + (z === "P" ? "" : tfBtn('data-sw="lap"', "Volta", "", !s.running)) + tfBtn('data-sw="reset" aria-label="Zerar"', z === "P" ? ic("rotate-ccw") : "Zerar", "", !s.running && e <= 0);
      const lp = laps.slice(0, nl).map((l) => `<div class="tf-lap"><span>Volta ${l.n}</span><b>${tfClk(l.split_s, true)}</b><span>${tfClk(l.total_s, true)}</span></div>`).join("");
      const sig = z + "|" + btns + "|" + lp;
      if (!tx || box._sig !== sig) { box._sig = sig; box.innerHTML = `<div class="hmain tf-big"><b data-tf-sw role="timer"></b></div><div class="tf-btns">${btns}</div>${lp ? `<div class="tf-laps" data-clip>${lp}</div>` : ""}`; tx = box.querySelector("[data-tf-sw]"); }
      setText(tx, tfClk(e, true));
    },
  },
  focushist: {
    name: "Histórico de foco", icon: "circle-dot", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Foco por dia</span><span data-k="st"></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => !!(pm.d && pm.d.days),
    upd(el) {
      const z = el.dataset.z, all = pm.d.days, n = { P: 7, A: 7, L: 14, G: 14 }[z], ds = all.slice(-n), mx = Math.max(1, ...ds.map((x) => x.n)), today = ds[ds.length - 1].n, total = all.reduce((a, x) => a + x.n, 0), wk = all.slice(-7).reduce((a, x) => a + x.n, 0);
      const bars = `<div class="tf-hist">${ds.map((x, i) => `<div class="tf-hc${i === ds.length - 1 ? " now" : ""}" title="${x.d}: ${x.n}"><i style="height:${Math.max(x.n ? 8 : 3, Math.round((x.n / mx) * 100))}%"></i><em>${n <= 7 ? tfWday(x.d) : ""}</em></div>`).join("")}</div>`;
      setText(hk(el, "st"), z === "P" ? "" : `${wk} em 7 dias`);
      const pl = (v) => `${v} pomodoro${v === 1 ? "" : "s"}`;
      if (z === "G") { const best = all.reduce((a, x) => (x.n > a.n ? x : a), all[0]); return setHtml(hk(el, "b"), `<div class="tf-hg"><div class="tf-hs"><div class="hmain"><b>${today}</b><span>hoje</span></div><div class="hsub1">Semana: ${wk}</div><div class="hsub1">Média: ${(total / all.length).toFixed(1).replace(".", ",")} por dia</div><div class="hsub1">Melhor: ${best.n ? best.n + " em " + best.d.slice(8) + "/" + best.d.slice(5, 7) : "sem dado"}</div></div>${bars}</div>`); }
      if (z === "L") return setHtml(hk(el, "b"), `<div class="tf-hl"><div class="hmain"><b>${today}</b><span>hoje</span></div>${bars}</div>`);
      setHtml(hk(el, "b"), `<div class="hmain"><b>${today}</b><span>${z === "P" ? "hoje" : pl(today).replace(/^\d+ /, "") + " hoje"}</span></div>${bars}`);
    },
  },
  sunmoon: {
    name: "Sol e lua", icon: "sunrise", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Sol e lua</span><span data-k="st"></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => !!(wx.d && wx.d.place),
    upd(el) {
      const z = el.dataset.z, d = wx.d, day = d.daily && d.daily[0];
      if (!day || !day.sunrise) return setHtml(hk(el, "b"), tfEmpty(d.pending ? "Buscando a previsão…" : "Sem dado de sol e lua"));
      const pn = d.current ? tfPlaceNow(d.current.time, d.updated_at, Date.now() / 1000) : null, sun = tfSun(day.sunrise, day.sunset, pn), mo = d.moon;
      setText(hk(el, "st"), z === "P" ? "" : d.place.name);
      const hmS = (s) => (s ? s.slice(11, 16) : "–"), left = !sun ? "sem dado" : sun.state === "day" ? tfHm(sun.left_s) + " de luz" : sun.state === "before" ? "nasce em " + tfHm(sun.left_s) : "sol já se pôs";
      const uvN = d.current && Number.isFinite(d.current.uv) ? d.current.uv : null, uvM = Number.isFinite(day.uv) ? day.uv : null;
      const uv = uvN == null && uvM == null ? "UV sem dado" : `UV ${uvN == null ? "–" : uvN.toFixed(0)}${uvM == null ? "" : " · máx " + uvM.toFixed(0)}${tfUv(uvM != null ? uvM : uvN) ? " (" + tfUv(uvM != null ? uvM : uvN).toLowerCase() + ")" : ""}`;
      let moon = "";
      if (mo && Number.isFinite(mo.phase)) { const g = tfMoon(mo.phase, mo.south); moon = `<svg class="tf-moon" viewBox="0 0 100 100" role="img" aria-label="${esc(mo.name)}, ${mo.illum}% iluminada"><circle cx="50" cy="50" r="40" class="tf-mo-d"/><path d="${g.d}" class="tf-mo-l"${g.flip ? ' transform="translate(100 0) scale(-1 1)"' : ""}/></svg>`; }
      const mt = mo ? `${esc(mo.name)} · ${mo.illum}%` : "Lua sem dado", arc = sun ? tfBar(sun.frac, "var(--warning, #FF9F0A)") : "";
      if (z === "P") return setHtml(hk(el, "b"), `<div class="hmain"><b>${hmS(day.sunset)}</b><span>pôr do sol</span></div><div class="hsub1">↑ ${hmS(day.sunrise)}</div>${arc}<div class="hsub1">${esc(mt)}</div>`);
      const sunBlock = `<div class="tf-sun"><div class="tf-sr"><span>${ic("sunrise")}${hmS(day.sunrise)}</span><span>${ic("sunset")}${hmS(day.sunset)}</span></div>${arc}<div class="hsub1">${esc(left)}</div><div class="hsub1">${esc(uv)}</div></div>`;
      const moonBlock = `<div class="tf-mn">${moon}<div class="hsub1">${esc(mt)}</div></div>`;
      setHtml(hk(el, "b"), z === "A" ? sunBlock + moonBlock : `<div class="tf-2c">${sunBlock}${moonBlock}</div>`);
    },
  },
  air: {
    name: "Qualidade do ar", icon: "wind", sizes: "PALG", def: "A",
    html(z) { return `<div class="hw-t"><span>Qualidade do ar</span><span data-k="st"></span></div><div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => !!(wx.d && wx.d.place),
    upd(el) {
      const z = el.dataset.z, d = wx.d, a = d.air;
      if (!a) return setHtml(hk(el, "b"), tfEmpty(d.pending ? "Buscando…" : "Sem dado de qualidade do ar"));
      const old = d.stale || (Date.now() / 1000 - (a.at || 0) > 7200);
      setText(hk(el, "st"), old && a.at ? "às " + new Date(a.at * 1000).toTimeString().slice(0, 5) : z === "P" ? "" : d.place.name);
      const tone = TF_AQI_TONE[a.band] || "var(--text)", num = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10).replace(".", ",") : "–");
      const main = `<div class="hmain" style="--tone:${tone}"><b class="tf-aqi">${Number.isFinite(a.aqi) ? Math.round(a.aqi) : "–"}</b><span>${esc(a.band || "sem faixa")}</span></div>`;
      const cell = (n, v) => `<div class="tf-pol"><span>${n}</span><b>${num(v)}</b></div>`, grid = `<div class="tf-pols">${cell("PM2,5", a.pm25)}${cell("PM10", a.pm10)}${cell("O₃", a.o3)}${cell("NO₂", a.no2)}</div>`;
      if (z === "P") return setHtml(hk(el, "b"), `${main}<div class="hsub1">PM2,5 ${num(a.pm25)} µg/m³</div>`);
      const foot = `<div class="hsub1 tf-foot">AQI europeu · µg/m³</div>`;
      setHtml(hk(el, "b"), z === "L" ? `<div class="tf-2c">${main}${grid}</div>` : main + grid + (z === "G" ? foot : ""));
    },
  },
});
$("home").addEventListener("click", (e) => {
  if ($("home").classList.contains("editing")) return;
  const b = e.target.closest("[data-tm],[data-sw]"); if (!b || b.disabled || !tm.d) return;
  buzz();
  if (b.dataset.tm) { const a = b.dataset.tm; return tmCall("timers.timer_" + a, a === "start" ? { minutes: +b.dataset.min } : {}); }
  const s = tm.d.sw, a = b.dataset.sw;
  tmCall("timers.sw_" + (a === "toggle" ? (s.running ? "pause" : "start") : a));
});
// cronômetro com décimos: só enquanto está rodando e o Início está à vista
setInterval(() => { if (tm.d && tm.d.sw.running && !document.hidden && vis("inicio")) homeUpd("stopwatch"); }, 100);

// ---- Ajustes › Início e widgets › Tempo e foco (relógios mundiais, contagem regressiva, calendário só com o mês)
function tfSetRender() {
  const wc = tfWc(), used = new Set(wc.map((c) => c.tz));
  $("tf-wc-list").innerHTML = wc.length ? wc.map((c, i) => `<div class="set"><label>${esc(c.n)}<small>${esc(c.tz)}</small></label><button class="btn sm" data-tf-del="${i}">Remover</button></div>`).join("") : '<div class="set"><label>Nenhuma cidade<small>Escolha uma abaixo (até 6)</small></label></div>';
  $("tf-city").innerHTML = TF_CITIES.filter((c) => !used.has(c[1])).map((c) => `<option value="${esc(c[1])}">${esc(c[0])}</option>`).join("");
  $("tf-add").disabled = wc.length >= 6 || !$("tf-city").value;
}
function tfCdRender() { const cd = tfCd(); $("tf-cd-name").value = cd ? cd.name : ""; $("tf-cd-date").value = cd ? cd.date : ""; }
$("tf-add").onclick = () => {
  const o = $("tf-city").selectedOptions[0], wc = tfWc(); if (!o || wc.length >= 6) return;
  buzz(6); store.set("wclocks", [...wc, { n: o.textContent, tz: o.value }]); tfSetRender(); homeUpd("worldclock"); stVals();
};
$("tf-wc-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tf-del]"); if (!b) return;
  buzz(6); store.set("wclocks", tfWc().filter((_, i) => i !== +b.dataset.tfDel)); tfSetRender(); homeUpd("worldclock"); stVals();
});
$("tf-cd-save").onclick = () => {
  const name = $("tf-cd-name").value.trim().slice(0, 30), date = $("tf-cd-date").value;
  if (!name) return toast("Dê um nome à contagem", "bad");
  if (!tfCountdown(Date.now(), date)) return toast("Escolha uma data", "bad");
  buzz(6); store.set("cdown", { name, date }); homeUpd("countdown"); toast("Contagem salva", "ok");
};
$("tf-cd-clear").onclick = () => { buzz(6); store.del("cdown"); tfCdRender(); homeUpd("countdown"); };
bindSwitch("sw-calonly", "calOnly", () => { try { homeBuild(); } catch {} });
tfSetRender(); tfCdRender();

// ---- Encerrar processo (só com "Permitir encerrar programas" ligado no painel do PC; o servidor recusa o resto e nunca mexe em processo do sistema)
const pkOn = () => !!(typeof welcome === "object" && welcome && welcome.proc_kill);
const pkAttr = (p) => (pkOn() && Number.isInteger(p.pid) ? `data-pk="${p.pid}" data-pn="${esc(p.name)}" role="button" tabindex="0"` : "");
const pkx = { pid: 0, name: "", armed: "", t: 0 };
function pkClose() { clearTimeout(pkx.t); pkx.armed = ""; $("pksheet").classList.add("hidden"); }
function pkPaint() {
  const one = $("pk-one"), all = $("pk-all");
  one.textContent = pkx.armed === "one" ? "Toque de novo para encerrar" : "Encerrar esta"; one.classList.toggle("armed", pkx.armed === "one");
  all.textContent = pkx.armed === "all" ? "Toque de novo para encerrar todas" : "Encerrar todas";  all.classList.toggle("armed", pkx.armed === "all");
}
function pkOpen(pid, name) {
  pkx.pid = pid; pkx.name = name; pkx.armed = ""; $("pk-name").textContent = name; pkPaint(); $("pksheet").classList.remove("hidden"); $("pk-one").focus({ preventScroll: true });
}
async function pkGo(kind) {
  if (pkx.armed !== kind) { pkx.armed = kind; buzz(8); pkPaint(); clearTimeout(pkx.t); pkx.t = setTimeout(() => { pkx.armed = ""; pkPaint(); }, 4000); return; }   // 2 toques: o 1º só arma
  const pid = pkx.pid, name = pkx.name; pkClose(); buzz(14);
  try { const r = await send("proc.kill", { pid, name, all: kind === "all" }); toast(r.killed === 1 ? "Programa encerrado" : r.killed + " processos encerrados", "ok"); }
  catch (e) { if (e.message !== "offline") toast(e.message, "bad"); }
}
$("pk-one").onclick = () => pkGo("one"); $("pk-all").onclick = () => pkGo("all"); $("pk-x").onclick = pkClose;
$("pksheet").addEventListener("click", (e) => { if (e.target === $("pksheet")) pkClose(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("pksheet").classList.contains("hidden")) pkClose(); });
document.addEventListener("click", (e) => {
  const r = e.target.closest("[data-pk]"); if (!r || !pkOn() || $("home").classList.contains("editing")) return;
  pkOpen(+r.dataset.pk, r.dataset.pn);
});

// ---- Páginas do Início: nomes, visão geral (segurar nos pontinhos) e volta à primeira página depois de X min parado
const pgNames = () => { const v = store.get("pgnames", []); return Array.isArray(v) ? v : []; };
const pgName = (i) => (typeof pgNames()[i] === "string" && pgNames()[i].trim() ? pgNames()[i].trim() : "Página " + (i + 1));
function pgGo(i) { const root = $("home"); root.scrollTo({ left: i * root.clientWidth, behavior: REDUCED ? "auto" : "smooth" }); }
function pgOvOpen() {
  if (!homePk || homePk.pages < 2 || ed.on) return;
  const cur = Math.max(0, Math.min(homePk.pages - 1, Math.round($("home").scrollLeft / Math.max(1, $("home").clientWidth))));
  $("pgov-list").innerHTML = Array.from({ length: homePk.pages }, (_, p) => {
    const ws = homeList.filter((w) => w.page === p).map((w) => HOME_W[w.id].name);
    return `<button class="pgov-p${p === cur ? " cur" : ""}" data-pg="${p}"><b>${esc(pgName(p))}</b><span>${ws.length ? esc(ws.join(" · ")) : "Vazia"}</span></button>`;
  }).join("");
  $("pgov").classList.remove("hidden"); $("pgov-list").children[cur].focus({ preventScroll: true });
}
const pgOvClose = () => $("pgov").classList.add("hidden");
$("pgov-x").onclick = pgOvClose;
$("pgov").addEventListener("click", (e) => { const b = e.target.closest("[data-pg]"); if (b) { buzz(8); pgGo(+b.dataset.pg); } if (b || e.target === $("pgov")) pgOvClose(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("pgov").classList.contains("hidden")) pgOvClose(); });
const pgHold = { t: 0, fired: false };
$("home-dots").addEventListener("pointerdown", (e) => { if (!e.target.closest("[data-pg]")) return; pgHold.fired = false; clearTimeout(pgHold.t); pgHold.t = setTimeout(() => { pgHold.fired = true; buzz(14); pgOvOpen(); }, 500); });
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) $("home-dots").addEventListener(ev, () => clearTimeout(pgHold.t));
$("home-dots").addEventListener("click", (e) => { if (pgHold.fired) { e.stopImmediatePropagation(); pgHold.fired = false; } }, true);   // o toque longo já abriu a visão geral
$("home-dots").addEventListener("contextmenu", (e) => e.preventDefault());
let pgBack = 0;
setInterval(() => {   // parado há X min: volta ao Início, primeira página (nunca com a tela de espera ligada ou editando)
  if (!prefs.pgidle || idleOn || ed.on || document.hidden || Date.now() - idleT < prefs.pgidle * 60000 || Date.now() - pgBack < prefs.pgidle * 60000) return;
  if (vis("inicio") && !(homePk && $("home").scrollLeft > 4)) return;   // já está na primeira página do Início
  pgBack = Date.now();
  if (!vis("inicio")) showView("inicio", true);
  if (homePk) { $("home").scrollTo({ left: 0, behavior: "auto" }); store.set("homepg", { ...homePg(), [homeMode()]: 0 }); }
}, 5000);
bindSwitch("sw-pgbar", "pgbar", () => { if (vis("inicio")) homeBuild(); });
for (let i = 0; i < 3; i++) {
  const el = $("pgn-" + i); el.value = pgNames()[i] || "";
  el.onchange = () => { store.set("pgnames", [0, 1, 2].map((k) => (k === i ? el.value.trim().slice(0, 20) : pgNames()[k] || ""))); if (vis("inicio")) homeBuild(); };
}
$("pg-idle").value = String(prefs.pgidle); $("pg-idle").onchange = () => { prefs.pgidle = +$("pg-idle").value; store.set("pgidle", prefs.pgidle); };
// ---- Troca de tela pelo programa em foco (desligada por padrão): aviso de 3 s com Ficar / Ir agora; nunca troca se mexeu nos últimos 10 s
const SW_QUIET_MS = 10000;
const swc = { t: 0, n: 0, idx: -1 };
function swHide() { clearInterval(swc.t); swc.t = 0; $("sw-chip").classList.add("hidden"); }
function swNow() { const i = swc.idx; swHide(); prefs.deckPage = i; store.set(pk("deckPage"), i); showView("deck"); }
function swOffer(idx, name) {
  if (!prefs.appSw || vis("deck") || idleOn || deckEdit || Date.now() - idleT < SW_QUIET_MS) return;   // mexeu há pouco: nada de oferta
  swHide(); swc.idx = idx; swc.n = 3;
  const paint = () => { $("sw-txt").textContent = `Trocando para ${name} em ${swc.n}…`; }; paint();
  $("sw-chip").classList.remove("hidden"); swc.at = Date.now();
  swc.t = setInterval(() => {
    if (--swc.n <= 0) { swHide(); if (idleT > swc.at) return; swNow(); return; }   // mexeu (fora do aviso) enquanto contava: cancela e não troca
    paint();
  }, 1000);
}
$("sw-stay").onclick = swHide; $("sw-go").onclick = swNow;
bindSwitch("sw-appsw", "appSw", () => { lastApp = null; if (!prefs.appSw) swHide(); });
// Widget do Início: as <img> só são refeitas quando a assinatura muda; a cada segundo só os textos (data-w)
// Widget Dota (mesma estética da aba Dota: medalha com brilho, anel de vitória, bolinhas, partidas com faixa e barras dos heróis; só campos que a aba já recebe)
const DW = { P: { b: 48, r: 0, h: [64, 36], m: [56, 32], it: [24, 18] }, A: { b: 56, r: 68, h: [104, 58], m: [72, 40], it: [22, 16] }, L: { b: 48, r: 56, h: [104, 58], m: [72, 40], it: [22, 16] }, G: { b: 72, r: 80, h: [112, 63], m: [72, 40], it: [22, 16] } };
const dwRow = (cls, inner) => `<div class="dwr ${cls}">${inner}</div>`;
function dwBadge(mm, s) {
  if (!mm || !dId(mm.tier)) return "";
  const tone = DOTA_TONE[mm.tier] || "var(--accent-fill, var(--p))";
  return `<div class="dmb" style="--mc:${tone};--s:${s}px">${dImg("rank", mm.tier, "", mm.medal, s, s, "dbadge")}${dId(mm.stars) ? dImg("star", mm.stars, "", "", s, s, "dstars") : ""}</div>`;
}
const dwToday = (t) => (t ? `<div class="dkpi"><span class="dlab">Hoje</span><b class="dthin"><span class="dwin">${t.wins}V</span> – <span class="dloss">${t.losses}D</span></b></div>` : "");
function dwMedal(l, z) {   // imagem da medalha + estrelas, nome e posição
  const mm = l?.mmr; if (!mm) return "";
  const lb = nn(mm.leaderboard) ? `<span class="dlb">posição #${dNum(mm.leaderboard)}</span>` : "";
  return dwRow("dwmed", `${dwBadge(mm, DW[z].b)}<div class="dmt"><span class="dlab">Medalha</span><b class="dthin ${mm.medal ? "" : "dim"}">${esc(mm.medal || "Sem medalha")}</b>${lb}</div>`);
}
function dwRing(l, z, dots) {   // % de vitória (recorde total) em anel + V-D de hoje
  const r = l?.record, tot = r && nn(r.win) && nn(r.lose) ? r.win + r.lose : 0, s = DW[z].r, today = dwToday(l?.today);
  if (!tot) return today ? dwRow("dwsum", today) : "";
  const wr = r.win / tot, C = (2 * Math.PI * 42).toFixed(1);
  const side = dots ? `<div class="dkpis">${today}${dwDots(l)}</div>` : today;
  return dwRow("dwsum", `<div class="dring" style="--rs:${s}px" role="img" aria-label="${(wr * 100).toFixed(1).replace(".", ",")}% de vitórias no total"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" class="dr-t"/><circle cx="50" cy="50" r="42" class="dr-f ${wr >= 0.5 ? "w" : "l"}" style="stroke-dasharray:${C};stroke-dashoffset:${(C * (1 - wr)).toFixed(1)}" transform="rotate(-90 50 50)"/></svg><div><b>${Math.round(wr * 100)}%</b><small>${dNum(r.win)}V·${dNum(r.lose)}D</small></div></div>${side}`);
}
function dwDots(l) {
  const rec = (l?.recent || []).slice(0, 10); if (!rec.length) return "";
  return `<div class="ddots" role="img" aria-label="Últimas ${rec.length} partidas">${rec.map((m) => `<i class="${m.win === true ? "w" : m.win === false ? "l" : ""}"></i>`).join("")}</div>`;
}
function dwMatch(m, z, items) {   // retrato do herói, V/D + KDA colorido, "há 2 h", faixa verde/vermelha
  const s = DW[z].m, img = dId(m.hero_id) ? dImg("hero", m.hero_id, "portrait", m.hero, s[0], s[1]) : '<span class="dsp"></span>';
  const its = items && m.items ? `<div class="dits" aria-label="Itens finais">${m.items.map((x) => (x ? dImg("item", x.id, "", x.name, DW[z].it[0], DW[z].it[1]) : `<span class="dimg empty" style="width:${DW[z].it[0]}px;height:${DW[z].it[1]}px"></span>`)).join("")}</div>` : "";
  return `<div class="dmatch ${dResult(m.win)}">${img}<div class="dmx"><div class="dm1"><b>${esc(m.hero || "Herói")}</b><span class="dtime">${nn(m.ended_at) ? `<span data-ago="${m.ended_at}">${esc(dAgoTxt(m.ended_at))}</span>` : ""}</span></div><div class="dm2">${nn(m.win) ? `<b class="${m.win ? "dwin" : "dloss"}">${m.win ? "V" : "D"}</b>` : ""}${dKdaHtml(m)}</div></div>${its}</div>`;
}
function dwTop(l, n) {
  return (l?.top_heroes || []).slice(0, n).map((m) => `<div class="dtop">${dId(m.hero_id) ? dImg("hero", m.hero_id, "portrait", m.hero, 44, 25) : '<span class="dsp"></span>'}<div class="dmx"><div class="dm1"><b>${esc(m.hero || "Herói")}</b>${nn(m.winrate) ? `<span class="dtime ${m.winrate >= 0.5 ? "dwin" : "dloss"}">${dPct(m.winrate)}</span>` : ""}</div>${dBar(m.winrate)}</div></div>`).join("");
}
const dwCol = (...p) => `<div class="dwc" data-clip>${p.filter(Boolean).join("")}</div>`;
function dwMenu(d, z) {
  const l = d.lobby, rec = (l?.recent || []).filter((m) => dId(m.hero_id) || m.hero);
  if (!l || (!l.mmr && !l.today && !l.record && !rec.length)) return `<div class="hw-na">${esc(d.phase === "offline" ? d.reason || "Dota fechado" : "Sem dados do lobby ainda")}</div>`;
  const off = d.phase === "offline" ? `<div class="dst">${esc(d.reason || "Dota fechado")}</div>` : "";
  if (z === "P") return dwCol(dwRow("dwmed", `${dwBadge(l.mmr, DW.P.b)}${dwToday(l.today) || `<div class="dmt"><b class="dthin">${esc(l.mmr?.medal || "–")}</b></div>`}`), l.mmr?.medal && l.today ? `<div class="dst dwcap">${esc(l.mmr.medal)}</div>` : "", dwDots(l), off);
  const left = z === "L" ? [dwMedal(l, z), dwRing(l, z, true)] : [dwMedal(l, z), dwRing(l, z), dwDots(l)];
  if (z === "A") return dwCol(...left, off);
  if (z === "L") return `<div class="dwb cols">${dwCol(...left, off)}${rec[0] ? dwCol(`<span class="dlab">Última partida</span>`, dwMatch(rec[0], "L", true)) : ""}</div>`;
  const top = dwTop(l, 3);
  return `<div class="dwb cols">${dwCol(...left, top ? '<span class="dlab">Mais jogados</span>' : "", top, off)}${rec.length ? dwCol('<span class="dlab">Últimas partidas</span>', ...rec.slice(0, 3).map((m) => dwMatch(m, "G", true))) : ""}</div>`;
}
const DW_KV = [["gold", "Ouro"], ["gx", "GPM / XPM"], ["lh", "LH / DN"], ["level", "Nível"]];
function dwLive(d, z) {
  const L = d.live, l = d.lobby, h = d.hero, n = L.next_item, s = DW[z].h;
  const has = { gold: nn(L.gold), gx: nn(L.gpm) || nn(L.xpm), lh: nn(L.last_hits) || nn(L.denies), level: nn(L.level) };
  const hero = dwRow("dwhero", `${dImg("hero", h?.hero_id, "portrait", h?.hero, s[0], s[1])}<div class="dmt">${nn(L.clock_s) ? '<b class="dthin" data-w="clock"></b>' : ""}${dKda(L) ? '<span class="dkda" data-w="kda"></span>' : ""}</div>`);
  const kv = DW_KV.filter(([k]) => has[k]).map(([k, t]) => `<div class="dwk"><span class="dlab">${t}</span><b data-w="${k}"></b></div>`).join("");
  const nx = n ? dwRow("dwnx", `${dImg("item", n.item_id, "", n.item, 36, 27)}<div class="dmt"><b>${esc(n.item)}</b><span class="dst" data-w="miss"></span></div>`) : "";
  const goldP = has.gold ? `<div class="dwk dwg"><span class="dlab">Ouro</span><b data-w="gold"></b></div>` : "";
  if (z === "P") return dwCol(hero, goldP);
  if (z === "A") return dwCol(hero, kv, nx);
  if (z === "L") return `<div class="dwb cols">${dwCol(hero, nx)}${dwCol(kv)}</div>`;
  return `<div class="dwb cols">${dwCol(hero, nx)}${dwCol(kv, dwToday(l?.today), dwMedal(l, "A"))}</div>`;
}
function dwOther(d, z) {   // escolha de herói, pré-jogo e fim de partida
  const h = d.hero, l = d.lobby, post = d.phase === "postgame", r = d.result || {}, id = post && nn(r.hero_id) ? r.hero_id : h?.hero_id, s = DW[z === "P" ? "P" : "A"].h;
  const dur = post && nn(r.duration_s) ? `<span class="dst">${esc(humanDur(r.duration_s))}</span>` : "";
  const main = dwRow("dwhero", `${dImg("hero", id, "portrait", h?.hero, s[0], s[1], post ? dResult(r.win) : "")}<div class="dmt">${post ? `<b class="dthin">${dWin(r.win, "Vitória", "Derrota", "Fim")}</b>${dKdaHtml(r)}${dur}` : `<b class="dthin dwnm">${esc(h?.hero || "Escolhendo…")}</b>`}</div>`);
  if (z === "P" || z === "A" || !l) return dwCol(main, z === "A" ? dwToday(l?.today) : "");
  return `<div class="dwb cols">${dwCol(main)}${dwCol(dwToday(l.today), dwMedal(l, "A"), z === "G" ? dwDots(l) : "")}</div>`;
}
function dotaWidgetPlan(d, z) {
  const L = d.live, l = d.lobby, h = d.hero;
  const live = d.phase === "game" && L;
  const sig = JSON.stringify([live ? "g" : d.phase, z, d.reason, h?.hero_id, h?.hero, live && [L.next_item?.item_id, nn(L.clock_s), !!dKda(L), L.gold != null, L.gpm != null, L.last_hits != null, L.level != null], d.result, l?.mmr, l?.today, l?.record, l?.top_heroes, (l?.recent || []).slice(0, 10), dota.k]);
  const html = live ? dwLive(d, z) : d.phase === "draft" || d.phase === "pregame" || d.phase === "postgame" ? dwOther(d, z) : dwMenu(d, z);
  return { sig, html: html.startsWith('<div class="dwb') ? html : `<div class="dwb">${html}</div>` };
}
function dotaWidgetTick(b, d) {
  for (const el of b.querySelectorAll("[data-ago]")) setText(el, dAgoTxt(Number(el.dataset.ago)));
  const L = d.live; if (d.phase !== "game" || !L) return;
  const q = (k) => b.querySelector(`[data-w="${k}"]`);
  if (nn(L.clock_s)) setText(q("clock"), dClock(L.clock_s + dAge()));
  setHtml(q("kda"), dKdaHtml(L));
  setText(q("gold"), nn(L.gold) ? dNum(L.gold) : "");
  setText(q("gx"), `${L.gpm ?? "–"} / ${L.xpm ?? "–"}`); setText(q("lh"), `${L.last_hits ?? "–"} / ${L.denies ?? "–"}`); setText(q("level"), nn(L.level) ? String(L.level) : "");
  const m = L.next_item?.missing_gold;
  setText(q("miss"), nn(m) && m > 0 ? "falta " + dNum(m) : "");
}
Object.assign(HOME_W, {
  dota: {
    name: "Dota", icon: "dota", sizes: "PALG", def: "A",
    html: () => '<div class="hw-t"><span class="dwt"><svg class="dwi" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-dota"/></svg>Dota</span><span data-k="ph"></span></div><div class="hdota" data-k="body"></div>',
    ready: () => !!dota.d,
    upd(el) {
      const d = dota.d, p = dotaWidgetPlan(d, el.dataset.z), b = hk(el, "body");
      setText(hk(el, "ph"), DOTA_PH[d.phase] || "");
      if (b._sig !== p.sig) { b.innerHTML = p.html; b._sig = p.sig; }
      dotaWidgetTick(b, d);
    },
  },
});

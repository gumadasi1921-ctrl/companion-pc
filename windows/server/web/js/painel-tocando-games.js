"use strict";
// ---------------------------------------------------------------- Painel
const hist = { cpu: [], ram: [], gpu: [], down: [], up: [], ping: [] };
const HIST_N = 60;
function pushHist(k, v) { const a = hist[k]; a.push(+v || 0); if (a.length > HIST_N) a.shift(); }
function drawSpark(id, series, max) {
  const c = $(id); if (!c || !c.offsetParent) return;
  const dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement);
  const top = max || Math.max(1, ...series.flatMap((s) => s.data));
  for (const { data, color, fill } of series) {
    if (data.length < 2) continue;
    const col = css.getPropertyValue(color).trim() || color, step = w / (HIST_N - 1), x0 = w - (data.length - 1) * step;
    g.beginPath();
    data.forEach((v, i) => { const x = x0 + i * step, y = h - 1 - (Math.min(v, top) / top) * (h - 3); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.strokeStyle = col; g.lineWidth = 1.5; g.lineJoin = "miter"; g.stroke();
    if (fill) { g.lineTo(w, h); g.lineTo(x0, h); g.closePath(); g.globalAlpha = 0.15; g.fillStyle = col; g.fill(); g.globalAlpha = 1; }
  }
}
function renderStats() {
  const s = state.stats; if (!s) return;
  pushHist("cpu", s.cpu); pushHist("ram", s.ram_pct); pushHist("gpu", s.gpu?.util); pushHist("down", s.net_down); pushHist("up", s.net_up);
  if (s.ping && s.ping.ok && Number.isFinite(s.ping.ms)) pushHist("ping", s.ping.ms); else hist.ping.length = 0;   // sem internet: o gráfico do ping recomeça (nunca um zero inventado)
  if (vis("dash")) drawSparks();
  $("clock").textContent = $("clock2").textContent = s.time.slice(0, 5);
  $("cpu").textContent = Math.round(s.cpu) + "%"; setBar("cpu-bar", s.cpu);
  const sen = s.sensors;
  $("cpu-mhz").textContent = [sen?.cpu_temp != null ? Math.round(sen.cpu_temp) + "°C" : "", s.cpu_mhz ? (s.cpu_mhz / 1000).toFixed(2) + " GHz" : ""].filter(Boolean).join(" · ");
  $("fans").innerHTML = (sen?.fans || []).slice(0, 4).map((f) => `<div class="row"><span>${esc(f.name)}</span><span>${f.rpm} RPM</span></div>`).join("");
  $("al-cpu-note").classList.toggle("hidden", !!sen);
  checkAlerts(s);
  renderMicTimer(s); deckFollow(s);
  $("ram").textContent = Math.round(s.ram_pct) + "%"; setBar("ram-bar", s.ram_pct);
  $("ram-txt").textContent = `${fmtBytes(s.ram_used)} / ${fmtBytes(s.ram_total)}`;
  const g = s.gpu;
  $("gpu-card").classList.toggle("hidden", !g);
  if (g) {
    $("gpu").textContent = Math.round(g.util) + "%"; setBar("gpu-bar", g.util);
    $("gpu-temp").textContent = Math.round(g.temp) + "°C";
    $("gpu-sub").textContent = [g.name, g.power != null ? Math.round(g.power) + " W" : "", g.fan != null ? `fan ${Math.round(g.fan)}%` : "",
      `${fmtBytes(g.mem_used)} / ${fmtBytes(g.mem_total)}`].filter(Boolean).join(" · ");
  }
  $("net-down").textContent = fmtBytes(s.net_down, true); $("net-up").textContent = fmtBytes(s.net_up, true);
  $("net-ping").textContent = !s.ping ? "–" : s.ping.ok ? s.ping.ms + " ms" : "sem internet";
  $("net-ping").style.color = s.ping && !s.ping.ok ? "var(--alert)" : "";
  netAlert(s.ping);
  const f = s.fps?.fps != null ? s.fps : null;
  $("fps-chip").classList.toggle("hidden", !f); if (f) $("fps-chip").textContent = f.fps + " FPS";
  $("g-fps").classList.toggle("hidden", !f);
  if (f) { $("g-fps-n").textContent = f.fps; $("g-fps-low").textContent = f.low ? `1% baixo: ${f.low}` : ""; }
  const ferr = s.fps?.error;
  $("g-fps-hint").classList.toggle("hidden", !ferr || !s.app_game);
  if (ferr) $("g-fps-hint").textContent = ferr === "perm" ? "Para ver o FPS, o PC precisa liberar o PresentMon uma vez (veja o README)." : "Para ver o FPS, instale o PresentMon Console no PC.";
  $("window").textContent = s.window || "Área de trabalho";
  $("procs").innerHTML = (s.procs || []).map((p) => `<div class="row" ${pkAttr(p)}><span>${gic(p.icon)}${esc(p.name)}</span><span>${p.cpu.toFixed(1)}% · ${fmtBytes(p.mem)}</span></div>`).join("");
  hydrateIcons($("procs"));
  $("disks").innerHTML = (s.disks || []).map((d) => `<div class="row"><span>${esc(d.name)}</span><span>${fmtBytes(d.used)} / ${fmtBytes(d.total)}</span></div>
    <div class="bar ${d.pct >= 90 ? "bad" : d.pct >= 75 ? "warn" : ""}" style="margin:0 0 8px"><i style="width:${d.pct}%"></i></div>`).join("");
  const up = s.uptime_s, d = Math.floor(up / 86400);
  $("uptime").textContent = (d ? d + "d " : "") + humanDur(up % 86400);
  $("bat-row").classList.toggle("hidden", !s.battery);
  if (s.battery) $("bat").textContent = `${Math.round(s.battery.pct)}%${s.battery.plugged ? " · na tomada" : ""}`;
}

function drawSparks() {
  drawSpark("sp-cpu", [{ data: hist.cpu, color: "--p", fill: true }], 100);
  drawSpark("sp-ram", [{ data: hist.ram, color: "--p", fill: true }], 100);
  drawSpark("sp-gpu", [{ data: hist.gpu, color: "--p", fill: true }], 100);
  drawSpark("sp-net", [{ data: hist.down, color: "--p", fill: true }, { data: hist.up, color: "--p3" }]);
}
addEventListener("resize", () => vis("dash") && drawSparks());

// ---------------------------------------------------------------- Tocando
const ICON_PLAY = '<path d="M8 5v14l11-7z"/>', ICON_PAUSE = '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>';
let volDragging = false, seekPreview = null;
function mediaPos() {
  const m = state.now?.media; if (!m) return 0;
  let pos = m.pos; if (m.status === "playing") pos += (performance.now() - state.nowT) / 1000;
  return m.dur ? Math.min(pos, m.dur) : pos;
}
// Brilho na cor da capa: cor média (mais peso para as saturadas) de uma miniatura 8×8 da própria capa; sem capa, sem brilho; nada sai do aparelho
const artC = new Map();
function artGlow(el, url) {
  if (!el) return;
  const paint = (c) => { if (el._gu !== url) return; if (c) el.style.setProperty("--cov", c); else el.style.removeProperty("--cov"); el.classList.toggle("glow", !!c); };
  el._gu = url || "";
  if (!url) return paint("");
  if (artC.has(url)) return paint(artC.get(url));
  const im = new Image();
  im.onload = () => {
    let c = "";
    try {
      const cv = document.createElement("canvas"); cv.width = cv.height = 8; const x = cv.getContext("2d"); x.drawImage(im, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), k = 0.05 + (mx - mn) / (mx || 1); r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; w += k; }
      if (w) c = `rgb(${Math.round(r / w)}, ${Math.round(g / w)}, ${Math.round(b / w)})`;
    } catch { c = ""; }
    if (artC.size > 20) artC.delete(artC.keys().next().value);
    artC.set(url, c); paint(c);
  };
  im.onerror = () => paint(""); im.src = url;
}
function renderNow() {
  const n = state.now || {}, m = n.media;
  if (m) {
    $("m-title").textContent = m.title || "(sem título)";
    $("m-artist").textContent = [m.artist, m.album].filter(Boolean).join(" · ");
    $("m-app").textContent = m.app || "";
    $("play-ico").innerHTML = m.status === "playing" ? ICON_PAUSE : ICON_PLAY;
    $("b-prev").disabled = !m.can_prev; $("b-next").disabled = !m.can_next;
  } else {
    $("m-title").textContent = "Nada tocando"; $("m-artist").textContent = "Abra uma música ou vídeo no PC"; $("m-app").textContent = "";
    $("play-ico").innerHTML = ICON_PLAY; $("b-prev").disabled = $("b-next").disabled = false;
  }
  const art = m?.art && state.art[m.art];
  $("art").style.backgroundImage = art ? `url(${art})` : ""; artGlow($("art"), art);
  $("art").firstElementChild.style.display = art ? "none" : "";
  const v = n.volume;
  $("vol").disabled = !v;
  if (v && !volDragging) { $("vol").value = v.level; $("vol-val").textContent = v.muted ? "mudo" : v.level + "%"; }
  if (!v) $("vol-val").textContent = "";
  $("vol-ico").style.opacity = v?.muted ? 0.4 : 1;
  tickProgress(); homeUpd("now"); homeUpd("lyrics");
}
function tickProgress() {
  const m = state.now?.media;
  const pos = seekPreview ?? mediaPos(), dur = m?.dur || 0;
  $("prog-i").style.width = dur ? (pos / dur) * 100 + "%" : "0";
  $("m-pos").textContent = fmtTime(pos); $("m-dur").textContent = fmtTime(dur);
}
$("b-play").onclick = () => act("media.play_pause");
$("b-prev").onclick = () => act("media.prev");
$("b-next").onclick = () => act("media.next");
$("b-mute").onclick = () => (welcome.features?.volume ? act("media.mute") : act("key.press", { keys: "vol_mute" }));
const volInput = $("vol");
let volT = 0;
volInput.addEventListener("input", () => {
  volDragging = true; $("vol-val").textContent = volInput.value + "%";
  const now = performance.now(); if (now - volT > 80) { volT = now; send("volume.set", { level: +volInput.value }, false).catch(() => {}); }
});
volInput.addEventListener("change", () => { send("volume.set", { level: +volInput.value }, false).catch(() => {}); setTimeout(() => (volDragging = false), 600); });
// arrastar na barra de progresso = pular para o ponto
(() => {
  const el = $("prog");
  const at = (e) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (state.now?.media?.dur || 0); };
  el.addEventListener("pointerdown", (e) => { if (!state.now?.media?.can_seek) return; el.setPointerCapture(e.pointerId); seekPreview = at(e); tickProgress(); });
  el.addEventListener("pointermove", (e) => { if (seekPreview !== null) { seekPreview = at(e); tickProgress(); } });
  el.addEventListener("pointerup", (e) => {
    if (seekPreview === null) return;
    const delta = at(e) - mediaPos(); seekPreview = null;
    act("media.seek", { delta });
  });
  el.addEventListener("pointercancel", () => { seekPreview = null; });
})();

// ---------------------------------------------------------------- Games
const STORE_COLORS = { Steam: "#66c0f4", Epic: "#dcdcdc", Riot: "#eb5757", GOG: "#aa82ff", EA: "#f07850", Ubisoft: "#58a6ff" };
function renderGames() {
  const d = state.games; if (!d) return;
  const g = d.game, since = (performance.now() - state.gamesT) / 1000;
  const art = g?.art && state.gameart[g.art];
  $("g-art").style.backgroundImage = art ? `url(${art})` : "";
  $("g-art").classList.toggle("hidden", !art);
  if (g) {
    setHtml($("g-head"), `<span class="chip">${esc(g.store)}</span><span class="playing">jogando</span><div class="gname">${gic(g.icon)}${esc(g.name)}</div>`);
    hydrateIcons($("g-head"));
    $("g-time").textContent = humanDur(g.elapsed + since);
    $("g-extra").textContent = [`Hoje: ${humanDur(g.today_s + since)}`, g.total_h ? `Total: ${Math.round(g.total_h)} h` : ""].filter(Boolean).join(" · ");
  } else {
    setHtml($("g-head"), `<div class="gname">Nenhum jogo aberto</div>`);
    $("g-time").textContent = "";
    $("g-extra").textContent = d.today_s ? `Hoje: ${humanDur(d.today_s)} jogando` : "Steam, Epic, GOG, Riot, EA, Ubisoft";
  }
  homeUpd("today"); homeUpd("games");
  const r = d.recent || [];
  setHtml($("g-recent"), r.length ? r.map((x) => `<div class="row"><span>${gic(x.icon)}${esc(x.name)}</span><span>${humanDur(x.dur)} · ${humanAgo(x.ago + since)}</span></div>`).join("")
    : '<div class="empty">Nenhuma sessão ainda</div>');
  hydrateIcons($("g-recent"));
}


"use strict";
// ---------------------------------------------------------------- celular parado: passa as telas / relógio
prefs.dock = store.get("dock", 2);                 // minutos sem tocar
prefs.idleMode = store.get("idleMode", "cycle");   // cycle | clock | off
const IDLE_SLIDE_MS = 15000;
let idleT = Date.now(), idleOn = false, docked = false, dockMoveT = 0, idleI = 0, idleStepT = 0, idleFrom = null;
function idleList() {
  if (prefs.idleMode === "clock") return ["clock"];
  const playing = state.now?.media;
  const list = wideMQ.matches ? ["dash", playing ? "media" : null] : ["dash", "games", playing ? "media" : null];
  return [...list.filter(Boolean), "clock"];
}
function idleStart() {
  if (idleOn || prefs.idleMode === "off" || !$("login").classList.contains("hidden") || !state.stats) return;
  if (document.querySelector(".overlay:not(.hidden)")) return;   // diálogo aberto
  idleOn = true; idleFrom = prefs.tab; idleI = -1; $("kbd").blur(); idleStep();
}
function idleStep() {
  const list = idleList();
  idleI = (idleI + 1) % list.length; idleStepT = Date.now();
  const v = list[idleI];
  docked = v === "clock";
  $("dock").classList.toggle("hidden", !docked);
  $("idle-catch").classList.toggle("hidden", docked);
  if (docked) renderDock(); else showView(v, true);
}
function idleStop() {
  if (!idleOn) return;
  idleOn = docked = false; idleT = Date.now();
  $("dock").classList.add("hidden"); $("idle-catch").classList.add("hidden");
  showView(idleFrom || "dash", true);
}
function renderDock() {
  const s = state.stats; if (!s) return;
  const [h, m] = s.time.split(":");
  $("dk-h").textContent = h; $("dk-m").textContent = m;
  $("dk-date").textContent = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  $("dk-stats").textContent = [`CPU ${Math.round(s.cpu)}%`, `RAM ${Math.round(s.ram_pct)}%`,
    s.gpu ? `GPU ${Math.round(s.gpu.util)}% ${Math.round(s.gpu.temp)}°C` : ""].filter(Boolean).join("   ");
  const md = state.now?.media, g = state.games?.game;
  $("dk-media").textContent = md && md.status === "playing" ? `> ${md.title}${md.artist ? " / " + md.artist : ""}`
    : g ? `Jogando ${g.name}, ${humanDur(g.elapsed + (performance.now() - state.gamesT) / 1000)}${s.fps?.fps != null ? `, ${s.fps.fps} FPS` : ""}` : "";
  $("dk-extra").textContent = [s.mic?.muted ? "Microfone do PC no mudo" : "", s.timer ? `${s.timer.label} em ${fmtTime(s.timer.left)}` : ""].filter(Boolean).join("   ");
  // clima e linha de status (PC, conexão, bateria do mouse, cota do Claude): só o que existe agora; sem dado a parte some
  const c = wx.d && wx.d.place && wx.d.current;
  $("dk-wx").textContent = c && Number.isFinite(c.temp) ? [wxT(c.temp) + "C", c.text, wx.d.place.name, wx.d.stale && wx.d.updated_at ? "desde " + wxAt(wx.d) : ""].filter(Boolean).join(" · ") : "";
  const mouse = bat.d && Array.isArray(bat.d.items) ? bat.d.items.find((x) => x.kind === "mouse" && Number.isFinite(x.pct)) : null;
  const q = cld.d && cld.d.on && cld.d.quota_on && cld.d.quota && cld.d.quota.state === "ok" ? (cld.d.quota.windows || []).find((w) => w.pct != null) : null;
  $("dk-status").textContent = [PCL.active().name, ws && ws.readyState === 1 ? "conectado" : "sem conexão", mouse ? `mouse ${Math.round(mouse.pct)}%${mouse.charging ? " ⚡" : ""}` : "", q ? `Claude ${q.label} ${Math.round(q.pct)}%` : ""].filter(Boolean).join(" · ");
  if (Date.now() - dockMoveT > 60000) {   // desloca um pouco a cada minuto para não marcar a tela
    dockMoveT = Date.now();
    $("dk").style.transform = `translate(${(Math.random() * 4 - 2).toFixed(1)}vw, ${(Math.random() * 4 - 2).toFixed(1)}vh)`;
  }
}
["pointerdown", "keydown", "input"].forEach((ev) => addEventListener(ev, () => { idleT = Date.now(); }, true));
$("dock").onclick = $("idle-catch").onclick = idleStop;
$("dock-now").onclick = () => { buzz(8); setTimeout(idleStart, 150); };
$("dock-min").value = String(prefs.dock);
if (!$("dock-min").value) { prefs.dock = 2; $("dock-min").value = "2"; }
$("dock-min").onchange = () => { prefs.dock = +$("dock-min").value; store.set("dock", prefs.dock); idleT = Date.now(); };
$("idle-mode").value = prefs.idleMode;
$("idle-mode").onchange = () => { prefs.idleMode = $("idle-mode").value; store.set("idleMode", prefs.idleMode); idleT = Date.now(); };
setInterval(() => {
  if (idleOn) {
    if (docked) renderDock();
    if (Date.now() - idleStepT > IDLE_SLIDE_MS && idleList().length > 1) idleStep();
  } else if (prefs.idleMode !== "off" && !document.hidden && Date.now() - idleT > prefs.dock * 60000) idleStart();
}, 1000);

// ---------------------------------------------------------------- Mixer e saída de áudio
let mixData = null, mixBusy = false, mixDrag = null, mixT = 0;
async function pollMixer() {
  if (mixBusy || !ws || ws.readyState !== 1 || !welcome.features?.mixer || document.hidden) return;
  mixBusy = true; mixT = Date.now();
  try { mixData = await send("mixer.get"); renderMixer(); } catch {} finally { mixBusy = false; }
}
setInterval(() => { if ((vis("media") || vis("mix")) && Date.now() - mixT > (vis("mix") ? 450 : 4000)) pollMixer(); }, 250);
function renderMixer() {
  const d = mixData; if (!d) return;
  const cur = d.outputs.find((o) => o.default);
  $("out-name").textContent = cur ? cur.name : "–";
  if (!vis("mix")) return;
  $("outs").innerHTML = [...d.outputs].sort((a, b) => (b.default ? 1 : 0) - (a.default ? 1 : 0)).map((o) => `<button class="outrow${o.default ? " on" : ""}" data-id="${esc(o.id)}"><i></i><span>${esc(o.name)}</span></button>`).join("")
    || '<div class="empty">Nenhuma saída ativa</div>';
  $("mx-master").textContent = d.master ? (d.master.muted ? "PC: mudo" : `PC: ${d.master.level}%`) : "";
  const list = $("mx-list"), seen = new Set();
  list.querySelector(".empty")?.remove();
  for (const a of d.apps) {
    seen.add(a.key);
    let row = [...list.children].find((r) => r.dataset.key === a.key);
    if (!row) {
      row = document.createElement("div"); row.className = "mxrow"; row.dataset.key = a.key;
      row.innerHTML = '<span class="mxic"></span><div class="mxmid"><div class="mxname"></div><input type="range" min="0" max="100"><div class="peak"><i></i></div></div><span class="mxval"></span><button class="mxmute"></button>';
      list.appendChild(row); bindMixRow(row);
    }
    const mic = row.querySelector(".mxic");
    if (!mic.dataset.ic) mic.textContent = a.key === "_system" ? "#" : a.name.slice(0, 1).toUpperCase();   // letra: fallback e enquanto o ícone carrega
    if (a.icon) setAppIcon(mic, a.icon);
    row.querySelector(".mxname").textContent = a.name;
    if (mixDrag !== a.key) { row.querySelector("input").value = a.level; row.querySelector(".mxval").textContent = a.level + "%"; }
    const mb = row.querySelector(".mxmute"); setHtml(mb, ic(a.muted ? "volume-x" : "volume-2")); mb.setAttribute("aria-label", (a.muted ? "Ativar o som de " : "Silenciar ") + a.name);
    row.classList.toggle("muted", a.muted);
    row.querySelector(".peak i").style.setProperty("--pk", Math.min(100, Math.sqrt(a.peak) * 100) + "%");
  }
  [...list.children].forEach((r) => { if (r.dataset.key && !seen.has(r.dataset.key)) r.remove(); });
  if (!d.apps.length) list.innerHTML = '<div class="empty">Nenhum app tocando som agora.<br>Abra um app com som e ele aparece aqui.</div>';
}
function bindMixRow(row) {
  const key = row.dataset.key, inp = row.querySelector("input"); let t = 0;
  inp.addEventListener("input", () => {
    mixDrag = key; row.querySelector(".mxval").textContent = inp.value + "%";
    const now = performance.now(); if (now - t > 70) { t = now; send("mixer.set", { key, level: +inp.value }, false).catch(() => {}); }
  });
  inp.addEventListener("change", () => { send("mixer.set", { key, level: +inp.value }, false).catch(() => {}); setTimeout(() => { if (mixDrag === key) mixDrag = null; }, 900); });
  row.querySelector(".mxmute").onclick = () => { buzz(8); send("mixer.set", { key, muted: "toggle" }).then((d) => { if (d) { mixData = d; renderMixer(); } }).catch((e) => toast(e.message, "bad")); };
}
$("outs").onclick = (e) => {
  const b = e.target.closest(".outrow"); if (!b || b.classList.contains("on")) return;
  buzz(); act("audio.set_output", { id: b.dataset.id }).then((name) => { if (name) toast("Saída: " + name, "ok"); mixT = 0; pollMixer(); });
};
// Perfis de áudio (audio.profiles / profile_save / profile_apply / profile_delete)
let profData = null;
async function loadProfiles() {
  if (!welcome.features?.mixer) return;
  try { profData = await send("audio.profiles"); renderProfiles(); } catch {}
}
function renderProfiles() {
  const el = $("prof-list"); if (!el) return;
  el.innerHTML = (profData || []).map((p) => {
    const sub = [p.output, p.apps ? p.apps + " app" + (p.apps > 1 ? "s" : "") : "", p.mic ? "microfone" : ""].filter(Boolean).join(" · ");
    return `<div class="prof-row" data-id="${esc(p.id)}"><button class="outrow prof-ap"><span>${esc(p.name)}${sub ? `<small class="prof-sub">${esc(sub)}</small>` : ""}</span></button><button class="prof-x" aria-label="Apagar ${esc(p.name)}">×</button></div>`;
  }).join("") || '<div class="empty">Nenhum perfil salvo. Ajuste o áudio e toque em “Salvar o atual”.</div>';
}
$("prof-list").onclick = (e) => {
  const row = e.target.closest(".prof-row"); if (!row) return; const id = row.dataset.id, nm = (profData || []).find((p) => p.id === id)?.name || "";
  if (e.target.closest(".prof-x")) {
    if (!confirm(`Apagar o perfil "${nm}"?`)) return;
    act("audio.profile_delete", { id }).then((d) => { if (d) { profData = d; renderProfiles(); } }); return;
  }
  act("audio.profile_apply", { id }).then((r) => {
    if (!r) return; mixT = 0; pollMixer();
    toast(r.skipped.length ? "Aplicado. Pulado: " + r.skipped.join(", ") : "Perfil aplicado: " + nm, r.skipped.length ? "" : "ok");
  });
};
$("prof-save").onclick = () => {
  const n = $("prof-name").value.trim();
  act("audio.profile_save", { name: n }, "Perfil salvo").then((d) => { if (d) { profData = d; $("prof-name").value = ""; renderProfiles(); } });
};
$("out-chip").onclick = () => { buzz(); act("audio.cycle").then((name) => { if (name) toast("Saída: " + name, "ok"); mixT = 0; pollMixer(); }); };
// ---------------------------------------------------------------- Tela do PC
const scr = { on: false, busy: false, mon: 0, mons: 1, fast: store.get("scrFast", true), z: 1, tx: 0, ty: 0, iw: 0, ih: 0, fw: 0, fh: 0,
  sid: Math.random().toString(36).slice(2), timer: 0 };
const screenActive = () => vis("screen") && !docked && !document.hidden && ws && ws.readyState === 1 && welcome.host;
async function screenLoop() {
  if (scr.busy) return;
  clearTimeout(scr.timer);
  if (!screenActive()) { scr.on = false; return; }
  scr.on = true; scr.busy = true;
  const t0 = performance.now(), box = $("scr"), dpr = Math.min(devicePixelRatio || 1, 2);
  const want = Math.round(Math.min(scr.fast ? 1280 : 2560, box.clientWidth * dpr * Math.min(scr.z, 2.5) * (scr.fast ? 0.7 : 1.2)));
  try {
    const r = await send("screen.shot", { mon: scr.mon, w: Math.max(480, want), q: scr.fast ? 50 : 75, sid: scr.sid });
    scr.mons = r.mons; scr.mon = r.mon;
    $("scr-mon").textContent = `Monitor ${r.mon + 1}/${r.mons}`; $("scr-mon").classList.toggle("hidden", r.mons < 2);
    if (!r.same) $("scr-img").src = "data:image/jpeg;base64," + r.jpg;
    if (r.w !== scr.iw || r.h !== scr.ih) { scr.iw = r.w; scr.ih = r.h; layoutScreen(); }
    $("scr-msg").classList.add("hidden");
  } catch (e) {
    $("scr-msg").textContent = "Sem imagem: " + e.message; $("scr-msg").classList.remove("hidden");
  }
  scr.busy = false;
  scr.timer = setTimeout(screenLoop, Math.max(0, (scr.fast ? 90 : 350) - (performance.now() - t0)));
}
function layoutScreen() {
  const box = $("scr"), img = $("scr-img"); if (!scr.iw || !box.clientWidth) return;
  const bw = box.clientWidth, bh = box.clientHeight, k = Math.min(bw / scr.iw, bh / scr.ih);
  scr.fw = scr.iw * k; scr.fh = scr.ih * k;
  const mx = (scr.fw * (scr.z - 1)) / 2, my = (scr.fh * (scr.z - 1)) / 2;
  scr.tx = Math.max(-mx, Math.min(mx, scr.tx)); scr.ty = Math.max(-my, Math.min(my, scr.ty));
  Object.assign(img.style, { width: scr.fw + "px", height: scr.fh + "px", left: (bw - scr.fw) / 2 + "px", top: (bh - scr.fh) / 2 + "px",
    transform: `translate(${scr.tx}px, ${scr.ty}px) scale(${scr.z})` });
  $("scr-zoom").textContent = (Math.round(scr.z * 10) / 10) + "×";
}
addEventListener("resize", () => vis("screen") && layoutScreen());
function screenClick(cx, cy, button) {
  const r = $("scr-img").getBoundingClientRect(), x = (cx - r.left) / r.width, y = (cy - r.top) / r.height;
  if (!r.width || x < 0 || x > 1 || y < 0 || y > 1) return;
  buzz(button === "right" ? 30 : 10);
  const box = $("scr"), b = box.getBoundingClientRect(), rp = document.createElement("div");
  rp.className = "ripple" + (button === "right" ? " r" : ""); rp.style.left = cx - b.left + "px"; rp.style.top = cy - b.top + "px";
  box.appendChild(rp); setTimeout(() => rp.remove(), 500);
  send("screen.click", { mon: scr.mon, x, y, button }, false).catch(() => {});
  setTimeout(() => { if (scr.on && !scr.busy) screenLoop(); }, 120);  // mostra o resultado logo
}
(() => {
  const box = $("scr"), pts = new Map();
  let start = null, moved = false, lp = 0, longFired = false, pinch = null;
  box.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".scr-tools, .scr-scroll")) return;
    e.preventDefault(); box.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      start = { x: e.clientX, y: e.clientY, tx: scr.tx, ty: scr.ty }; moved = false; longFired = false;
      clearTimeout(lp); lp = setTimeout(() => { if (!moved && pts.size === 1) { longFired = true; screenClick(start.x, start.y, "right"); } }, 550);
    } else if (pts.size === 2) {
      clearTimeout(lp); moved = true;
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: scr.z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, tx: scr.tx, ty: scr.ty };
    }
  });
  box.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size >= 2 && pinch) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      scr.z = Math.max(1, Math.min(5, (pinch.z * d) / pinch.d));
      scr.tx = pinch.tx + ((a.x + b.x) / 2 - pinch.cx); scr.ty = pinch.ty + ((a.y + b.y) / 2 - pinch.cy);
      layoutScreen(); return;
    }
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) { moved = true; clearTimeout(lp); }
    if (moved && start && scr.z > 1) { scr.tx = start.tx + e.clientX - start.x; scr.ty = start.ty + e.clientY - start.y; layoutScreen(); }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    clearTimeout(lp);
    if (!pts.size) {
      if (!moved && !longFired && start && e.type === "pointerup") screenClick(start.x, start.y, "left");
      start = null; pinch = null;
    } else if (pts.size === 1) { pinch = null; const q = [...pts.values()][0]; start = { x: q.x, y: q.y, tx: scr.tx, ty: scr.ty }; moved = true; }
  };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  box.addEventListener("contextmenu", (e) => e.preventDefault());
  // faixa da direita: rolagem
  const sb = $("scr-scroll"); let sy = null, acc = 0;
  sb.addEventListener("pointerdown", (e) => { e.preventDefault(); sb.setPointerCapture(e.pointerId); sy = e.clientY; });
  sb.addEventListener("pointermove", (e) => {
    if (sy === null) return; acc += -(e.clientY - sy) * 8; sy = e.clientY;
    const n = Math.trunc(acc / 40) * 40; if (n) { acc -= n; send("mouse.scroll", { dy: n }, false).catch(() => {}); }
  });
  const sEnd = () => { sy = null; acc = 0; setTimeout(() => scr.on && !scr.busy && screenLoop(), 100); };
  sb.addEventListener("pointerup", sEnd); sb.addEventListener("pointercancel", sEnd);
})();
$("scr-mon").onclick = () => { buzz(8); scr.mon = (scr.mon + 1) % scr.mons; scr.z = 1; scr.tx = scr.ty = 0; scr.iw = 0; if (!scr.busy) screenLoop(); };
const setQ = () => { $("scr-q").textContent = scr.fast ? "Rápido" : "Nítido"; };
$("scr-q").onclick = () => { buzz(8); scr.fast = !scr.fast; store.set("scrFast", scr.fast); setQ(); };
setQ();
$("scr-zoom").onclick = () => { buzz(8); scr.z = scr.z > 1 ? 1 : 2; scr.tx = scr.ty = 0; layoutScreen(); };
$("scr-kb").addEventListener("pointerdown", (e) => e.preventDefault());
$("scr-kb").onclick = () => $("kb-btn").click();

// ---------------------------------------------------------------- Enviar / receber
function sendText(paste) {
  const text = $("snd-text").value;
  if (!text) return toast("Escreva ou cole algo primeiro", "bad");
  act("clip.set", { text, paste }, paste ? "Colado no PC" : "Copiado no PC (Ctrl+V lá)");
}
$("snd-copy").onclick = () => sendText(false);
$("snd-paste").onclick = () => sendText(true);
$("snd-folder").onclick = () => act("file.open_folder", {}, "Abrindo a pasta no PC");
$("snd-files").onchange = (e) => { uploadFiles([...e.target.files]); e.target.value = ""; };
const CHUNK = 512 * 1024;
let upQueue = Promise.resolve();
function uploadFiles(files) {
  for (const f of files) { const row = addUpRow(f); upQueue = upQueue.then(() => uploadOne(f, row)); }
}
function addUpRow(f) {
  const row = document.createElement("div"); row.className = "uprow";
  row.innerHTML = `<div class="row"><span>${esc(f.name)}</span><span class="st">na fila · ${fmtBytes(f.size)}</span></div><div class="bar"><i></i></div>`;
  $("up-list").prepend(row); return row;
}
function b64(buf) {
  const u = new Uint8Array(buf); let x = "";
  for (let i = 0; i < u.length; i += 0x8000) x += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(x);
}
async function uploadOne(f, row) {
  const st = row.querySelector(".st"), bar = row.querySelector(".bar i"); let id = null;
  try {
    ({ id } = await send("file.begin", { name: f.name, size: f.size }));
    const t0 = performance.now();
    for (let off = 0; off < f.size; off += CHUNK) {
      await send("file.chunk", { id, data: b64(await f.slice(off, off + CHUNK).arrayBuffer()) });
      const done = Math.min(f.size, off + CHUNK), sec = Math.max((performance.now() - t0) / 1000, 0.001);
      bar.style.width = (done / f.size) * 100 + "%";
      st.textContent = `${Math.round((done / f.size) * 100)}% · ${fmtBytes(done / sec, true)}`;
    }
    const r = await send("file.end", { id });
    st.textContent = "OK " + r.name; row.classList.add("done"); bar.style.width = "100%"; buzz(25);
  } catch (e) {
    st.textContent = "falhou: " + e.message; row.classList.add("fail");
    if (id) send("file.cancel", { id }, false).catch(() => {});
  }
}
async function copyLocal(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
  toast("Copiado no celular", "ok"); buzz();
}
$("rcv-get").onclick = async () => {
  buzz(); const out = $("rcv-out"); out.innerHTML = '<div class="empty">Buscando…</div>';
  try {
    const r = await send("clip.get");
    if (r.kind === "text") {
      const url = /^https?:\/\/\S+$/.test(r.text.trim()) ? r.text.trim() : null;
      out.innerHTML = `<pre class="cliptext"></pre><div class="brow"><button class="btn primary" id="rcv-copy">Copiar no celular</button>${url ? '<a class="btn" id="rcv-open" target="_blank" rel="noopener">Abrir link</a>' : ""}</div>`;
      out.querySelector("pre").textContent = r.text;
      $("rcv-copy").onclick = () => copyLocal(r.text);
      if (url) $("rcv-open").href = url;
    } else if (r.kind === "image") {
      out.innerHTML = `<img class="clipimg" src="data:image/jpeg;base64,${r.preview}" alt="Imagem copiada no PC"><div class="sub" style="margin-top:6px">${r.w}×${r.h} px</div>
        <div class="brow"><a class="btn primary" href="${esc(PCL.url(r.url))}" download="${esc(r.name)}">Salvar no celular</a></div>`;
    } else if (r.kind === "files") {
      out.innerHTML = '<div style="margin-top:10px"></div>' + r.files.map((f) => `<div class="row"><span>${f.dir ? "[pasta] " : ""}${esc(f.name)}</span><span>${f.url
        ? `<a class="lnk" href="${esc(PCL.url(f.url))}" download="${esc(f.name)}">baixar · ${fmtBytes(f.size)}</a>` : f.dir ? "pasta (não dá)" : "grande demais"}</span></div>`).join("");
    } else out.innerHTML = '<div class="empty">Nada copiado no PC.</div>';
  } catch (e) { out.innerHTML = `<div class="empty">Erro: ${esc(e.message)}</div>`; }
};
// Compartilhar de outro app (PWA instalado): o service worker guarda e redireciona para /?shared=1
async function handleShared() {
  const q = new URLSearchParams(location.search);
  if (!q.has("shared")) return;
  history.replaceState(null, "", "/");
  try {
    const cache = await caches.open("share"), metaR = await cache.match("/share-meta");
    if (!metaR) return;
    const meta = await metaR.json(), files = [];
    for (const f of meta.files) { const r = await cache.match(f.key); if (r) files.push(new File([await r.blob()], f.name, { type: r.headers.get("Content-Type") || "" })); }
    await Promise.all((await cache.keys()).map((k) => cache.delete(k)));
    showView("send");
    const text = [meta.title, meta.text, meta.url].filter(Boolean).join("\n");
    if (text) $("snd-text").value = text;
    if (files.length) { toast(`Enviando ${files.length} arquivo(s) ao PC…`, "ok"); waitConnected().then(() => uploadFiles(files)); }
  } catch { toast("Não consegui receber o compartilhamento", "bad"); }
}
const waitConnected = () => new Promise((res) => { const chk = () => (welcome.host && ws && ws.readyState === 1 ? res() : setTimeout(chk, 300)); chk(); });

// ---------------------------------------------------------------- Retrospectiva do mês (stories). Dados = recap.get do PC (só histórico real); o cartão é desenhado aqui, no aparelho.
const RC = { ym: null, data: null, slides: [], i: 0, from: null, names: false, busy: false, sw: 0 };
try { RC.names = store.get("rcnames", false) === true; } catch {}
const rcMes = (ym) => wmName(ym).replace(/^./, (c) => c.toUpperCase());
const rcH = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? h + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : "") : m + " min"; };
const rcDay = (d) => d.slice(8, 10) + "/" + d.slice(5, 7);
const rcPl = (n, one, many) => n + " " + (n === 1 ? one : many);
function rcBars(items, val, label, max) {
  return '<div class="rc-list">' + items.map((it) => `<div class="rc-row"><span>${esc(label(it))}</span><b>${esc(val(it))}</b><i><u style="width:${Math.max(4, Math.round(100 * it.v / max))}%"></u></i></div>`).join("") + "</div>";
}
function rcSlide(s) {
  const ym = RC.ym, two = (a, b) => `<div class="rc-s two"><div>${a}</div><div>${b}</div></div>`;
  if (s.id === "open") {
    const cmp = s.prev_total_s ? (s.total_s >= s.prev_total_s ? `<b>${esc(rcH(s.total_s - s.prev_total_s))}</b> a mais que em ${esc(wmName(wmShift(ym, -1)))}` : `<b>${esc(rcH(s.prev_total_s - s.total_s))}</b> a menos que em ${esc(wmName(wmShift(ym, -1)))}`) : "";
    return two(`<div class="rc-eb">${esc(rcMes(ym))}</div><div class="rc-big">${esc(rcH(s.total_s))}</div><div class="rc-sub">de trabalho no mês</div>`,
      `<div class="rc-sub"><b>${esc(rcPl(s.days_worked, "dia", "dias"))}</b> de trabalho</div>${s.best_day ? `<div class="rc-sub">Dia mais cheio: <b>${esc(rcDay(s.best_day.date))}</b> · ${esc(rcH(s.best_day.s))}</div>` : ""}${cmp ? `<div class="rc-sub">${cmp}</div>` : ""}`);
  }
  if (s.id === "clients") return two(`<div class="rc-eb">Onde o tempo foi</div><div class="rc-big">${s.items.length}</div><div class="rc-sub">${s.items.length === 1 ? "cliente" : "clientes"} no topo</div>`,
    rcBars(s.items.map((c) => ({ ...c, v: c.s })), (c) => rcH(c.s), (c) => c.name, s.items[0].s));
  if (s.id === "jobs") return two(`<div class="rc-eb">Jobs que mais pesaram</div><div class="rc-big">${esc(rcH(s.items[0].s))}</div><div class="rc-sub">no job mais longo</div>`,
    rcBars(s.items.map((c) => ({ ...c, v: c.s })), (c) => rcH(c.s), (c) => c.client + " · " + c.job, s.items[0].s));
  if (s.id === "focus") return two(`<div class="rc-eb">Foco</div><div class="rc-big">${s.n}</div><div class="rc-sub">${s.n === 1 ? "foco concluído" : "focos concluídos"}</div>`,
    `<div class="rc-sub">em <b>${esc(rcPl(s.days, "dia", "dias"))}</b></div>${s.best_day ? `<div class="rc-sub">Melhor dia: <b>${esc(rcDay(s.best_day.date))}</b> · ${esc(rcPl(s.best_day.n, "foco", "focos"))}</div>` : ""}`);
  if (s.id === "checkins") return two(`<div class="rc-eb">Check-ins do Lume</div><div class="rc-big">${s.total}</div><div class="rc-sub">${s.total === 1 ? "resposta" : "respostas"} depois do foco</div>`,
    rcBars([{ l: "Rendeu", v: s.r }, { l: "Travei", v: s.t }, { l: "Me distraí", v: s.d }], (c) => String(c.v), (c) => c.l, Math.max(s.r, s.t, s.d, 1)));
  if (s.id === "done") return two(`<div class="rc-eb">Entregas</div><div class="rc-big">${s.total}</div><div class="rc-sub">${s.total === 1 ? "card concluído" : "cards concluídos"}</div>`,
    `${s.trello ? `<div class="rc-sub">Trello: <b>${s.trello}</b></div>` : ""}${s.monday ? `<div class="rc-sub">monday: <b>${s.monday}</b></div>` : ""}${s.best_day ? `<div class="rc-sub">Dia com mais entregas: <b>${esc(rcDay(s.best_day.date))}</b> · ${s.best_day.n}</div>` : ""}`);
  if (s.id === "dota") return two(`<div class="rc-eb">Dota</div><div class="rc-big">${s.matches}</div><div class="rc-sub">${s.matches === 1 ? "partida registrada" : "partidas registradas"}</div>`,
    `${s.wins + s.losses ? `<div class="rc-sub"><b>${esc(rcPl(s.wins, "vitória", "vitórias"))}</b> · ${esc(rcPl(s.losses, "derrota", "derrotas"))}</div>` : ""}${s.minutes ? `<div class="rc-sub">${esc(rcH(s.minutes * 60))} jogados</div>` : ""}${s.top_hero && s.top_hero.name ? `<div class="rc-sub">Mais jogado: <b>${esc(s.top_hero.name)}</b> · ${esc(rcPl(s.top_hero.n, "partida", "partidas"))}</div>` : ""}`);
  if (s.id === "card") return two(`<div class="rc-eb">Para guardar</div><div class="rc-sub">Imagem feita aqui no aparelho. Nada é enviado para nenhum servidor.</div>
    <div class="rc-acts"><button class="btn pri" id="rc-save" type="button">Salvar imagem</button><label class="rc-acts"><button class="switch${RC.names ? " on" : ""}" id="rc-names" type="button" role="switch" aria-checked="${RC.names}" aria-label="Mostrar clientes no cartão"></button><span class="rc-sub">Mostrar clientes no cartão</span></label></div>`,
    '<div class="rc-card"><canvas id="rc-cv" width="1080" height="1350" role="img" aria-label="Cartão da retrospectiva"></canvas></div>');
  return "";
}
function rcDraw(cv) {
  const c = cv.getContext("2d"), cs = getComputedStyle(document.body), root = getComputedStyle(document.documentElement);
  const bg = (root.getPropertyValue("--bg") || "#000").trim(), fg = (root.getPropertyValue("--text") || "#fff").trim(), ac = (root.getPropertyValue("--accent") || "#5cff8a").trim(), dm = (root.getPropertyValue("--dim") || "#999").trim();
  const font = cs.fontFamily || "sans-serif", S = Object.fromEntries(RC.slides.map((s) => [s.id, s]));
  c.fillStyle = bg; c.fillRect(0, 0, 1080, 1350);
  c.strokeStyle = ac; c.globalAlpha = .5; c.lineWidth = 6; c.strokeRect(36, 36, 1008, 1278); c.globalAlpha = 1;
  const T = (txt, x, y, size, color, weight = 600) => { c.font = `${weight} ${size}px ${font}`; c.fillStyle = color; c.fillText(txt, x, y); };
  T("MEU MÊS", 90, 150, 38, dm); T(rcMes(RC.ym), 90, 215, 64, fg, 700);
  let y = 420;
  if (S.open) { T(rcH(S.open.total_s), 90, y, 150, ac, 800); T("de trabalho · " + rcPl(S.open.days_worked, "dia", "dias"), 90, y + 70, 44, fg); y += 190; }
  const L = [];
  if (S.focus) L.push([String(S.focus.n), S.focus.n === 1 ? "foco concluído" : "focos concluídos"]);
  if (S.done) L.push([String(S.done.total), S.done.total === 1 ? "card concluído" : "cards concluídos"]);
  if (S.checkins) L.push([String(S.checkins.total), "check-ins do Lume"]);
  if (S.dota) L.push([String(S.dota.matches), S.dota.matches === 1 ? "partida de Dota" : "partidas de Dota"]);
  L.slice(0, 4).forEach(([n, t], k) => { T(n, 90, y + k * 100, 72, ac, 800); T(t, 330, y + k * 100, 44, fg); });
  y += Math.min(4, L.length) * 100 + 30;
  if (RC.names && S.clients) { T("Mais tempo com", 90, y, 36, dm); S.clients.items.slice(0, 3).forEach((it, k) => T(it.name + " · " + rcH(it.s), 90, y + 62 + k * 58, 42, fg)); }
  T("Companion PC", 90, 1280, 34, dm);
}
function rcShow() {
  const s = RC.slides[RC.i]; if (!s) return;
  $("rc-bars").innerHTML = RC.slides.map((_, k) => `<i class="${k < RC.i ? "done" : k === RC.i ? "on" : ""}"></i>`).join("");
  const st = $("rc-stage"); st.style.animation = "none"; void st.offsetWidth; st.style.animation = "";
  st.innerHTML = rcSlide(s);
  $("rc-l").classList.toggle("hidden", RC.i === 0); $("rc-r").classList.toggle("hidden", RC.i === RC.slides.length - 1);
  if (s.id === "card") {
    rcDraw($("rc-cv"));
    $("rc-names").onclick = () => { RC.names = !RC.names; try { store.set("rcnames", RC.names); } catch {} rcShow(); };
    $("rc-save").onclick = rcSave;
  }
}
const rcGo = (d) => { const n = RC.i + d; if (n < 0) return; if (n >= RC.slides.length) { rcClose(); return; } RC.i = n; buzz(6); rcShow(); };
async function rcSave() {
  const cv = $("rc-cv"); if (!cv) return;
  const blob = await new Promise((r) => cv.toBlob(r, "image/png")); if (!blob) { toast("Não consegui gerar a imagem", "bad"); return; }
  const file = new File([blob], `retrospectiva-${RC.ym}.png`, { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  toast("Imagem salva", "ok");
}
function rcClose() { $("recap").classList.add("hidden"); document.removeEventListener("keydown", rcKey); try { RC.from && RC.from.focus && RC.from.focus(); } catch {} }
function rcKey(e) { if (e.key === "Escape") rcClose(); else if (e.key === "ArrowRight") rcGo(1); else if (e.key === "ArrowLeft") rcGo(-1); }
async function rcOpen(ym) {
  if (RC.busy) return; RC.busy = true; RC.ym = ym; RC.from = document.activeElement;
  try { RC.data = await send("recap.get", { ym }); } catch (e) { RC.busy = false; toast(e.message === "offline" ? "Sem conexão com o PC" : e.message, "bad"); return; }
  RC.busy = false;
  RC.slides = (RC.data.slides || []).slice(); if (RC.slides.length) RC.slides.push({ id: "card" });
  RC.i = 0; $("recap").classList.remove("hidden"); document.addEventListener("keydown", rcKey);
  if (!RC.slides.length) {
    $("rc-bars").innerHTML = ""; $("rc-l").classList.add("hidden"); $("rc-r").classList.add("hidden");
    $("rc-stage").innerHTML = `<div class="rc-s"><div class="rc-eb">${esc(rcMes(ym))}</div><div class="rc-big" style="font-size:36px">Sem dados neste mês</div><div class="rc-sub">O PC ainda não tem trabalho, focos, entregas ou partidas registrados em ${esc(wmName(ym))}.</div></div>`;
  } else rcShow();
  $("rc-x").focus();
}
$("rc-x").onclick = rcClose; $("rc-l").onclick = () => { if (Date.now() - RC.sw > 400) rcGo(-1); }; $("rc-r").onclick = () => { if (Date.now() - RC.sw > 400) rcGo(1); };
(() => {   // deslizar: arrastar para o lado troca de tela (o toque nas bordas também)
  let x0 = null, y0 = 0; const el = $("recap");
  el.addEventListener("pointerdown", (e) => { if (e.target.closest("#rc-stage button, #rc-stage label, #rc-stage canvas, #rc-x")) { x0 = null; return; } x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener("pointerup", (e) => { if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 48 && Math.abs(dx) > 1.5 * Math.abs(dy)) { RC.sw = Date.now(); rcGo(dx < 0 ? 1 : -1); } });
})();
$("wk-recap").onclick = () => rcOpen(wmYm || wmNow());
let rcTabYm = null;
function rcTab() { rcTabYm = rcTabYm || wmNow(); $("rc-mes").textContent = rcMes(rcTabYm); $("rc-prev").disabled = rcTabYm <= "2020-01"; $("rc-next").disabled = rcTabYm >= wmNow(); }
$("rc-prev").onclick = () => { rcTabYm = wmShift(rcTabYm || wmNow(), -1); rcTab(); };
$("rc-next").onclick = () => { if ((rcTabYm || wmNow()) < wmNow()) { rcTabYm = wmShift(rcTabYm || wmNow(), 1); rcTab(); } };
$("rc-go").onclick = () => rcOpen(rcTabYm || wmNow());

// ---------------------------------------------------------------- Alertas
prefs.alerts = Object.assign({ net: true, download: true, export: true, misplaced: true, trello: true, monday: true, impGeneric: true, impOutside: false, impLink: true, impUnident: false, impBattery: true, gpu: false, gpuV: 85, cpu: false, cpuV: 90, ram: false, ramV: 90 }, store.get("alerts", {}));
const alertOn = {};
const saveAlerts = () => store.set("alerts", prefs.alerts);
["net", "download", "export", "misplaced", "trello", "monday", "gpu", "cpu", "ram", "impGeneric", "impOutside", "impLink", "impUnident", "impBattery"].forEach((k) => {
  const sw = $("al-" + k); sw.classList.toggle("on", !!prefs.alerts[k]);
  sw.onclick = () => { prefs.alerts[k] = !prefs.alerts[k]; saveAlerts(); sw.classList.toggle("on", prefs.alerts[k]); buzz(8); if (prefs.alerts[k]) askNotify(false); };
  const inp = $(`al-${k}-v`);
  if (inp) { inp.value = prefs.alerts[k + "V"]; inp.onchange = () => { const v = +inp.value; if (v > 0) { prefs.alerts[k + "V"] = v; saveAlerts(); } else inp.value = prefs.alerts[k + "V"]; }; }
});
// Exportação concluída: toast com "Mandar para o celular" (link /dl/ temporário) e "Abrir pasta no PC"
function exportNotice(m) {
  const title = `Exportado: ${m.name} (${m.size_txt || fmtBytes(m.size)})`;
  homeNotifPush({ app: "Exportação", title, body: "" });
  snd("note"); if (navigator.vibrate) try { navigator.vibrate([90, 60, 90]); } catch {}
  if (document.hidden) return sysNotify("Exportado", `${m.name} (${m.size_txt || ""})`, "exp");
  undoToast(title, () => send("export.link", { id: m.id }).then((r) => {
    const a = document.createElement("a"); a.href = PCL.url(r.url); a.download = r.name; document.body.append(a); a.click(); a.remove(); toast("Baixando " + r.name, "ok");
  }).catch((e) => toast(e.message, "bad")), "Mandar para o celular",
  ["Abrir pasta no PC", () => send("export.reveal", { id: m.id }).catch((e) => toast(e.message, "bad"))], 10000);
}
// Arquivo fora do lugar: tocar no aviso abre a vista Trabalho
function misplacedNotice(m) {
  homeNotifPush({ app: m.title, title: m.body, body: "", go: "work" });
  snd("note"); if (navigator.vibrate) try { navigator.vibrate([90, 60, 90]); } catch {}
  if (document.hidden) return sysNotify(m.title, m.body, "misplaced");
  undoToast(m.body, () => showView("work"), "Abrir Trabalho", null, 10000);
}
// ---- Aviso IMPORTANTE (o servidor decide o nível e manda level:"important"; aqui só o efeito, sem som: o som toca só no PC)
const IMP = { seen: new Set(), t: 0 };
const impKind = (id) => String(id || "").split(":")[0];
const impPref = (kind) => ({ misplaced_generic: "impGeneric", misplaced_outside: "impOutside", linkcard: "impLink", unident: "impUnident", battery: "impBattery" })[kind];
const impWanted = (kind) => !!prefs.alerts[impPref(kind)];
const impStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("lm-still");
function impFlash() {
  if (document.hidden) return;
  const f = $("imp-flash"); clearTimeout(IMP.t); f.className = ""; void f.offsetWidth;
  if (impStill()) { f.className = "still"; IMP.t = setTimeout(() => { f.className = ""; }, 1200); return; }   // sem piscar: borda fixa por 1,2 s
  f.className = "go"; IMP.t = setTimeout(() => { f.className = ""; }, 2300);
}
const impAck = (id) => { if (id) send("alert.ack", { id }).catch(() => {}); };
function impAlert(m) {
  if (m.level !== "important") return false;
  const kind = impKind(m.id); if (!impWanted(kind)) return false;
  const key = m.id + ":" + (m.repeat || 0);
  if (IMP.seen.has(key)) return true;           // reconexão devolve o mesmo aviso: já mostrado nesta abertura
  IMP.seen.add(key);
  const home = m.open === "home", view = home ? "inicio" : "work", lbl = home ? "Abrir Início" : "Abrir Trabalho";
  homeNotifPush({ app: m.title, title: m.body, body: "", go: home ? "" : "work" });
  if (document.hidden) { sysNotify(m.title, m.body, "imp-" + kind); return true; }
  impFlash(); buzz(30);
  if (lumeOn() && !lumeHidden()) {
    if (LB.cur) lumeBalClose(false);
    lumeSay({ src: "pc", title: m.title, text: m.body, act: () => showView(view), label: lbl, big: true, ack: m.id, ms: 60000 });
  } else undoToast(m.body, () => { impAck(m.id); showView(view); }, lbl, ["Dispensar", () => impAck(m.id)], 15000);
  return true;
}
$("al-imp-test").onclick = () => {
  impFlash();
  if (lumeOn() && !lumeHidden()) { if (LB.cur) lumeBalClose(false); lumeSay({ src: "lume", title: "Arquivo sem salvar", text: "Exemplo: há 2 min em um arquivo sem salvar. Salve na pasta do cliente.", act: () => {}, label: "Entendi", big: true, ms: 8000 }); }
  else toast("Exemplo de aviso importante", "ok");
};
// Modo foco: resumo do que foi segurado durante o Foco
let focusItems = [];
function focusSummary(m) {
  focusItems = m.items || [];
  homeNotifPush({ app: "Modo foco", title: m.text, body: "", go: "focus-list" });
  snd("note");
  undoToast(m.text, showFocusList, "Ver lista", null, 8000);
}
function showFocusList() {
  $("fl-body").innerHTML = focusItems.length ? focusItems.map((n, i) => `<div class="hnt" data-fi="${i}" role="button" tabindex="0"><div class="hnt-a"><b>${esc(n.app)}</b><span>${esc(n.time)}</span></div><div class="hnt-b">${esc([n.title, n.body].filter(Boolean).join(" · "))}</div></div>`).join("") : "<p>Nada para mostrar.</p>";
  $("focus-list").classList.remove("hidden");
}
$("fl-ok").onclick = () => $("focus-list").classList.add("hidden");
// ---- Notificação em destaque: texto completo (o que o PC mandou), rolagem, seleção de texto; fecha por toque fora, arrastar para baixo, Esc ou Fechar.
// Ações = as que a notificação já tem (go: abrir a tela de origem). O PC resume o texto (título ≤ 120, corpo ≤ 300 caracteres): a folha mostra tudo o que chegou e avisa quando bate o limite.
const NS = { rec: null, from: null, y0: null, dy: 0 }, NS_GO = { tasks: "Abrir Tarefas", work: "Abrir Trabalho", "focus-list": "Ver lista" };
function nsOpen(r) {
  if (!r) return; NS.rec = r; NS.from = document.activeElement;
  const hue = [...(r.app || "?")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const av = $("ns-av"); av.textContent = ([...(r.app || "?")][0] || "?").toUpperCase(); av.style.setProperty("--ns-c", `hsl(${hue} 45% 38%)`);
  setText($("ns-app"), r.app || "Aviso"); setText($("ns-time"), nsWhen(r));
  const T = r.tfull || r.title || "", B = r.bfull || r.body || "";   // widget/toast/balão mostram o resumo; a folha, o texto completo que o PC mandou
  setText($("ns-t"), T); setText($("ns-x"), B);
  const cut = T.length >= 4000 || B.length >= 4000;
  setText($("ns-note"), cut ? "Texto cortado em 4000 caracteres." : "");
  const g = $("ns-go"); g.classList.toggle("hidden", !r.go); g.textContent = NS_GO[r.go] || "Abrir";
  $("ns-body").scrollTop = 0; $("ns-card").style.removeProperty("--ns-y"); $("nsheet").classList.remove("hidden"); $("ns-close").focus({ preventScroll: true });
}
function nsWhen(r) {
  if (!r.ts) return r.time || "";
  const d = new Date(r.ts), hm = r.time || d.toTimeString().slice(0, 5), today = new Date().toDateString() === d.toDateString();
  return today ? `Hoje, ${hm}` : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}, ${hm}`;
}
function nsClose() { if ($("nsheet").classList.contains("hidden")) return; $("nsheet").classList.add("hidden"); const f = NS.from; NS.rec = null; NS.from = null; try { f && f.isConnected && f.focus({ preventScroll: true }); } catch {} }
$("ns-close").onclick = nsClose;
$("ns-go").onclick = () => { const g = NS.rec && NS.rec.go; nsClose(); if (g === "focus-list") showFocusList(); else if (g) showView(g); };
$("nsheet").addEventListener("click", (e) => { if (e.target === $("nsheet")) nsClose(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("nsheet").classList.contains("hidden")) { e.stopPropagation(); nsClose(); } }, true);
(function nsDrag() {
  const h = $("ns-drag"), c = $("ns-card");
  h.addEventListener("pointerdown", (e) => { NS.y0 = e.clientY; NS.dy = 0; c.classList.add("drag"); try { h.setPointerCapture(e.pointerId); } catch {} });
  h.addEventListener("pointermove", (e) => { if (NS.y0 == null) return; NS.dy = Math.max(0, e.clientY - NS.y0); c.style.setProperty("--ns-y", NS.dy + "px"); });
  const end = () => { if (NS.y0 == null) return; NS.y0 = null; c.classList.remove("drag"); if (NS.dy > 70) nsClose(); else c.style.removeProperty("--ns-y"); };
  h.addEventListener("pointerup", end); h.addEventListener("pointercancel", end);
})();
function nsFrom(el) {   // elemento tocado → registro (widget/balão: data-ni; lista do foco: data-fi)
  if (el.dataset.ni) return homeNotif.find((x) => x.id === +el.dataset.ni) || null;
  if (el.dataset.fi) { const n = focusItems[+el.dataset.fi]; return n ? { id: 0, app: n.app || "", title: n.title || "", body: n.body || "", go: "", time: n.time || "", ts: 0 } : null; }
  return null;
}
document.addEventListener("click", (e) => {
  const g = e.target.closest?.("[data-ni], [data-fi]"); if (!g) return;
  if (g.closest("#lume-bal")) return;   // o balão tem o próprio tratamento
  nsOpen(nsFrom(g));
});
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".hnt[data-ni], .hnt[data-fi]")) { e.preventDefault(); nsOpen(nsFrom(e.target)); } });
function checkAlerts(s) {
  const chk = (k, val, label, unit) => {
    if (!prefs.alerts[k] || val == null) return;
    const thr = prefs.alerts[k + "V"];
    if (val >= thr && !alertOn[k]) { alertOn[k] = true; notify(`${label} em ${Math.round(val)}${unit}`, `Passou de ${thr}${unit}`, k); }
    else if (val < thr - 5) alertOn[k] = false;   // só avisa de novo depois de baixar 5
  };
  chk("gpu", s.gpu?.temp, "GPU", "°C"); chk("cpu", s.sensors?.cpu_temp, "CPU", "°C"); chk("ram", s.ram_pct, "Memória", "%");
}
let netDown = false;
function netAlert(p) {
  if (!p || !prefs.alerts.net) return;
  if (!p.ok && !netDown) { netDown = true; notify("Internet caiu", "O PC está sem conexão com a internet", "net"); }
  else if (p.ok && netDown) { netDown = false; toast(`Internet voltou (${p.ms} ms)`, "ok"); }
}
prefs.pcnotif = store.get("pcnotif", true);
function subNotif() {
  send("notif.sub", { on: prefs.pcnotif }).then((r) => {
    state.notifAvail = r?.available; homeUpd("notif");
    $("pcn-note").textContent = r?.available === false
      ? "Bloqueado no PC: Configurações do Windows > Privacidade > Notificações"
      : "WhatsApp, Discord, e-mail e outros avisos do Windows";
  }).catch(() => {});
}
async function notify(title, body, tag) {
  toast(`${title}${body ? " · " + body : ""}`, "warn");
  if (navigator.vibrate) try { navigator.vibrate([90, 60, 90]); } catch {}
  sysNotify(title, body, tag);
}
async function sysNotify(title, body, tag) {
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) reg.showNotification(title, { body, tag, icon: "icon-192.png", badge: "icon-192.png" });
      else new Notification(title, { body, tag });
    } catch {}
  }
}
function askNotify(explicit) {
  if (!("Notification" in window) || !window.isSecureContext) {
    if (explicit) toast("Notificações só funcionam pelo cabo (localhost)", "bad"); return;
  }
  if (Notification.permission === "default") Notification.requestPermission().then(updNotifBtn);
  else if (explicit && Notification.permission === "denied") toast("Bloqueadas — libere nas configurações do Chrome", "bad");
}
function updNotifBtn() {
  const ok = "Notification" in window && window.isSecureContext, p = ok ? Notification.permission : "na";
  $("al-notif").textContent = { granted: "Ativas", denied: "Bloqueadas", na: "Só no cabo" }[p] || "Ativar";
}
$("al-notif").onclick = () => askNotify(true);
updNotifBtn();

// ---------------------------------------------------------------- Ajustes do celular
let wakeLock = null;
// Sem HTTPS (Wi-Fi) o Android não dá wakeLock: um vídeo mudo e minúsculo em loop mantém a tela acesa
const keepVid = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true });
keepVid.setAttribute("muted", ""); keepVid.setAttribute("playsinline", ""); keepVid.setAttribute("aria-hidden", "true");
keepVid.innerHTML = '<source src="keepawake.webm" type="video/webm"><source src="keepawake.mp4" type="video/mp4">';
keepVid.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1";
document.body.appendChild(keepVid);
async function applyWake() {
  const native = "wakeLock" in navigator && window.isSecureContext;
  if (!native) { if (prefs.wake && document.visibilityState === "visible") keepVid.play().catch(() => {}); else keepVid.pause(); return; }
  try {
    if (prefs.wake && "wakeLock" in navigator && document.visibilityState === "visible" && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => (wakeLock = null));
    } else if (!prefs.wake && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* sem HTTPS/localhost o Android não deixa */ }
}
function applyTheme() {
  pccTheme.apply(prefs);
  document.body.classList.toggle("crt", prefs.crt && prefs.theme === "fallout");
  document.querySelectorAll("#themes button").forEach((b) => b.classList.toggle("on", b.dataset.variant === prefs.variant));
  document.querySelectorAll("#ap-theme button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pick === prefs.theme));
  document.querySelectorAll("#ap-mode button").forEach((b) => b.classList.toggle("on", b.dataset.mode === prefs.mode));
  document.querySelectorAll("#ap-accent button").forEach((b) => b.classList.toggle("on", b.dataset.accent === prefs.accent));
  syncChrome();
  try { fxSync(); navMark(prefs.tab); liqPlace(true); } catch {}
}
const pcAutoPaint = () => { for (const id of ["sw-pcauto", "sw-pcauto2"]) { const e = $(id); if (e) e.classList.toggle("on", !!prefs.pcauto); } };
for (const id of ["sw-pcauto", "sw-pcauto2"]) $(id).onclick = () => { prefs.pcauto = !prefs.pcauto; store.set("pcauto", prefs.pcauto); pcAutoPaint(); };
pcAutoPaint();
bindSwitch("sw-wake", "wake", applyWake);
bindSwitch("sw-liqlight", "liqLight", applyTheme);
bindSwitch("sw-vib", "vib");
$("sw-full").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => toast("Tela cheia indisponível", "bad"));
};
document.addEventListener("fullscreenchange", () => $("sw-full").classList.toggle("on", !!document.fullscreenElement));
// Travar deitado: o Android só deixa travar a rotação em tela cheia (ou no app instalado)
prefs.land = store.get("land", false);
async function applyLand() {
  $("sw-land").classList.toggle("on", prefs.land);
  if (!screen.orientation?.lock) return;
  try {
    if (prefs.land) {
      if (!document.fullscreenElement && !matchMedia("(display-mode: fullscreen)").matches)
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await screen.orientation.lock("landscape");
    } else screen.orientation.unlock();
  } catch { if (prefs.land) toast("Não deu para travar a rotação aqui", "bad"); }
}
$("sw-land").onclick = () => { prefs.land = !prefs.land; store.set("land", prefs.land); applyLand(); };
$("sw-land").classList.toggle("on", prefs.land);
// tela cheia exige um toque: reaplica no primeiro toque depois de abrir o app
document.addEventListener("pointerdown", () => { if (prefs.land && !document.fullscreenElement) applyLand(); }, { once: true });
$("sens").value = prefs.sens; $("sens-val").textContent = prefs.sens + "×";
$("sens").oninput = () => { prefs.sens = +$("sens").value; store.set("sens", prefs.sens); $("sens-val").textContent = prefs.sens.toFixed(1) + "×"; };
document.addEventListener("pointerdown", () => applyWake(), { once: true });   // o vídeo só toca depois de um toque

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { applyWake(); if (window.PCC_PANEL) return; if (ws && vis("screen")) screenLoop(); }
});


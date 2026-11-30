"use strict";
// ---------------------------------------------------------------- formatação
const fmtBytes = (n, rate) => {
  n = +n || 0; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i < 2 ? n.toFixed(0) : n.toFixed(1)) + " " + u[i] + (rate ? "/s" : "");
};
const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const humanDur = (s) => { s = Math.max(0, Math.floor(s || 0)); if (s < 60) return s + "s"; const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`; };
const humanAgo = (s) => { s = Math.max(0, s || 0); if (s < 120) return "agora"; if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`; const d = Math.floor(s / 86400); return d === 1 ? "ontem" : `há ${d} dias`; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const setBar = (id, pct) => { const b = $(id); pct = Math.max(0, Math.min(100, +pct || 0));
  b.firstElementChild.style.width = pct + "%"; b.classList.toggle("warn", pct >= 75 && pct < 90); b.classList.toggle("bad", pct >= 90); };

function buzz(ms = 12) { snd(ms <= 8 ? "tab" : "tap"); if (prefs.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch {} }
// sons de terminal: bipes de onda quadrada gerados na hora (sem arquivos)
let actx = null;
const SOUNDS = { tap: [[1900, 0.022]], tab: [[1300, 0.025], [1900, 0.025]], ok: [[1400, 0.045], [2100, 0.06]],
  err: [[320, 0.11], [220, 0.14]], on: [[800, 0.045], [1200, 0.045], [1800, 0.07]], off: [[1200, 0.06], [600, 0.1]], note: [[1700, 0.05], [1700, 0.05]] };
function snd(kind) {
  if (!prefs.snd) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    let t = actx.currentTime + 0.005;
    for (const [f, d] of SOUNDS[kind] || []) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + 0.02); t += d + 0.018;
    }
  } catch {}
}
let toastT;
var lumeCap = null;   // roteador do Lume: enquanto um aviso do PC é tratado, o que seria toast vira balão (uma só apresentação)
function toast(msg, kind = "") {
  if (kind === "ok" || kind === "bad") snd(kind === "ok" ? "ok" : "err");
  if (lumeCap) { lumeCap.msg ||= msg; return; }
  const t = $("toast"); t.textContent = msg; t.className = "toast " + kind; t._n = null; t.removeAttribute("role");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), 2200);
}
function toastNotif(rec) {   // o toast que acabou de aparecer é de uma notificação do PC: tocar abre a folha (fica mais tempo na tela)
  const t = $("toast"); if (!rec || t.classList.contains("hidden")) return;
  t._n = rec; t.classList.add("tap"); t.setAttribute("role", "button"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), 4500);
}
$("banner").addEventListener("click", (e) => { const bk = e.target.closest("#bn-back"); if (bk) { pcSwitch(bk.dataset.id); return; } if (e.target.closest("#bn-now")) { RCON.stop(); RCON.retryNow(); } });
$("toast").addEventListener("click", () => { const t = $("toast"), r = t._n; if (r) { t.classList.add("hidden"); nsOpen(r); } });

// ---------------------------------------------------------------- conexão
let ws = null, welcome = {}, nextId = 1, wasOnline = false;
const pending = new Map();
// build da PRÓPRIA página (meta injetada pelo servidor); 0 = aberta fora do servidor, nunca recarrega
let pageBuild = 0;
try { pageBuild = parseInt((document.querySelector('meta[name="build"]') || {}).content, 10) || 0; } catch {}
let statsT = 0;   // quando chegou o último stats (a bolinha do microfone só confia em estado recente)
const state = { stats: null, now: null, games: null, art: {}, gameart: {}, nowT: 0, gamesT: 0 };

function wsUrl() { return PCL.wsUrl(); }
const viaName = () => (PCL.isOrigin() ? (["localhost", "127.0.0.1"].includes(location.hostname) ? "cabo USB" : "Wi-Fi") : /\.ts\.net(:\d+)?$/.test(PCL.base()) ? "Tailscale" : "Rede");

/* RC:begin */
// Máquina de reconexão (pura: sem DOM, testada em tests/test_reconnect.js). Tenta para sempre; só erro de login (4001–4004) para.
const RC_DELAYS = [1000, 2000, 4000, 8000, 10000];
const rcDelay = (n) => RC_DELAYS[Math.max(0, Math.min(n, RC_DELAYS.length - 1))];
function makeRc(d) {
  let sock = null, retryT = null, fails = 0, lastMsg = 0, startedAt = 0, ok = false;
  const setSock = (s) => { sock = s; d.onSock(s); };
  const down = () => { ok = false; d.onStatus("down", { fails }); };
  function drop() {
    const s = sock; if (!s) return;
    setSock(null);
    try { s.onopen = s.onmessage = s.onclose = s.onerror = null; s.close(); } catch (e) {}
  }
  function schedule() { clearTimeout0(); retryT = d.setT(() => { retryT = null; api.connect(d.pairCode()); }, rcDelay(fails - 1)); }
  function clearTimeout0() { if (retryT != null) { d.clearT(retryT); retryT = null; } }
  function fail() { drop(); fails++; down(); schedule(); }
  const api = {
    get sock() { return sock; }, get fails() { return fails; }, get ok() { return ok; },
    connect(pairCode) {
      clearTimeout0(); drop(); ok = false;
      d.onStatus("wait", { fails });
      const s = d.create(); startedAt = lastMsg = d.now(); setSock(s);
      s.onopen = () => { if (s === sock) d.onOpen(s, pairCode); };
      s.onmessage = (ev) => { if (s === sock) { lastMsg = d.now(); d.onMessage(ev); } };
      s.onclose = (ev) => {
        if (s !== sock) return;
        setSock(null);
        if (ev.code >= 4001 && ev.code <= 4004) { ok = false; d.onFatal(ev.code); return; }
        fails++; down(); schedule();
      };
      s.onerror = () => {};
    },
    welcome() { ok = true; fails = 0; lastMsg = d.now(); },
    stop() { clearTimeout0(); drop(); ok = false; },
    retryNow() { clearTimeout0(); drop(); fails = 0; api.connect(d.pairCode()); },
    // voltou ao app / a rede voltou: o que estava "aberto" pode ser um socket morto que o iOS nunca fechou
    resume(why) {
      if (!sock) { if (retryT != null || why !== "fatal") api.retryNow(); return; }
      if (why === "online" || !ok || d.now() - lastMsg > 5000) api.retryNow();
    },
    tick() {   // a cada ~2 s
      if (!sock) return;
      const t = d.now();
      if (sock.readyState === 0 ? t - startedAt > 6000 : !ok ? t - startedAt > 10000 : t - lastMsg > 15000) fail();
    },
  };
  return api;
}
/* RC:end */
/* PCF:begin */
// PC que recusa ou não responde: texto claro por motivo, para onde "Voltar" leva e quando "Reconectando…" já passou do ponto. Pura (tests/test_pcfail.js).
const PCF_STUCK_MS = 15000;
function pcFailInfo(kind, name) {
  const n = String(name || "este PC");
  switch (kind) {
    case "origin": return { title: "Este PC não aceita este endereço", msg: `"${n}" recusou este app. No painel dele, em Ajustes › Vários PCs, libere o endereço do app em allowed_origins.` };
    case "token": return { title: "Este PC não reconheceu o aparelho", msg: `"${n}" recusou o acesso deste aparelho. Pareie de novo com o código do painel dele.` };
    case "old": return { title: "O Companion deste PC está desatualizado", msg: `Reinstale o Companion em "${n}" (install-server.ps1) e tente de novo.` };
    case "other": return { title: "Outro PC neste endereço", msg: `O endereço de "${n}" agora responde por outro PC. Nada foi mostrado. Remova e adicione o PC de novo.` };
    case "https": return { title: "Endereço bloqueado", msg: `Este app abriu por https e "${n}" usa http. Use o endereço https dele (Tailscale).` };
    default: return { title: "Não consegui entrar neste PC", msg: `"${n}" não aceitou a conexão.` };
  }
}
// PC para onde o botão leva: o anterior (se ainda existe e não é o atual), senão o primeiro outro; sem outro = null
function pcBackTarget(list, activeId, prevId) {
  const others = (list || []).filter((x) => x && x.id !== activeId);
  if (!others.length) return null;
  const p = others.find((x) => x.id === prevId);
  return p ? { id: p.id, name: p.name, prev: true } : { id: others[0].id, name: others[0].name, prev: false };
}
const pcStuck = (downAt, now) => !!downAt && now - downAt >= PCF_STUCK_MS;
/* PCF:end */
/* PCP:begin */
// Vários PCs atrás do MESMO endereço (Tailscale Service): cada entrada guarda o próprio token e pc_id. Pura (tests/test_pcpick.js).
const pcpSharers = (list, base) => (list || []).filter((x) => x && x.base === base);
const pcpNeedWho = (list, active) => !!active && pcpSharers(list, active.base).length >= 2;
// "who" respondeu pc_id: use = a ativa serve | switch = outra entrada já pareada com esse pc_id (ou sem pc_id, que adota) | pair = nenhuma serve
function pcpChoose(list, activeId, whoPcid) {
  const act = (list || []).find((x) => x && x.id === activeId);
  if (!act || !whoPcid) return { action: "use", id: activeId };
  const sh = pcpSharers(list, act.base), m = sh.find((x) => x.pcid === whoPcid);
  if (m) return { action: m.id === activeId ? "use" : "switch", id: m.id };
  const free = !act.pcid ? act : sh.find((x) => !x.pcid);
  if (free) return { action: free.id === activeId ? "use" : "switch", id: free.id, adopt: true };
  return { action: "pair" };
}
// plano B (servidor sem "who"): ordem dos tokens a tentar = ativa primeiro, depois as outras do mesmo endereço que têm token
function pcpOrder(list, activeId) {
  const act = (list || []).find((x) => x && x.id === activeId); if (!act) return [];
  const sh = pcpSharers(list, act.base).filter((x) => x.hasToken);
  return [...sh.filter((x) => x.id === activeId), ...sh.filter((x) => x.id !== activeId)].map((x) => x.id);
}
// onde guardar o token recém-pareado: entrada com o pc_id que respondeu | a ativa se ainda não tem pc_id | outra sem pc_id | criar entrada nova
function pcpResolvePaired(list, activeId, pcid) {
  const act = (list || []).find((x) => x && x.id === activeId); if (!act) return { create: true };
  const sh = pcpSharers(list, act.base), m = pcid ? sh.find((x) => x.pcid === pcid) : null;
  if (m) return { id: m.id };
  if (!act.pcid) return { id: act.id };
  const free = pcid ? sh.find((x) => !x.pcid) : null;
  return free ? { id: free.id } : pcid ? { create: true } : { id: act.id };
}
/* PCP:end */
let pendingPair = null, rconPcId = null, whoWait = false, fbTok = null, fb = null, pairTok = null;   // who = esperando "quem responde"; fb = plano B (tenta o token de cada entrada do endereço)
const whoOff = () => { try { return (sessionStorage.getItem("pcc.whoff") || "").split("|").includes(PCL.base()); } catch { return false; } };   // servidor sem "who" neste endereço
const whoOffSet = () => { try { const l = (sessionStorage.getItem("pcc.whoff") || "").split("|").filter(Boolean); if (!l.includes(PCL.base())) l.push(PCL.base()); sessionStorage.setItem("pcc.whoff", l.join("|")); } catch {} };
const helloScreen = () => `${innerWidth}x${innerHeight} dpr${devicePixelRatio} ${matchMedia("(orientation: landscape)").matches ? "deitado" : "em pé"} cq=${CSS.supports("container-type: size")} ${(navigator.userAgent.match(/Chrome\/[\d.]+/) || [navigator.userAgent.slice(0, 40)])[0]}`;
function sendHello(sock, token) { sock.send(JSON.stringify({ t: "hello", token, client: "android", screen: helloScreen() })); }
function fbTry() { fbTok = PCL.tokenOf(fb.ids[fb.i]); RCON.connect(); }
// o servidor respondeu "who": escolhe a entrada do pc_id que respondeu (token POR pc_id); sem entrada = pareia uma vez
function onWho(m) {
  whoWait = false;
  const act = PCL.active(), ch = pcpChoose(PCL.list(), act.id, m.pc_id);
  const go = (id) => {   // troca de entrada (no máximo 1× a cada 15 s: sem laço se o endereço alternar entre PCs)
    let f = null; try { f = JSON.parse(sessionStorage.getItem("pcc.autosw") || "null"); } catch {}
    if (f && Date.now() - f.at < 15000) { RCON.stop(); setDot("", "Outro PC neste endereço"); pcFail("other"); return; }
    try { sessionStorage.setItem("pcc.autosw", JSON.stringify({ at: Date.now(), id })); } catch {}
    pcActivate(id); location.reload();
  };
  if (ch.action === "pair") {
    try { const e = PCL.add({ name: m.pc_name || "PC", base: act.base, pcid: m.pc_id }); go(e.id); } catch { RCON.stop(); setDot("", "Outro PC neste endereço"); pcFail("other"); }
    return;
  }
  if (ch.adopt) PCL.update(ch.id, { pcid: m.pc_id });
  if (ch.action === "switch") { go(ch.id); return; }
  const tok = PCL.tokenOf(ch.id);
  if (!tok) { RCON.stop(); showLogin(`Digite o código do painel de "${PCL.active().name}" para parear este aparelho.`); return; }
  sendHello(RCON.sock, tok);
}   // rconPcId = PC dono do socket atual (um erro dele nunca mexe no token de outro PC)
const RCON = makeRc({
  create: () => { rconPcId = PCL.active().id; return new WebSocket(wsUrl()); },
  now: () => Date.now(), setT: (f, ms) => setTimeout(f, ms), clearT: (h) => clearTimeout(h),
  pairCode: () => null,
  onSock: (s) => { ws = s; if (!s) { for (const [, p] of pending) p.reject(new Error("desconectado")); pending.clear(); } },
  onOpen: (sock, pairCode) => {
    if (pairCode) { sock.send(JSON.stringify({ t: "pair", code: pairCode, client: "android", screen: helloScreen() })); return; }
    if (fbTok != null) { sendHello(sock, fbTok); return; }   // plano B
    if (pcpNeedWho(PCL.list(), PCL.active()) && !whoOff()) { whoWait = true; sock.send(JSON.stringify({ t: "who" })); return; }
    sendHello(sock, PCL.token());
  },
  onMessage: (ev) => { const m = JSON.parse(ev.data); if (m.t === "who") onWho(m); else onMsg(m); },
  onStatus: (k) => {
    if (k === "wait") { setDot("wait", RCON && RCON.fails ? "Reconectando…" : "Conectando…"); return; }
    setDot("", "Reconectando…");
    if (wasOnline) { wasOnline = false; snd("off"); }
  },
  onFatal: (code) => {
    if (code === 4001 && whoWait) {   // servidor antigo: não conhece "who" e fechou como hello inválido → plano B (token de cada entrada do endereço)
      whoWait = false; whoOffSet();
      const ids = pcpOrder(PCL.list(), PCL.active().id);
      if (!ids.length) { showLogin(); return; }
      fb = { ids, i: 0 }; fbTry(); return;
    }
    if (code === 4001 && fb) {   // o token tentado não é deste PC: nada é apagado, tenta o próximo
      if (++fb.i < fb.ids.length) { fbTry(); return; }
      fb = null; fbTok = null; setDot("", "Token inválido"); pcFail("token"); return;
    }
    if (rconPcId !== PCL.active().id && code !== 4001) return;
    if (code === 4002) showLogin("Código errado ou vencido. Gere outro no painel do PC.");
    else if (code === 4003) showLogin("Muitas tentativas. Espere 1 minuto.");
    else if (code === 4004) { setDot("", "Origem não permitida"); pcFail("origin"); }
    else { PCL.setToken("", rconPcId); if (rconPcId === PCL.active().id) { setDot("", "Token inválido"); pcFail("token"); } }
  },
});

function connect(pairCode) {
  const token = PCL.token();
  if (!token && !pairCode) { RCON.stop(); const a = PCL.active(); showLogin(a.pcid ? `Digite o código do painel de "${a.name}" para parear este aparelho.` : undefined); return; }
  if (location.protocol === "https:" && PCL.base().startsWith("http:")) {   // o navegador bloqueia ws:// a partir de uma página https://
    RCON.stop(); setDot("", "Endereço bloqueado"); pcFail("https"); return;
  }
  RCON.connect(pairCode);
}
// gatilhos de volta ao app / rede; o vigia olha socket preso ou calado a cada 2 s
function rcResume(why) { if (window.PCC_PANEL || !$("login").classList.contains("hidden") || !$("pc-fail").classList.contains("hidden")) return; if (!PCL.token()) return; RCON.resume(why); }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rcResume("visible"); });
addEventListener("pageshow", () => rcResume("pageshow"));
addEventListener("focus", () => rcResume("focus"));
addEventListener("online", () => rcResume("online"));
setInterval(() => { if (!window.PCC_PANEL && document.visibilityState !== "hidden") RCON.tick(); }, 2000);

function send(a, p = {}, reply = true) {
  if (!ws || ws.readyState !== 1) { if (reply) toast("Sem conexão com o PC", "bad"); return Promise.reject(new Error("offline")); }
  const msg = { t: "req", a, p };
  if (!reply) { ws.send(JSON.stringify(msg)); return Promise.resolve(); }
  msg.id = nextId++;
  ws.send(JSON.stringify(msg));
  return new Promise((resolve, reject) => {
    pending.set(msg.id, { resolve, reject });
    setTimeout(() => { if (pending.delete(msg.id)) reject(new Error("sem resposta")); }, 8000);
  });
}
// Ícone real do app (rota /icon/<id>, autenticada pela chave do welcome). A letra/emoji continua no lugar até a imagem carregar
// e é o que fica se não houver ícone ou der erro.
let iconKey = "";
const iconOk = new Set();   // ids que já carregaram: listas refeitas a cada segundo já nascem com a imagem (sem piscar)
const iconSrc = (id) => PCL.url(`/icon/${encodeURIComponent(id)}?k=${encodeURIComponent(iconKey)}`);
function setAppIcon(el, id) {
  if (!el || !id || !iconKey || el.dataset.ic === id) return;
  el.dataset.ic = id;
  const img = new Image();
  img.className = "aic"; img.alt = ""; img.decoding = "async";
  img.onload = () => { iconOk.add(id); if (el.dataset.ic === id) { el.classList.add("has-ic"); el.replaceChildren(img); } };
  img.src = iconSrc(id);
}
// marcador de ícone dentro de um HTML montado em texto: <i class="gic" data-icon="ID"></i>; fica escondido até a imagem carregar
const gic = (id) => (!id || !iconKey ? "" : iconOk.has(id)
  ? `<i class="gic has-ic" data-ic="${esc(id)}" data-icon="${esc(id)}"><img class="aic" alt="" src="${iconSrc(id)}"></i>`
  : `<i class="gic" data-icon="${esc(id)}"></i>`);
const hydrateIcons = (root) => root && root.querySelectorAll("[data-icon]").forEach((el) => setAppIcon(el, el.dataset.icon));
function act(a, p, label) {
  buzz();
  return send(a, p).then((d) => { if (label) toast(label, "ok"); return d; }).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); });
}

function onMsg(m) {
  switch (m.t) {
    case "paired": pairTok = m.token; $("login").classList.add("hidden"); break;   // o token nunca aparece na tela; o welcome (pc_id) diz de qual PC ele é
    case "welcome":
      if (m.icon_key) iconKey = m.icon_key;   // o welcome parcial do aviso de página nova não traz a chave: ela fica guardada
      // página nova no PC: recarrega (o app reconecta sozinho e nunca baixaria o HTML de novo)
      // PC que não é o de origem do app (outro endereço) não decide a versão da página: senão recarregaria em laço
      const own = PCL.isOrigin();
      if (own && m.web && pageBuild && m.web !== pageBuild) {
        // no máximo 1 recarga a cada 30 s (cache teimoso não vira laço)
        let last = 0; try { last = +sessionStorage.getItem("pcc.reloadAt") || 0; } catch {}
        if (Date.now() - last > 30000) { try { sessionStorage.setItem("pcc.reloadAt", String(Date.now())); } catch {} location.reload(); return; }
      }
      if (!own && !m.version) return;   // welcome parcial (aviso de página nova, sem "version") de outro PC: não decide versão, é ignorado
      if (!own && (m.proto || 0) < PCL.MIN_PROTO) {
        RCON.stop(); setDot("", "PC com versão antiga");
        pcFail("old"); return;
      }
      if (fb && fb.ids[fb.i] !== PCL.active().id) {   // plano B: o token de OUTRA entrada do endereço foi aceito → é esse PC
        const id = fb.ids[fb.i]; fb = null; fbTok = null;
        if (m.pc_id) PCL.update(id, { pcid: m.pc_id });
        try { sessionStorage.setItem("pcc.autosw", JSON.stringify({ at: Date.now(), id })); } catch {}
        pcActivate(id); location.reload(); return;
      }
      fb = null; fbTok = null;
      if (pairTok) {   // código aceito: o token vai para a entrada do pc_id que respondeu (nunca para um PC diferente)
        const tk = pairTok, a0 = PCL.active(), r = pcpResolvePaired(PCL.list(), a0.id, m.pc_id); pairTok = null;
        if (r.create) {
          try { const e = PCL.add({ name: m.pc_name || "PC", base: a0.base, pcid: m.pc_id }); PCL.setToken(tk, e.id); pcActivate(e.id); location.reload(); } catch { RCON.stop(); pcFail("other"); }
          return;
        }
        PCL.setToken(tk, r.id);
        if (r.id !== a0.id) {
          if (m.pc_id) PCL.update(r.id, { pcid: m.pc_id });
          const placeholder = !a0.pcid && !PCL.tokenOf(a0.id);
          pcActivate(r.id); if (placeholder) { PCL.remove(a0.id); PCH.remove(a0.id); }
          location.reload(); return;
        }
      }
      if (m.pc_id) {   // nunca misturar PCs: o endereço tem de continuar sendo o mesmo PC
        const a = PCL.active();
        if (a.pcid && a.pcid !== m.pc_id) {
          RCON.stop(); setDot("", "Outro PC neste endereço");
          pcFail("other"); return;
        }
        PCL.update(a.id, { pcid: m.pc_id, ...(m.pc_name && (a.name === "Este PC" || a.name === "PC") ? { name: m.pc_name } : {}) });
        if (typeof pcPaint === "function") pcPaint();
      }
      welcome = m; RCON.welcome(); autoNotice();
      if (typeof wpApply === "function") { wpApply(); wpPaint(); }
      if (typeof homeUpd === "function") homeUpd();   // PC novo: o que ele não tem fica "indisponível neste PC" no próprio lugar
      $("host").textContent = m.host; $("os").textContent = m.os;
      setDot("ok", "");
      renderPower(); loadDeck(); pollMixer(); loadTasks();
      if (vis("screen")) screenLoop();
      bootLine(`${m.host} conectado.`); bootDone(); if (window.__bootEnd) window.__bootEnd();
      if (typeof BK !== "undefined") BK.welcome();
      snd("on"); wasOnline = true;
      if (m.features?.notif) subNotif();
      libT = 0; if (vis("games")) loadGamesExtra();
      CONN = `${m.pc_name || m.host} · servidor ${m.version} · ${new URL(PCL.base()).host}`; showConn();
      break;
    case "res": {
      const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
      m.ok ? p.resolve(m.d) : p.reject(new Error(m.e || "falhou"));
      break;
    }
    case "stats": state.stats = m.d; statsT = performance.now(); renderStats(); break;
    case "pomo": pomoSet(m.d); break;
    case "timers": tmSet(m.d); break;
    case "noise": nzSet(m.d); break;
    case "cowork": cwSet(m.d); break;
    case "workstream": lumeWork(m.d); break;
    case "now": state.now = m.d; state.nowT = performance.now(); renderNow(); break;
    case "art": state.art = { [m.id]: "data:image/jpeg;base64," + m.jpg }; renderNow(); break;
    case "games": state.games = m.d; state.gamesT = performance.now(); renderGames(); break;
    case "dota": dotaSet(m.d, m.auto_open, m.img_key); break;
    case "weather": wxSet(m.d); break;
    case "steam": steamSet(m.d); break;
    case "trello": trelloSet(m.d); break;
    case "linkask": linkAskSet(m.d); break;
    case "monday": mondaySet(m.d); break;
    case "reminders": remSet(m.d); break;
    case "battery": batSet(m.d); break;
    case "claude": clSet(m.d); break;
    case "agenda": agSet(m.d); break;
    case "wallpaper": if (m.d && welcome) { welcome.wp = { ...(welcome.wp || {}), v: m.d.v || "" }; wpApply(); wpPaint(); } break;
    case "gameart": state.gameart = { [m.id]: "data:image/jpeg;base64," + m.jpg }; renderGames(); break;
    case "event": lumeEvent(m, () => {
      if (m.kind === "pomo.done") { pomoDone(m); return; }
      if (m.kind === "timer.done") { tmDone(m); return; }
      if (m.kind === "reminder") { remEvent(m); return; }
      if (m.kind === "agenda.soon") { agNotice(m); return; }
      if (m.kind === "work.autolink") { linkAutoNotice(m); return; }
      if (m.kind === "notif") { const rec = homeNotifPush(m); snd("note"); notify(`${m.app}: ${m.title}`, m.body, "pcn-" + m.app); if (!lumeCap) toastNotif(rec); return; }
      if (m.kind === "steam.done" && prefs.alerts.download) { snd("note"); notify("Download da Steam concluído", m.name, "steam-" + m.appid); toast("Steam: " + m.name + " terminou de baixar", "ok"); return; }
      if (m.kind === "download" && prefs.alerts.download) notify("Download concluído", m.name + (m.size ? ` · ${fmtBytes(m.size)}` : ""), "dl");
      if (m.kind === "export" && prefs.alerts.export) exportNotice(m);
      if (m.kind === "alert" && m.sub === "battery") { if (!impAlert(m)) batNotice(m); }
      else if (m.kind === "alert" && prefs.alerts.misplaced) { if (!impAlert(m)) misplacedNotice(m); }
      if (m.kind === "focus.summary") focusSummary(m);
      if (m.kind === "trello.digest" && prefs.alerts.trello) trelloDigest(m);
      if (m.kind === "monday.digest" && prefs.alerts.monday) mondayDigest(m);
    });
      break;
  }
}

let downAt = 0, lastDot = null, bnStuck = false;   // downAt = desde quando não há conexão (0 = conectado)
function setDot(cls, text) {
  $("dot").className = $("dot2").className = "dot " + cls;
  $("via").textContent = text || viaName();
  if (cls === "ok") downAt = 0; else if (!downAt) downAt = Date.now();
  lastDot = { cls, text };
  const b = $("banner"), wait = cls === "wait";
  b.classList.toggle("hidden", cls === "ok" || !$("login").classList.contains("hidden") || !$("pc-fail").classList.contains("hidden"));
  b.setAttribute("role", "status");
  bnStuck = pcStuck(downAt, Date.now());
  const stuck = bnStuck && (wait || !text || /^Reconectando/.test(text)), back = stuck && pcBackTarget(PCL.list(), PCL.active().id, store.get("pcprev", null));
  b.innerHTML = stuck ? `<span class="bn-t">${esc("Não consegui falar com " + PCL.active().name)}</span><button type="button" class="bn-b" id="bn-now">Tentar agora</button>${back ? `<button type="button" class="bn-b" id="bn-back" data-id="${esc(back.id)}">${esc((back.prev ? "Voltar para " : "Ir para ") + back.name)}</button>` : ""}`
    : `<span class="bn-t">${esc(wait ? (welcome.host && RCON.fails ? "Reconectando…" : "Conectando ao PC…") : (text || "Desconectado"))}</span><button type="button" class="bn-b" id="bn-now">Tentar agora</button>`;
  micFabPaint();
}
// passou de 15 s sem conexão: a faixa ganha "Não consegui falar com X" e o botão de voltar (setDot só roda a cada tentativa)
setInterval(() => { if (!window.PCC_PANEL && lastDot && downAt && pcStuck(downAt, Date.now()) !== bnStuck) setDot(lastDot.cls, lastDot.text); }, 2000);
// tela de PC que recusou: texto por motivo + Voltar (PC anterior) + Meus PCs
function pcFail(kind) {
  const a = PCL.active(), i = pcFailInfo(kind, a.name), t = pcBackTarget(PCL.list(), a.id, store.get("pcprev", null));
  bootDone(true); if (window.__bootEnd) window.__bootEnd(); $("banner").classList.add("hidden");
  $("pf-t").textContent = i.title; $("pf-m").textContent = i.msg;
  const bk = $("pf-back"); bk.classList.toggle("hidden", !t);
  if (t) { bk.textContent = (t.prev ? "Voltar para " : "Ir para ") + t.name; bk.dataset.id = t.id; }
  $("pf-pair").classList.toggle("hidden", kind !== "token");
  $("pc-fail").classList.remove("hidden");
}
$("pf-back").onclick = () => pcSwitch($("pf-back").dataset.id);
$("pf-pcs").onclick = () => pcOpen(false);
$("pf-pair").onclick = () => { $("pc-fail").classList.add("hidden"); showLogin(`Digite o código de 6 dígitos que aparece no painel de "${PCL.active().name}".`); };

function showLogin(msg) {
  bootDone(true); if (window.__bootEnd) window.__bootEnd(); $("banner").classList.add("hidden");
  $("login").classList.remove("hidden");
  if (msg) $("login-msg").textContent = msg;
  $("token").value = ""; $("code").value = "";
  setTimeout(() => (loginTok ? $("token") : $("code")).focus(), 50);
}
let loginTok = false;   // false = código do painel (padrão); true = token colado
$("login-alt").onclick = () => {
  loginTok = !loginTok;
  $("code").classList.toggle("hidden", loginTok); $("token").classList.toggle("hidden", !loginTok);
  $("login-alt").textContent = loginTok ? "Usar código" : "Usar token";
  (loginTok ? $("token") : $("code")).focus();
};
$("login-form").onsubmit = (e) => {
  e.preventDefault();
  if (loginTok) {
    const t = $("token").value.trim(); if (!t) return;
    PCL.setToken(t); $("login").classList.add("hidden"); connect();
    return;
  }
  const c = $("code").value.replace(/\D/g, "");
  if (c.length !== 6) { $("login-msg").textContent = "Digite os 6 dígitos do código."; return; }
  $("login").classList.add("hidden"); connect(c);
};
$("b-logout").onclick = () => { PCL.setToken(""); if (ws) { const s = ws; ws = null; s.close(); } showLogin(); };



"use strict";
// ---------------------------------------------------------------- loop de tela
setInterval(() => {
  if (vis("media")) tickProgress();
  if (vis("games") && state.games?.game) renderGames();
}, 1000);

// tamanho da tela em Ajustes > Conexão (ajuda a acertar o layout de cada aparelho)
let CONN = "";
function showConn() { $("conn-info").textContent = [CONN, `tela ${innerWidth}×${innerHeight}`].filter(Boolean).join(" · "); }
addEventListener("resize", showConn); showConn();
if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
// visual: cor do terminal e efeito de tubo
// (tema, cor do terminal, modo e destaque: lidos em window.pccTheme, no <head>, antes da primeira pintura)
Object.assign(prefs, pccTheme.prefs); prefs.crt = store.get("crt", true);
function syncChrome() {
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (vis("dash")) drawSparks();
}
pccTheme.onScheme = syncChrome;   // modo automático: o aparelho trocou claro/escuro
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
$("themes").onclick = (e) => { const b = e.target.closest("[data-variant]"); if (!b) return; buzz(8); prefs.variant = b.dataset.variant; store.set("variant", prefs.variant); applyTheme(); };
$("ap-theme").onclick = (e) => { const b = e.target.closest("[data-pick]"); if (!b) return; buzz(8); prefs.theme = b.dataset.pick; store.set("theme", prefs.theme); applyTheme(); };
$("ap-mode").onclick = (e) => { const b = e.target.closest("[data-mode]"); if (!b) return; buzz(8); prefs.mode = b.dataset.mode; store.set("mode", prefs.mode); applyTheme(); };
$("ap-accent").onclick = (e) => { const b = e.target.closest("[data-accent]"); if (!b) return; buzz(8); prefs.accent = b.dataset.accent; store.set("accent", prefs.accent); applyTheme(); };
bindSwitch("sw-crt", "crt", applyTheme);
bindSwitch("sw-deckauto", "deckAuto", () => { lastApp = null; });
bindSwitch("sw-dotaopen", "dotaOpen");
bindSwitch("sw-snd", "snd", () => snd("ok"));
bindSwitch("sw-pcnotif", "pcnotif", () => { if (ws && welcome.features?.notif) subNotif(); });
/* BKP:begin */
// Backup do estado do aparelho NO PC (devbackup.py). Só as chaves da lista fechada DEVKEYS (espelha devbackup.KEYS); nunca token,
// pcs (endereços), pend, panel nem chaves por PC. devid/devname/bklast/bkskip ficam fora do backup (são deste aparelho).
const BK = (() => {
  const KEYS = DEVKEYS;   // lista única (bloco KEYS): o backup e a exportação completa usam a mesma
  // "personalizou?": o que o app grava sozinho na 1ª abertura (tab, views, layouts só com o Padrão) e a memória de navegação NÃO contam
  const PERS = ["theme", "variant", "mode", "accent", "crt", "home", "nav", "mascot", "alerts", "snd", "vib", "wake", "dock", "idleMode", "land", "sens", "scrFast", "micFab", "micfab", "lumepos", "dotaOpen", "deckAuto", "pcnotif"];
  const DELAY = 8000;
  const pad = (n) => String(n).padStart(2, "0");
  const dt = (s) => { const d = new Date(s * 1000); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const capture = () => { const d = {}; for (const k of KEYS) { const v = store.get(k, null); if (v !== null) d[k] = v; } return d; };
  const isDefault = (d) => !PERS.some((k) => k in d) && !(d.layouts && Array.isArray(d.layouts.list) && d.layouts.list.length > 1);
  const devId = () => {
    const id = store.get("devid", "");
    if (typeof id === "string" && /^[0-9a-f]{32}$/.test(id)) return id;
    const n = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    store.set("devid", n); return n;
  };
  const ua = navigator.userAgent;
  const defName = () => /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : "Aparelho";
  const name = () => { const n = store.get("devname", ""); return typeof n === "string" && n.trim() ? n.trim().slice(0, 40) : defName(); };
  let timer = 0, ready = false, restoring = false, lastSent = null, info = null, cur = null;
  const feat = () => !!(welcome && welcome.features && welcome.features.devbk);
  const can = () => feat() && ws && ws.readyState === 1;
  const lastAt = () => { const v = store.get("bklast", null); return v && typeof v.at === "number" ? v.at : null; };

  function load() {
    if (!can()) return Promise.resolve(null);
    return send("devbk.info", { id: devId() }).then((r) => { info = r; paint(); return r; }).catch(() => null);
  }
  function push(manual) {
    clearTimeout(timer); timer = 0;
    if (restoring || !can() || !ready) return Promise.resolve(false);
    const d = capture();
    if (isDefault(d)) return Promise.resolve(false);   // nunca manda estado vazio/padrão: não pisa no backup bom
    const sig = name() + JSON.stringify(d);
    if (!manual && sig === lastSent) return Promise.resolve(false);
    lastSent = sig;
    return send("devbk.save", { id: devId(), name: name(), data: d, prev: lastAt() }).then((r) => {
      if (r && typeof r.at === "number") store.set("bklast", { at: r.at });
      return load().then(() => true);
    }).catch((e) => { lastSent = null; if (manual) toast(e && e.message === "offline" ? "Sem conexão com o PC" : "Não consegui guardar o backup", "bad"); return false; });
  }
  const sched = () => { if (restoring || !ready) return; clearTimeout(timer); timer = setTimeout(() => push(false), DELAY); };
  function paint() {
    const el = $("bk-last"); if (!el) return;
    const own = info && info.own && info.own[0];
    el.textContent = !feat() ? "Este PC não tem o backup (atualize o servidor)" : own ? `última cópia ${dt(own.at)}` : isDefault(capture()) ? "Sem cópia ainda (aguardando suas configurações)" : "Sem cópia ainda";
    if ($("bk-name") && document.activeElement !== $("bk-name")) $("bk-name").value = name();
    ["bk-now", "bk-ver", "bk-oth"].forEach((i) => { if ($(i)) $(i).disabled = !feat(); });
  }
  // aplica uma cópia: grava direto no localStorage (sem passar pelo espelho do layout) e recarrega
  function apply(data, at, full) {
    restoring = true; clearTimeout(timer);
    try { LAY.flush(); } catch {}
    for (const k of KEYS) {
      try { if (k in data) localStorage.setItem("pcc." + k, JSON.stringify(data[k])); else if (full) localStorage.removeItem("pcc." + k); } catch {}
    }
    try { if (typeof at === "number") localStorage.setItem("pcc.bklast", JSON.stringify({ at })); localStorage.removeItem("pcc.bkskip"); } catch {}
    location.reload();
  }
  function fetchApply(arg, full) {
    $("bkp-msg").textContent = "Restaurando…";
    return send("devbk.get", arg).then((r) => apply(r.data, arg.ref ? undefined : r.at, full)).catch((e) => { $("bkp-msg").textContent = (e && e.message) || "Não consegui restaurar"; });
  }
  // ---- diálogo
  const close = () => $("bkp").classList.add("hidden");
  function show(mode, title, text, items, acts, kind) {
    $("bkp-h").textContent = title; $("bkp-p").textContent = text; $("bkp-msg").textContent = "";
    $("bkp-list").innerHTML = items.map((it, i) => `<button class="btn bkp-i" type="button" data-i="${i}">${esc(it.t)}</button>`).join("");
    $("bkp-acts").innerHTML = acts.map((a) => `<button class="btn${a.p ? " primary" : ""}" type="button" data-a="${a.id}">${esc(a.t)}</button>`).join("");
    cur = { mode, items, kind }; $("bkp").classList.remove("hidden");
  }
  function fresh(r) {   // 1ª abertura sem personalização: oferece o que existe no PC
    const own = r.own && r.own[0], oth = r.others || [];
    if (own) {
      show("own", "Encontrei suas configurações", `Encontrei suas configurações de ${dt(own.at)} neste PC. Restaurar?`, [], [{ id: "skip", t: "Começar do zero" }, { id: "own", t: "Restaurar", p: 1 }]);
    } else if (oth.length) {   // pareamento/identidade perdidos: cópias existentes deste PC, pelo nome do aparelho
      show("new", "Backups neste PC", "Não achei cópia deste aparelho, mas este PC guarda cópias de outros. Escolha uma para usar aqui, ou comece do zero.",
        oth.map((o) => ({ t: `${o.name} · ${dt(o.at)}`, ref: o.ref })), [{ id: "skip", t: "Começar do zero", p: 1 }]);
    } else ready = true;
  }
  function welcomeHook() {
    ready = false; if (!can()) return;
    send("devbk.info", { id: devId() }).then((r) => {
      info = r; paint();
      const d = capture();
      if (isDefault(d) && !store.get("bkskip", false) && ((r.own && r.own.length) || (r.others && r.others.length))) { fresh(r); return; }
      ready = true; if (!isDefault(d)) sched();
    }).catch(() => { ready = true; });
  }
  async function open(kind) {
    await push(true);   // o estado de agora vai para o PC antes de qualquer troca
    const r = await load(); if (!r) { toast("Sem conexão com o PC", "bad"); return; }
    if (kind === "ver") {
      show("pick", "Restaurar uma versão", (r.own || []).length ? "Cópias deste aparelho, da mais nova para a mais antiga." : "Este aparelho ainda não tem cópia no PC.",
        (r.own || []).map((o, i) => ({ t: `${dt(o.at)}${i === 0 ? " (a mais recente)" : ""}`, at: o.at })), [{ id: "close", t: "Fechar", p: 1 }], kind);
    } else {
      show("pick", "Copiar de outro aparelho", (r.others || []).length ? "Escolha de qual aparelho copiar as configurações." : "Este PC não tem cópia de outro aparelho.",
        (r.others || []).map((o) => ({ t: `${o.name} · ${dt(o.at)}`, ref: o.ref })), [{ id: "close", t: "Fechar", p: 1 }], kind);
    }
  }
  if (!window.PCC_PANEL) {
    const set = store.set.bind(store), del = store.del.bind(store);
    store.set = (k, v) => { set(k, v); if (KEYS.includes(k)) sched(); };
    store.del = (k) => { del(k); if (KEYS.includes(k)) sched(); };
    addEventListener("pagehide", () => { if (timer) push(false); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) push(false); });
    $("bkp-list").onclick = (e) => {
      const b = e.target.closest("[data-i]"); if (!b || !cur) return; const it = cur.items[+b.dataset.i]; if (!it) return;
      const go = () => it.ref ? fetchApply({ ref: it.ref }, cur.mode !== "new") : fetchApply({ id: devId(), at: it.at }, true);
      if (cur.mode === "new") { go(); return; }
      const kind = cur.kind;
      show("confirm", "Restaurar esta cópia?", `${it.t}. Os ajustes atuais deste aparelho serão trocados (uma cópia deles continua no PC).`, [],
        [{ id: "back", t: "Voltar" }, { id: "go", t: "Restaurar", p: 1 }], kind);
      cur.go = go;
    };
    $("bkp-acts").onclick = (e) => {
      const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
      if (a === "skip") { store.set("bkskip", true); ready = true; close(); }
      else if (a === "own") fetchApply({ id: devId() }, false);
      else if (a === "go" && cur && cur.go) cur.go();
      else if (a === "back" && cur) open(cur.kind);
      else if (a === "close") close();
    };
    $("bk-now").onclick = async () => { buzz(8); if (await push(true)) toast("Backup feito", "ok"); };
    $("bk-ver").onclick = () => { buzz(8); open("ver"); };
    $("bk-oth").onclick = () => { buzz(8); open("oth"); };
    $("bk-name").onchange = () => { store.set("devname", $("bk-name").value.trim().slice(0, 40)); push(true); };
  }
  return { welcome: welcomeHook, paint, push, isDefault, capture, KEYS, PERS };
})();
/* BKP:end */
applyTheme();
showView(prefs.tab == "apps" ? "deck" : prefs.tab);
handleShared();
renderPower();
applyWake();
if (!window.PCC_PANEL) {
  let pend = null;
  try { pend = JSON.parse(sessionStorage.getItem("pcc.pend") || "null"); sessionStorage.removeItem("pcc.pend"); } catch {}
  if (pend && pend.id === PCL.active().id && /^\d{6}$/.test(pend.code)) connect(pend.code); else connect();
  if (!pend) makeAutoPc({
    enabled: () => prefs.pcauto, activeId: () => PCL.active().id, list: () => PCL.list(),
    recent: () => { try { const f = JSON.parse(sessionStorage.getItem("pcc.autosw") || "null"); return !!f && Date.now() - f.at < 60000; } catch { return false; } },
    setT: (f, ms) => setTimeout(f, ms), connected: () => RCON.ok, fatal: () => !$("login").classList.contains("hidden") || !$("pc-fail").classList.contains("hidden") || /^(Origem|Token|Outro PC|PC com versão|Endereço)/.test($("via").textContent),
    probe: pcProbe,
    onSwitch: (e) => { try { sessionStorage.setItem("pcc.autosw", JSON.stringify({ at: Date.now(), id: e.id })); } catch {} pcActivate(e.id); location.reload(); },
  }).run();
}

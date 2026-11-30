"use strict";
// ---------------------------------------------------------------- Atalhos / Sistema
function renderPower() {
  $("tmr-sec").classList.toggle("hidden", !welcome.power);
  // [ação, rótulo, pede confirmação, perigoso]
  const items = [["lock", "Bloquear o PC", false, false]];
  if (welcome.power) items.push(["monitor_off", "Desligar monitor", false, false], ["sleep", "Suspender", true, false],
    ["restart", "Reiniciar", true, true], ["shutdown", "Desligar", true, true], ["cancel", "Cancelar desligamento", false, false]);
  $("power").innerHTML = items.map(([a, l, c, d]) => `<button class="tile${d ? " danger" : ""}" data-power="${a}" data-label="${l}"${c ? ' data-confirm="1"' : ""}>${l}${d ? "…" : ""}</button>`).join("");
}
// o Windows mostra a contagem; o servidor não informa o tempo restante, então só avisamos que o pedido foi feito
function pwrReq(label) { $("pwr-req-t").textContent = label === "Reiniciar" ? "Reinício pedido" : "Desligamento pedido"; $("pwr-req").classList.remove("hidden"); }
const pwrCancel = (label) => { buzz(); return send("power", { action: "cancel" }).then(() => { toast(label, "ok"); $("pwr-req").classList.add("hidden"); }).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); }); };
$("pwr-req-cancel").onclick = () => pwrCancel("Desligamento cancelado");
let confirmFn = null;
function confirmAsk(q, fn) { $("confirm-q").textContent = q; confirmFn = fn; $("confirm").classList.remove("hidden"); }
$("confirm-no").onclick = () => { $("confirm").classList.add("hidden"); confirmFn = null; };
$("confirm-yes").onclick = () => { $("confirm").classList.add("hidden"); const f = confirmFn; confirmFn = null; f && f(); };

document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-launch],button[data-power],button[data-act],.tiles button[data-key]");
  if (!b) return;
  const label = b.dataset.label || b.textContent.trim();
  let run;
  if (b.dataset.launch) run = () => act("app.launch", { id: b.dataset.launch }, "Abrindo " + label);
  else if (b.dataset.power === "cancel") run = () => pwrCancel(label);
  else if (b.dataset.power === "restart" || b.dataset.power === "shutdown") run = () => { buzz(); return send("power", { action: b.dataset.power }).then(() => { toast(label, "ok"); pwrReq(label); }).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); }); };
  else if (b.dataset.power) run = () => act("power", { action: b.dataset.power }, label);
  else if (b.dataset.act) run = () => act(b.dataset.act, {}, label);
  else run = () => act("key.press", { keys: b.dataset.key }, label);
  b.dataset.confirm ? confirmAsk(label + "?", run) : run();
});

// ---------------------------------------------------------------- Mouse (touchpad)
(() => {
  const pad = $("pad"), sb = $("scrollbar");
  const pts = new Map();             // pointerId -> {x, y, x0, y0, t0}
  let mode = null;                   // "move" | "scroll" | "drag"
  let acc = { x: 0, y: 0 }, sacc = { x: 0, y: 0 }, moved = false, maxPts = 0, lastTapT = 0, raf = 0;
  const TAP_MS = 220, TAP_PX = 10;

  function flush() {
    raf = 0;
    const dx = Math.trunc(acc.x), dy = Math.trunc(acc.y);
    if (dx || dy) { acc.x -= dx; acc.y -= dy; send("mouse.move", { dx, dy }, false).catch(() => {}); }
    const sx = Math.trunc(sacc.x), sy = Math.trunc(sacc.y);
    if (sx || sy) { sacc.x -= sx; sacc.y -= sy; send("mouse.scroll", { dx: sx, dy: sy }, false).catch(() => {}); }
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(flush); };
  const accel = (d, dt) => { const v = Math.abs(d) / Math.max(dt, 1); return d * prefs.sens * (1 + Math.min(v, 3) * 0.9); };

  function down(e) {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    const now = performance.now();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, t0: now });
    maxPts = Math.max(maxPts, pts.size);
    if (pts.size === 1) {
      moved = false;
      // toque duplo e arraste = segurar o botão esquerdo
      if (now - lastTapT < 300) { lastTapT = 0; mode = "drag"; pad.classList.add("drag"); send("mouse.button", { button: "left", state: "down" }, false).catch(() => {}); buzz(20); }
      else mode = "move";
    } else if (pts.size === 2 && mode !== "drag") mode = "scroll";
  }
  function move(e) {
    const p = pts.get(e.pointerId); if (!p) return;
    e.preventDefault();
    const now = performance.now(), dx = e.clientX - p.x, dy = e.clientY - p.y, dt = now - p.t;
    p.x = e.clientX; p.y = e.clientY; p.t = now;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > TAP_PX) moved = true;
    if (mode === "scroll") {
      if (pts.size < 2) return;
      sacc.y += -dy * 6 / pts.size; sacc.x += dx * 6 / pts.size;   // média dos dois dedos; 120 = 1 "clique" da roda
    } else { acc.x += accel(dx, dt); acc.y += accel(dy, dt); }
    schedule();
  }
  function up(e) {
    const p = pts.get(e.pointerId); if (!p) return;
    pts.delete(e.pointerId);
    if (pts.size) return;
    const quick = performance.now() - p.t0 < TAP_MS + (maxPts > 1 ? 80 : 0);
    if (mode === "drag") {
      send("mouse.button", { button: "left", state: "up" }, false).catch(() => {});
      pad.classList.remove("drag");
    } else if (!moved && quick && e.type !== "pointercancel") {
      if (maxPts >= 2) { send("mouse.button", { button: "right" }, false).catch(() => {}); buzz(); }
      else {
        // clique já; um 2º toque logo depois vira arraste
        lastTapT = performance.now();
        send("mouse.button", { button: "left" }, false).catch(() => {}); buzz(8);
      }
    }
    mode = null; maxPts = 0;
  }
  pad.addEventListener("pointerdown", down);
  pad.addEventListener("pointermove", move);
  pad.addEventListener("pointerup", up);
  pad.addEventListener("pointercancel", up);
  pad.addEventListener("contextmenu", (e) => e.preventDefault());

  // faixa da direita = rolagem com um dedo
  let sy = null;
  sb.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); sb.setPointerCapture(e.pointerId); sy = e.clientY; });
  sb.addEventListener("pointermove", (e) => { if (sy === null) return; e.stopPropagation(); sacc.y += -(e.clientY - sy) * 8; sy = e.clientY; schedule(); });
  const sbEnd = (e) => { e.stopPropagation(); sy = null; };
  sb.addEventListener("pointerup", sbEnd); sb.addEventListener("pointercancel", sbEnd);

  // botões físicos: segurar = arrastar
  const hold = (id, button) => {
    const b = $(id);
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add("held"); buzz(8);
      send("mouse.button", { button, state: "down" }, false).catch(() => {}); });
    const rel = () => { if (!b.classList.contains("held")) return; b.classList.remove("held"); send("mouse.button", { button, state: "up" }, false).catch(() => {}); };
    b.addEventListener("pointerup", rel); b.addEventListener("pointercancel", rel);
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  hold("mb-left", "left"); hold("mb-mid", "middle"); hold("mb-right", "right");
})();

// ---------------------------------------------------------------- Teclado
const mods = new Set();
function withMods(key) { return mods.size ? [...mods, key].join("+") : key; }
function clearMods() { mods.clear(); document.querySelectorAll(".key.mod").forEach((b) => b.classList.remove("on")); }
document.querySelectorAll(".key.mod").forEach((b) => (b.onclick = () => {
  buzz(8); const m = b.dataset.mod; mods.has(m) ? mods.delete(m) : mods.add(m); b.classList.toggle("on", mods.has(m));
}));
document.querySelectorAll(".keys .key[data-key]").forEach((b) => {
  b.addEventListener("pointerdown", (e) => e.preventDefault()); // não tira o foco do teclado do Android
  b.onclick = () => { buzz(8); send("key.press", { keys: withMods(b.dataset.key) }, false).catch(() => toast("Sem conexão", "bad")); clearMods(); };
});
// Alt+Tab: segura Alt; cada toque avança; solta Alt 1,2 s depois do último toque
(() => {
  let t = null; const b = $("alttab");
  b.addEventListener("pointerdown", (e) => e.preventDefault());
  b.onclick = () => {
    buzz(8);
    if (!t) send("key.down", { key: "alt" }, false).catch(() => {});
    send("key.press", { keys: "tab" }, false).catch(() => {});
    clearTimeout(t); t = setTimeout(() => { send("key.up", { key: "alt" }, false).catch(() => {}); t = null; }, 1200);
  };
})();

// O texto digitado no teclado do Android é comparado com o anterior:
// apaga o que mudou e digita o novo (funciona com autocorretor/composição).
(() => {
  const kbd = $("kbd"), btn = $("kb-btn");
  let last = "";
  btn.addEventListener("pointerdown", (e) => e.preventDefault());
  btn.onclick = () => {
    if (document.activeElement === kbd) { kbd.blur(); return; }
    kbd.value = last = ""; kbd.focus(); buzz(8);
  };
  kbd.addEventListener("focus", () => btn.classList.add("on"));
  kbd.addEventListener("blur", () => btn.classList.remove("on"));
  kbd.addEventListener("keydown", (e) => {
    // teclas que não geram texto (Enter, Backspace com campo vazio, setas de teclado físico)
    const special = { Enter: "enter", Tab: "tab", Escape: "esc", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    if (special[e.key]) { e.preventDefault(); send("key.press", { keys: withMods(special[e.key]) }, false).catch(() => {}); clearMods(); kbd.value = last = ""; return; }
    if (e.key === "Backspace" && !kbd.value) { e.preventDefault(); send("key.press", { keys: withMods("backspace") }, false).catch(() => {}); }
  });
  kbd.addEventListener("input", () => {
    const v = kbd.value;
    let i = 0; while (i < v.length && i < last.length && v[i] === last[i]) i++;
    const del = [...last.slice(i)].length, add = v.slice(i);
    last = v;
    if (mods.size && add.length === 1 && /[a-z0-9]/i.test(add) && !del) {
      send("key.press", { keys: withMods(add.toLowerCase()) }, false).catch(() => {}); clearMods();
      kbd.value = last = ""; return;
    }
    const text = "\b".repeat(del) + add;
    if (text) send("key.text", { text }, false).catch(() => toast("Sem conexão", "bad"));
    // limpa o campo no fim de cada palavra para ele não crescer sem parar
    if (/\s$/.test(v) && v.length > 40) kbd.value = last = "";
  });
})();

// ---------------------------------------------------------------- Botões (deck)
let deckData = null, deckEdit = false, deckFocusPage = -1;
prefs.deckPage = store.get(pk("deckPage"), store.get("deckPage", 0));
const DECK_COLORS = ["", "#58a6ff", "#50c878", "#f0b446", "#eb5757", "#aa82ff", "#5865f2", "#ff7ab6", "#3dd6d0"];
const clone = (o) => JSON.parse(JSON.stringify(o));
// ícone só em texto: emoji colorido é removido; sem ícone, usa as iniciais do nome
const NO_EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;
const deckIcon = (b) => (b.icon || "").replace(NO_EMOJI, "").trim()
  || (b.label || "?").replace(NO_EMOJI, "").split(/[\s:/]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
// ícones desenhados: web/icons/lucide.svg (<symbol id="ic-nome">), carregado uma vez e embutido na página.
// O botão guarda só o nome ("svg"); sem o arquivo ou sem o nome, fica a sigla de texto.
let svgNames = [];
const SVG_NAME = /^[a-z0-9-]{1,40}$/;
const deckSvg = (b) => (b.svg && svgNames.includes(b.svg) ? `<svg class="isvg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-${b.svg}"/></svg>` : "");
// botão sem desenho salvo: ícone padrão do tipo (nunca sem ícone); só cai na sigla de texto se o sprite não carregou
const TYPE_ICON = { keys: "square-dashed", text: "type", action: "wand-sparkles", shortcut: "package", macro: "layers" };
const deckGlyph = (b) => deckSvg(b) || deckSvg({ svg: TYPE_ICON[b.type] || "square-dashed" }) || esc(deckIcon(b));
// atalho legível ("ctrl+shift+z" -> "Ctrl+Shift+Z") só para o tipo keys; o nome perde o "(atalho)" repetido no fim
const deckKeys = (b) => (b.type === "keys" && b.value ? String(b.value).split("+").map((k) => (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1))).join("+") : "");
const deckName = (b) => { const m = /^(.*\S)\s*\(([^()]*)\)\s*$/.exec(b.label || ""); return m && b.type === "keys" && m[2].toLowerCase() === String(b.value).toLowerCase() ? m[1] : (b.label || ""); };
fetch("icons/lucide.svg").then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => {
  const doc = new DOMParser().parseFromString(t, "image/svg+xml"), root = doc.documentElement;
  if (root.nodeName !== "svg") return;
  root.querySelectorAll("script, foreignObject").forEach((n) => n.remove());
  const sprite = document.importNode(root, true);
  sprite.setAttribute("aria-hidden", "true"); sprite.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.prepend(sprite);
  svgNames = [...sprite.querySelectorAll("symbol[id^='ic-']")].map((s) => s.id.slice(3)).filter((n) => SVG_NAME.test(n)).sort();
  if (deckData) renderDeck();
}).catch(() => {});
async function loadDeck() { try { deckData = await send("deck.get"); renderDeck(); } catch {} }
const deckPages = () => deckData?.deck?.pages || [];
function pageButtons(pg) {
  if (pg.auto === "shortcuts") return (welcome.shortcuts || []).map((x) => ({ label: x.name, type: "shortcut", value: x.id }));
  return pg.buttons || [];
}
// Botão liga/desliga com estado: só as ações cujo estado o PC já informa (mic.toggle = mudo do microfone, media.mute = mudo do PC); sem dado, sem marca
const DECK_ST = {
  "mic.toggle": () => (state.stats && state.stats.mic ? { on: !!state.stats.mic.muted, t: state.stats.mic.muted ? "mudo" : "ligado" } : null),
  "media.mute": () => (state.now && state.now.volume ? { on: !!state.now.volume.muted, t: state.now.volume.muted ? "mudo" : "com som" } : null),
};
const deckStOf = (b) => (b && b.type === "action" && DECK_ST[b.value] ? DECK_ST[b.value]() : null);
let deckStSig = "";
function renderDeck() {
  const pages = deckPages(); if (!pages.length) return;
  prefs.deckPage = Math.max(0, Math.min(prefs.deckPage, pages.length - 1));
  $("deck-pages").innerHTML = pages.map((pg, i) => `<button class="chip2${i === prefs.deckPage ? " on" : ""}" data-page="${i}"${i === deckFocusPage ? ' aria-label="' + esc(pg.name) + ', aberta pelo programa em foco"' : ""}>${esc(pg.name)}${i === deckFocusPage ? '<i class="pdot" aria-hidden="true"></i>' : ""}</button>`).join("")
    + (deckEdit ? '<button class="chip2 add" data-page="new">+ Página</button>' : "");
  const pg = pages[prefs.deckPage], btns = pageButtons(pg);
  deckStSig = btns.map((b) => { const t = deckStOf(b); return t ? t.t : ""; }).join("|");
  let html = btns.map((b, i) => { const st = deckStOf(b); return `<button class="dbtn${b.confirm ? " warn" : ""}" data-i="${i}"${st ? ` data-st="${st.on ? "on" : "off"}" aria-pressed="${st.on}"` : ""}${b.color ? ` style="--c:${esc(b.color)};--ic:${esc(b.color)}"` : ""}>
    <span class="di">${deckGlyph(b)}</span><span class="dl">${esc(deckName(b))}</span>${st ? `<span class="dst">${esc(st.t)}</span>` : ""}${deckKeys(b) ? `<span class="dsc">${esc(deckKeys(b))}</span>` : ""}</button>`; }).join("");
  if (deckEdit && !pg.auto) html += '<button class="dbtn add" data-i="new"><span class="di">+</span><span class="dl">Novo botão</span></button>';
  const dIcons = btns.map((b) => (b.type === "shortcut" ? (welcome.shortcuts || []).find((x) => x.id === b.value)?.icon : null));
  if (deckEdit && pg.auto) html += '<div class="empty full">Esta página mostra os programas do config.json do PC — edite lá.</div>';
  if (!btns.length && !deckEdit) html = `<div class="empty full">${pg.auto ? "Nenhum programa no config.json do PC" : "Página vazia. Toque em Editar para adicionar botões."}</div>`;
  $("deck-grid").innerHTML = html;
  dIcons.forEach((id, i) => { if (id) setAppIcon($("deck-grid").querySelector(`.dbtn[data-i="${i}"] .di`), id); });   // ícone do programa; sem ele fica o glifo
  $("deck-grid").classList.toggle("editing", deckEdit);
  $("deck-edit").textContent = deckEdit ? "Pronto" : "Editar";
  $("deck-editbar").classList.toggle("hidden", !deckEdit);
}
setInterval(() => {   // o estado muda no PC (ou em outro aparelho): refaz só quando a marca muda
  if (!vis("deck") || deckEdit || !deckData) return;
  const pg = deckPages()[prefs.deckPage]; if (!pg) return;
  const sig = pageButtons(pg).map((b) => { const t = deckStOf(b); return t ? t.t : ""; }).join("|");
  if (sig !== deckStSig) renderDeck();
}, 1000);
$("deck-pages").onclick = (e) => {
  const b = e.target.closest("[data-page]"); if (!b) return; buzz(8);
  if (b.dataset.page === "new") return editPage(-1);
  const i = +b.dataset.page;
  if (deckEdit && i === prefs.deckPage) return editPage(i);
  prefs.deckPage = i; store.set(pk("deckPage"), i); renderDeck();
};
$("deck-edit").onclick = () => { if (!deckData) return; deckEdit = !deckEdit; buzz(8); renderDeck(); };
$("deck-reset").onclick = () => confirmAsk("Voltar aos botões padrão?", async () => {
  try { deckData = await send("deck.reset"); prefs.deckPage = 0; renderDeck(); toast("Botões restaurados", "ok"); } catch (e) { toast(e.message, "bad"); }
});
$("deck-grid").onclick = (e) => {
  const el = e.target.closest(".dbtn"); if (!el) return;
  const pg = deckPages()[prefs.deckPage];
  if (deckEdit) { if (!pg.auto) editButton(el.dataset.i === "new" ? -1 : +el.dataset.i); return; }
  const i = +el.dataset.i, b = pageButtons(pg)[i];
  el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 120);
  const run = () => (pg.auto ? act("app.launch", { id: b.value }, "Abrindo " + b.label)
    : act("deck.press", { page: prefs.deckPage, index: i }, b.type === "action" || b.type === "shortcut" ? b.label : null));
  b.confirm ? confirmAsk(b.label + "?", run) : run();
};
async function saveDeck(deck) {
  try { deckData = await send("deck.save", { deck }); renderDeck(); return true; } catch (e) { toast(e.message, "bad"); return false; }
}
let bedIdx = -1, bedColor = "", bedSvg = "";
function editButton(i) {
  const pg = deckPages()[prefs.deckPage], b = i >= 0 ? pg.buttons[i] : { label: "", type: "keys", value: "" };
  bedIdx = i;
  $("bed-title").textContent = i >= 0 ? "Editar botão" : "Novo botão";
  $("bed-label").value = b.label || ""; $("bed-icon").value = b.icon || "";
  $("bed-type").value = b.type;
  $("bed-keys").value = b.type === "keys" ? b.value : ""; $("bed-text").value = b.type === "text" ? b.value : "";
  $("bed-action").innerHTML = Object.entries(deckData.actions).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  $("bed-shortcut").innerHTML = (welcome.shortcuts || []).map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
  if (b.type === "action") $("bed-action").value = b.value;
  if (b.type === "shortcut") $("bed-shortcut").value = b.value;
  $("bed-macro").value = b.type === "macro" ? b.value : "";
  $("bed-macro-progs").textContent = "Programas: " + (welcome.shortcuts || []).map((x) => x.id).join(", ");
  $("bed-confirm").checked = !!b.confirm; bedColor = b.color || ""; renderColors();
  bedSvg = b.svg || ""; renderSvgs();
  ["bed-del", "bed-left", "bed-right"].forEach((id) => $(id).classList.toggle("hidden", i < 0));
  $("bed-more").open = b.type === "macro" || !!b.confirm;
  bedType(); $("bed").classList.remove("hidden");
}
function bedType() { const t = $("bed-type").value; if (t === "macro") $("bed-more").open = true; for (const k of ["keys", "text", "action", "shortcut", "macro"]) $("bed-v-" + k).classList.toggle("hidden", k !== t); }
$("bed-type").onchange = bedType;
function renderColors() {
  $("bed-colors").innerHTML = DECK_COLORS.map((c) => `<button type="button" class="sw${c === bedColor ? " on" : ""}" data-c="${c}" style="background:${c || "var(--bg)"}" aria-label="${c || "sem cor"}"></button>`).join("");
}
$("bed-colors").onclick = (e) => { const x = e.target.closest(".sw"); if (x) { bedColor = x.dataset.c; renderColors(); } };
function renderSvgs() {
  $("bed-svg-l").classList.toggle("hidden", !svgNames.length);
  $("bed-svgs").classList.toggle("hidden", !svgNames.length);
  // bedSvg fica como veio mesmo se o arquivo de ícones não carregou: salvar não apaga o desenho do botão
  $("bed-svgs").innerHTML = `<button type="button" class="txt${bedSvg ? "" : " on"}" data-s="" aria-label="Ícone padrão do tipo">Aa</button>`
    + svgNames.map((n) => `<button type="button"${n === bedSvg ? ' class="on"' : ""} data-s="${esc(n)}" aria-label="${esc(n)}" title="${esc(n)}">${deckSvg({ svg: n })}</button>`).join("");
}
$("bed-svgs").onclick = (e) => { const x = e.target.closest("[data-s]"); if (x) { bedSvg = x.dataset.s; renderSvgs(); } };
$("bed-cancel").onclick = () => $("bed").classList.add("hidden");
$("bed-form").onsubmit = async (e) => {
  e.preventDefault();
  const t = $("bed-type").value;
  const v = { keys: $("bed-keys").value.trim().toLowerCase().replace(/\s+/g, ""), text: $("bed-text").value, action: $("bed-action").value, shortcut: $("bed-shortcut").value, macro: $("bed-macro").value.trim() }[t];
  if (!v) return toast("Preencha o que o botão faz", "bad");
  if (t === "keys") { const bad = v.split("+").filter((k) => !deckData.keys.includes(k)); if (bad.length) return toast("Tecla desconhecida: " + bad.join(", "), "bad"); }
  let label = $("bed-label").value.trim();
  if (!label) label = t === "action" ? deckData.actions[v] : t === "shortcut" ? $("bed-shortcut").selectedOptions[0]?.text || v : t === "macro" ? "Macro" : v.slice(0, 24);
  const b = { label, type: t, value: v };
  const ic = $("bed-icon").value.replace(NO_EMOJI, "").trim(); if (ic) b.icon = ic;
  if (bedColor) b.color = bedColor;
  if (bedSvg) b.svg = bedSvg;
  if ($("bed-confirm").checked) b.confirm = true;
  const deck = clone(deckData.deck), pg = deck.pages[prefs.deckPage];
  pg.buttons = pg.buttons || [];
  bedIdx >= 0 ? (pg.buttons[bedIdx] = b) : pg.buttons.push(b);
  if (await saveDeck(deck)) { $("bed").classList.add("hidden"); buzz(); }
};
$("bed-del").onclick = () => confirmAsk("Excluir este botão?", async () => {
  const deck = clone(deckData.deck); deck.pages[prefs.deckPage].buttons.splice(bedIdx, 1);
  if (await saveDeck(deck)) $("bed").classList.add("hidden");
});
async function moveBtn(d) {
  const deck = clone(deckData.deck), arr = deck.pages[prefs.deckPage].buttons, j = bedIdx + d;
  if (j < 0 || j >= arr.length) return;
  [arr[bedIdx], arr[j]] = [arr[j], arr[bedIdx]];
  if (await saveDeck(deck)) { bedIdx = j; buzz(8); }
}
$("bed-left").onclick = () => moveBtn(-1); $("bed-right").onclick = () => moveBtn(1);
let pedIdx = -1;
const parseApps = (t) => t.toLowerCase().split(/[,;\s]+/).map((a) => a.trim()).filter(Boolean)
  .map((a) => (a === "@jogo" || a.endsWith(".exe") ? a : a + ".exe"));
$("ped-cur").onclick = () => {
  const s = state.stats; if (!s?.app) return toast("Nenhum programa em foco no PC", "bad");
  const a = s.app_game ? "@jogo" : s.app, cur = parseApps($("ped-apps").value);
  if (!cur.includes(a)) cur.push(a);
  $("ped-apps").value = cur.join(", "); buzz(8);
};
function editPage(i) {
  pedIdx = i;
  $("ped-apps").value = i >= 0 ? (deckPages()[i].apps || []).join(", ") : "";
  $("ped-title").textContent = i >= 0 ? "Página" : "Nova página";
  $("ped-name").value = i >= 0 ? deckPages()[i].name : "";
  ["ped-del", "ped-left", "ped-right"].forEach((id) => $(id).classList.toggle("hidden", i < 0));
  $("ped").classList.remove("hidden"); setTimeout(() => $("ped-name").focus(), 50);
}
$("ped-cancel").onclick = () => $("ped").classList.add("hidden");
$("ped-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("ped-name").value.trim() || "Página", deck = clone(deckData.deck);
  const apps = parseApps($("ped-apps").value);
  if (pedIdx >= 0) { deck.pages[pedIdx].name = name; deck.pages[pedIdx].apps = apps; }
  else { deck.pages.push({ name, buttons: [], apps }); prefs.deckPage = deck.pages.length - 1; store.set(pk("deckPage"), prefs.deckPage); }
  if (await saveDeck(deck)) $("ped").classList.add("hidden");
};
$("ped-del").onclick = () => {
  if (deckPages().length <= 1) return toast("Precisa ter pelo menos uma página", "bad");
  confirmAsk(`Excluir a página "${deckPages()[pedIdx].name}"?`, async () => {
    const deck = clone(deckData.deck); deck.pages.splice(pedIdx, 1); prefs.deckPage = 0;
    if (await saveDeck(deck)) $("ped").classList.add("hidden");
  });
};
async function movePage(d) {
  const deck = clone(deckData.deck), j = pedIdx + d;
  if (j < 0 || j >= deck.pages.length) return;
  [deck.pages[pedIdx], deck.pages[j]] = [deck.pages[j], deck.pages[pedIdx]];
  if (await saveDeck(deck)) { pedIdx = j; prefs.deckPage = j; store.set(pk("deckPage"), j); renderDeck(); buzz(8); }
}
$("ped-left").onclick = () => movePage(-1); $("ped-right").onclick = () => movePage(1);

// ---------------------------------------------------------------- página que segue o programa em foco
prefs.deckAuto = store.get("deckAuto", true);
let lastApp = null;
function deckFollow(s) {
  if (!deckData) return;          // espera os botões carregarem
  const key = (s.app || "") + (s.app_game ? "@" : "");
  if (key === lastApp) return;   // só troca quando o foco muda: escolher outra página na mão continua valendo
  lastApp = key;
  const pages = deckPages();
  let i = !s.app ? -1 : pages.findIndex((p) => (p.apps || []).includes(s.app));
  if (i < 0 && s.app && s.app_game) i = pages.findIndex((p) => (p.apps || []).includes("@jogo"));
  const dot = deckFocusPage !== i; deckFocusPage = i;
  if (s.app && i >= 0) swOffer(i, pages[i].name || "Botões");
  if (prefs.deckAuto && !deckEdit && s.app && i >= 0 && i !== prefs.deckPage) { prefs.deckPage = i; renderDeck(); }
  else if (dot) renderDeck();
}

// ---------------------------------------------------------------- microfone do PC e timer de energia
function renderMicTimer(s) {
  micFabPaint();
  const t = s.timer;
  $("tmr-chip").classList.toggle("hidden", !t);
  $("tmr-on").classList.toggle("hidden", !t); $("tmr-off").classList.toggle("hidden", !!t);
  if (t) {
    $("tmr-chip").textContent = "TIMER " + fmtTime(t.left);
    $("tmr-left").textContent = fmtTime(t.left); $("tmr-what").textContent = `${t.label} quando chegar a zero`;
  }
}
async function micToggle() {
  buzz();
  if (micFabState() === "off") { toast("Microfone do PC indisponível", "warn"); return; }
  try {
    const r = await send("mic.set", { muted: "toggle" });
    if (r && state.stats) { state.stats.mic = r; renderMicTimer(state.stats); }
    toast(r?.muted ? "Microfone do PC no mudo" : "Microfone do PC ligado", "ok");
  } catch (e) { if (e.message !== "offline") toast(e.message, "bad"); }
}
// ---- bolinha do microfone: o estado vem sempre do PC (stats.mic recente); sem resposta = cinza "indisponível"
const micFab = $("mic-fab"), MF = 48, MFM = 12;
let mfPos = store.get("micfab", {}), mfDrag = null;
function micFabState() {
  const m = state.stats && state.stats.mic, live = ws && ws.readyState === 1 && performance.now() - statsT < 10000;
  return !live || !m ? "off" : m.muted ? "mute" : "on";
}
function micFabArea(sz = MF) {   // retângulo onde a bolinha pode ficar: fora do trilho/barra de baixo, do cabeçalho e da área insegura
  const sf = getComputedStyle($("mic-safe")), px = (v) => parseFloat(v) || 0, iT = px(sf.paddingTop), iR = px(sf.paddingRight), iB = px(sf.paddingBottom), iL = px(sf.paddingLeft);
  const n = $("nav").getBoundingClientRect(), h = document.querySelector("header").getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  const rail = n.width > 0 && n.height > n.width && n.width < vw * 0.5;
  const L = (rail ? Math.max(n.right, iL) : iL) + MFM, R = vw - iR - MFM - sz;
  const T = Math.max(iT, h.height > 0 ? h.bottom : 0) + MFM;
  const B = (n.height > 0 && !rail ? Math.min(n.top, vh - iB) : vh - iB) - MFM - sz;
  return { key: rail ? "l" : "p", L, T, W: Math.max(0, R - L), H: Math.max(0, B - T) };
}
function micFabPlace() {
  if (mfDrag) return;
  const a = micFabArea(), p = mfPos[a.key] || { x: 1, y: 1 };
  micFab.style.transform = `translate(${Math.round(a.L + p.x * a.W)}px, ${Math.round(a.T + p.y * a.H)}px)`;
}
function micFabPaint() {
  const st = micFabState(), m = state.stats && state.stats.mic, live = ws && ws.readyState === 1;
  micFab.classList.toggle("hidden", !prefs.micFab);
  micFab.dataset.s = st;
  micFab.setAttribute("aria-disabled", st === "off");
  micFab.setAttribute("aria-label", st === "on" ? "Microfone do PC ativo. Tocar para silenciar" : st === "mute" ? "Microfone do PC no mudo. Tocar para ligar"
    : live && state.stats && !m ? "Microfone do PC indisponível: nenhum microfone encontrado" : "Microfone do PC indisponível");
  micFab.title = st === "off" ? "" : m.name;
  micFabPlace();
  try { lumePaint(); } catch {}   // o Lume desvia da bolinha do mic
}
micFab.addEventListener("pointerdown", (e) => {
  if (e.button > 0) return;
  const a = micFabArea(), p = mfPos[a.key] || { x: 1, y: 1 };
  mfDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: a.L + p.x * a.W, y0: a.T + p.y * a.H, a, moved: false, x: 0, y: 0 };
  try { micFab.setPointerCapture(e.pointerId); } catch {}
});
micFab.addEventListener("pointermove", (e) => {
  const d = mfDrag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
  if (!d.moved && Math.hypot(dx, dy) < 8) return;
  if (!d.moved) { d.moved = true; micFab.classList.add("drag"); }
  d.x = Math.min(d.a.L + d.a.W, Math.max(d.a.L, d.x0 + dx)); d.y = Math.min(d.a.T + d.a.H, Math.max(d.a.T, d.y0 + dy));
  micFab.style.transform = `translate(${Math.round(d.x)}px, ${Math.round(d.y)}px)`;
});
const mfEnd = (e, ok) => {
  const d = mfDrag; if (!d || e.pointerId !== d.id) return;
  mfDrag = null; micFab.classList.remove("drag");
  if (d.moved) { mfPos[d.a.key] = { x: +((d.x - d.a.L) / (d.a.W || 1)).toFixed(3), y: +((d.y - d.a.T) / (d.a.H || 1)).toFixed(3) }; store.set("micfab", mfPos); micFabPlace(); }
  else if (ok) micToggle();
};
micFab.addEventListener("pointerup", (e) => mfEnd(e, true));
micFab.addEventListener("pointercancel", (e) => mfEnd(e, false));
micFab.addEventListener("click", (e) => { if (e.detail === 0) micToggle(); });   // teclado (Enter/Espaço); o toque já foi tratado no pointerup
setInterval(micFabPaint, 2000);
addEventListener("resize", micFabPaint); addEventListener("orientationchange", () => setTimeout(micFabPaint, 200));
bindSwitch("sw-micfab", "micFab", micFabPaint);
$("mic-fab-reset").onclick = () => { buzz(8); mfPos = {}; store.del("micfab"); micFabPaint(); toast("Bolinha no canto padrão", "ok"); };

"use strict";
// ---- Mais › Widgets do Início: lista ordenada, tamanho (seletor), página de cada um, pílulas "+", lotação, Desfazer e Restaurar
const wd = { mode: "land", list: [] };
const WD_MODE = { land: "Deitado", port: "Em pé", tablet: "Tablet" };
const wdFits = (list) => !HG.settle(list, wd.mode).over.length;
// "Organizar por lista": a ordem de leitura (página, linha, coluna) é a ordem da lista; mexer na lista reempacota pelo padrão.
const wdAddSize = (id) => { const w = HOME_W[id], by = [...w.sizes].sort((a, b) => SZ[a][0] * SZ[a][1] - SZ[b][0] * SZ[b][1]); return [w.def, ...by.filter((z) => z !== w.def)].find((z) => HG.add(wd.list, id, z, wd.mode)); };
function wdShow() { wd.mode = homeMode(); wd.list = homeLayout(wd.mode).map((w) => ({ ...w })); wdRender(); }
function wdCommit(list) { if (list) wd.list = list; homeSave(wd.mode, wd.list); wdRender(); }
function wdRender() {
  const pages = Math.max(1, HG.pagesUsed(wd.list)), full = wd.mode !== "port" && !HG.add(wd.list, "_novo", "P", wd.mode);
  document.querySelectorAll("#wd-dev button").forEach((b) => { b.classList.toggle("on", b.dataset.dev === wd.mode); b.setAttribute("aria-pressed", b.dataset.dev === wd.mode); });
  const [C, R] = HG.GRID[wd.mode];
  $("wd-info").innerHTML = (wd.mode === "port" ? `<div>${WD_MODE.port}: ${C} colunas, a tela rola</div>`
    : `<div>Páginas usadas: ${pages} de ${HOME_PAGES} · ${C}×${R} espaços por página</div><div class="hbar"><i style="width:${(pages / HOME_PAGES) * 100}%"></i></div>`) +
    `<div class="wd-leg">P pequeno 1×1 · A alto 1×2 · L largo 2×1 · G grande 2×2</div>` +
    (full ? '<div class="wd-full">Lotado: as 3 páginas estão cheias. Remova ou diminua um widget para adicionar outro.</div>' : "");
  $("wd-list").innerHTML = wd.list.length ? wd.list.map((w, i) => {
    const c = HOME_W[w.id];
    return `<div class="wd-row" data-i="${i}"><button class="wd-rm" data-op="rm" aria-label="Remover ${esc(c.name)}">${ic("circle-minus")}</button>
      <div class="wd-nm">${ic(c.icon)}<span class="wd-n">${esc(c.name)}</span><small>${wd.mode === "port" ? "Linha " + w.r : "Página " + (w.page + 1)}</small></div>
      <button data-op="up" aria-label="Subir ${esc(c.name)}"${i === 0 ? " disabled" : ""}>${ic("chevron-up")}</button>
      <button data-op="dn" aria-label="Descer ${esc(c.name)}"${i === wd.list.length - 1 ? " disabled" : ""}>${ic("chevron-down")}</button>
      <div class="wd-szr" role="group" aria-label="Tamanho de ${esc(c.name)}">${[...c.sizes].map((z) => {
        const can = z === w.size || HG.resize(wd.list, w.id, z, wd.mode);
        return `<button data-op="sz" data-z="${z}" aria-pressed="${z === w.size}" aria-label="${SZ_NAME[z]} (${SZ[z][0]}×${SZ[z][1]})"${can ? "" : " disabled"}>${z}</button>`;
      }).join("")}</div></div>`;
  }).join("") : '<div class="wd-empty">Nenhum widget na tela.</div>';
  const out = Object.keys(HOME_W).filter((id) => !wd.list.some((w) => w.id === id));
  $("wd-pills").innerHTML = out.length ? out.map((id) => `<button class="wd-pill" data-add="${id}"${wdAddSize(id) ? "" : " disabled"}>${ic("circle-plus")}<span>${esc(HOME_W[id].name)}</span></button>`).join("") : '<div class="hw-na">Todos os widgets já estão na tela.</div>';
}
$("wd-dev").onclick = (e) => { const b = e.target.closest("[data-dev]"); if (!b) return; buzz(8); wd.mode = b.dataset.dev; wd.list = homeLayout(wd.mode).map((w) => ({ ...w })); wdRender(); };
$("wd-list").onclick = (e) => {
  const b = e.target.closest("[data-op]"), row = e.target.closest(".wd-row"); if (!b || !row || b.disabled) return;
  const i = +row.dataset.i, w = wd.list[i]; buzz(8);
  if (b.dataset.op === "rm") {
    const prev = wd.list.map((x) => ({ ...x }));
    wdCommit(HG.remove(wd.list, w.id, wd.mode));
    undoToast(`${HOME_W[w.id].name} removido`, () => { if (wd.list.some((x) => x.id === w.id)) return; wdCommit(prev); });
  } else if (b.dataset.op === "sz") {
    if (b.dataset.z === w.size) return;
    const nl = HG.resize(wd.list, w.id, b.dataset.z, wd.mode); if (nl) wdCommit(nl);
  } else {
    const j = b.dataset.op === "up" ? i - 1 : i + 1; if (j < 0 || j >= wd.list.length) return;
    const ids = wd.list.map((x) => ({ id: x.id, size: x.size })); [ids[i], ids[j]] = [ids[j], ids[i]];
    wdCommit(HG.fromOrder(ids, wd.mode).list);
  }
};
$("wd-pills").onclick = (e) => {
  const b = e.target.closest("[data-add]"); if (!b || b.disabled) return;
  const id = b.dataset.add, size = wdAddSize(id); if (!size) return;
  buzz(8); wdCommit(HG.add(wd.list, id, size, wd.mode));
};
$("wd-reset").onclick = () => {
  buzz(8); const prev = wd.list.map((w) => ({ ...w }));
  wdCommit(homeDef(wd.mode));
  undoToast("Padrão restaurado", () => wdCommit(prev));
};
// ---- Modo edição do Início (estilo iOS): segurar um widget (ou "Editar") → tremem; arrastar com prévia, os outros abrem espaço;
// na borda a página vira; soltar grava a posição. Pointer Events (toque e mouse). Só translate/transform/opacity animam;
// movimento reduzido/Economia = sem tremor e sem deslocamento animado (contorno tracejado no lugar).
const edStill = () => REDUCED || document.documentElement.classList.contains("lm-still");
const edPage = () => { const r = $("home"); return Math.max(0, Math.round(r.scrollLeft / Math.max(1, r.clientWidth))); };
function edScroller() { for (let e = $("home"); e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 1) return e; } return document.scrollingElement; }
function edOn() {
  if (ed.on) return; ed.on = true; ed.mode = homeMode(); buzz(15);
  const root = $("home"); root.classList.add("editing"); $("t-inicio").classList.add("editing");
  $("home-edit").textContent = "OK"; $("home-edit").classList.add("primary"); $("home-add").classList.remove("hidden");
  if (homePk) edReconcile(homeList, false, false);
  edDecor();
}
function edOff() {
  if (!ed.on) return; edCancel(); ed.on = false; buzz(8); homeBuild();
}
function edCancel() {
  const d = ed.drag; if (!d) { ed.press = null; return; }
  clearTimeout(d.et); cancelAnimationFrame(d.raf); d.fl.remove(); d.el.classList.remove("hw-slot"); ed.drag = null; ed.press = null;
  edReconcile(homeList, false, false);
}
// põe cada widget no lugar da lista (página, coluna, linha); cria páginas que faltam; trim = tira as vazias. animate = desliza os que mudaram (FLIP em `translate`).
function edReconcile(list, animate, trim) {
  const root = $("home"), els = new Map([...root.querySelectorAll(".hw[data-w]:not(.stk-c)")].map((e) => [e.dataset.w, e])), paged = !!homePk;
  const first = new Map(); if (animate && !edStill()) for (const [id, e] of els) first.set(id, [e.parentElement, e.getBoundingClientRect()]);
  if (paged) {
    const [C, R] = HG.GRID[ed.mode], used = HG.pagesUsed(list), need = Math.max(1, used) + (ed.on && used < HOME_PAGES ? 1 : 0);
    while (root.children.length < need) { const pg = document.createElement("div"); pg.className = "hpage"; pg.style.cssText = `--c:${C};--r:${R}`; root.appendChild(pg); }
    for (const it of list) { const e = els.get(it.id), pg = root.children[it.page]; if (e && pg && e.parentElement !== pg) pg.appendChild(e); }
  }
  for (const it of list) { const e = els.get(it.id); if (e) { e.style.gridColumn = `${it.c} / span ${SZ[it.size][0]}`; e.style.gridRow = `${it.r} / span ${SZ[it.size][1]}`; } }
  if (paged && trim) {
    const need = Math.max(1, HG.pagesUsed(list)) + (ed.on && HG.pagesUsed(list) < HOME_PAGES ? 1 : 0);
    while (root.children.length > need && !root.lastElementChild.querySelector(".hw")) root.lastElementChild.remove();
    homePk.pages = root.children.length;
    homeDots(homePk.pages > 1 ? homePk.pages : 0, Math.min(homePk.pages - 1, edPage()));
  }
  if (animate && !edStill()) for (const [id, [par, r0]] of first) {
    const e = els.get(id); if (!e || e === ed.drag?.el || e.parentElement !== par) continue;
    const r1 = e.getBoundingClientRect(), dx = r0.left - r1.left, dy = r0.top - r1.top;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) e.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
}
function edLayer() {
  let l = $("hw-layer");
  if (!l) { l = document.createElement("div"); l.id = "hw-layer"; l.className = "hpage"; l.setAttribute("aria-hidden", "true"); document.body.appendChild(l); }
  return l;
}
function edStart(e) {
  const p = ed.press; if (!p || ed.drag) return;
  const el = p.el, r = el.getBoundingClientRect(), fl = el.cloneNode(true);
  fl.classList.add("hw-fl"); fl.classList.remove("hw-slot"); fl.removeAttribute("id"); fl.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
  fl.style.cssText = `position:absolute;left:0;top:0;margin:0;width:${r.width}px;height:${r.height}px;translate:${r.left}px ${r.top}px;grid-area:auto`;
  edLayer().appendChild(fl); el.classList.add("hw-slot");
  ed.drag = { id: el.dataset.w, el, fl, ox: e.clientX - r.left, oy: e.clientY - r.top, list: homeList.map((w) => ({ ...w })), prev: null, key: "", dir: 0, et: 0, raf: 0, lx: e.clientX, ly: e.clientY, tgt: "", pid: p.pid };
  buzz(10); edTick(); edTarget();
}
function edTick() {                       // rolagem automática em pé (perto do topo/rodapé) enquanto arrasta
  const d = ed.drag; if (!d) return;
  if (!homePk) {
    const sc = edScroller(), vh = innerHeight, y = d.ly, z = 70; let v = 0;
    if (y < z + 40) v = -Math.ceil(((z + 40 - y) / z) * 14); else if (y > vh - z) v = Math.ceil(((y - (vh - z)) / z) * 14);
    if (v) { const b = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== b) edTarget(); }
  }
  d.raf = requestAnimationFrame(edTick);
}
function edTarget() {
  const d = ed.drag; if (!d) return; const root = $("home"), x = d.lx - d.ox, y = d.ly - d.oy; let tgt;
  if (homePk) {
    const pg = Math.min(root.children.length - 1, edPage()), pe = root.children[pg], pr = pe.getBoundingClientRect(), cs = getComputedStyle(pe);
    const gx = parseFloat(cs.columnGap) || 0, gy = parseFloat(cs.rowGap) || 0, [C, R] = HG.GRID[ed.mode];
    tgt = { page: pg, c: Math.round((x - pr.left) / ((pr.width - gx * (C - 1)) / C + gx)) + 1, r: Math.round((y - pr.top) / ((pr.height - gy * (R - 1)) / R + gy)) + 1 };
  } else {
    const rr = root.getBoundingClientRect(), cs = getComputedStyle(root), gx = parseFloat(cs.columnGap) || 0, gy = parseFloat(cs.rowGap) || 0;
    const rows = cs.gridTemplateRows.split(" ").map(parseFloat).filter((n) => n >= 0); let top = rr.top, best = 1, bd = 1e9;
    for (let i = 0; i <= rows.length; i++) { const dd = Math.abs(y - top); if (dd < bd) { bd = dd; best = i + 1; } top += (rows[i] ?? 0) + gy; }
    tgt = { page: 0, c: Math.round((x - rr.left) / ((rr.width - gx) / 2 + gx)) + 1, r: best };
  }
  const k = tgt.page + ":" + tgt.c + ":" + tgt.r; if (k === d.tgt) return; d.tgt = k;
  const nl = HG.move(d.list, d.id, tgt, ed.mode, true); if (!nl) return;
  const sig = nl.map((w) => w.id + w.page + w.c + w.r).join(); if (sig === d.key) return; d.key = sig; d.prev = nl;
  edReconcile(nl, true, false);
}
function edEdge() {                       // perto da borda esquerda/direita por 0,6 s: vira a página
  const d = ed.drag; if (!d || !homePk) return; const rr = $("home").getBoundingClientRect();
  const dir = d.lx < rr.left + 40 ? -1 : d.lx > rr.right - 40 ? 1 : 0;
  if (dir === d.dir) return; clearTimeout(d.et); d.dir = dir; if (!dir) return;
  d.et = setTimeout(function turn() {
    const root = $("home"), cur = edPage(), nx = cur + dir; if (!ed.drag || nx < 0 || nx > root.children.length - 1) return;
    root.scrollTo({ left: nx * root.clientWidth, behavior: edStill() ? "auto" : "smooth" }); buzz(8);
    setTimeout(() => { if (!ed.drag) return; ed.drag.tgt = ""; edTarget(); ed.drag.et = setTimeout(turn, 700); }, edStill() ? 60 : 380);
  }, 600);
}
function edEnd(ok) {
  const d = ed.drag; ed.press = null; if (!d) return;
  ed.drag = null; clearTimeout(d.et); cancelAnimationFrame(d.raf); ed.sup = Date.now() + 400;
  if (ok && d.prev) {
    const fin = HG.settle(d.prev, ed.mode).list; homeList = fin; homeSave(ed.mode, fin); edReconcile(fin, false, true); edDecor();
  } else edReconcile(homeList, false, true);
  const to = d.el.getBoundingClientRect(), done = () => { d.fl.remove(); d.el.classList.remove("hw-slot"); };
  if (edStill()) return done();
  const a = d.fl.animate([{ translate: d.fl.style.translate, transform: "scale(1.04)" }, { translate: `${to.left}px ${to.top}px`, transform: "scale(1)" }], { duration: 170, easing: "ease-out" });
  a.onfinish = a.oncancel = done;
}
function edDown(e) {
  if (e.button > 0 || ed.drag || (e.pointerType === "touch" && !e.isPrimary)) return;
  const el = e.target.closest(".hw[data-w]:not(.stk-c)"); if (!el) return;
  if (ed.on && e.target.closest(".hw-x, .hw-sz, .hw-ap, .hw-st")) return;
  const p = ed.press = { el, x: e.clientX, y: e.clientY, pid: e.pointerId, edit: ed.on, t: 0 };
  if (!ed.on) p.t = setTimeout(() => { if (ed.press !== p) return; p.edit = true; edOn(); ed.sup = Date.now() + 1500; }, 450);
}
window.addEventListener("pointermove", (e) => {
  const p = ed.press, d = ed.drag; if (!p && !d) return;
  if (d) { d.lx = e.clientX; d.ly = e.clientY; d.fl.style.translate = `${e.clientX - d.ox}px ${e.clientY - d.oy}px`; edEdge(); edTarget(); return; }
  const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  if (p.edit && dist > 5) edStart(e); else if (!p.edit && dist > 8) { clearTimeout(p.t); ed.press = null; }
}, { passive: true });
const edUp = (ok) => () => { const p = ed.press; if (p) clearTimeout(p.t); if (ed.drag) edEnd(ok); else ed.press = null; };
window.addEventListener("pointerup", edUp(true)); window.addEventListener("pointercancel", edUp(false));
$("home").addEventListener("pointerdown", edDown);
$("home").addEventListener("contextmenu", (e) => { if (ed.on || ed.press) e.preventDefault(); });
$("home").addEventListener("touchmove", (e) => { if (ed.drag) e.preventDefault(); }, { passive: false });
$("home").addEventListener("click", (e) => { if (ed.on && edClick(e)) { e.preventDefault(); e.stopPropagation(); return; } if (ed.on || Date.now() < ed.sup) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ed.on && $("hw-gal").classList.contains("hidden")) { if (ed.drag) edEnd(false); else edOff(); } });
// ---- controles de cada widget no modo edição: "−" remove (com Desfazer), P·A·L·G troca o tamanho no próprio widget; "+" abre a galeria
function edDecor() {
  const root = $("home");
  root.querySelectorAll(".hw-ed").forEach((x) => x.remove());
  for (const it of homeList) {
    const el = root.querySelector(`.hw[data-w="${it.id}"]:not(.stk-c)`), c = HOME_W[it.id]; if (!el || !c) continue;
    const sz = c.sizes.length < 2 ? "" : `<div class="hw-sz" role="group" aria-label="Tamanho de ${esc(c.name)}">${[...c.sizes].map((z) =>
      `<button type="button" data-ed="sz" data-z="${z}" aria-pressed="${z === it.size}" aria-label="${SZ_NAME[z]} (${SZ[z][0]}×${SZ[z][1]})"${z === it.size || HG.resize(homeList, it.id, z, ed.mode) ? "" : " disabled"}>${z}</button>`).join("")}</div>`;
    el.insertAdjacentHTML("beforeend", `<div class="hw-ed" aria-hidden="false"><button type="button" class="hw-x" data-ed="rm" aria-label="Remover ${esc(c.name)}">${ic("circle-minus")}</button><button type="button" class="hw-ap" data-ed="ap" aria-label="Aparência de ${esc(c.name)}"><span>Aa</span></button>${it.id === "stack" ? `<button type="button" class="hw-st" data-ed="stk">Pilha (${stkCfg().ids.length})</button>` : ""}${sz}</div>`);
  }
}
function edApply(nl) { homeList = nl; homeSave(ed.mode, nl); homeBuild(); }
function edClick(e) {
  const b = e.target.closest("[data-ed]"); if (!b || !ed.on || b.disabled) return false;
  const id = b.closest(".hw[data-w]:not(.stk-c)")?.dataset.w, it = homeList.find((w) => w.id === id); if (!it) return true;
  buzz(8);
  if (b.dataset.ed === "ap") { apOpen({ k: "w", id }, lookPageKey(it.page)); return true; }
  if (b.dataset.ed === "stk") { stkOpen(); return true; }
  if (b.dataset.ed === "rm") {
    const prev = homeList.map((w) => ({ ...w })), mode = ed.mode;
    edApply(HG.remove(homeList, id, mode));
    undoToast(`${HOME_W[id].name} removido`, () => { if (ed.mode !== mode || homeList.some((w) => w.id === id)) return; const r = HG.settle(prev, mode); if (r.over.length) return toast("Sem espaço para desfazer", "bad"); edApply(r.list); });
  } else if (b.dataset.z !== it.size) { const nl = HG.resize(homeList, id, b.dataset.z, ed.mode); if (nl) edApply(nl); }
  return true;
}
const edAddSize = (id) => { const w = HOME_W[id], by = [...w.sizes].sort((a, b) => SZ[a][0] * SZ[a][1] - SZ[b][0] * SZ[b][1]); return [w.def, ...by.filter((z) => z !== w.def)].find((z) => HG.add(homeList, id, z, ed.mode)); };
function edGalRender() {
  edTplRender();
  const out = Object.keys(HOME_W).filter((id) => !homeList.some((w) => w.id === id));
  $("hw-gal-sub").textContent = out.length ? "Toque para pôr na tela. Entra no primeiro espaço livre." : "Todos os widgets já estão na tela.";
  $("hw-gal-list").innerHTML = out.map((id) => `<button class="wd-pill" data-add="${id}"${edAddSize(id) ? "" : " disabled"}>${ic("circle-plus")}<span>${esc(HOME_W[id].name)}</span></button>`).join("");
}
$("home-add").onclick = () => { buzz(8); edGalRender(); $("hw-gal").classList.remove("hidden"); };
$("hw-gal-x").onclick = () => $("hw-gal").classList.add("hidden");
$("hw-gal-list-go").onclick = () => { $("hw-gal").classList.add("hidden"); edOff(); showView("widgets"); };
$("hw-gal-list").onclick = (e) => {
  const b = e.target.closest("[data-add]"); if (!b || b.disabled) return;
  const id = b.dataset.add, z = edAddSize(id); if (!z) return;
  const nl = HG.add(homeList, id, z, ed.mode, homePk ? Math.min(edPage(), Math.max(0, HG.pagesUsed(homeList) - 1)) : 0); if (!nl) return;
  buzz(8); $("hw-gal").classList.add("hidden"); edApply(nl);
};
$("home-edit").onclick = () => { if (ed.on) edOff(); else { if (!homeList.length) return showView("widgets"); edOn(); } };
$("wd-done").onclick = () => { buzz(8); showView("inicio"); };
// ---- Aparência por escopo (global → página → widget). Dados em LOOK (testes: node tests/test_look.js); aqui só aplicar e editar.
const lookGet = () => LOOK.clean(store.get("appear", null));
const lookPageKey = (i) => LOOK.pageKey(homeMode(), homeMode() === "port" ? 0 : i);
function lookSave(ap) { if (LOOK.isEmpty(ap)) store.del("appear"); else store.set("appear", ap); lookApply(); apSummary(); }
function lookWidget(el, ap, pk) {
  const v = LOOK.resolve(ap, el.dataset.w, pk), st = el.style, cl = el.classList;
  const flag = (name, on, prop, val) => { cl.toggle(name, on); if (on && prop) st.setProperty(prop, val); else if (prop) st.removeProperty(prop); };
  flag("lk-font", !!v.font, "--lk-font", v.font ? LOOK.FONT_CSS[v.font] : "");
  flag("lk-r", v.r !== undefined, "--lk-r", v.r + "px");
  flag("lk-fs", v.fs !== undefined && v.fs !== 100, "--lk-fs", String((v.fs || 100) / 100));
  for (const [f, k] of [["bd", "bd"], ["sh", "sh"], ["gl", "gl"]]) { cl.toggle("lk-" + k + "1", v[f] === true); cl.toggle("lk-" + k + "0", v[f] === false); }
}
function lookApply() {
  const root = $("home"), ap = lookGet(), pager = root.classList.contains("pager");
  const pages = pager ? [...root.querySelectorAll(".hpage")] : [root];
  pages.forEach((pg, i) => {
    const pk = lookPageKey(pager ? i : 0), gap = LOOK.pageGap(ap, pk);
    pg.classList.toggle("lk-gap", gap !== undefined);
    if (gap !== undefined) pg.style.setProperty("--lk-gap", gap + "px"); else pg.style.removeProperty("--lk-gap");
    for (const el of pg.children) if (el.matches(".hw[data-w]")) lookWidget(el, ap, pk);
  });
}
function apSummary() {
  const ap = lookGet(), n = Object.keys(ap.g).length + Object.values(ap.pg).reduce((a, o) => a + Object.keys(o).length, 0) + Object.values(ap.w).reduce((a, o) => a + Object.keys(o).length, 0);
  setText($("lk-sum"), n ? n + (n === 1 ? " ajuste" : " ajustes") + " (padrão, páginas e widgets)" : "Como o tema");
}
const AP = { sc: { k: "g" }, pk: "" };
const AP_F = [{ f: "font", t: "Fonte" }, { f: "fs", t: "Tamanho", u: "%", d: 100, st: 5 }, { f: "r", t: "Cantos", u: " px", d: 12, st: 1 }, { f: "gap", t: "Espaçamento", u: " px", d: 12, st: 1, noW: true }, { f: "bd", t: "Borda" }, { f: "sh", t: "Sombra" }, { f: "gl", t: "Vidro" }];
const AP_FONT = { sans: "Sans", rounded: "Arredondada", condensed: "Estreita", serif: "Serifada", mono: "Mono" }, AP_SRC = { pg: "da página", g: "do padrão geral", null: "do tema" };
function apOpen(sc, pk) { AP.sc = sc; AP.pk = pk || ""; apRender(); $("lk-dlg").classList.remove("hidden"); }
function apInhVal(ap, f) {   // valor que o campo herdaria (para posicionar o controle)
  const sc = AP.sc, up = sc.k === "w" ? (ap.pg[AP.pk] || {})[f] ?? ap.g[f] : sc.k === "pg" ? ap.g[f] : undefined;
  return up;
}
function apRender() {
  const ap = lookGet(), sc = AP.sc, own = LOOK.scopeObj(ap, sc) || {};
  setText($("lk-h"), sc.k === "g" ? "Aparência de todos os widgets" : sc.k === "pg" ? "Aparência desta página" : "Aparência de " + HOME_W[sc.id].name);
  setText($("lk-sub"), sc.k === "g" ? "Vale para todo o Início. Cada página e cada widget pode ter o seu, que vence este." : sc.k === "pg" ? "Vence o padrão geral; cada widget da página pode ter o seu." : "Vence a página e o padrão geral.");
  $("lk-body").innerHTML = AP_F.filter((x) => !(x.noW && sc.k === "w")).map(({ f, t, u, d, st }) => {
    const has = own[f] !== undefined, inh = LOOK.inherited(ap, sc, f, AP.pk), id = "ap-c-" + f;
    const note = `<span class="ap-src">${has ? "Valor próprio." : "Herdando " + AP_SRC[inh] + "."}</span>`;
    let ctl;
    if (f === "font") ctl = `<select id="${id}" data-ap="font" aria-label="${t}"><option value="">Herdar</option>${LOOK.FONTS.map((k) => `<option value="${k}"${own.font === k ? " selected" : ""}>${AP_FONT[k]}</option>`).join("")}</select>`;
    else if (u) { const v = has ? own[f] : apInhVal(ap, f) ?? d; ctl = `<input id="${id}" type="range" data-ap="${f}" min="${LOOK.RANGE[f][0]}" max="${LOOK.RANGE[f][1]}" step="${st}" value="${v}" aria-label="${t}"><span class="val" data-apv="${f}">${v}${u}</span>`; }
    else ctl = `<div class="ap-seg" role="group" aria-label="${t}">${[["", "Herdar", own[f] === undefined], ["1", "Ligado", own[f] === true], ["0", "Desligado", own[f] === false]].map(([v, n, on]) => `<button type="button" data-apb="${f}" data-v="${v}" aria-pressed="${on}">${n}</button>`).join("")}</div>`;
    return `<div class="ap-row"><label for="${id}">${t}</label>${ctl}${has && f !== "font" && u ? `<button class="btn sm" type="button" data-api="${f}">Herdar</button>` : ""}${note}</div>`;
  }).join("");
}
$("lk-body").addEventListener("input", (e) => {
  const f = e.target.dataset.ap; if (!f || e.target.tagName !== "INPUT") return;
  const x = AP_F.find((a) => a.f === f); setText(e.target.parentElement.querySelector(`[data-apv="${f}"]`), e.target.value + x.u);
  lookSave(LOOK.set(lookGet(), AP.sc, f, +e.target.value));
});
$("lk-body").addEventListener("change", (e) => {
  const f = e.target.dataset.ap; if (!f) return;
  if (f === "font") lookSave(LOOK.set(lookGet(), AP.sc, "font", e.target.value || undefined));
  apRender();
});
$("lk-body").addEventListener("click", (e) => {
  const b = e.target.closest("[data-apb], [data-api]"); if (!b) return; buzz(6);
  if (b.dataset.api) lookSave(LOOK.set(lookGet(), AP.sc, b.dataset.api, undefined));
  else lookSave(LOOK.set(lookGet(), AP.sc, b.dataset.apb, b.dataset.v === "" ? undefined : b.dataset.v === "1"));
  apRender();
});
$("lk-reset").onclick = () => { buzz(8); lookSave(LOOK.reset(lookGet(), AP.sc)); apRender(); };
$("lk-x").onclick = () => $("lk-dlg").classList.add("hidden");
$("lk-dlg").addEventListener("click", (e) => { if (e.target === $("lk-dlg")) $("lk-dlg").classList.add("hidden"); });
$("lk-open-g").onclick = () => apOpen({ k: "g" }, "");
$("lk-open-pg").onclick = () => { $("hw-gal").classList.add("hidden"); const pg = homePk ? edPage() : 0; apOpen({ k: "pg", key: lookPageKey(pg) }, lookPageKey(pg)); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") for (const id of ["lk-dlg", "stk"]) if (!$(id).classList.contains("hidden")) $(id).classList.add("hidden"); });
apSummary();

// ---- Papel de parede (a foto fica no PC; aqui só o fundo, escurecer e desfocar)
const wpCfg = () => LOOK.cleanWp(store.get("wallp", null));
const wpSave = (c) => { store.set("wallp", c); wpApply(); wpPaint(); };
function wpApply() {
  const c = wpCfg(), w = welcome && welcome.wp, on = !!(c.on && w && w.v && w.key), bg = $("wp-bg");
  document.documentElement.classList.toggle("wp", on);
  if (!on) { bg.style.backgroundImage = ""; bg.dataset.u = ""; return; }
  const url = PCL.url("/wallpaper?k=" + encodeURIComponent(w.key) + "&v=" + encodeURIComponent(w.v));
  if (bg.dataset.u !== url) { bg.dataset.u = url; bg.style.backgroundImage = `url("${url}")`; }
  bg.style.setProperty("--wp-dark", String(c.dark / 100)); bg.style.setProperty("--wp-blur", c.blur + "px");
}
function wpPaint() {
  const c = wpCfg(), w = welcome && welcome.wp, can = !!(welcome && welcome.features && welcome.features.wallpaper), has = !!(w && w.v);
  setText($("wp-st"), !can ? "Atualize o Companion no PC para usar" : has ? "Foto guardada neste PC" : "Sem foto");
  $("wp-pick").disabled = !can; $("wp-del").classList.toggle("hidden", !has);
  $("sw-wp").classList.toggle("on", c.on); $("wp-dark").value = c.dark; $("wp-blur").value = c.blur;
  setText($("wp-dv"), c.dark + "%"); setText($("wp-bv"), c.blur + " px");
}
$("sw-wp").onclick = () => { const c = wpCfg(); if (!c.on && !(welcome.wp && welcome.wp.v)) return toast("Escolha uma foto primeiro", "bad"); wpSave({ ...c, on: !c.on }); };
$("wp-dark").oninput = (e) => wpSave({ ...wpCfg(), dark: +e.target.value });
$("wp-blur").oninput = (e) => wpSave({ ...wpCfg(), blur: +e.target.value });
$("wp-pick").onclick = () => $("wp-file").click();
$("wp-del").onclick = async () => {
  try { await send("wallpaper.clear"); welcome.wp = { ...(welcome.wp || {}), v: "" }; wpSave({ ...wpCfg(), on: false }); toast("Papel de parede removido", "ok"); }
  catch (e) { if (e.message !== "offline") toast(e.message, "bad"); }
};
$("wp-file").onchange = async (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
  if (f.size > 4 * 1024 * 1024) return toast("A foto passa de 4 MB", "bad");
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return toast("Só JPEG, PNG ou WEBP", "bad");
  setText($("wp-st"), "Enviando…");
  try {
    const buf = new Uint8Array(await f.arrayBuffer()), CH = 600000, total = Math.max(1, Math.ceil(buf.length / CH)), sid = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    let r;
    for (let i = 0; i < total; i++) {
      const part = buf.subarray(i * CH, (i + 1) * CH); let bin = "";
      for (let k = 0; k < part.length; k += 8192) bin += String.fromCharCode.apply(null, part.subarray(k, k + 8192));
      r = await send("wallpaper.put", { sid, seq: i, total, data: btoa(bin) });
    }
    welcome.wp = { ...(welcome.wp || {}), v: r.v }; wpSave({ ...wpCfg(), on: true }); toast("Papel de parede enviado", "ok");
  } catch (er) { wpPaint(); if (er.message !== "offline") toast(er.message, "bad"); }
};
wpPaint();

// ---- Modelos de página (Início › Editar › +): cria uma página NOVA só com widgets que ainda não estão no Início
function edTplRender() { $("hw-tpl").innerHTML = LOOK.TPL.map((t) => `<button class="wd-pill" type="button" data-tpl="${t.id}">${ic("layers-plus")}<span>${esc(t.name)}</span></button>`).join(""); }
$("hw-tpl").onclick = (e) => {
  const b = e.target.closest("[data-tpl]"); if (!b) return;
  const tp = LOOK.TPL.find((x) => x.id === b.dataset.tpl), mode = ed.mode, prev = homeList.map((w) => ({ ...w })), prevNames = [...pgNames()];
  const p = LOOK.plan(homeList, tp, mode, HG, (id, z) => Object.hasOwn(HOME_W, id) && HOME_W[id].sizes.includes(z));
  if (p.error) return toast(p.error, "bad");
  buzz(8); $("hw-gal").classList.add("hidden");
  if (p.page !== null) {
    store.set("homepg", { ...homePg(), [mode]: p.page });
    if (!pgNames()[p.page]) store.set("pgnames", [0, 1, 2].map((k) => (k === p.page ? tp.name : pgNames()[k] || "")));
  }
  edApply(p.list);
  const sk = p.skipped.length ? ` (${p.skipped.length} não ${p.skipped.length === 1 ? "entrou" : "entraram"}: já estavam no Início ou não couberam)` : "";
  undoToast(`Página “${tp.name}” criada${sk}`, () => { if (ed.mode !== mode) return; store.set("pgnames", prevNames); edApply(HG.settle(prev, mode).list); }, "Desfazer", null, 7000);
};

// ---- Pilha: escolher e ordenar os widgets (até 8) e o girar sozinho
function stkOpen() { stkRender(); $("stk").classList.remove("hidden"); }
function stkSave(c) {
  const k = LOOK.cleanStack(c, (id) => Object.hasOwn(HOME_W, id)); store.set("stack", k); stk.i = Math.min(stk.i, Math.max(0, k.ids.length - 1)); stk.t = Date.now();
  for (const el of $("home").querySelectorAll('.hw[data-w="stack"]')) { hk(el, "stk")._sig = ""; HOME_W.stack.upd(el); }
  if (ed.on) edDecor();
  stkRender();
}
function stkRender() {
  const c = stkCfg(), full = c.ids.length >= LOOK.STACK_MAX, avail = Object.keys(HOME_W).filter((id) => id !== "stack" && !c.ids.includes(id));
  $("stk-body").innerHTML = `<h3>Na pilha (${c.ids.length} de ${LOOK.STACK_MAX})</h3>`
    + (c.ids.length ? c.ids.map((id, i) => `<div class="stk-row"><span>${esc(HOME_W[id].name)}</span><button type="button" data-stk-mv="${i}" data-d="-1" aria-label="Subir ${esc(HOME_W[id].name)}"${i ? "" : " disabled"}>${ic("chevron-up")}</button><button type="button" data-stk-mv="${i}" data-d="1" aria-label="Descer ${esc(HOME_W[id].name)}"${i < c.ids.length - 1 ? "" : " disabled"}>${ic("chevron-down")}</button><button type="button" data-stk-rm="${i}" aria-label="Tirar ${esc(HOME_W[id].name)} da pilha">${ic("circle-minus")}</button></div>`).join("") : '<p>Nenhum widget ainda.</p>')
    + `<h3>Adicionar</h3><div class="wd-pills">${avail.map((id) => `<button class="wd-pill" type="button" data-stk-add="${id}"${full ? " disabled" : ""}>${ic("circle-plus")}<span>${esc(HOME_W[id].name)}</span></button>`).join("")}</div>`
    + `<div class="ap-row"><label for="stk-auto">Girar sozinho</label><select id="stk-auto">${LOOK.STACK_AUTO.map((a) => `<option value="${a}"${a === c.auto ? " selected" : ""}>${a ? "a cada " + a + " s" : "Desligado"}</option>`).join("")}</select><span class="ap-src">Pausa ao tocar. Deslize para cima ou para baixo no widget para trocar; sem girar sozinho com movimento reduzido ou Economia.</span></div>`;
}
$("stk-body").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return; const c = stkCfg(); buzz(6);
  if (b.dataset.stkAdd) c.ids.push(b.dataset.stkAdd);
  else if (b.dataset.stkRm !== undefined) c.ids.splice(+b.dataset.stkRm, 1);
  else if (b.dataset.stkMv !== undefined) { const i = +b.dataset.stkMv, j = i + +b.dataset.d; if (j >= 0 && j < c.ids.length) [c.ids[i], c.ids[j]] = [c.ids[j], c.ids[i]]; }
  else return;
  stkSave(c);
});
$("stk-body").addEventListener("change", (e) => { if (e.target.id === "stk-auto") { const c = stkCfg(); c.auto = +e.target.value; stkSave(c); } });
$("stk-x").onclick = () => $("stk").classList.add("hidden");
$("stk").addEventListener("click", (e) => { if (e.target === $("stk")) $("stk").classList.add("hidden"); });


function homeShow() { ed.on = false; homeBuild(); loadTasks(); homeFetch(); }
async function homeTaskToggle(id, undo) {
  const d = tasksData, t = d?.items.find((x) => x.id === id); if (!t) return;
  buzz();
  const flip = (v) => { t.done = v; d.done = d.items.filter((x) => x.done).length; tasksBadge(d); tkView(d); homeUpd("tasks"); };
  const was = t.done; flip(!was);                       // otimista
  try {
    const r = await send("tasks.toggle", { id }); renderTasks(r);
    if (!undo) undoToast(was ? "Tarefa reaberta" : "Tarefa feita", () => homeTaskToggle(id, true));
  } catch (e) { flip(was); if (e.message !== "offline") toast(e.message, "bad"); }
}
$("home").addEventListener("click", (e) => {
  const q = e.target.closest("[data-q]"); if (q) { buzz(); return quickClick(q.dataset.q); }
  const pb = e.target.closest("[data-pm]"); if (pb) { if (pb.disabled) return; buzz(); return pb.dataset.pm === "skip" ? pomoCall("pomo.skip") : pomoToggle(); }
  const a = e.target.closest("[data-a]");
  if (a) {
    const m = state.now?.media;
    if (a.dataset.a === "play" && m) { const u = a.querySelector("use"); u.setAttribute("href", m.status === "playing" ? "#ic-play" : "#ic-pause"); }   // otimista
    return act("media." + (a.dataset.a === "play" ? "play_pause" : a.dataset.a));
  }
  const ch = e.target.closest("[data-cal-home]");
  if (ch) { const hw = ch.closest(".hw"); if (hw) calWGo(hw, 0); return; }
  const cj = e.target.closest("[data-cal-join]");
  if (cj) { buzz(); return void send("agenda.join", { id: cj.dataset.calJoin }).then(() => toast("Aberto no PC", "ok")).catch((er) => { if (er.message !== "offline") toast(er.message, "bad"); }); }
  if (e.target.closest("[data-ag=join]")) return agJoin();
  const t = e.target.closest(".trow[data-id]"); if (t) return homeTaskToggle(t.dataset.id);
  if (e.target.closest('.hw[data-w="reminders"]')) { buzz(8); showView("reminders"); }
  if (e.target.closest('.hw[data-w="now"]')) { buzz(8); showView("media"); }   // fora dos botões: abre o Rádio
  if (e.target.closest('.hw[data-w="dota"]')) { buzz(8); showView("dota"); }
  if (e.target.closest('.hw[data-w="trello"], .hw[data-w="monday"]')) { buzz(8); pm.mode = "list"; store.set("tkmode", "list"); pomoShowMode(); showView("tasks"); }
  if (e.target.closest('.hw[data-w="weather"]')) { if (e.target.closest("[data-wx]") || !wxData()) return wxGoSettings(); buzz(8); showView("weather"); }
});
$("home").addEventListener("keydown", (e) => { const t = e.target.closest(".trow[data-id]"); if (t && (e.key === " " || e.key === "Enter")) { e.preventDefault(); homeTaskToggle(t.dataset.id); } });
// 1×/s e só com o Início visível (gráficos e medidores)
setInterval(() => { if (vis("inicio") && !document.hidden) { homeUpd(); homeFetch(); } }, 1000);


"use strict";
/* LUMEUI:begin */
// ---- Lume (bolha, tela e Ajustes). Mesmas regras da bolinha do mic (área segura, posição por orientação, fora do layout), com ímã de borda.
// Tudo é do APARELHO (localStorage "mascot"/"lumepos"); do PC só chegam fatos (work.stream, eventos, Pomodoro, tarefas).
const LM = makeMascot(store, () => Date.now() / 1000);
const LU = { skin: LUME_SKINS[LM.skin()] || LUME_SKINS.lume, st: "happy", pos: store.get("lumepos", {}), drag: null, touch: Date.now(), partyUntil: 0, alertUntil: 0, work: null, wasSleeping: LM.sleeping(), taskSeen: null, press: 0 }, LUF = 56;
const LU_ST = { happy: "feliz", focus: "concentrado", tired: "cansado", thirst: "com sede", hunger: "com fome", sleep: "dormindo", party: "comemorando", alert: "avisando" };
(function lumeInit() {
  const st = document.createElement("style"); st.id = "lume-skin"; st.textContent = lumeSkinCss(LU.skin); document.head.append(st);
  $("lume-defs").innerHTML = `<defs>${LU.skin.defs}</defs>`;
  $("lume-fab").innerHTML = `<span class="lm-w">${lumeSvg(LU.skin)}</span>`;
})();
const lumeFab = $("lume-fab");
const lumeFocus = () => !!(pm.d && pm.d.phase === "focus" && pm.d.running);
const lumeOnline = () => !!(ws && ws.readyState === 1);
function lumeView() { const n = Date.now(); return LM.view(n / 1000, { focus: lumeFocus(), party: n < LU.partyUntil, alert: n < LU.alertUntil }); }
const lumeOn = () => LM.cfg().mode === "on";
const lumeHidden = () => !lumeOn() || LM.sleeping() || vis("mascot") || (LM.cfg().hideCtrl && (vis("mouse") || vis("screen")));
function lumeParty(ms = 2600) { LU.partyUntil = Date.now() + ms; setTimeout(lumePaint, ms + 50); lumePaint(); }
// Aviso importante: o Lume e o balão grande ficam juntos no centro (deitado: Lume à esquerda do balão; em pé: Lume em cima)
function lumeCenterXY() {
  const el = $("lume-bal"), bw = el.offsetWidth, bh = el.offsetHeight, W = innerWidth, H = innerHeight, cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (W > H) {
    const gw = LUF + 12 + bw, x0 = Math.round((W - gw) / 2), by = Math.round(cl((H - bh) / 2, 8, Math.max(8, H - bh - 8)));
    return { fx: x0, fy: cl(Math.round(by + Math.min(bh, 120) / 2 - LUF / 2), 8, H - LUF - 8), bx: x0 + LUF + 12, by };
  }
  const gh = LUF + 8 + bh, y0 = Math.round(cl((H - gh) / 2, 8, Math.max(8, H - gh - 8)));
  return { fx: Math.round((W - LUF) / 2), fy: y0, bx: Math.round(cl((W - bw) / 2, 8, W - bw - 8)), by: y0 + LUF + 8 };
}
function lumePlace() {
  if (LU.drag) return;
  if (LU.center && LB.cur && LB.cur.big) { const c = lumeCenterXY(); lumeFab.style.transform = `translate(${c.fx}px, ${c.fy}px)`; return; }
  const a = micFabArea(LUF), p = LU.pos[a.key] || { x: 0, y: 0.85 };
  let x = a.L + p.x * a.W, y = a.T + p.y * a.H;
  if (!micFab.classList.contains("hidden")) {   // o mic é controle e tem prioridade: o Lume desvia na vertical
    const r = micFab.getBoundingClientRect();
    if (r.width && Math.abs(x + LUF / 2 - (r.left + r.width / 2)) < 72 && Math.abs(y + LUF / 2 - (r.top + r.height / 2)) < 72) {
      const up = r.top - LUF - 8; y = up >= a.T ? up : Math.min(r.bottom + 8, a.T + a.H);
    }
  }
  lumeFab.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  lumeFab.classList.toggle("sl", p.x < 0.5); lumeFab.classList.toggle("sr", p.x >= 0.5);
}
function lumePaint() {
  const sl = LM.sleeping();
  if (LU.wasSleeping && !sl) { LU.wasSleeping = false; lumeWoke(); }
  LU.wasSleeping = sl;
  const v = lumeView(); LU.st = v.st;
  const sk = document.documentElement.classList; sk.toggle("lm-still", LM.cfg().economy); fxSync();
  document.querySelectorAll(".lm").forEach((e) => { e.classList.toggle("still", LM.cfg().economy); if (e.dataset.st !== v.st) e.dataset.st = v.st; });
  const hide = lumeHidden();
  lumeFab.classList.toggle("hidden", hide);
  if (typeof lumeBalPlace === "function") lumeBalPlace();
  if (vis("mascot")) lumeRender();
  if (hide) return;
  lumeFab.classList.toggle("peek", Date.now() - LU.touch > 8000 && !LU.drag && !LU.balOpen);
  lumeFab.setAttribute("aria-label", `Lume, ${LU_ST[v.st]}. Abrir`);
  lumePlace();
}
function lumeWoke() { lumeParty(1800); if (!lumeHidden() && lumeOn()) lumeSay({ src: "lume", text: "Voltei.", ms: 2500 }); else toast("O Lume acordou", "ok"); }
function lumeTap() { LU.touch = Date.now(); lumeMenuHide(); showView("mascot"); lumePaint(); }
// toque longo = menu rápido (Silenciar hoje, Pôr para dormir, Esconder)
function lumeMenuHide() { $("lume-menu").classList.add("hidden"); }
function lumeAnchor(el) {   // põe `el` ao lado da bolha (para o lado do miolo da tela); se bater na bolinha do mic, vai para cima ou para baixo da bolha
  const r = lumeFab.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, left = r.left + r.width / 2 < innerWidth / 2;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mic = micFab.classList.contains("hidden") ? null : micFab.getBoundingClientRect();
  const X = (x) => cl(x, 8, innerWidth - w - 8), Y = (y) => cl(y, 8, innerHeight - h - 8);
  const hit = (x, y) => !!mic && mic.width > 0 && !(x + w <= mic.left || x >= mic.right || y + h <= mic.top || y >= mic.bottom);
  const cands = [[X(left ? r.right + 6 : r.left - w - 6), Y(r.top + r.height / 2 - h / 2)], [X(r.left), Y(r.top - h - 6)], [X(r.left), Y(r.bottom + 6)]];
  const [x, y] = cands.find(([cx, cy]) => !hit(cx, cy)) || cands[0];
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function lumeMenuShow() {
  const m = $("lume-menu"); buzz(12);
  m.innerHTML = `<button data-lm="silence">${LM.silenced() ? "Voltar a falar hoje" : "Silenciar hoje"}</button><button data-lm="sleep">Pôr para dormir (${LM.cfg().sleepMin} min)</button><button data-lm="hide">Esconder o Lume</button>`;
  m.classList.remove("hidden"); lumeAnchor(m);
}
$("lume-menu").onclick = (e) => {
  const b = e.target.closest("[data-lm]"); if (!b) return; lumeMenuHide(); buzz(8);
  if (b.dataset.lm === "silence") { LM.silence(!LM.silenced()); toast(LM.silenced() ? "Lume em silêncio até amanhã" : "O Lume voltou a falar", "ok"); }
  else if (b.dataset.lm === "sleep") { LM.sleep(LM.cfg().sleepMin); toast("O Lume foi dormir", "ok"); }
  else { LM.setCfg({ mode: "hide" }); undoToast("Lume escondido (a tela fica em Mais)", () => { LM.setCfg({ mode: "on" }); lumePaint(); }, "Desfazer", null, 6000); }
  lumePaint(); lumeSetRender();
};
document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#lume-menu, #lume-fab")) lumeMenuHide(); });
lumeFab.addEventListener("pointerdown", (e) => {
  if (e.button > 0) return;
  LU.touch = Date.now(); lumeFab.classList.remove("peek");
  const a = micFabArea(LUF), r = lumeFab.getBoundingClientRect();
  LU.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: r.left, y0: r.top, a, moved: false, x: r.left, y: r.top, long: false };
  LU.drag.lt = setTimeout(() => { const d = LU.drag; if (d && !d.moved) { d.long = true; lumeMenuShow(); } }, 500);
  try { lumeFab.setPointerCapture(e.pointerId); } catch {}
});
lumeFab.addEventListener("pointermove", (e) => {
  const d = LU.drag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
  if (!d.moved && Math.hypot(dx, dy) < 8) return;
  if (!d.moved) { d.moved = true; clearTimeout(d.lt); lumeMenuHide(); lumeFab.classList.add("drag"); }
  d.x = Math.min(d.a.L + d.a.W, Math.max(d.a.L, d.x0 + dx)); d.y = Math.min(d.a.T + d.a.H, Math.max(d.a.T, d.y0 + dy));
  lumeFab.style.transform = `translate(${Math.round(d.x)}px, ${Math.round(d.y)}px)`;
});
const luEnd = (e, ok) => {
  const d = LU.drag; if (!d || e.pointerId !== d.id) return;
  clearTimeout(d.lt); LU.drag = null; lumeFab.classList.remove("drag"); LU.touch = Date.now();
  if (d.moved) {   // ímã: encosta na borda esquerda ou direita mais próxima; y fica onde foi solto
    LU.pos[d.a.key] = { x: d.x + LUF / 2 < d.a.L + (d.a.W + LUF) / 2 ? 0 : 1, y: +((d.y - d.a.T) / (d.a.H || 1)).toFixed(3) };
    store.set("lumepos", LU.pos);
  } else if (ok && !d.long) lumeTap();
  lumePlace();
};
lumeFab.addEventListener("pointerup", (e) => luEnd(e, true));
lumeFab.addEventListener("pointercancel", (e) => luEnd(e, false));
lumeFab.addEventListener("click", (e) => { if (e.detail === 0) lumeTap(); });   // teclado (Enter/Espaço)
lumeFab.addEventListener("contextmenu", (e) => { e.preventDefault(); });
setInterval(lumePaint, 2000);
addEventListener("resize", lumePaint); addEventListener("orientationchange", () => setTimeout(lumePaint, 200));
document.addEventListener("visibilitychange", () => { document.documentElement.classList.toggle("lm-pause", document.hidden); lumePaint(); });

// ---- ganhos reais: só estes fatos fazem os medidores subirem
function lumeTasks(d) {   // tarefa concluída (tasks.get / toque na tarefa): primeira leitura só marca a linha de base
  const items = (d && d.items) || [], done = new Set(items.filter((t) => t.done).map((t) => String(t.id)));
  if (LU.taskSeen) for (const id of done) if (!LU.taskSeen.has(id) && LM.act("task", Date.now() / 1000, { id }).ok && LM.cfg().tasks.on) lumeParty();
  LU.taskSeen = done;
}
function lumeDone(src, d) { try { if (LM.done(src, d, Date.now() / 1000) && LM.cfg().tasks.on) lumeParty(); } catch { /* sem Lume */ } }   // Trello/monday em Aprovar = tarefa concluída
function lumeFocusDone() { LM.act("focus"); if (LM.cfg().pomo.on) lumeParty(); }
function lumeWork(d) {   // work.stream do PC ativo: minutos contínuos; a sequência acabar depois de 30+ min = pausa de verdade
  const prev = LU.work;
  LU.work = d && Number.isFinite(d.minutes) ? { minutes: d.minutes, app: d.app || null } : null;
  if (prev && prev.minutes >= 30 && LU.work && LU.work.minutes === 0 && LM.act("pause", Date.now() / 1000, { auto: true }).ok) lumeParty();
}

// ---- tela do Lume (Mais › Lume): o QUARTO. Cena em tela cheia; tudo usa o mesmo LM (nenhuma regra nova). Do PC só entra a previsão (chuva na janela).
// Interações: arrastar a tigela/o pote até o Lume (ou tocar neles), tocar na cama (dormir), na janela (pausa, com confirmação), no relógio (histórico) e no Lume (carinho, só animação).
const LU_LINE = {   // frases fixas (voz do Lume, sem dado do PC); a variação gira por hora, nunca por sorteio
  happy: ["Tudo bem por aqui.", "Estou por perto.", "Dia tranquilo, pelo que vejo."], focus: ["Concentrado: sem avisos durante o foco.", "Shh, foco em andamento."],
  tired: ["Cansado. Uma pausa de verdade ajuda.", "Um alongamento cairia bem."], thirst: ["Com sede. Beba água com ele.", "Um copo d'água e já melhoro."],
  hunger: ["Com fome. Petiscos vêm de tarefas e focos concluídos.", "Concluir algo rende um petisco."], sleep: ["Dormindo."], party: ["Comemorando!", "Boa!"], alert: ["Tem um aviso para você."] };
const lumeLine = (st) => { const a = LU_LINE[st] || LU_LINE.happy; return a[new Date().getHours() % a.length]; };
const LU_KIND = { water: "Bebeu água", pause: "Pausa feita", task: "Tarefa concluída", focus: "Foco concluído", feed: "Petisco", sleep: "Foi dormir", wake: "Acordou", say: "Lume falou" };
const LU_SAY = { water: "lembrete de água", pause: "lembrete de pausa", eod: "resumo do dia" };
const hhmm = (t) => new Date(t * 1000).toTimeString().slice(0, 5);
const RM = { room: LUME_ROOMS.quarto, L: null, geo: null, pd: null, sig: "", min: -1, histSig: "" };
(function rmCss() { const st = document.createElement("style"); st.id = "lume-room"; st.textContent = lumeRoomCss(RM.room); document.head.append(st); })();
const RM_RAIN = (c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (c >= 95 && c <= 99);
function rmBuild(root) {
  const R = RM.room;
  root.innerHTML = `<div class="rm" id="rm">
    <svg class="rm-bg" id="rm-bg" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false"></svg>
    <button class="rm-it" data-it="win" aria-label="Janela: registrar uma pausa"></button>
    <button class="rm-it" data-it="clk" aria-label="Relógio: histórico do dia"></button>
    <button class="rm-it" data-it="bed" aria-label="Cama: pôr o Lume para dormir"></button>
    <button class="rm-it rm-drag" data-it="water" aria-label="Tigela d'água: dar água. Arraste até o Lume ou toque">${R.icons.water}</button>
    <button class="rm-it rm-drag rm-jar" data-it="feed" aria-label="Pote de petiscos">${R.icons.snack}<b class="rm-badge">0</b></button>
    <button class="rm-lume" data-it="lume" aria-label="Lume">${lumeSvg(LU.skin)}</button>
    <div class="rm-top" role="group" aria-label="Status do Lume">
      <span class="rm-m" data-m="water" role="img">${ic("droplets")}<i class="rm-b"><b></b></i></span>
      <span class="rm-m" data-m="sat" role="img">${ic("coffee")}<i class="rm-b"><b></b></i></span>
      <span class="rm-m" data-m="energy" role="img">${ic("sun")}<i class="rm-b"><b></b></i></span></div>
    <button class="rm-hist" data-it="hist" aria-label="Histórico do dia">${ic("history")}</button>
    <div class="rm-note hidden" id="rm-note"></div>
    <div class="rm-pop hidden" id="rm-pop" role="dialog"></div>
    <div class="rm-sheet" id="rm-sheet"><div class="rm-sb" data-it="sheetx"></div><div class="rm-sp" role="dialog" aria-label="Histórico do dia"><div class="rm-sh"><b>Hoje</b><button class="btn sm" data-it="sheetx">Fechar</button></div><div id="rm-hist"></div></div></div>
  </div>`;
  root._built = true; RM.L = null; RM.sig = ""; RM.min = -1;
}
function rmFit(root) {
  const rm = $("rm"), cw = rm.clientWidth, ch = rm.clientHeight; if (!cw || !ch) return false;
  const L = cw >= ch ? "land" : "port", P = RM.room.pos[L], bg = $("rm-bg");
  if (L !== RM.L) { RM.L = L; bg.setAttribute("viewBox", `0 0 ${P.w} ${P.h}`); bg.innerHTML = RM.room.art(P); RM.min = -1; }
  // escala: cobre a tela ("slice") mas nunca corta a zona segura dos itens (P.safe); o que sobra vira parede/chão lisos (fundo em degradê duro na linha do chão)
  const s = Math.min(Math.max(cw / P.w, ch / P.h), cw / P.safe.w, ch / P.safe.h), ox = (cw - P.w * s) / 2, oy = (ch - P.h * s) / 2, g = { s, ox, oy, P, cw, ch };
  bg.style.left = Math.round(ox) + "px"; bg.style.top = Math.round(oy) + "px"; bg.style.width = Math.ceil(P.w * s) + "px"; bg.style.height = Math.ceil(P.h * s) + "px"; rm.style.setProperty("--fy", Math.round(oy + P.fl * s) + "px");
  const key = [cw, ch, L].join("x"); if (RM.geoKey === key) return true; RM.geoKey = key; RM.geo = g;
  const put = (sel, b, min = 44) => {
    const el = rm.querySelector(sel), pw = Math.max(min, b.w * s), ph = Math.max(min, b.h * s), cx = ox + (b.x + b.w / 2) * s, cy = oy + (b.y + b.h / 2) * s;
    el.style.width = pw + "px"; el.style.height = ph + "px"; el.style.left = Math.round(cx - pw / 2) + "px"; el.style.top = Math.round(cy - ph / 2) + "px";
  };
  put('[data-it="win"]', P.win); put('[data-it="bed"]', P.bed); put('[data-it="water"]', P.bowl); put('[data-it="feed"]', P.jar);
  put('[data-it="clk"]', { x: P.clk.cx - P.clk.r, y: P.clk.cy - P.clk.r, w: P.clk.r * 2, h: P.clk.r * 2 });
  const lm = rm.querySelector(".rm-lume"), ls = P.lume.s * s; lm.style.width = lm.style.height = ls + "px";
  RM.lumePos = { x: ox + P.lume.x * s, y: oy + P.lume.y * s, s: ls };
  const b = P.bed, bx = ox + (b.x + b.w * 0.5) * s, by = oy + (b.y + b.h * 0.15) * s;   // dormindo: o Lume deita na cama
  RM.sleepPos = { dx: bx - (RM.lumePos.x + ls / 2), dy: by - (RM.lumePos.y + ls * 0.55), k: Math.min(0.62, (b.w * s * 0.9) / ls) };
  return true;
}
function rmUpdate(root) {
  const rm = $("rm"); if (!rm || !RM.geo) return;
  const now = new Date(), v = lumeView(), n = v.needs, sl = LM.sleeping(), hr = now.getHours(), night = hr >= 19 || hr < 6, code = wx.d && wx.d.current ? wx.d.current.code : null, rain = Number.isFinite(code) && RM_RAIN(code);
  const sn = LM.snacks(), mode = LM.cfg().mode, foc = lumeFocus(), sil = LM.silenced(), until = sl ? hhmm(LM.sleepUntil()) : "";
  const sig = JSON.stringify([v.st, n, v.labels, sl, night, rain, sn, mode, foc, sil, until, RM.L, RM.geoKey, LU.skin.id]);
  if (sig !== RM.sig) {
    RM.sig = sig;
    rm.toggleAttribute("data-night", night); rm.toggleAttribute("data-rain", rain); rm.toggleAttribute("data-sleep", sl);
    const lm = rm.querySelector(".rm-lume"), p = RM.lumePos, sp = RM.sleepPos;
    lm.style.left = p.x + "px"; lm.style.top = p.y + "px";
    lm.style.transform = sl ? `translate(${Math.round(sp.dx)}px, ${Math.round(sp.dy)}px) scale(${sp.k.toFixed(2)})` : "none";
    lm.setAttribute("aria-label", `Lume, ${LU_ST[v.st]}. ${sl ? "Dormindo até " + until + "." : lumeLine(v.st)} Toque para carinho`);
    rm.querySelectorAll(".lm").forEach((e) => { if (e.dataset.st !== v.st) e.dataset.st = v.st; });
    for (const [k, lab, val, txt] of [["water", "Sede", n.water, v.labels.water], ["sat", "Fome", n.sat, v.labels.sat], ["energy", "Energia", n.energy, v.labels.energy]]) {
      const m = rm.querySelector(`[data-m="${k}"]`); m.setAttribute("aria-label", `${lab}: ${txt}`); m.title = `${lab}: ${txt}`; m.querySelector("b").style.width = val + "%";
    }
    const jar = rm.querySelector(".rm-jar"); jar.classList.toggle("empty", !sn); jar.querySelector(".rm-badge").textContent = sn; jar.setAttribute("aria-label", sn ? `Pote de petiscos, ${sn}. Arraste até o Lume ou toque` : "Pote de petiscos vazio: conclua uma tarefa ou um foco");
    rm.querySelector('[data-it="bed"]').setAttribute("aria-label", sl ? "Cama: acordar o Lume" : "Cama: pôr o Lume para dormir");
    const note = $("rm-note");
    const txt = mode === "off" ? "" : sl ? `Dormindo até ${until}` : foc ? "Foco: sem avisos" : sil ? "Em silêncio até amanhã" : "";
    note.classList.toggle("hidden", !txt && mode !== "off"); note.innerHTML = mode === "off" ? '<button class="btn sm primary" data-it="on">Ligar o Lume</button>' : esc(txt);
  }
  if (RM.min !== now.getMinutes() + hr * 60) {   // relógio do aparelho: ponteiros
    RM.min = now.getMinutes() + hr * 60;
    rm.querySelectorAll(".rm-hh,.rm-mh").forEach((e) => e.setAttribute("transform", `rotate(${e.classList.contains("rm-hh") ? ((hr % 12) + now.getMinutes() / 60) * 30 : now.getMinutes() * 6} ${e.dataset.c})`));
  }
  if ($("rm-sheet").classList.contains("on")) rmHist();
}
function rmHist() {
  const t = Date.now() / 1000, c = LM.counts(), h = LM.history(t, 7).filter((d) => d.items.length);
  const html = `<p class="lm-foot">${c.water} ${c.water === 1 ? "copo" : "copos"} · ${c.pause} ${c.pause === 1 ? "pausa" : "pausas"} · ${c.focus} ${c.focus === 1 ? "foco" : "focos"} · ${c.task} ${c.task === 1 ? "tarefa" : "tarefas"}</p>` +
    (h.map((d, i) => `<div class="lm-day">${i === 0 && d.day === LM.ymd(t) ? "Hoje" : d.day.split("-").reverse().slice(0, 2).join("/")}</div>` +
      d.items.slice(0, 30).map((it) => `<div class="lm-it"><time>${hhmm(it[0])}</time><span>${it[1] === "say" ? "Lume falou: " + (LU_SAY[it[2]] || "aviso") : LU_KIND[it[1]] + (it[1] === "pause" && it[2] === "auto" ? " (detectada no PC)" : it[1] === "sleep" ? (it[2] === "day" ? " até amanhã" : ` (${it[2]} min)`) : "")}</span></div>`).join("")).join("") || '<p class="lm-foot">Nada ainda hoje.</p>');
  if (html !== RM.histSig) { RM.histSig = html; $("rm-hist").innerHTML = html; }
}
function lumeRender() {
  const root = $("t-mascot"); if (!root) return;
  if (!root._built) rmBuild(root);
  if (rmFit(root)) rmUpdate(root);
}
// ---- interações
const rmPopHide = () => { const p = $("rm-pop"); if (p) p.classList.add("hidden"); };
function rmPopShow(anchor, html) {
  const p = $("rm-pop"), rm = $("rm"); p.innerHTML = html; p.classList.remove("hidden");
  const a = anchor.getBoundingClientRect(), r = rm.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  const x = Math.max(6, Math.min(r.width - w - 6, a.left - r.left + a.width / 2 - w / 2)), up = a.top - r.top - h - 6, y = up >= 6 ? up : Math.min(r.height - h - 6, a.bottom - r.top + 6);
  p.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  const f = p.querySelector("button"); if (f) f.focus({ preventScroll: true });
}
function rmSheet(on) { $("rm-sheet").classList.toggle("on", on); if (on) { RM.histSig = ""; rmHist(); } }
function rmAct(k) {
  if (LM.sleeping()) return toast("Ele está dormindo. Acorde-o na cama", "warn");
  const r = LM.act(k); if (r.ok) lumeParty(); else toast(r.why, "warn");
  lumePaint(); lumeRender();
}
function rmPet() {
  if (LM.sleeping()) return toast("Shh, ele está dormindo", "warn");
  const rm = $("rm"), l = rm.querySelector(".rm-lume"), h = document.createElement("span"); h.className = "rm-heart"; h.innerHTML = ic("heart");
  h.style.left = RM.lumePos.x + RM.lumePos.s * 0.55 + "px"; h.style.top = RM.lumePos.y + "px"; rm.append(h); setTimeout(() => h.remove(), 1100);
  l.classList.remove("pet"); void l.offsetWidth; l.classList.add("pet"); lumeParty(1500);   // só animação: nenhum medidor muda
}
function rmTap(it, b) {
  buzz(8); rmPopHide();
  if (it === "water") rmAct("water");
  else if (it === "feed") { if (LM.snacks()) rmAct("feed"); else { b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); toast("Sem petiscos: conclua uma tarefa ou um foco", "warn"); } }
  else if (it === "bed") {
    if (LM.sleeping()) rmPopShow(b, '<span class="rm-pt">Dormindo</span><button class="btn sm primary" data-pop="wake">Acordar agora</button>');
    else rmPopShow(b, '<span class="rm-pt">Dormir por quanto tempo?</span>' + [15, 30, 60, 120].map((m) => `<button class="btn sm" data-pop="sleep" data-min="${m}">${m < 60 ? m + " min" : m / 60 + " h"}</button>`).join("") + '<button class="btn sm" data-pop="sleep" data-min="day">Até amanhã</button>');
  }
  else if (it === "win") rmPopShow(b, '<span class="rm-pt">Fez uma pausa de verdade?</span><button class="btn sm primary" data-pop="pause">Sim, registrar</button><button class="btn sm" data-pop="x">Agora não</button>');
  else if (it === "clk" || it === "hist") rmSheet(true);
  else if (it === "sheetx") rmSheet(false);
  else if (it === "lume") rmPet();
  else if (it === "on") { LM.setCfg({ mode: "on" }); lumeSetRender(); lumePaint(); lumeRender(); }
}
(function rmEvents() {
  const root = $("t-mascot");
  const near = (x, y) => { const p = RM.lumePos, r = $("rm").getBoundingClientRect(); return Math.hypot(x - r.left - (p.x + p.s / 2), y - r.top - (p.y + p.s * 0.6)) < Math.max(56, p.s * 0.5); };
  root.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-it]"); if (!b || e.button > 0) return;
    if (!e.target.closest("#rm-pop")) rmPopHide();
    RM.pd = { id: e.pointerId, it: b.dataset.it, b, sx: e.clientX, sy: e.clientY, drag: false };
    if (b.classList.contains("rm-drag")) try { b.setPointerCapture(e.pointerId); } catch {}
  });
  root.addEventListener("pointermove", (e) => {
    const d = RM.pd; if (!d || e.pointerId !== d.id || !d.b.classList.contains("rm-drag")) return;
    if (!d.drag) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return;
      if (d.it === "feed" && !LM.snacks()) return;   // sem petisco não há o que arrastar (o toque avisa)
      d.drag = true; const g = document.createElement("div"); g.className = "rm-ghost"; g.innerHTML = d.b.querySelector("svg").outerHTML; $("rm").append(g); d.g = g; d.b.classList.add("lifted");
    }
    const r = $("rm").getBoundingClientRect(); d.g.style.transform = `translate(${Math.round(e.clientX - r.left)}px, ${Math.round(e.clientY - r.top)}px)`;
    root.querySelector(".rm-lume").classList.toggle("hot", near(e.clientX, e.clientY));
  });
  const end = (e, ok) => {
    const d = RM.pd; if (!d || e.pointerId !== d.id) return; RM.pd = null;
    root.querySelector(".rm-lume").classList.remove("hot"); d.b.classList.remove("lifted");
    if (d.drag) { d.g.remove(); if (ok && near(e.clientX, e.clientY)) rmAct(d.it); }
    else if (ok) rmTap(d.it, d.b);
  };
  root.addEventListener("pointerup", (e) => end(e, true));
  root.addEventListener("pointercancel", (e) => end(e, false));
  root.addEventListener("click", (e) => {   // teclado (Enter/Espaço) e leitor de tela: o toque já foi tratado no pointerup
    const b = e.target.closest("[data-it]"); if (b && e.detail === 0) rmTap(b.dataset.it, b);
    const p = e.target.closest("[data-pop]"); if (!p) return; buzz(8);
    const k = p.dataset.pop, t = Date.now() / 1000; rmPopHide();
    if (k === "sleep") { LM.sleep(p.dataset.min === "day" ? "day" : +p.dataset.min, t); toast("O Lume foi dormir", "ok"); }
    else if (k === "wake") { LM.wake(t); lumeWoke(); }
    else if (k === "pause") { const r = LM.act("pause", t); if (r.ok) lumeParty(); else toast(r.why, "warn"); }
    lumePaint(); lumeRender();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && vis("mascot")) { rmPopHide(); rmSheet(false); } });
  document.addEventListener("pointerdown", (e) => { if (vis("mascot") && !e.target.closest("#rm-pop, [data-it]")) rmPopHide(); });
})();

// ---- balão do Lume + roteador de avisos: o aviso do PC é apresentado UMA vez, como balão ou como toast (Ajustes › Lume, por tipo).
// Os efeitos do handler (lista de notificações, som, vibração, notificação do sistema) continuam iguais; só o toast é desviado (lumeCap).
const LB = { q: [], cur: null, t: 0 };
const LU_TYPE = { notif: "notif", "steam.done": "steam", download: "download", export: "export", alert: "alert", "pomo.done": "pomo", "trello.digest": "trello", "monday.digest": "monday", "focus.summary": "focus", "agenda.soon": "agenda", "work.autolink": "linkcard" };
const lumeCanBalloon = (type) => lumeOn() && !lumeHidden() && !document.hidden && LM.cfg().route[type] === "b" && (type !== "trello" || LM.cfg().trello.on);
function lumeEvent(m, run) {
  const type = LU_TYPE[m.kind];
  if (!type || !lumeCanBalloon(type)) return run();
  lumeCap = {}; let cap; try { run(); } finally { cap = lumeCap; lumeCap = null; }
  if (type === "trello" || type === "monday") { if (cap.msg) lumeSay({ src: "pc", text: m.title || cap.msg, act: cap.fn, label: cap.label }); return; }   // só a contagem do título; nome de card nunca no balão
  if (type === "notif") lumeSay({ src: "pc", title: m.app || "", text: [m.title, m.body].filter(Boolean).join(" · "), sheet: homeNotif[0] || null });
  else if (cap.msg) lumeSay({ src: "pc", text: cap.msg, act: cap.fn, label: cap.label, alt: cap.alt });
}
function lumeSay(o) {
  o.text = String(o.text || "").slice(0, o.choices ? 180 : 140); if (o.title) o.title = String(o.title).slice(0, 28);
  if (!o.text) return;
  if (LB.cur) { if (LB.q.length < 3) LB.q.push(o); lumeBalDraw(); return; }
  lumeBalShow(o);
}
function lumeBalDraw() {
  const o = LB.cur, el = $("lume-bal"), pc = PCL.active();
  el.classList.toggle("big", !!o.big);
  const chip = o.src === "pc" ? `<span class="lb-pc"><i style="background:${PC_COLORS[pc.color] || "#888"}"></i>${esc(pc.name)}</span>` : '<span class="lb-pc">Lume</span>';
  el.innerHTML = `<div class="lb-h">${chip}${LB.q.length ? `<em>+${LB.q.length}</em>` : ""}<button class="lb-x" data-lb="x" aria-label="Dispensar">×</button></div>${o.title ? `<b>${esc(o.title)}</b>` : ""}<div class="lb-t" data-lb="t"${o.sheet ? ` data-ni="${o.sheet.id}" role="button" aria-label="Ver o aviso completo"` : ""}>${esc(o.text)}</div>` +
    (o.choices ? `<div class="lb-ch">${o.choices.map((c, i) => `<button data-lb="c${i}" title="${esc(c.label)}">${esc(c.label)}</button>`).join("")}</div>` : "") +
    (o.sec ? `<div class="lb-sec">${o.sec.map((c, i) => `<button data-lb="s${i}">${esc(c.label)}</button>`).join("")}</div>` : "") +
    (o.act ? `<button class="lb-a" data-lb="a">${esc(o.label || "Abrir")}</button>` : "") + (o.alt ? `<button class="lb-a" data-lb="b">${esc(o.alt[0])}</button>` : "");
  lumeBalPlace();
}
function lumeBalShow(o) {
  LB.cur = o; LU.balOpen = true; LU.alertUntil = Date.now() + 9000; LU.touch = Date.now(); LU.center = !!o.big; lumeFab.classList.toggle("center", !!o.big);
  $("lume-bal").classList.remove("hidden"); lumePaint(); lumeBalDraw();
  clearTimeout(LB.t); LB.t = setTimeout(() => lumeBalClose(false), o.ms || (o.act ? 9000 : 6000));
}
function lumeBalClose(acted) {
  clearTimeout(LB.t); const o = LB.cur; LB.cur = null; LU.balOpen = false; LU.alertUntil = 0; LU.center = false; $("lume-bal").classList.add("hidden"); $("lume-bal").classList.remove("big");
  setTimeout(() => { if (!LU.center) lumeFab.classList.remove("center"); }, 450);
  if (o && o.id) { if (acted) LM.acted(o.id); else LM.ignored(o.id); }
  if (LB.q.length) setTimeout(() => lumeBalShow(LB.q.shift()), 350);
  lumePaint();
}
function lumeBalPlace() {
  const el = $("lume-bal");
  if (!LB.cur) return;
  if (lumeFab.classList.contains("hidden")) return lumeBalClose(false);
  if (LB.cur.big) { const c = lumeCenterXY(); el.style.transform = `translate(${c.bx}px, ${c.by}px)`; return; }
  lumeAnchor(el);
}
$("lume-bal").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lb]"); if (!b) return; buzz(8);
  const o = LB.cur; if (!o) return;
  if (o.ack) impAck(o.ack);
  if (b.dataset.lb === "x") return lumeBalClose(false);
  if (b.dataset.lb === "t" && o.sheet) { const r = o.sheet; lumeBalClose(true); nsOpen(r); return; }
  const cs = /^([cs])(\d)$/.exec(b.dataset.lb), f = cs ? (cs[1] === "c" ? o.choices : o.sec)[+cs[2]].fn : b.dataset.lb === "b" ? o.alt[1] : o.act; lumeBalClose(true); if (f) try { f(); } catch {}
});

// ---- Ligar card do Trello: o servidor pergunta (qid + até 3 cards do cliente); aqui só se apresenta e se manda qid + card de volta.
// Foco rodando = segura e entrega na pausa; Lume dormindo/escondido ou rota "Aviso comum" = folha #lk-sheet com os mesmos botões.
const LK = { q: null, shown: null };
const lkKey = (q) => q.id + ":" + (q.n || 0);   // a repetição do servidor (n) conta como pergunta nova
const lkAns = (op, extra) => send("work.link_" + op, Object.assign({ qid: LK.q && LK.q.id }, extra)).catch(() => toast("Não consegui ligar o card", "warn"));
function lkParts(q) {
  const fn = (c) => () => lkAns("pick", { card: c.short }).then(() => toast("Card ligado", "ok"));
  return { text: `Você está em ${q.client}${q.file ? ` (arquivo ${q.file.length > 32 ? q.file.slice(0, 31) + "…" : q.file})` : ""}. É qual card?`,
    choices: q.cards.map((c) => ({ label: c.name, fn: fn(c) })),
    sec: [{ label: "Nenhum", fn: () => lkAns("none") }, { label: "Depois", fn: () => lkAns("later") }] };
}
function lkSheetHide() { const e = $("lk-sheet"); e.classList.add("hidden"); e.innerHTML = ""; }
function lkSheetShow(q) {
  const o = lkParts(q), e = $("lk-sheet"); e._o = o;
  e.innerHTML = `<div class="lb-t">${esc(o.text)}</div><div class="lb-ch">${o.choices.map((c, i) => `<button data-lk="c${i}" title="${esc(c.label)}">${esc(c.label)}</button>`).join("")}</div><div class="lb-sec">${o.sec.map((c, i) => `<button data-lk="s${i}">${esc(c.label)}</button>`).join("")}</div>`;
  e.classList.remove("hidden");
}
$("lk-sheet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lk]"), o = $("lk-sheet")._o; if (!b || !o) return;
  const m = /^([cs])(\d)$/.exec(b.dataset.lk); if (!m) return; buzz(8);
  const f = (m[1] === "c" ? o.choices : o.sec)[+m[2]].fn; lkSheetHide(); try { f(); } catch {}
});
function linkAskPresent(q) {
  LK.shown = lkKey(q);
  const imp = q.level === "important" && impWanted("linkcard") && !document.hidden;
  if (imp) { impFlash(); buzz(30); }
  if (lumeOn() && !lumeHidden() && !document.hidden && LM.cfg().route.linkcard === "b") {
    lkSheetHide(); const o = lkParts(q);
    if (LB.cur) lumeBalClose(false);
    return lumeSay({ src: "lume", text: o.text, choices: o.choices, sec: o.sec, ms: 40000, big: imp });
  }
  lkSheetShow(q);
}
function linkAskTry() {
  const q = LK.q;
  if (!q || LK.shown === lkKey(q) || document.hidden || lumeFocus() || LB.cur) return;
  if (lumeOn() && LM.silenced(Date.now() / 1000)) return;
  linkAskPresent(q);
}
function linkAskSet(d) {
  LK.q = d && d.id && Array.isArray(d.cards) ? d : null;
  if (!LK.q) { LK.shown = null; lkSheetHide(); if (LB.cur && LB.cur.choices) lumeBalClose(false); }
  else linkAskTry();
  if (workData && vis("work")) wkNow();
}
function linkAutoNotice(m) {
  const t = `Liguei ${m.client} - ${m.job} ao ${m.src === "md" ? "item do monday" : "card do Trello"}`;
  undoToast(t, () => send("work.link_undo", { id: m.id }).then(() => toast("Ligação desfeita", "ok"), () => toast("Não consegui desfazer", "warn")), "Desfazer", null, 9000);
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-lkopen]"); if (b && LK.q) { LK.shown = null; linkAskPresent(LK.q); } });

// ---- Ajustes › Lume (tudo no aparelho)
const LU_ROUTES = { notif: "Notificações do PC", export: "Arquivo exportado", alert: "Arquivo fora do lugar", pomo: "Pomodoro", trello: "Trello", monday: "monday", steam: "Download da Steam", download: "Download concluído", focus: "Resumo do foco", agenda: "Aviso de reunião", lunch: "Lembrete de almoço", linkcard: "Ligar card do Trello" };
function lumeSetRender() {
  const slots = document.querySelectorAll("[data-lume]"); if (!slots.length) return;
  const c = LM.cfg(), sw = (k, on, lab) => `<button class="switch${on ? " on" : ""}" data-lk="${k}" data-t="sw" aria-pressed="${on}" aria-label="${lab}"></button>`;
  const sel = (k, val, opts, lab) => `<select class="sel" data-lk="${k}" aria-label="${lab}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(val) ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  const row = (lab, small, ctl) => `<div class="set"><label>${lab}${small ? `<small>${small}</small>` : ""}</label><span class="lm-ctl">${ctl}</span></div>`;
  const noWork = welcome.host && !welcome.features?.work ? "indisponível neste PC" : "";
  const P = {};
  P.geral =
    row("Mostrar o Lume", "Bolha sobre as telas; “só pela tela” esconde a bolha e os balões", sel("mode", c.mode, [["on", "Ligado"], ["hide", "Só pela tela"], ["off", "Desligado"]], "Mostrar o Lume")) +
    row("Economia", "Sem animação (poses paradas); liga sozinho com “reduzir movimento” do sistema", sw("economy", c.economy, "Economia")) +
    row("Esconder em Mouse e Tela do PC", "Nessas telas a bolha atrapalharia", sw("hideCtrl", c.hideCtrl, "Esconder em Mouse e Tela do PC")) +
    row("Silenciar hoje", "Corta os lembretes dele até amanhã (avisos do PC continuam)", sw("silence", c.silence === LM.ymd(Date.now() / 1000), "Silenciar hoje")) +
    row("Posição do Lume", "Volta à borda esquerda, embaixo", '<button class="btn sm" data-lk="pos" data-t="btn">Recolocar</button>') +
    row("Zerar o Lume", "Apaga estado e histórico; os ajustes ficam", '<button class="btn sm" data-lk="reset" data-t="btn">Zerar</button>');
  P.lemb =
    row("Água", "Uma fala do Lume, sem número", sw("water.on", c.water.on, "Lembrete de água") + sel("water.min", c.water.min, [[60, "60 min"], [90, "90 min"], [120, "120 min"], [180, "180 min"]], "Água a cada")) +
    row("Pausa por trabalho contínuo", noWork || "Usa os minutos reais de trabalho no PC ativo", sw("pause.on", c.pause.on, "Lembrete de pausa") + sel("pause.after", c.pause.after, [[45, "45 min"], [60, "60 min"], [90, "90 min"], [120, "120 min"]], "Pausa após")) +
    row("Repetir a pausa", "Depois do primeiro aviso, no máximo 3 por sequência", sel("pause.every", c.pause.every, [[15, "a cada 15 min"], [30, "a cada 30 min"], [0, "nunca"]], "Repetir a pausa")) +
    row("Pomodoro", "Comemora o foco concluído", sw("pomo.on", c.pomo.on, "Pomodoro")) +
    row("Fim do dia", "Só números reais de trabalho e tarefas; sem dado, ele não fala", sw("eod.on", c.eod.on, "Fim do dia") + `<input type="time" class="sel" data-lk="eod.at" value="${c.eod.at}" aria-label="Horário do fim do dia">`) +
    row("Almoço", "Pergunta na hora; “Vou agora” registra uma pausa. Se houver card em Em execução, pergunta se já tirou (só leitura, nada é alterado no Trello)", sw("lunch.on", c.lunch.on, "Lembrete de almoço") + `<input type="time" class="sel" data-lk="lunch.at" value="${c.lunch.at}" aria-label="Horário do almoço">` + sel("lunch.days", c.lunch.days, [["wk", "Dias úteis"], ["all", "Todos os dias"]], "Dias do lembrete de almoço")) +
    row("Tarefas", "Comemora tarefa concluída", sw("tasks.on", c.tasks.on, "Tarefas")) +
    row("Trello", "Resumo das 9 h pelo balão (só a contagem; toque abre a lista)", sw("trello.on", c.trello.on, "Trello"));
  P.hor =
    row("Horário ativo", "Fora dele o Lume não fala (avisos do PC seguem no toast)", `<input type="time" class="sel" data-lk="active.0" value="${c.active[0]}" aria-label="Começa às"><input type="time" class="sel" data-lk="active.1" value="${c.active[1]}" aria-label="Termina às">`) +
    row("Falas por dia", "Lembretes espontâneos, não conta os avisos do PC", sel("maxDay", c.maxDay, [[3, "3"], [6, "6"], [10, "10"]], "Falas por dia")) +
    row("Tempo de sono", "Quando você o põe para dormir", sel("sleepMin", c.sleepMin, [[15, "15 min"], [30, "30 min"], [60, "1 h"], [120, "2 h"]], "Tempo de sono"));
  P.rota = '<p class="st-note">Cada aviso do PC aparece uma vez: como balão do Lume ou como aviso comum.</p>' +
    Object.entries(LU_ROUTES).map(([k, l]) => row(l, "", sel("route." + k, c.route[k], [["b", "Balão"], ["t", "Aviso comum"]], l))).join("");
  slots.forEach((el) => { el.innerHTML = P[el.dataset.lume] || ""; });
}
function lumeSetPatch(path, val) {
  const p = path.split("."); if (p.length === 1) return { [p[0]]: val };
  if (p[0] === "active") { const a = LM.cfg().active.slice(); a[+p[1]] = val; return { active: a }; }
  return { [p[0]]: { [p[1]]: val } };
}
$("t-sys").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lk]"); if (!b || b.tagName === "SELECT" || b.tagName === "INPUT") return; buzz(8);
  const k = b.dataset.lk;
  if (k === "pos") { LU.pos = {}; store.del("lumepos"); lumePaint(); toast("Lume na borda esquerda", "ok"); }
  else if (k === "reset") {
    const snap = store.get("mascot", null); LM.reset(); lumePaint(); lumeRender();
    undoToast("Lume zerado", () => { store.set("mascot", snap); location.reload(); }, "Desfazer", null, 6000);
  } else if (b.dataset.t === "sw") {
    if (k === "silence") LM.silence(!LM.silenced());
    else { const cur = k.split(".").reduce((o, x) => o[x], LM.cfg()); LM.setCfg(lumeSetPatch(k, !cur)); }
    lumePaint(); lumeSetRender();
  }
});
$("t-sys").addEventListener("change", (e) => {
  const el = e.target.closest("select[data-lk], input[data-lk]"); if (!el) return;
  const k = el.dataset.lk, num = /^(water\.min|pause\.after|pause\.every|maxDay|sleepMin)$/.test(k);
  LM.setCfg(lumeSetPatch(k, num ? +el.value : el.value)); lumePaint(); lumeSetRender();
});

// ---- lembretes do Lume (a cada 30 s): vencimento decidido pelo núcleo (horário ativo, limite do dia, ignorados, foco, silêncio, sono).
// Texto só com número real: pausa usa os minutos do work.stream do PC ativo; fim do dia lê work.get + tarefas concluídas hoje.
LU.openAt = Date.now();
async function lumeEod(t) {
  let work_s = 0;
  if (lumeOnline() && welcome.features?.work) { try { const w = await send("work.get"); work_s = +w.today_s || 0; } catch {} }
  const tk = LM.cfg().tasks.on, done = tk ? LM.counts(t).task : 0, pend = tk && tasksData && tasksData.items ? tasksData.items.filter((x) => !x.done).length : 0;
  const text = LM.text("eod", { work_s, done, pend }, t);
  LM.eodDone(t);   // uma vez por dia, com ou sem texto (sem número real ele não fala)
  if (!text || lumeHidden()) return;
  LM.say("eod", t); lumeSay({ src: "lume", text, id: "eod", act: work_s > 0 ? () => showView("work") : null, label: "Ver Trabalho" });
}
// Almoço (só leitura do Trello): pergunta às 12:00 (ajustável), "Vou agora" = pausa real e, se houver card em Em execução, 2ª pergunta.
// Balão se o Lume está visível e a rota é "Balão"; Lume dormindo ou rota "Aviso comum" = toast com os mesmos botões.
function lumeLunchSay(o) {
  const bal = lumeOn() && !lumeHidden() && !document.hidden && LM.cfg().route.lunch === "b";
  if (bal) return lumeSay(Object.assign({ src: "lume", ms: 25000 }, o));
  undoToast(o.text, o.act, o.label, o.alt, 20000);
}
function lumeLunchRunning() { const tr = wkTr(); return tr ? Object.values(tr.groups).flat().map((x) => x && x.name).filter(Boolean) : []; }   // groups = só Em execução (meus + sem responsável)
function lumeLunch2() {
  const text = LM.text("lunch2", { names: lumeLunchRunning() }); if (!text) return;   // sem Trello ligado ou sem card em execução = sem 2ª pergunta
  lumeLunchSay({ text, act: () => LM.lunchRemClear(), label: "Já tirei", alt: ["Vou tirar", () => { LM.lunchRem(); LU.lunchRemAt = Date.now(); }] });
}
function lumeLunchRecheck() {   // "Vou tirar": na próxima leitura do Trello (até 10 min) lembra 1 vez se ainda houver card em execução
  const t = Date.now() / 1000; if (!LM.lunchRemPending(t) || Date.now() - (LU.lunchRemAt || 0) < 20000 || lumeFocus()) return;
  if (!lumeOn() || LM.silenced(t) || !LM.inActive(t) || document.hidden) return;   // fora do ar agora: espera a próxima leitura dentro dos 10 min
  LM.lunchRemClear(t);
  const text = LM.text("lunch2", { names: lumeLunchRunning() }); if (!text) return;
  lumeLunchSay({ text: text.replace(/^.*\? Ainda estão?: /, "Lembrete, ainda em execução: "), act: () => {}, label: "Ok" });
}
function lumeLunch(t, d) {
  const n = LM.lunchAsk(t);
  const go = () => { LM.lunchGo(Date.now() / 1000); lumeParty(5000); lumeLunch2(); };
  lumeLunchSay({ text: LM.text("lunch", d, t), id: "lunch", act: go, label: "Vou agora", alt: n < 2 ? ["Daqui a 15 min", () => LM.lunchLater(Date.now() / 1000)] : null });
}
async function lumeTick() {
  linkAskTry();
  const asleep = lumeOn() && LM.sleeping() && !vis("mascot");   // dormindo: só o almoço fala, como toast
  if (!lumeOn() || LU.busy || document.hidden || LB.cur || (lumeHidden() && !asleep)) return;
  const t = Date.now() / 1000, work = lumeOnline() && welcome.features?.work && LU.work ? LU.work : null;
  lumeLunchRecheck();
  const d = LM.due(t, { focus: lumeFocus(), work, since: LU.openAt / 1000 });
  if (!d) return;
  if (d.id === "lunch") return lumeLunch(t, d);
  if (lumeHidden()) return;
  if (d.id === "eod") { LU.busy = true; try { await lumeEod(t); } finally { LU.busy = false; } return; }
  const text = LM.text(d.id, d, t); if (!text) return;
  LM.say(d.id, t, d);
  const ok = () => { if (LM.act(d.id === "water" ? "water" : "pause", Date.now() / 1000).ok) lumeParty(); else toast("Já contou", "warn"); };
  lumeSay({ src: "lume", text, id: d.id, act: ok, label: d.id === "water" ? "Bebi água" : "Fiz uma pausa" });
}
setInterval(lumeTick, 30000); setTimeout(lumeTick, 5000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(lumeTick, 1500); });
lumeSetRender(); lumePaint();
/* LUMEUI:end */
$("tmr-chip").onclick = () => { buzz(8); showView("power"); };
document.querySelectorAll("[data-min]").forEach((b) => (b.onclick = () => {
  const min = +b.dataset.min;
  act("timer.start", { action: $("tmr-act").value, minutes: min }).then((r) => {
    if (!r) return;
    if (state.stats) { state.stats.timer = r; renderMicTimer(state.stats); }
    toast(`${r.label} em ${fmtTime(min * 60)}`, "ok");
  });
}));
$("tmr-cancel").onclick = () => act("timer.cancel", {}, "Timer cancelado").then(() => {
  if (state.stats) { state.stats.timer = null; renderMicTimer(state.stats); }
});


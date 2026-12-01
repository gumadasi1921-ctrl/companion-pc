"use strict";
// ---------------------------------------------------------------- Mídia e pessoal (Lote 8): Letras, Porta-retratos, Nota rápida, Contador, Respirar, Frase do dia
// Tudo fora do Início até o usuário adicionar o widget. Nota, contador e frases ficam só neste aparelho (store "qnote", "pcount", "quotes");
// letras e fotos vêm do PC (lyrics.get / frame.list) e só quando ligados no painel do PC. Sem dado = mensagem de "sem dado".
/* PE:begin */
const PE_QUOTES = [
  "Um passo de cada vez ainda é caminhar.", "Feito é melhor do que perfeito.", "O que importa hoje é começar.", "Descansar também faz parte do trabalho.",
  "Pequenos hábitos, grandes mudanças.", "Respire fundo; uma coisa de cada vez.", "Quem se cuida, rende mais.", "Hoje é um bom dia para terminar algo.",
  "A calma também é uma forma de pressa.", "Persistência vence talento sem rotina.", "Comece pelo mais difícil, o resto fica leve.", "Não compare seu capítulo 1 com o capítulo 20 de ninguém.",
  "Água, pausa e foco: nessa ordem.", "O progresso mora na constância.", "Cada tarefa feita é um peso a menos.", "Faça o simples bem-feito.",
  "Errar faz parte de aprender.", "Dormir bem é produtividade.", "Foque no próximo passo, não na escada inteira.", "Você já fez coisa mais difícil do que isso.",
  "Organizar a mesa também organiza a cabeça.", "Menos pressa, mais atenção.", "Boas ideias gostam de descanso.", "Quem começa já está na frente de quem espera.",
  "Gentileza com os outros e consigo mesmo.", "Um bom dia se constrói de manhã.", "O difícil de hoje é o fácil de amanhã.", "Concentre-se no que dá para controlar.",
  "Pausas curtas, ideias claras.", "Termine o dia sabendo o que vem amanhã.",
];
const PE_BREATH = [["Inspire", 4], ["Segure", 4], ["Expire", 6]];
const peClean = (s, n) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : "");
const peNote = (v) => (typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, 500) : "");
const peCount = (v) => (Number.isInteger(v) ? Math.max(-99999, Math.min(99999, v)) : 0);
function peQuotesParse(text) {
  const out = []; for (const ln of String(text || "").split(/\r?\n/)) { const t = peClean(ln, 140); if (t) out.push(t); if (out.length >= 100) break; }
  return out;
}
// uma frase por dia (a mesma o dia todo): índice = número do dia do calendário local
function peQuote(list, y, m, d) { const l = list && list.length ? list : PE_QUOTES; return l[Math.floor(Date.UTC(y, m, d) / 864e5) % l.length]; }
// linha atual da letra sincronizada: a última cujo tempo já passou (-1 = antes da primeira)
function peLrcIdx(sync, pos) { let i = -1; for (let k = 0; k < sync.length; k++) { if (sync[k][0] <= pos + 0.15) i = k; else break; } return i; }
// fase da respiração em t segundos desde o início: {i fase, name, left segundos que faltam, dur}
function peBreath(t, ph = PE_BREATH) {
  const tot = ph.reduce((a, p) => a + p[1], 0); let r = ((t % tot) + tot) % tot;
  for (let i = 0; i < ph.length; i++) { if (r < ph[i][1]) return { i, name: ph[i][0], left: Math.ceil(ph[i][1] - r - 1e-9), dur: ph[i][1] }; r -= ph[i][1]; }
  return { i: 0, name: ph[0][0], left: ph[0][1], dur: ph[0][1] };
}
/* PE:end */

const peStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("lm-still");
const peQuotesCfg = () => { const v = store.get("quotes", ""); return peQuotesParse(typeof v === "string" ? v : ""); };
const peEmpty = (t) => `<div class="tf-emp">${esc(t)}</div>`;
const peBtn = (attr, label, cls = "") => `<button class="btn tf-bt ${cls}" ${attr}>${label}</button>`;
const peEls = (id) => [...$("home").querySelectorAll(`.hw[data-w="${id}"]`)];
const peOn = () => vis("inicio") && !document.hidden;

// ---- letras da música tocando (fonte: PC, via LRCLIB; sem chave)
const LY = { key: "", st: "", synced: [], plain: [], at: 0, i: -2 };
function lyFetch(m) {
  const key = m.title + "|" + m.artist;
  if (LY.key === key && (LY.st !== "err" || Date.now() - LY.at < 60000)) return;
  Object.assign(LY, { key, st: "load", synced: [], plain: [], at: Date.now(), i: -2 });
  send("lyrics.get", { title: m.title, artist: m.artist, album: m.album || "", dur: m.dur || 0 }).then((r) => {
    if (LY.key !== key) return;
    Object.assign(LY, r && r.found ? { st: "ok", synced: r.synced || [], plain: r.plain || [] } : { st: r && r.err ? "err" : "none" }, { at: Date.now(), i: -2 }); homeUpd("lyrics");
  }).catch(() => { if (LY.key === key) { LY.st = "err"; LY.at = Date.now(); homeUpd("lyrics"); } });
}
const lyCtx = { P: [0, 0], L: [0, 1], A: [2, 4], G: [3, 5] };
Object.assign(HOME_W, {
  lyrics: {
    name: "Letra da música", icon: "mic", sizes: "PALG", def: "A",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Letra</span><span data-k="st"></span></div>'}<div class="pq pe-ly pe-${z}" data-clip data-k="b"></div>`; },
    ready: () => !!state.now,
    upd(el) {
      const z = el.dataset.z, m = state.now.media, b = hk(el, "b");
      setText(hk(el, "st"), m && m.title ? m.title : "");
      if (!(welcome && welcome.lyrics)) return setHtml(b, peEmpty("Letras desligadas. Ligue no painel do PC (Configurações)."));
      if (!m || !m.title || !m.artist) { LY.key = ""; return setHtml(b, peEmpty(m ? "Sem título ou artista para buscar" : "Nada tocando")); }
      lyFetch(m);
      if (LY.st === "load") return setHtml(b, peEmpty("Buscando a letra…"));
      if (LY.st === "err") return setHtml(b, peEmpty("Sem conexão com o serviço de letras"));
      if (LY.st === "none") return setHtml(b, peEmpty("Sem letra para esta música"));
      const [bef, aft] = lyCtx[z];
      if (!LY.synced.length) return setHtml(b, `${LY.plain.slice(0, { P: 1, L: 2, A: 6, G: 9 }[z]).filter(Boolean).map((t) => `<div class="pe-l">${esc(t)}</div>`).join("")}<div class="hsub1">sem sincronia</div>`);
      const i = peLrcIdx(LY.synced, mediaPos()); LY.i = i;
      const rows = []; for (let k = i - bef; k <= i + aft; k++) { const ln = LY.synced[k]; if (ln) rows.push(`<div class="pe-l${k === i ? " cur" : ""}">${esc(ln[1] || "♪")}</div>`); }
      setHtml(b, i < 0 && z === "P" ? peEmpty("♪") : rows.join(""));
    },
  },
  frame: {
    name: "Porta-retratos", icon: "image", sizes: "PALG", def: "A",
    html() { return '<div class="pe-fr" data-pe="fnext" role="img" aria-label="Foto"><div class="pe-fl" data-k="a"></div><div class="pe-fl" data-k="b"></div><div class="pe-fm" data-k="m"></div></div>'; },
    ready: () => !!welcome,
    upd(el) { frLoad(); frShow(el, false); },
  },
  qnote: {
    name: "Nota rápida", icon: "type", sizes: "PALG", def: "A",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Nota</span><span data-k="cnt"></span></div>'}<textarea class="pe-ta" data-k="ta" maxlength="500" aria-label="Nota rápida" placeholder="Escreva aqui" spellcheck="false"></textarea>`; },
    ready: () => true,
    upd(el) { const ta = hk(el, "ta"), v = peNote(store.get("qnote", "")); if (document.activeElement !== ta && ta.value !== v) ta.value = v; setText(hk(el, "cnt"), v ? v.length + "/500" : ""); },
  },
  counter: {
    name: "Contador", icon: "plus", sizes: "PALG", def: "P",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Contador</span><span></span></div>'}<div class="pq tf-b" data-clip><div class="hmain tf-big"><b data-k="n"></b></div><div class="tf-btns">${peBtn('data-pe="dec" aria-label="Menos um"', "−")}${peBtn('data-pe="inc" aria-label="Mais um"', "+", "primary")}</div>${z === "P" ? "" : peBtn('data-pe="zero"', ic("rotate-ccw") + "<span>Zerar</span>")}</div>`; },
    ready: () => true,
    upd(el) { setText(hk(el, "n"), String(peCount(store.get("pcount", 0)))); },
  },
  breath: {
    name: "Respirar", icon: "wind", sizes: "PALG", def: "A",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Respirar</span><span data-k="st"></span></div>'}<div class="pq tf-b pe-br" data-clip><div class="pe-orb" data-k="orb"><span data-k="ph">Respirar</span></div>${peBtn('data-pe="br"', "Iniciar", "primary")}</div>`; },
    ready: () => true,
    upd(el) { brPaint(el); },
  },
  quote: {
    name: "Frase do dia", icon: "heart", sizes: "PALG", def: "A",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Frase do dia</span><span></span></div>'}<div class="pq pe-qb" data-clip><div class="pe-q pe-${z}" data-k="q"></div></div>`; },
    ready: () => true,
    upd(el) { const t = new Date(); setText(hk(el, "q"), "“" + peQuote(peQuotesCfg(), t.getFullYear(), t.getMonth(), t.getDate()) + "”"); },
  },
});

// ---- porta-retratos: ids vêm do PC; duas camadas trocam com fade (sem fade em Economia/movimento reduzido)
const FR = { ids: [], on: false, t: 0, busy: false };
function frLoad() {
  if (FR.busy || !ws || ws.readyState !== 1 || !(welcome && welcome.frame) || (FR.t && Date.now() - FR.t < 300000)) return;
  FR.busy = true;
  send("frame.list").then((r) => { FR.t = Date.now(); FR.on = !!(r && r.on); const ids = r && Array.isArray(r.ids) ? r.ids.filter((x) => /^[0-9a-f]{12}$/.test(x)) : []; if (ids.join() !== FR.ids.join()) { FR.ids = ids; for (const e of peEls("frame")) e._fr = null; } FR.busy = false; for (const e of peEls("frame")) frShow(e, false); })
    .catch(() => { FR.busy = false; FR.t = Date.now() - 270000; });
}
function frShow(el, next) {
  const m = hk(el, "m"), f = welcome && welcome.frame;
  if (!f || !f.on || !FR.ids.length) { el._fr = null; el.classList.remove("has"); setText(m, !f || !f.on ? "sem dado: escolha a pasta de fotos no painel do PC" : FR.t ? "sem dado: nenhuma foto na pasta" : "Carregando…"); return; }
  setText(m, "");
  const s = (el._fr ||= { i: Math.floor(Math.random() * FR.ids.length), t: 0, on: "", u: "" });
  if (next) { s.i = (s.i + 1) % FR.ids.length; s.on = ""; }
  const url = PCL.url(`/frame/${FR.ids[s.i]}?k=${encodeURIComponent(f.key)}`);
  if (s.u === url) return;
  s.u = url; s.t = Date.now();
  const img = new Image();
  img.onload = () => {
    if (s.u !== url) return;
    const to = s.on === "a" ? "b" : "a", L = hk(el, to), O = hk(el, s.on || (to === "a" ? "b" : "a"));
    L.style.backgroundImage = `url("${url}")`; L.classList.add("on"); if (O && O !== L) O.classList.remove("on"); s.on = to; el.classList.add("has");
  };
  img.onerror = () => { if (s.u === url) { s.t = Date.now() - 10000; } };
  img.src = url;
}
const frSec = () => { const v = store.get("framesec", 20); return [10, 20, 60, 300].includes(v) ? v : 20; };
setInterval(() => {
  if (!peOn()) return;
  for (const e of peEls("frame")) { const s = e._fr; if (s && FR.ids.length > 1 && Date.now() - s.t >= frSec() * 1000 && !$("home").classList.contains("editing")) frShow(e, true); }
  frLoad();
  if (LY.st === "ok" && LY.synced.length && state.now && state.now.media && state.now.media.status === "playing" && peEls("lyrics").length && peLrcIdx(LY.synced, mediaPos()) !== LY.i) homeUpd("lyrics");
}, 1000);

// ---- respiração guiada (Inspire 4 s, Segure 4 s, Expire 6 s; para sozinha em 5 min, ao sair do Início ou com a tela apagada)
function brPaint(el) {
  const s = el._br, orb = hk(el, "orb"), ph = hk(el, "ph"), btn = el.querySelector('[data-pe="br"]');
  if (btn) setText(btn, s ? "Parar" : "Iniciar");
  setText(hk(el, "st"), s ? "em andamento" : "");
  if (!s) { setText(ph, "Respirar"); orb.style.transitionDuration = "0s"; orb.style.setProperty("--s", ".6"); orb.dataset.ph = ""; return; }
  const k = peBreath((Date.now() - s.t0) / 1000);
  setText(ph, `${k.name} · ${k.left}`);
  const sc = k.i === 2 ? ".6" : "1";
  if (orb.dataset.ph !== String(k.i)) { orb.dataset.ph = String(k.i); orb.style.transitionDuration = peStill() ? "0s" : (k.i === 1 ? 0 : k.dur) + "s"; orb.style.setProperty("--s", peStill() ? (k.i === 2 ? ".7" : ".9") : sc); }
}
function brStop(el) { el._br = null; brPaint(el); }
setInterval(() => {
  for (const e of peEls("breath")) {
    if (!e._br) continue;
    if (!peOn() || Date.now() - e._br.t0 > 300000) brStop(e); else brPaint(e);
  }
}, 250);

// ---- toques nos widgets (contador, respirar, trocar foto) e a nota (grava ao digitar)
$("home").addEventListener("click", (e) => {
  if ($("home").classList.contains("editing")) return;
  const b = e.target.closest("[data-pe]"); if (!b || b.disabled) return;
  const a = b.dataset.pe, w = b.closest(".hw");
  if (a === "inc" || a === "dec") { buzz(); store.set("pcount", peCount(peCount(store.get("pcount", 0)) + (a === "inc" ? 1 : -1))); return homeUpd("counter"); }
  if (a === "zero") { const old = peCount(store.get("pcount", 0)); if (!old) return; buzz(); store.set("pcount", 0); homeUpd("counter"); return undoToast("Contador zerado", () => { store.set("pcount", old); homeUpd("counter"); }); }
  if (a === "br" && w) { buzz(); if (w._br) brStop(w); else { w._br = { t0: Date.now() }; brPaint(w); } return; }
  if (a === "fnext" && w) { buzz(6); frShow(w, true); }
});
let peNoteT = 0;
$("home").addEventListener("input", (e) => {
  if (!e.target.classList || !e.target.classList.contains("pe-ta")) return;
  const v = peNote(e.target.value); clearTimeout(peNoteT); peNoteT = setTimeout(() => { store.set("qnote", v); for (const w of peEls("qnote")) setText(hk(w, "cnt"), v ? v.length + "/500" : ""); }, 300);
});

// ---- Ajustes › Início e widgets › Mídia e pessoal
function peSetRender() {
  const l = !!(welcome && welcome.lyrics), f = welcome && welcome.frame;
  setText($("pe-lyst"), !welcome ? "" : !(welcome.features && welcome.features.personal) ? "Atualize o Companion no PC para usar" : l ? "Ligadas neste PC" : "Desligadas: ligue em Configurações no painel do PC");
  setText($("pe-frst"), !welcome ? "" : !(welcome.features && welcome.features.personal) ? "Atualize o Companion no PC para usar" : f && f.on ? "Pasta escolhida no PC" : "Sem pasta: escolha em Configurações no painel do PC");
  $("pe-frsec").value = String(frSec());
  const q = store.get("quotes", ""); if (document.activeElement !== $("pe-quotes")) $("pe-quotes").value = typeof q === "string" ? q : "";
}
$("pe-frsec").onchange = () => { store.set("framesec", +$("pe-frsec").value); toast("Salvo", "ok"); };
$("pe-q-save").onclick = () => { buzz(6); const l = peQuotesParse($("pe-quotes").value); store.set("quotes", l.join("\n")); $("pe-quotes").value = l.join("\n"); homeUpd("quote"); toast(l.length ? l.length + (l.length === 1 ? " frase salva" : " frases salvas") : "Lista própria vazia: usa a do app", "ok"); };
$("pe-note-clear").onclick = () => { const old = store.get("qnote", ""); if (!old) return toast("Nota já vazia", "ok"); buzz(6); store.del("qnote"); homeUpd("qnote"); undoToast("Nota apagada", () => { store.set("qnote", old); homeUpd("qnote"); }); };
document.querySelector('[data-go="pe"]').addEventListener("click", peSetRender);
peSetRender();

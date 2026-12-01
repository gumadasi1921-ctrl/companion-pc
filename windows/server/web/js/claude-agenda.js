"use strict";
// ---------------------------------------------------------------- Claude Code (permissões pelo celular, sessões abertas e cota). Tudo desligado por padrão (painel do PC › Ajustes › Claude).
// Só o que o servidor mandou: sem dado = "sem dado". Nada de texto de conversa; o comando/arquivo do cartão vem só do PC pareado.
const cld = { d: null, off: 0, rx: 0, hid: new Set(), seen: new Set(), ping: 0 };
const CLW = {   // puro: formatação e tom (sem DOM)
  model(m) { return m ? String(m).replace(/^claude-/, "").replace(/-\d{8}$/, "").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/-(\d+)$/, " $1") : "sem dado"; },
  tok(t) { if (!t) return "sem dado"; const n = (t.in || 0) + (t.out || 0); return n >= 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " mi" : n >= 1e3 ? Math.round(n / 1e3) + " mil" : String(n); },
  dur(s) { s = Math.max(0, Math.round(s)); const m = Math.ceil(s / 60); return m < 1 ? "agora" : m < 60 ? m + " min" : m < 1440 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : Math.floor(m / 1440) + " d " + Math.floor((m % 1440) / 60) + " h"; },
  // horário do reset no fuso do celular: hoje "14:20"; outro dia "sáb 09:00" (epoch em s; sem dado = "")
  at(r, now) {
    if (typeof r !== "number" || !isFinite(r)) return "";
    const d = new Date(r * 1000), n = new Date(now * 1000), hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
    if (d.toDateString() === n.toDateString()) return hm;
    return d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + " " + hm;
  },
  tone(p) { return p >= 90 ? "lo" : p >= 70 ? "mid" : "ok"; },
};
const clNow = () => (Date.now() + cld.off) / 1000;
function clSet(d) {
  if (!d || typeof d !== "object") return;
  cld.d = d; cld.rx = Date.now(); cld.off = (+d.now || 0) * 1000 - Date.now();
  homeUpd("claude"); homeUpd("quota"); clCard(); clPing();
}
const clWant = (id) => homeList.some((w) => w.id === id);
function clPing() {   // widget de cota na tela: pede ao PC (ele só consulta a Anthropic enquanto isso acontece)
  if (document.hidden || !vis("inicio") || !clWant("quota") || !cld.d || !cld.d.on || !cld.d.quota_on || !ws || ws.readyState !== 1 || Date.now() - cld.ping < 55000) return;
  cld.ping = Date.now(); send("claude.quota").catch(() => {});
}
setInterval(() => { if (document.hidden || !cld.d || !cld.d.on) return; homeUpd("claude"); homeUpd("quota"); clPing(); }, 30000);
function clRows(d, n) {
  if (!d.sessions.length) return `<div class="hw-na">${d.sessions_ok === false ? "Pasta do Claude Code não encontrada" : "Nenhuma sessão aberta"}</div>`;
  return d.sessions.slice(0, n).map((s) => `<div class="cl-r${s.pending ? " ask" : ""}"><b>${esc(s.project || "sem dado")}</b><span>${esc(CLW.model(s.model))} · ${CLW.tok(s.tokens)}</span><small>${s.pending ? "pede permissão" : "há " + CLW.dur(clNow() - s.last)}</small></div>`).join("");
}
Object.assign(HOME_W, {
  claude: {
    name: "Claude", icon: "wand-sparkles", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="hw-t"><span>Claude</span><span data-k="cnt"></span></div>';
      if (z === "P") return `<div class="pq" data-clip>${head}<div class="hmain" data-k="big"></div><div class="hsub1" data-k="sub"></div></div>`;
      if (z === "L") return `<div class="cl-l"><div class="cl-n"><div class="hmain" data-k="big"></div><div class="hsub1" data-k="sub"></div></div><div class="cl-list" data-k="list" data-clip></div></div>`;
      return `${head}<div class="cl-ask" data-k="ask"></div><div class="cl-list" data-k="list" data-fit></div>`;
    },
    ready: () => !!cld.d,
    upd(el) {
      const z = el.dataset.z, d = cld.d;
      el.dataset.ask = d.on && d.pending.length ? "1" : "";
      if (!d.on) { for (const k of ["big", "sub", "list", "ask"]) { const x = hk(el, k); if (x) setHtml(x, ""); } setHtml(hk(el, "list") || hk(el, "big"), '<div class="hw-na">Desligado. Ligue em Ajustes › Claude no painel do PC.</div>'); setText(hk(el, "cnt"), ""); return; }
      const np = d.pending.length, ns = d.sessions.length, n = el.closest(".pager") ? 8 : { P: 1, A: 3, L: 2, G: 5 }[z];
      setText(hk(el, "cnt"), np ? np + " pedindo" : ns ? ns + (ns === 1 ? " sessão" : " sessões") : "");
      if (z === "P") {
        setText(hk(el, "big"), np ? String(np) : String(ns));
        setText(hk(el, "sub"), np ? (np === 1 ? "pedido de permissão" : "pedidos de permissão") : ns === 1 ? "sessão aberta" : "sessões abertas");
        return;
      }
      if (z === "L") { setText(hk(el, "big"), np ? np + " pedindo" : String(ns)); setText(hk(el, "sub"), np ? "toque para responder" : ns === 1 ? "sessão aberta" : "sessões abertas"); setHtml(hk(el, "list"), clRows(d, n)); return; }
      setHtml(hk(el, "ask"), np ? `<button type="button" class="cl-askb" data-cl-open>${np === 1 ? "1 pedido de permissão" : np + " pedidos de permissão"} · responder</button>` : "");
      setHtml(hk(el, "list"), clRows(d, n));
    },
  },
  quota: {
    name: "Cota Claude", icon: "gauge", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="hw-t"><span>Cota Claude</span><span data-k="cnt"></span></div>';
      if (z === "P") return `<div class="pq" data-clip>${head}<div class="pq-fill cq-ringbox" data-k="ring"></div><div class="hsub1" data-k="sub"></div></div>`;
      if (z === "L") return '<div class="cq-l" data-k="list"></div>';
      return `${head}<div class="cq-list" data-k="list" data-fit></div><div class="hsub1 cq-note" data-k="sub"></div>`;
    },
    ready: () => !!cld.d,
    upd(el) {
      const z = el.dataset.z, d = cld.d, q = d.on && d.quota_on ? d.quota : null;
      const msg = (t) => { for (const k of ["list", "ring", "sub"]) { const x = hk(el, k); if (x) setHtml(x, ""); } setHtml(hk(el, "list") || hk(el, "ring"), `<div class="hw-na">${t}</div>`); setText(hk(el, "cnt"), ""); };
      if (!d.on || !d.quota_on) return msg("Desligada. Ligue em Ajustes › Claude no painel do PC.");
      const bad = { nologin: "Sem login do Claude Code em arquivo neste PC (~/.claude/.credentials.json)", expired: "Login do Claude Code expirou. Abra o Claude Code no PC.", refused: "A Anthropic recusou o login do Claude Code", limit: "Limite de consultas. Tentando de novo em breve.", net: "Sem resposta da Anthropic", pending: "Consultando…" };
      const wins = q.windows || [], any = wins.some((w) => w.pct != null);
      if (!any) return msg(bad[q.state] || "sem dado");
      const now = clNow(), stale = q.state === "stale";
      const login = stale && (q.err === "expired" || q.err === "refused");   // login do Claude Code vencido/recusado: só o Claude Code aberto renova
      const lbl = login ? "abra o Claude Code para atualizar" : "desatualizado";
      setText(hk(el, "cnt"), stale ? (login ? "abra o Claude Code" : "desatualizado") : "");
      const note = stale ? `${lbl} · última leitura há ${CLW.dur(now - q.at)}` : "";
      const one = (w) => w.pct == null ? `<div class="cq-w"><span class="cq-n">${w.label}</span><span class="cq-v">sem dado</span></div>`
        : `<div class="cq-w t-${CLW.tone(w.pct)}"><span class="cq-n">${w.label}</span><span class="cq-v">${Math.round(w.pct)}%</span><i class="cq-bar"><u style="width:${w.pct}%"></u></i><small>${w.resets ? "renova " + (w.key === "five_hour" ? "às " : "") + CLW.at(w.resets, now) + " · em " + CLW.dur(w.resets - now) : "reset: sem dado"}${w.eta ? `<em class="cq-eta">acaba em ${CLW.dur(w.eta - now)}</em>` : ""}</small></div>`;
      if (z === "P") {
        const w = wins[0], r = 42, C = 2 * Math.PI * r, p = w.pct == null ? 0 : w.pct;
        setHtml(hk(el, "ring"), `<span class="bt-ring t-${CLW.tone(p)}" role="img" aria-label="${w.label}: ${w.pct == null ? "sem dado" : Math.round(p) + "%"}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="bt-t" cx="50" cy="50" r="${r}"/><circle class="bt-f" cx="50" cy="50" r="${r}" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - p / 100)).toFixed(1)}" transform="rotate(-90 50 50)"/></svg><b class="cq-rp">${w.pct == null ? "–" : Math.round(p) + "%"}</b></span>`);
        setText(hk(el, "sub"), stale ? (login ? "abra o Claude Code" : "desatualizado") : w.resets ? "renova às " + CLW.at(w.resets, now) : w.label);
        return;
      }
      if (z === "L") { setHtml(hk(el, "list"), wins.map(one).join("")); return; }
      setHtml(hk(el, "list"), wins.map(one).join(""));
      setText(hk(el, "sub"), note);
    },
  },
});
// ---- cartão de permissão (celular deitado e em pé): projeto, ferramenta, comando/arquivo, Negar / Permitir
const clCardEl = () => $("cl-card");
function clCard() {
  const el = clCardEl(), d = cld.d; if (!el) return;
  const list = d && d.on ? d.pending.filter((p) => !cld.hid.has(p.id)) : [];
  for (const p of list) if (!cld.seen.has(p.id)) { cld.seen.add(p.id); snd("note"); buzz(40); }
  const p = list[0];
  el.classList.toggle("hidden", !p); if (!p) { el.dataset.id = ""; return; }
  el.dataset.id = p.id;
  const left = Math.max(0, Math.round(p.ends_in - (Date.now() - cld.rx) / 1000)), more = list.length - 1;
  el.innerHTML = `<div class="clc-h"><b>${esc(p.project || "sem dado")}</b><span class="clc-t">${esc(p.tool)}</span><button type="button" class="clc-x" data-cl="hide" aria-label="Fechar (responder no PC)">×</button></div>`
    + `<pre class="clc-d${p.kind === "file" ? " file" : ""}">${p.detail ? esc(p.detail) : "sem detalhe"}</pre>`
    + `<div class="clc-f"><span class="clc-c">${more ? `+${more} na fila · ` : ""}responda em <b data-clleft>${left}</b> s, senão pergunta no PC</span><span class="clc-b"><button type="button" data-cl="deny">Negar</button><button type="button" data-cl="allow">Permitir</button></span></div>`;
}
setInterval(() => { const e = $("cl-card"), l = e && e.querySelector("[data-clleft]"); if (!l || e.classList.contains("hidden") || !cld.d) return; const p = cld.d.pending.find((x) => x.id === e.dataset.id); if (p) l.textContent = Math.max(0, Math.round(p.ends_in - (Date.now() - cld.rx) / 1000)); }, 1000);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-cl], [data-cl-open]"); if (!b) return;
  if (b.hasAttribute("data-cl-open")) { cld.hid.clear(); clCard(); return; }
  const id = clCardEl().dataset.id, act = b.dataset.cl; if (!id) return;
  if (act === "hide") { cld.hid.add(id); clCard(); return; }
  buzz(); cld.hid.add(id); clCard();
  send("claude.answer", { id, allow: act === "allow" }).then((r) => { if (r && r.ok === false) toast("Esse pedido já foi respondido", ""); }).catch((er) => { cld.hid.delete(id); clCard(); if (er.message !== "offline") toast(er.message, "bad"); });
});

// ---------------------------------------------------------------- Agenda (somente leitura; o servidor lê o .ics e manda só o necessário)
const ag = { d: null, off: 0 };
const agNow = () => Date.now() + ag.off;
const agHM = (t) => new Date(t * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function agSet(d) { if (!d || typeof d !== "object") return; ag.d = d; ag.off = (+d.now || 0) * 1000 - Date.now(); homeUpd("agenda"); homeUpd("agendalist"); if (clSync()) { homeUpd("calendar"); if (vis("calendar")) clRender(); } }
function agCount(nx) {
  if (nx.now) return "agora";
  const m = Math.ceil((nx.start * 1000 - agNow()) / 60000);
  return m <= 0 ? "agora" : m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0");
}
function agDay(t0) {
  const t = new Date(t0 * 1000), n = new Date(agNow()), same = t.toDateString() === n.toDateString(), tom = new Date(n.getTime() + 86400000).toDateString() === t.toDateString();
  return same ? "" : tom ? "amanhã " : String(t.getDate()).padStart(2, "0") + "/" + String(t.getMonth() + 1).padStart(2, "0") + " ";
}
function agWhen(nx) {
  return agDay(nx.start) + agHM(nx.start) + "–" + agHM(nx.end);
}
function agEmpty(d) {
  return d.state === "off" ? "Agenda desligada (ligue no painel do PC)" : d.state === "waiting" ? "Carregando…" : d.state === "bad_url" ? "Endereço da agenda recusado" : d.state === "bad_feed" ? "Calendário ilegível" : d.state === "net_error" ? "Sem conexão com a agenda" : "Sem reuniões";
}
function agJoin() {
  const nx = ag.d && ag.d.next; if (!nx || !nx.join) return; buzz();
  send("agenda.join", { id: nx.id }).then(() => toast("Aberto no PC", "ok")).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); });
}
function agStrip() {
  const el = $("home-ag"), d = ag.d, nx = d && d.on && d.next;
  const on = !!nx && vis("inicio") && (nx.now || nx.start * 1000 - agNow() <= 3600000) && !homeList.some((w) => w.id === "agenda");
  el.classList.toggle("hidden", !on); if (!on) return;
  setText($("ags-ph"), nx.title); setText($("ags-t"), agCount(nx)); $("ags-b").classList.toggle("hidden", !nx.join);
}
function agNotice(m) {   // aviso X min antes: balão do Lume com "Entrar" (ou aviso comum); o título só aparece no aparelho
  const msg = `Reunião em ${m.minutes} min: ${m.title}`; snd("note");
  if (m.join) undoToast(msg, () => send("agenda.join", { id: m.id }).catch((e) => toast(e.message, "bad")), "Entrar", null, 9000); else toast(msg, "ok");
}
// ---- Calendário (widget; só leitura; dados = ag.d.cal do servidor). Dia = o do PC (cal.day / cal.tz), nunca o fuso do aparelho.
const CAL_WD = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"], CAL_WS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const CAL_MO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const calTz = () => ((ag.d && ag.d.cal && ag.d.cal.tz) || 0) * 60000;
const calNow = () => new Date(agNow() + calTz());   // ler com getUTC*: é a hora do PC
const calIso = (t) => t.toISOString().slice(0, 10);
const calAdd = (iso, n) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return calIso(t); };
const calHM = (ts) => { const t = new Date(ts * 1000 + calTz()); return String(t.getUTCHours()).padStart(2, "0") + ":" + String(t.getUTCMinutes()).padStart(2, "0"); };
const calEnd = (e) => (e.end > e.start ? e.end : e.start + 60);
const calOver = (e) => !e.allday && calEnd(e) * 1000 <= agNow();
const calLive = (e) => !e.allday && e.start * 1000 <= agNow() && agNow() < calEnd(e) * 1000;
function calIdx(d) {   // dia (AAAA-MM-DD) -> eventos; dia inteiro de vários dias aparece em cada dia que cobre
  if (d._ci) return d._ci;
  const m = new Map();
  for (const e of d.cal.items) for (let k = 0; k < (e.allday ? e.days || 1 : 1); k++) { const day = calAdd(e.day, k); if (!m.has(day)) m.set(day, []); m.get(day).push(e); }
  for (const a of m.values()) a.sort((x, y) => (y.allday ? 1 : 0) - (x.allday ? 1 : 0) || x.start - y.start);
  return (d._ci = m);
}
function calMsg(d, fb) { return d.state === "off" ? "Configure a agenda no painel do PC" : d.state === "ok" || (d.state === "net_error" && d.at) ? fb : agEmpty(d); }
function calRow(e) {
  if (e.allday) return `<div class="cal-c cal-ad"><span class="cal-adl">dia inteiro</span><b>${esc(e.title)}</b></div>`;
  return `<div class="cal-c cal-e${calLive(e) ? " now" : ""}"><span class="cal-t"><b>${calHM(e.start)}</b><small>${calHM(e.end > e.start ? e.end : e.start)}</small></span><span class="cal-bar"></span><span class="cal-n">${esc(e.title)}${e.src ? `<small class="cal-src">${esc(e.src)}</small>` : ""}</span>${e.join ? `<button class="cal-j" type="button" data-cal-join="${esc(e.id)}">Entrar</button>` : ""}</div>`;
}
const calDayLabel = (iso, today) => (iso === today ? "Hoje" : iso === calAdd(today, 1) ? "Amanhã" : CAL_WS[new Date(iso + "T00:00:00Z").getUTCDay()] + ", " + iso.slice(8) + "/" + iso.slice(5, 7));
// lista do widget por tamanho; em pé (sem páginas) não há encaixe automático: orçamento de linhas e "+N" fixo
function calList(d, z, pg, ndays) {
  const idx = calIdx(d), today = calIso(calNow()), left = (iso) => (idx.get(iso) || []).filter((e) => iso !== today || !calOver(e));
  const days = ndays ? Array.from({ length: ndays }, (_, k) => k) : z === "G" ? [0, 1, 2, 3, 4, 5, 6] : z === "A" ? [0, 1] : [0];
  const groups = [];
  for (const k of days) {
    const iso = calAdd(today, k), a = left(iso);
    if (k && !a.length) continue;
    groups.push({ n: calDayLabel(iso, today), head: z === "G" || k > 0 || !!ndays, a });
  }
  if ((z === "G" || ndays) && groups.every((g) => !g.a.length)) groups[0] = { n: "Hoje", head: false, a: [] };
  let budget = pg ? 999 : { A: 5, G: 8, L: 4 }[z] || 4;
  return groups.map((g) => {
    const rows = g.a.length ? g.a.slice(0, Math.max(0, budget)).map(calRow) : [`<div class="cal-c cal-emp">${esc(g.n === "Hoje" ? calMsg(d, "Nenhum evento hoje") : "Nenhum evento")}</div>`];
    const rest = g.a.length - (g.a.length ? rows.length : 0);
    budget -= g.a.length ? rows.length : 1;
    return `<div class="cal-g" data-n="${esc(g.n)}">${g.head ? `<div class="cal-dh">${esc(g.n)}</div>` : ""}${rows.join("")}<div class="cal-more${rest > 0 ? " on" : ""}">${rest > 0 ? "+" + rest : ""}</div></div>`;
  }).join("") + '<div class="cal-tail"></div>';
}
function calMini(d, today, off = 0) {   // off = meses a partir do mês de hoje (deslizar no widget); só dados reais: mês ainda não lido = grade sem pontinhos
  const [y, m] = clShift(+today.slice(0, 4), +today.slice(5, 7), off), e = off ? clGet(y, m) : null;
  const idx = !off ? calIdx(d) : e ? calIdx(e.obj) : new Map(), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  let h = `<button type="button" class="cal-mt" data-cal-home aria-label="${CAL_MO[m - 1]} ${y}${off ? ". Tocar para voltar a hoje" : ""}">${CAL_MO[m - 1]} ${y}${off && !e ? " …" : ""}</button><div class="cal-mm" data-swipe="month">` + ["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span class="cal-mw">${x}</span>`).join("") + '<span class="cal-md"></span>'.repeat(f);
  for (let k = 1; k <= dim; k++) {
    const iso = y + "-" + String(m).padStart(2, "0") + "-" + String(k).padStart(2, "0");
    h += `<span class="cal-md${iso === today ? " today" : ""}${(idx.get(iso) || []).length ? " has" : ""}"><b>${k}</b></span>`;
  }
  return h + "</div>";
}
function calPHtml(d, today) {
  const t = calNow(), a = (calIdx(d).get(today) || []).filter((e) => !calOver(e)), ev = a.find((e) => !e.allday) || a[0];
  const e = !ev ? `<div class="cal-pe"><span class="cal-pm">${esc(calMsg(d, "Nenhum evento hoje"))}</span></div>`
    : `<div class="cal-pe"><span class="cal-bar"></span><div><small>${ev.allday ? "dia inteiro" : (calLive(ev) ? "agora · " : "") + calHM(ev.start) + "–" + calHM(ev.end > ev.start ? ev.end : ev.start)}</small><b>${esc(ev.title)}</b></div></div>`;
  return `<div class="cal-wd">${CAL_WD[t.getUTCDay()]}</div><div class="cal-dn">${t.getUTCDate()}</div>${e}`;
}
// ---- Calendário: meses (aba e widget), gesto de deslizar e abrir o Google Agenda NO PC (o servidor monta e abre o link; o celular só manda a data/o id)
const clCache = new Map(), clBusy = new Set();   // "AAAA-MM" -> {items, obj:{cal:{items}}, err?}; zerado quando a agenda relê
const cl = { y: 0, m: 0, sel: "", sig: "", openAt: 0, ready: false };
const clKey = (y, m) => y + "-" + String(m).padStart(2, "0");
const clToday = () => calIso(calNow());
function clShift(y, m, n) { const k = y * 12 + (m - 1) + n; return [Math.floor(k / 12), (k % 12) + 1]; }
function clInRange(y, m) { const t = clToday(), k = y * 12 + (m - 1) - (+t.slice(0, 4) * 12 + (+t.slice(5, 7) - 1)); return k >= -12 && k <= 24; }
function clSync() { const s = ag.d ? ag.d.state + "|" + (ag.d.at || 0) : ""; if (s === cl.sig) return false; cl.sig = s; clCache.clear(); return true; }
function clGet(y, m) {
  const e = clCache.get(clKey(y, m));
  if (e) return e;
  if (!clBusy.has(clKey(y, m)) && ag.d && ag.d.state !== "off" && ws && ws.readyState === 1 && clInRange(y, m)) clLoad(y, m);
  return null;
}
async function clLoad(y, m) {
  const k = clKey(y, m), sig = cl.sig; clBusy.add(k);
  let e;
  try { const r = await send("agenda.month", { year: y, month: m }); e = { items: Array.isArray(r && r.items) ? r.items : [], err: "" }; }
  catch (er) { e = { items: [], err: er.message === "offline" ? "" : er.message }; }
  clBusy.delete(k);
  if (sig !== cl.sig) return;   // a agenda releu no meio do caminho: esta resposta é velha
  e.obj = { cal: { items: e.items } }; clCache.set(k, e);
  if (vis("calendar")) clRender();
  homeUpd("calendar");
}
function clShow() {
  if (!ag.d) { clRender(); return; }
  const t = clToday();
  if (!cl.ready || !cl.y) { cl.y = +t.slice(0, 4); cl.m = +t.slice(5, 7); cl.sel = t; cl.ready = true; }
  clRender();
}
function clRender() {
  if (!$("cl-grid")) return;
  const d = ag.d, feat = !welcome.features || welcome.features.agenda;
  if (!d || !cl.y) { setHtml($("cl-grid"), ""); setHtml($("cl-dlist"), '<div class="tk-sk"><i></i><i></i></div>'); return; }
  const e = clGet(cl.y, cl.m), today = clToday(), idx = e ? calIdx(e.obj) : new Map();
  const f = new Date(Date.UTC(cl.y, cl.m - 1, 1)).getUTCDay(), dim = new Date(Date.UTC(cl.y, cl.m, 0)).getUTCDate();
  let h = '<span class="cl-c"></span>'.repeat(f);
  for (let k = 1; k <= dim; k++) {
    const iso = clKey(cl.y, cl.m) + "-" + String(k).padStart(2, "0"), n = (idx.get(iso) || []).length;
    h += `<button type="button" class="cl-c${iso === today ? " today" : ""}${iso === cl.sel ? " sel" : ""}${n ? " has" : ""}" data-cl-d="${iso}" aria-pressed="${iso === cl.sel}" aria-label="${k} de ${CAL_MO[cl.m - 1]}${n ? ", " + n + (n === 1 ? " evento" : " eventos") : ""}"><b>${k}</b></button>`;
  }
  setHtml($("cl-grid"), h); setText($("cl-title"), CAL_MO[cl.m - 1] + " " + cl.y);
  $("cl-prev").disabled = !clInRange(...clShift(cl.y, cl.m, -1)); $("cl-next").disabled = !clInRange(...clShift(cl.y, cl.m, 1));
  const sd = new Date(cl.sel + "T00:00:00Z");
  const dl = cl.sel === today ? "Hoje · " + sd.getUTCDate() + " de " + CAL_MO[sd.getUTCMonth()] : CAL_WD[sd.getUTCDay()] + ", " + sd.getUTCDate() + " de " + CAL_MO[sd.getUTCMonth()];
  setText($("cl-dlabel"), dl[0].toUpperCase() + dl.slice(1));
  const a = idx.get(cl.sel) || [];
  setHtml($("cl-dlist"), !feat ? '<div class="cl-emp">Atualize o Companion no PC para ver o calendário</div>' : !e ? (d.state === "off" ? '<div class="cl-emp">' + esc(calMsg(d, "")) + "</div>" : '<div class="tk-sk"><i></i><i></i></div>')
    : e.err ? '<div class="cl-emp">' + esc(e.err) + "</div>"
    : a.length ? a.map((x) => `<div class="cl-row">${calRow(x)}<button type="button" class="cl-go" data-cl-open="${esc(x.id)}" aria-label="Abrir no Google Agenda: ${esc(x.title)}">Google</button></div>`).join("")
    : '<div class="cl-emp">' + esc(calMsg(d, "Nenhum evento neste dia")) + "</div>");
  setText($("cl-note"), "O Google Agenda pode levar alguns minutos para mostrar mudanças. Depois de abrir o Google no PC, o Companion relê sozinho em cerca de 2 min." + (d.at ? " Última leitura às " + agHM(d.at) + "." : ""));
  if (e) for (const n of [-1, 1]) { const [y, m] = clShift(cl.y, cl.m, n); if (clInRange(y, m)) clGet(y, m); }   // vizinhos já prontos para o deslizar
}
function clSlide(el, dir, swap) {   // anima só transform: sai para um lado, troca o conteúdo e entra do outro
  if (!el || !el.animate || edStill() || el._sl) { swap(); return; }
  el._sl = true;
  const o = el.animate([{ transform: "translateX(0)" }, { transform: `translateX(${-dir * 48}px)` }], { duration: 110, easing: "ease-in", fill: "forwards" });
  let done = false;   // o fim da animação pode não vir (aba em segundo plano, painel de teste): o prazo garante a troca
  const go = () => { if (done) return; done = true; swap(); const i = el.animate([{ transform: `translateX(${dir * 48}px)` }, { transform: "translateX(0)" }], { duration: 150, easing: "ease-out" }); o.cancel(); el._sl = false; setTimeout(() => i.cancel(), 400); };   // o cancel final nunca deixa o mês deslocado se a animação não rodar
  o.onfinish = go; setTimeout(go, 220);
}
function clGo(n) {   // n = meses; 0 = hoje
  const t = clToday();
  const [y, m] = n ? clShift(cl.y, cl.m, n) : [+t.slice(0, 4), +t.slice(5, 7)];
  if (!clInRange(y, m) || (y === cl.y && m === cl.m && !n && cl.sel === t)) return;
  const dir = n || (y * 12 + m > cl.y * 12 + cl.m ? 1 : -1);
  clSlide($("cl-grid"), dir, () => { cl.y = y; cl.m = m; cl.sel = y === +t.slice(0, 4) && m === +t.slice(5, 7) ? t : clKey(y, m) + "-01"; clRender(); });
}
function calWGo(hw, off) {   // widget Calendário: mês deslocado (off em meses a partir de hoje; 0 = hoje)
  const t = clToday(), [y, m] = clShift(+t.slice(0, 4), +t.slice(5, 7), off), cur = hw._off || 0;
  if (off === cur || !clInRange(y, m)) return;
  buzz(6);
  clSlide(hw.querySelector(".cal-mini"), off > cur ? 1 : -1, () => { hw._off = off; HOME_W.calendar.upd(hw); });
}
function clOpen(action, p) {
  buzz(); toast("Abrindo no PC…", "ok");
  send(action, p).then(() => { cl.openAt = Date.now(); }).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); });
}
async function clRefresh(manual) {
  if (!ws || ws.readyState !== 1) return;
  const before = ag.d && ag.d.at;
  try { const r = await send("agenda.get", { refresh: true }); if (r && typeof r === "object") agSet(r); if (manual) toast(ag.d && ag.d.at !== before ? "Calendário atualizado" : "Nada novo ainda (o PC lê no máximo 1 vez por minuto)", "ok"); }
  catch (e) { if (manual && e.message !== "offline") toast(e.message, "bad"); }
}
$("cl-prev").onclick = () => { buzz(6); clGo(-1); }; $("cl-next").onclick = () => { buzz(6); clGo(1); }; $("cl-today").onclick = () => { buzz(6); clGo(0); };
$("cl-new").onclick = () => clOpen("agenda.new", { day: cl.sel }); $("cl-refresh").onclick = () => { buzz(6); clRefresh(true); };
$("cl-grid").addEventListener("click", (e) => { const b = e.target.closest("[data-cl-d]"); if (b) { buzz(6); cl.sel = b.dataset.clD; clRender(); } });
$("cl-dlist").addEventListener("click", (e) => { const b = e.target.closest("[data-cl-open]"); if (b) clOpen("agenda.open", { id: b.dataset.clOpen }); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (vis("calendar") || Date.now() - cl.openAt < 600000)) clRefresh(false); });
// deslizar para o lado no mês (aba e mini-mês do widget): o gesto horizontal fica aqui (touch-action: pan-y não deixa a página do Início rolar);
// fora do mini-mês o Início continua trocando de página. Durante a edição dos widgets o gesto não existe.
const calSw = { t: null, id: -1, x0: 0, y0: 0, lock: false };
document.addEventListener("pointerdown", (e) => {
  const t = e.target.closest && e.target.closest("[data-swipe=month]");
  if (!t || (e.pointerType === "mouse" && e.button !== 0) || t.closest(".home.editing")) return;
  Object.assign(calSw, { t, id: e.pointerId, x0: e.clientX, y0: e.clientY, lock: false });
});
document.addEventListener("pointermove", (e) => {
  if (!calSw.t || e.pointerId !== calSw.id) return;
  const dx = e.clientX - calSw.x0, dy = e.clientY - calSw.y0;
  if (!calSw.lock && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) calSw.lock = true;
  if (calSw.lock) calSw.t.style.transform = `translateX(${Math.max(-60, Math.min(60, dx * 0.4))}px)`;
});
function calSwEnd(e) {
  const s = calSw; if (!s.t || e.pointerId !== s.id) return;
  const t = s.t, dx = e.clientX - s.x0; s.t = null; t.style.transform = "";
  if (!s.lock) return;
  const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };   // o arrasto não vira toque num dia
  document.addEventListener("click", stop, true); setTimeout(() => document.removeEventListener("click", stop, true), 60);
  if (e.type === "pointerup" && Math.abs(dx) > 40) {
    const dir = dx < 0 ? 1 : -1, hw = t.closest(".hw");
    if (hw) calWGo(hw, (hw._off || 0) + dir); else clGo(dir);
  }
}
document.addEventListener("pointerup", calSwEnd); document.addEventListener("pointercancel", calSwEnd);
Object.assign(HOME_W, {
  agenda: {
    name: "Próximo compromisso", icon: "history", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="hw-t"><span>Próximo</span><span data-k="cnt"></span></div>', join = '<button class="btn primary ag-join hidden" data-ag="join" data-k="join">Entrar</button>';
      const main = '<div class="hmain ag-main"><b data-k="n">–</b><span data-k="nl"></span></div>';
      if (z === "P") return `<div class="pq" data-clip>${main}<div class="ag-ttl" data-k="ttl"></div>${join}</div>`;
      if (z === "L") return `<div class="ag-l">${main}<div class="ag-mid"><div class="ag-ttl" data-k="ttl"></div><div class="hsub1" data-k="when"></div></div>${join}</div>`;
      return `${head}${main}<div class="ag-ttl" data-k="ttl"></div><div class="hsub1" data-k="when"></div>${join}<div class="htk-list" data-k="list" data-fit></div>`;
    },
    ready: () => !!ag.d,
    upd(el) {
      const d = ag.d, nx = d.next, z = el.dataset.z;
      setText(hk(el, "cnt"), d.upcoming && d.upcoming.length > 1 ? "+" + (d.upcoming.length - 1) : "");
      setText(hk(el, "n"), nx ? agCount(nx) : "–");
      setText(hk(el, "nl"), nx ? (nx.now ? "termina às " + agHM(nx.end) : "começa às " + agHM(nx.start)) : agEmpty(d));
      setText(hk(el, "ttl"), nx ? nx.title : ""); setText(hk(el, "when"), nx ? agWhen(nx) : "");
      const j = hk(el, "join"); if (j) j.classList.toggle("hidden", !(nx && nx.join));
      const n = el.closest(".pager") ? 6 : { A: 3, G: 4 }[z] || 0;
      if (hk(el, "list")) setHtml(hk(el, "list"), (d.upcoming || []).slice(1, 1 + n).map((r) => `<div class="rw"><b>${esc(agDay(r.start) + agHM(r.start))}</b><span>${esc(r.title)}</span></div>`).join(""));
    },
  },
  // "Agenda": hoje e os próximos dias, só a lista (mesmos dados e helpers do Calendário; sem mini-mês)
  agendalist: {
    name: "Agenda", icon: "calendar", sizes: "PALG", def: "A",
    html(z) { return `<div class="cal-a${z === "G" ? " cal-gg-l" : ""}"><div class="hw-t"><span>Agenda</span></div><div class="cal-list" data-k="list" data-calfit></div></div>`; },
    ready: () => !!ag.d,
    upd(el) {
      const d = ag.d, z = el.dataset.z;
      if (!d.cal) return setHtml(hk(el, "list"), `<div class="cal-c cal-emp">Atualize o Companion no PC para ver a agenda</div>`);
      setHtml(hk(el, "list"), calList(d, z, !!el.closest(".pager"), { P: 1, A: 3, L: 2, G: 5 }[z]));
    },
  },
  calendar: {
    name: "Calendário", icon: "calendar", sizes: "PALG", def: "A",
    html(z) {
      if (z === "P") return '<div class="pq cal-p" data-clip data-k="p"></div>';
      if (z === "A") return '<div class="cal-a"><div class="cal-hd" data-k="hd"></div><div class="cal-list" data-k="list" data-calfit></div></div>';
      if (prefs.calOnly) return `<div class="${z === "L" ? "cal-l" : "cal-gg"} only"><div class="cal-mini" data-k="mini"></div></div>`;
      return `<div class="${z === "L" ? "cal-l" : "cal-gg"}"><div class="cal-mini" data-k="mini"></div><div class="cal-list" data-k="list" data-calfit></div></div>`;
    },
    ready: () => !!ag.d,
    upd(el) {
      const d = ag.d, z = el.dataset.z;
      if (!d.cal) { const b = hk(el, "list") || hk(el, "p") || el; setHtml(b, `<div class="cal-c cal-emp">Atualize o Companion no PC para ver o calendário</div>`); return; }
      const today = calIso(calNow()), t = calNow();
      if (z === "P") return setHtml(hk(el, "p"), calPHtml(d, today));
      if (z === "A") setHtml(hk(el, "hd"), `<b class="cal-dn">${t.getUTCDate()}</b><span><em class="cal-wd">${CAL_WD[t.getUTCDay()]}</em><i>${CAL_MO[t.getUTCMonth()]}</i></span>`);
      else setHtml(hk(el, "mini"), calMini(d, today, el._off || 0));
      setHtml(hk(el, "list"), calList(d, z, !!el.closest(".pager")));
    },
  },
});

// ---- Pilha: um widget que guarda até 8 widgets e troca com deslize vertical (em pé: para o lado); o horizontal continua trocando de página no deitado.
// Config no aparelho (store "stack" = {ids[≤8], auto}); o cartão de dentro é um .hw comum (aninhado, .stk-c) para o CSS e o upd de cada widget valerem como na página.
const stk = { i: 0, t: Date.now(), pause: 0 };
const stkCfg = () => LOOK.cleanStack(store.get("stack", null), (id) => Object.hasOwn(HOME_W, id));
Object.assign(HOME_W, {
  stack: {
    name: "Pilha", icon: "layers", sizes: "PALG", def: "A",
    html() { return '<div class="stk" data-k="stk" role="group" aria-roledescription="pilha de widgets"></div>'; },
    ready: () => true,
    upd(el) {
      const c = stkCfg(), z = el.dataset.z, box = hk(el, "stk"), n = c.ids.length;
      if (!n) { if (box._sig !== "vazia") { box._sig = "vazia"; box.innerHTML = '<div class="stk-empty">Pilha vazia.<br>Em Editar, toque em “Pilha” neste widget para escolher até 8.</div>'; } return; }
      stk.i = Math.min(stk.i, n - 1);
      const id = c.ids[stk.i], cz = szFix(id, z), sig = c.ids.join(",") + "|" + cz + "|" + stk.i;
      if (box._sig === sig) return;
      box._sig = sig;
      box.innerHTML = `<div class="hw stk-c z-${cz} sk" data-w="${id}" data-z="${cz}"><div class="hw-sk" aria-hidden="true"><i></i><i></i><i></i></div><div class="hw-b">${HOME_W[id].html(cz, homeCur)}</div></div>`
        + (n > 1 ? `<button class="stk-dots" type="button" data-stk="next" aria-label="Próximo widget da pilha, ${stk.i + 1} de ${n}">${c.ids.map((_, k) => `<i${k === stk.i ? ' class="on"' : ""}></i>`).join("")}</button>` : "");
      if (hwRO) hwRO.observe(box.firstElementChild);
      homeUpd(id);
    },
  },
});
function stkGo(dir) {
  const c = stkCfg(); if (c.ids.length < 2) return;
  stk.i = LOOK.stackStep(stk.i, c.ids.length, dir); stk.t = Date.now();
  for (const el of $("home").querySelectorAll('.hw[data-w="stack"]')) {
    HOME_W.stack.upd(el);
    const card = hk(el, "stk").firstElementChild;
    if (card && card.animate && !REDUCED && !fxStill()) card.animate([{ transform: `translateY(${dir > 0 ? 28 : -28}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "ease-out" });
  }
}
let stkG = null;
$("home").addEventListener("pointerdown", (e) => {
  if (ed.on || !e.target.closest(".stk")) return;
  stk.pause = Date.now() + 20000;   // tocou: o girar sozinho espera 20 s
  if (e.target.closest(".stk-dots")) return;
  stkG = { x: e.clientX, y: e.clientY, id: e.pointerId, hit: false };
});
$("home").addEventListener("pointermove", (e) => {
  if (!stkG || e.pointerId !== stkG.id || stkG.hit) return;
  const dx = e.clientX - stkG.x, dy = e.clientY - stkG.y, port = $("home").classList.contains("port");
  if (!port && Math.abs(dy) > 36 && Math.abs(dy) > 1.5 * Math.abs(dx)) { stkG.hit = true; ed.sup = Date.now() + 350; buzz(6); stkGo(dy < 0 ? 1 : -1); }
  else if (port && Math.abs(dx) > 36 && Math.abs(dx) > 1.5 * Math.abs(dy)) { stkG.hit = true; ed.sup = Date.now() + 350; buzz(6); stkGo(dx < 0 ? 1 : -1); }
});
for (const t of ["pointerup", "pointercancel"]) $("home").addEventListener(t, () => { stkG = null; });
$("home").addEventListener("click", (e) => { const b = e.target.closest("[data-stk=next]"); if (b && !ed.on) { buzz(6); stk.pause = Date.now() + 20000; stkGo(1); } });
setInterval(() => {   // girar sozinho: só com o Início à vista, sem edição, sem movimento reduzido/Economia; pausa ao tocar
  const c = stkCfg(); if (!c.auto || c.ids.length < 2 || !vis("inicio") || ed.on || document.hidden || REDUCED || fxStill()) return;
  const now = Date.now(); if (now < stk.pause || now - stk.t < c.auto * 1000 || !$("home").querySelector('.hw[data-w="stack"]')) return;
  stkGo(1);
}, 1000);

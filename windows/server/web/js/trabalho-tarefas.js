"use strict";
// ---------------------------------------------------------------- Trabalho (tempo no Photoshop/Premiere/After)
// Cliente e job vêm das pastas no PC (nada para escolher aqui). Toque no cliente para ver jobs e arquivos.
let workData = null, workWeek = null, workOff = 0, workT = 0;
const workOpen = new Set();
async function loadWork(force) {
  if (!ws || ws.readyState !== 1 || !welcome.features?.work) return;
  try {
    workData = await send("work.get");
    if (force || Date.now() - workT > 30000) { workWeek = await send("work.week", { offset: workOff }); workT = Date.now(); }
    renderWork();
  } catch { workT = 0; }
}
// ---- Trabalho (estilo Tempo de Uso): faixa Hoje/Período (horas · prontos · em execução), Agora (+ card ligado), gráfico empilhado por cliente e
// lista por cliente. Horas = work.get/week/month; Trello = trData + o que o PC compôs em week/month (done, running, done_days, cards_other).
let workMode = store.get("wmode", "week"), wmYm = null, wmData = null, wkSel = null;
const wmName = (ym) => { const [y, m] = ym.split("-"); return new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };
const wmShift = (ym, d) => { const [y, m] = ym.split("-").map(Number), t = new Date(y, m - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };
const wmNow = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };
const wkKey = (v) => String(v || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const wkCol = (name, unid) => { if (unid) return "var(--unid)"; let h = 0; for (const ch of wkKey(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `var(--wc${h % 8})`; };
const wkH = (s) => (s >= 3600 ? (Math.round(s / 360) / 10).toString().replace(".", ",") + "h" : s >= 60 ? Math.round(s / 60) + "min" : "0h");
const wkTr = () => (trData && trData.on && ["ok", "net_error"].includes(trData.state) ? trData : null);
const wkP = () => (workMode === "month" ? wmData : workWeek);
const wkCur = (p) => (workMode === "month" ? p.month === wmNow() : p.offset === 0);
const wkDM = (s) => s.slice(8, 10) + "/" + s.slice(5, 7);
function wkSum(p) {
  const d = workData, tr = wkTr(), cur = wkCur(p), run = tr ? trSum(tr) : null;
  const g = (label, hs, done, running) => `<div class="wk-g"><div class="wk-gl">${label}</div><div class="wk-gn"><div><b>${hs}</b><span>horas</span></div>`
    + (tr && done != null ? `<div class="wk-ok"><b>${done}</b><span>${done === 1 ? "pronto" : "prontos"}</span></div>` : "")
    + (tr && running != null ? `<div class="wk-run"><b>${running}</b><span>em execução</span></div>` : "") + "</div></div>";
  const dayDone = tr ? tr.done.today : null;
  return g("Hoje", wkH(d.today_s), dayDone, run)
    + g(workMode === "month" ? wmName(p.month) : cur ? "Esta semana" : wkDM(p.start) + " a " + wkDM(p.end), wkH(p.total_s),
      p.done_total != null ? p.done_total : cur && tr ? tr.done[workMode === "month" ? "month" : "week"] : null, cur ? run : null);
}
function wkNow() {
  const d = workData, n = d.now, el = $("w-now");
  el.classList.toggle("wunid", !!n?.app && !n.identified);
  const ic = n?.app ? d.app_icons?.[n.app] || "" : "";
  const html = !n?.app ? `<div class="wk-st">Agora</div><div>Nenhum programa monitorado em foco no PC</div>`
    : `<div><span class="wk-st">Agora · ${n.counting ? "contando" : "parado"}</span> ${esc(n.app)}</div>${n.identified ? `<div><b>${esc(n.client)}</b> › ${esc(n.job)}</div>` : `<div>${esc(n.client)}</div>`}<div class="wk-file">${esc(n.file)}</div>`;
  if (el._k !== html + "|" + ic) { el._k = html + "|" + ic; el.innerHTML = html; if (ic) { el.insertAdjacentHTML("afterbegin", gic(ic)); hydrateIcons(el); } }
  const tr = wkTr(), it = n?.identified && tr ? Object.values(tr.groups).flat().find((x) => x.link && wkKey(x.link.client) === wkKey(n.client) && wkKey(x.link.job) === wkKey(n.job)) : null;
  const ask = !it && LK.q && n?.identified && wkKey(n.client) === wkKey(LK.q.client);   // pergunta pendente deste job: o balão pode ter passado
  setHtml($("wk-card"), it ? `<div class="wk-cd"><i class="trd" style="--c:var(--tr-run)"></i>${trNm(it.name)}<span class="trk-r">${trBadge(it, false)}</span></div>` : ask ? `<button class="wk-pick" data-lkopen>Escolher card</button>` : "");
}
// barras: semana = 7 dias; mês = semanas (alvo de toque ≥ 44 px). Cada barra leva horas por cliente e os feitos por cliente.
function wkBars(p) {
  const dd = p.done_days || {}, add = (m, k, v) => { m[k] = (m[k] || 0) + v; };
  if (workMode !== "month") return p.days.map((x) => ({ key: "d:" + x.date, full: "Dia " + wkDM(x.date) + " (" + x.d + ")", lab: x.d, sub: wkH(x.s), s: x.s, by: x.by_client || [], done: dd[x.date] || {}, today: x.today, days: [x.date] }));
  const weeks = [];
  for (const x of p.days) {
    if (!weeks.length || x.wd === 0) weeks.push({ days: [], s: 0, by: {}, done: {}, today: false });
    const w = weeks[weeks.length - 1];
    w.days.push(x.date); w.s += x.s; w.today = w.today || x.today;
    for (const c of x.by_client || []) add(w.by, c.client, c.s);
    for (const [k, v] of Object.entries(dd[x.date] || {})) add(w.done, k, v);
  }
  return weeks.map((w) => ({ key: "w:" + w.days[0], full: "Semana de " + wkDM(w.days[0]) + " a " + wkDM(w.days[w.days.length - 1]), lab: (+w.days[0].slice(8)) + (w.days.length > 1 ? "–" + (+w.days[w.days.length - 1].slice(8)) : ""), sub: wkH(w.s), s: w.s,
    by: Object.entries(w.by).map(([client, s]) => ({ client, s })).sort((a, b) => b.s - a.s), done: w.done, today: w.today, days: w.days }));
}
function wkChart(p, bars) {
  const tr = wkTr(), unid = (p.clients.find((c) => c.unidentified) || {}).client, max = Math.max(1800, ...bars.map((b) => b.s));
  $("wk-ct").textContent = workMode === "month" ? "Horas por semana" : "Horas por dia";
  setHtml($("wk-plot"), bars.map((b) => {
    const n = Object.values(b.done).reduce((a, c) => a + c, 0), sel = wkSel === b.key;
    return `<button class="wk-col${b.today ? " today" : ""}${sel ? " sel" : ""}" type="button" data-bar="${esc(b.key)}" aria-pressed="${sel}" aria-label="${esc(b.lab)}: ${wkH(b.s)}${tr && n ? `, ${n} prontos` : ""}">`
      + `<span class="wk-n">${tr && n ? `<em>${n}</em>` : ""}</span><span class="wk-bw"><span class="wk-bar" style="height:${b.s ? Math.max(3, Math.round((b.s / max) * 100)) : 0}%">`
      + b.by.map((c) => `<i style="flex:${c.s};background:${wkCol(c.client, c.client === unid)}"></i>`).join("") + `</span></span><span class="wk-l">${esc(b.lab)}</span><small>${esc(b.sub)}</small></button>`;
  }).join(""));
  $("wk-plot").classList.toggle("wk-month", workMode === "month");
  $("wk-cmp").textContent = workMode === "month" ? (p.total_s || p.prev_total_s ? `${p.days_worked} dia${p.days_worked === 1 ? "" : "s"} com trabalho` + (p.prev_total_s ? ` · mês anterior (${wmName(p.prev)}): ${humanDur(p.prev_total_s)}` : "") : "") : "";
}
const wkNoJob = (j) => (j === "—" ? "(sem job)" : j);
const APPC = { Photoshop: "#31A8FF", Illustrator: "#FF9A00", Premiere: "#9999FF", "After Effects": "#CF96FD", CapCut: "#14C3B5" };
function wkRow(c, top, tr, p) {
  const open = c.unidentified ? workOpen.has("wk:" + c.client) : workOpen.has("wk:" + c.client), col = wkCol(c.client, c.unidentified);
  const tags = (tr && c.done ? `<span class="wk-tk ok"><i class="trd" style="--c:var(--tr-done)"></i>${c.done} ${c.done === 1 ? "pronto" : "prontos"}</span>` : "") + (tr && c.running ? `<span class="wk-tk run"><i class="trd" style="--c:var(--tr-run)"></i>${c.running} em execução</span>` : "");
  const files = (fs) => (fs || []).map((f) => `<div class="row wfile"><span>${gic(p.app_icons?.[f.app])}<i class="wdot" style="background:${APPC[f.app] || "var(--p3)"}"></i>${esc(f.app)} · ${esc(f.file)}</span><span>${humanDur(f.s)}</span></div>`).join("");
  const body = !open || !c.jobs ? "" : c.unidentified ? `<div class="wk-hint">Atribua estes arquivos a um cliente no painel do PC (aba Trabalho).</div>` + c.jobs.map((j) => files(j.files)).join("")
    : c.jobs.map((j) => `<div class="row wjobrow"><span class="wk-jn"><b>${esc(c.client)}</b> - ${esc(wkNoJob(j.job))}</span><span>${humanDur(j.s)}</span></div>` + files(j.files)).join("");
  return `<div class="wk-row${c.unidentified ? " wunid" : ""}${open ? " open" : ""}"><button class="wk-rh" type="button" data-c="${esc(c.client)}" aria-expanded="${open}"${c.jobs ? "" : " disabled"}>`
    + `<i class="wk-sw" style="background:${col}"></i><b class="wk-cn">${esc(c.client)}</b><span class="wk-h">${c.s ? humanDur(c.s) : "sem horas"}</span></button>`
    + `<div class="wk-fb"><i style="width:${top ? Math.max(c.s ? 2 : 0, Math.round((c.s / top) * 100)) : 0}%;background:${col}"></i></div>${tags ? `<div class="wk-tags">${tags}</div>` : ""}${body ? `<div class="wk-body2">${body}</div>` : ""}</div>`;
}
function wkList(p, bars) {
  const tr = wkTr(), f = wkSel ? bars.find((b) => b.key === wkSel) : null, cur = wkCur(p);
  let rows;
  if (!f) rows = p.clients.map((c) => c);
  else {
    const unid = (p.clients.find((c) => c.unidentified) || {}).client, byc = Object.fromEntries(p.clients.map((c) => [wkKey(c.client), c]));
    const m = new Map(f.by.map((c) => [wkKey(c.client), { client: c.client, s: c.s, unidentified: c.client === unid }]));
    for (const [k, v] of Object.entries(f.done)) if (k && !m.has(wkKey(k))) m.set(wkKey(k), { client: k, s: 0 });
    rows = [...m.values()].map((r) => ({ ...r, done: f.done[r.client] || 0, running: f.today ? (byc[wkKey(r.client)] || {}).running || 0 : 0 }));
    for (const c of p.clients) if (f.today && c.running && !m.has(wkKey(c.client))) rows.push({ client: c.client, s: 0, running: c.running, done: 0 });
  }
  rows = rows.slice().sort((a, b) => (b.unidentified ? 1 : 0) - (a.unidentified ? 1 : 0) || b.s - a.s || (b.done || 0) - (a.done || 0));
  const top = Math.max(0, ...rows.filter((r) => !r.unidentified).map((r) => r.s), ...rows.filter((r) => r.unidentified).map((r) => r.s));
  const days = f ? new Set(f.days) : null;
  const oth = (p.cards_other || []).filter((c) => (c.stage === "run" ? !f || f.today : !f || (c.day && days.has(c.day))));
  const head = f ? `<div class="wk-fh"><span>${esc(f.full)}</span><button class="btn sm" type="button" data-clear>Limpar filtro</button></div>` : "";
  let html = head + rows.map((c) => wkRow(c, top, tr, p)).join("") + (rows.length ? "" : `<div class="empty">${f ? "Nenhum tempo neste " + (workMode === "month" ? "período" : "dia") : workMode === "month" ? "Nenhum tempo neste mês" : "Nenhum tempo nesta semana"}</div>`);
  if (tr && oth.length) {
    const nd = oth.filter((c) => c.stage === "done").length, nr = oth.length - nd;
    html += `<div class="wk-row wk-oth"><div class="wk-rh static"><i class="wk-sw" style="background:var(--text-3, var(--p3t))"></i><b class="wk-cn">Sem cliente</b><span class="wk-h">sem horas</span></div>`
      + `<div class="wk-tags">${nd ? `<span class="wk-tk ok"><i class="trd" style="--c:var(--tr-done)"></i>${nd} ${nd === 1 ? "pronto" : "prontos"}</span>` : ""}${nr ? `<span class="wk-tk run"><i class="trd" style="--c:var(--tr-run)"></i>${nr} em execução</span>` : ""}</div>`
      + `<div class="wk-body2">${oth.map((c) => `<div class="wk-oc"><i class="trd" style="--c:var(${c.stage === "run" ? "--tr-run" : "--tr-done"})"></i>${trNm(c.name)}</div>`).join("")}</div></div>`;
  }
  setHtml($("wk-list"), html);
  hydrateIcons($("wk-list"));
}
function renderWork() {
  const d = workData, p = wkP(); if (!d) return;
  $("w-range").textContent = workMode === "month" ? (p ? wmName(p.month) : "Este mês") : !p ? "Esta semana" : p.offset === 0 ? "Esta semana" : wkDM(p.start) + " a " + wkDM(p.end);
  $("w-prev").disabled = workMode === "month" ? !!p && p.month <= "2020-01" : workOff <= -104;
  $("w-next").disabled = workMode === "month" ? !p || p.month >= wmNow() : workOff >= 0;
  $("w-csv").classList.toggle("hidden", workMode === "month");
  $("wk-recap").classList.toggle("hidden", workMode !== "month");
  if (!p) { setHtml($("wk-sum"), ""); wkNow(); return; }
  $("w-total").textContent = p.total_s ? humanDur(p.total_s) : "";
  const bars = wkBars(p);
  if (wkSel && !bars.some((b) => b.key === wkSel)) wkSel = null;
  setHtml($("wk-sum"), wkSum(p)); wkNow(); wkChart(p, bars); wkList(p, bars); mdWork();
}
$("wk-plot").onclick = (e) => { const b = e.target.closest("[data-bar]"); if (!b) return; buzz(6); wkSel = wkSel === b.dataset.bar ? null : b.dataset.bar; renderWork(); };
$("wk-list").onclick = (e) => {
  if (e.target.closest("[data-clear]")) { wkSel = null; return renderWork(); }
  const r = e.target.closest(".wk-rh[data-c]"); if (!r) return;
  const k = "wk:" + r.dataset.c; workOpen.has(k) ? workOpen.delete(k) : workOpen.add(k); renderWork();
};
$("w-prev").onclick = () => { buzz(8); wkSel = null; $("w-csv-link").textContent = ""; if (workMode === "month") { wmYm = wmShift(wmYm || wmNow(), -1); loadMonth(); } else if (workOff > -104) { workOff--; loadWork(true); } };
$("w-next").onclick = () => { buzz(8); wkSel = null; $("w-csv-link").textContent = ""; if (workMode === "month") { if ((wmYm || wmNow()) < wmNow()) { wmYm = wmShift(wmYm || wmNow(), 1); loadMonth(); } } else if (workOff < 0) { workOff++; loadWork(true); } };
// CSV da semana mostrada: link temporário (15 min) do PC; tocar no link baixa no celular
$("w-csv").onclick = async () => {
  buzz(8);
  try {
    const r = await send("work.csv", { offset: workOff });
    $("w-csv-link").innerHTML = `<a class="btn sm" href="${esc(PCL.url(r.url))}" download="${esc(r.name)}">Baixar ${esc(r.name)}</a>`;
  } catch (er) { toast(er.message, "bad"); }
};
function workModeShow() {
  for (const b of $("w-seg").children) { const on = b.dataset.wm === workMode; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
  wkSel = null;
  if (workMode === "month") loadMonth();
  renderWork();
}
async function loadMonth() {
  if (!ws || ws.readyState !== 1 || !welcome.features?.work) return;
  try { wmData = await send("work.month", { ym: wmYm || wmNow() }); wmYm = wmData.month; renderWork(); } catch {}
}
$("w-seg").onclick = (e) => { const b = e.target.closest("[data-wm]"); if (!b) return; buzz(8); workMode = b.dataset.wm; store.set("wmode", workMode); workModeShow(); };
workModeShow();
setInterval(() => { if (vis("work")) { loadWork(); if (workMode === "month") loadMonth(); } }, 5000);

// ---------------------------------------------------------------- Tarefas (só ver e marcar; o resto é no painel do PC)
async function loadTasks() {
  if (!ws || ws.readyState !== 1) return;
  try { renderTasks(await send("tasks.get")); } catch {}
  if (vis("tasks") && welcome.features?.trello && Date.now() - trT > 60000) trelloLoad();
  if (vis("tasks") && welcome.features?.monday && Date.now() - mdT > 60000) mondayLoad();   // ao abrir Tarefas: no máximo 1x por minuto
}
// selo da navegação: tarefas pendentes (dado do próprio tasks.get)
function tasksBadge(d) {
  tkN = d.items ? d.items.filter((t) => !t.done).length : 0; navBadge();
  try { lumeTasks(d); } catch {}
}
function renderTasks(d) {
  tasksData = d; homeUpd("tasks");
  tasksBadge(d); tkView(d); pomoTaskOpts();
}
// ---- Trello (somente leitura): meus cards por prazo; toque abre o card no navegador do PC (só shortLink do cache)
let trData = null, trT = 0;
const TR_GROUPS = [["overdue", "Atrasados"], ["today", "Hoje"], ["tomorrow", "Amanhã"], ["week", "Esta semana"], ["later", "Depois"], ["none", "Sem prazo"]];
const TR_COL = { green: "#4bce97", yellow: "#e2b203", orange: "#faa53d", red: "#f87168", purple: "#9f8fef", blue: "#579dff", sky: "#6cc3e0", lime: "#94c748", pink: "#e774bb", black: "#8590a2" };
function trelloSet(d) { if (!d || typeof d !== "object" || !d.groups) return; trData = d; trRender(); trWork(); homeUpd("trello"); lumeDone("tr", d); try { lumeLunchRecheck(); } catch { /* sem Lume */ } if (vis("work")) renderWork(); }
async function trelloLoad() { trT = Date.now(); try { trelloSet(await send("trello.get", { refresh: true })); } catch { trT = 0; } }
const trDue = (c) => (c.due ? c.due.slice(8) + "/" + c.due.slice(5, 7) + (c.time && c.time !== "00:00" ? " " + c.time : "") : "");
const trSpent = (c) => (c.spent && (c.spent.total_s || c.spent.today_s) ? `<div class="trc-t">Tempo: hoje ${humanDur(c.spent.today_s)} · semana ${humanDur(c.spent.week_s)} · total ${humanDur(c.spent.total_s)}</div>` : "");
const TR_CAT = { run: "Em execução", todo: "A fazer" };
function trNm(name) {   // regra fixa "CLIENTE - JOB": parte no primeiro " - " (cliente em negrito, job em cinza); sem isso, o nome inteiro
  const s = String(name || ""), i = s.indexOf(" - "), cl = s.slice(0, i).trim(), jb = s.slice(i + 3).trim();
  return i > 0 && cl && jb ? `<span class="trn two"><b>${esc(cl)}</b><span>${esc(jb)}</span></span>` : `<span class="trn"><b>${esc(s)}</b></span>`;
}
const trDots = (c) => { const l = (c.labels || []).slice(0, 4); return l.length ? `<span class="trk-dots">${l.map((x) => `<i title="${esc(x.n || "")}" style="background:${TR_COL[(x.c || "").split("_")[0]] || "var(--text-3, var(--p3t))"}"></i>`).join("")}</span>` : ""; };
const trBadge = (c, late) => (c.due ? `<span class="trk-d${late ? " late" : ""}">${esc(trDue(c))}</span>` : "") + (c.nobody ? '<span class="trk-nb" title="Ninguém assumiu este card">sem resp.</span>' : "");
// fonte dos cards: "tr" (Trello: data-short, lista) | "md" (monday, só leitura: data-id, grupo; abre só se o servidor mandou url)
const CARD_SRC = {
  tr: { id: (c) => `data-short="${esc(c.short)}"`, role: () => ' role="button" tabindex="0"', ctx: (c) => [c.board, c.list] },
  md: { id: (c) => `data-id="${esc(c.id)}"`, role: (c) => (c.open ? ' role="button" tabindex="0"' : ""), ctx: (c) => [c.board, c.group] },
};
function trCard(c, late, src = "tr") {
  const S = CARD_SRC[src];
  return `<div class="trc" ${S.id(c)}${S.role(c)}><div class="trc-r">${trNm(c.name)}<span class="trk-r">${trBadge(c, late)}${trDots(c)}</span></div>
    <div class="trc-m">${esc(S.ctx(c).filter(Boolean).join(" › "))}</div>${trSpent(c)}</div>`;
}
const trwCard = (x, src = "tr") => `<div class="trw-c" ${CARD_SRC[src].id(x)}>${trNm(x.name)}<span class="trk-r">${trBadge(x, x.late)}${trDots(x)}</span></div>`;
// lista do widget: Em execução, depois A fazer; o que não cabe vira "+N" no fim do grupo (nunca um card pela metade)
function trwHtml(d, cap, src = "tr") {
  const f = d.todo || { items: [] };
  const run = ["overdue", "today", "tomorrow", "week", "later", "none"].flatMap((k) => d.groups[k].map((x) => ({ ...x, late: k === "overdue" })));
  const todo = src === "md" ? (f.items || []).map((x) => ({ ...x, late: !!x.due && x.due < d.today })) : f.items || [];   // o monday não manda `late` no A fazer: o prazo vs. o dia do servidor decide
  const sets = [["run", run], ["todo", todo]].filter((a) => a[1].length);
  return sets.map(([k, a]) => `<div class="trw-g" data-cat="${k}" data-n="${TR_CAT[k]}"><div class="trw-gh"><i class="trd"></i>${TR_CAT[k]}<em>${a.length}</em></div>${a.slice(0, cap).map((x) => trwCard(x, src)).join("")}<div class="trw-more${a.length > cap ? " on" : ""}">${a.length > cap ? "+" + (a.length - cap) : ""}</div></div>`).join("") + (sets.length ? '<div class="trw-tail"></div>' : "");
}
function trwFit(c, p = "trw") {   // p = prefixo das classes: trw (Trello) | cal (Calendário)
  const gs = [...c.querySelectorAll(`:scope > .${p}-g`)], tail = c.querySelector(`:scope > .${p}-tail`);
  for (const g of gs) { g.classList.remove("fx"); g.querySelectorAll(`.${p}-c`).forEach((k) => k.classList.remove("fx")); const m = g.querySelector(`.${p}-more`); if (m) { m.classList.remove("on"); m.textContent = ""; } }
  if (tail) { tail.classList.remove("on"); tail.textContent = ""; }
  if (!gs.length) return;
  const base = c.getBoundingClientRect().top, lim = c.clientHeight + 1, MORE = 18, rel = (e) => e.getBoundingClientRect().bottom - base;
  const last = [...c.querySelectorAll(`.${p}-c`)].pop();
  let stop = false, hidden = 0, hg = [], cut = null;
  for (const g of gs) {
    const cs = [...g.querySelectorAll(`.${p}-c`)];
    if (stop) { g.classList.add("fx"); hidden += cs.length; hg.push(g.dataset.n); continue; }
    let keep = 0;
    for (const k of cs) { if (rel(k) + (k === last ? 0 : MORE) <= lim) keep++; else break; }
    if (!keep) { g.classList.add("fx"); hidden += cs.length; hg.push(g.dataset.n); stop = true; continue; }
    if (keep < cs.length) { cs.slice(keep).forEach((k) => k.classList.add("fx")); cut = [g, cs.length - keep]; stop = true; }
  }
  if (cut) { const m = cut[0].querySelector(`.${p}-more`); m.textContent = "+" + (cut[1] + hidden); m.classList.add("on"); }
  else if (hidden && tail) { tail.textContent = "+" + hidden + (hg.length === 1 ? " " + hg[0] : ""); tail.classList.add("on"); }
}
const trSum = (d) => Object.values(d.counts).reduce((x, y) => x + y, 0);
function trEmpty(d) {   // por que não há cards em execução: nunca inventa, diz o que a leitura achou
  const f = d.found || {};
  return f.boards === 0 ? "Nenhum quadro corresponde ao filtro (painel do PC › Ajustes › Trello)."
    : f.running === 0 ? "Nenhuma lista com o nome de “Em execução” nos quadros escolhidos (painel do PC › Ajustes › Trello)." : "Nenhum card seu em execução.";
}
function trDoneHtml(d) {
  const n = d.done; if (!n) return "";
  const rec = n.recent.slice(0, 3).map((r) => `<div class="htr-c"><span>${esc(r.name)}</span><small>${esc(r.label)}</small></div>`).join("");
  return `<div class="trl-g" id="trl-done"><div class="trl-sh"><i class="trd"></i>Pronto · Aprovar</div><div class="trl-gh">hoje ${n.today} · semana ${n.week} · mês ${n.month}</div>${rec ? `<div class="tk-grp">${rec}</div>` : ""}`
    + `<div class="tk-foot">A data é a de entrada em Aprovar quando o Trello informa; senão, a primeira vez que o Companion viu o card.${n.prior ? ` ${n.prior} já estava${n.prior === 1 ? "" : "m"} em Aprovar antes do Companion e não conta${n.prior === 1 ? "" : "m"}.` : ""}</div></div>`;
}
function trTiles(d) {
  const f = d.todo || { state: "off", count: 0 };
  const t = [f.state !== "off" ? ["todo", "A fazer", f.state === "missing" ? "–" : f.count] : null, ["run", "Em execução", trSum(d)], ["done", "Pronto hoje", d.done ? d.done.today : 0]].filter(Boolean);
  return `<div class="trl-tiles">${t.map(([k, l, n]) => `<button class="trl-tile" type="button" data-go="${k}"><b>${n}</b><span><i class="trd"></i>${l}</span></button>`).join("")}</div>`;
}
function trRender() {
  const el = $("trello"), d = trData;
  const show = !!d && d.on && !(pm.mode === "foco");
  el.classList.toggle("hidden", !show); if (!show) return;
  const msg = d.state === "bad_cred" ? "Credencial do Trello inválida: refaça no painel do PC (Ajustes › Trello)."
    : d.state === "net_error" ? `Sem conexão com o Trello${d.hhmm ? ` · mostrando a leitura das ${d.hhmm}` : ""}.`
    : d.state === "waiting" ? "Carregando os cards…" : "";
  const f = d.todo || { state: "off", items: [], count: 0 }, n = trSum(d), live = d.state === "ok" || d.state === "net_error";
  const runHtml = `<div class="trl-g" id="trl-run"><div class="trl-sh"><i class="trd"></i>Em execução${n ? ` · ${n}` : ""}</div>`
    + TR_GROUPS.map(([k, name]) => (d.groups[k].length ? `<div class="trl-g${k === "overdue" ? " late" : ""}"><div class="trl-gh">${name} · ${d.groups[k].length}</div><div class="tk-grp">${d.groups[k].map((c) => trCard(c, k === "overdue")).join("")}</div></div>` : "")).join("")
    + (!n && d.state === "ok" ? `<div class="tk-empty">${esc(trEmpty(d))}</div>` : "") + "</div>";
  setHtml(el, `<div class="tk-h">Trello${d.hhmm && d.state === "ok" ? ` · atualizado às ${esc(d.hhmm)}` : ""}</div>${msg ? `<div class="trl-msg" role="status">${esc(msg)}</div>` : ""}`
    + (live ? trTiles(d) : "") + runHtml
    + (f.state === "off" ? "" : `<div class="trl-g" id="trl-todo"><div class="trl-sh"><i class="trd"></i>A fazer${f.state === "ok" ? ` · ${f.count}` : ""}</div>`
      + (f.state === "missing" ? (f.day ? `<div class="trl-msg" role="status">Sem lista de hoje (DIA ${f.day}).</div>` : '<div class="trl-msg" role="status">Lista não encontrada. Escolha outra no painel do PC (Ajustes › Trello).</div>')
        : f.count ? `<div class="tk-grp">${f.items.map((c) => trCard(c, c.late)).join("")}</div>` : '<div class="tk-empty">Nada na lista do dia.</div>') + "</div>")
    + (live ? trDoneHtml(d) : ""));
}
$("trello").addEventListener("click", (e) => {
  const g = e.target.closest(".trl-tile[data-go]"); if (!g) return; buzz(6);
  const t = $("trl-" + g.dataset.go); if (t) t.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
});
$("trello").onclick = (e) => {
  const r = e.target.closest(".trc[data-short]"); if (!r) return; buzz(8);
  send("trello.open", { short: r.dataset.short }).then(() => toast("Aberto no navegador do PC", "ok")).catch((er) => toast(er.message, "bad"));
};
$("trello").onkeydown = (e) => { const r = e.target.closest(".trc[data-short]"); if (r && (e.key === " " || e.key === "Enter")) { e.preventDefault(); r.click(); } };
function trelloDigest(m) {
  homeNotifPush({ app: "Trello", title: m.title, body: m.body, go: "tasks" });
  snd("note"); notify(m.title, m.body, "trello");
}

// ---- monday (somente leitura): meus itens "Em execução" por prazo + contagem do que entrou em "Aprovar"; toque abre o item no PC
let mdData = null, mdT = 0;
function mondaySet(d) { if (!d || typeof d !== "object" || !d.groups) return; mdData = d; mdRender(); mdWork(); homeUpd("monday"); lumeDone("md", d); }
async function mondayLoad() { mdT = Date.now(); try { mondaySet(await send("monday.get", { refresh: true })); } catch { mdT = 0; } }
const mdDue = (c) => (c.due ? c.due.slice(8) + "/" + c.due.slice(5, 7) + (c.time && c.time !== "00:00" ? " " + c.time : "") : "");
const mdDM = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
function mdMsg(d) {
  return d.state === "bad_cred" ? "Token do monday inválido: refaça no painel do PC (Ajustes › monday)."
    : d.state === "net_error" ? `Sem conexão com o monday${d.hhmm ? ` · mostrando a leitura das ${d.hhmm}` : ""}.`
    : d.state === "config" ? `${d.boards_bad} quadro${d.boards_bad === 1 ? "" : "s"} com configuração inválida (coluna ou quadro que não existe mais): revise no painel do PC (Ajustes › monday).`
    : d.state === "waiting" ? "Carregando os itens…" : "";
}
const mdCard = (c, late) => trCard(c, late, "md");
function mdDoneHtml(d) {
  const n = d.done; if (!n) return "";
  const rec = n.recent.slice(0, 3).map((r) => `<div class="htr-c"><span>${esc(r.name)}</span><small>${esc(r.label)}</small></div>`).join("");
  return `<div class="trl-g"><div class="trl-gh">Aprovar · hoje ${n.today} · semana ${n.week} · mês ${n.month}</div>${rec ? `<div class="tk-grp">${rec}</div>` : ""}`
    + `<div class="tk-foot">A data é a de entrada em Aprovar quando o monday informa; senão, a primeira vez que o Companion viu o item.${n.prior ? ` ${n.prior} já estava${n.prior === 1 ? "" : "m"} em Aprovar antes do Companion e não conta${n.prior === 1 ? "" : "m"}.` : ""}</div></div>`;
}
function mdRender() {
  const el = $("monday"), d = mdData;
  const show = !!d && d.on && !(pm.mode === "foco");
  el.classList.toggle("hidden", !show); if (!show) return;
  const msg = mdMsg(d), td = (d.todo && d.todo.items) || [], n = Object.values(d.counts).reduce((a, b) => a + b, 0) + td.length;
  setHtml(el, `<div class="tk-h">monday · em execução${d.hhmm && d.state === "ok" ? ` · atualizado às ${esc(d.hhmm)}` : ""}</div>${msg ? `<div class="trl-msg" role="status">${esc(msg)}</div>` : ""}`
    + TR_GROUPS.map(([k, name]) => (d.groups[k].length ? `<div class="trl-g${k === "overdue" ? " late" : ""}"><div class="trl-gh">${name} · ${d.groups[k].length}</div><div class="tk-grp">${d.groups[k].map((c) => mdCard(c, k === "overdue")).join("")}</div></div>` : "")).join("")
    + (td.length ? `<div class="trl-g"><div class="trl-gh">A fazer · ${td.length}</div><div class="tk-grp">${td.map((c) => mdCard(c, !!c.due && c.due < d.today)).join("")}</div></div>` : "")
    + (!n && (d.state === "ok" || d.state === "config") ? '<div class="tk-empty">Nenhum item seu em execução ou a fazer.</div>' : "")
    + (d.state === "ok" || d.state === "net_error" || d.state === "config" ? mdDoneHtml(d) : ""));
}
$("monday").onclick = (e) => {
  const r = e.target.closest(".trc[data-id][role=button]"); if (!r) return; buzz(8);
  send("monday.open", { id: r.dataset.id }).then(() => toast("Aberto no navegador do PC", "ok")).catch((er) => toast(er.message, "bad"));
};
$("monday").onkeydown = (e) => { const r = e.target.closest(".trc[data-id][role=button]"); if (r && (e.key === " " || e.key === "Enter")) { e.preventDefault(); r.click(); } };
function mondayDigest(m) {
  homeNotifPush({ app: "monday", title: m.title, body: m.body, go: "tasks" });
  snd("note"); notify(m.title, m.body, "monday");
}
// Aprovar no Trabalho (Semana e Mês): conta do período mostrado; só dentro dos 62 dias que o PC informa (fora disso, nada)
function mdCount(from, to) {
  const d = mdData; if (!d || !d.on || !d.done || !["ok", "net_error", "config"].includes(d.state)) return null;
  const lo = new Date(d.today + "T12:00:00"); lo.setDate(lo.getDate() - 62);
  if (from < lo.toISOString().slice(0, 10)) return null;
  return Object.entries(d.done.by_day).reduce((a, [k, v]) => a + (k >= from && k <= to ? v : 0), 0);
}
function trCount(from, to) {
  const d = trData; if (!d || !d.on || !d.done || !["ok", "net_error"].includes(d.state)) return null;
  const lo = new Date(d.today + "T12:00:00"); lo.setDate(lo.getDate() - 62);
  if (from < lo.toISOString().slice(0, 10)) return null;
  return Object.entries(d.done.by_day).reduce((a, [k, v]) => a + (k >= from && k <= to ? v : 0), 0);
}
function trWork() {
  const put = (id, from, to) => { const el = $(id); if (!el) return; const n = from ? trCount(from, to) : null; el.classList.toggle("hidden", n == null); if (n != null) el.textContent = `Aprovar (Trello): ${n} ${n === 1 ? "card concluído" : "cards concluídos"}`; };
  put("w-tr", workWeek && workWeek.start, workWeek && workWeek.end);
  put("wm-tr", wmData && wmData.month + "-01", wmData && wmData.month + "-31");
}
function mdWork() {
  const put = (id, from, to) => { const el = $(id); if (!el) return; const n = from ? mdCount(from, to) : null; el.classList.toggle("hidden", n == null); if (n != null) el.textContent = `Aprovar (monday): ${n} ${n === 1 ? "item concluído" : "itens concluídos"}`; };
  put("w-md", workWeek && workWeek.start, workWeek && workWeek.end);
  put("wm-md", wmData && wmData.month + "-01", wmData && wmData.month + "-31");
}

// ---------------------------------------------------------------- Lembretes (servidor guarda; iguais em todos os aparelhos)
const rem = { d: null, edit: null, lvl: "normal", ring: false };
const REM_REP = { none: "", daily: "todo dia", weekly: "toda semana", weekdays: "dias úteis" }, REM_LVL = { low: "Baixa", normal: "Normal", high: "Alta" };
const REM_LVH = { low: "Balão discreto do Lume.", normal: "Balão do Lume e som.", high: "Lume em alerta, aviso fixo até “Feito” ou “Adiar”, vibração." };
function remSet(d) { if (!d || !Array.isArray(d.items)) return; rem.d = d; remRender(); remAlarm(); homeUpd("reminders"); }
async function remLoad() { try { remSet((await send("reminders.get")).state); } catch { remRender(); } }
async function remCall(a, p) { const r = await send("reminders." + a, p); remSet(r.state); return r.item; }
const remDay = (n) => { const d = new Date(rem.d.local_now.slice(0, 10) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function remWhen(w) {   // "AAAA-MM-DD HH:MM" já na hora do PC
  if (!w || !rem.d) return "";
  const day = w.slice(0, 10), t = w.slice(11);
  return (day === remDay(0) ? "hoje" : day === remDay(1) ? "amanhã" : day.slice(8) + "/" + day.slice(5, 7)) + " " + t;
}
function remRender() {
  const root = $("rem-list"); if (!root) return;
  const d = rem.d;
  if (!d) { setHtml(root, `<div class="rem-empty">${ws && ws.readyState === 1 ? "Carregando…" : "Sem conexão com o PC."}</div>`); return; }
  const row = (r) => {
    const end = r.state === "done" || r.state === "missed", ring = r.state === "ringing";
    const meta = end ? (r.state === "missed" ? "Perdido (sem aparelho conectado na hora)" : "Feito") : [remWhen(r.when), REM_REP[r.repeat]].filter(Boolean).join(" · ");
    return `<button class="rem-row${end ? " end" : ""}${ring ? " ring" : ""}" data-id="${r.id}" data-lv="${r.level}"><i class="rem-dot"></i><span class="rem-tx"><b>${esc(r.text)}</b><small>${esc(meta)}</small></span><span class="rem-tag">${REM_LVL[r.level]}</span></button>`;
  };
  const ring = d.items.filter((r) => r.state === "ringing"), act = d.items.filter((r) => r.state === "active"), end = d.items.filter((r) => r.state === "done" || r.state === "missed");
  setHtml(root, (d.items.length ? "" : '<div class="rem-empty">Nenhum lembrete. Toque em Novo.</div>')
    + (ring.length ? `<div class="rem-sec">Tocando agora</div>${ring.map(row).join("")}` : "")
    + (act.length ? `<div class="rem-sec">Próximos</div>${act.map(row).join("")}` : "")
    + (end.length ? `<div class="rem-sec">Encerrados</div>${end.map(row).join("")}<button class="btn sm" data-rem="clear">Limpar encerrados</button>` : ""));
}
function remForm(id) {
  const d = rem.d; if (!d) return toast("Sem conexão com o PC", "bad");
  const r = id === "new" ? null : d.items.find((x) => x.id === id);
  rem.edit = id; $("rem-form").classList.remove("hidden"); $("rem-err").textContent = "";
  const at = r ? r.at : (() => { const t = new Date(d.local_now.replace(" ", "T") + ":00Z"); t.setUTCHours(t.getUTCHours() + 1); t.setUTCMinutes(0); return t.toISOString().slice(0, 16).replace("T", " "); })();
  $("rem-text").value = r ? r.text : ""; $("rem-date").value = at.slice(0, 10); $("rem-time").value = at.slice(11);
  $("rem-rep").value = r ? r.repeat : "none"; remLvl(r ? r.level : "normal");
  $("rem-del").classList.toggle("hidden", !r); $("rem-save").textContent = r ? "Salvar" : "Criar";
  $("rem-new").classList.add("hidden"); setTimeout(() => $("rem-text").focus(), 30);
}
function remLvl(v) {
  rem.lvl = v; $("rem-lvh").textContent = REM_LVH[v];
  for (const b of $("rem-lvl").children) { const on = b.dataset.lv === v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
}
function remClose() { rem.edit = null; $("rem-form").classList.add("hidden"); $("rem-new").classList.remove("hidden"); }
$("rem-new").onclick = () => { buzz(8); remForm("new"); };
$("rem-cancel").onclick = () => { buzz(8); remClose(); };
$("rem-lvl").onclick = (e) => { const b = e.target.closest("[data-lv]"); if (b) { buzz(8); remLvl(b.dataset.lv); } };
$("rem-form").onsubmit = async (e) => {
  e.preventDefault();
  const p = { text: $("rem-text").value, at: $("rem-date").value + " " + $("rem-time").value, repeat: $("rem-rep").value, level: rem.lvl };
  if (!$("rem-date").value || !$("rem-time").value) { $("rem-err").textContent = "Escolha o dia e a hora."; return; }
  try { await remCall(rem.edit === "new" ? "add" : "edit", rem.edit === "new" ? p : { ...p, id: rem.edit }); buzz(); remClose(); }
  catch (er) { $("rem-err").textContent = er.message === "offline" ? "Sem conexão com o PC." : er.message; }
};
$("rem-del").onclick = async () => {
  const id = rem.edit; if (!id || id === "new") return; buzz();
  try { const it = await remCall("remove", { id }); remClose(); undoToast("Lembrete apagado", () => remCall("restore", { entry: it }).catch((er) => toast(er.message, "bad")), "Desfazer", null, 6000); }
  catch (er) { $("rem-err").textContent = er.message; }
};
$("rem-list").onclick = (e) => {
  const c = e.target.closest("[data-rem=clear]"); if (c) { buzz(8); remCall("clear", {}).catch((er) => toast(er.message, "bad")); return; }
  const r = e.target.closest(".rem-row[data-id]"); if (!r) return; buzz(8);
  const it = rem.d && rem.d.items.find((x) => x.id === r.dataset.id); if (it && it.state !== "done" && it.state !== "missed") remForm(it.id);
};
// aviso: Baixa = balão discreto; Normal = balão + som; sem Lume (dormindo, escondido, desligado, aba oculta) = toast. Alta = faixa fixa abaixo.
function remEvent(m) {
  if (m.level === "high") {   // aparece sempre (inclusive em Foco e com o Lume dormindo): a faixa vem do estado `ringing`
    if (navigator.vibrate) try { navigator.vibrate([300, 150, 300, 150, 300]); } catch {}
    snd("err"); return;
  }
  if (m.level === "normal") snd("note");
  if (lumeOn() && !lumeHidden() && !document.hidden) lumeSay({ src: "lume", text: m.text, ms: m.level === "low" ? 5000 : 8000 });
  else toast(m.text, "ok");
}
function remAlarm() {
  const el = $("rem-alarm"), ids = rem.d ? rem.d.ringing : [], it = ids.length ? rem.d.items.find((x) => x.id === ids[0]) : null;
  if (!it) { el.classList.add("hidden"); if (rem.ring) { rem.ring = false; if (!LB.cur) LU.alertUntil = 0; lumePaint(); } return; }
  const html = `<div class="ra-t"><b>${esc(it.text)}</b>${ids.length > 1 ? ` <em>+${ids.length - 1}</em>` : ""}</div><div class="ra-b"><button data-ra="done" data-id="${it.id}">Feito</button><button data-ra="snooze" data-id="${it.id}">Adiar 10 min</button></div>`;
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
  el.classList.remove("hidden"); rem.ring = true; LU.alertUntil = Date.now() + 36e5; lumePaint();   // Lume em alerta enquanto tocar
}
$("rem-alarm").onclick = (e) => {
  const b = e.target.closest("[data-ra]"); if (!b) return; buzz(8);
  const id = b.dataset.id, p = b.dataset.ra === "done" ? remCall("done", { id }) : remCall("snooze", { id, min: 10 });
  p.then(() => { if (b.dataset.ra === "snooze") toast("Adiado em 10 min", "ok"); }).catch((er) => toast(er.message, "bad"));
};
// tela Tarefas: anel 140px + pendentes + "Feitas". Toque = homeTaskToggle (otimista + Desfazer 4 s).
let tkAll = null;
function tkView(d) {
  const items = d.items || [], total = items.length, done = items.filter((t) => t.done).length, pend = total - done;
  const all = total > 0 && !pend;
  if (all && tkAll === false && navigator.vibrate) try { navigator.vibrate(30); } catch {}
  tkAll = all;
  const row = (t) => `<div class="trow${t.done ? " done" : ""}" data-id="${t.id}" role="button" tabindex="0" aria-pressed="${t.done}"><span class="tbox">${t.done ? "✓" : ""}</span><span class="ttx">${esc(t.text)}</span></div>`;
  const msg = !total ? "Nenhuma tarefa" : all ? "Tudo feito!" : pend === 1 ? "Só falta 1!" : `Faltam ${pend}`;
  const ring = all
    ? `<div class="tk-ring ok">${ringSvg(100, "--success, var(--p)", "", "", "Todas as tarefas feitas")}${ic("check-check", "tk-chk")}</div>`
    : `<div class="tk-ring">${ringSvg(total ? (done / total) * 100 : 0, "--accent-fill, var(--p)", total ? `${done}/${total}` : "–", total ? "feitas" : "", total ? `${done} de ${total} tarefas feitas` : "Sem tarefas")}</div>`;
  const pendList = items.filter((t) => !t.done), doneList = items.filter((t) => t.done);
  setHtml($("tk"), `<div class="tk-side">${ring}<div class="tk-msg${all ? " ok" : ""}" role="status">${msg}</div></div>
    <div class="tk-main">
      ${pendList.length ? `<div class="tk-grp">${pendList.map(row).join("")}</div>` : ""}
      ${doneList.length ? `<div class="tk-h">Feitas · ${doneList.length}</div><div class="tk-grp">${doneList.map(row).join("")}</div>` : ""}
      ${total ? "" : '<div class="tk-empty">Nenhuma tarefa por aqui.</div>'}
      <button class="btn tk-daily" data-tkdaily aria-pressed="${!!d.daily}">Zerar as feitas todo dia: ${d.daily ? "ligado" : "desligado"}</button>
      <div class="tk-foot">Adicionar e editar: painel do PC${d.daily ? " · as feitas voltam a pendentes na virada do dia" : ""}</div>
    </div>`);
}
$("tk").onclick = (e) => {
  if (e.target.closest("[data-tkdaily]")) { buzz(6); send("tasks.set_daily", { on: !(tasksData && tasksData.daily) }).then(renderTasks).catch((er) => { if (er.message !== "offline") toast(er.message, "bad"); }); return; }
  const r = e.target.closest(".trow[data-id]"); if (r) homeTaskToggle(r.dataset.id); };
$("tk").onkeydown = (e) => { const r = e.target.closest(".trow[data-id]"); if (r && (e.key === " " || e.key === "Enter")) { e.preventDefault(); homeTaskToggle(r.dataset.id); } };
setInterval(loadTasks, 10000);   // também alimenta o selo da navegação

// ---------------------------------------------------------------- Pomodoro: o relógio é do servidor (estado em ends_at); aqui só se conta e se desenha
const PM_PH = { focus: "Foco", short: "Pausa curta", long: "Pausa longa", idle: "Pronto" };
const PM_R = 42, PM_C = 2 * Math.PI * PM_R;
const pm = { d: null, off: 0, mode: store.get("tkmode", "list") === "foco" ? "foco" : "list", sel: null, cfg: false, sig: null };
const pmClock = (s) => { s = Math.ceil(s - 0.001); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
function pmRem() {
  const d = pm.d; if (!d) return 0;
  return d.running ? Math.max(0, d.ends_at - (Date.now() / 1000 + pm.off)) : d.remaining_s;
}
const pmPaused = (d) => !d.running && d.remaining_s < d.total_s - 0.5;
const pmBtn = (d) => (d.running ? "Pausar" : pmPaused(d) ? "Continuar" : "Começar");
function pomoSet(d) {
  if (!d || typeof d !== "object" || !d.config) return;
  pm.d = d; pm.off = d.server_now - Date.now() / 1000;
  if (d.task_id) pm.sel = d.task_id;
  if (d.cowork) cw.d = d.cowork;
  pomoRender(); homeUpd("pomo"); homeStrip();
  if (d.cowork) cwSet(d.cowork);
}
// faixa do Início: Foco rodando ou pausado e o widget "pomo" fora do layout (com o widget na tela não duplica)
const pmHeld = (d) => (d?.focus?.on ? `Modo foco: ${d.focus.held} ${d.focus.held === 1 ? "notificação segurada" : "notificações seguradas"}` : "");
// ---------------------------------------------------------------- Ruído (Rádio › Ruído; toca no PC; ajuste do foco em Tarefas › Foco)
// ---------------------------------------------------------------- Trabalhando junto (cowork.py; Lume ao lado do timer, só dados reais do PC)
const CW_L = { r: "Rendeu", t: "Travei", d: "Me distraí" };
const cw = { d: null, seen: 0, hint: false };
function cwSet(d) {
  if (!d || typeof d !== "object") return;
  cw.d = d;
  if (d.ask && d.ask.id !== cw.seen) { cw.seen = d.ask.id; cw.hint = false; cwBalloon(d.ask); }
  cwRender();
}
function cwBalloon(a) {   // o balão só aparece se o Lume está acordado e a tela Foco não está aberta (lá a linha já tem os botões)
  const pomoOpen = $("pomo")?.offsetParent;
  if (pomoOpen || !(lumeOn() && !lumeHidden() && !document.hidden)) return;
  lumeSay({ text: a.end ? "Como foi o foco?" : "Como foi?", ms: 15000, choices: ["r", "t", "d"].map((v) => ({ label: CW_L[v], fn: () => cwAnswer(a.id, v) })) });
}
function cwAnswer(id, v) {
  return send("cowork.answer", { id, v }).then((d) => { if (v === "t") cw.hint = true; cwSet(d); }).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); });
}
function cwSum(s) {
  if (!s) return "Foco concluído";
  const w = s.job ? ` no ${s.job}` : s.app ? ` no ${s.app}` : "";
  return s.min > 0 ? `Foco: ${s.min} min${w}` : "Foco concluído";
}
function cwView() {   // {t, ask?, btns?, work?}; null = linha escondida (desligado, sem dado ou sem foco)
  const d = cw.d, p = pm.d;
  if (!d || !d.on || !p) return null;
  if (cw.hint) return { t: "Quer só abrir o arquivo?", btns: [["hint", "Beleza"], ["hint", "Agora não"]] };
  if (p.phase === "focus" && d.live) {
    const l = d.live, m = l.min > 0 ? ` · ${l.min} min` : "";
    const base = l.job ? `Você no ${l.job}${m}` : l.app ? `${l.app}${m}` : l.min > 0 ? `Foco · ${l.min} min` : "Trabalhando junto";
    return { t: d.ask ? "Como foi?" : l.running ? base : "Foco pausado", ask: d.ask, work: l.running && !d.ask };
  }
  if (p.phase !== "focus" && d.summary) {
    const a = d.summary.answer ? ` · ${CW_L[d.summary.answer]}` : "";
    return { t: d.ask ? `${cwSum(d.summary)} · Como foi?` : cwSum(d.summary) + a, ask: d.ask };
  }
  return null;
}
function cwRender() {
  const el = $("pm-cw"); if (!el) return;
  const v = cwView(), a = v?.ask;
  let h = "";
  if (v) {
    let lm = ""; try { lm = lumeSvg(LU.skin, "cw-lm-s").replace('data-st="happy"', 'data-st="focus"'); } catch { /* Lume ainda não montou */ }
    const b = a ? ["r", "t", "d"].map((x) => `<button class="btn" data-cw="${x}" data-id="${a.id}">${CW_L[x]}</button>`).join("") : (v.btns || []).map(([k, l]) => `<button class="btn" data-cw="${k}">${l}</button>`).join("");
    h = `<span class="cw-lm" aria-hidden="true">${lm}</span><span class="cw-t" role="status">${esc(v.t)}</span>${b ? `<div class="cw-b">${b}</div>` : ""}`;
  }
  const k = h + "|" + (v?.work ? 1 : 0);
  if (el._h !== k) { el._h = k; el.innerHTML = h; el.classList.toggle("work", !!v?.work); }
  el.classList.toggle("hidden", !v);
}
const NZ_NAMES = { white: "Branco", pink: "Rosa", brown: "Marrom" };
const nz = { d: null, volT: 0, sig: "" };
function nzSet(d) {
  if (!d || !d.cfg) return;
  const cfgSig = JSON.stringify([d.cfg.focus_on, d.cfg.kind]);
  nz.d = d;
  nzRender(); nzChips();
  if (cfgSig !== nz.sig) { nz.sig = cfgSig; if (pm.cfg && pm.mode === "foco" && pm.d) pomoRender(); }   // o ajuste do foco mostra o tipo só quando está ligado
}
function nzCall(a, p) { return send(a, p).then(nzSet).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); }); }
function nzChipHtml(d, strip) {   // strip = faixa do Pomodoro: botão curto (a coluna deitada tem 60 px; o texto some por @container)
  if (!d) return "";
  if (d.on) return `<span class="nz-t">${esc(d.name)}</span><button class="btn sm" data-nzact="stop" aria-label="Parar o ${esc(d.name)}">${strip ? "Parar ruído" : "Parar"}</button>`;
  if (d.blocked) return `<span class="nz-t">Ruído não ligou: há mídia tocando</span><button class="btn sm" data-nzact="force"${strip ? ' aria-label="Ruído não ligou: há mídia tocando. Ligar mesmo assim"' : ""}>${strip ? "Ligar ruído" : "Ligar mesmo assim"}</button>`;
  return "";
}
function nzChips() {   // chips no Tocando, na faixa do Pomodoro e na tela Foco: só aparecem tocando (ou bloqueado por mídia)
  for (const id of ["nz-chip", "pms-nz", "pm-nz"]) { const el = $(id); if (!el) continue; const h = nzChipHtml(nz.d, id === "pms-nz"); if (el._h !== h) { el._h = h; el.innerHTML = h; } el.classList.toggle("hidden", !h); }
}
function nzRender() {
  if (!$("t-noise")) return;
  const d = nz.d, c = d?.cfg;
  const t = $("nz-name");
  if (!d) { setText(t, "Ruído indisponível"); setText($("nz-sub"), "Conectando ao PC…"); $("nz-go").disabled = true; return; }
  $("nz-go").disabled = false;
  setText(t, d.on ? d.name : "Ruído desligado");
  setText($("nz-sub"), d.on ? (d.by === "auto" ? "Ligado pelo foco · para na pausa" : "Tocando no PC") : d.blocked ? "Não ligou: há mídia tocando" : "Gerado no PC, sem internet");
  $("nz-go").setAttribute("aria-label", d.on ? "Parar o ruído" : "Ligar o ruído");
  $("nz-go").classList.toggle("on", d.on);
  $("nz-ico").setAttribute("d", d.on ? "M6 6h12v12H6z" : "M8 5v14l11-7z");
  $("nz-warn").classList.toggle("hidden", !d.blocked);
  for (const b of $("nz-kinds").children) { const on = b.dataset.nzk === c.kind; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }
  if (performance.now() - nz.volT > 700) { $("nz-vol").value = c.volume; setText($("nz-val"), c.volume); }
}
$("nz-go").onclick = () => { buzz(8); if (!nz.d) return; nzCall(nz.d.on ? "noise.stop" : "noise.start", {}); };
$("nz-kinds").onclick = (e) => { const b = e.target.closest("[data-nzk]"); if (!b || !nz.d) return; buzz(8); nzCall("noise.set", { kind: b.dataset.nzk }); };
let nzVolH = 0;
$("nz-vol").oninput = (e) => {
  const v = +e.target.value; nz.volT = performance.now(); setText($("nz-val"), v);
  clearTimeout(nzVolH); nzVolH = setTimeout(() => nzCall("noise.set", { volume: v }), 120);
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-nzact]"); if (!b) return;
  e.stopPropagation(); buzz(8);
  nzCall(b.dataset.nzact === "force" ? "noise.force" : "noise.stop", {});
}, true);

function homeStrip() {
  const el = $("home-pm"), d = pm.d;
  const on = !!d && d.phase !== "idle" && vis("inicio") && !homeList.some((w) => w.id === "pomo");
  el.classList.toggle("hidden", !on); if (!on) return;
  setText($("pms-ph"), PM_PH[d.phase] + (pmHeld(d) ? " · " + pmHeld(d) : "")); setText($("pms-t"), pmClock(pmRem())); setText($("pms-b"), pmBtn(d));
}
$("home-pm").addEventListener("click", (e) => {
  buzz(8);
  if (e.target.closest("[data-nzact]")) return;
  if (e.target.closest("#pms-b")) return pomoToggle();
  pm.mode = "foco"; store.set("tkmode", "foco"); pomoShowMode(); showView("tasks");
});
$("home-pm").addEventListener("keydown", (e) => { if (e.target.id === "home-pm" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); $("home-pm").click(); } });
function pomoCall(a, p) { return send(a, p).then(pomoSet).catch((e) => { if (e.message !== "offline") toast(e.message, "bad"); }); }
function pomoToggle() { const d = pm.d; if (!d) return; pomoCall(d.running ? "pomo.pause" : "pomo.start", d.running ? {} : { task_id: pm.sel || null }); }
function pomoDone(m) {
  const msg = m.finished === "focus" ? `Foco concluído! ${m.next === "long" ? "Pausa longa" : "Pausa"} de ${m.next_min} min` : "Pausa acabou, bora focar";
  try { if (m.finished === "focus") lumeFocusDone(); } catch {}
  toast(msg, "ok");   // o toast "ok" já toca o som curto (se os sons estiverem ligados)
  if (prefs.vib && navigator.vibrate) try { navigator.vibrate([60, 40, 60]); } catch {}
}
// arco e tempo: 1×/s e só com a tela visível (sem animação: o arco salta de segundo em segundo)
function pomoTick() {
  const root = $("pomo"), d = pm.d; if (!root || !d || pm.mode !== "foco") return;
  const rem = pmRem(), pct = d.total_s ? 1 - rem / d.total_s : 0;
  setText(hk(root, "time"), pmClock(rem));
  const arc = hk(root, "arc"); if (arc) arc.style.strokeDashoffset = (PM_C * (1 - Math.max(0, Math.min(1, pct)))).toFixed(1);
}
function pomoTaskOpts() {
  const sel = $("pm-task"); if (!sel || !tasksData) return;   // sem a lista ainda: não apaga a tarefa escolhida
  const pend = (tasksData?.items || []).filter((t) => !t.done);
  if (pm.sel && !pend.some((t) => t.id === pm.sel)) pm.sel = null;
  const sig = pend.map((t) => t.id + t.text).join("|") + "#" + (pm.sel || "");
  if (sig === pm.sig) return;
  pm.sig = sig;
  sel.innerHTML = '<option value="">Sem tarefa</option>' + pend.map((t) => `<option value="${t.id}">${esc(t.text)}</option>`).join("");
  sel.value = pm.sel || "";
}
function pomoRender() {
  const root = $("pomo"); if (!root) return;
  const d = pm.d;
  if (!d) { root.innerHTML = '<div class="tk-empty">Conectando ao PC…</div>'; return; }
  root._k = null;   // cache do hk(): o HTML foi refeito
  const c = d.config, n = c.long_every, filled = d.phase === "long" ? n : d.cycle, cur = d.phase === "focus" ? d.cycle : -1;
  const dots = Array.from({ length: n }, (_, i) => `<i class="${i < filled ? "on" : ""}${i === cur ? " cur" : ""}"></i>`).join("");
  const stp = (k, lab, v, lo, hi, step, unit) => `<div class="pm-set"><span>${lab}</span><div class="pm-step">
    <button data-pm="step" data-k="${k}" data-d="${-step}" aria-label="Diminuir: ${lab}"${v <= lo ? " disabled" : ""}>−</button><output>${v}${unit}</output>
    <button data-pm="step" data-k="${k}" data-d="${step}" aria-label="Aumentar: ${lab}"${v >= hi ? " disabled" : ""}>+</button></div></div>`;
  const cfg = pm.cfg ? `<div class="tk-grp">${stp("focus_min", "Foco", c.focus_min, 5, 90, 5, " min")}${stp("short_min", "Pausa curta", c.short_min, 1, 60, 1, " min")}
    ${stp("long_min", "Pausa longa", c.long_min, 1, 60, 1, " min")}${stp("long_every", "Pausa longa a cada", c.long_every, 2, 8, 1, " focos")}
    <div class="pm-set"><span>Começar a próxima fase sozinho</span><button class="switch${c.auto_next ? " on" : ""}" data-pm="auto" role="switch" aria-checked="${c.auto_next}" aria-label="Começar a próxima fase sozinho"></button></div>
    <div class="pm-set"><span>Modo foco (segura as notificações do PC)</span><button class="switch${c.focus_mode ? " on" : ""}" data-pm="fmode" role="switch" aria-checked="${!!c.focus_mode}" aria-label="Modo foco"></button></div>
    ${c.cowork === undefined ? "" : `<div class="pm-set"><span>Trabalhando junto (o Lume acompanha o foco)</span><button class="switch${c.cowork ? " on" : ""}" data-pm="cowork" role="switch" aria-checked="${!!c.cowork}" aria-label="Trabalhando junto"></button></div>
    ${c.cowork ? `<div class="pm-set"><label for="pm-cwk">Check-in "Como foi?"</label><select id="pm-cwk" class="pm-sel"><option value="0"${c.checkin_min ? "" : " selected"}>No fim de cada foco</option><option value="15"${c.checkin_min === 15 ? " selected" : ""}>A cada 15 min</option></select></div>` : ""}`}
    <div class="pm-set"><span>Ligar ruído no modo foco</span><button class="switch${nz.d?.cfg?.focus_on ? " on" : ""}" data-pm="nzfocus" role="switch" aria-checked="${!!nz.d?.cfg?.focus_on}" aria-label="Ligar ruído no modo foco"${nz.d ? "" : " disabled"}></button></div>
    ${nz.d?.cfg?.focus_on ? `<div class="pm-set"><label for="pm-nzk">Tipo de ruído no foco</label><select id="pm-nzk" class="pm-sel">${["white", "pink", "brown"].map((k) => `<option value="${k}"${nz.d.cfg.kind === k ? " selected" : ""}>${NZ_NAMES[k]}</option>`).join("")}</select></div>` : ""}</div>` : "";
  root.innerHTML = `<div class="pm-side">
      <div class="pm-ring${d.phase === "focus" || d.phase === "idle" ? "" : " brk"}"><svg viewBox="0 0 100 100" role="img" aria-label="Progresso da fase"><circle cx="50" cy="50" r="${PM_R}" class="hring-t"/>
        <circle cx="50" cy="50" r="${PM_R}" class="hring-f" data-k="arc" style="stroke-dasharray:${PM_C.toFixed(1)};stroke-dashoffset:${PM_C.toFixed(1)}" transform="rotate(-90 50 50)"/></svg>
        <div class="pm-c"><div class="pm-time" data-k="time" role="timer"></div><div class="pm-ph">${PM_PH[d.phase]}</div></div></div>
      <div class="pm-dots" role="img" aria-label="${filled} de ${n} focos neste ciclo">${dots}</div></div>
    <div class="pm-main">
      <div class="cw-row hidden" id="pm-cw"></div>
      <div class="pm-btns"><button class="btn primary pm-go" data-pm="go">${pmBtn(d)}</button>
        <button class="btn" data-pm="skip">Pular</button><button class="btn" data-pm="reset">Zerar</button></div>
      <div class="nz-chip hidden" id="pm-nz"></div>
      <label class="pm-task">Focando em<select id="pm-task"></select></label>
      ${pmHeld(d) ? `<div class="pm-today" id="pm-held">${pmHeld(d)}</div>` : ""}
      <div class="pm-today">Hoje: <b>${d.today}</b> pomodoro${d.today === 1 ? "" : "s"} · semana: <b>${d.week}</b></div>
      <button class="pm-cfgb" data-pm="cfg" aria-expanded="${pm.cfg}">${pm.cfg ? "Fechar ajustes" : "Ajustes do Pomodoro"}</button>${cfg}</div>`;
  pm.sig = null; pomoTaskOpts(); pomoTick(); nzChips(); cwRender();
}
$("pomo").addEventListener("click", (e) => {
  const cb = e.target.closest("[data-cw]");
  if (cb && !cb.disabled) { buzz(8); if (cb.dataset.cw === "hint") { cw.hint = false; return cwRender(); } cb.disabled = true; return cwAnswer(+cb.dataset.id, cb.dataset.cw); }
  const b = e.target.closest("[data-pm]"); if (!b || b.disabled || !pm.d) return;
  buzz(8);
  switch (b.dataset.pm) {
    case "go": return pomoToggle();
    case "skip": return pomoCall("pomo.skip");
    case "reset": return pomoCall("pomo.reset");
    case "cfg": pm.cfg = !pm.cfg; return pomoRender();
    case "auto": return pomoCall("pomo.config", { auto_next: !pm.d.config.auto_next });
    case "fmode": return pomoCall("pomo.config", { focus_mode: !pm.d.config.focus_mode });
    case "cowork": return pomoCall("pomo.config", { cowork: !pm.d.config.cowork });
    case "nzfocus": return nzCall("noise.set", { focus_on: !nz.d?.cfg?.focus_on });
    case "step": return pomoCall("pomo.config", { [b.dataset.k]: pm.d.config[b.dataset.k] + +b.dataset.d });
  }
});
$("pomo").addEventListener("change", (e) => {
  if (e.target.id === "pm-cwk") return pomoCall("pomo.config", { checkin_min: +e.target.value });
  if (e.target.id === "pm-nzk") return nzCall("noise.set", { kind: e.target.value });
  if (e.target.id !== "pm-task") return;
  pm.sel = e.target.value || null; pm.sig = null;
  if (pm.d?.running) pomoCall("pomo.start", { task_id: pm.sel });   // rodando: só troca a tarefa
});
function pomoShowMode() {
  $("tk").classList.toggle("hidden", pm.mode === "foco"); $("pomo").classList.toggle("hidden", pm.mode !== "foco");
  trRender();
  for (const b of $("tk-seg").children) { const on = b.dataset.tkm === pm.mode; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
  if (pm.mode === "foco") pomoRender();
}
$("tk-seg").onclick = (e) => { const b = e.target.closest("[data-tkm]"); if (!b) return; buzz(8); pm.mode = b.dataset.tkm; store.set("tkmode", pm.mode); pomoShowMode(); };
pomoShowMode();
setInterval(() => { if (pm.mode === "foco" && vis("tasks") && !document.hidden) pomoTick(); }, 1000);


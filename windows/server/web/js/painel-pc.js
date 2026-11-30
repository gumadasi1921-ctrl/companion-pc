(() => {
  "use strict";
  if (!window.PCC_PANEL) return;
  const $p = (id) => document.getElementById(id);
  // ---- credencial: vem da URL (#panel=...), vai para sessionStorage (só desta janela) e some da barra de endereço
  let TOK = "";
  try {
    const m = location.hash.match(/[#&]panel=([^&]+)/);
    if (m) { TOK = decodeURIComponent(m[1]); try { sessionStorage.setItem("pcc.panel", TOK); } catch {} history.replaceState(null, "", location.pathname + location.search); }
    else { try { TOK = sessionStorage.getItem("pcc.panel") || ""; } catch {} }
  } catch {}
  // visual: sempre o Moderno (o painel não existe no Fallout), com o modo e o destaque escolhidos no celular/PC
  try { const pr = window.pccTheme.prefs; window.pccTheme.apply({ theme: "modern", variant: pr.variant, mode: pr.mode, accent: pr.accent }); } catch {}
  document.title = "Companion PC — Painel";
  $p("panel").hidden = false;

  // ---- helpers
  const h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (typeof v === "boolean" && k.startsWith("aria-")) { e.setAttribute(k, String(v)); continue; }   // aria-checked=true virava "" e o CSS [aria-checked="true"] nunca pegava
      if (v == null || v === false) continue;
      if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "value") e.value = v; else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(2)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : String(c)); }
    return e;
  };
  const IC = {
    status: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
    tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8M13 12h8M13 18h8"/>',
    work: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    settings: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    circle: '<circle cx="12" cy="12" r="10"/>', check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  };
  const ic = (n, cls = "pn-ic") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); s.setAttribute("aria-hidden", "true"); s.innerHTML = IC[n]; return s; };
  const fmtDur = (s) => { s = Math.floor(s || 0); if (s < 60) return s ? s + "s" : "0"; const hh = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return hh ? hh + "h" + String(m).padStart(2, "0") : m + " min"; };
  const dm = (s) => s.slice(8, 10) + "/" + s.slice(5, 7);
  const APPC = { Photoshop: "#31A8FF", Illustrator: "#FF9A00", Premiere: "#9999FF", "After Effects": "#CF96FD", CapCut: "#14C3B5" };
  const pnIcons = {};   // app -> id do ícone (vem junto com work_get/work_week/work_month)
  const appTag = (a) => {
    const ic = h("i", { class: "gic" });
    if (pnIcons[a]) setAppIcon(ic, pnIcons[a]);
    return h("span", { class: "pn-app" }, ic, h("i", { style: "background:" + (APPC[a] || "var(--text-3)") }), a);
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // ---- toast (com "Desfazer" no lugar de confirmação)
  let toastT = 0;
  function toast(msg, opt = {}) {
    const t = $p("pn-toast"); t.replaceChildren(h("span", {}, msg));
    t.className = "pn-toast" + (opt.bad ? " bad" : "");
    if (opt.undo) t.append(h("button", { type: "button", onclick: () => { clearTimeout(toastT); t.hidden = true; opt.undo(); } }, "Desfazer"));
    if (opt.action) t.append(h("button", { type: "button", onclick: () => { clearTimeout(toastT); t.hidden = true; opt.action.fn(); } }, opt.action.label));
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, opt.undo || opt.action ? 7000 : 4000);
  }

  // ---- Pomodoro: o estado vem do servidor (push); aqui só se conta a partir de ends_at
  const PMN = { focus: "Foco", short: "Pausa curta", long: "Pausa longa", idle: "Pronto" };
  const PM = { d: null, off: 0, sel: null, subs: new Set(),
    set(d) { if (!d || !d.config) return; this.d = d; this.off = d.server_now - Date.now() / 1000; if (d.task_id) this.sel = d.task_id; this.subs.forEach((f) => f()); },
    rem() { const d = this.d; return !d ? 0 : d.running ? Math.max(0, d.ends_at - (Date.now() / 1000 + this.off)) : d.remaining_s; } };
  const pmClock = (s) => { s = Math.ceil(s - 0.001); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

  // ---- conexão com o servidor
  let ws = null, seq = 0, ready = false, retry = 0, denied = false;
  const pending = new Map();
  const banner = (msg) => { const b = $p("pn-banner"); b.hidden = !msg; b.textContent = msg || ""; };
  function connectPanel() {
    if (!TOK) { denied = true; banner("Painel sem autorização. Abra pelo ícone da bandeja do Companion PC (Abrir painel)."); return; }
    let sock;
    try { sock = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host); } catch { setTimeout(connectPanel, 2000); return; }
    ws = sock;
    sock.onopen = () => sock.send(JSON.stringify({ t: "hello", panel: TOK }));
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "panel_ok") { if (m.icon_key) iconKey = m.icon_key; ready = true; retry = 0; banner(""); $p("pn-ver").textContent = "Servidor " + (m.version || ""); onReady(); }
      else if (m.t === "res" && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer); m.ok ? p.ok(m.d) : p.err(new Error(m.e || "Não deu certo.")); }
      else if (m.t === "pomo") PM.set(m.d);
      else if (m.t === "event" && m.kind === "alert" && m.sub === "unident") toast(m.title + ": " + m.body, { action: { label: "Atribuir", fn: () => { go("work"); setTimeout(() => { const e = document.getElementById("pn-gen"); if (e) e.scrollIntoView({ block: "start" }); }, 600); } } });
      else if (m.t === "event" && m.kind === "pomo.done") toast(m.finished === "focus" ? `Foco concluído! ${m.next === "long" ? "Pausa longa" : "Pausa"} de ${m.next_min} min` : "Pausa acabou, bora focar");
    };
    sock.onclose = (ev) => {
      if (ws !== sock) return;
      ready = false; ws = null;
      for (const p of pending.values()) { clearTimeout(p.timer); p.err(new Error("Sem conexão com o servidor.")); }
      pending.clear();
      if (ev.code === 4001) { denied = true; banner("Painel não autorizado. Feche esta janela e abra pelo ícone da bandeja do Companion PC."); return; }
      banner("Sem conexão com o servidor do Companion PC. Tentando de novo…");
      setTimeout(connectPanel, Math.min(5000, 1000 + 500 * retry++));
    };
  }
  function call(op, p = {}, ms = 20000) {
    return new Promise((ok, err) => {
      if (!ws || !ready) { err(new Error("Sem conexão com o servidor.")); return; }
      const id = ++seq, timer = setTimeout(() => { pending.delete(id); err(new Error("O servidor não respondeu.")); }, ms);
      pending.set(id, { ok, err, timer });
      ws.send(JSON.stringify({ t: "pop", id, a: op, p }));
    });
  }
  const fail = (e) => toast(e.message || "Não deu certo.", { bad: true });

  // ---- navegação
  const SECS = [["status", "Status", "status"], ["tasks", "Tarefas", "tasks"], ["work", "Trabalho", "work"], ["phone", "Celular", "phone"], ["settings", "Ajustes", "settings"]];
  let sec = "status", view = null, tickT = 0;
  try { const s = sessionStorage.getItem("pcc.panel.sec"); if (SECS.some((x) => x[0] === s)) sec = s; } catch {}
  const nav = $p("pn-nav");
  SECS.forEach(([id, label, icon]) => nav.append(h("button", { type: "button", "data-sec": id, onclick: () => go(id) }, ic(icon), h("span", {}, label))));
  function go(id) {
    if (view && view.stop) view.stop();
    sec = id; try { sessionStorage.setItem("pcc.panel.sec", id); } catch {}
    nav.querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.sec === id); b.setAttribute("aria-current", b.dataset.sec === id ? "page" : "false"); });
    const main = $p("pn-main"); main.replaceChildren(); main.scrollTop = 0;
    view = VIEWS[id](main); if (ready && view.start) view.start();
  }
  function onReady() { if (!view) go(sec); else if (view.start) view.start(); badge(); }
  async function badge() {
    try {
      const d = await call("tasks_get"), n = d.items.filter((i) => !i.done).length, b = nav.querySelector('[data-sec="tasks"]');
      b.querySelector(".pn-badge")?.remove(); if (n) b.append(h("span", { class: "pn-badge", "aria-label": n + " pendentes" }, n));
    } catch {}
  }
  const poll = (fn, ms) => { clearInterval(tickT); fn(); tickT = setInterval(() => { if (ready && document.visibilityState === "visible") fn(); }, ms); };
  const stopPoll = () => clearInterval(tickT);

  // ====================================================================== Status
  function statusView(main) {
    const dot = h("span", { class: "pn-dot" }), txt = h("b", {}, "…"), game = h("dd", {}, "—"), phone = h("dd", {}, "—"), host = h("dd", {}, "—"), tk = h("dd", {}, "—");
    main.append(h("section", {}, h("h1", {}, "Status"), h("p", { class: "pn-sub" }, "Como está o Companion PC agora."),
      h("div", { class: "pn-card" }, h("div", { class: "pn-row" }, dot, txt)),
      h("div", { class: "pn-h" }, "Detalhes"),
      h("div", { class: "pn-card" }, h("dl", { class: "pn-kv", style: "margin:0" }, h("dt", {}, "Jogo"), game, h("dt", {}, "Celular"), phone, h("dt", {}, "Tarefas"), tk, h("dt", {}, "Este PC"), host))));
    const load = async () => {
      try {
        const s = await call("panel_status"); dot.className = "pn-dot " + s.state; txt.textContent = s.text;
        game.textContent = s.game ? "Jogando: " + s.game : "Nenhum jogo detectado"; host.textContent = s.host + " · v" + s.version;
        phone.textContent = !s.phone.web ? "App do celular desligado (a porta " + s.phone.port + " está em uso?)" : (s.phone.adb ? "Cabo USB conectado" : "Cabo: sem celular") + " · " + (s.phone.wifi ? "Wi-Fi ligado" : "Wi-Fi desativado");
        const t = await call("tasks_get"); tk.textContent = t.total ? (t.total - t.done) + " pendentes de " + t.total : "Nenhuma tarefa";
      } catch {}
    };
    return { start: () => poll(load, 2500), stop: stopPoll };
  }

  // ====================================================================== Tarefas
  function tasksView(main) {
    let data = { items: [], total: 0, done: 0 }, editing = null;
    const input = h("input", { class: "pn-in", type: "text", maxlength: "200", placeholder: "Nova tarefa", "aria-label": "Nova tarefa", autocomplete: "off" });
    const addBtn = h("button", { class: "pn-btn primary", type: "button" }, "Adicionar");
    const prog = h("div", { class: "pn-ring" }), list = h("div"), foot = h("div", { class: "pn-foot" });
    const pcard = h("div", { class: "pn-card pn-pomo" });
    let ptime = null, pbar = null, pTimer = 0;
    main.append(h("section", {}, h("h1", {}, "Tarefas"), h("p", { class: "pn-sub" }, "O celular só marca e desmarca. Aqui você adiciona, edita, ordena e remove."),
      pcard, h("div", { class: "pn-row", style: "margin-bottom:16px" }, input, addBtn), prog, list, foot));
    // cartão do Pomodoro (mesmas ações do celular; o relógio é do servidor)
    const pcall = async (op, p) => { try { PM.set(await call(op, p)); } catch (e) { fail(e); } };
    function ptick() {
      const d = PM.d; if (!d || !ptime) return;
      const r = PM.rem(); ptime.textContent = pmClock(r);
      if (pbar) pbar.firstChild.style.width = (d.total_s ? Math.max(0, Math.min(100, (1 - r / d.total_s) * 100)) : 0) + "%";
    }
    function prender() {
      const d = PM.d;
      if (!d) { ptime = pbar = null; pcard.replaceChildren(h("span", { class: "pn-dim" }, "Pomodoro: conectando…")); return; }
      if (document.activeElement && pcard.contains(document.activeElement) && document.activeElement.tagName === "SELECT") { ptick(); return; }   // não fecha a lista aberta
      const paused = !d.running && d.remaining_s < d.total_s - 0.5, n = d.config.long_every, filled = d.phase === "long" ? n : d.cycle;
      const pend = data.items.filter((i) => !i.done);
      if (PM.sel && data.items.length && !pend.some((i) => i.id === PM.sel)) PM.sel = null;
      const sel = h("select", { class: "pn-in", "aria-label": "Focando em", onchange: () => { PM.sel = sel.value || null; if (PM.d && PM.d.running) pcall("pomo_start", { task_id: PM.sel }); } },
        h("option", { value: "" }, "Sem tarefa"), pend.map((i) => h("option", { value: i.id }, i.text)));
      sel.value = PM.sel || "";
      ptime = h("div", { class: "pn-pm-t", role: "timer" }, pmClock(PM.rem()));
      pbar = h("div", { class: "pn-pm-bar" + (d.phase === "short" || d.phase === "long" ? " brk" : ""), "aria-hidden": "true" }, h("i"));
      pcard.replaceChildren(
        h("div", { class: "pn-pm-top" }, ptime,
          h("div", { class: "pn-pm-info" }, h("b", {}, "Pomodoro · " + PMN[d.phase]),
            h("span", { class: "pn-pm-dots", role: "img", "aria-label": filled + " de " + n + " focos neste ciclo" }, Array.from({ length: n }, (_, i) => h("i", { class: i < filled ? "on" : "" }))),
            h("span", { class: "pn-faint" }, "Hoje: " + d.today + " pomodoro" + (d.today === 1 ? "" : "s")),
            d.focus && d.focus.on ? h("span", { class: "pn-faint" }, "Modo foco: " + d.focus.held + (d.focus.held === 1 ? " notificação segurada" : " notificações seguradas")) : null),
          h("div", { class: "pn-row" },
            h("button", { class: "pn-btn primary", type: "button", onclick: () => pcall(d.running ? "pomo_pause" : "pomo_start", d.running ? {} : { task_id: PM.sel || null }) }, d.running ? "Pausar" : paused ? "Continuar" : "Começar"),
            h("button", { class: "pn-btn", type: "button", onclick: () => pcall("pomo_skip") }, "Pular"),
            h("button", { class: "pn-btn", type: "button", onclick: () => pcall("pomo_reset") }, "Zerar"))),
        pbar, h("label", { class: "pn-faint" }, "Focando em", sel));
      ptick();
    }
    const set = (d) => { data = d; render(); badge(); prender(); };
    const add = async () => {
      const t = input.value; if (!t.trim()) { input.focus(); return; }
      try { set(await call("tasks_add", { text: t })); input.value = ""; } catch (e) { fail(e); }
      input.focus();
    };
    addBtn.onclick = add; input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    const run = async (op, p) => { try { set(await call(op, p)); } catch (e) { fail(e); load(); } };
    const remove = async (it) => {
      const pos = data.items.findIndex((x) => x.id === it.id), snap = { id: it.id, text: it.text, done: it.done, pos };
      try { set(await call("tasks_remove", { id: it.id })); } catch (e) { fail(e); load(); return; }
      toast("Tarefa removida", { undo: () => run("tasks_restore", snap) });
    };
    const clearDone = async () => {
      const snaps = data.items.map((x, i) => ({ id: x.id, text: x.text, done: x.done, pos: i })).filter((x) => x.done);
      if (!snaps.length) return;
      try { set(await call("tasks_clear_done")); } catch (e) { fail(e); load(); return; }
      toast(snaps.length === 1 ? "1 tarefa feita foi limpa" : snaps.length + " tarefas feitas foram limpas", {
        undo: async () => { try { for (const s of snaps) set(await call("tasks_restore", s)); } catch (e) { fail(e); load(); } } });
    };
    const saveEdit = async (it, val) => {
      editing = null;
      if (val.trim() && val.trim() !== it.text) { try { set(await call("tasks_edit", { id: it.id, text: val })); } catch (e) { fail(e); render(); } } else render();
    };
    function render() {
      const items = data.items, total = items.length, done = items.filter((i) => i.done).length, pend = total - done;
      prog.replaceChildren(h("div", { class: "pn-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": done }, h("i", { style: "width:" + (total ? done / total * 100 : 0) + "%" })),
        h("span", { class: "pn-dim" }, !total ? "Sem tarefas" : pend ? (pend === 1 ? "Falta 1" : "Faltam " + pend) : "Tudo feito!"));
      list.replaceChildren(!total ? h("div", { class: "pn-list" }, h("div", { class: "pn-empty" }, "Nenhuma tarefa. Escreva acima e aperte Enter.")) :
        h("div", { class: "pn-list" }, items.map((it, i) => {
          const canUp = i > 0 && items[i - 1].done === it.done, canDown = i < total - 1 && items[i + 1].done === it.done;
          let body;
          if (editing === it.id) {
            body = h("input", { class: "pn-in", type: "text", maxlength: "200", value: it.text, "aria-label": "Editar tarefa" });
            body.onkeydown = (e) => { if (e.key === "Enter") saveEdit(it, body.value); else if (e.key === "Escape") { editing = null; render(); } };
            body.onblur = () => { if (editing === it.id) saveEdit(it, body.value); };
            setTimeout(() => { body.focus(); body.select(); }, 0);
          } else body = h("div", { class: "pn-txt", ondblclick: () => { editing = it.id; render(); } }, it.text);
          return h("div", { class: "pn-li" + (it.done ? " done" : "") },
            h("button", { class: "pn-chk" + (it.done ? " on" : ""), type: "button", role: "checkbox", "aria-checked": it.done, "aria-label": (it.done ? "Desmarcar: " : "Marcar como feita: ") + it.text, onclick: () => run("tasks_toggle", { id: it.id }) }, ic(it.done ? "check" : "circle", "")),
            body,
            h("button", { class: "pn-btn sq", type: "button", title: "Editar", "aria-label": "Editar", onclick: () => { editing = it.id; render(); } }, ic("edit")),
            h("button", { class: "pn-btn sq", type: "button", title: "Subir", "aria-label": "Subir", disabled: !canUp, onclick: () => run("tasks_move", { id: it.id, delta: -1 }) }, ic("up")),
            h("button", { class: "pn-btn sq", type: "button", title: "Descer", "aria-label": "Descer", disabled: !canDown, onclick: () => run("tasks_move", { id: it.id, delta: 1 }) }, ic("down")),
            h("button", { class: "pn-btn sq danger", type: "button", title: "Remover", "aria-label": "Remover", onclick: () => remove(it) }, ic("trash")));
        })));
      foot.replaceChildren(h("button", { class: "pn-btn" + (done ? " danger" : ""), type: "button", disabled: !done, onclick: clearDone }, "Limpar feitas (" + done + ")"),
        h("span", { class: "pn-faint" }, "Remover e limpar podem ser desfeitos."));
    }
    const load = async () => { try { set(await call("tasks_get")); } catch (e) { fail(e); } };
    render(); prender();
    return {
      start: () => { load(); input.focus(); PM.subs.add(prender); clearInterval(pTimer); pTimer = setInterval(() => { if (document.visibilityState === "visible") ptick(); }, 1000); prender(); },
      stop() { PM.subs.delete(prender); clearInterval(pTimer); },
    };
  }

  // ====================================================================== Trabalho
  function workView(main) {
    let data = null, week = null, off = 0, selRoot = null, rules = null;
    const sel = new Map();   // "app\0arquivo" -> item de "Não identificado" marcado
    const roots = h("div"), idx = h("p", { class: "pn-faint" }), now = h("div", { class: "pn-card" }), rep = h("div"), tree = h("div"),
      rulesBox = h("div"), histBox = h("div"), linksBox = h("div"), mlinksBox = h("div"), bar = h("div", { class: "pn-selbar", hidden: true }), idleBox = h("details", { class: "pn-d" }), genBox = h("div", { id: "pn-gen" });
    main.append(h("section", {}, h("h1", {}, "Trabalho"), h("p", { class: "pn-sub" }, "Cliente e job saem dos nomes das pastas: Cliente\\Job\\arquivo."),
      h("div", { class: "pn-h" }, "Pastas de clientes"), roots, idx, h("div", { class: "pn-h" }, "Agora"), now, genBox, idleBox,
      h("div", { class: "pn-h" }, "Relatório"), rep, tree, h("div", { class: "pn-h" }, "Histórico"), histBox, h("div", { class: "pn-h" }, "Cards do Trello"), linksBox, h("div", { class: "pn-h" }, "Itens do monday"), mlinksBox, rulesBox, bar));
    // ---- Tempo por card do Trello: liga um cliente/job a um dos meus cards; o tempo vem do histórico (hoje, semana, total)
    let links = [], tcards = null, tstat = null, mlinks = [], mitems = null, mstat = null, nolinks = [];
    const loadLinks = async () => {
      try { [links, tcards, mlinks, mitems, nolinks] = await Promise.all([call("work_links_get"), call("trello_cards"), call("work_mlinks_get"), call("monday_items"), call("work_nolink_get")]); tstat = tcards.status; tcards = tcards.cards; mstat = mitems.status; mitems = mitems.items; renderLinks(); renderMLinks(); } catch (e) { fail(e); }
    };
    // o que muda entre ligar a um card do Trello e a um item do monday
    const KT = { title: "Ligar ao card do Trello", noun: "Card", what: "card", list: () => tcards, id: "short", sub: (c) => [c.board, c.list], key: "card", set: "work_link_set", del: "work_link_delete", res: "work_link_restore", links: () => links };
    const KM = { title: "Ligar ao item do monday", noun: "Item", what: "item", list: () => mitems, id: "id", sub: (c) => [c.board, c.cat === "approved" ? "Aprovar" : "Em execução"], key: "item", set: "work_mlink_set", del: "work_mlink_delete", res: "work_mlink_restore", links: () => mlinks };
    const unlinkM = async (l) => {
      try {
        const r = await call("work_mlink_delete", { id: l.id }); await loadLinks();
        toast("Ligação desfeita. O tempo continua no histórico.", { undo: async () => { try { await call("work_mlink_restore", { entries: r.removed }); await loadLinks(); } catch (e) { fail(e); } } });
      } catch (e) { fail(e); }
    };
    function renderMLinks() {
      const name = (l) => (mitems && (mitems.find((c) => c.id === l.item) || {}).name) || l.item_name || l.item;
      const times = (l) => "hoje " + fmtDur(l.today_s) + " · semana " + fmtDur(l.week_s) + " · total " + fmtDur(l.total_s);
      const on = mstat && mstat.on && mstat.state !== "off";
      mlinksBox.replaceChildren(h("div", { class: "pn-list" }, mlinks.length ? mlinks.map((l) => h("div", { class: "pn-li" },
        h("div", { class: "pn-txt", style: "cursor:default" }, h("div", {}, name(l)), h("div", { class: "pn-faint" }, l.client + " › " + l.job + " · " + times(l))),
        h("button", { class: "pn-btn", type: "button", "aria-label": "Desligar " + name(l), onclick: () => unlinkM(l) }, "Desligar")))
        : h("div", { class: "pn-empty" }, on ? "Nenhum cliente/job ligado a um item." : "Ligue o monday em Ajustes para poder ligar itens.")),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", disabled: !on || !(mitems && mitems.length), onclick: () => openLink(KM) }, "Ligar ao item do monday…"),
          mstat && mstat.state === "bad_cred" ? h("span", { class: "pn-warn" }, "Token do monday inválido") : null));
    }
    const unlink = async (l) => {
      try {
        const r = await call("work_link_delete", { id: l.id }); await loadLinks();
        toast("Ligação desfeita. O tempo continua no histórico.", { undo: async () => { try { await call("work_link_restore", { entries: r.removed }); await loadLinks(); } catch (e) { fail(e); } } });
      } catch (e) { fail(e); }
    };
    // "Nenhum" respondido ao Lume: o job nunca mais recebe a pergunta do card até você pedir aqui
    const askAgain = async (x) => { try { await call("work_nolink_delete", { id: x.id }); await loadLinks(); toast("O Lume volta a perguntar neste job."); } catch (e) { fail(e); } };
    const nolinkBox = () => nolinks.length ? h("div", { style: "margin-top:8px" }, h("div", { class: "pn-faint" }, "Jobs sem pergunta do Lume (você respondeu “Nenhum”):"),
      nolinks.map((x) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt", style: "cursor:default" }, h("div", {}, x.client + " › " + x.job)),
        h("button", { class: "pn-btn", type: "button", "aria-label": "Perguntar de novo em " + x.client + " › " + x.job, onclick: () => askAgain(x) }, "Perguntar de novo")))) : null;
    // Sugestões pelo nome "CLIENTE - JOB": só quando cliente E job existem no Trabalho (igualdade sem maiúsculas/acentos); ligar é sempre um clique seu
    const sugLinked = (c) => links.some((l) => l.card === c.short || (l.client.toLowerCase() === (c.client || "").toLowerCase() && l.job.toLowerCase() === (c.job || "").toLowerCase()));
    const linkSug = async (c) => { try { await call("work_link_set", { client: c.client, job: c.job, card: c.short }); await loadLinks(); toast("Ligado: " + c.client + " › " + c.job); } catch (e) { fail(e); } };
    function suggestBox(on) {
      const sug = on && tcards ? tcards.filter((c) => c.client && c.job && !sugLinked(c)) : [];
      const noCl = on && tcards ? tcards.filter((c) => !c.client).length : 0;
      if (!sug.length && !noCl) return null;
      return h("div", { style: "margin-top:8px" }, sug.length ? h("div", { class: "pn-faint" }, "Sugeridos pelo nome (CLIENTE - JOB):") : null,
        sug.slice(0, 8).map((c) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt", style: "cursor:default" }, h("div", {}, c.name), h("div", { class: "pn-faint" }, c.client + " › " + c.job)),
          h("button", { class: "pn-btn", type: "button", "aria-label": "Ligar " + c.name, onclick: () => linkSug(c) }, "Ligar"))),
        sug.length > 8 ? h("div", { class: "pn-faint" }, "+" + (sug.length - 8) + " sugestões") : null,
        noCl ? h("div", { class: "pn-faint" }, noCl + (noCl === 1 ? " card sem cliente reconhecido" : " cards sem cliente reconhecido") + " (nome sem “ - ” ou cliente que não existe no Trabalho)") : null);
    }
    function renderLinks() {
      const name = (l) => (tcards && (tcards.find((c) => c.short === l.card) || {}).name) || l.card_name || l.card;
      const times = (l) => "hoje " + fmtDur(l.today_s) + " · semana " + fmtDur(l.week_s) + " · total " + fmtDur(l.total_s);
      const on = tstat && tstat.on && tstat.state !== "off";
      linksBox.replaceChildren(h("div", { class: "pn-list" }, links.length ? links.map((l) => h("div", { class: "pn-li" },
        h("div", { class: "pn-txt", style: "cursor:default" }, h("div", {}, name(l)), h("div", { class: "pn-faint" }, (l.auto ? "Automática · " : "") + l.client + " › " + l.job + " · " + times(l))),
        h("button", { class: "pn-btn", type: "button", "aria-label": (l.auto ? "Desfazer a ligação automática de " : "Desligar ") + name(l), onclick: () => unlink(l) }, l.auto ? "Desfazer" : "Desligar")))
        : h("div", { class: "pn-empty" }, on ? "Nenhum cliente/job ligado a um card." : "Ligue o Trello em Ajustes para poder ligar cards.")),
        suggestBox(on) || "", nolinkBox() || "",
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", disabled: !on || !(tcards && tcards.length), onclick: () => openLink(KT) }, "Ligar ao card do Trello…"),
          tstat && tstat.state === "bad_cred" ? h("span", { class: "pn-warn" }, "Credencial do Trello inválida") : null));
    }
    async function openLink(K) {
      let cat;
      try { const r = await call("work_rules_get"); cat = r.catalog; } catch (e) { fail(e); return; }
      const NONE = "\u0001sem", clients = Object.keys(cat);
      if (!clients.length) { toast("Ainda não há clientes para ligar.", { bad: true }); return; }
      let pick = null;
      const cSel = h("select", { class: "pn-in", id: "lk-client" }, clients.map((c) => h("option", { value: c }, c))), jSel = h("select", { class: "pn-in", id: "lk-job" }),
        q = h("input", { class: "pn-in", type: "search", maxlength: "60", placeholder: "Buscar por nome ou quadro", "aria-label": "Buscar" }),
        box = h("div", { class: "pn-pickl", role: "listbox", "aria-label": "Meus itens" }), err = h("div", { class: "pn-bad", role: "alert" }), note = h("div", { class: "pn-faint" }),
        ok = h("button", { class: "pn-btn primary", type: "button", disabled: true }, "Ligar"), dlg = h("dialog", { class: "pn-dlg", "aria-labelledby": "lk-h" });
      const curJ = () => (jSel.value === NONE ? "" : jSel.value);
      const fillJobs = () => { jSel.replaceChildren(h("option", { value: NONE }, "sem job"), ...(cat[cSel.value] || []).map((j) => h("option", { value: j }, j))); };
      const upd = () => {
        const dup = K.links().filter((l) => l[K.key] === pick || (l.client.toLowerCase() === cSel.value.toLowerCase() && l.job.toLowerCase() === (curJ() || "—").toLowerCase()));
        note.textContent = dup.length ? "Vai trocar a ligação atual: " + dup.map((l) => l.client + " › " + l.job).join(", ") + "." : "";
        ok.disabled = !pick;
      };
      const drawCards = () => {
        const f = q.value.trim().toLowerCase();
        const list = K.list().filter((c) => !f || (c.name + " " + K.sub(c).join(" ")).toLowerCase().includes(f)).slice(0, 80);
        box.replaceChildren(...(list.length ? list.map((c) => h("button", { class: "pn-pk" + (c[K.id] === pick ? " on" : ""), type: "button", role: "option", "aria-selected": c[K.id] === pick,
          onclick: () => { pick = c[K.id]; drawCards(); upd(); } }, h("b", {}, c.name), h("span", { class: "pn-faint" }, K.sub(c).filter(Boolean).join(" › ")))) : [h("div", { class: "pn-empty" }, "Nada encontrado.")]));
      };
      fillJobs(); drawCards();
      cSel.onchange = () => { fillJobs(); upd(); }; jSel.onchange = upd; q.oninput = drawCards;
      ok.onclick = async () => {
        err.textContent = ""; ok.disabled = true;
        try {
          const r = await call(K.set, { client: cSel.value, job: curJ(), [K.key]: pick });
          dlg.close(); dlg.remove(); await loadLinks();
          toast("Ligado: " + r.link.client + " › " + r.link.job, { undo: async () => { try { await call(K.del, { id: r.link.id }); if (r.replaced.length) await call(K.res, { entries: r.replaced }); await loadLinks(); } catch (e) { fail(e); } } });
        } catch (e) { err.textContent = e.message; ok.disabled = false; }
      };
      dlg.append(h("h2", { id: "lk-h" }, K.title), h("div", { class: "pn-faint" }, "Um job tem 1 " + K.what + " e um " + K.what + " tem 1 job. O " + K.what + " mostra o tempo do job no celular e aqui."),
        h("label", { for: "lk-client" }, "Cliente"), cSel, h("label", { for: "lk-job" }, "Job"), jSel, h("label", {}, K.noun), q, box, note, err,
        h("div", { class: "pn-acts" }, h("button", { class: "pn-btn", type: "button", onclick: () => { dlg.close(); dlg.remove(); } }, "Cancelar"), ok));
      dlg.addEventListener("close", () => dlg.remove());
      $p("panel").append(dlg); upd(); dlg.showModal(); q.focus();
    }
    // ---- Histórico mensal: calendário, totais por cliente/job, comparação com o mês anterior, nota do dia, CSV do mês
    let hym = null, hdata = null, hday = null;
    const mName = (ym) => { const [y, m] = ym.split("-"); return new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };
    const mShift = (ym, d) => { const [y, m] = ym.split("-").map(Number), t = new Date(y, m - 1 + d, 1); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0"); };
    const mNow = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0"); };
    const hShort = (s) => (s >= 3600 ? Math.floor(s / 3600) + "h" + (Math.round((s % 3600) / 60) ? String(Math.round((s % 3600) / 60)).padStart(2, "0") : "") : s >= 60 ? Math.round(s / 60) + "m" : "");
    const loadHist = async () => { try { hdata = await call("work_month", { ym: hym || undefined }); Object.assign(pnIcons, hdata.app_icons); hym = hdata.month; if (!hday || !hday.startsWith(hym)) hday = null; renderHist(); } catch (e) { fail(e); } };
    const csvMonth = async () => { try { const r = await call("work_month_csv", { ym: hym || undefined }); const a = h("a", { href: r.url, download: r.name }); document.body.append(a); a.click(); a.remove(); toast("CSV: " + r.name); } catch (e) { fail(e); } };
    const saveNote = async (day, text) => { try { await call("work_note_set", { day, text }); await loadHist(); toast(text.trim() ? "Nota salva." : "Nota apagada."); } catch (e) { fail(e); } };
    function renderHist() {
      const m = hdata; if (!m) return;
      const max = Math.max(3600, ...m.days.map((x) => x.s));
      const lead = new Date(m.start + "T12:00:00").getDay() === 0 ? 6 : new Date(m.start + "T12:00:00").getDay() - 1;
      const cells = [...Array(lead).fill(null), ...m.days];
      const diff = m.prev_total_s ? m.total_s - m.prev_total_s : null;
      const cal = h("div", { class: "pn-cal", role: "grid", "aria-label": "Horas por dia" }, ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((w) => h("div", { class: "pn-cw", "aria-hidden": "true" }, w)),
        cells.map((x) => !x ? h("div", { class: "pn-cd empty" }) : h("button", { class: "pn-cd" + (x.today ? " today" : "") + (x.date === hday ? " sel" : ""), type: "button", style: "--i:" + (x.s ? Math.max(0.12, x.s / max).toFixed(2) : 0),
          title: x.date.slice(8) + "/" + x.date.slice(5, 7) + " · " + (x.s ? fmtDur(x.s) : "sem tempo"), "aria-label": "Dia " + +x.date.slice(8) + ": " + (x.s ? fmtDur(x.s) : "sem tempo") + (x.note ? ", com nota" : ""),
          onclick: () => { hday = x.date === hday ? null : x.date; renderHist(); } }, h("span", { class: "pn-cn" }, String(+x.date.slice(8))), h("b", {}, hShort(x.s)), x.note ? h("i", { class: "nt" }) : null)));
      const dayBox = (() => {
        if (!hday) return null;
        const x = m.days.find((d) => d.date === hday); if (!x) return null;
        const ta = h("textarea", { class: "pn-in pn-note", maxlength: "500", rows: 3, placeholder: "Nota do dia (opcional, até 500 caracteres)", "aria-label": "Nota do dia " + hday.slice(8) + "/" + hday.slice(5, 7) }, x.note || "");
        const cnt = h("span", { class: "pn-faint" }, (x.note || "").length + "/500");
        ta.oninput = () => { cnt.textContent = ta.value.length + "/500"; };
        return h("div", { class: "pn-card", style: "margin-top:10px" }, h("b", {}, hday.slice(8) + "/" + hday.slice(5, 7) + " · " + (x.s ? fmtDur(x.s) : "sem tempo")), ta,
          h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: () => saveNote(hday, ta.value) }, "Salvar nota"),
            x.note ? h("button", { class: "pn-btn", type: "button", onclick: () => saveNote(hday, "") }, "Apagar nota") : null, cnt));
      })();
      const delta = (c, p) => (p > 0 ? h("span", { class: "pn-sm" }, (c >= p ? "+" : "−") + fmtDur(Math.abs(c - p)) + " vs " + mName(m.prev).split(" ")[0]) : null);
      const open = new Set([...histBox.querySelectorAll("details[open]")].map((d) => d.dataset.k));
      histBox.replaceChildren(h("div", { class: "pn-card" }, h("div", { class: "pn-row wrap" },
        h("button", { class: "pn-btn sq", type: "button", "aria-label": "Mês anterior", disabled: m.month <= "2020-01", onclick: () => { hym = mShift(m.month, -1); loadHist(); } }, "‹"),
        h("b", { class: "pn-grow" }, mName(m.month) + " · total " + fmtDur(m.total_s)),
        h("button", { class: "pn-btn sq", type: "button", "aria-label": "Mês seguinte", disabled: m.month >= mNow(), onclick: () => { hym = mShift(m.month, 1); loadHist(); } }, "›"),
        h("button", { class: "pn-btn", type: "button", onclick: csvMonth }, "Exportar CSV do mês")),
        h("p", { class: "pn-faint" }, m.days_worked + " dia" + (m.days_worked === 1 ? "" : "s") + " com trabalho" + (diff == null ? "" : " · " + (diff >= 0 ? "+" : "−") + fmtDur(Math.abs(diff)) + " em relação a " + mName(m.prev))),
        cal, dayBox),
        h("div", { class: "pn-list", style: "margin-top:10px" }, !m.clients.length ? h("div", { class: "pn-empty" }, "Nenhum tempo neste mês") : m.clients.map((c) =>
          h("details", { class: "pn-d", "data-k": c.client, open: open.has(c.client) }, h("summary", { class: c.unidentified ? "pn-warn" : "" }, h("b", {}, c.client), c.s ? delta(c.s, c.prev_s) : null, c.done ? h("span", { class: "pn-t", title: "Cards do Trello em Aprovar neste período" }, "✓ " + c.done + (c.s ? " · " : "")) : null, h("span", { class: "pn-t" }, c.s ? fmtDur(c.s) : "")),
            c.unidentified ? null : c.jobs.map((j) => h("div", { class: "pn-fl" }, h("span", {}, j.job), delta(j.s, j.prev_s), h("span", { class: "pn-t" }, fmtDur(j.s))))))));
    }
    const addRoot = async () => {
      try { const f = await call("pick_folder", {}, 600000); if (f) { data = await call("work_add_root", { folder: f }); render(); loadWeek(); } } catch (e) { fail(e); }
    };
    const rmRoot = async (r) => {
      try { data = await call("work_remove_root", { folder: r }); selRoot = null; render(); loadWeek(); } catch (e) { fail(e); return; }
      toast("Pasta removida da lista. O tempo registrado continua no relatório.", { undo: async () => { try { data = await call("work_add_root", { folder: r }); render(); loadWeek(); } catch (e) { fail(e); } } });
    };
    const csv = async () => { try { const r = await call("work_csv", { offset: off }); const a = h("a", { href: r.url, download: r.name }); document.body.append(a); a.click(); a.remove(); toast("CSV: " + r.name); } catch (e) { fail(e); } };
    function render() {
      if (!data) return;
      roots.replaceChildren(h("div", { class: "pn-list" }, data.roots.length ? data.roots.map((r) => h("div", { class: "pn-li" + (r === selRoot ? " sel" : "") },
        h("div", { class: "pn-txt", style: "cursor:default", onclick: () => { selRoot = r; render(); } }, r),
        h("button", { class: "pn-btn sq danger", type: "button", title: "Remover pasta", "aria-label": "Remover " + r, onclick: () => rmRoot(r) }, ic("trash"))))
        : h("div", { class: "pn-empty" }, "Nenhuma pasta de clientes.")),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: addRoot }, "Adicionar pasta…")));
      const ix = data.index || {};
      idx.textContent = !data.roots.length ? "Sem pasta de clientes, todo o tempo fica como \"Não identificado\"." : "Photoshop: " + (ix.files || 0) + " imagens indexadas pelo nome" + (ix.truncated ? " (limite atingido)" : "");
      const n = data.now || {};
      now.replaceChildren(!n.app ? h("span", { class: "pn-dim" }, "Nenhum programa monitorado em foco.") :
        h("div", {}, h("b", {}, n.counting ? "Contando agora" : "Parado (ninguém mexendo no PC)"), h("div", { class: n.identified ? "" : "pn-warn" }, n.app + " · " + (n.identified ? n.client + " › " + n.job : n.client) + " · " + n.file)),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, "Hoje: " + fmtDur(data.today_s)));
    }
    function renderWeek() {
      const w = week; if (!w) return;
      rep.replaceChildren(h("div", { class: "pn-row wrap" },
        h("button", { class: "pn-btn sq", type: "button", "aria-label": "Semana anterior", onclick: () => { if (off > -104) { off--; loadWeek(); } } }, "‹"),
        h("b", { class: "pn-grow" }, (w.offset === 0 ? "Esta semana  " : "") + dm(w.start) + " a " + dm(w.end) + " · total " + fmtDur(w.total_s)),
        h("button", { class: "pn-btn sq", type: "button", "aria-label": "Semana seguinte", disabled: w.offset >= 0, onclick: () => { if (off < 0) { off++; loadWeek(); } } }, "›"),
        h("button", { class: "pn-btn", type: "button", onclick: csv }, "Exportar CSV")),
        h("p", { class: "pn-faint" }, w.days.map((x) => x.d + " " + fmtDur(x.s)).join("   ")));
      const open = new Set([...tree.querySelectorAll("details[open]")].map((d) => d.dataset.k));
      const noCl = (r) => (r && r.done_other ? h("div", { class: "pn-faint", style: "margin-top:6px" }, "Sem cliente: " + r.done_other + (r.done_other === 1 ? " card concluído" : " cards concluídos") + " no Trello") : null);
      tree.replaceChildren(h("div", { class: "pn-list" }, !w.clients.length ? h("div", { class: "pn-empty" }, "Nenhum tempo nesta semana") : w.clients.map((c) => {
        const files = (fs, cls) => fs.map((f) => h("div", { class: "pn-fl " + cls }, h("span", {}, f.file), appTag(f.app), h("span", { class: "pn-t" }, fmtDur(f.s))));
        const ufiles = (fs) => fs.map((f) => {
          const k = selKey(f), on = sel.has(k);
          return h("div", { class: "pn-fl pn-sel" },
            h("button", { class: "pn-chk" + (on ? " on" : ""), type: "button", role: "checkbox", "aria-checked": on, "aria-label": "Selecionar " + f.file, onclick: () => { on ? sel.delete(k) : sel.set(k, f); renderWeek(); } }, ic(on ? "check" : "circle", "")),
            h("span", { class: "pn-fn pn-warn" }, f.file), appTag(f.app), h("span", { class: "pn-t" }, fmtDur(f.s)),
            h("button", { class: "pn-btn", type: "button", "aria-label": "Atribuir " + f.file, onclick: () => openAssign([f]) }, "Atribuir"));
        });
        const kids = c.unidentified ? c.jobs.flatMap((j) => ufiles(j.files)) :
          c.jobs.map((j) => h("details", { class: "pn-d", "data-k": c.client + "\u0000" + j.job, open: open.has(c.client + "\u0000" + j.job) }, h("summary", {}, h("span", {}, j.job), h("span", { class: "pn-t" }, fmtDur(j.s))), files(j.files, "")));
        return h("details", { class: "pn-d", "data-k": c.client, open: open.has(c.client) }, h("summary", { class: c.unidentified ? "pn-warn" : "" }, h("b", {}, c.client), c.done ? h("span", { class: "pn-t", title: "Cards do Trello em Aprovar neste período" }, "✓ " + c.done + (c.s ? " · " : "")) : null, h("span", { class: "pn-t" }, c.s ? fmtDur(c.s) : "")), kids);
      })), noCl(w));
      drawBar();
    }
    const selKey = (f) => f.app + "\u0000" + f.file;
    function drawBar() {
      const n = sel.size;
      bar.hidden = !n;
      bar.replaceChildren(h("b", { class: "pn-grow" }, n + (n === 1 ? " selecionado" : " selecionados")),
        h("button", { class: "pn-btn primary", type: "button", onclick: () => openAssign([...sel.values()]) }, "Atribuir"),
        h("button", { class: "pn-btn", type: "button", onclick: () => doIgnore([...sel.values()]) }, "Não é trabalho"),
        h("button", { class: "pn-btn", type: "button", onclick: () => { sel.clear(); renderWeek(); } }, "Limpar"));
    }
    const reloadAll = async () => { await loadWeek(); await loadRules(); loadNow(); };   // loadNow também recarrega genBox e idleBox
    async function doIgnore(items) {
      try {
        const r = await call("work_ignore", { items: items.map((f) => ({ file: f.file, app: f.app })), offset: off });
        sel.clear(); await reloadAll();
        toast(items.length === 1 ? "Marcado como não é trabalho." : items.length + " itens marcados como não é trabalho.",
          { undo: async () => { try { await call("work_unignore", { ids: r.ids }); await reloadAll(); } catch (e) { fail(e); } } });
      } catch (e) { fail(e); }
    }
    // ---- diálogo Atribuir
    async function openAssign(items, offs = off) {
      let pv, cat;
      try { [pv, rules] = await Promise.all([call("work_assign_preview", { items: items.map((f) => ({ file: f.file, app: f.app })), offset: offs }), call("work_rules_get")]); cat = rules.catalog; }
      catch (e) { fail(e); return; }
      const NEW = "\u0001novo", NONE = "\u0001sem";
      const allGen = pv.items.every((i) => i.generic), someGen = pv.items.some((i) => i.generic);
      const clients = Object.keys(cat);
      const cSel = h("select", { class: "pn-in", id: "as-client" }, clients.map((c) => h("option", { value: c }, c)), h("option", { value: NEW }, "Novo cliente…")),
        cNew = h("input", { class: "pn-in", type: "text", maxlength: "60", placeholder: "Nome do novo cliente", "aria-label": "Nome do novo cliente", style: "margin-top:8px" }),
        jSel = h("select", { class: "pn-in", id: "as-job" }), jNew = h("input", { class: "pn-in", type: "text", maxlength: "60", placeholder: "Nome do novo job", "aria-label": "Nome do novo job", style: "margin-top:8px" }),
        rem = h("input", { type: "checkbox", id: "as-rem" }), pvBox = h("div", { class: "pn-pv" }), err = h("div", { class: "pn-bad", role: "alert" }),
        ok = h("button", { class: "pn-btn primary", type: "button" }, "Atribuir");
      rem.checked = !allGen; rem.disabled = allGen;
      const dlg = h("dialog", { class: "pn-dlg", "aria-labelledby": "as-h" });
      const cur = () => (cSel.value === NEW ? cNew.value : cSel.value).replace(/\s+/g, " ").trim();
      const curJ = () => (jSel.value === NEW ? jNew.value : jSel.value === NONE ? "" : jSel.value).replace(/\s+/g, " ").trim();
      const fillJobs = () => {
        const js = cSel.value === NEW ? [] : (cat[cSel.value] || []);
        jSel.replaceChildren(h("option", { value: NONE }, "sem job"), ...js.map((j) => h("option", { value: j }, j)), h("option", { value: NEW }, "Novo job…"));
        jNew.hidden = true; cNew.hidden = cSel.value !== NEW;
        if (cSel.value === NEW) { jSel.value = NEW; jNew.hidden = false; }
      };
      const upd = () => {
        jNew.hidden = jSel.value !== NEW;
        let w = 0, t = 0;
        pv.items.forEach((i) => { w += i.week_s; t += rem.checked && !i.generic ? i.total_s : i.week_s; });
        const dest = (cur() || "…") + " › " + (curJ() || "—");
        pvBox.replaceChildren(h("b", {}, fmtDur(w) + " desta semana · " + fmtDur(t) + " no total"), " vão para ", h("b", {}, dest), ".");
        ok.disabled = !cur();
      };
      fillJobs();
      cSel.onchange = () => { fillJobs(); upd(); }; jSel.onchange = upd; rem.onchange = upd; cNew.oninput = upd; jNew.oninput = upd;
      ok.onclick = async () => {
        err.textContent = ""; ok.disabled = true;
        try {
          const r = await call("work_assign", { items: items.map((f) => ({ file: f.file, app: f.app })), client: cur(), job: curJ(), remember: rem.checked && !allGen, offset: offs });
          dlg.close(); dlg.remove(); sel.clear(); await reloadAll();
          toast("Atribuído a " + r.client + " › " + r.job + (r.rules ? " (regra lembrada)" : ""), { undo: async () => { try { await call("work_rule_delete", { ids: r.ids }); await reloadAll(); } catch (e) { fail(e); } } });
        } catch (e) { err.textContent = e.message; ok.disabled = false; }
      };
      dlg.append(h("h2", { id: "as-h" }, "Atribuir a cliente e job"),
        h("div", { class: "pn-faint" }, items.length === 1 ? items[0].file + " · " + items[0].app : items.length + " itens selecionados"),
        h("label", { for: "as-client" }, "Cliente"), cSel, cNew, h("label", { for: "as-job" }, "Job"), jSel, jNew,
        h("label", { class: "pn-ck", for: "as-rem" }, rem, h("span", {}, "Lembrar para este arquivo",
          h("div", { class: "pn-faint" }, allGen ? "Nomes genéricos (sem título, Untitled, CapCut sem projeto) não viram regra: vale só para esta semana."
            : someGen ? "Os nomes genéricos da seleção valem só para esta semana; os outros ficam como regra (nome exato)."
            : "Vale para este nome de arquivo exato, no tempo já contado e no novo. Dá para apagar em “Regras e ignorados”."))),
        pvBox, err, h("div", { class: "pn-acts" }, h("button", { class: "pn-btn", type: "button", onclick: () => { dlg.close(); dlg.remove(); } }, "Cancelar"), ok));
      dlg.addEventListener("close", () => dlg.remove());
      $p("panel").append(dlg); upd(); dlg.showModal(); (clients.length ? cSel : cNew).focus();
    }
    // ---- Regras e ignorados
    async function loadRules() { try { rules = await call("work_rules_get"); renderRules(); } catch (e) { fail(e); } }
    const mondayOff = (from) => off + Math.round((Date.parse(from) - Date.parse(week.start)) / (7 * 864e5));
    function renderRules() {
      const r = rules; if (!r) return;
      const open = rulesBox.querySelector("details") ? rulesBox.querySelector("details").open : false;
      const n = r.rules.length + r.once.length + r.ignored.length;
      const del = async (e) => {
        try { await call("work_rule_delete", { ids: [e.id] }); await reloadAll(); } catch (er) { fail(er); return; }
        toast("Regra apagada: o tempo voltou a “Não identificado”.", { undo: async () => {
          try { await call("work_assign", { items: [{ file: e.file, app: e.app }], client: e.client, job: e.job === "—" ? "" : e.job, remember: e.kind === "rule", offset: e.from && week ? mondayOff(e.from) : 0 }); await reloadAll(); } catch (er) { fail(er); } } });
      };
      const un = async (e) => {
        try { await call("work_unignore", { ids: [e.id] }); await reloadAll(); } catch (er) { fail(er); return; }
        toast("Restaurado: o tempo voltou aos totais.", { undo: async () => { try { await call("work_ignore", { items: [{ file: e.file, app: e.app }], offset: e.from && week ? mondayOff(e.from) : 0 }); await reloadAll(); } catch (er) { fail(er); } } });
      };
      const t = (e) => h("span", { class: "pn-sm" }, "semana " + fmtDur(e.week_s) + " · total " + fmtDur(e.total_s));
      const asg = (e) => h("div", { class: "pn-rl" }, h("span", { class: "pn-fn" }, e.file), appTag(e.app || "—"), h("span", {}, "→ " + e.client + " › " + e.job),
        e.kind === "once" ? h("span", { class: "pn-sm" }, "só " + dm(e.from) + " a " + dm(e.to)) : null, h("span", { class: "pn-grow" }), t(e),
        h("button", { class: "pn-btn sq danger", type: "button", title: "Apagar", "aria-label": "Apagar a regra de " + e.file, onclick: () => del(e) }, ic("trash")));
      const ign = (e) => h("div", { class: "pn-rl" }, h("span", { class: "pn-fn" }, e.file), appTag(e.app || "—"),
        e.from ? h("span", { class: "pn-sm" }, "só " + dm(e.from) + " a " + dm(e.to)) : null, h("span", { class: "pn-grow" }), t(e),
        h("button", { class: "pn-btn", type: "button", "aria-label": "Restaurar " + e.file, onclick: () => un(e) }, "Restaurar"));
      const d = h("details", { class: "pn-d", open }, h("summary", {}, h("b", {}, "Regras e ignorados"), h("span", { class: "pn-t" }, n ? String(n) : "nenhum")),
        r.rules.length || r.once.length ? h("div", { class: "pn-faint", style: "padding:6px 14px" }, "Regras (nome de arquivo exato, sem diferenciar maiúsculas) e atribuições de uma semana") : null,
        r.rules.map(asg), r.once.map(asg),
        r.ignored.length ? h("div", { class: "pn-faint", style: "padding:10px 14px 6px" }, "Ignorados (“Não é trabalho”: fora dos totais e do CSV)") : null, r.ignored.map(ign),
        !n ? h("div", { class: "pn-empty" }, "Nada por aqui. Marque itens de “Não identificado” acima.") : null);
      rulesBox.replaceChildren(h("div", { class: "pn-h" }, "Regras manuais"), h("div", { class: "pn-list" }, d));
    }
    const loadWeek = async () => { try { const w = await call("work_week", { offset: off }); Object.assign(pnIcons, w.app_icons); if (!week || week.offset !== w.offset) sel.clear(); week = w; renderWeek(); } catch (e) { fail(e); } };
    // ---- Ocioso descartado: tempo com o programa em foco que NÃO entrou no total (ninguém mexendo há mais que o limite)
    const loadIdle = async () => {
      try {
        const r = await call("work_idle", { days: 7 });
        const mm = (s) => (s < 60 ? s + " s" : fmtDur(s));
        idleBox.replaceChildren(h("summary", {}, h("b", {}, "Ocioso descartado (7 dias)"), h("span", { class: "pn-t" }, r.n ? mm(r.total_s) + " · " + r.n + (r.n === 1 ? " pausa" : " pausas") : "nada")),
          h("div", { class: "pn-faint", style: "padding:6px 14px" }, "Tempo com o programa em foco sem ninguém mexendo no PC há mais de " + r.limit_min + " min. NÃO entra nos totais: serve para você ajustar o limite (Ajustes). Só conta até " + r.max_min + " min depois do último movimento."),
          r.days.slice().reverse().map((d) => h("div", { class: "pn-fl" }, h("span", {}, dm(d.day) + (d.n ? " · " + d.n + (d.n === 1 ? " pausa" : " pausas") : "")),
            h("span", { class: "pn-faint" }, Object.keys(d.by_app).map((a) => a + " " + mm(d.by_app[a])).join(" · ")), h("span", { class: "pn-t" }, d.s ? mm(d.s) : "—"))));
      } catch {}
    };
    // ---- Arquivos sem nome de hoje ("sem título", Untitled, CapCut sem projeto): tempo de cada um e Atribuir (vale só para a semana atual)
    const loadGen = async () => {
      try {
        const r = await call("work_unident_today");
        const gen = r.files || [];
        genBox.replaceChildren(...(r.total_s ? [h("div", { class: "pn-h" }, "Sem atribuir hoje"), h("div", { class: "pn-list" },
          h("div", { class: "pn-faint", style: "padding:6px 14px" }, fmtDur(r.total_s) + " em “Não identificado”" + (r.generic_s ? ", " + fmtDur(r.generic_s) + " em arquivos sem nome" : "") + ". Atribuir um arquivo sem nome vale para esta semana inteira, só para esse nome; não vira regra."),
          gen.length ? gen.map((f) => h("div", { class: "pn-fl" }, h("span", { class: "pn-fn pn-warn" }, f.file), appTag(f.app), h("span", { class: "pn-t" }, fmtDur(f.s)),
            h("button", { class: "pn-btn", type: "button", "aria-label": "Atribuir " + f.file, onclick: () => openAssign([f], 0) }, "Atribuir"))) : h("div", { class: "pn-empty" }, "Nenhum arquivo sem nome hoje. O resto está na semana, abaixo.")),
          ] : []));
      } catch {}
    };
    const loadNow = async () => { try { data = await call("work_get"); Object.assign(pnIcons, data.app_icons); render(); } catch {} loadIdle(); loadGen(); };
    return { start: () => { loadNow().then(loadWeek).then(loadRules).then(loadHist).then(loadLinks); poll(loadNow, 5000); }, stop: stopPoll };
  }

  // ====================================================================== Celular
  function phoneView(main) {
    const remoteCard = h("div"), qrBox = h("div"), link = h("div", { class: "pn-dim" }), cable = h("div", { class: "pn-dim" }), codeBox = h("div"), newBtn = h("button", { class: "pn-btn primary", type: "button" }, "Novo código");
    main.append(h("section", {}, h("h1", {}, "Celular"), h("p", { class: "pn-sub" }, "Conecte um aparelho novo: leia o QR code ou use o código de pareamento."),
      h("div", { class: "pn-card" }, h("div", { class: "pn-row wrap", style: "align-items:flex-start;gap:20px" }, qrBox, h("div", { class: "pn-grow" }, link, h("div", { style: "height:8px" }), cable))),
      remoteCard,
      h("div", { class: "pn-h" }, "Código de pareamento"),
      h("div", { class: "pn-card" }, codeBox, h("div", { class: "pn-foot" }, newBtn, h("span", { class: "pn-faint" }, "O código vale 120 s, uma vez, e só enquanto este painel está aberto.")))));
    let pair = null, got = 0, autoDone = false;
    const drawCode = () => {
      const st = pair, left = st && st.code ? Math.max(0, st.left - Math.round((Date.now() - got) / 1000)) : 0;
      if (st && st.code && left > 0) codeBox.replaceChildren(h("div", { class: "pn-code", "aria-label": "Código " + st.code.split("").join(" ") }, st.code.slice(0, 3) + " " + st.code.slice(3)), h("div", { class: "pn-dim", style: "margin-top:6px" }, "Expira em " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")));
      else if (st && st.code) { pair = { code: null, dead: "vencido" }; drawCode(); }
      else codeBox.replaceChildren(h("div", { class: "pn-warn" }, ({ tentativas: "Código invalidado por tentativas erradas. Gere outro.", vencido: "Código expirado. Gere outro.", usado: "Código usado. Gere outro para outro aparelho." })[st && st.dead] || "Sem código. Gere um."));
    };
    const newCode = async () => { try { pair = await call("pair_new"); got = Date.now(); drawCode(); } catch (e) { fail(e); } };
    newBtn.onclick = newCode;
    const load = async () => {
      try {
        const s = await call("panel_status"), p = s.phone;
        pair = s.pair; got = Date.now();
        if (!autoDone) { autoDone = true; if (!pair.code) { await newCode(); } }
        qrBox.replaceChildren(...(p.qr ? [h("img", { class: "pn-qr", src: p.qr, alt: "QR code para abrir o app no celular" })] : []));
        link.textContent = !p.web ? "App do celular desligado (a porta " + p.port + " está em uso?)" : p.wifi ? "Wi-Fi: aponte a câmera do celular para o QR code ou abra " + p.link + " e digite o token." : "Wi-Fi desativado (web.host = 127.0.0.1). Use o cabo.";
        cable.textContent = p.adb ? "Cabo: celular conectado. Abra o app pelo ícone da bandeja (Abrir app no celular)." : "Cabo: ligue o celular com “Depuração USB” ativa e abra http://localhost:" + p.port;
        cable.className = p.adb ? "pn-good" : "pn-dim";
        remoteCard.replaceChildren(...(s.remote ? [h("div", { class: "pn-h" }, "Adicionar este PC a um app que já tem outros PCs"), h("div", { class: "pn-card" }, h("div", { class: "pn-row wrap", style: "align-items:flex-start;gap:20px" }, s.remote.qr ? h("img", { class: "pn-qr", src: s.remote.qr, alt: "QR code para adicionar este PC ao app" }) : h("span"), h("div", { class: "pn-grow" }, h("div", { class: "pn-dim" }, "Aponte a câmera do celular para o QR code (ou abra o link). O link leva só o código de 6 dígitos, que vale 120 s e uma vez."), h("div", { class: "pn-faint", style: "margin-top:6px;word-break:break-all" }, s.remote.link))))] : []));
        drawCode();
      } catch {}
    };
    const tick = () => drawCode();
    let t2 = 0;
    return { start: () => { poll(load, 4000); clearInterval(t2); t2 = setInterval(tick, 1000); }, stop() { stopPoll(); clearInterval(t2); } };
  }

  // ====================================================================== Ajustes
  function settingsView(main) {
    let orig = null, vals = null, net = null, editSc = null, bk = {}, tr = {}, clp = { hook: {}, busy: "", msg: "" }, up = { info: {}, chk: null, busy: "", msg: "", bad: false }, agp = {}, md = {}, mdForm = { token: "", on: false, boards: [], info: null, msg: "" }, agForm = { sources: [], on: false, notify_min: 10, msg: "" }, trForm = { key: "", token: "", on: false, msg: "", mode: "all", prefix: "", ws: "", ids: [], running: ["Em execução"], approved: ["Aprovar"], todo: { mode: "today", list_id: "", position: 1 }, info: null, open: null };
    const body = h("div"), msg = h("span", { class: "pn-dim" });
    let dp = null; const dForm = { steam: "", msg: "", bad: false };
    main.append(h("section", {}, h("h1", {}, "Ajustes"), h("p", { class: "pn-sub" }, "Opções do servidor no PC."), body));
    const KEYS = ["upload_dir", "downloads_dir", "allow_power", "allow_proc_kill", "shutdown_delay_s", "idle_min", "notif_ignore", "shortcuts", "export_watch", "misplaced_min", "unident_notice", "important", "backup_dir", "pc_name", "remote_base", "allowed_origins", "repo_dir"];
    const dirty = () => KEYS.filter((k) => JSON.stringify(vals[k]) !== JSON.stringify(orig[k]));
    const pickDir = async (k) => { try { const f = await call("pick_folder", {}, 600000); if (f) { vals[k] = f; render(); } } catch (e) { fail(e); } };
    const slug = (name) => { let b = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "programa", id = b, n = 2; const ids = new Set(vals.shortcuts.map((s) => s.id)); while (ids.has(id)) id = b + "-" + n++; return id; };
    const save = async () => {
      const ch = {}; dirty().forEach((k) => { ch[k] = vals[k]; });
      if (!Object.keys(ch).length) return;
      try {
        const r = await call("config_save", { changes: ch }); await load();
        msg.textContent = r.restart ? "Salvo. Reinicie o servidor (ícone da bandeja → Reiniciar servidor) para usar as novas pastas." : "Salvo.";
      } catch (e) { fail(e); }
    };
    const pickExport = async () => {
      try { const f = await call("pick_folder", {}, 600000); if (!f) return;
        if (vals.export_watch.folders.length >= 10) { toast("No máximo 10 pastas.", { bad: true }); return; }
        if (vals.export_watch.folders.some((x) => x.toLowerCase() === f.toLowerCase())) { toast("Essa pasta já está na lista.", { bad: true }); return; }
        vals.export_watch.folders.push(f); render(); } catch (e) { fail(e); }
    };
    const pomoCfg = async (ch) => { try { PM.set(await call("pomo_config", ch)); render(); } catch (e) { fail(e); } };
    const dirRow = (k, label) => h("div", { class: "pn-row", style: "margin-top:8px" }, h("div", { class: "pn-grow" }, h("div", {}, label), h("div", { class: "pn-faint" }, vals[k] || "")), h("button", { class: "pn-btn", type: "button", onclick: () => pickDir(k) }, "Escolher…"));
    function scForm() {
      const s = editSc, f = (key, label, ph) => [h("label", { for: "sc-" + key }, label), h("input", { id: "sc-" + key, class: "pn-in", type: "text", value: s.data[key] || "", placeholder: ph || "", oninput: (e) => { s.data[key] = e.target.value; } })];
      return h("div", { class: "pn-card", style: "margin-top:12px" }, h("b", {}, s.index == null ? "Novo programa" : "Editar programa"),
        h("div", { class: "pn-form" }, f("name", "Nome"), f("open", "Abre", "caminho do .exe, pasta ou link"), f("args", "Argumentos", "opcional")),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: () => {
          const d = s.data, name = (d.name || "").trim(), open = (d.open || "").trim();
          if (!name || !open) { toast("Preencha o nome e o que abrir.", { bad: true }); return; }
          const c = s.index == null ? { id: slug(name) } : { ...vals.shortcuts[s.index] };
          c.name = name; c.open = open; if ((d.args || "").trim()) c.args = d.args.trim(); else delete c.args;
          if (s.index == null) vals.shortcuts.push(c); else vals.shortcuts[s.index] = c;
          editSc = null; render();
        } }, "Aplicar"), h("button", { class: "pn-btn", type: "button", onclick: () => { editSc = null; render(); } }, "Cancelar")));
    }
    // ---- Trello (somente leitura): credenciais, quadros que vale ler, listas de "Em execução"/"Aprovar" (por nome) e a lista do dia ("A fazer": por id ou posição)
    const trn = (x) => String(x).split(/\s+/).filter(Boolean).join(" ").toLowerCase();
    const trFill = () => {
      const c = tr.cfg || {}, sc = c.scope || { mode: "all", prefixes: [], ids: [], workspace: "" };
      trForm.on = !!tr.on; trForm.mode = sc.mode; trForm.prefix = (sc.prefixes || []).join("; "); trForm.ws = sc.workspace || ""; trForm.ids = [...(sc.ids || [])];
      trForm.running = [...(c.running || ["Em execução"])]; trForm.approved = [...(c.approved || ["Aprovar"])];
      trForm.running_scope = c.running_scope === "mine" ? "mine" : "all"; trForm.approved_scope = c.approved_scope === "mine" ? "mine" : "all";
      trForm.todo = { mode: "today", list_id: "", position: 1, scope: "all", job_only: true, ...(c.todo || {}) };
    };
    const trScope = () => ({ mode: trForm.mode, prefixes: trForm.prefix.split(";").map((x) => x.trim()).filter(Boolean), ids: trForm.ids, workspace: trForm.ws.trim() });
    const trSave = async () => {
      try {
        const t = trForm.todo, todo = t.mode === "list" ? { mode: "list", list_id: t.list_id } : t.mode === "position" ? { mode: "position", position: +t.position } : { mode: t.mode === "off" ? "off" : "today" };
        Object.assign(todo, { scope: t.scope === "mine" ? "mine" : "all", job_only: t.job_only !== false });
        const ch = { trello: { on: trForm.on, ...(trForm.key.trim() ? { key: trForm.key.trim() } : {}), ...(trForm.token.trim() ? { token: trForm.token.trim() } : {}), scope: trScope(), running: trForm.running, approved: trForm.approved, running_scope: trForm.running_scope === "mine" ? "mine" : "all", approved_scope: trForm.approved_scope === "mine" ? "mine" : "all", todo } };
        await call("config_save", { changes: ch }); trForm.key = ""; trForm.token = ""; trForm.msg = "Salvo."; await load();
      } catch (e) { trForm.msg = e.message; render(); }
    };
    const trTest = async () => {
      try { const r = await call("trello_test", { key: trForm.key, token: trForm.token }, 25000); trForm.msg = "Conectado como " + r.name + "."; }
      catch (e) { trForm.msg = e.message; }
      render();
    };
    const trLoad = async () => {
      try {
        trForm.info = await call("trello_boards", { key: trForm.key, token: trForm.token, scope: trScope() }, 40000);
        const n = trForm.info.boards.filter((x) => x.in).length; trForm.msg = n + " quadro" + (n === 1 ? "" : "s") + " no filtro.";
      } catch (e) { trForm.msg = e.message; }
      render();
    };
    function trNames(key, label) {   // chips com os nomes de lista; sugestões vêm dos quadros carregados
      const list = trForm[key], other = key === "running" ? "approved" : "running";
      const add = () => { const v = inp.value.trim().split(/\s+/).join(" "); if (!v || list.length >= 5 || list.some((x) => trn(x) === trn(v))) return; list.push(v); trForm[other] = trForm[other].filter((x) => trn(x) !== trn(v)); render(); };
      const inp = h("input", { class: "pn-in", type: "text", maxlength: "60", list: "tr-names", placeholder: "Nome da lista", "aria-label": label + ": adicionar nome" });
      inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
      const sk = key + "_scope", mineOnly = trForm[sk] === "mine";
      return h("div", { style: "margin-top:8px" },
        h("div", { class: "pn-chips", role: "group", "aria-label": "Quais cards entram" }, [["all", "Todos (padrão CLIENTE - JOB)"], ["mine", "Só os meus"]].map(([v, l]) => h("button", { class: "pn-btn" + ((mineOnly ? "mine" : "all") === v ? " primary" : ""), type: "button", "aria-pressed": (mineOnly ? "mine" : "all") === v, onclick: () => { trForm[sk] = v; render(); } }, l))),
        h("div", { class: "pn-faint", style: "margin-top:4px" }, mineOnly ? "Só os cards atribuídos a você." : "Seus cards e os sem responsável no padrão CLIENTE - JOB (marcados “sem resp.”). Cards de outra pessoa nunca entram."),
        h("div", { class: "pn-faint", style: "margin-top:8px" }, label),
        h("div", { class: "pn-chips" }, list.length ? list.map((v, i) => h("button", { class: "pn-btn primary", type: "button", "aria-label": "Remover " + v, onclick: () => { list.splice(i, 1); render(); } }, v + " ×")) : h("span", { class: "pn-faint" }, "nenhuma")),
        h("div", { class: "pn-row", style: "margin-top:6px" }, inp, h("button", { class: "pn-btn", type: "button", onclick: add }, "Adicionar")));
    }
    // A fazer: Lista de hoje pela data (padrão) | Lista específica (id) | Pela posição | Desligado. Os modos antigos continuam como opções.
    const TR_MODES = [["today", "Lista de hoje pela data"], ["list", "Lista específica"], ["position", "Pela posição"], ["off", "Desligado"]];
    function trTodo() {
      const t = trForm.todo, inf = trForm.info, scoped = inf ? inf.boards.filter((x) => x.in) : [];
      const seen = !!inf && t.mode === "list" && t.list_id && !scoped.some((x) => x.ordered.some((l) => l.id === t.list_id));
      return h("div", {},
        h("div", { class: "pn-chips", role: "group", "aria-label": "Como achar a lista do A fazer" }, TR_MODES.map(([v, l]) => h("button", { class: "pn-btn" + (t.mode === v ? " primary" : ""), type: "button", "aria-pressed": t.mode === v, onclick: () => { t.mode = v; render(); } }, l))),
        t.mode === "today" ? h("div", { class: "pn-faint", style: "margin-top:6px" }, "Usa a lista cujo nome começa com “DIA ” + o dia de hoje (ex.: “DIA 26 - QUINTA-FEIRA”; “DIA 6” e “DIA 06” valem; o 2 nunca pega o 26). Troca sozinho à meia-noite. Sem lista de hoje: “Sem lista de hoje (DIA N)”, nunca outro dia.") : null,
        t.mode === "list" ? (inf ? h("select", { class: "pn-in", "aria-label": "Lista do A fazer", style: "margin-top:6px", onchange: (e) => { t.list_id = e.target.value; render(); } },
          h("option", { value: "" }, "Escolha a lista…"), seen ? h("option", { value: t.list_id, selected: true }, "(lista salva não encontrada)") : null,
          scoped.map((b) => h("optgroup", { label: b.name }, b.ordered.map((l) => h("option", { value: l.id, selected: l.id === t.list_id }, l.n + ". " + l.name)))))
          : h("div", { class: "pn-faint", style: "margin-top:6px" }, t.list_id ? "Lista salva. Abra “Quadros” e clique em Carregar para trocar." : "Abra “Quadros” e clique em Carregar para escolher.")) : null,
        seen ? h("div", { class: "pn-warn", role: "status" }, "Lista não encontrada nos quadros do filtro: o A fazer fica vazio até você escolher outra.") : null,
        t.mode !== "off" ? h("div", { style: "margin-top:10px" },
          h("div", { class: "pn-chips", role: "group", "aria-label": "Quais cards entram no A fazer" }, [["all", "Todos os cards abertos da lista"], ["mine", "Só os meus"]].map(([v, l]) => h("button", { class: "pn-btn" + (t.scope === v ? " primary" : ""), type: "button", "aria-pressed": t.scope === v, onclick: () => { t.scope = v; render(); } }, l))),
          t.scope === "all" ? h("label", { class: "pn-row", style: "margin-top:6px" }, h("input", { type: "checkbox", checked: t.job_only !== false, "aria-label": "Só cards no padrão CLIENTE - JOB", onchange: (e) => { t.job_only = e.target.checked; render(); } }),
            h("span", { class: "pn-grow" }, "Só cards no padrão CLIENTE - JOB (esconde separadores como “DE MANHÃ:”; os meus aparecem sempre)")) : null,
          h("div", { class: "pn-faint", style: "margin-top:4px" }, t.scope === "all" ? "Cards que ninguém assumiu aparecem com “sem resp.”; cards de outra pessoa nunca entram." : "Só os cards atribuídos a você.")) : null,
        t.mode === "position" ? h("div", { class: "pn-row", style: "margin-top:6px" }, h("label", { class: "pn-grow", for: "tr-pos" }, "Em cada quadro do filtro, a lista que está em"),
          h("select", { id: "tr-pos", class: "pn-in", onchange: (e) => { t.position = +e.target.value; render(); } }, Array.from({ length: 10 }, (_, i) => h("option", { value: i + 1, selected: +t.position === i + 1 }, (i + 1) + "ª lista")))) : null);
    }
    function trScopeEl() {
      const modes = [["all", "Todos os quadros"], ["prefix", "Nome começa com…"], ["pick", "Só os que eu marcar"]], inf = trForm.info;
      return h("div", {},
        h("div", { class: "pn-chips" }, modes.map(([v, l]) => h("button", { class: "pn-btn" + (trForm.mode === v ? " primary" : ""), type: "button", "aria-pressed": trForm.mode === v, onclick: () => { trForm.mode = v; render(); } }, l))),
        trForm.mode === "prefix" ? h("input", { class: "pn-in", type: "text", maxlength: "200", style: "margin-top:6px", placeholder: "ex.: TIME |  (vários: separe com ;)", "aria-label": "Começo do nome do quadro", value: trForm.prefix, oninput: (e) => { trForm.prefix = e.target.value; } }) : null,
        h("input", { class: "pn-in", type: "text", maxlength: "80", list: "tr-ws", style: "margin-top:6px", placeholder: "Área (workspace), opcional — ex.: CONCEPT", "aria-label": "Área do Trello", value: trForm.ws, oninput: (e) => { trForm.ws = e.target.value; } }),
        trForm.mode === "pick" ? (inf ? h("div", { style: "margin-top:6px" }, inf.boards.map((b) => h("label", { class: "pn-row" },
          h("input", { type: "checkbox", checked: trForm.ids.includes(b.id), "aria-label": b.name, onchange: (e) => { trForm.ids = e.target.checked ? [...trForm.ids, b.id].slice(0, 20) : trForm.ids.filter((x) => x !== b.id); render(); } }),
          h("span", { class: "pn-grow" }, b.name + (b.ws ? " · " + b.ws : "")))))
          : h("div", { class: "pn-faint", style: "margin-top:6px" }, "Clique em “Carregar quadros e listas” para marcar.")) : null);
    }
    // Trello no painel, em passos: 1 Conexão 2 Quadros 3 Etapas (A fazer · Em execução · Pronto, cada uma com a lista que vale AGORA) 4 Prévia de hoje
    const trOpen = (k) => { trForm.open = trForm.open === k ? "" : k; render(); };
    const trJoin = (a) => a.length ? a.slice(0, 2).map((x) => x.list + " (" + x.board + ")").join(" · ") + (a.length > 2 ? " +" + (a.length - 2) : "") : "";
    function trStep(key, num, title, value, detail, cls) {
      const open = trForm.open === key;
      return h("div", { class: "pn-stw" + (open ? " open" : ""), "data-step": key },
        h("button", { class: "pn-step", type: "button", "aria-expanded": open, "aria-controls": "trs-" + key, onclick: () => trOpen(key) },
          h("span", { class: "pn-sn", "aria-hidden": "true" }, num), h("span", { class: "pn-st" }, title), h("span", { class: "pn-sv" + (cls ? " " + cls : "") }, value), h("span", { class: "pn-sc", "aria-hidden": "true" }, "›")),
        open ? h("div", { class: "pn-sd", id: "trs-" + key }, detail) : null);
    }
    function trelloCard() {
      const st = tr.state, at = tr.at ? new Date(tr.at * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "", c = tr.cfg || {}, f = c.found || {}, ig = c.ignored || 0, ls = c.lists || {};
      const saved = c.todo || { mode: "today" }, t = trForm.todo, live = st === "ok";
      const line = !tr.has_key || !tr.has_secret ? "Sem credenciais salvas." : !tr.on ? "Desligado."
        : st === "bad_cred" ? "Credencial inválida: o Trello recusou. Salve a key e o token de novo."
        : st === "net_error" ? "Sem conexão com o Trello" + (at ? " (mostrando a leitura das " + at + ")" : "") + "."
        : st === "ok" ? "Funcionando · atualizado às " + at : "Aguardando a primeira leitura (só com o celular conectado).";
      const sc = trScope(), nb = f.boards;
      const scLine = (sc.mode === "all" ? "Todos os quadros" : sc.mode === "prefix" ? "Começa com " + (sc.prefixes.length ? sc.prefixes.map((x) => "“" + x + "”").join(" ou ") : "…") : (sc.ids.length || 0) + " marcado" + (sc.ids.length === 1 ? "" : "s"))
        + (sc.workspace ? " · área " + sc.workspace : "") + (live && nb != null ? " · " + nb + " quadro" + (nb === 1 ? "" : "s") : "");
      const same = saved.mode === t.mode && (t.mode !== "list" || saved.list_id === t.list_id) && (t.mode !== "position" || +saved.position === +t.position);
      const modeName = (TR_MODES.find((m) => m[0] === t.mode) || [])[1];
      let todoV, todoCls = "";
      if (t.mode === "off") todoV = "Desligado";
      else if (!same) { todoV = modeName + " · não salvo"; todoCls = "pn-warn"; }
      else if (!live) todoV = modeName;
      else if (ls.todo && ls.todo.length) todoV = "→ " + trJoin(ls.todo);
      else { todoV = t.mode === "today" ? "Sem lista de hoje (DIA " + (c.day || "") + ")" : "Lista não encontrada"; todoCls = "pn-warn"; }
      const namesV = (key) => !trForm[key].length ? "nenhum nome" : live && ls[key] && ls[key].length ? "→ " + trJoin(ls[key]) : "→ " + trForm[key].join(", ") + (live ? " (lista não achada)" : "");
      const cn = c.counts, prev = live && cn ? "Hoje: " + (t.mode !== "off" ? cn.todo + " a fazer · " : "") + cn.running + " em execução · " + cn.done + " pront" + (cn.done === 1 ? "o" : "os") : live ? "—" : "Disponível depois da primeira leitura";
      const field = (k, label, savedK) => [h("label", { for: "tr-" + k }, label), h("input", { id: "tr-" + k, class: "pn-in", type: "password", autocomplete: "off", spellcheck: "false", maxlength: "200",
        placeholder: savedK ? "•••••••• (já salvo; deixe em branco para manter)" : "", value: trForm[k], oninput: (e) => { trForm[k] = e.target.value; } })];
      if (trForm.open == null) trForm.open = !tr.has_key || !tr.has_secret ? "conn" : "";
      return h("div", { class: "pn-card pn-steps" },
        h("div", { class: "pn-faint" }, "Mostra no celular os cards atribuídos a você. O Companion só LÊ: nunca cria nem altera nada no Trello."),
        h("datalist", { id: "tr-names" }, (trForm.info ? trForm.info.names : []).map((n) => h("option", { value: n.name }))),
        h("datalist", { id: "tr-ws" }, (trForm.info ? trForm.info.workspaces : []).map((n) => h("option", { value: n }))),
        trStep("conn", "1", "Conexão", trForm.on ? line : "Desligado", h("div", {},
          h("div", { class: "pn-faint" }, "Gere em trello.com/power-ups/admin: crie um Power-Up, gere a API key e, nela, “Gerar um token” só de leitura (read). A chave fica só neste PC."),
          h("div", { class: "pn-form", style: "margin-top:8px" }, field("key", "API key", tr.has_key), field("token", "Token de leitura", tr.has_secret)),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id: "lb-tr" }, "Ler meus cards do Trello"),
            h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!trForm.on, "aria-labelledby": "lb-tr", onclick: () => { trForm.on = !trForm.on; render(); } })),
          h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", onclick: trTest }, "Testar")),
          h("div", { class: "pn-faint", style: "margin-top:6px" }, line))),
        trStep("boards", "2", "Quadros", scLine, h("div", {}, trScopeEl(),
          h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", onclick: trLoad }, "Carregar quadros e listas")))),
        h("div", { class: "pn-stw-h" }, h("span", { class: "pn-sn", "aria-hidden": "true" }, "3"), "Etapas: qual lista de cada uma vale agora"),
        trStep("todo", "", "A fazer", todoV, trTodo(), todoCls),
        trStep("run", "", "Em execução", namesV("running"), trNames("running", "Nomes das listas de Em execução (os cards daqui viram tarefas)")),
        trStep("done", "", "Pronto", namesV("approved"), trNames("approved", "Nomes das listas de Aprovar (card que entra aqui conta como feito)")),
        h("div", { class: "pn-prev", role: "status" }, h("span", { class: "pn-sn", "aria-hidden": "true" }, "4"), h("b", {}, "Prévia"), h("span", { class: "pn-sv" }, prev)),
        f.todo_clash ? h("div", { class: "pn-warn", style: "margin-top:6px" }, "A lista do A fazer também casa com o nome de Em execução/Aprovar: o nome ganha.") : null,
        ig && live ? h("div", { class: "pn-faint", style: "margin-top:4px" }, ig + " card" + (ig === 1 ? "" : "s") + " em outras listas (não aparecem).") : null,
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: trSave }, "Salvar"), h("span", { class: "pn-faint", role: "status" }, trForm.msg)));
    }
    const agSave = async () => {
      try {
        const src = agForm.sources.map((x) => ({ ...(x.id ? { id: x.id } : {}), name: x.name.trim(), on: x.on, ...(x.url.trim() ? { url: x.url.trim() } : {}) }));
        await call("config_save", { changes: { agenda: { on: agForm.on, notify_min: agForm.notify_min, sources: src } } }); agForm.msg = "Salvo."; await load();
      } catch (e) { agForm.msg = e.message; render(); }
    };
    const agTest = async (x) => {
      try { const r = await call("agenda_test", { url: x.url, ...(x.id ? { id: x.id } : {}) }, 25000); agForm.msg = "Lido" + (r.name ? " (" + r.name + ")" : "") + ": " + r.count + (r.count === 1 ? " reunião" : " reuniões") + " nos próximos 14 dias" + (r.skipped ? "; " + r.skipped + " não deu para ler" : "") + "."; }
      catch (e) { agForm.msg = e.message; }
      render();
    };
    // ---- Dota sem o DotaCopilot: Steam ID público (OpenDota) e a integração do jogo (GSI)
    const dSay = (m, bad) => { dForm.msg = m; dForm.bad = !!bad; render(); };
    const dRefresh = async () => { try { dp = await call("dota_status"); } catch { /* mantém o anterior */ } render(); };
    const dSaveId = async () => { try { dp = await call("dota_set_steam", { steam_id: dForm.steam.trim() }); dSay("Steam ID salvo. O perfil é buscado quando o celular conectar."); } catch (e) { dSay(e.message, true); } };
    const dOdNow = async () => { try { const r = await call("dota_od_refresh", {}, 60000); dp = r; dSay(r.wait ? "Aguarde " + r.wait + " s para atualizar de novo." : r.changed ? "Atualizado." : "Nada novo (sem conexão ou limite diário)."); } catch (e) { dSay(e.message, true); } };
    const dInstall = async () => {
      try {
        let r = await call("dota_gsi_install", {});
        if (r.need_folder) {
          const f = await call("pick_folder", {}, 600000); if (!f) { dSay("Não achei o Dota 2 nas bibliotecas da Steam. Escolha a pasta “dota 2 beta”.", true); return; }
          r = await call("dota_gsi_install", { folder: f });
        }
        dp = r; dSay("Integração instalada. Falta só a opção de inicialização (abaixo) e reiniciar o Dota.");
      } catch (e) { dSay(e.message, true); }
    };
    function dotaCard() {
      if (!dp) return h("div", { class: "pn-card" }, h("div", { class: "pn-dim" }, "Conectando…"));
      const od = dp.od || {}, g = dp.gsi || {}, when = (t) => t ? new Date(t * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
      const odLine = !od.configured ? "Sem Steam ID: a aba Dota não mostra perfil nem partidas."
        : od.state === "ok" ? "OpenDota ok · última leitura " + when(od.fetched_at) + " · " + od.calls_today + "/" + od.calls_max + " chamadas hoje"
        : od.state === "empty" ? "Perfil sem partidas públicas. No Dota ligue “Expor dados públicos de partidas” e aguarde alguns minutos."
        : od.state === "error" ? "OpenDota indisponível (" + (od.error || "erro") + ")" + (od.fetched_at ? " · mostrando a cópia de " + when(od.fetched_at) : "") : "Aguardando a primeira leitura (só com o celular conectado).";
      const gLine = !g.listening ? "Receptor da integração parado (porta " + g.port + " indisponível)."
        : g.last_age != null ? "Recebendo dados do Dota (último há " + Math.round(g.last_age) + " s)."
        : g.installed ? "Instalada. Nenhum dado recebido ainda: abra o Dota com a opção de inicialização abaixo." : g.found ? "Ainda não instalada." : "Dota 2 não encontrado nas bibliotecas da Steam.";
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-faint" }, "A aba Dota funciona sem o DotaCopilot: perfil e partidas vêm do OpenDota (só o Steam ID público, somente leitura) e a partida ao vivo vem da integração oficial do jogo. Com o DotaCopilot aberto, os dados dele têm prioridade."),
        h("div", { class: "pn-form", style: "margin-top:8px" }, h("label", { for: "dt-id" }, "Steam ID"), h("input", { id: "dt-id", class: "pn-in", type: "text", inputmode: "numeric", autocomplete: "off", spellcheck: "false", maxlength: "20",
          placeholder: "17 dígitos (SteamID64) ou número de 32 bits", value: dForm.steam, oninput: (e) => { dForm.steam = e.target.value; } })),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: dSaveId }, "Salvar"), h("button", { class: "pn-btn", type: "button", disabled: !od.configured, onclick: dOdNow }, "Atualizar agora"),
          h("span", { class: "pn-faint", role: "status" }, dForm.msg)),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, odLine),
        h("div", { class: "pn-row", style: "margin-top:12px" }, h("div", { class: "pn-grow" }, h("div", {}, "Integração do jogo (GSI)"), h("div", { class: "pn-faint", role: "status" }, gLine)),
          h("button", { class: "pn-btn" + (g.installed ? "" : " primary"), type: "button", onclick: dInstall }, g.installed ? "Reinstalar" : "Instalar integração do Dota")),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, "Cria o arquivo gamestate_integration_companion.cfg na pasta do Dota. Depois, na Steam: Dota 2 › Propriedades › Opções de inicialização, escreva ",
          h("b", {}, dp.launch_option), " e reinicie o jogo. Para desligar, apague o arquivo."),
        dp.copilot ? h("div", { class: "pn-faint", style: "margin-top:6px" }, "DotaCopilot detectado: ele continua valendo quando tem dados.") : null);
    }
    function agendaCard() {
      const at = agp.at ? new Date(agp.at * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
      const ST = { bad_url: "recusou o endereço", bad_feed: "não devolveu um calendário .ics", net_error: "sem conexão (mostrando a última leitura)", waiting: "aguardando a 1ª leitura", off: "desligado", ok: "ok" };
      const line = !agForm.sources.length ? "Sem calendário salvo." : !agp.on ? "Desligada."
        : agp.state === "ok" ? "Funcionando · atualizada às " + at + (agp.skipped ? " · " + agp.skipped + " evento(s) com fuso ou regra desconhecidos ficaram de fora" : "") : "Aguardando a primeira leitura (só com o celular conectado).";
      const row = (x, i) => h("div", { class: "pn-form", style: "margin-top:10px;padding-top:8px;border-top:1px solid var(--line, #3334)" },
        h("div", { class: "pn-row" }, h("input", { class: "pn-in pn-grow", type: "text", maxlength: "20", "aria-label": "Nome do calendário " + (i + 1), placeholder: "Nome (ex.: Pessoal, Trabalho)", value: x.name, oninput: (e) => { x.name = e.target.value; } }),
          h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": x.on, "aria-label": "Usar este calendário", onclick: () => { x.on = !x.on; render(); } })),
        h("input", { class: "pn-in", type: "password", autocomplete: "off", spellcheck: "false", maxlength: "1500", "aria-label": "Endereço secreto do calendário " + (i + 1),
          placeholder: x.id ? "•••••••• (já salvo; deixe em branco para manter)" : "https://…/basic.ics, outlook …/calendar.ics ou webcal://…", value: x.url, oninput: (e) => { x.url = e.target.value; } }),
        h("div", { class: "pn-row" }, h("span", { class: "pn-faint pn-grow", role: "status" }, x.id && x.state && x.state !== "ok" ? "Este calendário: " + (ST[x.state] || x.state) + "." : x.id && x.state === "ok" ? "Este calendário: ok." : ""),
          h("button", { class: "pn-btn", type: "button", onclick: () => agTest(x) }, "Testar"),
          h("button", { class: "pn-btn", type: "button", onclick: () => { agForm.sources.splice(i, 1); render(); } }, "Remover")));
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-faint" }, "Mostra a agenda (hoje e próximos dias) e o próximo compromisso no celular. Cole até 5 links .ics: Google (Configurações › seu calendário › “Endereço secreto no formato iCal”), Outlook (Calendário publicado › ICS) ou iCloud (calendário compartilhado › Calendário público, link webcal). O Companion só LÊ (nunca escreve nada), relê a cada 10 min e guarda os endereços só neste PC; eles nunca vão ao celular nem ao log. Quem tem o endereço vê a agenda: não o compartilhe."),
        agForm.sources.map(row),
        agForm.sources.length < 5 ? h("div", { style: "margin-top:10px" }, h("button", { class: "pn-btn", type: "button", onclick: () => { agForm.sources.push({ id: "", name: "", url: "", on: true, state: "" }); render(); } }, "Adicionar calendário")) : null,
        h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id: "lb-ag" }, "Mostrar a agenda no celular"),
          h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!agForm.on, "aria-labelledby": "lb-ag", onclick: () => { agForm.on = !agForm.on; render(); } })),
        h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "ag-min" }, "Avisar antes do compromisso (segura durante o foco)"),
          h("select", { id: "ag-min", class: "pn-in", onchange: (e) => { agForm.notify_min = parseInt(e.target.value, 10); render(); } }, [1, 5, 10, 15].map((v) => h("option", { value: v, selected: v === agForm.notify_min }, v + " min")))),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: agSave }, "Salvar"),
          h("span", { class: "pn-faint", role: "status" }, agForm.msg)),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, line));
    }
    // ---- Claude Code: chaves (tudo desligado por padrão), hook em ~/.claude/settings.json, cota. O login do Claude Code só é lido neste PC.
    const clSave = async (patch) => {
      try { await call("config_save", { changes: { claude: { on: clp.on, perm_on: clp.perm_on, timeout_s: clp.timeout_s, away_only: clp.away_only, away_min: clp.away_min, quota_on: clp.quota_on, ...patch } } }); clp.msg = "Salvo."; await load(); }
      catch (e) { clp.msg = e.message; render(); }
    };
    const clHook = async (op) => {
      clp.busy = op; render();
      try { const r = await call("claude_hook_" + op, {}, 20000); clp.hook = r; clp.msg = op === "install" ? "Hook instalado. Os hooks que você já tinha foram mantidos (cópia em settings.json.companion.bak)." : op === "remove" ? "Hook removido. Os outros hooks ficaram como estavam." : ""; }
      catch (e) { clp.msg = e.message; }
      clp.busy = ""; render();
    };
    function claudeCard() {
      const hk = clp.hook || {}, sw = (id, label, key, sub) => h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id }, h("div", {}, label), sub ? h("div", { class: "pn-faint" }, sub) : null),
        h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!clp[key], "aria-labelledby": id, onclick: () => clSave({ [key]: !clp[key] }) }));
      const hkLine = hk.error ? hk.error : !hk.exists ? "Ainda não existe settings.json do Claude Code." : hk.installed ? "Hook instalado" + (hk.current ? "." : " — com porta ou prazo diferentes dos de agora: instale de novo.") : hk.partial ? "Instalação incompleta: instale de novo." : "Hook não instalado.";
      const q = clp.quota || {}, qLine = !clp.quota_on ? "Cota desligada." : q.state === "ok" ? "Cota: lendo normalmente." : q.state === "stale" ? "Cota: última leitura desatualizada." : q.state === "pending" || !q.state ? "Cota: ainda sem leitura (só consulta com um widget de cota na tela do celular)." : ({ nologin: "Cota: não achei ~/.claude/.credentials.json neste PC (o app desktop guarda o login de outro jeito, que o Companion não lê).", expired: "Cota: o login do Claude Code expirou (abra o Claude Code no PC).", refused: "Cota: a Anthropic recusou o login.", limit: "Cota: limite de consultas, aguardando.", net: "Cota: sem resposta da Anthropic." })[q.state] || "";
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-faint" }, "Tudo desligado até você ligar. O celular mostra as sessões abertas (só projeto, modelo, horário e tokens: nunca o texto da conversa), a cota de uso e pede Permitir/Negar quando o Claude Code precisar de permissão. Sem celular ou sem resposta no prazo, o terminal pergunta como sempre."),
        sw("lb-cl-on", "Ligar o Claude Code no celular (widgets Claude e Cota)", "on"),
        sw("lb-cl-perm", "Permissões pelo celular", "perm_on", "Depois de ligar, use “Instalar hook” abaixo."),
        h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "cl-to" }, "Esperar a resposta do celular por"),
          h("select", { id: "cl-to", class: "pn-in", onchange: (e) => clSave({ timeout_s: parseInt(e.target.value, 10) }) }, [30, 60, 120, 300].map((v) => h("option", { value: v, selected: v === clp.timeout_s }, v + " s")))),
        sw("lb-cl-away", "Só quando eu estiver longe do teclado", "away_only", "Se você mexeu no teclado ou mouse há pouco, o terminal pergunta."),
        clp.away_only ? h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "cl-am" }, "Longe há pelo menos"),
          h("select", { id: "cl-am", class: "pn-in", onchange: (e) => clSave({ away_min: parseInt(e.target.value, 10) }) }, [1, 2, 5, 10].map((v) => h("option", { value: v, selected: v === clp.away_min }, v + " min")))) : null,
        sw("lb-cl-q", "Cota de uso (janela de 5 h e semanal)", "quota_on", "Usa o login do Claude Code deste PC, que nunca vai ao celular nem ao log, e não é renovado."),
        h("div", { class: "pn-foot" },
          h("button", { class: "pn-btn primary", type: "button", disabled: !!clp.busy, onclick: () => clHook("install") }, hk.installed ? "Reinstalar hook" : "Instalar hook"),
          h("button", { class: "pn-btn", type: "button", disabled: !!clp.busy || !(hk.installed || hk.partial), onclick: () => clHook("remove") }, "Remover hook"),
          h("span", { class: "pn-faint", role: "status" }, clp.msg)),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, hkLine + (hk.port ? " Porta local " + hk.port + (hk.listening ? "" : " (não está ouvindo)") + "." : "")),
        h("div", { class: "pn-faint", style: "margin-top:4px" }, qLine));
    }
    // ---- monday (somente leitura): token, quadros, de onde vem "A fazer", "Em execução" e "Aprovar"
    const mdSave = async () => {
      try {
        await call("config_save", { changes: { monday: { on: mdForm.on, boards: mdForm.boards, ...(mdForm.token.trim() ? { token: mdForm.token.trim() } : {}) } } });
        mdForm.token = ""; mdForm.msg = "Salvo."; await load();
      } catch (e) { mdForm.msg = e.message; render(); }
    };
    const mdTest = async () => {
      try { const r = await call("monday_test", { token: mdForm.token }, 25000); mdForm.msg = "Conectado como " + r.name + "."; } catch (e) { mdForm.msg = e.message; }
      render();
    };
    const mdLoad = async () => {
      try { const r = await call("monday_boards", { token: mdForm.token }, 30000); mdForm.info = r.boards; mdForm.msg = r.boards.length + " quadro" + (r.boards.length === 1 ? "" : "s") + " carregado" + (r.boards.length === 1 ? "" : "s") + "."; } catch (e) { mdForm.msg = e.message; }
      render();
    };
    const mdAdd = (inf) => {
      const col = (t) => (inf.columns.find((c) => c.type === t) || {}).id || "";
      mdForm.boards.push({ id: inf.id, name: inf.name, source: "status", status_col: col("status"), people_col: col("people"), date_col: col("date"), running: [], approved: [], todo: [] });
      render();
    };
    function mdBoardEl(b, i) {
      if (!Array.isArray(b.todo)) b.todo = [];
      const inf = (mdForm.info || []).find((x) => x.id === b.id);
      const sel = (key, type, blank) => {
        const cols = inf ? inf.columns.filter((c) => c.type === type) : [];
        return h("select", { class: "pn-in", "aria-label": key, onchange: (e) => { b[key] = e.target.value; if (key === "status_col") { b.running = []; b.approved = []; b.todo = []; } render(); } },
          blank ? h("option", { value: "" }, "(sem prazo)") : null, cols.map((c) => h("option", { value: c.id, selected: b[key] === c.id }, c.title)));
      };
      const opts = !inf ? [] : b.source === "group" ? inf.groups.map((g) => g.title) : ((inf.columns.find((c) => c.id === b.status_col) || {}).labels || []);
      const tog = (key, v) => { const l = b[key]; const k = l.indexOf(v); k >= 0 ? l.splice(k, 1) : l.push(v); for (const o of ["running", "approved", "todo"]) if (o !== key) b[o] = b[o].filter((x) => x !== v); render(); };
      const chips = (key, label) => h("div", {}, h("div", { class: "pn-faint" }, label),
        h("div", { class: "pn-chips" }, (opts.length ? opts : b[key]).map((v) => h("button", { class: "pn-btn" + (b[key].includes(v) ? " primary" : ""), type: "button", "aria-pressed": b[key].includes(v), disabled: !inf, onclick: () => tog(key, v) }, v))));
      return h("div", { class: "pn-card", style: "margin-top:8px" },
        h("div", { class: "pn-row" }, h("div", { class: "pn-grow" }, h("b", {}, b.name || b.id)),
          h("button", { class: "pn-btn sq danger", type: "button", "aria-label": "Remover quadro " + (b.name || b.id), onclick: () => { mdForm.boards.splice(i, 1); render(); } }, ic("trash"))),
        !inf ? h("div", { class: "pn-faint" }, "Clique em “Carregar quadros” para editar. Em execução: " + (b.running.join(", ") || "–") + " · Aprovar: " + (b.approved.join(", ") || "–") + " · A fazer: " + (b.todo.join(", ") || "–")) : [
          h("div", { class: "pn-form" },
            h("label", {}, "Vem de"), h("select", { class: "pn-in", "aria-label": "Fonte", onchange: (e) => { b.source = e.target.value; b.running = []; b.approved = []; b.todo = []; render(); } },
              h("option", { value: "status", selected: b.source === "status" }, "Coluna de Status"), h("option", { value: "group", selected: b.source === "group" }, "Grupo")),
            b.source === "status" ? [h("label", {}, "Status"), sel("status_col", "status")] : null,
            h("label", {}, "Pessoas"), sel("people_col", "people"), h("label", {}, "Prazo"), sel("date_col", "date", true)),
          chips("todo", "Conta como “A fazer” (o que não estiver marcado em nenhum grupo fica escondido):"), chips("running", "Conta como “Em execução”:"), chips("approved", "Conta como “Aprovar” (feito):")]);
    }
    function mondayCard() {
      const st = md.state, at = md.at ? new Date(md.at * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
      const line = !md.has_secret || !md.boards ? "Sem token ou sem quadros salvos." : !md.on ? "Desligado."
        : st === "bad_cred" ? "Token inválido: o monday recusou. Salve o token de novo."
        : st === "net_error" ? "Sem conexão com o monday" + (at ? " (mostrando a leitura das " + at + ")" : "") + "."
        : st === "config" ? "Algum quadro tem coluna ou quadro que não existe mais: revise a configuração."
        : st === "ok" ? "Funcionando · atualizado às " + at + (md.user ? " · " + md.user : "") : "Aguardando a primeira leitura (só com o celular conectado).";
      const have = new Set(mdForm.boards.map((b) => b.id));
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-faint" }, "Mostra no celular os itens do monday atribuídos a você. O Companion só LÊ (nunca cria nem altera nada no monday) e guarda o token só neste PC. Para gerar: no monday, clique no seu avatar › Developers › My access tokens (token pessoal). Só aparecem itens em que você está na coluna de Pessoas."),
        h("div", { class: "pn-form", style: "margin-top:8px" }, h("label", { for: "md-token" }, "Token pessoal"), h("input", { id: "md-token", class: "pn-in", type: "password", autocomplete: "off", spellcheck: "false", maxlength: "400",
          placeholder: md.has_secret ? "•••••••• (já salvo; deixe em branco para manter)" : "", value: mdForm.token, oninput: (e) => { mdForm.token = e.target.value; } })),
        h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id: "lb-md" }, "Ler meus itens do monday"),
          h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!mdForm.on, "aria-labelledby": "lb-md", onclick: () => { mdForm.on = !mdForm.on; render(); } })),
        h("div", { class: "pn-h" }, "Quadros (até 10)"),
        mdForm.boards.length ? mdForm.boards.map(mdBoardEl) : h("div", { class: "pn-empty" }, "Nenhum quadro escolhido."),
        mdForm.info ? h("div", { class: "pn-chips", style: "margin-top:8px" }, mdForm.info.filter((x) => !have.has(x.id)).map((x) => h("button", { class: "pn-btn", type: "button", disabled: mdForm.boards.length >= 10, onclick: () => mdAdd(x) }, "+ " + x.name))) : null,
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn primary", type: "button", onclick: mdSave }, "Salvar"),
          h("button", { class: "pn-btn", type: "button", onclick: mdTest }, "Testar"), h("button", { class: "pn-btn", type: "button", onclick: mdLoad }, "Carregar quadros"),
          h("span", { class: "pn-faint", role: "status" }, mdForm.msg)),
        h("div", { class: "pn-faint", style: "margin-top:6px" }, line));
    }
    const upRun = async (op, label, ms) => {
      up.busy = label; up.msg = ""; up.bad = false; render();
      try { const r = await call(op, {}, ms); up.busy = ""; if (op === "update_check") up.chk = r; else { up.chk = null; up.msg = r.msg; } }
      catch (e) { up.busy = ""; up.msg = e.message; up.bad = true; }
      try { up.info = await call("update_info"); } catch (e) { /* servidor reiniciando */ }
      render();
    };
    const upPick = async () => { try { const f = await call("pick_folder", {}, 600000); if (!f) return; await call("config_save", { changes: { repo_dir: f } }); await load(); up.chk = null; } catch (e) { fail(e); } };
    // Backups dos aparelhos (devbackup.py): o painel só lista (nome, data, versões) e apaga; nunca vê o conteúdo
    const dbk = { list: null, loading: false, ask: null };
    const dbkLoad = async () => { dbk.loading = true; try { dbk.list = await call("devbk_list"); } catch (e) { dbk.list = []; } dbk.loading = false; render(); };
    const dbkWhen = (t) => new Date(t * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    const dbkDel = async (ref, at) => {
      const key = ref + ":" + (at == null ? "" : at);
      if (dbk.ask !== key) { dbk.ask = key; render(); return; }
      dbk.ask = null;
      try { await call("devbk_delete", at == null ? { ref } : { ref, at }); } catch (e) { fail(e); }
      dbkLoad();
    };
    function dbkCard() {
      if (dbk.list === null && !dbk.loading) dbkLoad();
      const l = dbk.list || [];
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-faint" }, "Cópia automática dos ajustes de cada aparelho (tema, layout do Início, barra, Lume). Ficam as 5 últimas versões. Aqui você só vê o nome e a data e pode apagar; o conteúdo não aparece."),
        l.length ? l.map((d) => h("div", { style: "margin-top:10px" },
          h("div", { class: "pn-row" }, h("div", { class: "pn-grow" }, h("div", {}, d.name), h("div", { class: "pn-faint" }, "Última cópia " + dbkWhen(d.at) + " · " + d.versions.length + (d.versions.length === 1 ? " versão" : " versões"))),
            h("button", { class: "pn-btn danger", type: "button", "aria-label": "Apagar todas as cópias de " + d.name, onclick: () => dbkDel(d.ref, null) }, dbk.ask === d.ref + ":" ? "Confirmar: apagar tudo" : "Apagar tudo")),
          d.versions.map((v) => h("div", { class: "pn-row", style: "margin-top:4px" }, h("div", { class: "pn-grow pn-faint" }, dbkWhen(v.at)),
            h("button", { class: "pn-btn", type: "button", "aria-label": "Apagar a versão de " + dbkWhen(v.at), onclick: () => dbkDel(d.ref, v.at) }, dbk.ask === d.ref + ":" + v.at ? "Confirmar" : "Apagar"))))) :
          h("div", { class: "pn-dim", style: "margin-top:8px" }, dbk.loading ? "Carregando…" : "Nenhum aparelho enviou cópia ainda."));
    }
    function aboutCard() {
      const i = up.info || {}, c = up.chk, busy = !!up.busy;
      const when = i.at ? new Date(i.at * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
      return h("div", { class: "pn-card" },
        h("div", { class: "pn-row" }, h("div", { class: "pn-grow" }, h("div", {}, "Versão " + (i.version || "?")), h("div", { class: "pn-faint" }, i.hash ? "Instalada: " + i.hash + (i.subject ? " · " + i.subject : "") + (when ? " · " + when : "") : "Hash da instalação desconhecido (aparece depois da primeira atualização por aqui).")),),
        h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow" }, h("div", {}, "Repositório do Companion"), h("div", { class: "pn-faint" }, orig.repo_dir || "Nenhuma pasta escolhida")),
          h("button", { class: "pn-btn", type: "button", disabled: busy, onclick: upPick }, "Escolher…")),
        h("div", { class: "pn-foot" },
          h("button", { class: "pn-btn", type: "button", disabled: busy || !orig.repo_dir, onclick: () => upRun("update_check", "Procurando…", 150000) }, "Procurar atualização"),
          c && c.state === "behind" ? h("button", { class: "pn-btn primary", type: "button", disabled: busy, onclick: () => upRun("update_apply", "Atualizando…", 700000) }, "Atualizar") : null,
          i.has_prev ? h("button", { class: "pn-btn", type: "button", disabled: busy, onclick: () => upRun("update_rollback", "Voltando…", 60000) }, "Voltar à versão anterior") : null,
          h("span", { class: "pn-dim", role: "status" }, up.busy)),
        c ? h("div", { style: "margin-top:8px" },
          h("div", { class: "pn-faint" }, c.state === "behind" ? c.behind + (c.behind === 1 ? " commit novo:" : " commits novos:") : c.state === "ahead" ? "Nada novo no GitHub (há " + c.ahead + " commit(s) locais à frente)." : "Já está na versão mais recente (" + c.head + ")."),
          c.commits.map((k) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt" }, h("span", { class: "pn-faint" }, k.hash + "  "), k.subject)))) : null,
        up.msg ? h("div", { class: up.bad ? "pn-warn" : "pn-dim", role: "status", style: "margin-top:8px" }, up.msg) : (i.last ? h("div", { class: i.last.ok ? "pn-faint" : "pn-warn", style: "margin-top:8px" }, "Último resultado: " + i.last.msg) : null));
    }
    function render() {
      if (!vals) return;
      const nIn = h("input", { class: "pn-in", type: "text", maxlength: "80", placeholder: "Nome do app", "aria-label": "App a ignorar" });
      const addN = () => { const v = nIn.value.trim(); if (v && !vals.notif_ignore.includes(v)) { vals.notif_ignore.push(v); render(); } };
      nIn.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addN(); } };
      const d = dirty();
      const fIn = h("input", { class: "pn-in", type: "text", maxlength: "80", placeholder: "Nome do app (como aparece na notificação)", "aria-label": "App que sempre passa" });
      const addF = () => { const v = fIn.value.trim(); if (v && PM.d) pomoCfg({ focus_except: [...(PM.d.config.focus_except || []), v] }); };
      fIn.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addF(); } };
      body.replaceChildren(
        h("div", { class: "pn-h" }, "Pastas"), h("div", { class: "pn-card" }, dirRow("upload_dir", "Arquivos enviados pelo celular"), dirRow("downloads_dir", "Pasta vigiada (download concluído)")),
        h("div", { class: "pn-h" }, "Energia"), h("div", { class: "pn-card" },
          h("div", { class: "pn-row" }, h("div", { class: "pn-grow", id: "lb-power" }, "Permitir desligar, reiniciar e suspender pelo celular"), h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!vals.allow_power, "aria-labelledby": "lb-power", onclick: () => { vals.allow_power = !vals.allow_power; render(); } })),
          h("div", { class: "pn-row" }, h("div", { class: "pn-grow", id: "lb-pk" }, "Permitir encerrar programas pelo celular", h("div", { class: "pn-faint" }, "Desligado por padrão. Nunca encerra processos do sistema nem o Companion.")), h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!vals.allow_proc_kill, "aria-labelledby": "lb-pk", onclick: () => { vals.allow_proc_kill = !vals.allow_proc_kill; render(); } })),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "st-delay" }, "Atraso antes de desligar (segundos)"), h("input", { id: "st-delay", class: "pn-in num", type: "number", min: 0, max: 600, step: 5, value: vals.shutdown_delay_s, onchange: (e) => { const n = parseInt(e.target.value, 10); vals.shutdown_delay_s = Number.isFinite(n) ? n : orig.shutdown_delay_s; render(); } }))),
        h("div", { class: "pn-h" }, "Trabalho"), h("div", { class: "pn-card" }, h("div", { class: "pn-row" }, h("label", { class: "pn-grow", for: "st-idle" }, "Parar de contar depois de (minutos parado)"), h("input", { id: "st-idle", class: "pn-in num", type: "number", min: 1, max: 30, value: vals.idle_min, onchange: (e) => { const n = parseInt(e.target.value, 10); vals.idle_min = Number.isFinite(n) ? n : orig.idle_min; render(); } })),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "st-mis" }, "Avisar arquivo sem salvar ou fora das pastas de clientes depois de"),
            h("select", { id: "st-mis", class: "pn-in", onchange: (e) => { vals.misplaced_min = parseInt(e.target.value, 10); render(); } }, [[0, "Desligado"], [1, "1 min"], [2, "2 min"], [5, "5 min"], [10, "10 min"], [20, "20 min"]].map(([v, t]) => h("option", { value: v, selected: vals.misplaced_min === v }, t)))),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id: "lb-unid" }, "Avisar todo dia quanto tempo ficou “Não identificado”"),
            h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!vals.unident_notice.on, "aria-labelledby": "lb-unid", onclick: () => { vals.unident_notice = { ...vals.unident_notice, on: !vals.unident_notice.on }; render(); } })),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "st-unid-at" }, "Hora do aviso diário"),
            h("input", { id: "st-unid-at", class: "pn-in", type: "time", value: vals.unident_notice.at, disabled: !vals.unident_notice.on, onchange: (e) => { if (/^\d\d:\d\d$/.test(e.target.value)) vals.unident_notice = { ...vals.unident_notice, at: e.target.value }; render(); } }))),
        h("div", { class: "pn-h" }, "Avisos importantes"), h("div", { class: "pn-card" },
          h("div", { class: "pn-faint" }, "Importante = som e balão aqui no PC, e no celular a borda pisca, o Lume vai para o centro e o balão fica grande. Fica pendente até você tocar e repete uma vez depois de 15 min."),
          ...[["misplaced_generic", "Arquivo sem salvar"], ["misplaced_outside", "Arquivo fora do lugar"], ["linkcard", "Ligar job ao card"], ["unident", "Tempo sem atribuir hoje"], ["battery", "Bateria baixa (fone, mouse)"]].map(([k, t]) => {
            const imp = vals.important.kinds.includes(k), ign = vals.important.ignore_focus.includes(k), tog = (key, on) => { const a = vals.important[key].filter((x) => x !== k); vals.important = { ...vals.important, [key]: on ? [...a, k] : a }; render(); };
            return h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow", id: "im-" + k }, t),
              h("label", { class: "pn-faint", style: "margin-right:10px" }, h("input", { type: "checkbox", checked: ign, disabled: !imp, "aria-label": t + ": ignora o modo foco", onchange: (e) => tog("ignore_focus", e.target.checked) }), " Ignora o foco"),
              h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": imp, "aria-labelledby": "im-" + k, onclick: () => tog("kinds", !imp) }));
          }),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "im-snd" }, "Som no PC"),
            h("select", { id: "im-snd", class: "pn-in", onchange: (e) => { vals.important = { ...vals.important, sound: e.target.value }; render(); } }, [["chime", "Sino curto"], ["bell", "Campainha"], ["pulse", "Três toques"]].map(([v, t]) => h("option", { value: v, selected: vals.important.sound === v }, t)))),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "im-vol" }, "Volume do som: " + vals.important.volume + "%"),
            h("input", { id: "im-vol", class: "pn-in", type: "range", min: 0, max: 100, step: 5, value: vals.important.volume, oninput: (e) => { vals.important = { ...vals.important, volume: parseInt(e.target.value, 10) }; e.target.previousSibling.textContent = "Volume do som: " + vals.important.volume + "%"; }, onchange: () => render() })),
          h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", onclick: () => call("alert_test_sound", { sound: vals.important.sound, volume: vals.important.volume }).catch(fail) }, "Testar som"))),
        h("div", { class: "pn-h" }, "Vários PCs (app no celular)"), h("div", { class: "pn-card" },
          h("div", { class: "pn-faint" }, "Para usar este PC no app junto com outros: dê um nome a ele e informe os endereços do Tailscale. Nada disso abre este PC para a internet."),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "mp-name" }, "Nome deste PC (ex.: Casa)"), h("input", { id: "mp-name", class: "pn-in", type: "text", maxlength: 30, value: vals.pc_name || "", onchange: (e) => { vals.pc_name = e.target.value.trim(); render(); } })),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "mp-base" }, "Endereço deste PC pelo Tailscale"), h("input", { id: "mp-base", class: "pn-in", type: "text", maxlength: 100, placeholder: "https://nome-deste-pc.tailnet.ts.net", value: vals.remote_base || "", onchange: (e) => { vals.remote_base = e.target.value.trim(); render(); } })),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("label", { class: "pn-grow", for: "mp-app" }, "Endereço do app (o PC de casa), se não for este"), h("input", { id: "mp-app", class: "pn-in", type: "text", maxlength: 100, placeholder: "https://pc-de-casa.tailnet.ts.net", value: (vals.allowed_origins || [])[0] || "", onchange: (e) => { const v = e.target.value.trim(); vals.allowed_origins = v ? [v] : []; render(); } }))),
        h("div", { class: "pn-h" }, "Backup"), h("div", { class: "pn-card" },
          h("div", { class: "pn-faint" }, "Uma vez por dia e ao fechar o servidor: histórico, regras, notas, tarefas, Pomodoro e botões vão para <pasta>\\Companion-backup\\AAAA-MM-DD. Ficam os últimos 30 dias."),
          vals.backup_dir !== orig.backup_dir ? h("div", { class: "pn-warn", style: "margin-top:6px" }, "Salve as alterações para usar a nova pasta.") : null,
          h("div", { class: "pn-row", style: "margin-top:8px" }, h("div", { class: "pn-grow" }, h("div", {}, "Pasta de backup"), h("div", { class: "pn-faint" }, vals.backup_dir || "Nenhuma pasta escolhida (sem backup)")),
            h("button", { class: "pn-btn", type: "button", onclick: () => pickDir("backup_dir") }, "Escolher…"),
            vals.backup_dir ? h("button", { class: "pn-btn", type: "button", onclick: () => { vals.backup_dir = ""; render(); } }, "Desligar") : null),
          h("div", { class: "pn-row", style: "margin-top:10px" }, h("div", { class: "pn-grow " + (bk.ok === false ? "pn-warn" : "pn-dim"), role: "status" },
            bk.ok ? "Último backup: " + new Date(bk.at * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) + " (" + bk.files + " arquivos)"
              : bk.ok === false ? "O último backup falhou (" + (bk.error || "erro") + "). Nova tentativa em até 1 h." : "Nenhum backup feito ainda."),
            h("button", { class: "pn-btn", type: "button", disabled: !orig.backup_dir || vals.backup_dir !== orig.backup_dir, onclick: async () => { try { bk = await call("backup_run", {}, 60000); render(); toast(bk.ok ? "Backup feito." : "O backup falhou.", { bad: !bk.ok }); } catch (e) { fail(e); } } }, "Fazer backup agora"))),
        h("div", { class: "pn-h" }, "Dota"), dotaCard(),
        h("div", { class: "pn-h" }, "Claude Code (permissões, sessões e cota)"), claudeCard(),
        h("div", { class: "pn-h" }, "Agenda (somente leitura)"), agendaCard(),
        h("div", { class: "pn-h" }, "Trello (somente leitura)"), trelloCard(),
        h("div", { class: "pn-h" }, "monday (somente leitura)"), mondayCard(),
        h("div", { class: "pn-h" }, "Exportação concluída"), h("div", { class: "pn-card" },
          h("div", { class: "pn-row" }, h("div", { class: "pn-grow", id: "lb-exp" }, "Avisar quando um arquivo exportado ficar pronto"), h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!vals.export_watch.on, "aria-labelledby": "lb-exp", onclick: () => { vals.export_watch.on = !vals.export_watch.on; render(); } })),
          h("div", { class: "pn-faint", style: "margin-top:6px" }, "Vídeos, imagens, PDF, áudio e ZIP novos nessas pastas (e subpastas até 2 níveis). O que já está lá não avisa.")),
        h("div", { class: "pn-list" }, vals.export_watch.folders.length ? vals.export_watch.folders.map((f, i) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt" }, f), h("button", { class: "pn-btn sq danger", type: "button", "aria-label": "Remover " + f, onclick: () => { vals.export_watch.folders.splice(i, 1); render(); } }, ic("trash")))) : h("div", { class: "pn-empty" }, "Nenhuma pasta de exportação.")),
        h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", disabled: vals.export_watch.folders.length >= 10, onclick: pickExport }, "Adicionar pasta…")),
        h("div", { class: "pn-h" }, "Modo foco do Pomodoro"), h("div", { class: "pn-card" },
          PM.d ? [h("div", { class: "pn-row" }, h("div", { class: "pn-grow", id: "lb-fm" }, "Segurar as notificações do PC repassadas ao celular durante o Foco"), h("button", { class: "pn-sw", type: "button", role: "switch", "aria-checked": !!PM.d.config.focus_mode, "aria-labelledby": "lb-fm", onclick: () => pomoCfg({ focus_mode: !PM.d.config.focus_mode }) })),
            h("div", { class: "pn-faint", style: "margin-top:6px" }, "Na pausa chega um resumo. Apps que sempre passam:")] : h("div", { class: "pn-dim" }, "Conectando…"),
          PM.d ? h("div", {}, (PM.d.config.focus_except || []).map((a, i) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt" }, a), h("button", { class: "pn-btn sq danger", type: "button", "aria-label": "Remover " + a, onclick: () => pomoCfg({ focus_except: PM.d.config.focus_except.filter((_, j) => j !== i) }) }, ic("trash")))),
            h("div", { class: "pn-row", style: "margin-top:8px" }, fIn, h("button", { class: "pn-btn", type: "button", onclick: addF }, "Adicionar"))) : null,
          h("div", { class: "pn-faint", style: "margin-top:10px" }, "O Windows não deixa o Companion ligar o “Foco” (Não perturbe) por programa: só pela API restrita da Microsoft. Use o botão para ligá-lo à mão."),
          h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", onclick: () => call("open_focus").catch(fail) }, "Abrir Foco do Windows"))),
        h("div", { class: "pn-h" }, "Notificações ignoradas"), h("div", { class: "pn-list" }, vals.notif_ignore.length ? vals.notif_ignore.map((a, i) => h("div", { class: "pn-li" }, h("div", { class: "pn-txt" }, a), h("button", { class: "pn-btn sq danger", type: "button", "aria-label": "Remover " + a, onclick: () => { vals.notif_ignore.splice(i, 1); render(); } }, ic("trash")))) : h("div", { class: "pn-empty" }, "Nenhum app ignorado.")),
        h("div", { class: "pn-row", style: "margin-top:8px" }, nIn, h("button", { class: "pn-btn", type: "button", onclick: addN }, "Adicionar")),
        h("div", { class: "pn-h" }, "Programas da página “Programas”"), h("div", { class: "pn-list" }, vals.shortcuts.length ? vals.shortcuts.map((s, i) => h("div", { class: "pn-li" },
          h("div", { class: "pn-txt" }, h("div", {}, s.name), h("div", { class: "pn-faint" }, (s.open || "") + (s.args ? "  " + s.args : ""))),
          h("button", { class: "pn-btn sq", type: "button", "aria-label": "Editar " + s.name, onclick: () => { editSc = { index: i, data: { name: s.name, open: s.open, args: s.args || "" } }; render(); } }, ic("edit")),
          h("button", { class: "pn-btn sq danger", type: "button", "aria-label": "Remover " + s.name, onclick: () => { vals.shortcuts.splice(i, 1); render(); } }, ic("trash")))) : h("div", { class: "pn-empty" }, "Nenhum programa.")),
        editSc ? scForm() : h("div", { class: "pn-foot" }, h("button", { class: "pn-btn", type: "button", onclick: () => { editSc = { index: null, data: {} }; render(); } }, "Adicionar programa…")),
        h("div", { class: "pn-h" }, "Backups dos aparelhos"), dbkCard(),
        h("div", { class: "pn-h" }, "Sobre"), aboutCard(),
        h("div", { class: "pn-h" }, "Rede (só leitura)"), h("div", { class: "pn-card pn-dim" }, "IP " + (net.ip || "?") + "  ·  porta " + net.port + "  ·  " + net.mode),
        h("div", { class: "pn-foot", style: "margin-top:20px" }, h("button", { class: "pn-btn primary", type: "button", disabled: !d.length, onclick: save }, "Salvar alterações"),
          h("button", { class: "pn-btn", type: "button", disabled: !d.length, onclick: () => { vals = clone(orig); editSc = null; msg.textContent = ""; render(); } }, "Desfazer"), d.length ? h("span", { class: "pn-warn" }, "Alterações não salvas") : msg));
    }
    const load = async () => {
      try { try { up.info = await call("update_info"); } catch (e) { /* ok */ }
      const c = await call("config_get"); net = c.net; bk = c.backup || {}; tr = c.trello || {}; trFill(); md = c.monday || {}; mdForm.on = !!md.on; mdForm.boards = clone(md.boards_cfg || []); try { dp = await call("dota_status"); dForm.steam = dp.steam_id || ""; } catch { dp = null; } clp = { ...(c.claude || {}), busy: "", msg: clp.msg || "" }; agp = c.agenda || {}; agForm.on = !!agp.on; agForm.notify_min = agp.notify_min || 10; agForm.sources = (agp.sources || []).map((x) => ({ id: x.id, name: x.name || "", url: "", on: x.on !== false, state: x.state })); orig = {}; KEYS.forEach((k) => { orig[k] = clone(c[k]); }); vals = clone(orig); editSc = null; render(); } catch (e) { fail(e); }
    };
    return { start: load, stop() {} };
  }

  const VIEWS = { status: statusView, tasks: tasksView, work: workView, phone: phoneView, settings: settingsView };
  go(sec);
  connectPanel();
})();

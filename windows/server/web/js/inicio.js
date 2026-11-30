"use strict";
// ---------------------------------------------------------------- Início (widgets)
// Cada widget é independente: html(dev) monta a estrutura uma vez; upd(el) só troca texto/atributos (nada de
// innerHTML a cada segundo nos controles, para o toque não se perder). Layout salvo em store "home" (celular e tablet separados).
function undoToast(msg, fn, label = "Desfazer", alt = null, ms = 4000) {
  if (lumeCap) { lumeCap.msg ||= msg; lumeCap.fn ||= fn; lumeCap.label ||= label; lumeCap.alt ||= alt; return; }
  const t = $("utoast"), b2 = $("ut-btn2"); $("ut-msg").textContent = msg; $("ut-btn").textContent = label; t.classList.remove("hidden");
  $("ut-btn").onclick = () => { clearTimeout(undoToast.t); t.classList.add("hidden"); fn(); };
  t.classList.toggle("two", !!alt); b2.classList.toggle("hidden", !alt);   // segundo botão opcional: alt = [rótulo, função]
  if (alt) { b2.textContent = alt[0]; b2.onclick = () => { clearTimeout(undoToast.t); t.classList.add("hidden"); alt[1](); }; }
  clearTimeout(undoToast.t); undoToast.t = setTimeout(() => t.classList.add("hidden"), ms);
}
const ic = (n, cls = "hi") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-${n}"/></svg>`;
const setText = (el, t) => {
  if (!el) return;
  if (el._cn) { cancelAnimationFrame(el._cn); el._cn = 0; }
  if (el.textContent === t) return;
  if (el.textContent === "" && fxOn() && fxFull() && /^\d{1,6}[^\d]{0,3}$/.test(t) && el.closest(".hw")) return fxCount(el, t);
  el.textContent = t;
};
// Líquido: número que nasce vazio (widget recém-aberto) conta de 0 até o valor em 900 ms; os updates seguintes (a cada tick) trocam direto, sem contagem
function fxCount(el, t) {
  const m = /^(\d+)(.*)$/.exec(t), to = +m[1], suf = m[2], t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(to * e) + suf;
    el._cn = k < 1 ? requestAnimationFrame(step) : 0;
  };
  el._cn = requestAnimationFrame(step); el._ct = t;
  setTimeout(() => { if (el._cn && el._ct === t) { cancelAnimationFrame(el._cn); el._cn = 0; el.textContent = t; } }, 980);   // reserva: aba em segundo plano não perde o valor final
}
const setHtml = (el, h) => { if (el && el._h !== h) { el.innerHTML = h; el._h = h; } };
const hk = (el, k) => ((el._k ||= {})[k] ||= el.querySelector(`[data-k="${k}"]`));
const setBarW = (el, pct, bad = 90) => { pct = Math.max(0, Math.min(100, +pct || 0)); el.firstElementChild.style.width = pct + "%"; el.classList.toggle("bad", pct >= bad); };
let tasksData = null;

// atalhos: ações que o servidor já tem (power lock/monitor_off, key.press). O mudo do microfone é a bolinha flutuante.
// O pequeno (P) mostra os 4 primeiros; nos outros tamanhos sobram até 6, e os que não cabem na altura ficam escondidos (hwFit).
const HOME_QUICK = [
  ["lock", "Bloquear", "lock"], ["print", "Print", "camera"], ["mon", "Desligar monitor", "monitor"], ["mute", "Silenciar som", "volume-x"],
  ["play", "Play/Pausa", "play"], ["next", "Próxima faixa", "skip-forward"],
];
const quickHtml = (z) => `<div class="hq" data-fit>${HOME_QUICK.slice(0, z === "P" || z === "L" ? 4 : 6).map(([q, l, i]) => `<button data-q="${q}" aria-label="${l}">${ic(i)}<span>${l}</span><small class="hidden"></small></button>`).join("")}</div>`;
function quickUpd(el) {
  const st = state.stats, off = !welcome.power;
  for (const b of el.querySelectorAll("[data-q]")) {
    const q = b.dataset.q; let dis = false, why = "";
    if (q === "lock" || q === "mon") { dis = off; why = "Desativado no PC"; }
    b.disabled = dis;
    const sm = b.querySelector("small"); sm.classList.toggle("hidden", !dis); setText(sm, dis ? why : "");
  }
}
function quickClick(q) {
  if (q === "mute") return act("key.press", { keys: "vol_mute" }, "Som do PC alternado");
  if (q === "play") return act("key.press", { keys: "play_pause" }, "Play/Pausa enviado");
  if (q === "next") return act("key.press", { keys: "next" }, "Próxima faixa");
  if (q === "lock") return act("power", { action: "lock" }, "Bloqueando o PC");
  if (q === "print") return act("key.press", { keys: "printscreen" }, "Print enviado");
  if (q === "mon") return act("power", { action: "monitor_off" }, "Monitor desligado");
}

// Tamanhos: P 1×1, A 1×2 (alto), L 2×1 (largo), G 2×2 (grande). Cada widget diz quais suporta (sizes), o tamanho ao adicionar (def)
// e monta o HTML próprio de cada um em html(z); upd() só troca texto/atributos e tolera elementos que o tamanho não tem.
const SZ = HG.SZ;
const SZ_NAME = { P: "Pequeno", A: "Alto", L: "Largo", G: "Grande" };
const SZ_FALL = { P: "PALG", A: "ALPG", L: "LGAP", G: "GLAP" };   // se o tamanho salvo não existe para o widget: o mais parecido
const HOME_PAGES = HG.PAGES;               // grade por modo em HG.GRID: land 3×2, tablet 4×3, port 2 colunas que rolam
// pequeno (1×1): CPU e GPU só em números
function pqUpd(el, s) {
  setText(hk(el, "cpu"), Math.round(s.cpu) + "%");
  el.querySelector('[data-m="gpu"]').classList.toggle("hidden", !s.gpu); if (s.gpu) setText(hk(el, "gpu"), Math.round(s.gpu.util) + "%");
}
const meterHtml = (k, label) => `<div class="hmeter" data-m="${k}"><span>${label}</span><div class="hbar" data-k="${k}b"><i></i></div><b data-k="${k}"></b></div>`;
const HOME_W = {
  now: {
    name: "Tocando", icon: "headphones", sizes: "PALG", def: "A",
    html(z) {
      const art = `<div class="hart" data-k="art">${ic("headphones")}</div>`, prog = '<div class="hbar" data-k="prog"><i></i></div>';
      const times = '<div class="htimes"><span data-k="pos"></span><span data-k="dur"></span></div>';
      const play = `<button class="hplay" data-a="play" aria-label="Tocar ou pausar">${ic("play")}</button>`;
      const ctl = `<div class="hctl"><button data-a="prev" aria-label="Anterior">${ic("skip-back")}</button>${play}<button data-a="next" aria-label="Próxima">${ic("skip-forward")}</button></div>`;
      const meta = (alb) => `<div class="hmeta"><div class="hti" data-k="title"></div><div class="har" data-k="artist"></div>${alb ? '<div class="hal" data-k="album"></div>' : ""}</div>`;
      if (z === "P") return `<div class="pq pqn" data-clip><div class="pqn-top">${art}${play}</div>${meta(false)}${prog}</div>`;
      if (z === "L") return `<div class="hnow">${art}<div class="hmeta"><div class="hti" data-k="title"></div><div class="har" data-k="artist"></div>${prog}${times}</div>${ctl}</div>`;
      return `<div class="hw-t"><span>Tocando</span><span data-k="app"></span></div><div class="hnow big">${art}${meta(true)}</div>${prog}${times}${ctl}`;
    },
    ready: () => !!state.now,
    upd(el) {
      const m = state.now.media;
      setText(hk(el, "title"), m ? m.title || "(sem título)" : "Nada tocando");
      setText(hk(el, "artist"), m ? (m.artist || m.album || "") : "Abra uma música ou vídeo no PC");
      setText(hk(el, "album"), m && m.artist ? m.album || "" : "");
      setText(hk(el, "pos"), m ? fmtTime(mediaPos()) : ""); setText(hk(el, "dur"), m && m.dur ? fmtTime(m.dur) : "");
      setText(hk(el, "app"), m?.app || "");
      const art = m?.art && state.art[m.art], a = hk(el, "art");
      a.style.backgroundImage = art ? `url(${art})` : ""; a.classList.toggle("has", !!art); artGlow(a, art);
      const pr = hk(el, "prog"), dur = m?.dur || 0; if (pr) setBarW(pr, dur ? (mediaPos() / dur) * 100 : 0, 101);
      el.querySelector('[data-a="play"] use').setAttribute("href", m?.status === "playing" ? "#ic-pause" : "#ic-play");
      const pv = el.querySelector('[data-a="prev"]'), nx = el.querySelector('[data-a="next"]');
      if (pv) pv.disabled = m ? !m.can_prev : false;
      if (nx) nx.disabled = m ? !m.can_next : false;
    },
  },
  tasks: {
    name: "Tarefas", icon: "check-check", sizes: "PALG", def: "A",
    html(z) {
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Tarefas</span><span data-k="cnt"></span></div><div class="hmain"><b data-k="n"></b><span data-k="nl"></span></div><div class="hbar" data-k="bar"><i></i></div><div class="htk-list pq-list" data-k="list" data-clip></div></div>';
      if (z === "L") return '<div class="htk-l"><div data-k="ring"></div><div class="htk-list" data-k="list"></div></div>';
      const head = '<div class="hw-t"><span>Tarefas</span><span data-k="cnt"></span></div>', list = '<div class="htk-list" data-k="list" data-fit></div>';
      return z === "G" ? `${head}<div class="htk-head"><div data-k="ring"></div><div class="htk-n" data-k="lbl"></div></div>${list}`
        : `${head}<div class="hbar" data-k="bar"><i></i></div>${list}`;
    },
    ready: () => !!tasksData,
    upd(el) {
      const z = el.dataset.z, d = tasksData, items = d.items || [], total = d.total ?? items.length, done = d.done ?? items.filter((t) => t.done).length;
      const pend = items.filter((t) => !t.done), pct = total ? (done / total) * 100 : 0;
      if (z === "P") { setText(hk(el, "n"), !total ? "–" : String(pend.length)); setText(hk(el, "nl"), !total ? "sem tarefas" : !pend.length ? "tudo feito" : pend.length === 1 ? "falta" : "faltam"); }   // pequeno: quantas faltam (destaque), barra e as próximas que couberem
      setText(hk(el, "cnt"), total ? `${done} de ${total}` : "");
      if (z === "L" || z === "G") {
        ringUpd(hk(el, "ring"), pct, "--accent-fill, var(--p)", total ? String(pend.length) : "–", total ? "faltam" : "", total ? `${pend.length} tarefas pendentes` : "Sem tarefas");
        setText(hk(el, "lbl"), !total ? "" : !pend.length ? "Tudo feito!" : pend.length === 1 ? "Só falta 1!" : `Faltam ${pend.length}`);
      } else setBarW(hk(el, "bar"), pct, 101);
      const n = el.closest(".pager") && z !== "L" ? 8 : { P: 3, A: 3, L: 2, G: 5 }[z];
      setHtml(hk(el, "list"), !total ? '<div class="hw-na">Nenhuma tarefa. Adicione pelo painel do PC.</div>'
        : !pend.length ? `<div class="htk-done">${ic("check-check")}Tudo feito!</div>`
        : pend.slice(0, n).map((t) => `<div class="trow" data-id="${esc(t.id)}" role="checkbox" aria-checked="false" tabindex="0"><span class="tbox"></span><span class="ttx">${esc(t.text)}</span></div>`).join(""));
    },
  },
  trello: {
    name: "Trello", icon: "layout-grid", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="htr-3"><div data-k="ctf" data-c="todo"><b data-k="nf">–</b><span><i class="trd"></i>A fazer</span></div><div data-c="run"><b data-k="ne">–</b><span><i class="trd"></i>Em execução</span></div><div data-c="done"><b data-k="np">–</b><span><i class="trd"></i>Pronto hoje</span></div></div>', title = '<div class="hw-t"><span>Trello</span><span data-k="cnt"></span></div>';
      if (z === "P") return `<div class="pq" data-clip><div class="hw-t"><span>Trello</span><span data-k="cnt"></span></div>${head}<div class="trw pq-tr" data-k="list" data-trw></div><div class="hsub1 htr-cnt" data-k="grp"></div></div>`;
      if (z === "L") return `<div class="htr-l">${head}<div class="trw" data-k="list" data-trw></div></div>`;
      if (z === "G") return `${title}<div class="hcols"><div class="hcol">${head}<div class="hsub1 htr-cnt" data-k="grp"></div></div><div class="hcol"><div class="trw" data-k="list" data-trw></div></div></div>`;
      return `${title}${head}<div class="hsub1 htr-cnt" data-k="grp"></div><div class="trw" data-k="list" data-trw></div>`;
    },
    ready: () => !!trData,
    upd(el) {
      const d = trData, z = el.dataset.z, f = d.todo || { state: "off", items: [], count: 0 }, ne = trSum(d), np = d.done ? d.done.today : 0;
      const off = !d.on ? "Desligado" : d.state === "bad_cred" ? "Credencial inválida" : d.state === "waiting" ? "Carregando…" : "";
      const late = d.counts.overdue + f.items.filter((x) => x.late).length;
      el.classList.toggle("htr-nof", f.state === "off");
      setText(hk(el, "nf"), off || f.state === "missing" ? "–" : String(f.count));
      setText(hk(el, "ne"), off ? "–" : String(ne));
      setText(hk(el, "np"), off ? "–" : String(np));
      el.classList.toggle("htr-late", !!late && !off);
      setText(hk(el, "cnt"), off || !late ? "" : `${late} ${late === 1 ? "atrasado" : "atrasados"}`);
      const grp = off ? off : f.state === "missing" ? (f.day ? "Sem lista de hoje (DIA " + f.day + ")" : "A fazer: lista não encontrada") : d.done && d.done.week ? `Pronto: semana ${d.done.week} · mês ${d.done.month}` : "";
      setText(hk(el, "grp"), grp);
      const pg = !!el.closest(".pager");
      setHtml(hk(el, "list"), off ? "" : trwHtml(d, pg ? 99 : 3) || `<div class="hw-na">${esc(d.state === "ok" ? trEmpty(d) : "Nenhum card.")}</div>`);
    },
  },
  monday: {
    name: "monday", icon: "layout-grid", sizes: "PALG", def: "A",
    html(z) {   // mesmo markup e CSS do Trello (só leitura); A fazer some quando não há nada marcado/lido
      const head = '<div class="htr-3"><div data-k="ctf" data-c="todo"><b data-k="nf">–</b><span><i class="trd"></i>A fazer</span></div><div data-c="run"><b data-k="ne">–</b><span><i class="trd"></i>Em execução</span></div><div data-c="done"><b data-k="np">–</b><span><i class="trd"></i>Pronto hoje</span></div></div>', title = '<div class="hw-t"><span>monday</span><span data-k="cnt"></span></div>';
      if (z === "P") return `<div class="pq" data-clip><div class="hw-t"><span>monday</span><span data-k="cnt"></span></div>${head}<div class="trw pq-tr" data-k="list" data-trw></div><div class="hsub1 htr-cnt" data-k="grp"></div></div>`;
      if (z === "L") return `<div class="htr-l">${head}<div class="trw" data-k="list" data-trw></div></div>`;
      if (z === "G") return `${title}<div class="hcols"><div class="hcol">${head}<div class="hsub1 htr-cnt" data-k="grp"></div></div><div class="hcol"><div class="trw" data-k="list" data-trw></div></div></div>`;
      return `${title}${head}<div class="hsub1 htr-cnt" data-k="grp"></div><div class="trw" data-k="list" data-trw></div>`;
    },
    ready: () => !!mdData,
    upd(el) {
      const d = mdData, td = (d.todo && d.todo.items) || [], ne = trSum(d), np = d.done ? d.done.today : 0;
      const off = !d.on ? "Desligado" : d.state === "bad_cred" ? "Token inválido" : d.state === "waiting" ? "Carregando…" : "";
      const late = d.counts.overdue + td.filter((x) => x.due && x.due < d.today).length;
      el.classList.toggle("htr-nof", !td.length);
      setText(hk(el, "nf"), off ? "–" : String(td.length));
      setText(hk(el, "ne"), off ? "–" : String(ne));
      setText(hk(el, "np"), off ? "–" : String(np));
      el.classList.toggle("htr-late", !!late && !off);
      setText(hk(el, "cnt"), off || !late ? "" : `${late} ${late === 1 ? "atrasado" : "atrasados"}`);
      setText(hk(el, "grp"), off ? off : d.done && d.done.week ? `Pronto: semana ${d.done.week} · mês ${d.done.month}` : "");
      const pg = !!el.closest(".pager");
      setHtml(hk(el, "list"), off ? "" : trwHtml(d, pg ? 99 : 3, "md") || `<div class="hw-na">${esc(d.state === "ok" ? "Nenhum item seu em execução ou a fazer." : "Nenhum item.")}</div>`);
    },
  },
  pcquick: {
    name: "PC e atalhos", icon: "activity", sizes: "PAG", def: "A",
    html(z) {
      const meters = `${meterHtml("cpu", "CPU")}${meterHtml("gpu", "GPU")}${meterHtml("ram", "Mem.")}<div class="hsub1" data-k="temps"></div>`;
      const head = '<div class="hw-t"><span>PC</span><span data-k="host"></span></div>';
      if (z === "P") return `<div class="pq" data-clip>${head}${meters}</div>`;
      return z === "G" ? `${head}<div class="hcols"><div class="hcol">${meters}</div><div class="hcol hcol-q">${quickHtml(z)}</div></div>` : `${head}${meters}${quickHtml(z)}`;
    },
    ready: () => !!state.stats,
    upd(el) {
      const s = state.stats, g = s.gpu, sen = s.sensors;
      setText(hk(el, "host"), welcome.host || "");
      for (const [k, v, c] of [["cpu", s.cpu, "--chart-cpu"], ["gpu", g?.util, "--chart-gpu"], ["ram", s.ram_pct, "--chart-mem"]]) {
        const row = el.querySelector(`[data-m="${k}"]`); row.classList.toggle("hidden", k === "gpu" && !g);
        if (k === "gpu" && !g) continue;
        const b = hk(el, k + "b"); b.style.setProperty("--c", `var(${c})`); setBarW(b, v); setText(hk(el, k), Math.round(v) + "%");
      }
      const tt = [sen?.cpu_temp != null ? "CPU " + Math.round(sen.cpu_temp) + " °C" : "", g?.temp != null ? "GPU " + Math.round(g.temp) + " °C" : ""].filter(Boolean).join(" · ");
      setText(hk(el, "temps"), tt); hk(el, "temps").classList.toggle("hidden", !tt);
      quickUpd(el);
    },
  },
};
// ---- gráficos em SVG desenhado aqui (sem biblioteca): usam o histórico de 60 s que renderStats já mantém (hist.*)
const LC_W = 240, LC_H = 80;
// gráfico de linhas: o SVG nasce uma vez; a cada tick só mudam os atributos points (sem histórico suficiente = só os pontos que existem)
function lineUpd(box, series, max, label) {
  const key = series.map((x) => x.color + (x.fill ? "f" : "")).join();
  if (box._lk !== key) {
    box._lk = key;
    box.innerHTML = `<svg class="hchart" viewBox="0 0 ${LC_W} ${LC_H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">${[25, 50, 75].map((p) => `<line x1="0" x2="${LC_W}" y1="${LC_H * p / 100}" y2="${LC_H * p / 100}" class="hgrid"/>`).join("")}${series.map((x) => `${x.fill ? `<polygon class="harea" style="fill:var(${x.color})"/>` : ""}<polyline class="hline" style="stroke:var(${x.color})"/>`).join("")}</svg>`;
    box._ln = [...box.querySelectorAll("polyline")]; box._ar = [...box.querySelectorAll("polygon")];
  }
  const step = LC_W / (HIST_N - 1), top = max || Math.max(1, ...series.flatMap((x) => x.data));
  let a = 0;
  series.forEach((x, k) => {
    const d = x.data, x0 = LC_W - (d.length - 1) * step;
    const pts = d.length < 2 ? "" : d.map((v, i) => `${(x0 + i * step).toFixed(1)},${(LC_H - 1.5 - (Math.min(v, top) / top) * (LC_H - 4)).toFixed(1)}`).join(" ");
    box._ln[k].setAttribute("points", pts);
    if (x.fill) box._ar[a++].setAttribute("points", pts ? `${x0.toFixed(1)},${LC_H} ${pts} ${LC_W},${LC_H}` : "");
  });
  box.firstChild?.setAttribute("aria-label", label);
}
const shortDur = (s) => (s >= 3600 ? Math.round(s / 360) / 10 + "h" : s >= 60 ? Math.round(s / 60) + "m" : "");
function barChart(vals, labels, hi, color, w, label, H = 100) {
  w = Math.max(120, Math.round(w || 200)); const n = vals.length, gap = 6, bw = (w - gap * (n - 1)) / n, top = Math.max(3600, ...vals), ch = H - 14 - 16;
  const bars = vals.map((v, i) => {
    const h = Math.max(v > 0 ? 2 : 0, (v / top) * ch), x = i * (bw + gap), y = 14 + ch - h;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="hbarr" style="fill:var(${color});opacity:${i === hi ? 1 : .55}"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" class="hbt">${shortDur(v)}</text><text x="${(x + bw / 2).toFixed(1)}" y="${H - 3}" class="hbl${i === hi ? " now" : ""}">${esc(labels[i])}</text>`;
  }).join("");
  return `<svg class="hbars" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="${label}">${bars}</svg>`;
}
function ringSvg(pct, color, txt, sub, label) {
  const r = 42, C = 2 * Math.PI * r, off = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `<svg class="hring" viewBox="0 0 100 100" role="img" aria-label="${label}"><circle cx="50" cy="50" r="${r}" class="hring-t"/>
    <circle cx="50" cy="50" r="${r}" class="hring-f" style="stroke:var(${color});stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${off.toFixed(1)}" transform="rotate(-90 50 50)"/>
    <text x="50" y="${sub ? 50 : 57}" class="hring-x">${esc(txt)}</text>${sub ? `<text x="50" y="68" class="hring-s">${esc(sub)}</text>` : ""}</svg>`;
}
// anel persistente: o SVG nasce uma vez; depois só mudam o arco e os textos
function ringUpd(box, pct, color, txt, sub, label) {
  const key = color + "|" + (sub ? 1 : 0);
  if (box._rk !== key) {
    box.innerHTML = ringSvg(pct, color, txt, sub, label); box._rk = key;
    const sv = box.firstChild; box._rf = sv.querySelector(".hring-f"); box._rx = sv.querySelector(".hring-x"); box._rs = sv.querySelector(".hring-s");
    if (fxOn() && fxFull() && box.closest(".hw")) {   // Líquido: o anel cresce do vazio até o valor
      const to = box._rf.style.strokeDashoffset; box._rf.style.strokeDashoffset = (2 * Math.PI * 42).toFixed(1); void box._rf.getBoundingClientRect();
      requestAnimationFrame(() => { if (box._rf) box._rf.style.strokeDashoffset = to; });
    }
    return;
  }
  const C = 2 * Math.PI * 42;
  box._rf.style.strokeDashoffset = (C * (1 - Math.max(0, Math.min(100, pct)) / 100)).toFixed(1);
  setText(box._rx, txt); if (box._rs) setText(box._rs, sub); box.firstChild.setAttribute("aria-label", label);
}
const legend = (c, name, val) => `<span class="hleg"><i style="background:var(${c})"></i><b>${name}</b> ${val}</span>`;
const NA = '<div class="hw-na">Indisponível neste PC</div>';
const clientColor = (i) => `--chart-${(i % 5) + 1}`;
const homeNotif = [];
let nsSeq = 0;
function homeNotifPush(m) { const r = { id: ++nsSeq, app: m.app || "", title: m.title || "", body: m.body || "", go: m.go || "", time: new Date().toTimeString().slice(0, 5), ts: Date.now(), tfull: m.title_full || "", bfull: m.body_full || "" }; homeNotif.unshift(r); homeNotif.length = Math.min(homeNotif.length, 8); homeUpd("notif"); return r; }
const homeData = { work: null, week: null, hist: null, t: { work: 0, hist: 0 }, busy: false };

Object.assign(HOME_W, {
  cpu: {
    name: "CPU e GPU", icon: "gauge", sizes: "PALG", def: "A",
    html(z) {
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>CPU</span><span data-k="ghz"></span></div><div class="hmain"><b data-k="cpu"></b><span data-k="cput"></span></div><div class="pq-fill hchartbox" data-k="chart"></div><div class="hsub1" data-k="l2"></div></div>';
      if (z === "L") return '<div class="hw-t"><span>CPU e GPU</span><span>60 s</span></div><div class="hl2"><div class="hl2-n"><div class="hmain"><b data-k="cpu"></b><span>CPU</span></div><div class="hsub1" data-k="l2"></div></div><div class="hchartbox" data-k="chart"></div></div>';
      return `<div class="hw-t"><span>CPU e GPU</span><span>60 s</span></div><div class="hchartbox" data-k="chart"></div><div class="hscale"><span>−60 s</span><span>100%</span><span>agora</span></div><div class="hlegs" data-k="legs"></div>`;
    },
    ready: () => !!state.stats,
    upd(el) {
      const s = state.stats, g = s.gpu, sen = s.sensors, z = el.dataset.z;
      if (z === "P" || z === "L") {
        setText(hk(el, "cpu"), Math.round(s.cpu) + "%");
        setText(hk(el, "l2"), g ? "GPU " + Math.round(g.util) + "%" + (z === "P" && g.temp != null ? " · " + Math.round(g.temp) + " °C" : "") : "GPU indisponível");
        if (z === "P") { setText(hk(el, "cput"), sen?.cpu_temp != null ? Math.round(sen.cpu_temp) + " °C" : ""); setText(hk(el, "ghz"), s.cpu_mhz ? (s.cpu_mhz / 1000).toFixed(1) + " GHz" : ""); }
        const series = [{ data: hist.cpu, color: "--chart-cpu", fill: true }]; if (g) series.push({ data: hist.gpu, color: "--chart-gpu", fill: true });
        lineUpd(hk(el, "chart"), series, 100, "CPU e GPU nos últimos 60 segundos"); return;
      }
      const series = [{ data: hist.cpu, color: "--chart-cpu", fill: true }]; if (g) series.push({ data: hist.gpu, color: "--chart-gpu", fill: true });
      lineUpd(hk(el, "chart"), series, 100, "CPU e GPU nos últimos 60 segundos");
      const cpuL = [Math.round(s.cpu) + "%", sen?.cpu_temp != null ? Math.round(sen.cpu_temp) + " °C" : "", s.cpu_mhz ? (s.cpu_mhz / 1000).toFixed(2) + " GHz" : ""].filter(Boolean).join(" · ");
      const gpuL = g ? [Math.round(g.util) + "%", Math.round(g.temp) + " °C", g.power != null ? Math.round(g.power) + " W" : "", g.fan != null ? `ventoinha ${Math.round(g.fan)}%` : ""].filter(Boolean).join(" · ") : "";
      const fans = (sen?.fans || []).slice(0, 2).map((f) => `${esc(f.name)} ${f.rpm} RPM`).join(" · ");
      setHtml(hk(el, "legs"), `<div>${legend("--chart-cpu", "CPU", esc(cpuL))}</div>${fans ? `<div class="hw-sub">${fans}</div>` : ""}
        ${g ? `<div>${legend("--chart-gpu", "GPU", esc(gpuL))}</div>` : '<div class="hw-sub">GPU: indisponível neste PC</div>'}
        ${sen ? "" : '<div class="hw-sub">Temperatura e ventoinhas da CPU: indisponível neste PC</div>'}`);
    },
  },
  net: {
    name: "Rede", icon: "arrow-right-left", sizes: "PALG", def: "A",
    html(z) {
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Rede</span><span data-k="ping"></span></div><div class="hmain"><b data-k="dn"></b><span>↓</span></div><div class="hsub1" data-k="l2"></div><div class="pq-fill hchartbox" data-k="chart"></div><div class="hsub1" data-k="pk"></div></div>';
      if (z === "L") return '<div class="hw-t"><span>Rede</span><span data-k="ping"></span></div><div class="hl2"><div class="hl2-n"><div class="hmain"><b data-k="dn"></b><span>↓</span></div><div class="hsub1" data-k="l2"></div></div><div class="hchartbox" data-k="chart"></div></div>';
      return '<div class="hw-t"><span>Rede</span><span data-k="ping"></span></div><div class="hchartbox" data-k="chart"></div><div class="hscale"><span>−60 s</span><span data-k="pk"></span><span>agora</span></div><div class="hlegs" data-k="legs"></div><div class="hchartbox hfoot hping" data-k="pchart"></div>';
    },
    ready: () => !!state.stats,
    upd(el) {
      const s = state.stats, top = Math.max(1e5, ...hist.down, ...hist.up), z = el.dataset.z;
      const ping = !s.ping ? "" : s.ping.ok ? s.ping.ms + " ms" : "sem internet";
      if (z === "P" || z === "L") {
        setText(hk(el, "dn"), fmtBytes(s.net_down, true)); setText(hk(el, "l2"), "↑ " + fmtBytes(s.net_up, true));
        if (z === "P") setText(hk(el, "pk"), "pico " + fmtBytes(top, true));
        setText(hk(el, "ping"), ping);
        lineUpd(hk(el, "chart"), [{ data: hist.down, color: "--chart-down", fill: true }, { data: hist.up, color: "--chart-up" }], top, "Rede nos últimos 60 segundos"); return;
      }
      lineUpd(hk(el, "chart"), [{ data: hist.down, color: "--chart-down", fill: true }, { data: hist.up, color: "--chart-up" }], top, "Rede nos últimos 60 segundos");
      setText(hk(el, "pk"), "pico " + fmtBytes(top, true));
      setText(hk(el, "ping"), ping);
      lineUpd(hk(el, "pchart"), [{ data: hist.ping, color: "--chart-gpu", fill: true }], 0, "Ping nos últimos 60 segundos");
      setHtml(hk(el, "legs"), `<div>${legend("--chart-down", "Baixando", fmtBytes(s.net_down, true))}</div><div>${legend("--chart-up", "Enviando", fmtBytes(s.net_up, true))}</div><div class="hw-sub">pico ${fmtBytes(top, true)}${ping ? " · ping " + ping : ""}</div>`);
    },
  },
  mem: {
    name: "Memória e discos", icon: "layers", sizes: "PALG", def: "A",
    html: (z) => z === "P" ? '<div class="pq" data-clip><div class="hw-t"><span>Memória</span></div><div class="hringbox pq-fill" data-k="ring"></div><div class="hsub1 hcen" data-k="txt"></div><div data-k="disk"></div></div>'
      : `<div class="hw-t"><span>Memória</span><span data-k="txt"></span></div><div class="hmem"><div class="hringbox" data-k="ring"></div><div data-k="disks" data-fit></div></div><div class="hchartbox hfoot" data-k="rchart"></div>`,
    ready: () => !!state.stats,
    upd(el) {
      const s = state.stats, z = el.dataset.z;
      setText(hk(el, "txt"), `${fmtBytes(s.ram_used)} / ${fmtBytes(s.ram_total)}`);
      if (z !== "P") lineUpd(hk(el, "rchart"), [{ data: hist.ram, color: "--chart-mem", fill: true }], 100, "Memória em uso nos últimos 60 segundos");
      ringUpd(hk(el, "ring"), s.ram_pct, "--chart-mem", Math.round(s.ram_pct) + "%", z === "P" ? "" : "em uso", `Memória em uso: ${Math.round(s.ram_pct)}%`);
      if (z === "P") { const dk = (s.disks || []).reduce((a, d) => (!a || d.pct > a.pct ? d : a), null); setHtml(hk(el, "disk"), dk ? `<div class="hmeter" title="${esc(fmtBytes(dk.used))} / ${esc(fmtBytes(dk.total))}"><span>${esc(dk.name)}</span><div class="hbar${dk.pct >= 90 ? " bad" : ""}"><i style="width:${Math.round(dk.pct)}%"></i></div><b>${Math.round(dk.pct)}%</b></div>` : ""); return; }
      setHtml(hk(el, "disks"), (s.disks || []).slice(0, el.closest(".pager") && (z === "A" || z === "G") ? 8 : z === "L" ? 2 : z === "G" ? 4 : 3).map((d) => `<div class="hmeter" title="${esc(fmtBytes(d.used))} / ${esc(fmtBytes(d.total))}"><span>${esc(d.name)}</span><div class="hbar${d.pct >= 90 ? " bad" : ""}"><i style="width:${Math.round(d.pct)}%"></i></div><b>${Math.round(d.pct)}%</b></div>`).join(""));
    },
  },
  work: {
    name: "Trabalho na semana", icon: "briefcase", sizes: "PALG", def: "L",
    html(z) {
      const head = '<div class="hw-t"><span>Trabalho</span><span data-k="tot"></span></div>';
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Trabalho</span><span data-k="td"></span></div><div class="hmain"><b data-k="tot"></b><span>na semana</span></div><div class="pq-fill hchartbox" data-k="chart"></div><div class="hsub1" data-k="top"></div></div>';
      if (z === "G") return `${head}<div class="hcols"><div class="hcol"><div class="hmain"><b data-k="tot2"></b><span>na semana</span></div><div class="hsub1" data-k="td"></div><div class="hlegs" data-k="legs"></div></div><div class="hcol"><div class="hchartbox" data-k="chart"></div><div data-k="stack"></div></div></div>`;
      return `${head}<div class="hchartbox" data-k="chart"></div><div data-k="stack"></div><div class="hlegs" data-k="legs"></div>`;
    },
    ready: () => !welcome.features?.work || !!homeData.week,
    upd(el) {
      if (!welcome.features?.work) { setHtml(hk(el, "chart"), NA); setText(hk(el, "tot"), "–"); return; }
      const w = homeData.week, L = el.dataset.z === "L";
      setText(hk(el, "tot"), w.total_s ? humanDur(w.total_s) + (el.dataset.z === "P" ? "" : " na semana") : el.dataset.z === "P" ? "0 min" : "");
      setText(hk(el, "tot2"), w.total_s ? humanDur(w.total_s) : "0 min");
      const td = homeData.work ? "Hoje " + humanDur(homeData.work.today_s) : ""; setText(hk(el, "td"), td); hk(el, "td")?.classList.toggle("hidden", !td);
      if (el.dataset.z === "P") {   // pequeno: as 7 barras da semana crescem com a altura; embaixo o cliente que mais pesou
        const ch = hk(el, "chart");
        if (!w.total_s) { setHtml(ch, '<div class="hw-na">Nenhum tempo nesta semana</div>'); setText(hk(el, "top"), ""); return; }
        setHtml(ch, barChart(w.days.map((d) => d.s), w.days.map((d) => d.d), w.days.findIndex((d) => d.today), "--chart-cpu", ch.clientWidth, "Horas trabalhadas por dia nesta semana", Math.max(56, ch.clientHeight)));
        const c0 = w.clients[0]; setText(hk(el, "top"), c0 ? `${c0.client} · ${humanDur(c0.s)}` : ""); return;
      }
      if (!w.total_s) { setHtml(hk(el, "chart"), '<div class="hw-na">Nenhum tempo nesta semana</div>'); setHtml(hk(el, "stack"), ""); setHtml(hk(el, "legs"), ""); return; }
      const cw = hk(el, "chart").clientWidth;
      setHtml(hk(el, "chart"), barChart(w.days.map((d) => d.s), w.days.map((d) => d.d), w.days.findIndex((d) => d.today), "--chart-cpu", cw, "Horas trabalhadas por dia nesta semana", L ? Math.max(72, el.closest(".pager") ? hk(el, "chart").clientHeight : 0) : el.dataset.z === "G" ? 130 : 100));
      // distribuição por cliente: o servidor só devolve o total semanal de cada um (não por dia), então é uma barra única
      const cl = w.clients, nt = L ? 2 : 4, top = cl.slice(0, nt), rest = cl.slice(nt).reduce((a, c) => a + c.s, 0), tot = w.total_s || 1;
      let x = 0;
      const seg = [...top.map((c, i) => [c.s, clientColor(i)]), ...(rest ? [[rest, "--surface-3, var(--p4)"]] : [])];
      setHtml(hk(el, "stack"), L ? "" : `<svg class="hstack" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="Distribuição por cliente">${seg.map(([s, c]) => { const wd = (s / tot) * 100, r = `<rect x="${x.toFixed(2)}" width="${wd.toFixed(2)}" height="10" style="fill:var(${c})"/>`; x += wd; return r; }).join("")}</svg>`);
      setHtml(hk(el, "legs"), top.map((c, i) => `<span class="hleg"><i style="background:var(${clientColor(i)})"></i><b>${esc(c.client)}</b> ${humanDur(c.s)}</span>`).join("") + (rest && !L ? `<span class="hleg"><i style="background:var(--surface-3, var(--p4))"></i><b>Outros</b> ${humanDur(rest)}</span>` : ""));
    },
  },
  today: {
    name: "Hoje", icon: "history", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="hw-t"><span>Hoje</span><span data-k="date"></span></div>';
      if (z === "P") return `<div class="pq" data-clip>${head}<div class="pq-two" data-k="two"></div><div class="pq-cl" data-k="cl" data-clip></div><div class="hsub1" data-k="sub2"></div></div>`;
      if (z === "G") return `${head}<div class="hcols"><div class="hcol" data-k="wk"></div><div class="hcol" data-k="gm"></div></div>`;
      return `${head}<div data-k="body"${z === "A" ? " data-fit" : ""}></div>`;
    },
    ready: () => !!state.games || !!homeData.work || !welcome.features?.work,
    upd(el) {
      const g = state.games, wk = homeData.work, z = el.dataset.z, hasW = !!(welcome.features?.work && wk), pg = !!el.closest(".pager");
      setText(hk(el, "date"), state.stats?.date?.slice(0, 5) || "");
      const wS = hasW ? humanDur(wk.today_s) : null;
      const gS = g ? (() => { const x = g.game ? g.game.today_s : g.today_s; return x ? humanDur(x + (performance.now() - state.gamesT) / 1000) : "0 min"; })() : null;
      const cl = hasW ? wk.today || [] : [];
      const big = (v, lab) => `<div class="hmain"><b>${v}</b><span>${lab}</span></div>`;
      if (z === "P") {   // dois números (trabalho | jogos), o cliente que mais pesou hoje e o jogo aberto
        const col = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
        setHtml(hk(el, "two"), (wS != null ? col(wS, "trabalho") : "") + (gS != null ? col(gS, "jogos") : "") || '<div class="hw-na">Nada contado hoje</div>');
        setHtml(hk(el, "cl"), cl.slice(0, 6).map((r) => `<div class="row"><span>${esc(r.client)}</span><span>${humanDur(r.s)}</span></div>`).join("")); setText(hk(el, "sub2"), g?.game ? "Jogando: " + g.game.name : ""); return;
      }
      if (z === "G") {
        setHtml(hk(el, "wk"), wS != null ? big(wS, "trabalho hoje") + `<div class="hlist" data-fit>${cl.slice(0, 8).map((r) => `<div class="row"><span>${esc(r.client)}</span><span>${humanDur(r.s)}</span></div>`).join("") || '<div class="hw-sub">Nenhum cliente hoje</div>'}</div>` : '<div class="hw-na">Trabalho: indisponível neste PC</div>');
        setHtml(hk(el, "gm"), gS != null ? big(gS, "jogos hoje") + (g.game ? `<div class="hsub1">${gic(g.game.icon)}${esc(g.game.name)}</div>` : '<div class="hw-sub">Nenhum jogo aberto</div>') : '<div class="hw-na">Jogos: indisponível</div>');
        hydrateIcons(hk(el, "gm")); return;
      }
      if (z === "L") { setHtml(hk(el, "body"), `<div class="htd2">${wS != null ? `<div>${big(wS, "trabalho")}</div>` : ""}${gS != null ? `<div>${big(gS, "jogos")}</div>` : ""}</div>` || '<div class="hw-na">Nada contado hoje</div>'); return; }
      const rows = [];
      if (wS != null) rows.push(`<div class="hbig"><span>Trabalho</span><b>${wS}</b></div>` + cl.slice(0, pg ? 6 : 3).map((r) => `<div class="row"><span>${esc(r.client)}</span><span>${humanDur(r.s)}</span></div>`).join(""));
      if (gS != null) rows.push(`<div class="hbig"><span>Jogando</span><b>${gS}</b></div>`);
      setHtml(hk(el, "body"), rows.join("") || '<div class="hw-na">Nada contado hoje</div>');
    },
  },
  procs: {
    name: "Mais pesados agora", icon: "list-video", sizes: "PALG", def: "A",
    html(z) {
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Mais pesados</span><span>CPU</span></div><div class="pq-pl" data-k="list" data-clip></div></div>';
      return `<div class="hw-t"><span>Mais pesados agora</span><span>CPU</span></div><div data-k="list"${z === "A" ? " data-fit" : z === "G" ? " data-fit" : ""}></div>`;
    },
    ready: () => !!state.stats,
    upd(el) {
      const z = el.dataset.z, ps = state.stats.procs || [];
      if (z === "P") {
        setHtml(hk(el, "list"), ps.slice(0, 5).map((p) => `<div class="hproc" ${pkAttr(p)}><span>${gic(p.icon)}${esc(p.name)}</span><span>${p.cpu.toFixed(0)}%</span><div class="hbar" style="--c:var(--chart-cpu)"><i style="width:${Math.max(2, Math.min(100, p.cpu))}%"></i></div></div>`).join("") || '<div class="hw-na">Sem dados</div>');
        hydrateIcons(hk(el, "list")); return;
      }
      if (z === "L") {
        setHtml(hk(el, "list"), ps.slice(0, 3).map((p) => `<div class="hp3" ${pkAttr(p)}><b>${p.cpu.toFixed(0)}%</b><span>${gic(p.icon)}${esc(p.name)}</span><small>${fmtBytes(p.mem)}</small></div>`).join("") || '<div class="hw-na">Sem dados</div>');
        hydrateIcons(hk(el, "list")); return;
      }
      setHtml(hk(el, "list"), ps.slice(0, z === "G" ? 8 : 5).map((p) => `<div class="hproc" ${pkAttr(p)}><span>${gic(p.icon)}${esc(p.name)}</span><span>${p.cpu.toFixed(1)}% · ${fmtBytes(p.mem)}</span><div class="hbar" style="--c:var(--chart-cpu)"><i style="width:${Math.max(2, Math.min(100, p.cpu))}%"></i></div></div>`).join("") || '<div class="hw-na">Sem dados</div>');
      hydrateIcons(hk(el, "list"));
    },
  },
  games: {
    name: "Jogos", icon: "gamepad-2", sizes: "PALG", def: "L",
    html(z) {
      const head = '<div class="hw-t"><span>Jogos na semana</span><span data-k="tot"></span></div>';
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Jogos</span><span data-k="td"></span></div><div class="hmain"><b data-k="tot2"></b><span>na semana</span></div><div class="pq-fill hchartbox" data-k="chart"></div><div class="hsub1" data-k="now"></div></div>';
      if (z === "L") return `${head}<div class="hl2"><div class="hl2-n"><div class="hmain"><b data-k="tot2"></b><span>na semana</span></div><div class="hsub1" data-k="now"></div></div><div class="hchartbox" data-k="chart"></div></div>`;
      if (z === "G") return `${head}<div class="hcols"><div class="hcol"><div class="hmain"><b data-k="tot2"></b><span>na semana</span></div><div class="hsub1" data-k="now"></div><div data-k="top" data-fit></div></div><div class="hcol"><div class="hchartbox" data-k="chart"></div></div></div>`;
      return `${head}<div class="hchartbox" data-k="chart"></div><div data-k="top"></div>`;
    },
    ready: () => !welcome.features?.library || !!homeData.hist,
    upd(el) {
      const z = el.dataset.z;
      if (!welcome.features?.library) { setHtml(hk(el, "chart"), NA); setText(hk(el, "tot"), "–"); setText(hk(el, "tot2"), "–"); return; }
      const h = homeData.hist, now = state.games?.game, tot = h.week_s ? humanDur(h.week_s) : "0 min";
      setText(hk(el, "tot"), h.week_s ? humanDur(h.week_s) : z === "A" ? "" : "0 min"); setText(hk(el, "tot2"), tot);
      setText(hk(el, "now"), now ? "Jogando: " + now.name : h.top?.[0] ? "Mais jogado: " + h.top[0].name : "");
      if (z === "P") {
        const ch = hk(el, "chart"), g = state.games, t = g ? (g.game ? g.game.today_s : g.today_s) : 0;
        setText(hk(el, "td"), t ? "Hoje " + humanDur(t) : "");
        setHtml(ch, barChart(h.days.map((d) => d.s), h.days.map((d) => d.d), h.days.length - 1, "--chart-gpu", ch.clientWidth, "Tempo de jogo por dia na última semana", Math.max(56, ch.clientHeight))); return;
      }
      setHtml(hk(el, "chart"), barChart(h.days.map((d) => d.s), h.days.map((d) => d.d), h.days.length - 1, "--chart-gpu", hk(el, "chart").clientWidth, "Tempo de jogo por dia na última semana", z === "L" ? 72 : z === "G" ? 130 : 100));
      if (z === "L") return;
      const rows = h.top.slice(0, z === "G" ? 6 : 2).map((g) => `<div class="row"><span>${gic(g.icon)}${esc(g.name)}</span><span>${humanDur(g.s)}</span></div>`).join("");
      setHtml(hk(el, "top"), z === "G" ? rows || '<div class="hw-na">Nenhum jogo nos últimos 7 dias</div>'
        : (now ? `<div class="row"><span>Jogando agora</span><span>${gic(now.icon)}${esc(now.name)}</span></div>` : "") + (rows || (now ? "" : '<div class="hw-na">Nenhum jogo nos últimos 7 dias</div>')));
    },
  },
  notif: {
    name: "Notificações", icon: "bookmark", sizes: "PALG", def: "A",
    html: (z) => z === "P" ? '<div class="pq" data-clip><div class="hw-t"><span>Último aviso</span><span data-k="t"></span></div><div class="pq-nt" data-k="list" data-clip></div><div class="hsub1" data-k="more"></div></div>'
      : `<div class="hw-t"><span>Notificações</span></div><div data-k="list" data-fit></div>`,
    ready: () => !!welcome.host,
    upd(el) {
      let h;
      if (!welcome.features?.notif || state.notifAvail === false) h = NA;
      else if (!prefs.pcnotif) h = '<div class="hw-na">Desligadas em Ajustes</div>';
      else if (el.dataset.z === "P") {   // pequeno: o último aviso inteiro (app, hora, título e o corpo nas linhas que couberem) e quantos vieram antes
        const n = homeNotif[0], lst = hk(el, "list");
        setHtml(lst, n ? `<div class="hnt-a"><b>${esc(n.app)}</b></div><div class="pq-ti">${esc(n.title)}</div>${n.body ? `<div class="pq-bo" data-lc>${esc(n.body)}</div>` : ""}` : '<div class="hw-na">Nenhum aviso desde que o app abriu</div>');
        lst.classList.toggle("hnt", !!n); if (n) { lst.dataset.ni = n.id; lst.setAttribute("role", "button"); lst.tabIndex = 0; lst.setAttribute("aria-label", `Abrir aviso de ${n.app}`); } else { delete lst.dataset.ni; lst.removeAttribute("role"); lst.removeAttribute("tabindex"); lst.removeAttribute("aria-label"); }
        setText(hk(el, "t"), n?.time || ""); setText(hk(el, "more"), n && homeNotif.length > 1 ? `+${homeNotif.length - 1} ${homeNotif.length === 2 ? "anterior" : "anteriores"}` : ""); return;
      }
      else h = homeNotif.slice(0, el.closest(".pager") && !"P".includes(el.dataset.z) ? (el.dataset.z === "L" ? 2 : 8) : { P: 1, L: 1, A: 3, G: 3 }[el.dataset.z]).map((n) => `<div class="hnt" data-ni="${n.id}" role="button" tabindex="0"><div class="hnt-a"><b>${esc(n.app)}</b><span>${esc(n.time)}</span></div><div class="hnt-b">${esc([n.title, n.body].filter(Boolean).join(" · "))}</div></div>`).join("")
        || '<div class="hw-na">Nenhum aviso desde que o app abriu</div>';
      setHtml(hk(el, "list"), h);
      if (el.dataset.z === "P") { setText(hk(el, "t"), ""); setText(hk(el, "more"), ""); }
    },
  },
  quick: {
    name: "Atalhos", icon: "layout-grid", sizes: "PAL", def: "A",
    html: (z) => z === "P" ? `<div class="pq" data-clip><div class="hw-t"><span>Atalhos</span></div>${quickHtml(z)}</div>` : `<div class="hw-t"><span>Atalhos</span></div>${quickHtml(z)}`,
    ready: () => !!welcome.host,
    upd: (el) => quickUpd(el),
  },
});
Object.assign(HOME_W, {
  pomo: {
    name: "Foco", icon: "circle-dot", sizes: "PALG", def: "A",
    html(z) {
      const btn = `<div class="hpm-bt"><button class="btn primary" data-pm="go" data-k="btn"></button><button class="btn pm-skip" data-pm="skip" data-k="skip" aria-label="Pular para a próxima fase">${ic("skip-forward")}</button></div>`;
      const ring = `<div class="hpm-r" data-k="ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${PM_R}" class="hring-t"/>
        <circle cx="50" cy="50" r="${PM_R}" class="hring-f" data-k="arc" style="stroke-dasharray:${PM_C.toFixed(1)}" transform="rotate(-90 50 50)"/></svg></div>`;
      const dots = '<div class="pm-dots" data-k="dots"></div>';
      if (z === "P") return `<div class="pq" data-clip><div class="hw-t"><span data-k="ph"></span><span class="pm-dots" data-k="dots"></span></div><div class="pq-fill pqf">${ring}<div class="pqf-c"><div class="hpm-t" data-k="time" role="timer"></div><div class="pqf-s" data-k="sub"></div></div></div>${btn}</div>`;
      if (z === "L") return `<div class="hpm"><div class="hpm-c"><div class="hpm-ph" data-k="ph"></div><div class="hpm-t" data-k="time" role="timer"></div></div>${ring}${btn}</div>`;
      const head = '<div class="hw-t"><span>Foco</span><span data-k="ph"></span></div>';
      if (z === "G") return `${head}<div class="hcols hpm-g"><div class="hcol hpm-gl">${ring}<div class="hpm-t" data-k="time" role="timer"></div></div><div class="hcol"><div class="hpm-ph" data-k="ph2"></div>${dots}<div class="hpm-ph" data-k="today"></div>${btn}</div></div>`;
      return `${head}<div class="hpm">${ring}<div class="hpm-t" data-k="time" role="timer"></div></div><div class="hpm-ph hcen" data-k="today"></div>${dots}${btn}`;
    },
    ready: () => !!pm.d,
    upd(el) {
      const d = pm.d, rem = pmRem();
      setText(hk(el, "ph"), PM_PH[d.phase]); setText(hk(el, "time"), pmClock(rem)); setText(hk(el, "btn"), pmBtn(d));
      const sk = hk(el, "skip"); if (sk) sk.disabled = d.phase === "idle";
      setText(hk(el, "today"), d.today ? `Hoje: ${d.today} pomodoro${d.today === 1 ? "" : "s"}` : "Nenhum pomodoro hoje");
      setText(hk(el, "ph2"), PM_PH[d.phase]); setText(hk(el, "sub"), d.today ? `${d.today} hoje` : "");
      const n = d.config.long_every, filled = d.phase === "long" ? n : d.cycle, cur = d.phase === "focus" ? d.cycle : -1;
      setHtml(hk(el, "dots"), Array.from({ length: n }, (_, i) => `<i class="${i < filled ? "on" : ""}${i === cur ? " cur" : ""}"></i>`).join(""));
      hk(el, "dots")?.setAttribute("aria-label", `${filled} de ${n} focos neste ciclo`);
      const ring = hk(el, "ring"), arc = hk(el, "arc");
      if (ring) ring.classList.toggle("brk", d.phase === "short" || d.phase === "long");
      if (arc) arc.style.strokeDashoffset = (PM_C * (d.total_s ? rem / d.total_s : 1)).toFixed(1);
    },
  },
});

Object.assign(HOME_W, {
  reminders: {
    name: "Lembretes", icon: "bell", sizes: "PALG", def: "A",
    html(z) {
      const head = '<div class="hw-t"><span>Lembretes</span><span data-k="cnt"></span></div>', list = '<div class="htk-list" data-k="list" data-fit></div>';
      if (z === "P") return '<div class="pq" data-clip><div class="hw-t"><span>Lembretes</span><span data-k="cnt"></span></div><div class="htk-list pq-list" data-k="list" data-clip></div></div>';
      if (z === "L") return `<div class="htk-l"><div class="htk-list" data-k="list"></div></div>`;
      return `${head}${list}`;
    },
    ready: () => !!rem.d,
    upd(el) {
      const z = el.dataset.z, d = rem.d, live = d.items.filter((r) => r.state === "ringing" || r.state === "active");
      setText(hk(el, "cnt"), live.length ? String(live.length) : "");
      const n = el.closest(".pager") && z !== "L" ? 8 : { P: 2, A: 4, L: 2, G: 6 }[z];
      setHtml(hk(el, "list"), !live.length ? '<div class="hw-na">Nenhum lembrete. Crie em Lembretes.</div>'
        : live.slice(0, n).map((r) => `<div class="rw${r.state === "ringing" ? " hi" : ""}"><b>${esc(r.state === "ringing" ? "agora" : remWhen(r.when))}</b><span>${esc(r.text)}</span></div>`).join(""));
    },
  },
});

// ---------------------------------------------------------------- Bateria (fone/mouse: só o que o Windows/receptor informa; sem dado = não aparece, nunca número inventado)
const bat = { d: null };
function batSet(d) { if (!d || !Array.isArray(d.items)) return; bat.d = d; homeUpd("battery"); }
/* BTW:begin */
// Widget Bateria: nome curto, cor por %, ícone e texto por aparelho. Puro, sem DOM (testado em tests/test_battery_widget.js). Só o que o servidor mandou.
const BTW = {
  LOW: 15, MID: 30,
  tone(pct, charging) { return charging ? "ok" : pct < 15 ? "lo" : pct < 30 ? "mid" : "ok"; },
  short(name, kind) {
    if (kind === "mouse") return "Mouse";
    const n = String(name || "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return "Aparelho";
    const w = n.split(" ").slice(0, 2).join(" "), v = w.length > 12 ? n.split(" ")[0] : w;
    return v.length > 12 ? v.slice(0, 11) + "…" : v;
  },
  icon(i) {
    const n = String((i && i.name) || "");
    if ((i && i.kind === "mouse") || /\bmouse\b|\bmx\b/i.test(n)) return "mouse";
    return /teclado|keyboard|\bkeys?\b/i.test(n) ? "battery" : "headphones";
  },
  state(i) { return i.charging ? "Carregando" : i.pct < 15 ? "Bateria baixa" : ""; },
  clean(items) {
    return (Array.isArray(items) ? items : []).filter((i) => i && Number.isInteger(i.pct) && i.pct >= 0 && i.pct <= 100)
      .sort((a, b) => a.pct - b.pct || String(a.name).localeCompare(String(b.name)));
  },
  bar(pct) { const n = Math.round(pct / 10); return "█".repeat(n) + "░".repeat(10 - n); },
};
/* BTW:end */
const btRing = (i) => {
  const r = 42, C = 2 * Math.PI * r, t = BTW.tone(i.pct, i.charging);
  return `<span class="bt-ring t-${t}${i.charging ? " chg" : ""}" role="img" aria-label="${esc(BTW.short(i.name, i.kind))}: ${i.pct}%${i.charging ? ", carregando" : ""}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="bt-t" cx="50" cy="50" r="${r}"/><circle class="bt-f" cx="50" cy="50" r="${r}" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - i.pct / 100)).toFixed(1)}" transform="rotate(-90 50 50)"/></svg>${ic(BTW.icon(i), "bt-ic")}${i.charging ? ic("zap", "bt-z") : ""}</span>`;
};
const btTerm = (items, n) => `<div class="bt-ft">${items.slice(0, n).map((i) => { const st = BTW.state(i);
  return `<div class="bt-tl t-${BTW.tone(i.pct, i.charging)}"><span class="bt-tn">${esc(BTW.short(i.name, i.kind).toUpperCase())}${st ? ` <small class="bt-ts">${st.toUpperCase()}</small>` : ""}</span><span class="bt-tb">${BTW.bar(i.pct)}</span><span class="bt-tp">${i.pct}%</span></div>`; }).join("")}</div>`;
function btHtml(z, items, many) {
  if (!items.length) return `<div class="bt-empty"><span class="bt-ring empty">${ic("headphones", "bt-ic")}</span><span class="bt-et">Sem fones ou mouses com bateria agora</span></div>`;
  const nm = (i) => esc(BTW.short(i.name, i.kind)), st = (i) => { const s = BTW.state(i); return s ? `<small class="bt-st">${s}</small>` : ""; };
  if (z === "P") {
    const m = items[0], rest = items.slice(1, 4);
    return `<div class="bt-hero bt-vis">${btRing(m)}</div><div class="bt-pct bt-vis">${m.pct}<small>%</small></div><div class="bt-nm bt-vis">${nm(m)}</div>`
      + (rest.length ? `<div class="bt-dots bt-vis">${rest.map((i) => `<span class="bt-dot t-${BTW.tone(i.pct, i.charging)}"><i></i>${i.pct}%</span>`).join("")}</div>` : "") + btTerm(items, 3);
  }
  if (z === "A") return items.slice(0, 3).map((i) => `<div class="bt-row bt-vis">${btRing(i)}<div class="bt-tx t-${BTW.tone(i.pct, i.charging)}"><b>${i.pct}%</b><span class="bt-nm">${nm(i)}</span>${st(i)}</div></div>`).join("") + btTerm(items, 3);
  if (z === "L") return items.slice(0, 4).map((i) => `<div class="bt-cell bt-vis"><div class="bt-cr">${btRing(i)}</div><b>${i.pct}%</b><span class="bt-nm">${nm(i)}</span></div>`).join("") + btTerm(items, 4);
  return items.slice(0, many ? 8 : 5).map((i) => `<div class="bt-gr bt-vis t-${BTW.tone(i.pct, i.charging)}">${btRing(i)}<div class="bt-gm"><span class="bt-nm">${nm(i)}</span><i class="bt-bar"><u style="width:${i.pct}%"></u></i></div><div class="bt-gp"><b>${i.pct}%</b>${st(i)}</div></div>`).join("") + btTerm(items, many ? 8 : 5);
}
function batNotice(m) {
  homeNotifPush({ app: m.title, title: m.body, body: "", go: "" });
  snd("note"); buzz(30);
  if (document.hidden) return sysNotify(m.title, m.body, "battery");
  toast(m.title + ": " + m.body, "bad");
}
Object.assign(HOME_W, {
  battery: {
    name: "Bateria", icon: "battery", sizes: "PALG", def: "A",
    html(z) { return z === "L" ? '<div class="bt-l" data-k="list"></div>' : `<div class="pq bt-${z.toLowerCase()}${z === "G" ? " bt-g" : ""}" data-clip data-k="list"></div>`; },
    ready: () => !!bat.d,
    upd(el) { setHtml(hk(el, "list"), btHtml(el.dataset.z, BTW.clean(bat.d.items), !!el.closest(".pager"))); },
  },
});


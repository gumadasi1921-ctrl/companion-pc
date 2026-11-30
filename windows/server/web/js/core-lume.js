"use strict";
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- ajustes
const store = {
  get(k, d) { try { const v = localStorage.getItem("pcc." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("pcc." + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("pcc." + k); } catch {} },
};


// ---------------------------------------------------------------- Lume: skins (arte separada da lógica)
// Uma skin = {id, name, defs (gradientes, 1× na página), art (SVG 120×120, estados por data-st), vars (paleta), css (animações)}.
// Trocar de skin = outro objeto aqui; a lógica (makeMascot) e a bolha não sabem nada da arte. Estados: happy focus tired thirst hunger sleep party alert.
/* LUMESKIN:begin */
const LUME_STATES = ["happy", "focus", "tired", "thirst", "hunger", "sleep", "party", "alert"];
const LUME_SKINS = {
  lume: {
    id: "lume", name: "Lume",
    vars: "--lm-b1:#fff7ea;--lm-b2:#f0d9bb;--lm-b3:#c9a77c;--lm-ink:#2a211c;--lm-bu:var(--accent,var(--p,#4da3ff))",
    defs: '<radialGradient id="lmB" cx=".35" cy=".25" r=".95"><stop offset="0" class="lb1"/><stop offset=".6" class="lb2"/><stop offset="1" class="lb3"/></radialGradient>' +
      '<radialGradient id="lmBulb" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".4" class="lbu"/><stop offset="1" class="lbu2"/></radialGradient>' +
      '<radialGradient id="lmHalo"><stop offset="0" class="lbu" stop-opacity=".6"/><stop offset="1" class="lbu" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="lmSh"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>',
    art: '<ellipse cx="60" cy="112" rx="36" ry="6" fill="url(#lmSh)"/>' +
      '<g class="l-bob"><g class="l-br">' +
      '<path d="M60 48C60 36 64 30 70 24" fill="none" class="l-ant" stroke-width="3" stroke-linecap="round"/>' +
      '<g class="l-bulbg"><circle class="l-halo" cx="71" cy="21" r="20" fill="url(#lmHalo)"/><circle cx="71" cy="21" r="8.5" fill="url(#lmBulb)"/><circle cx="68.5" cy="18.5" r="2.4" fill="#fff" opacity=".85"/></g>' +
      '<ellipse class="l-foot" cx="40" cy="105" rx="13" ry="6.5"/><ellipse class="l-foot" cx="80" cy="105" rx="13" ry="6.5"/>' +
      '<g class="l-arm x s-alert s-party"><ellipse class="l-foot" cx="107" cy="76" rx="6.5" ry="10"/></g>' +
      '<rect x="16" y="46" width="88" height="60" rx="32" fill="url(#lmB)"/>' +
      '<ellipse cx="42" cy="58" rx="18" ry="6.5" fill="#fff" opacity=".4" transform="rotate(-12 42 58)"/>' +
      '<ellipse cx="31" cy="85" rx="6" ry="4" fill="#ff8f8f" opacity=".35"/><ellipse cx="89" cy="85" rx="6" ry="4" fill="#ff8f8f" opacity=".35"/>' +
      [44, 76].map((x) => `<ellipse class="l-ink" cx="${x}" cy="72" rx="7.5" ry="9.5"/><circle cx="${x + 2.4}" cy="68.5" r="2.8" fill="#fff"/><circle cx="${x - 2.5}" cy="76" r="1.2" fill="#fff" opacity=".8"/>`).join("") +
      '<g class="l-lids"><ellipse cx="44" cy="72" rx="8.6" ry="10.6"/><ellipse cx="76" cy="72" rx="8.6" ry="10.6"/></g>' +
      '<path class="x s-sleep l-line" d="M36 73q8 7 16 0M68 73q8 7 16 0"/>' +
      '<path class="x s-focus l-line" d="M36 59h16M68 59h16"/>' +
      '<path class="x s-alert s-party l-line" d="M37 60q7-6 15-1M68 59q8-5 15 1"/>' +
      '<path class="x s-happy l-line" d="M52 87q8 7 16 0"/>' +
      '<path class="x s-focus l-line" d="M54 89h12"/>' +
      '<path class="x s-sleep l-line" d="M55 89q5 3 10 0"/>' +
      '<ellipse class="x s-tired l-ink l-yawn" cx="60" cy="90" rx="4" ry="5"/>' +
      '<g class="x s-thirst"><path class="l-line" d="M52 87q8 7 16 0"/><ellipse cx="60" cy="94" rx="3.2" ry="4.4" fill="#ff7a8a"/></g>' +
      '<ellipse class="x s-hunger l-ink" cx="60" cy="90" rx="3.4" ry="4"/>' +
      '<g class="x s-party"><path class="l-ink" d="M49 85q11 16 22 0z"/><path d="M54 92q6 5 12 0q-6-3-12 0z" fill="#ff7a8a"/></g>' +
      '<ellipse class="x s-alert l-ink" cx="60" cy="90" rx="3" ry="3.6"/>' +
      '</g>' +
      '<g class="x s-sleep l-zs"><text x="92" y="42" class="l-z" style="animation-delay:0s">z</text><text x="100" y="31" class="l-z" style="animation-delay:.9s">z</text><text x="108" y="20" class="l-z" style="animation-delay:1.8s">Z</text></g>' +
      '<g class="x s-party l-sp"><path class="l-spk" transform="translate(20 34)" d="M0-6 1.4-1.4 6 0 1.4 1.4 0 6-1.4 1.4-6 0-1.4-1.4z"/><path class="l-spk" transform="translate(104 48) scale(.8)" d="M0-6 1.4-1.4 6 0 1.4 1.4 0 6-1.4 1.4-6 0-1.4-1.4z"/><path class="l-spk" transform="translate(12 74) scale(.6)" d="M0-6 1.4-1.4 6 0 1.4 1.4 0 6-1.4 1.4-6 0-1.4-1.4z"/></g>' +
      '<path class="x s-thirst" d="M101 40q8 11 0 16q-8-5 0-16z" fill="#6cc4ff"/>' +
      '<g class="x s-alert l-bang"><rect x="86" y="6" width="6" height="12" rx="3"/><circle cx="89" cy="24" r="3.2"/></g>' +
      '<g class="x s-hunger"><circle cx="20" cy="60" r="8" fill="#d9a566"/><circle cx="17" cy="58" r="1.4" fill="#7a4b22"/><circle cx="23" cy="61" r="1.4" fill="#7a4b22"/><circle cx="19" cy="64" r="1.2" fill="#7a4b22"/></g>' +
      '</g>',
    css: ".lm .l-ant{stroke:var(--lm-b3)}.lm .l-foot{fill:var(--lm-b3)}.lm .l-ink{fill:var(--lm-ink)}.lm .l-lids{fill:var(--lm-b2)}" +
      ".lm .l-line{fill:none;stroke:var(--lm-ink);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.lm .l-z{fill:var(--lm-bu);font:700 12px system-ui,sans-serif}.lm .l-spk{fill:var(--lm-bu)}" +
      ".lb1{stop-color:var(--lm-b1)}.lb2{stop-color:var(--lm-b2)}.lb3{stop-color:var(--lm-b3)}.lbu,.lbu2{stop-color:var(--lm-bu)}" +
      "@supports (color:color-mix(in srgb,red,blue)){.lbu2{stop-color:color-mix(in srgb,var(--lm-bu) 70%,#000)}}" +
      ".lm .l-br{transform-origin:60px 106px;animation:lmBr 4s ease-in-out infinite}" +
      ".lm .l-lids{transform-box:fill-box;transform-origin:50% 0;transform:scaleY(0);animation:lmBl 6s ease-in-out infinite}" +
      ".lm .l-bang{fill:var(--lm-bu);transform-box:fill-box;transform-origin:50% 100%;animation:lmPl 1s ease-in-out infinite}" +
      ".lm .l-halo{animation:lmGl 3s ease-in-out infinite}.lm .l-z{opacity:0;animation:lmZ 2.7s ease-out infinite}" +
      ".lm .l-yawn{transform-box:fill-box;transform-origin:50% 50%;animation:lmYn 5s ease-in-out infinite}" +
      ".lm[data-st=party] .l-bob{animation:lmHop .6s ease-out 2}.lm .l-arm{transform-box:fill-box;transform-origin:50% 100%}" +
      ".lm[data-st=alert] .l-arm,.lm[data-st=party] .l-arm{animation:lmWv .7s ease-in-out 3}" +
      ".lm[data-st=focus] .l-lids{transform:scaleY(.4);animation:none}.lm[data-st=tired] .l-lids{transform:scaleY(.55);animation:none}.lm[data-st=sleep] .l-lids{transform:scaleY(1);animation:none}" +
      ".lm[data-st=tired] .l-br{animation-duration:6s}.lm[data-st=thirst] .l-halo,.lm[data-st=hunger] .l-halo{animation-duration:1.6s}" +
      ".lm[data-st=focus] .l-halo{animation:none;opacity:.5}.lm[data-st=sleep] .l-halo{animation:none;opacity:.08}.lm[data-st=tired] .l-halo{opacity:.55}" +
      "@keyframes lmBr{0%,100%{transform:scale(1,1)}50%{transform:scale(1.02,1.035)}}" +
      "@keyframes lmBl{0%,92%,100%{transform:scaleY(0)}95%{transform:scaleY(1)}}" +
      "@keyframes lmPl{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.18);opacity:.85}}" +
      "@keyframes lmGl{0%,100%{opacity:.7}50%{opacity:1}}" +
      "@keyframes lmZ{0%{opacity:0;transform:translateY(6px)}30%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}" +
      "@keyframes lmYn{0%,60%,100%{transform:scaleY(.5)}80%{transform:scaleY(1.1)}}" +
      "@keyframes lmHop{0%,100%{transform:translateY(0)}35%{transform:translateY(-14px)}}" +
      "@keyframes lmWv{0%,100%{transform:rotate(0)}50%{transform:rotate(-26deg)}}",
  },
};
// css comum a qualquer skin: estados escondem/mostram as partes marcadas .x + .s-<estado>; "still" (Economia/reduzir movimento) = poses sem animação
const lumeBaseCss = () => ".lm{width:100%;height:100%;display:block;overflow:visible}.lm .x{display:none}" +
  LUME_STATES.map((s) => `.lm[data-st=${s}] .s-${s}{display:inline}`).join("") +
  ".lm.still *,.lm.still{animation:none!important;transition:none!important}html.lm-pause .lm *{animation-play-state:paused!important}" +
  "@media (prefers-reduced-motion:reduce){.lm *{animation:none!important}}";
const lumeSkinCss = (s) => `:root{${s.vars}}` + lumeBaseCss() + s.css;
const lumeSvg = (skin, cls = "") => `<svg class="lm ${cls}" viewBox="0 0 120 120" data-st="happy" aria-hidden="true" focusable="false">${skin.art}</svg>`;
/* LUMESKIN:end */

// ---------------------------------------------------------------- Lume: núcleo local (do APARELHO, fora do layout e sem pk())
// Sem DOM e sem rede: estado, medidores, sono, histórico, lembretes devidos e textos. `now()` devolve segundos (relógio injetável nos testes).
// Regras sem culpa: nunca morre; medidores têm piso (FLOOR) e SÓ SOBEM com ação real (bebi água, pausa, tarefa concluída, foco cumprido);
// só descem devagar com o tempo, e só dentro do horário ativo. Nenhum texto afirma dado que não veio de um número real.
/* LUME:begin */
function makeMascot(store, now) {
  const KEY = "mascot", FLOOR = 30, KEEP = 14, SAY_GAP = 15 * 60, LOG_MAX = 200;
  const RATE = { water: 0.5, sat: 0.2, energy: 0.2 };   // pontos por minuto ativo
  const ROUTES = ["notif", "export", "alert", "pomo", "trello", "monday", "steam", "download", "focus", "agenda", "lunch", "linkcard"];
  const WATER_LINES = ["Que tal um copo d'água?", "Hora de um golinho d'água?", "Uma água cairia bem agora.", "Vamos beber água juntos?", "Seu copo está esperando.", "Pausa rápida: água!"];
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (t) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hmOk = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const hmMin = (v) => +v.slice(0, 2) * 60 + +v.slice(3);
  const at = (t, hm, addDays = 0) => { const d = new Date(t * 1000); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays, +hm.slice(0, 2), +hm.slice(3)).getTime() / 1000; };
  const oneOf = (v, list, d) => (list.includes(v) ? v : d);
  const num = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : d);
  const flag = (v, d) => (typeof v === "boolean" ? v : d);
  const DEF = () => ({ mode: "on", economy: false, hideCtrl: true, sleepMin: 30, maxDay: 6, silence: "", active: ["08:00", "22:00"],
    water: { on: true, min: 90 }, pause: { on: true, after: 90, every: 30 }, pomo: { on: true }, eod: { on: true, at: "18:30" }, lunch: { on: true, at: "12:00", days: "wk" }, tasks: { on: true }, trello: { on: true },
    route: Object.fromEntries(ROUTES.map((r) => [r, "b"])) });
  function normCfg(r) {
    const d = DEF(); r = r && typeof r === "object" ? r : {};
    const o = (k) => (r[k] && typeof r[k] === "object" ? r[k] : {});
    const act = Array.isArray(r.active) && hmOk(r.active[0]) && hmOk(r.active[1]) && hmMin(r.active[0]) < hmMin(r.active[1]) ? [r.active[0], r.active[1]] : d.active;
    return {
      mode: oneOf(r.mode, ["on", "hide", "off"], d.mode), economy: flag(r.economy, d.economy), hideCtrl: flag(r.hideCtrl, d.hideCtrl),
      sleepMin: oneOf(r.sleepMin, [15, 30, 60, 120], d.sleepMin), maxDay: oneOf(r.maxDay, [3, 6, 10], d.maxDay),
      silence: /^\d{4}-\d{2}-\d{2}$/.test(r.silence || "") ? r.silence : "", active: act,
      water: { on: flag(o("water").on, true), min: oneOf(o("water").min, [60, 90, 120, 180], 90) },
      pause: { on: flag(o("pause").on, true), after: oneOf(o("pause").after, [45, 60, 90, 120], 90), every: oneOf(o("pause").every, [15, 30, 0], 30) },
      pomo: { on: flag(o("pomo").on, true) },
      eod: { on: flag(o("eod").on, true), at: hmOk(o("eod").at) ? o("eod").at : "18:30" },
      lunch: { on: flag(o("lunch").on, true), at: hmOk(o("lunch").at) ? o("lunch").at : "12:00", days: oneOf(o("lunch").days, ["wk", "all"], "wk") },
      tasks: { on: flag(o("tasks").on, true) }, trello: { on: flag(o("trello").on, true) },
      route: Object.fromEntries(ROUTES.map((k) => [k, oneOf(o("route")[k], ["b", "t"], "b")])),
    };
  }
  const LUN0 = () => ({ n: 0, next: 0, done: false, rem: 0 });   // almoço do dia: n pedidos feitos, next = adiado até, done = já foi, rem = "vou tirar" (quando)
  const fresh = () => { const t = now(); return { v: 1, skin: "lume", cfg: DEF(), born: t, water_at: 0, snack: 0, sleep_until: 0,
    needs: { water: { v: 80, t }, sat: { v: 80, t }, energy: { v: 80, t } }, say: {}, runSay: null, daily: { day: ymd(t), count: 0, ign: {}, eod: false, credited: [], lunch: LUN0() }, log: {} }; };
  function load() {
    const r = store.get(KEY, null), f = fresh();
    if (!r || typeof r !== "object" || r.v !== 1) return f;
    const nd = (k) => (r.needs && r.needs[k] && Number.isFinite(r.needs[k].v) && Number.isFinite(r.needs[k].t) ? { v: Math.min(100, Math.max(FLOOR, r.needs[k].v)), t: r.needs[k].t } : f.needs[k]);
    const dl = r.daily && typeof r.daily === "object" ? r.daily : f.daily;
    return { v: 1, skin: typeof r.skin === "string" ? r.skin : "lume", cfg: normCfg(r.cfg), born: Number.isFinite(r.born) ? r.born : f.born,
      water_at: Number.isFinite(r.water_at) ? r.water_at : 0, snack: num(r.snack, 0, 999, 0), sleep_until: Number.isFinite(r.sleep_until) ? r.sleep_until : 0,
      needs: { water: nd("water"), sat: nd("sat"), energy: nd("energy") },
      say: r.say && typeof r.say === "object" ? r.say : {}, runSay: r.runSay && Number.isFinite(r.runSay.minutes) ? { minutes: r.runSay.minutes, n: num(r.runSay.n, 0, 99, 0) } : null,
      daily: { day: typeof dl.day === "string" ? dl.day : f.daily.day, count: num(dl.count, 0, 999, 0), ign: dl.ign && typeof dl.ign === "object" ? dl.ign : {}, eod: !!dl.eod, credited: Array.isArray(dl.credited) ? dl.credited.slice(-200) : [],
        lunch: dl.lunch && typeof dl.lunch === "object" ? { n: num(dl.lunch.n, 0, 2, 0), next: Number.isFinite(dl.lunch.next) ? dl.lunch.next : 0, done: !!dl.lunch.done, rem: Number.isFinite(dl.lunch.rem) ? dl.lunch.rem : 0 } : LUN0() },
      log: r.log && typeof r.log === "object" ? r.log : {} };
  }
  let S = load();
  const save = () => store.set(KEY, S);
  function roll(t) {   // virada do dia: zera contadores do dia e poda o histórico
    const day = ymd(t);
    if (S.daily.day !== day) S.daily = { day, count: 0, ign: {}, eod: false, credited: [], lunch: LUN0() };
    prune();
  }
  function prune() { const keys = Object.keys(S.log).sort(); while (keys.length > KEEP) delete S.log[keys.shift()]; }
  function activeMin(t0, t1) {   // minutos entre t0 e t1 dentro do horário ativo (no máximo 4 dias)
    t1 = Math.min(t1, t0 + 4 * 86400); if (t1 <= t0) return 0;
    let m = 0;
    for (let i = 0; i <= 5; i++) {
      const a = Math.max(t0, at(t0, S.cfg.active[0], i)), b = Math.min(t1, at(t0, S.cfg.active[1], i));
      if (b > a) m += (b - a) / 60;
    }
    return m;
  }
  const needVal = (k, t) => { const n = S.needs[k]; return Math.max(FLOOR, Math.min(100, n.v - RATE[k] * activeMin(n.t, t))); };
  function raise(k, amt, t) { S.needs[k] = { v: Math.min(100, needVal(k, t) + amt), t }; }
  const inActive = (t) => t >= at(t, S.cfg.active[0]) && t < at(t, S.cfg.active[1]);
  const sleeping = (t) => S.sleep_until > t;
  const silenced = (t) => S.cfg.silence === ymd(t);
  const logAdd = (t, kind, x) => { const a = (S.log[ymd(t)] ||= []); a.push(x === undefined ? [Math.round(t), kind] : [Math.round(t), kind, x]); if (a.length > LOG_MAX) a.shift(); prune(); };
  const lastLog = (kind, t) => { const a = S.log[ymd(t)] || []; for (let i = a.length - 1; i >= 0; i--) if (a[i][1] === kind) return a[i][0]; return 0; };
  const fmtDur = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h} h ${m}` : `${h} h`) : `${min} min`; };

  const api = {
    ymd, fmtDur, normCfg, FLOOR, ROUTES,
    cfg: () => S.cfg,
    setCfg(patch) { const m = JSON.parse(JSON.stringify(S.cfg)); for (const k of Object.keys(patch || {})) m[k] = patch[k] && typeof patch[k] === "object" && !Array.isArray(patch[k]) ? Object.assign(m[k] || {}, patch[k]) : patch[k]; S.cfg = normCfg(m); save(); return S.cfg; },
    skin: () => S.skin, setSkin(id) { S.skin = String(id); save(); },
    sleeping: (t = now()) => sleeping(t), sleepUntil: () => S.sleep_until, silenced: (t = now()) => silenced(t), inActive: (t = now()) => inActive(t),
    snacks: () => S.snack,
    silence(on, t = now()) { S.cfg.silence = on ? ymd(t) : ""; save(); },
    sleep(min, t = now()) {   // min = minutos, ou "day" = até o início do horário ativo de amanhã
      roll(t); S.sleep_until = min === "day" ? at(t, S.cfg.active[0], 1) : t + Math.max(1, min) * 60; logAdd(t, "sleep", min === "day" ? "day" : min); save();
    },
    wake(t = now()) { if (S.sleep_until > 0) { S.sleep_until = 0; logAdd(t, "wake"); save(); } },
    act(kind, t = now(), o = {}) {   // ações reais. Devolve {ok, why?}
      roll(t);
      if (kind === "water") { if (S.water_at && t - S.water_at < 20 * 60) return { ok: false, why: "Ele ainda está bem hidratado" }; raise("water", 45, t); S.water_at = t; }
      else if (kind === "pause") { if (t - lastLog("pause", t) < 10 * 60 && lastLog("pause", t)) return { ok: false, why: "Pausa já registrada" }; raise("energy", 30, t); }
      else if (kind === "task") { const id = String(o.id || ""); if (id && S.daily.credited.includes(id)) return { ok: false, why: "já contou" }; if (id) S.daily.credited.push(id); raise("sat", 20, t); S.snack = Math.min(99, S.snack + 1); }
      else if (kind === "focus") { raise("sat", 25, t); raise("energy", 10, t); S.snack = Math.min(99, S.snack + 1); }
      else if (kind === "feed") { if (S.snack <= 0) return { ok: false, why: "Sem petiscos: conclua uma tarefa ou um foco" }; S.snack--; raise("sat", 30, t); }
      else return { ok: false, why: "ação desconhecida" };
      logAdd(t, kind, o.auto ? "auto" : undefined); save(); return { ok: true };
    },
    done(src, d, t = now()) {   // feitos do Trello/monday: d.done.today_ids = cards/itens contados HOJE (dia do PC = d.today); o servidor nunca manda os "anteriores ao Companion"
      const ids = d && d.today && d.done && Array.isArray(d.done.today_ids) ? d.done.today_ids : [];
      let n = 0;
      for (const id of ids.slice(0, 100)) if (this.act("task", t, { id: `${src}:${id}:${d.today}` }).ok) n++;   // mesma ação de tarefa concluída, uma vez por card e por dia
      return n;
    },
    view(t = now(), ctx = {}) {
      const w = needVal("water", t), s = needVal("sat", t), e = needVal("energy", t), mood = Math.round((w + s + e) / 3);
      const st = sleeping(t) ? "sleep" : ctx.focus ? "focus" : ctx.alert ? "alert" : ctx.party ? "party" : w < 55 ? "thirst" : s < 55 ? "hunger" : e < 45 ? "tired" : "happy";
      const L = (v, hi, mid, a, b, c) => (v >= hi ? a : v >= mid ? b : c);
      return { st, needs: { water: Math.round(w), sat: Math.round(s), energy: Math.round(e), mood },
        labels: { water: L(w, 70, 55, "Hidratado", "Bem", "Com sede"), sat: L(s, 70, 55, "Satisfeito", "Bem", "Com fome"), energy: L(e, 70, 45, "Disposto", "Ok", "Cansado"), mood: L(mood, 70, 50, "Feliz", "Tranquilo", "Quietinho") } };
    },
    can(id, t = now()) {   // pode falar por conta própria (lembrete)? Nunca em silêncio, dormindo, fora do horário, acima do limite do dia ou depois de 2 ignorados
      roll(t);
      return !silenced(t) && !sleeping(t) && inActive(t) && S.daily.count < S.cfg.maxDay && (S.daily.ign[id] || 0) < 2 && t - (S.say._any || 0) >= SAY_GAP;
    },
    say(id, t = now(), info) { roll(t); S.say[id] = { t }; S.say._any = t; S.daily.count++; if (id === "pause" && info) S.runSay = { minutes: info.minutes, n: (S.runSay ? S.runSay.n : 0) + 1 }; logAdd(t, "say", id); save(); },
    ignored(id, t = now()) { roll(t); S.daily.ign[id] = (S.daily.ign[id] || 0) + 1; save(); },
    acted(id, t = now()) { roll(t); S.daily.ign[id] = 0; save(); },
    eodDone(t = now()) { roll(t); S.daily.eod = true; save(); },
    // almoço: 1 pedido por dia (+1 se adiar 15 min), nunca depois de "vou agora"; não conta nas falas do dia e vale com o Lume dormindo (o app mostra como toast)
    lunchAsk(t = now()) { roll(t); const L = S.daily.lunch; L.n++; L.next = 0; S.say.lunch = { t }; S.say._any = t; logAdd(t, "say", "lunch"); save(); return L.n; },
    lunchLater(t = now()) { roll(t); const L = S.daily.lunch; if (L.n < 2 && !L.done) L.next = t + 15 * 60; save(); },
    lunchGo(t = now()) { roll(t); const L = S.daily.lunch; L.done = true; L.next = 0; const r = api.act("pause", t); save(); return r; },   // pausa real = o mesmo caminho do "fiz uma pausa"
    lunchRem(t = now()) { roll(t); S.daily.lunch.rem = t; save(); },
    lunchRemPending(t = now()) { roll(t); const L = S.daily.lunch; if (L.rem && t - L.rem > 600) { L.rem = 0; save(); } return L.rem; },   // "vou tirar" vale 10 min
    lunchRemClear(t = now()) { roll(t); S.daily.lunch.rem = 0; save(); },
    lunchState: (t = now()) => { roll(t); return Object.assign({}, S.daily.lunch); },
    due(t = now(), ctx = {}) {   // qual lembrete já passou da hora (ou null). ctx = {focus, work:{minutes,app}|null, since}
      roll(t); const c = S.cfg;
      if (ctx.focus || c.mode !== "on") return null;
      if (c.eod.on && !S.daily.eod && !silenced(t) && !sleeping(t) && t >= at(t, c.eod.at) && t < at(t, c.active[1])) return { id: "eod", needData: true };
      if (c.lunch.on && !S.daily.lunch.done && !silenced(t) && inActive(t)) {
        const L = S.daily.lunch, wd = new Date(t * 1000).getDay(), t0 = at(t, c.lunch.at);
        if ((c.lunch.days === "all" || (wd >= 1 && wd <= 5)) && (t - (S.say._any || 0) >= 60)
          && ((L.n === 0 && t >= t0 && t < t0 + 90 * 60) || (L.n === 1 && L.next && t >= L.next))) return { id: "lunch", n: L.n + 1, at: c.lunch.at };
      }
      if (c.pause.on && ctx.work && ctx.work.minutes >= c.pause.after) {
        if (S.runSay && ctx.work.minutes < S.runSay.minutes) S.runSay = null;   // sequência nova
        const r = S.runSay;
        if (api.can("pause", t) && (!r || (c.pause.every > 0 && r.n < 3 && ctx.work.minutes >= r.minutes + c.pause.every))) return { id: "pause", minutes: ctx.work.minutes, app: ctx.work.app || null };
      }
      if (c.water.on && api.can("water", t)) {
        const anchor = Math.max(S.water_at, at(t, c.active[0]), (S.say.water || { t: 0 }).t, ctx.since || 0);   // since = quando o app abriu (com o app fechado ninguém foi lembrado)
        if (t - anchor >= c.water.min * 60) return { id: "water" };
      }
      return null;
    },
    text(id, d = {}, t = now()) {   // só com números reais; sem dado = null (o chamador não fala)
      if (id === "water") return WATER_LINES[(S.daily.count + new Date(t * 1000).getDate()) % WATER_LINES.length];
      if (id === "pause") return Number.isFinite(d.minutes) ? `Você está há ${fmtDur(d.minutes)} seguidos${d.app ? " no " + d.app : ""}. Que tal uma pausa?` : null;
      if (id === "lunch") return d.n >= 2 ? "Ainda dá tempo: já vai almoçar?" : d.at === "12:00" ? "Deu meio-dia, hora do almoço! Já vai almoçar?" : `Deu ${d.at}, hora do almoço! Já vai almoçar?`;
      if (id === "lunch2") {   // segunda pergunta: só com nomes reais de cards em Em execução (até 3, "+N")
        const n = Array.isArray(d.names) ? d.names.filter(Boolean).map((x) => { x = String(x); return x.length > 30 ? x.slice(0, 29) + "…" : x; }) : [];
        if (!n.length) return null;
        return `Você tirou de Em execução? ${n.length === 1 ? "Ainda está" : "Ainda estão"}: ${n.slice(0, 3).join(", ")}${n.length > 3 ? ` +${n.length - 3}` : ""}`;
      }
      if (id === "eod") {
        const p = [];
        if (d.work_s > 0) p.push(`${fmtDur(d.work_s / 60)} de trabalho`);
        if (d.done > 0) p.push(`${d.done} ${d.done === 1 ? "tarefa feita" : "tarefas feitas"}`);
        if (d.pend > 0) p.push(`${d.pend === 1 ? "resta" : "restam"} ${d.pend}`);
        return p.length ? "Hoje: " + p.join(" · ") : null;
      }
      return null;
    },
    history(t = now(), days = 1) {   // [{day, items:[[t,kind,x]]}] do mais novo para o mais antigo
      const out = [];
      for (let i = 0; i < days; i++) { const day = ymd(t - i * 86400); out.push({ day, items: (S.log[day] || []).slice().reverse() }); }
      return out;
    },
    counts(t = now()) { const c = { water: 0, pause: 0, focus: 0, task: 0, feed: 0, say: 0 }; for (const it of S.log[ymd(t)] || []) if (it[1] in c) c[it[1]]++; return c; },
    reset(t = now()) { const cfg = S.cfg; S = fresh(); S.cfg = cfg; save(); },
  };
  roll(now());
  return api;
}
/* LUME:end */

// ---------------------------------------------------------------- Lume: quartos (cenário separado da lógica e da skin)
// Um quarto = {id, name, vars, css, pos{land,port}, art(P), icons{water,snack}}. pos.* em unidades do SVG (land 160×90 deitado/tablet, port 90×160 em pé);
// a cena encaixa o SVG com "slice" e põe os botões por cima nas mesmas coordenadas. Outro quarto = outro objeto aqui (a cena só lê estes campos).
/* LUMEROOM:begin */
const LUME_ROOMS = {
  quarto: {
    id: "quarto", name: "Quarto do Lume",
    vars: "--rm-wall:var(--surface-2,#262a31);--rm-floor:#3b3229;--rm-base:rgba(0,0,0,.28);--rm-rug:var(--lm-bu,#4da3ff);--rm-frame:#e9dcc6;--rm-sky:#8ec9ff;--rm-bed:#c9a77c;--rm-pot:#c47a55",
    pos: {   // zona segura: x 24–136 e y 8–82 no deitado (o "slice" corta o resto em 4:3 e 21:9)
      land: { w: 160, h: 90, fl: 60, safe: { w: 124, h: 76 }, win: { x: 24, y: 17, w: 28, h: 26 }, clk: { cx: 75, cy: 16, r: 7 }, plant: { x: 28, y: 46, w: 13, h: 22 }, bed: { x: 118, y: 46, w: 22, h: 24 },
        bowl: { x: 33, y: 67, w: 17, h: 10 }, jar: { x: 104, y: 62, w: 12, h: 14 }, lume: { x: 52, y: 24, s: 50 } },
      port: { w: 90, h: 160, fl: 92, safe: { w: 78, h: 132 }, win: { x: 11, y: 20, w: 30, h: 26 }, clk: { cx: 65, cy: 28, r: 7 }, plant: { x: 12, y: 66, w: 12, h: 24 }, bed: { x: 46, y: 112, w: 30, h: 26 },
        bowl: { x: 11, y: 124, w: 18, h: 11 }, jar: { x: 31, y: 120, w: 12, h: 15 }, lume: { x: 17, y: 50, s: 56 } },
    },
    icons: {
      water: '<svg viewBox="0 0 32 20"><ellipse cx="16" cy="9" rx="14" ry="5" fill="#e9dcc6"/><path d="M2 9q1 10 14 10t14-10z" fill="#c9a77c"/><ellipse cx="16" cy="9" rx="11" ry="3.3" fill="#6cc4ff"/><ellipse cx="13" cy="8.3" rx="4" ry="1" fill="#fff" opacity=".5"/></svg>',
      snack: '<svg viewBox="0 0 24 28"><rect x="3" y="8" width="18" height="18" rx="5" fill="#e9dcc6" opacity=".92"/><rect x="2" y="3" width="20" height="6" rx="3" fill="#c9a77c"/><circle cx="9" cy="17" r="3" fill="#d9a566"/><circle cx="15" cy="20" r="2.6" fill="#d9a566"/><circle cx="14" cy="14.5" r="2" fill="#d9a566"/></svg>',
    },
    art(P) {
      const { w, h, fl, win: W, clk: C, plant: T, bed: B, lume: M } = P, n = (v) => +v.toFixed(1), wc = W.x + W.w / 2;
      let o = `<defs><clipPath id="rmWc"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="2"/></clipPath></defs>` +
        `<rect class="rm-wall" width="${w}" height="${fl}"/><rect class="rm-floor" y="${fl}" width="${w}" height="${h - fl}"/><rect class="rm-base" y="${fl - 2.5}" width="${w}" height="2.5"/>` +
        `<ellipse class="rm-rug" cx="${n(M.x + M.s / 2)}" cy="${n(M.y + M.s - 3)}" rx="${n(M.s * 0.62)}" ry="${n((h - fl) * 0.2)}"/>`;
      // relógio (ponteiros giram por atributo transform, ajustado pelo JS)
      o += `<g class="rm-clk"><circle cx="${C.cx}" cy="${C.cy}" r="${C.r}" class="rm-cf"/><path class="rm-ck" d="M${C.cx} ${n(C.cy - C.r + 1)}v1.6M${C.cx} ${n(C.cy + C.r - 2.6)}v1.6M${n(C.cx - C.r + 1)} ${C.cy}h1.6M${n(C.cx + C.r - 2.6)} ${C.cy}h1.6"/>` +
        `<line class="rm-hh" data-c="${C.cx} ${C.cy}" x1="${C.cx}" y1="${C.cy}" x2="${C.cx}" y2="${n(C.cy - C.r * 0.5)}"/><line class="rm-mh" data-c="${C.cx} ${C.cy}" x1="${C.cx}" y1="${C.cy}" x2="${C.cx}" y2="${n(C.cy - C.r * 0.78)}"/><circle cx="${C.cx}" cy="${C.cy}" r="0.9" class="rm-ck2"/></g>`;
      // planta num banquinho
      const px = T.x + T.w / 2, pb = T.y + T.h;
      o += `<g class="rm-plant"><rect x="${n(px - 4.5)}" y="${n(pb - 8)}" width="9" height="${n(8 + (fl + 4 > pb ? fl + 4 - pb : 0))}" rx="1" class="rm-stool"/><path d="M${n(px - 4)} ${n(pb - 13)}h8l-1 6h-6z" class="rm-pot"/>` +
        `<ellipse cx="${n(px - 3)}" cy="${n(pb - 18)}" rx="2.2" ry="5.2" transform="rotate(-28 ${n(px - 3)} ${n(pb - 18)})" class="rm-leaf"/><ellipse cx="${n(px + 3)}" cy="${n(pb - 18)}" rx="2.2" ry="5.2" transform="rotate(28 ${n(px + 3)} ${n(pb - 18)})" class="rm-leaf"/><ellipse cx="${px}" cy="${n(pb - 20)}" rx="2.2" ry="6" class="rm-leaf2"/></g>`;
      // cama
      o += `<rect x="${B.x}" y="${n(B.y + B.h * 0.12)}" width="${n(B.w * 0.16)}" height="${n(B.h * 0.88)}" rx="2" class="rm-bedf"/><rect x="${B.x}" y="${n(B.y + B.h * 0.55)}" width="${B.w}" height="${n(B.h * 0.4)}" rx="3" class="rm-bedf"/>` +
        `<rect x="${n(B.x + B.w * 0.1)}" y="${n(B.y + B.h * 0.38)}" width="${n(B.w * 0.9)}" height="${n(B.h * 0.3)}" rx="3" class="rm-mat"/><rect x="${n(B.x + B.w * 0.14)}" y="${n(B.y + B.h * 0.3)}" width="${n(B.w * 0.28)}" height="${n(B.h * 0.18)}" rx="3" class="rm-pil"/>` +
        `<rect x="${n(B.x + B.w * 0.46)}" y="${n(B.y + B.h * 0.4)}" width="${n(B.w * 0.54)}" height="${n(B.h * 0.3)}" rx="3" class="rm-blk"/>`;
      // escuridão (noite / dormindo) por cima de tudo menos a janela
      o += `<rect class="rm-dim" width="${w}" height="${h}"/>`;
      // janela: céu do dia/noite e chuva (a previsão só decide a chuva)
      o += `<g clip-path="url(#rmWc)"><rect class="rm-sky" x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}"/>` +
        `<circle class="rm-sun" cx="${n(W.x + W.w * 0.72)}" cy="${n(W.y + W.h * 0.3)}" r="4.2"/>` +
        `<g class="rm-moon"><circle cx="${n(W.x + W.w * 0.7)}" cy="${n(W.y + W.h * 0.3)}" r="4"/><circle cx="${n(W.x + W.w * 0.7 + 2)}" cy="${n(W.y + W.h * 0.3 - 1)}" r="3.4" class="rm-moonc"/><circle cx="${n(W.x + 5)}" cy="${n(W.y + 6)}" r=".7"/><circle cx="${n(W.x + 12)}" cy="${n(W.y + 15)}" r=".6"/><circle cx="${n(W.x + 22)}" cy="${n(W.y + 20)}" r=".7"/></g>` +
        `<g class="rm-cloud"><ellipse cx="${n(W.x + W.w * 0.35)}" cy="${n(W.y + 6)}" rx="8" ry="3.4"/><ellipse cx="${n(W.x + W.w * 0.62)}" cy="${n(W.y + 5)}" rx="7" ry="3.8"/></g>` +
        `<g class="rm-rain"><g class="rm-r1">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${n(W.x + 3 + i * 5)} ${n(W.y - 14 + (i % 2) * 5)}l-1 3"/>`).join("")}${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${n(W.x + 3 + i * 5)} ${n(W.y + 4 + (i % 2) * 5)}l-1 3"/>`).join("")}${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${n(W.x + 3 + i * 5)} ${n(W.y + 22 + (i % 2) * 5)}l-1 3"/>`).join("")}</g></g></g>` +
        `<rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="2" class="rm-wf"/><path class="rm-wf" d="M${wc} ${W.y}v${W.h}M${W.x} ${n(W.y + W.h / 2)}h${W.w}"/><rect x="${n(W.x - 2)}" y="${n(W.y + W.h)}" width="${W.w + 4}" height="2.4" rx="1" class="rm-sill"/>`;
      return o;
    },
    css: ".rm-wall{fill:var(--rm-wall)}.rm-floor{fill:var(--rm-floor)}.rm-base{fill:var(--rm-base)}.rm-rug{fill:var(--rm-rug);opacity:.28}" +
      ".rm-cf{fill:#f4ead8;stroke:var(--rm-frame);stroke-width:1}.rm-ck{stroke:#6b5a46;stroke-width:.7;fill:none}.rm-hh,.rm-mh{stroke:#2a211c;stroke-linecap:round}.rm-hh{stroke-width:1.3}.rm-mh{stroke-width:.9}.rm-ck2{fill:#2a211c}" +
      ".rm-stool{fill:var(--rm-bed)}.rm-pot{fill:var(--rm-pot)}.rm-leaf{fill:#5fb36a}.rm-leaf2{fill:#7bc984}.rm-plant{transform-box:fill-box;transform-origin:50% 100%;animation:rmSway 5s ease-in-out infinite}" +
      ".rm-bedf{fill:var(--rm-bed)}.rm-mat{fill:#f4ead8}.rm-pil{fill:#fff7ea}.rm-blk{fill:var(--rm-rug)}" +
      ".rm-dim{fill:#070b1f;opacity:0;transition:opacity .6s}.rm[data-night] .rm-dim{opacity:.3}.rm[data-sleep] .rm-dim{opacity:.55}" +
      ".rm-sky{fill:var(--rm-sky)}.rm[data-night] .rm-sky{fill:#16224d}.rm-sun{fill:#ffd978}.rm-moon{display:none;fill:#fff3c4}.rm-moonc{fill:#16224d}.rm[data-night] .rm-moon{display:inline}.rm[data-night] .rm-sun{display:none}" +
      ".rm-cloud,.rm-rain{display:none}.rm[data-rain] .rm-cloud{display:inline;fill:#dfe6ee}.rm[data-rain] .rm-rain{display:inline;fill:none;stroke:#6cc4ff;stroke-width:.7;stroke-linecap:round}.rm[data-rain] .rm-sky{fill:#8d9bb0}.rm[data-night][data-rain] .rm-sky{fill:#262f4a}" +
      ".rm-r1{animation:rmRain .9s linear infinite}.rm-wf{fill:none;stroke:var(--rm-frame);stroke-width:1.6}.rm-sill{fill:var(--rm-frame)}" +
      "@keyframes rmRain{from{transform:translateY(0)}to{transform:translateY(18px)}}@keyframes rmSway{0%,100%{transform:rotate(-1.5deg)}50%{transform:rotate(1.5deg)}}",
  },
};
const lumeRoomCss = (r) => `:root{${r.vars}}` + r.css;
/* LUMEROOM:end */


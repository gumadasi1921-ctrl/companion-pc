"use strict";
// ---------------------------------------------------------------- seletor de PC (lista, trocar, adicionar)
// Trocar de PC = gravar o PC ativo e recarregar a página: todo o estado em memória some (nada do PC anterior fica na tela).
const PC_COLORS = ["#4C9AFF", "#FF9F0A", "#30D158", "#BF5AF2", "#FF6B9A", "#64D2FF"], PC_COLOR_NAMES = ["Azul", "Laranja", "Verde", "Roxo", "Rosa", "Ciano"];
function pcPaint() {
  const a = PCL.active(), c = PC_COLORS[a.color % PC_COLORS.length];
  $("pc-name").textContent = a.name; $("pc-ini").textContent = a.name;   // o nome completo só aparece na barra lateral larga
  for (const id of ["pc-chip", "pc-chip2", "pc-chip3"]) { const el = $(id); el.style.setProperty("--pcc", c); el.setAttribute("aria-label", `PC ativo: ${a.name}. Trocar de PC`); }
  document.title = `Companion PC · ${a.name}`;
}
// deitado: no Início o selo do PC vai para a coluna da direita (acima dos pontinhos); nas outras telas fica no trilho
const shortMQ = matchMedia("(orientation: landscape) and (max-height: 560px)");
function pcPlace() { document.body.classList.toggle("pc-col", shortMQ.matches && vis("inicio") && $("t-inicio").classList.contains("paged")); }
shortMQ.addEventListener("change", pcPlace);
function pcSwitch(id) { if (id === PCL.active().id) { pcClose(); return; } pcActivate(id); location.reload(); }
let pcEditId = null, pcCopyStep = null;   // pcCopyStep: null | {dst} escolhendo a origem | {dst, src} confirmando
function pcCopyHtml(x, list) {
  const st = pcCopyStep && pcCopyStep.dst === x.id ? pcCopyStep : null;
  if (!st) return `<button class="btn sm" data-pc="copy" data-id="${x.id}">Copiar layout do outro PC</button>`;
  const nm = (id) => esc((list.find((y) => y.id === id) || {}).name || "");
  if (!st.src) return `<div class="pccopy" role="group" aria-label="Copiar o layout do Início de"><small>Copiar o layout do Início de:</small>${list.filter((y) => y.id !== x.id).map((y) => `<button class="btn sm" data-pc="copysrc" data-id="${x.id}" data-src="${y.id}">${esc(y.name)}</button>`).join("")}</div>`;
  return `<div class="pccopy" role="group"><small>Substituir o layout de ${nm(x.id)} pelo de ${nm(st.src)}?</small><button class="btn sm danger" data-pc="copydo" data-id="${x.id}" data-src="${st.src}">Substituir</button><button class="btn sm" data-pc="copyno">Cancelar</button></div>`;
}
const MONI = '<svg class="pcmon" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-monitor"/></svg>';
function pcRender() {
  const act = PCL.active().id, list = PCL.list();
  $("pcs-list").innerHTML = list.map((x) => pcEditId === x.id
    ? `<div class="pcedit"><input class="fi" id="pe-name" maxlength="30" value="${esc(x.name)}" aria-label="Nome do PC"><div class="pccolors" role="group" aria-label="Cor do PC">${PC_COLORS.map((c, i) => `<button type="button" data-pc="color" data-id="${x.id}" data-c="${i}" style="--pcc:${c}" aria-label="${PC_COLOR_NAMES[i]}" aria-pressed="${i === x.color % PC_COLORS.length}">${MONI}</button>`).join("")}</div><button class="btn sm" data-pc="save" data-id="${x.id}">Salvar</button>${list.length > 1 ? `<button class="btn sm danger" data-pc="del" data-id="${x.id}">Remover</button>` : ""}<button class="btn sm" data-pc="cancel">Cancelar</button>${list.length > 1 ? pcCopyHtml(x, list) : ""}</div>`
    : `<div class="pcrow"><button class="pcpick${x.id === act ? " on" : ""}" data-pc="pick" data-id="${x.id}" style="--pcc:${PC_COLORS[x.color % PC_COLORS.length]}"><svg class="pcmon" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-monitor"/></svg><span><b>${esc(x.name)}</b><small>${esc(x.base.replace(/^https?:\/\//, ""))}</small></span><span class="pcst">${x.id === act ? "ativo" : x.hasToken ? "" : "sem pareamento"}</span></button><button class="btn sm" data-pc="edit" data-id="${x.id}" aria-label="Editar ${esc(x.name)}">Editar</button></div>`).join("");
}
function pcOpen(add) {
  pcEditId = null; $("pcs").classList.remove("hidden"); pcRender();
  $("pcs-add").classList.toggle("hidden", !add); $("pcs-acts").classList.toggle("hidden", !!add); $("pcs-list").classList.toggle("hidden", !!add);
  if (add) { $("pa-msg").textContent = ""; setTimeout(() => ($("pa-base").value ? $("pa-code") : $("pa-name")).focus(), 50); }
}
function pcClose() { $("pcs").classList.add("hidden"); }
$("pc-chip").onclick = $("pc-chip2").onclick = $("pc-chip3").onclick = () => { buzz(8); pcOpen(false); };
$("pcs-close").onclick = pcClose;
$("pcs-addbtn").onclick = () => { $("pa-name").value = ""; $("pa-base").value = ""; $("pa-code").value = ""; pcOpen(true); };
$("pa-cancel").onclick = () => pcOpen(false);
$("pcs-list").onclick = (e) => {
  const b = e.target.closest("[data-pc]"); if (!b) return; const id = b.dataset.id;
  switch (b.dataset.pc) {
    case "pick": pcSwitch(id); break;
    case "edit": pcEditId = id; pcRender(); setTimeout(() => $("pe-name") && $("pe-name").focus(), 30); break;
    case "color": { const n = $("pe-name") ? $("pe-name").value : ""; PCL.update(id, { color: +b.dataset.c }); pcPaint(); pcRender(); if ($("pe-name")) $("pe-name").value = n; break; }
    case "cancel": pcEditId = null; pcCopyStep = null; pcRender(); break;
    case "copy": pcCopyStep = { dst: id }; pcRender(); break;
    case "copysrc": if (!PCH.has(b.dataset.src) && b.dataset.src !== PCL.active().id) { toast("Esse PC ainda não tem layout próprio", "bad"); break; } pcCopyStep = { dst: id, src: b.dataset.src }; pcRender(); break;
    case "copyno": pcCopyStep = null; pcRender(); break;
    case "copydo": { const ok = PCH.copy(b.dataset.src, id, PCL.active().id); pcCopyStep = null; pcEditId = null; if (!ok) { toast("Esse PC ainda não tem layout próprio", "bad"); pcRender(); break; } if (id === PCL.active().id) { LAY.sync(); location.reload(); } else { toast("Layout copiado", "ok"); pcRender(); } break; }
    case "save": { const n = $("pe-name").value.trim().slice(0, 30); if (n) { PCL.update(id, { name: n }); pcPaint(); } pcEditId = null; pcRender(); break; }
    case "del": { const was = id === PCL.active().id; PCL.remove(id); PCH.remove(id); pcEditId = null; if (was) location.reload(); else pcRender(); break; }
  }
};
$("pcs-add").onsubmit = (e) => {
  e.preventDefault();
  const code = $("pa-code").value.replace(/\D/g, "");
  if (code.length !== 6) { $("pa-msg").textContent = "Digite os 6 dígitos do código que aparece no painel do PC."; return; }
  if (location.protocol === "https:" && /^http:/i.test($("pa-base").value.trim())) { $("pa-msg").textContent = "Este app está em https: o PC precisa de um endereço https (Tailscale)."; return; }
  let ent;
  try { ent = PCL.add({ name: $("pa-name").value, base: $("pa-base").value }); } catch (err) { $("pa-msg").textContent = err.message; return; }
  try { sessionStorage.setItem("pcc.pend", JSON.stringify({ id: ent.id, code })); } catch {}   // o código (6 dígitos, vale 120 s) só atravessa a recarga
  pcActivate(ent.id); location.reload();
};
// link de pareamento: <app>/#add=<endereço do PC>~<código de 6 dígitos>  (nunca leva token)
(() => {
  const m = location.hash.match(/[#&]add=([^&]+)/); if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  const [b, c] = decodeURIComponent(m[1]).split("~");
  setTimeout(() => { $("pa-name").value = ""; $("pa-base").value = PCL.norm(b) || ""; $("pa-code").value = /^\d{6}$/.test(c || "") ? c : ""; pcOpen(true); }, 0);
})();
pcPaint();

// ---------------------------------------------------------------- layouts: gerenciar (Ajustes › Aparência e editor de widgets)
let layOpt = null;   // id do layout com as opções abertas
function layPaint() { const n = LAY.active().name; $("lay-cur").textContent = n; $("wd-lay-n").textContent = n; $("wd-lay").setAttribute("aria-label", `Layout: ${n}. Trocar de layout`); }
function layMode(m) {   // list | form | share | imp | prev
  for (const [id, on] of [["lay-list", m === "list"], ["lay-form", m === "form"], ["lay-share", m === "share"], ["lay-imp", m === "imp"], ["lay-prev", m === "prev"], ["lay-acts", m === "list"], ["lay-sub", m === "list"], ["lay-undo-row", m === "list" && !!FULL.undoInfo()]]) $(id).classList.toggle("hidden", !on);
  $("lay-msg").textContent = "";
}
function layRender() {
  layPaint(); $("lay-undo-row").classList.toggle("hidden", !FULL.undoInfo());
  $("lay-list").innerHTML = LAY.list().map((x) => layOpt === x.id
    ? `<div class="pcedit">${x.isDefault ? `<b>${esc(x.name)}</b>` : `<input class="fi" id="ly-name" maxlength="30" value="${esc(x.name)}" aria-label="Nome do layout"><button class="btn sm" data-ly="ren" data-id="${x.id}">Renomear</button>`}<button class="btn sm" data-ly="dup" data-id="${x.id}">Duplicar</button><button class="btn sm" data-ly="share" data-id="${x.id}">Compartilhar</button>${x.isDefault ? "" : `<button class="btn sm danger" data-ly="del" data-id="${x.id}">Apagar</button>`}<button class="btn sm" data-ly="close">Fechar</button></div>`
    : `<div class="pcrow"><button class="pcpick${x.active ? " on" : ""}" data-ly="pick" data-id="${x.id}"><span><b>${esc(x.name)}</b>${x.isDefault ? "<small>vale para todos os PCs</small>" : ""}</span><span class="pcst">${x.active ? "em uso" : ""}</span></button><button class="btn sm" data-ly="opt" data-id="${x.id}" aria-label="Opções de ${esc(x.name)}">Opções</button></div>`).join("");
}
function layOpen() { layOpt = null; $("lay").classList.remove("hidden"); layMode("list"); layRender(); }
function layClose() { $("lay").classList.add("hidden"); }
const layErr = (e) => { $("lay-msg").textContent = e.message || "Não consegui"; };
$("lay-open").onclick = $("wd-lay").onclick = () => { buzz(8); layOpen(); };
$("lay-close").onclick = layClose;
$("lay-list").onclick = (e) => {
  const b = e.target.closest("[data-ly]"); if (!b) return; const id = b.dataset.id; $("lay-msg").textContent = "";
  try {
    switch (b.dataset.ly) {
      case "pick": if (id === LAY.active().id) { layClose(); break; } LAY.apply(id); location.reload(); break;   // recarrega: tema e widgets nascem já certos
      case "opt": layOpt = id; layRender(); setTimeout(() => $("ly-name") && $("ly-name").focus(), 30); break;
      case "close": layOpt = null; layRender(); break;
      case "ren": LAY.rename(id, $("ly-name").value); layOpt = null; layRender(); toast("Renomeado", "ok"); break;
      case "dup": LAY.duplicate(id); layOpt = null; layRender(); toast("Duplicado", "ok"); break;
      case "del": {
        if (id === LAY.active().id) { $("lay-msg").textContent = "Troque para outro layout antes de apagar este."; break; }
        const rm = LAY.remove(id); layOpt = null; layRender();
        undoToast("Layout apagado", () => { LAY.restore(rm); layRender(); }, "Desfazer", null, 6000); break;
      }
      case "share": layOpt = null; $("lay-share-p").textContent = LAY_SHARE_P; $("lay-code").value = LAY.code(id); layMode("share"); setTimeout(() => $("lay-code").select(), 30); layShareId = id; break;
    }
  } catch (err) { layErr(err); }
};
let layShareId = null, layPending = null;
const layDt = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const LAY_SHARE_P = "O código leva só o tema, o destaque e os widgets: nunca token, endereço de PC nem caminho. Se você colar num mensageiro, ele passa por esse serviço. Prefira AirDrop ou o arquivo.";
const LAY_FULL_P = "O código completo leva Início, menu, aparência, tela de espera, Lume, avisos e ajustes do aparelho: nunca token, endereço de PC, identificação do aparelho nem histórico. Prefira AirDrop ou o arquivo.";
$("lay-all").onclick = () => { buzz(8); try { layShareId = "__full"; $("lay-code").value = FULL.code(); $("lay-share-p").textContent = LAY_FULL_P; layMode("share"); setTimeout(() => $("lay-code").select(), 30); } catch (err) { layErr(err); } };
$("lay-undo").onclick = () => { try { FULL.undo(); location.reload(); } catch (err) { layErr(err); } };
function layPreview(parsed) {
  layPending = parsed;
  $("lay-prev-list").innerHTML = FULL.preview(parsed).map((g) => `<label class="pcrow lay-pg"><input type="checkbox" data-pg="${g.id}" checked><span><b>${esc(g.label)}</b><small>${g.changed ? `${g.changed} ${g.changed === 1 ? "ajuste muda" : "ajustes mudam"}` : "já está assim"}</small></span></label>`).join("");
  const ig = parsed.ignored;
  $("lay-prev-ign").classList.toggle("hidden", !ig.length);
  $("lay-prev-ign").textContent = ig.length ? `Ignorado (${ig.length}): ` + ig.slice(0, 8).map((x) => `${x.k} (${x.why})`).join(", ") + (ig.length > 8 ? "…" : "") : "";
  layMode("prev");
}
$("lay-prev-x").onclick = () => { layPending = null; layMode("imp"); };
$("lay-prev-ok").onclick = () => {
  try {
    const ids = Array.from($("lay-prev-list").querySelectorAll("input:checked"), (i) => i.dataset.pg);
    FULL.apply(layPending, ids); try { sessionStorage.setItem("pcc.impdone", "1"); } catch {}
    location.reload();
  } catch (err) { layErr(err); }
};
$("lay-new").onclick = () => { $("lay-name").value = ""; layMode("form"); setTimeout(() => $("lay-name").focus(), 30); };
$("lay-form-x").onclick = () => { layMode("list"); layRender(); };
$("lay-form").onsubmit = (e) => { e.preventDefault(); try { LAY.create($("lay-name").value); layMode("list"); layRender(); toast("Layout criado a partir do atual", "ok"); } catch (err) { layErr(err); } };
$("lay-share-x").onclick = () => { layMode("list"); layRender(); };
$("lay-copy").onclick = async () => {
  const t = $("lay-code").value;
  try { await navigator.clipboard.writeText(t); toast("Código copiado", "ok"); } catch { $("lay-code").select(); try { document.execCommand("copy"); toast("Código copiado", "ok"); } catch { $("lay-msg").textContent = "Selecione o código e copie."; } }
};
$("lay-save").onclick = () => {
  try {
    const full = layShareId === "__full", text = full ? FULL.file() : LAY.file(layShareId), name = full ? "completo" : (LAY.list().find((x) => x.id === layShareId) || {}).name || "layout";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = "layout-" + name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".json";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("Arquivo salvo", "ok");
  } catch (err) { layErr(err); }
};
$("lay-impbtn").onclick = () => { $("lay-imp-text").value = ""; $("lay-imp-file").value = ""; $("lay-imp-name").value = ""; layMode("imp"); setTimeout(() => $("lay-imp-text").focus(), 30); };
$("lay-imp-x").onclick = () => { layMode("list"); layRender(); };
$("lay-imp-file").onchange = (e) => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  if (f.size > 32768) { $("lay-msg").textContent = "Esse arquivo é grande demais para ser um layout."; e.target.value = ""; return; }
  const r = new FileReader(); r.onload = () => { $("lay-imp-text").value = String(r.result || ""); }; r.readAsText(f);
};
$("lay-imp-ok").onclick = () => {
  try { if (FULL.isFull($("lay-imp-text").value)) { layPreview(FULL.parse($("lay-imp-text").value)); return; }   // PCL2: prévia "O que vai mudar"
    const x = LAY.import($("lay-imp-text").value, $("lay-imp-name").value.trim() || null); layMode("list"); layRender(); toast(`Importado: ${x.name}`, "ok"); } catch (err) { layErr(err); }
};
layPaint();
try { if (sessionStorage.getItem("pcc.impdone") && FULL.undoInfo()) { sessionStorage.removeItem("pcc.impdone"); setTimeout(() => undoToast("Layout importado", () => { try { FULL.undo(); location.reload(); } catch {} }, "Desfazer importação", null, 10000), 600); } } catch {}

// ---------------------------------------------------------------- seções e vistas
// 5 seções na barra (Início, Controle, Botões, Tarefas, Mais). "mais" é uma lista que leva às demais vistas;
// em tela larga (barra lateral) elas aparecem direto. Vistas de um GROUP ficam lado a lado em tela larga
// e viram sub-abas nas outras.
const SECTIONS = {
  inicio: [["inicio", "Início"]],
  ctrl: [["mouse", "Mouse e teclado"], ["screen", "Tela do PC"]],
  deck: [["deck", "Botões"]],
  tasks: [["tasks", "Tarefas"]],
  mais: [["more", "Mais"], ["dash", "Sistema"], ["media", "Tocando"], ["mix", "Mixer"], ["noise", "Ruído"], ["games", "Jogos"], ["dota", "Dota"], ["work", "Trabalho"], ["weather", "Tempo"],
    ["send", "Arquivos"], ["power", "Energia"], ["widgets", "Widgets do Início"], ["mascot", "Lume"], ["reminders", "Lembretes"], ["calendar", "Calendário"], ["recap", "Retrospectiva"], ["sys", "Ajustes"]],
};
const GROUPS = { ctrl: ["mouse", "screen"], radio: ["media", "mix", "noise"] };
const SPLIT = { ctrl: "minmax(0,1fr) minmax(0,1.7fr)", radio: "minmax(0,1fr) minmax(0,1.1fr) minmax(0,.9fr)" };
const VIEWS = Object.values(SECTIONS).flat().map(([n]) => n);
const LABEL = Object.fromEntries(Object.values(SECTIONS).flat());
const secOf = (v) => Object.keys(SECTIONS).find((s) => SECTIONS[s].some(([n]) => n === v)) || "inicio";
const groupOf = (v) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(v));
const wideMQ = matchMedia("(min-width: 1000px) and (min-height: 600px) and (orientation: landscape)");
const railMQ = matchMedia("(orientation: landscape) and (min-width: 640px)");   // trilho lateral: o botão Mais dele já volta para a lista (sem a barra "‹ Mais")
const MAIN = $("main"), lastView = store.get("views", {});
let shown = new Set();
const vis = (v) => shown.has(v);
function showView(name, temp) {
  if (!VIEWS.includes(name)) name = "inicio";          // vista lembrada que não existe mais
  const wide = wideMQ.matches, prevName = prefs.tab;
  if (name === "more" && wide) name = "dash";           // na barra lateral não há tela de lista
  const sec = secOf(name), grp = groupOf(name), multi = wide && !!grp;
  shown = new Set(multi ? GROUPS[grp] : [name]);
  const oldOn = fxOn() && fxFull() && prevName !== name ? [...document.querySelectorAll(".tab.on")].map((el) => ({ el, top: el.scrollTop })) : [];
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", shown.has(t.id.slice(2))));
  navMark(name); fxTab(prevName, name, oldOn);
  MAIN.classList.toggle("multi", multi);
  MAIN.style.gridTemplateColumns = multi ? SPLIT[grp] : "";
  const items = [];
  if (!multi) {
    if (sec === "mais" && name !== "more" && !wide && !railMQ.matches && !navBar.includes(navItemOf(name))) items.push(["more", "‹ Mais", true]);
    if (grp) GROUPS[grp].forEach((v) => items.push([v, LABEL[v]]));
  }
  const sub = $("subtabs");
  sub.classList.toggle("hidden", !items.length);
  sub.innerHTML = items.map(([n, l, back]) => `<button role="tab" data-view="${n}"${back ? ' class="back"' : ` aria-selected="${n === name}"${n === name ? ' class="on"' : ""}`}>${l}</button>`).join("");
  document.querySelectorAll(".tab.on:not(.fx-ghost)").forEach((t) => (t.scrollTop = 0));
  prefs.tab = name;
  if (!temp) { store.set("tab", name); lastView[sec] = name; store.set("views", lastView); }
  if (!vis("mouse")) $("kbd").blur();
  if (vis("dash")) requestAnimationFrame(drawSparks);
  if (vis("screen")) requestAnimationFrame(() => { layoutScreen(); screenLoop(); });
  if (vis("media") || vis("mix")) { mixT = 0; renderMixer(); pollMixer(); }
  if (vis("mix")) loadProfiles();
  if (vis("noise")) nzRender();
  if (vis("games")) loadGamesExtra();
  if (vis("dota")) dotaShow();
  if (vis("work")) loadWork(true);
  if (vis("weather")) wxShow();
  if (vis("tasks")) loadTasks();
  if (vis("inicio")) { homeShow(); if (fxFirst || prevName !== name) fxCascade(); fxFirst = false; }
  if (vis("mascot")) lumeRender();
  if (vis("widgets")) wdShow();
  if (vis("reminders")) remLoad();
  if (vis("calendar")) clShow();
  if (vis("recap")) rcTab();
  if (vis("sys")) stOpen();
  pcPlace();
  try { lumePaint(); } catch {}
}
$("subtabs").onclick = (e) => { const b = e.target.closest("[data-view]"); if (b) { buzz(8); showView(b.dataset.view); } };

// ---------------------------------------------------------------- Ajustes: grupos -> subtelas (só apresentação; ids e chaves salvas não mudam)
// A página aberta fica só em memória (ST.pg); em tela larga (>= 600 px) a lista fica à esquerda e o detalhe à direita.
var ST = { pg: "" };
const stPg = (id) => document.querySelector('.st-pg[data-pg="' + id + '"]');
const stWide = () => $("t-sys").clientWidth >= 600;
const stTop = (id) => { let p = stPg(id); while (p && p.dataset.parent) p = stPg(p.dataset.parent); return p ? p.dataset.pg : id; };
function stVals() {
  try { fxDiag(); } catch {}
  const al = ["al-download", "al-export", "al-misplaced", "al-trello", "al-monday", "al-gpu", "al-cpu", "al-net", "sw-pcnotif", "al-ram"].filter((i) => $(i) && $(i).classList.contains("on")).length;
  const city = (typeof wx !== "undefined" && wx.d && wx.d.place && wx.d.place.name) || "Sem cidade";
  const modes = { auto: "Automático", light: "Claro", dark: "Escuro" }, lm = { on: "Ligado", hide: "Só pela tela", off: "Desligado" };
  let lume = ""; try { lume = lm[LM.cfg().mode] || ""; } catch {}
  const V = {
    pcname: PCL.active().name, pcs: PCL.active().name,
    look: prefs.theme === "fallout" ? "Fallout" : (prefs.theme === "liquid" ? "Líquido · " : "Moderno · ") + (modes[prefs.mode] || ""),
    nav: (navCfg().order.length - navCfg().hidden.length) + " na barra", home: city, wx: city,
    tf: (() => { try { const n = tfWc().length; return n ? n + (n === 1 ? " cidade" : " cidades") : ""; } catch { return ""; } })(),
    alerts: al + " alertas ligados", al: al + " ligados", lume,
    pomo: pm.d ? "Foco " + pm.d.config.focus_min + " min" : "", work: pm.d ? "Foco " + pm.d.config.focus_min + " min" : "",
    device: innerWidth + "×" + innerHeight,
  };
  document.querySelectorAll("[data-st-v]").forEach((b) => { const v = b.querySelector(".st-v"); if (v) v.textContent = V[b.dataset.stV] || ""; });
  if ($("st-screen")) $("st-screen").textContent = innerWidth + "×" + innerHeight;
  if (typeof BK !== "undefined") BK.paint();
}
function stSync() {
  const wide = stWide(), pg = ST.pg || (wide ? "pcs" : ""), p = stPg(pg), top = stTop(pg);
  $("st").classList.toggle("in", !!ST.pg);
  document.querySelectorAll(".st-pg").forEach((x) => x.classList.toggle("on", x === p));
  document.querySelectorAll(".st-groups .st-row").forEach((r) => r.classList.toggle("on", wide && r.dataset.go === top));
  if (p) {
    const par = p.dataset.parent ? stPg(p.dataset.parent) : null;
    $("st-title").textContent = p.dataset.title;
    $("st-back").textContent = "‹ " + (par ? par.dataset.title : "Ajustes");
    $("st-back").classList.toggle("hidden", wide && !par);
  }
  stVals();
}
function stGo(id) { ST.pg = id; stSync(); $("t-sys").scrollTop = 0; $("st-detail").scrollTop = 0; }
function stOpen() { stSync(); }
$("st-back").onclick = () => { buzz(8); const p = stPg(ST.pg); stGo(p && p.dataset.parent ? p.dataset.parent : ""); };
$("t-sys").addEventListener("click", (e) => {
  const r = e.target.closest(".st-row"); if (!r) { setTimeout(stVals, 0); return; }
  buzz(8);
  if (r.dataset.go) stGo(r.dataset.go);
  else if (r.id === "st-pcopen") pcOpen(false);
  else if (r.dataset.view) showView(r.dataset.view);
  else if (r.id === "st-pomo") { pm.mode = "foco"; store.set("tkmode", "foco"); pm.cfg = true; pomoShowMode(); if (pm.d) pomoRender(); showView("tasks"); }
});
$("t-sys").addEventListener("change", () => setTimeout(stVals, 0));
addEventListener("resize", () => { if (vis("sys")) stSync(); });
// busca: título + descrição de cada linha (e dos títulos de seção); tocar abre a subtela, rola até a linha e a destaca
const stNorm = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function stIndex() {
  const out = [];
  document.querySelectorAll(".st-pg").forEach((pg) => {
    const top = stPg(stTop(pg.dataset.pg)), path = top && top !== pg ? top.dataset.title + " › " + pg.dataset.title : pg.dataset.title;
    pg.querySelectorAll(":scope > h2, .set").forEach((el) => {
      const lab = el.matches("h2") ? el : el.querySelector("label, .st-t");
      const title = lab ? (lab.firstChild && lab.firstChild.nodeType === 3 ? lab.firstChild.textContent : lab.textContent).trim() : "";
      if (!title) return;
      const text = el.matches("h2") ? el.textContent : [...el.querySelectorAll("label, .st-t, [aria-label]")].map((x) => x.textContent + " " + (x.getAttribute("aria-label") || "")).join(" ");
      out.push({ pg: pg.dataset.pg, title, path, key: stNorm(title + " " + text + " " + path), h: el.matches("h2") });
    });
  });
  return out;
}
function stFind(pg, title) {
  const p = stPg(pg); if (!p) return null;
  return [...p.querySelectorAll(":scope > h2, .set")].find((el) => { const l = el.matches("h2") ? el : el.querySelector("label, .st-t"); return l && l.textContent.trim().startsWith(title); }) || null;
}
function stSearch() {
  const q = stNorm($("st-q").value).trim(), res = $("st-res"), groups = document.querySelector(".st-groups");
  res.classList.toggle("hidden", !q); groups.classList.toggle("hidden", !!q);
  if (!q) { res.innerHTML = ""; return; }
  const words = q.split(/\s+/), hits = stIndex().filter((e) => words.every((w) => e.key.includes(w))).slice(0, 25);
  res.innerHTML = hits.length ? hits.map((e, i) => `<button class="set st-row" role="listitem" data-hit="${i}"><span class="st-t">${esc(e.title)}<small>${esc(e.path)}</small></span></button>`).join("") : '<div class="set"><span class="st-t">Nada encontrado<small>Tente outra palavra</small></span></div>';
  res._hits = hits;
}
$("st-q").addEventListener("input", stSearch);
$("st-q").addEventListener("keydown", (e) => { if (e.key === "Escape") { $("st-q").value = ""; stSearch(); } });
$("st-res").addEventListener("click", (e) => {
  const b = e.target.closest("[data-hit]"); if (!b) return; buzz(8);
  const h = $("st-res")._hits[+b.dataset.hit]; $("st-q").value = ""; stSearch(); stGo(h.pg);
  requestAnimationFrame(() => { const el = stFind(h.pg, h.title); if (!el) return; el.scrollIntoView({ block: "center" }); el.classList.add("st-hit"); setTimeout(() => el.classList.remove("st-hit"), 1800); });
});


// ---- barra de navegação configurável (Ajustes › Barra de navegação). A configuração {v,order,hidden} é uma chave de layout ("nav").
// Itens fora da barra (ou que não cabem: LAY.NAV.CAP) ficam sempre acessíveis em Mais (lista na vista "more" e, na barra lateral larga, abaixo do rótulo Mais).
const NAVM = {   // id: [rótulo na barra, rótulo longo, ícone, vista de entrada]
  inicio: ["Início", "Início", "house", "inicio"], ctrl: ["Controle", "Controle", "mouse-pointer-2", "mouse"], deck: ["Botões", "Botões", "layout-grid", "deck"],
  tasks: ["Tarefas", "Tarefas", "check-check", "tasks"], dash: ["Sistema", "Sistema", "activity", "dash"], media: ["Rádio", "Rádio e mixer", "headphones", "media"],
  games: ["Jogos", "Jogos", "gamepad-2", "games"], dota: ["Dota", "Dota", "dota", "dota"], work: ["Trabalho", "Trabalho", "briefcase", "work"],
  weather: ["Tempo", "Tempo", "cloud-sun", "weather"], send: ["Arquivos", "Arquivos", "folder-open", "send"], power: ["Energia", "Energia", "log-out", "power"],
  widgets: ["Widgets", "Widgets do Início", "layout-grid", "widgets"], mascot: ["Lume", "Lume", "heart", "mascot"], sys: ["Ajustes", "Ajustes", "sliders-horizontal", "sys"],
  reminders: ["Lembretes", "Lembretes", "bell", "reminders"], calendar: ["Calendário", "Calendário", "calendar", "calendar"], recap: ["Retrospectiva", "Retrospectiva do mês", "clapperboard", "recap"],
};
let navBar = [], navMode = false;   // ids que estão na barra agora; navMode = a barra foi montada para o trilho?
const navCfg = () => LAY.NAV.norm(store.get("nav", null)) || LAY.NAV.def();
const navItemOf = (v) => {   // vista → item da barra a que ela pertence
  if (v === "more") return null;
  if (groupOf(v) === "ctrl") return "ctrl";
  if (v === "mix" || v === "noise") return "media";
  const s = secOf(v); return s === "mais" ? v : s;
};
const navIc = (n, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-${n}"/></svg>`;
function navBuild() {
  const cfg = navCfg();
  const all = cfg.order.filter((id) => !cfg.hidden.includes(id));
  navMode = railMQ.matches; navBar = railMQ.matches ? all : all.slice(0, LAY.NAV.CAP);   // trilho (deitado/tablet): todos os visíveis, rolando; em pé: os 4 primeiros + Mais
  const rest = cfg.order.filter((id) => !navBar.includes(id)), nav = $("nav"), bdg = (id) => (id === "tasks" ? '<b class="badge tk-b hidden"></b>' : "");
  [...nav.children].forEach((c) => { if (!c.classList.contains("rail-top")) c.remove(); });
  // itens (e, na barra larga, o grupo "Mais") ficam no .nav-scroll, que rola no trilho; o botão Mais fica fora, fixo no rodapé
  nav.insertAdjacentHTML("beforeend",
    '<div class="nav-scroll">' + navBar.map((id) => `<button data-nid="${id}">${navIc(NAVM[id][2], "ni")}<span>${NAVM[id][0]}</span>${bdg(id)}</button>`).join("") +
    (rest.length ? '<div class="nav-label nm-label">Mais</div>' + rest.map((id) => `<button class="nm" data-nid="${id}">${navIc(NAVM[id][2], "ni")}<span>${NAVM[id][1]}</span>${bdg(id)}</button>`).join("") : "") + '<div class="liq" aria-hidden="true"><i class="lens"></i></div></div>' +
    (rest.length || railMQ.matches ? `<button class="nav-more" data-nid="mais" data-sec="mais">${navIc("ellipsis", "ni")}<span>Mais</span></button>` : ""));
  const sc = nav.querySelector(".nav-scroll"); sc.addEventListener("scroll", navFade, { passive: true }); if (window.ResizeObserver) new ResizeObserver(() => { navFade(); liqPlace(true); }).observe(sc);
  $("more-list").innerHTML = !rest.length ? '<div class="mnone">Todos os itens já estão na barra lateral.</div>' : rest.map((id) => `<button class="mrow" data-nid="${id}">${navIc(NAVM[id][2], "mi")}<span>${NAVM[id][1]}</span>${bdg(id)}</button>`).join("");
  navBadge(); navMark(prefs.tab);
}
function navFade() {   // fade em cima/embaixo só no trilho (no .nav-scroll com display: contents não há rolagem) quando ainda há itens fora da vista
  const s = document.querySelector("#nav .nav-scroll"); if (!s) return;
  const rail = getComputedStyle(s).display !== "contents", t = rail && s.scrollTop > 2, b = rail && s.scrollTop + s.clientHeight < s.scrollHeight - 2;
  s.style.setProperty("--nf-t", t ? "22px" : "0px"); s.style.setProperty("--nf-b", b ? "22px" : "0px");
}
function navReveal() {   // o item ativo rola para a vista (só no trilho)
  const s = document.querySelector("#nav .nav-scroll"), a = s && s.querySelector("button.on"); if (!a || getComputedStyle(s).display === "contents") return;
  const r = a.getBoundingClientRect(), c = s.getBoundingClientRect(), m = 24;
  if (r.top < c.top + m) s.scrollTop += r.top - c.top - m; else if (r.bottom > c.bottom - m) s.scrollTop += r.bottom - c.bottom + m;
  navFade();
}
addEventListener("resize", () => { if (typeof navMode !== "undefined" && navMode !== railMQ.matches) { navBuild(); showView(prefs.tab, true); } navFade(); navReveal(); liqPlace(true); });   // reserva do listener do railMQ (em pé 4 + Mais; deitado todos)
function navMark(name) {   // marca o item da barra da vista atual (Mais acende quando a vista não está na barra)
  const it = navItemOf(name);
  document.body.classList.toggle("onbar", navBar.includes(it));   // a tela ativa já aparece no trilho: o título dela pode sair no deitado
  document.querySelectorAll("nav [data-nid]").forEach((b) => b.classList.toggle("on", b.dataset.nid === it || (b.dataset.nid === "mais" && (name === "more" || (!!it && !navBar.includes(it))))));
  navReveal(); navFade(); liqPlace();
}
// Tema Líquido: a gota (cabeça .h rápida + cauda .t atrasada; o filtro gooey as funde enquanto se afastam) vai até o botão ativo.
// Posição por offsetLeft/offsetTop (o indicador mora no .nav-scroll, então rola junto com o trilho). O botão Mais do trilho fica fora dele: ali o fundo vem do CSS (.liq-off).
const fxOn = () => document.documentElement.dataset.fx === "liquid";
/* Modos do Líquido: "full" = tudo; "calm" = Reduzir movimento do sistema ligado (só esmaecer, sem deslocar/escalar/borrar: pede a Apple); "off" = Economia do Lume (nada anima).
   O Líquido NUNCA liga a Economia sozinho. data-fxm no <html> espelha o modo para o CSS. */
const fxReduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
const fxMode = () => (document.documentElement.classList.contains("lm-still") ? "off" : fxReduceMQ.matches ? "calm" : "full");
const fxStill = () => fxMode() === "off", fxFull = () => fxMode() === "full";
function fxSync() { document.documentElement.dataset.fxm = fxMode(); try { fxDiag(); if (typeof gy !== "undefined" && gy.on) { if (!fxOn()) gyroOff(); else gyroListen(fxFull() && !document.hidden); } } catch {} }
document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("fx-hid", document.hidden));   // fundo animado pausa com a página oculta
(fxReduceMQ.addEventListener ? fxReduceMQ.addEventListener("change", fxSync) : fxReduceMQ.addListener && fxReduceMQ.addListener(fxSync));
// Diagnóstico (Ajustes › Aparência, só no Líquido): mostra o que está ligado de verdade neste aparelho e testa se o navegador anima
function fxDiag() {
  const box = $("fx-diag-rows"); if (!box) return;
  const m = fxMode(), sup = (q) => { try { return CSS.supports(q); } catch { return false; } };
  const sens = typeof DeviceOrientationEvent === "undefined" ? "Indisponível" : (typeof DeviceOrientationEvent.requestPermission === "function" ? (window.isSecureContext ? "Disponível (pede permissão)" : "Precisa de HTTPS") : "Disponível");
  const rows = [
    ["Reduzir movimento (sistema)", fxReduceMQ.matches ? "LIGADO — só esmaecer. Desligue em Ajustes do aparelho › Acessibilidade › Movimento" : "Desligado"],
    ["Economia do Lume", document.documentElement.classList.contains("lm-still") ? "LIGADA — nada anima (Ajustes › Lume)" : "Desligada"],
    ["Animação do Líquido", { full: "Completa", calm: "Calma (esmaecer)", off: "Parada" }[m]],
    ["Seletor :has()", sup("selector(:has(*))") ? "Sim" : "Não (o afundar do widget não funciona)"],
    ["Vidro (backdrop-filter)", sup("backdrop-filter: blur(2px)") || sup("-webkit-backdrop-filter: blur(2px)") ? "Sim" : "Não"],
    ["Sensor de movimento", sens],
  ];
  const html = rows.map(([k, v]) => `<div class="fxd-r"><span>${k}</span><b>${v}</b></div>`).join("");
  if (box._h !== html) { box._h = html; box.innerHTML = html; }
}
// Reflexo vivo: (1) o brilho segue o dedo nos cartões de vidro (--mx/--my/--gl, só no elemento tocado); (2) opcional, a inclinação do celular
// (DeviceOrientation; no iOS exige permissão por toque e HTTPS, então só liga pelo botão em Ajustes). Custo: o sensor só escuta com o Líquido em modo
// completo e a página visível; as variáveis --tx/--ty mudam no máximo ~15×/s e só se o movimento passar de 0,03.
const FX_GLASS = ".hw, .card, .tile, .dbtn, .lgame, .mlist";
let fxTouch = null, fxTouchRaf = 0, fxLastPt = null;
function fxGlow(el, e, a) { const r = el.getBoundingClientRect(); el.style.setProperty("--mx", (e.clientX - r.left).toFixed(0) + "px"); el.style.setProperty("--my", (e.clientY - r.top).toFixed(0) + "px"); el.style.setProperty("--gl", a); }
document.addEventListener("pointerdown", (e) => { if (!fxOn() || fxStill()) return; const el = e.target.closest && e.target.closest(FX_GLASS); if (!el) return; fxTouch = el; fxGlow(el, e, 0.45); }, { passive: true });
document.addEventListener("pointermove", (e) => {
  if (!fxTouch) return; fxLastPt = e;
  if (!fxTouchRaf) fxTouchRaf = requestAnimationFrame(() => { fxTouchRaf = 0; if (fxTouch && fxLastPt) fxGlow(fxTouch, fxLastPt, 0.45); });
}, { passive: true });
const fxGlowEnd = () => { if (fxTouch) { fxTouch.style.setProperty("--gl", "0"); fxTouch = null; } };
document.addEventListener("pointerup", fxGlowEnd, { passive: true }); document.addEventListener("pointercancel", fxGlowEnd, { passive: true });
const gy = { on: false, h: null, t: 0, x: 0, y: 0 };
function gyroListen(on) {
  if (gy.h) { removeEventListener("deviceorientation", gy.h); gy.h = null; }
  if (!on) return;
  gy.h = (e) => {
    const now = performance.now(); if (now - gy.t < 66) return; gy.t = now;
    const ang = (screen.orientation && screen.orientation.angle) || 0, g = (e.gamma || 0) / 45, b = ((e.beta || 0) - 40) / 45;
    let x = ang === 90 ? b : ang === 270 ? -b : g, y = ang === 90 ? -g : ang === 270 ? g : b;
    x = Math.max(-1, Math.min(1, x)); y = Math.max(-1, Math.min(1, y));
    if (Math.abs(x - gy.x) < 0.03 && Math.abs(y - gy.y) < 0.03) return;
    gy.x = x; gy.y = y; const st = document.documentElement.style; st.setProperty("--tx", x.toFixed(2)); st.setProperty("--ty", y.toFixed(2));
  };
  addEventListener("deviceorientation", gy.h, { passive: true });
}
function gyroPaint(msg) { const b = $("fx-gyro"); if (b) { b.textContent = gy.on ? "Desativar" : "Ativar"; b.classList.toggle("primary", gy.on); } if (msg && $("fx-gyro-out")) $("fx-gyro-out").textContent = msg; }
async function gyroToggle() {
  if (gy.on) { gyroOff(); gyroPaint("Desligado."); return; }
  if (!fxOn()) { gyroPaint("Escolha o tema Líquido primeiro."); return; }
  try {
    if (typeof DeviceOrientationEvent === "undefined") { gyroPaint("Este aparelho não tem sensor de movimento."); return; }
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      if (!window.isSecureContext) { gyroPaint("O iPhone só libera o sensor em HTTPS (use o endereço https do PC pelo Tailscale)."); return; }
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== "granted") { gyroPaint("Permissão negada. Para liberar de novo, feche o app e abra outra vez."); return; }
    }
  } catch { gyroPaint("Não foi possível ligar o sensor."); return; }
  gy.on = true; document.documentElement.style.setProperty("--gg", "0.2"); if (fxFull() && !document.hidden) gyroListen(true);
  gyroPaint(fxFull() ? "Ligado: incline o celular." : "Ligado, mas parado no modo calmo/Economia.");
}
function gyroOff() { gy.on = false; gyroListen(false); const st = document.documentElement.style; st.removeProperty("--gg"); st.removeProperty("--tx"); st.removeProperty("--ty"); gy.x = gy.y = 0; gyroPaint(); }
document.addEventListener("click", (e) => { if (e.target.closest("#fx-gyro")) gyroToggle(); });
document.addEventListener("visibilitychange", () => { if (gy.on) gyroListen(!document.hidden && fxFull()); });
document.addEventListener("click", (e) => {
  const b = e.target.closest("#fx-test"); if (!b) return;
  const out = $("fx-test-out"), card = $("fx-diag"), t0 = performance.now();
  out.textContent = "Testando…";
  let css = "bloqueadas";
  try { card.classList.remove("fx-in"); void card.offsetWidth; card.classList.add("fx-in"); css = card.getAnimations().length ? "rodando" : "bloqueadas"; setTimeout(() => card.classList.remove("fx-in"), 900); } catch {}
  let wa; try { wa = b.animate([{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 700, easing: "cubic-bezier(.34,1.56,.64,1)" }); } catch {}
  if (!wa) { out.textContent = "Este navegador não anima (Web Animations indisponível)."; return; }
  setTimeout(() => { if (out.textContent === "Testando…") out.textContent = "Sem resposta: o navegador não avançou a animação (aba em segundo plano ou animação bloqueada). Animações CSS do tema: " + css + "."; }, 1800);
  wa.finished.then(() => { out.textContent = `Web Animations: ok (${Math.round(performance.now() - t0)} ms). Animações CSS do tema: ${css}.`; }, () => { out.textContent = "Teste interrompido."; });
});
// posição da vista na ordem das abas (item da barra na ordem escolhida em Ajustes, depois a sub-aba): decide para que lado a página desliza
const fxRank = (v) => { const i = navCfg().order.indexOf(navItemOf(v)), g = groupOf(v); return (i < 0 ? 99 : i) * 100 + (g ? Math.max(0, GROUPS[g].indexOf(v)) : 0); };
function fxGhosts(oldOn, dir) {   // a tela que SAI vira uma cópia sem ids que recua (escala .9, -18%), desfoca e some em 520 ms (WAAPI); só no modo completo
  const main = $("main"); if (!main || !oldOn.length) return;
  oldOn.forEach(({ el, top }) => {
    const g = el.cloneNode(true); g.removeAttribute("id"); g.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    g.classList.remove("fx-r", "fx-l"); g.classList.add("on", "fx-ghost"); g.setAttribute("aria-hidden", "true"); g.inert = true;
    main.appendChild(g); g.scrollTop = top;
    const done = () => g.remove(); setTimeout(done, 800);
    try { g.animate([{ opacity: 1, transform: "none", filter: "blur(0px)" }, { opacity: 0, transform: `translate3d(${-dir * 18}%,0,0) scale(.9)`, filter: "blur(8px)" }], { duration: 520, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" }).finished.then(done, done); } catch { done(); }
  });
}
function fxTab(a, b, oldOn) {   // Líquido: a tela que entra vem do lado (72 px, escala .94) com spring e sobra; a que sai recua e desfoca (fxGhosts). Só transform/opacity (+ blur curto na que sai)
  if (!fxOn() || fxStill() || !a || a === b) return;
  const cls = fxRank(b) >= fxRank(a) ? "fx-r" : "fx-l";
  if (fxFull() && oldOn && oldOn.length) fxGhosts(oldOn, cls === "fx-r" ? 1 : -1);
  document.querySelectorAll(".tab.on:not(.fx-ghost)").forEach((t) => { t.classList.remove("fx-r", "fx-l"); void t.offsetWidth; t.classList.add(cls); clearTimeout(t._fx); t._fx = setTimeout(() => t.classList.remove(cls), 340); });
}
var fxFirst = true;
function fxCascade() {   // Líquido: ao abrir o Início os widgets entram em cascata (12 px + fade, 40 ms entre um e outro, no máximo 8 degraus)
  if (!fxOn() || fxStill()) return;
  $("home").querySelectorAll(".hw").forEach((w, i) => { w.style.setProperty("--fi", Math.min(i, 9)); w.classList.add("fx-in"); clearTimeout(w._fx); w._fx = setTimeout(() => w.classList.remove("fx-in"), 1600); });
}
document.addEventListener("touchstart", () => {}, { passive: true });   // iOS só aplica :active (afundar e voltar do widget) se houver um touchstart no documento
// Tema Líquido: a LENTE (.lens) vai até o botão ativo. Em "full" ela estica no sentido do movimento, se achata ao chegar e volta (WAAPI, só transform, 700 ms);
// nos outros modos (calmo/Economia) salta direto. Posição por offsetLeft/offsetTop (o indicador mora no .nav-scroll, então rola junto com o trilho).
// O botão Mais do trilho fica fora dele: ali o fundo vem do CSS (.liq-off).
function liqPlace(instant) {
  const nav = $("nav"), liq = nav && nav.querySelector(".liq"); if (!liq) return;
  const a = nav.querySelector("button.on[data-nid]");
  if (!fxOn() || !a || !a.offsetWidth || a.offsetParent !== liq.offsetParent) { nav.classList.add("liq-off"); return; }
  nav.classList.remove("liq-off");
  const lens = liq.querySelector(".lens"), x = a.offsetLeft, y = a.offsetTop, w = a.offsetWidth, h = a.offsetHeight;
  liq.style.setProperty("--lw", w + "px"); liq.style.setProperty("--lh", h + "px");
  const fin = `translate3d(${x}px,${y}px,0)`, px = liq._x, py = liq._y; liq._x = x; liq._y = y;
  lens.style.transform = fin;
  if (instant || !fxFull() || px == null || (px === x && py === y) || !lens.animate) return;
  const dx = x - px, dy = y - py, horiz = Math.abs(dx) >= Math.abs(dy), dist = Math.hypot(dx, dy), span = horiz ? w : h;
  const st = Math.min(2.4, 1 + 0.55 * (dist / span)), sq = Math.max(0.52, Math.pow(1 / st, 0.85)), sc = (k, j) => (horiz ? `scale(${k},${j})` : `scale(${j},${k})`);
  const tr = (t, s) => `translate3d(${px + dx * t}px,${py + dy * t}px,0) ${s}`, over = Math.sign(horiz ? dx : dy) * 8;
  try {
    lens.getAnimations().forEach((an) => an.cancel());
    lens.animate([
      { transform: tr(0, sc(1, 1)), offset: 0 },
      { transform: tr(0.42, sc(st, sq)), offset: 0.42, easing: "ease-out" },
      { transform: `translate3d(${x + (horiz ? over : 0)}px,${y + (horiz ? 0 : over)}px,0) ${sc(0.9, 1.1)}`, offset: 0.74, easing: "ease-in-out" },
      { transform: `translate3d(${x}px,${y}px,0) ${sc(1.04, 0.97)}`, offset: 0.88 },
      { transform: fin + " scale(1,1)", offset: 1 },
    ], { duration: 650, easing: "cubic-bezier(.3,.7,.4,1)" });
  } catch {}
}
// cápsula encolhe ao rolar para baixo e volta ao rolar para cima (escuta em captura: scroll não borbulha; só reage a rolagem vertical de .tab)
const fxScrollY = new WeakMap();
document.addEventListener("scroll", (e) => {
  const t = e.target; if (!fxOn() || !t || !t.classList || !t.classList.contains("tab")) return;
  const y = t.scrollTop, last = fxScrollY.get(t) || 0, d = y - last, nav = $("nav");
  if (d > 8 && y > 48) { fxScrollY.set(t, y); nav.classList.add("shr"); } else if (d < -8 || y <= 8) { fxScrollY.set(t, y); nav.classList.remove("shr"); } else if (Math.abs(d) > 40) fxScrollY.set(t, y);
}, { capture: true, passive: true });
try { if (navigator.userAgentData && !/iPhone|iPad|iPod/.test(navigator.userAgent)) document.documentElement.dataset.refr = "1"; } catch {}   // refração real (backdrop-filter com filtro SVG) só no Chromium; WebKit/iOS imita com gradientes
function navGo(id) {
  buzz(8);
  if (id === "mais") return showView("more");
  if (SECTIONS[id] && id !== "mais") { const last = lastView[id]; return showView(VIEWS.includes(last) && secOf(last) === id ? last : SECTIONS[id][0][0]); }
  showView(NAVM[id][3]);
}
let tkN = 0;
function navBadge() {
  document.querySelectorAll(".tk-b").forEach((b) => { b.textContent = tkN > 99 ? "99+" : tkN; b.classList.toggle("hidden", !tkN); b.parentElement.setAttribute("aria-label", tkN ? `Tarefas, ${tkN} pendentes` : "Tarefas"); });
}
$("nav").onclick = $("more-list").onclick = (e) => { const b = e.target.closest("[data-nid]"); if (b) navGo(b.dataset.nid); };
// configuração (Ajustes): ligar/desligar, subir/descer, restaurar
function navRender() {
  const cfg = navCfg();
  $("nav-list").innerHTML = cfg.order.map((id, i) => {
    const on = !cfg.hidden.includes(id), n = NAVM[id][1], pos = cfg.order.filter((x) => !cfg.hidden.includes(x)).indexOf(id);
    return `<div class="wd-row" data-id="${id}"><button class="switch${on ? " on" : ""}" data-nop="tg" aria-pressed="${on}" aria-label="${n} na barra"></button>
      <div class="wd-nm">${navIc(NAVM[id][2], "hi")}<span class="wd-n">${n}</span><small>${on ? (pos >= LAY.NAV.CAP ? "No trilho (em pé fica em Mais)" : "Na barra") : "Em Mais"}</small></div>
      <button data-nop="up" aria-label="Subir ${n}"${i === 0 ? " disabled" : ""}>${navIc("chevron-up", "hi")}</button>
      <button data-nop="dn" aria-label="Descer ${n}"${i === cfg.order.length - 1 ? " disabled" : ""}>${navIc("chevron-down", "hi")}</button></div>`;
  }).join("");
}
function navSave(cfg) {
  if (cfg) store.set("nav", cfg); else store.del("nav");
  navBuild(); navRender();
  const t = document.querySelector(".tab.on"), y = t ? t.scrollTop : 0; showView(prefs.tab, true); if (t) t.scrollTop = y;   // refaz as sub-abas ("‹ Mais") sem pular a rolagem
  if (typeof micFabPaint === "function" && typeof micFab !== "undefined") micFabPaint(); }
$("nav-list").onclick = (e) => {
  const b = e.target.closest("[data-nop]"), row = e.target.closest(".wd-row"); if (!b || !row || b.disabled) return;
  buzz(8);
  const cfg = navCfg(), id = row.dataset.id, i = cfg.order.indexOf(id), op = b.dataset.nop;
  if (op === "tg") {
    if (!cfg.hidden.includes(id)) { if (cfg.order.length - cfg.hidden.length <= 1) return toast("A barra precisa de pelo menos 1 item", "warn"); cfg.hidden.push(id); }
    else cfg.hidden = cfg.hidden.filter((x) => x !== id);
  } else {
    const j = op === "up" ? i - 1 : i + 1; if (j < 0 || j >= cfg.order.length) return;
    [cfg.order[i], cfg.order[j]] = [cfg.order[j], cfg.order[i]];
  }
  navSave(cfg);
  const nb = $("nav-list").querySelector(`[data-id="${id}"] [data-nop="${op}"]`); if (nb && !nb.disabled) nb.focus({ preventScroll: true });
};
$("nav-reset").onclick = () => { buzz(8); navSave(null); toast("Barra de navegação restaurada", "ok"); };
navBuild(); navRender();
wideMQ.addEventListener("change", () => showView(prefs.tab));
railMQ.addEventListener("change", () => { navBuild(); showView(prefs.tab, true); });

// ---------------------------------------------------------------- abertura (uma vez por carregamento)
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
function bootLine(t, dim) {
  const box = $("boot-lines"); if ($("boot").classList.contains("done")) return;
  box.querySelector(".cur")?.classList.remove("cur");
  const d = document.createElement("div"); d.className = "l cur" + (dim ? " dim" : ""); d.textContent = t; box.appendChild(d);
}
function bootDone(now) { setTimeout(() => $("boot").classList.add("done"), now || REDUCED ? 0 : 500); }
bootLine("PC COMPANION 1.6");
bootLine("Terminal de bolso para o seu PC", true);
bootLine(`Conectando pelo ${viaName()}…`);
setTimeout(() => bootDone(true), 5000);   // sem PC: mostra o app com o aviso de conexão


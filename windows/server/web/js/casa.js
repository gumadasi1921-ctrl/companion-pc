"use strict";
// ---------------------------------------------------------------- Casa (Lote 10): Wake-on-LAN
// O PC ativo (o de casa) envia o pacote mágico para ligar outro PC da rede. Só "enviado": o pacote não confirma que o PC ligou.
// Vale só com a chave "Permitir ligar PCs" ligada nos DOIS lados (Ajustes › Casa + painel do PC) e SEMPRE pede confirmação.
// A lista (nome + MAC) fica no config.json do PC ativo; o app só edita pelo servidor.
/* CA:begin */
const CA_MAX = 8;
// "aa-bb-cc-dd-ee-ff", "AABB.CCDD.EEFF", 12 hex -> "AA:BB:CC:DD:EE:FF"; inválido, só zeros ou só F = ""
function caMac(v) {
  const h = String(v == null ? "" : v).replace(/[:\-.\s]/g, "").toLowerCase();
  if (!/^[0-9a-f]{12}$/.test(h) || /^0{12}$|^f{12}$/.test(h)) return "";
  return h.match(/../g).join(":").toUpperCase();
}
// lista nova ao adicionar: {list} ou {err}
function caAdd(list, name, mac) {
  const n = String(name || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim(), m = caMac(mac);
  if (!n || n.length > 30) return { err: "Nome de 1 a 30 caracteres" };
  if (!m) return { err: "MAC inválido: use 6 pares de hexadecimais, ex.: AA:BB:CC:DD:EE:FF" };
  if (list.length >= CA_MAX) return { err: "No máximo 8 PCs" };
  if (list.some((x) => x.mac === m)) return { err: "Esse MAC já está na lista" };
  return { list: [...list, { name: n, mac: m }] };
}
/* CA:end */

const WL = { on: false, items: [], t: 0, busy: false, ok: false, sent: {}, pick: null };
const wlAppOn = () => store.get("wolon", false) === true;
const wlCan = () => wlAppOn() && WL.on && !!(welcome && welcome.wol);
const wlEls = () => [...$("home").querySelectorAll('.hw[data-w="wol"]')];
const wlHm = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function wlLoad(force) {
  if (WL.busy || !ws || ws.readyState !== 1 || !(welcome && welcome.features && welcome.features.wol) || (!force && WL.t && Date.now() - WL.t < 30000)) return;
  WL.busy = true;
  send("wol.list").then((r) => { wlSet(r); }).catch(() => { WL.t = Date.now() - 20000; }).finally(() => { WL.busy = false; });
}
function wlSet(r) { WL.t = Date.now(); WL.ok = true; WL.on = !!(r && r.on); WL.items = r && Array.isArray(r.items) ? r.items : []; homeUpd("wol"); wlRender(); }
const wlMsg = () => (!(welcome && welcome.features && welcome.features.wol) ? "Atualize o Companion neste PC para usar" : !welcome.wol ? "Desligado no PC: ligue em Configurações no painel do PC" : !wlAppOn() ? "Ligue em Ajustes › Início e widgets › Casa" : !WL.ok ? "Carregando…" : !WL.items.length ? "Nenhum PC na lista: adicione em Ajustes › Casa" : "");
Object.assign(HOME_W, {
  wol: {
    name: "Ligar PC", icon: "monitor", sizes: "PALG", def: "P",
    html(z) { return `${z === "P" ? "" : '<div class="hw-t"><span>Ligar PC</span><span></span></div>'}<div class="pq tf-b" data-clip data-k="b"></div>`; },
    ready: () => true,
    upd(el) {
      wlLoad(false);
      const m = wlMsg(), z = el.dataset.z, b = hk(el, "b");
      if (m) return setHtml(b, `<div class="tf-emp">${esc(m)}</div>`);
      const n = { P: 1, A: 4, L: 2, G: 6 }[z];
      setHtml(b, WL.items.slice(0, n).map((t) => `<div class="wl-r"><span class="wl-n">${esc(t.name)}</span><button class="btn tf-bt" data-wl="${esc(t.id)}">Ligar</button>${WL.sent[t.id] ? `<span class="wl-s">enviado às ${wlHm(WL.sent[t.id])}</span>` : ""}</div>`).join(""));
    },
  },
});
$("home").addEventListener("click", (e) => {
  if ($("home").classList.contains("editing")) return;
  const b = e.target.closest("[data-wl]"); if (!b || !wlCan()) return;
  const t = WL.items.find((x) => x.id === b.dataset.wl); if (!t) return;
  buzz(); WL.pick = t.id; setText($("wl-t"), `Enviar o pacote Wake-on-LAN para «${t.name}»?`); $("wl").classList.remove("hidden");
});
const wlClose = () => { WL.pick = null; $("wl").classList.add("hidden"); };
$("wl-no").onclick = wlClose;
$("wl").addEventListener("click", (e) => { if (e.target === $("wl")) wlClose(); });
$("wl-ok").onclick = async () => {
  const id = WL.pick; if (!id || !wlCan()) return wlClose();
  $("wl-ok").disabled = true;
  try { await send("wol.send", { id }); WL.sent[id] = Date.now(); toast("Pacote enviado. Isso não confirma que o PC ligou", "ok"); homeUpd("wol"); }
  catch (err) { toast(err && err.message && err.message !== "offline" ? err.message : "Não consegui enviar", "bad"); }
  $("wl-ok").disabled = false; wlClose();
};

// ---- Ajustes › Início e widgets › Casa
function wlRender() {
  const sw = $("sw-wolon"); sw.classList.toggle("on", wlAppOn());
  const feat = !!(welcome && welcome.features && welcome.features.wol);
  setText($("ca-st"), !welcome ? "" : !feat ? "Atualize o Companion neste PC para usar" : !welcome.wol ? "Desligado no PC: ligue em Configurações no painel do PC" : "Ligado no PC");
  $("ca-list").innerHTML = WL.items.length ? WL.items.map((t) => `<div class="set"><label>${esc(t.name)}<small>${esc(t.mac)}</small></label><button class="btn sm" data-ca-del="${esc(t.id)}">Remover</button></div>`).join("") : '<div class="set"><label>Nenhum PC<small>Adicione o nome e o MAC do PC a ligar (até 8)</small></label></div>';
  $("ca-add").disabled = !feat || WL.items.length >= CA_MAX;
}
async function wlSave(list, ok) {
  try { const r = await send("wol.set", { items: list }); wlSet(r); toast(ok, "ok"); return true; }
  catch (err) { toast(err && err.message && err.message !== "offline" ? err.message : "Não consegui salvar", "bad"); return false; }
}
$("sw-wolon").onclick = () => { store.set("wolon", !wlAppOn()); wlRender(); homeUpd("wol"); };
$("ca-add").onclick = async () => {
  const r = caAdd(WL.items.map((t) => ({ name: t.name, mac: t.mac })), $("ca-name").value, $("ca-mac").value);
  if (r.err) return toast(r.err, "bad");
  buzz(6); if (await wlSave(r.list, "PC adicionado")) { $("ca-name").value = ""; $("ca-mac").value = ""; }
};
$("ca-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ca-del]"); if (!b) return;
  const old = WL.items.map((t) => ({ name: t.name, mac: t.mac })), list = WL.items.filter((t) => t.id !== b.dataset.caDel).map((t) => ({ name: t.name, mac: t.mac }));
  buzz(6); wlSave(list, "PC removido").then((ok) => { if (ok) undoToast("PC removido", () => { wlSave(old, "PC de volta"); }); });
});
document.querySelector('[data-go="ca"]').addEventListener("click", () => { wlLoad(true); wlRender(); });
wlRender();

"use strict";
// ---------------------------------------------------------------- Ditado (Lote 9)
// Falar no celular, texto em memória, copiar; na aba Teclado (Controle) dá para digitar no PC: só com a chave "Permitir ditado no PC"
// ligada nos DOIS lados (Ajustes do app + painel do PC), sempre com confirmação, até 500 caracteres. O texto nunca é guardado em disco
// nem vai ao log; some ao enviar ou ao tocar em Limpar. Voz: Web Speech do Safari (áudio processado pela Apple) ou o microfone do teclado do iOS.
/* DC:begin */
const DC_MAX = 500;
// junta o ditado novo ao texto, com um espaço, respeitando o limite; cut = true se algo ficou de fora
function dcAppend(cur, add) {
  const a = String(cur || "").trim(), b = String(add || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!b) return { text: a.slice(0, DC_MAX), cut: false };
  const all = a ? a + " " + b : b;
  return { text: all.slice(0, DC_MAX), cut: all.length > DC_MAX };
}
const DC_ERR = { "not-allowed": "Microfone ou ditado não permitido (Ajustes do iOS). Use o microfone do teclado.", "service-not-allowed": "Ditado não permitido (Ajustes do iOS). Use o microfone do teclado.", "no-speech": "Não ouvi nada", "network": "Sem conexão para ditar", "audio-capture": "Microfone indisponível", "aborted": "" };
const dcErr = (code) => (Object.hasOwn(DC_ERR, code) ? DC_ERR[code] : "Não deu para ditar. Use o microfone do teclado.");
/* DC:end */

const DC = { text: "", on: false, rec: null, msg: "", confirm: false, busy: false };
const dcApi = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
const dcPcOn = () => store.get("dictpc", false) === true && !!(welcome && welcome.dictation);
const dcAll = () => [...$("home").querySelectorAll('.hw[data-w="dictate"]')];
function dcPaint() {
  const open = !$("dc").classList.contains("hidden");
  for (const el of dcAll()) {
    const ta = hk(el, "ta"), pv = hk(el, "pv"), mic = el.querySelector('[data-dc="mic"]');
    if (ta && document.activeElement !== ta && ta.value !== DC.text) ta.value = DC.text;
    if (pv) setText(pv, DC.msg || DC.text || "Toque em Ditar");
    if (mic) setText(mic, DC.on ? "Parar" : "Ditar");
  }
  if (!open) return;
  const ta = $("dc-ta"); if (document.activeElement !== ta && ta.value !== DC.text) ta.value = DC.text;
  setText($("dc-n"), DC.text.length + "/" + DC_MAX);
  setText($("dc-mic"), DC.on ? "Parar" : "Ditar");
  setText($("dc-msg"), DC.msg || (dcApi() ? "" : "Este navegador não dita aqui: toque no campo e use o microfone do teclado."));
  const can = dcPcOn(), conf = DC.confirm;
  $("dc-acts").classList.toggle("hidden", conf); $("dc-conf").classList.toggle("hidden", !conf);
  $("dc-send").disabled = !can || !DC.text || DC.busy;
  setText($("dc-why"), can ? "" : !(welcome && welcome.dictation) ? "Digitar no PC: desligado no painel do PC (Configurações)" : "Digitar no PC: ligue em Ajustes › Início e widgets › Mídia e pessoal");
  setText($("dc-conf-t"), `Digitar ${DC.text.length} caracteres no PC, onde estiver o foco agora?`);
}
function dcStop() { if (DC.rec) { try { DC.rec.stop(); } catch {} } }
function dcStart() {
  const API = dcApi();
  if (!API) { DC.msg = "Este navegador não dita aqui: toque no campo e use o microfone do teclado."; return dcPaint(); }
  if (DC.on) return dcStop();
  let rec; try { rec = new API(); } catch { DC.msg = dcErr("x"); return dcPaint(); }
  rec.lang = "pt-BR"; rec.continuous = false; rec.interimResults = false; rec.maxAlternatives = 1;
  rec.onresult = (ev) => { let fin = ""; for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) fin += ev.results[i][0].transcript + " "; if (fin) { const r = dcAppend(DC.text, fin); DC.text = r.text; DC.msg = r.cut ? "Limite de 500 caracteres" : ""; } };
  rec.onerror = (ev) => { DC.msg = dcErr(ev && ev.error); };
  rec.onend = () => { DC.on = false; DC.rec = null; if (DC.msg === "Ouvindo…") DC.msg = ""; dcPaint(); };
  DC.rec = rec; DC.on = true; DC.msg = "Ouvindo…";
  try { rec.start(); } catch { DC.on = false; DC.rec = null; DC.msg = dcErr("x"); }
  dcPaint();
}
function dcCopy() {
  if (!DC.text) return toast("Nada para copiar", "bad");
  const done = () => toast("Texto copiado", "ok"), old = () => { const t = document.createElement("textarea"); t.value = DC.text; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy") ? done() : toast("Não consegui copiar", "bad"); } catch { toast("Não consegui copiar", "bad"); } t.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(DC.text).then(done).catch(old); else old();
}
function dcClear() { dcStop(); DC.text = ""; DC.msg = ""; DC.confirm = false; dcPaint(); }
function dcOpen() { $("dc").classList.remove("hidden"); DC.confirm = false; dcPaint(); }
function dcClose() { dcStop(); DC.confirm = false; $("dc").classList.add("hidden"); }
async function dcSend() {
  if (!dcPcOn() || !DC.text || DC.busy) return;
  const text = DC.text; DC.busy = true; dcPaint();
  try { const r = await send("dictate.send", { text }); DC.text = ""; DC.msg = ""; DC.confirm = false; toast(`Digitado no PC (${r && r.n ? r.n : text.length} caracteres)`, "ok"); }
  catch (e) { DC.msg = e && e.message && e.message !== "offline" ? e.message : "Não consegui digitar no PC"; }
  DC.busy = false; dcPaint();
}

Object.assign(HOME_W, {
  dictate: {
    name: "Ditado", icon: "mic", sizes: "PALG", def: "A",
    html(z) {
      const bt = (a, l, c = "") => `<button class="btn tf-bt ${c}" data-dc="${a}">${l}</button>`;
      if (z === "P") return `<div class="pq tf-b" data-clip><div class="dc-pv" data-k="pv"></div><div class="tf-btns">${bt("mic", "Ditar", "primary")}${bt("copy", "Copiar")}</div></div>`;
      return `<div class="hw-t"><span>Ditado</span><span></span></div><textarea class="pe-ta dc-ta" data-k="ta" maxlength="${DC_MAX}" aria-label="Texto ditado" placeholder="Toque em Ditar e fale" spellcheck="false"></textarea><div class="tf-btns">${bt("mic", "Ditar", "primary")}${bt("copy", "Copiar")}${z === "L" ? "" : bt("clear", "Limpar")}</div>`;
    },
    ready: () => true,
    upd() { dcPaint(); },
  },
});

$("home").addEventListener("click", (e) => {
  if ($("home").classList.contains("editing")) return;
  const b = e.target.closest("[data-dc]"); if (!b) return; buzz();
  const a = b.dataset.dc; if (a === "mic") dcStart(); else if (a === "copy") dcCopy(); else if (a === "clear") dcClear();
});
$("home").addEventListener("input", (e) => { if (e.target.classList && e.target.classList.contains("dc-ta")) { DC.text = dcAppend("", e.target.value).text; dcPaint(); } });
$("dc-open").onclick = () => { buzz(); dcOpen(); };
$("dc-ta").addEventListener("input", () => { DC.text = dcAppend("", $("dc-ta").value).text; dcPaint(); });
$("dc-mic").onclick = () => { buzz(); dcStart(); };
$("dc-copy").onclick = () => { buzz(6); dcCopy(); };
$("dc-clear").onclick = () => { buzz(6); dcClear(); };
$("dc-close").onclick = dcClose;
$("dc-send").onclick = () => { if (!DC.text) return; buzz(6); DC.confirm = true; dcStop(); dcPaint(); };
$("dc-conf-no").onclick = () => { DC.confirm = false; dcPaint(); };
$("dc-conf-ok").onclick = () => { buzz(); dcSend(); };
$("dc").addEventListener("click", (e) => { if (e.target === $("dc")) dcClose(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) dcStop(); });
const dcSw = $("sw-dictpc"); dcSw.classList.toggle("on", store.get("dictpc", false) === true);
dcSw.onclick = () => { const v = !(store.get("dictpc", false) === true); store.set("dictpc", v); dcSw.classList.toggle("on", v); setText($("pe-dcst"), dcState()); dcPaint(); };
const dcState = () => (!welcome ? "" : !(welcome.features && welcome.features.personal) ? "Atualize o Companion no PC para usar" : welcome.dictation ? "Ligado no PC" : "Desligado no PC: ligue em Configurações no painel do PC");
document.querySelector('[data-go="pe"]').addEventListener("click", () => setText($("pe-dcst"), dcState()));

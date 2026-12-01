// Ditado (bloco DC de web/js/ditado.js) + fiação estática. Rodar: node tests/test_ditado.js
const vm = require("vm"), fs = require("fs"), path = require("path");
const html = require("./_web").html();
const m = html.match(/\/\* DC:begin \*\/([\s\S]*?)\/\* DC:end \*\//);
if (!m) { console.log("FALHA bloco DC não encontrado"); process.exit(1); }
const sb = { Array, Object, Math, Number, String, JSON }; vm.createContext(sb);
vm.runInContext(m[1] + "\nthis.T = { DC_MAX, dcAppend, dcErr };", sb);
const T = sb.T; let fail = 0;
const t = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? "OK   " : "FALHA", n, ok ? "" : `(${JSON.stringify(got)} != ${JSON.stringify(want)})`); };
t("junta com um espaço", T.dcAppend("olá", " mundo "), { text: "olá mundo", cut: false });
t("primeiro trecho", T.dcAppend("", "oi"), { text: "oi", cut: false });
t("controles e quebras viram espaço", T.dcAppend("", "a\n\nb\u0008c"), { text: "a b c", cut: false });
t("vazio não muda", T.dcAppend("x", "  "), { text: "x", cut: false });
t("limite de 500 e aviso", [T.dcAppend("a".repeat(498), "bcd").text.length, T.dcAppend("a".repeat(498), "bcd").cut, T.dcAppend("", "z".repeat(600)).text.length], [500, true, 500]);
t("erros conhecidos e desconhecido", [T.dcErr("no-speech"), T.dcErr("aborted"), T.dcErr("coisa").includes("microfone do teclado"), T.dcErr("not-allowed").includes("teclado")], ["Não ouvi nada", "", true, true]);
const rd = (p) => fs.readFileSync(path.join(__dirname, "..", "windows", "server", p), "utf8");
const idx = rd("web/index.html"), js = rd("web/js/ditado.js"), sw = rd("web/sw.js");
t("index e sw carregam o js", [idx.includes('<script src="js/ditado.js">'), sw.includes('"js/ditado.js"')], [true, true]);
t("botão Ditar na aba Teclado e diálogo", [idx.includes('id="dc-open"'), idx.includes('id="dc"'), idx.includes('id="sw-dictpc"')], [true, true, true]);
t("widget do Início NÃO envia ao PC (só o diálogo envia)", [/dictate\.send/.test(js), (js.match(/send\("dictate\.send"/g) || []).length], [true, 1]);
t("envio exige confirmação: dcSend só é chamado pelo botão de confirmar", (js.match(/dcSend\(\)/g) || []).length, 2);   // definição "dcSend()" + clique em dc-conf-ok
t("envio só com chave do app e do PC", js.includes("store.get(\"dictpc\", false) === true") && js.includes("welcome.dictation"), true);
t("widget fora do layout padrão", /HOME_DEF[\s\S]{0,400}"dictate"/.test(rd("web/js/tempo-previsao.js").split("const szFix")[0]), false);
console.log(fail ? `${fail} FALHA(S)` : "tudo certo"); process.exit(fail ? 1 : 0);

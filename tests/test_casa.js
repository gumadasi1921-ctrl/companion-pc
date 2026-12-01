// Casa / Wake-on-LAN (bloco CA de web/js/casa.js) + fiação estática. Rodar: node tests/test_casa.js
const vm = require("vm"), fs = require("fs"), path = require("path");
const html = require("./_web").html();
const m = html.match(/\/\* CA:begin \*\/([\s\S]*?)\/\* CA:end \*\//);
if (!m) { console.log("FALHA bloco CA não encontrado"); process.exit(1); }
const sb = { Array, Object, Math, Number, String, JSON }; vm.createContext(sb);
vm.runInContext(m[1] + "\nthis.T = { CA_MAX, caMac, caAdd };", sb);
const T = sb.T; let fail = 0;
const t = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? "OK   " : "FALHA", n, ok ? "" : `(${JSON.stringify(got)} != ${JSON.stringify(want)})`); };
const M = "AA:BB:CC:DD:EE:FF";
t("MAC em vários formatos", ["aa:bb:cc:dd:ee:ff", "AA-BB-CC-DD-EE-FF", "aabb.ccdd.eeff", "aabbccddeeff", " aa bb cc dd ee ff "].map(T.caMac), [M, M, M, M, M]);
t("MAC inválido", ["", "aa:bb", "gg:bb:cc:dd:ee:ff", "00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", null, "aa:bb:cc:dd:ee:ff:00"].map(T.caMac), ["", "", "", "", "", "", ""]);
t("adiciona", T.caAdd([], " Trabalho ", "aa-bb-cc-dd-ee-ff"), { list: [{ name: "Trabalho", mac: M }] });
t("nome vazio/longo", [T.caAdd([], "", M).err, T.caAdd([], "x".repeat(31), M).err], ["Nome de 1 a 30 caracteres", "Nome de 1 a 30 caracteres"]);
t("MAC repetido", T.caAdd([{ name: "a", mac: M }], "b", M.toLowerCase()).err, "Esse MAC já está na lista");
t("limite de 8", T.caAdd(Array.from({ length: 8 }, (_, i) => ({ name: "p" + i, mac: "AA:BB:CC:DD:EE:0" + i })), "n", "AA:BB:CC:DD:EE:99").err, "No máximo 8 PCs");
const rd = (p) => fs.readFileSync(path.join(__dirname, "..", "windows", "server", p), "utf8");
const idx = rd("web/index.html"), js = rd("web/js/casa.js"), sw = rd("web/sw.js");
t("index e sw carregam o js", [idx.includes('<script src="js/casa.js">'), sw.includes('"js/casa.js"')], [true, true]);
t("ajustes e confirmação existem", ['data-pg="ca"', 'id="sw-wolon"', 'id="ca-mac"', 'id="ca-add"', 'id="wl"', 'id="wl-ok"'].every((s) => idx.includes(s)), true);
t("envio só pelo botão Enviar do diálogo, com as duas chaves", [(js.match(/send\("wol\.send"/g) || []).length, js.includes("wlCan()"), /store\.get\("wolon", false\) === true/.test(js)], [1, true, true]);
t("mensagem diz 'enviado', nunca 'ligado'", [js.includes("enviado às"), js.includes("não confirma que o PC ligou"), /ligado às|PC ligou!/.test(js)], [true, true, false]);
t("widget fora do layout padrão", /HOME_DEF[\s\S]{0,400}"wol"/.test(rd("web/js/tempo-previsao.js").split("const szFix")[0]), false);
t("depende da funcionalidade do servidor", rd("web/js/tempo-previsao.js").includes('wol: "wol"'), true);
console.log(fail ? `${fail} FALHA(S)` : "tudo certo"); process.exit(fail ? 1 : 0);

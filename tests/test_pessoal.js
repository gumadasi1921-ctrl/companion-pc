// Funções puras dos widgets Mídia e pessoal (bloco PE) + fiação estática. Rodar: node tests/test_pessoal.js
const vm = require("vm"), fs = require("fs"), path = require("path");
const html = require("./_web").html();
const m = html.match(/\/\* PE:begin \*\/([\s\S]*?)\/\* PE:end \*\//);
if (!m) { console.log("FALHA bloco PE não encontrado"); process.exit(1); }
const sb = { Array, Object, Math, Number, Date, String, JSON }; vm.createContext(sb);
vm.runInContext(m[1] + "\nthis.T = { PE_QUOTES, PE_BREATH, peClean, peNote, peCount, peQuotesParse, peQuote, peLrcIdx, peBreath };", sb);
const T = sb.T; let fail = 0;
const t = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? "OK   " : "FALHA", n, ok ? "" : `(${JSON.stringify(got)} != ${JSON.stringify(want)})`); };

t("frases do app: lista não vazia, todas curtas", T.PE_QUOTES.length >= 30 && T.PE_QUOTES.every((q) => q.length <= 80), true);
t("mesma frase o dia todo / muda no dia seguinte", [T.peQuote(null, 2026, 5, 15) === T.peQuote(null, 2026, 5, 15), T.peQuote(null, 2026, 5, 15) !== T.peQuote(null, 2026, 5, 16)], [true, true]);
t("lista própria vale", T.peQuote(["só esta"], 2026, 0, 1), "só esta");
t("lista própria vazia: usa a do app", T.PE_QUOTES.includes(T.peQuote([], 2026, 0, 1)), true);
t("frases: linhas vazias e controles saem, máx 100", T.peQuotesParse("a\n\n  b  \r\nc\u0007d").length, 3);
t("frases: limite de 100 e 140 caracteres", [T.peQuotesParse("x\n".repeat(150)).length, T.peQuotesParse("y".repeat(300))[0].length], [100, 140]);
t("nota: corta em 500", [T.peNote("a".repeat(600)).length, T.peNote(5), T.peNote("ok")], [500, "", "ok"]);
t("contador: inteiro, limites, lixo vira 0", [T.peCount(3), T.peCount(1e9), T.peCount(-1e9), T.peCount("7"), T.peCount(1.5), T.peCount(null)], [3, 99999, -99999, 0, 0, 0]);
const L = [[1, "a"], [5, "b"], [9.5, "c"]];
t("letra: antes da primeira = -1", T.peLrcIdx(L, 0.5), -1);
t("letra: linha atual", [T.peLrcIdx(L, 1), T.peLrcIdx(L, 4.5), T.peLrcIdx(L, 5), T.peLrcIdx(L, 99)], [0, 0, 1, 2]);
t("respiração: fases 4/4/6", [T.peBreath(0).name, T.peBreath(3.9).left, T.peBreath(4).name, T.peBreath(8).name, T.peBreath(13.9).left, T.peBreath(14).name], ["Inspire", 1, "Segure", "Expire", 1, "Inspire"]);

// fiação estática
const rd = (p) => fs.readFileSync(path.join(__dirname, "..", "windows", "server", p), "utf8");
const idx = rd("web/index.html"), sw = rd("web/sw.js"), js = rd("web/js/pessoal.js");
t("index carrega js e css", [idx.includes('<script src="js/pessoal.js">'), idx.includes('href="css/pessoal.css"')], [true, true]);
t("sw precache", [sw.includes('"js/pessoal.js"'), sw.includes('"css/pessoal.css"')], [true, true]);
t("seis widgets registrados", ["lyrics", "frame", "qnote", "counter", "breath", "quote"].every((id) => new RegExp(`\n  ${id}: \{`).test(js)), true);
t("nenhum entra no layout padrão", ["lyrics", "frame", "qnote", "counter", "breath", "quote"].some((id) => new RegExp(`HOME_DEF[\s\S]{0,400}"${id}"`).test(rd("web/js/tempo-previsao.js").split("const szFix")[0])), false);
t("letras/foto dependem da funcionalidade do servidor", rd("web/js/tempo-previsao.js").includes('lyrics: "personal", frame: "personal"'), true);
t("ajustes: página e campos existem", ["data-pg=\"pe\"", "id=\"pe-quotes\"", "id=\"pe-frsec\"", "id=\"pe-lyst\"", "id=\"pe-frst\"", "id=\"pe-q-save\"", "id=\"pe-note-clear\""].every((s) => idx.includes(s)), true);
console.log(fail ? `${fail} FALHA(S)` : "tudo certo"); process.exit(fail ? 1 : 0);

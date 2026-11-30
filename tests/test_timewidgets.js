// Funções puras dos widgets de tempo e foco (bloco TF em web/index.html). Rodar: node tests/test_timewidgets.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "windows", "server", "web", "index.html"), "utf8");
const m = html.match(/\/\* TF:begin \*\/([\s\S]*?)\/\* TF:end \*\//);
if (!m) { console.log("FALHA bloco TF não encontrado"); process.exit(1); }
const sb = { Array, Object, Set, Math, Number, Date, Intl, String, JSON, Infinity }; vm.createContext(sb);
vm.runInContext(m[1] + "\nthis.T = { tfTzOk, tfClock, tfProgress, tfCountdown, tfPlaceNow, tfSun, tfUv, tfMoon, tfClk, tfHm, TF_CITIES };", sb);
const T = sb.T;
let fail = 0;
const t = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? "OK   " : "FALHA", name, ok ? "" : `(${JSON.stringify(got)} != ${JSON.stringify(want)})`); };

// fusos pelo Intl: todas as cidades da lista valem; fuso inválido não
t("cidades da lista têm fuso válido", T.TF_CITIES.every((c) => T.tfTzOk(c[1])), true);
t("fuso inválido", [T.tfTzOk("Mars/Olympus"), T.tfTzOk("")], [false, false]);
// 2026-06-15 12:00 UTC (sem horário de verão no Brasil; Tóquio UTC+9, Nova York UTC-4 em junho)
const noon = Date.UTC(2026, 5, 15, 12, 0);
t("Tóquio 21:00", T.tfClock(noon, "Asia/Tokyo").hm, "21:00");
t("Nova York 08:00", T.tfClock(noon, "America/New_York").hm, "08:00");
t("Londres 13:00 (verão)", T.tfClock(noon, "Europe/London").hm, "13:00");
// dia relativo: Auckland (UTC+12 em junho) às 23:00 UTC já é o dia seguinte (11:00); o dia "meu" é o do aparelho, então só comparo coerência
const a = T.tfClock(Date.UTC(2026, 5, 15, 23, 0), "Pacific/Auckland");
t("Auckland 11:00", a.hm, "11:00");
t("dia relativo é -1, 0 ou 1", [-1, 0, 1].includes(a.day), true);

// progresso: meio-dia local = 50% do dia; 1º de janeiro 00:00 = 0% do ano; 15/jun
const loc = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const p = T.tfProgress(loc(2026, 6, 15, 12, 0));
t("meio-dia = 50% do dia", Math.round(p.day * 100), 50);
t("segunda 00:00 = 0% da semana", T.tfProgress(loc(2026, 6, 15, 0, 0)).week, 0);   // 15/06/2026 é segunda
t("domingo 12:00 = ~93% da semana", Math.round(T.tfProgress(loc(2026, 6, 21, 12, 0)).week * 100), 93);
t("dia 1 00:00 = 0% do mês", T.tfProgress(loc(2026, 6, 1, 0, 0)).month, 0);
t("ano começa em 0", T.tfProgress(loc(2026, 1, 1, 0, 0)).year, 0);
t("15/jun = ~45% do ano", Math.round(T.tfProgress(loc(2026, 6, 15, 0, 0)).year * 100), 45);

// contagem regressiva
const cd = T.tfCountdown(loc(2026, 6, 15, 12, 0), "2026-06-25");
t("faltam 10 dias", [cd.days, cd.past, cd.today], [10, false, false]);
t("hoje", T.tfCountdown(loc(2026, 6, 15, 12, 0), "2026-06-15").today, true);
t("passou há 2 dias", [T.tfCountdown(loc(2026, 6, 15, 12, 0), "2026-06-13").days, T.tfCountdown(loc(2026, 6, 15, 12, 0), "2026-06-13").past], [-2, true]);
t("data inválida", [T.tfCountdown(0, "2026-02-30"), T.tfCountdown(0, "x"), T.tfCountdown(0, null)], [null, null, null]);
const c2 = T.tfCountdown(loc(2026, 6, 15, 12, 0), "2026-06-16");
t("12 h até o dia seguinte", [c2.dd, c2.hh, c2.mm], [0, 12, 0]);

// hora do lugar a partir da leitura do Open-Meteo (instante da busca = 15:07 UTC, cidade em UTC-3 -> leitura "12:00")
const upd = Date.UTC(2026, 5, 15, 15, 7) / 1000;
const pn = T.tfPlaceNow("2026-06-15T12:00", upd, upd + 600);   // 10 min depois
t("hora do lugar = 12:17 naive", pn, Date.UTC(2026, 5, 15, 12, 17) / 1000);
t("sem hora = null", T.tfPlaceNow(null, upd, upd), null);
t("fuso de 45 min (Nepal UTC+5:45)", T.tfPlaceNow("2026-06-15T20:45", upd, upd), Date.UTC(2026, 5, 15, 20, 52) / 1000);

// sol
const R = "2026-06-15T06:30", S = "2026-06-15T17:30", N = (h, mi) => Date.UTC(2026, 5, 15, h, mi) / 1000;
t("antes do nascer", T.tfSun(R, S, N(5, 30)), { state: "before", left_s: 3600, frac: 0 });
t("meio do dia", T.tfSun(R, S, N(12, 0)), { state: "day", left_s: 5.5 * 3600, frac: 0.5 });
t("depois do pôr", T.tfSun(R, S, N(18, 0)).state, "after");
t("sem horário = null", [T.tfSun(null, S, N(12, 0)), T.tfSun(R, S, null), T.tfSun(S, R, N(12, 0))], [null, null, null]);
t("duração", [T.tfHm(5.5 * 3600), T.tfHm(25 * 60), T.tfHm(0)], ["5 h 30 min", "25 min", "0 min"]);

// UV (faixas da OMS)
t("UV", [2.9, 3, 6, 8, 11, 12].map(T.tfUv), ["Baixo", "Moderado", "Alto", "Muito alto", "Extremo", "Extremo"]);
t("UV sem dado", [T.tfUv(null), T.tfUv(undefined), T.tfUv(NaN)], [null, null, null]);

// lua: nova = tudo escuro (elipse = semicírculo), cheia = círculo, quarto = reta, espelho no minguante e no sul
t("lua nova (fase 0)", T.tfMoon(0, false), { d: "M50 10A40 40 0 0 1 50 90A40.0 40 0 0 0 50 10Z", flip: false });
t("quarto crescente", T.tfMoon(0.25, false).d.includes("A0.0 40"), true);
t("lua cheia", T.tfMoon(0.5, false).d.endsWith("A40.0 40 0 0 1 50 10Z"), true);
t("minguante espelha", [T.tfMoon(0.75, false).flip, T.tfMoon(0.25, false).flip, T.tfMoon(0.25, true).flip], [true, false, true]);

// relógio do cronômetro/timer
t("mm:ss", [T.tfClk(65, false), T.tfClk(3725, false), T.tfClk(0, false)], ["01:05", "1:02:05", "00:00"]);
t("décimos", [T.tfClk(65.37, true), T.tfClk(0.05, true)], ["01:05,3", "00:00,0"]);

console.log(fail ? `\n${fail} FALHA(S)` : "\nTUDO OK");
process.exit(fail ? 1 : 0);

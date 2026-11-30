// Aparência (herança global → página → widget), pilha, papel de parede e modelos de página (bloco LOOK em web/index.html). Rodar: node tests/test_look.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "windows", "server", "web", "index.html"), "utf8");
const grab = (n) => { const m = html.match(new RegExp(`/\\* ${n}:begin \\*/([\\s\\S]*?)/\\* ${n}:end \\*/`)); if (!m) { console.log("FALHA bloco " + n + " não encontrado"); process.exit(1); } return m[1]; };
const sb = { Array, Object, Set, Math, Number, Error, JSON, Boolean }; vm.createContext(sb);
vm.runInContext(grab("HG") + "\n" + grab("LOOK") + "\nthis.HG = HG; this.LOOK = LOOK;", sb);
const { HG, LOOK } = sb;
let fail = 0;
const t = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(ok ? "OK   " : "FALHA", name, ok ? "" : `(${JSON.stringify(got)} != ${JSON.stringify(want)})`); };

// ---- herança
{
  const E = LOOK.empty(), PG = LOOK.pageKey("land", 0);
  t("sem ajuste nada é aplicado (tema como está)", [LOOK.isEmpty(E), LOOK.resolve(E, "cpu", PG), LOOK.pageGap(E, PG)], [true, {}, undefined]);
  let ap = LOOK.set(E, { k: "g" }, "r", 20);
  ap = LOOK.set(ap, { k: "g" }, "font", "serif");
  ap = LOOK.set(ap, { k: "pg", key: PG }, "r", 4);
  ap = LOOK.set(ap, { k: "w", id: "cpu" }, "font", "mono");
  t("widget: o dele ganha; o resto vem da página, depois do global", LOOK.resolve(ap, "cpu", PG), { font: "mono", r: 4 });
  t("outro widget da mesma página: página > global", LOOK.resolve(ap, "mem", PG), { font: "serif", r: 4 });
  t("outra página: só o global", LOOK.resolve(ap, "mem", LOOK.pageKey("land", 1)), { font: "serif", r: 20 });
  t("outro modo (porta) não herda da página do deitado", LOOK.resolve(ap, "mem", LOOK.pageKey("port", 0)), { font: "serif", r: 20 });
  t("de onde herdaria", [LOOK.inherited(ap, { k: "w", id: "cpu" }, "r", PG), LOOK.inherited(ap, { k: "w", id: "cpu" }, "font", PG), LOOK.inherited(ap, { k: "pg", key: PG }, "font", PG), LOOK.inherited(ap, { k: "g" }, "r", PG), LOOK.inherited(ap, { k: "w", id: "cpu" }, "sh", PG)], ["pg", "g", "g", null, null]);
  // voltar ao padrão: só o escopo, o de cima continua
  const rw = LOOK.reset(ap, { k: "w", id: "cpu" });
  t("voltar ao padrão do widget devolve a herança", LOOK.resolve(rw, "cpu", PG), { font: "serif", r: 4 });
  const rp = LOOK.reset(ap, { k: "pg", key: PG });
  t("voltar ao padrão da página tira só a página", [LOOK.resolve(rp, "mem", PG), LOOK.resolve(rp, "cpu", PG)], [{ font: "serif", r: 20 }, { font: "mono", r: 20 }]);
  const rg = LOOK.reset(ap, { k: "g" });
  t("voltar ao padrão do global", [rg.g, Object.keys(rg.pg), Object.keys(rg.w)], [{}, [PG], ["cpu"]]);
  t("inherit de um campo (undefined) remove só ele e limpa o escopo vazio", LOOK.set(LOOK.set(E, { k: "w", id: "cpu" }, "r", 8), { k: "w", id: "cpu" }, "r", undefined), E);
  t("imutável: o original não muda", [JSON.stringify(E), LOOK.set(E, { k: "g" }, "r", 1) !== E], [JSON.stringify(LOOK.empty()), true]);
  // espaçamento é da página
  const g2 = LOOK.set(LOOK.set(E, { k: "g" }, "gap", 12), { k: "pg", key: PG }, "gap", 2);
  t("gap: página > global; widget não tem gap", [LOOK.pageGap(g2, PG), LOOK.pageGap(g2, LOOK.pageKey("land", 2)), LOOK.set(E, { k: "w", id: "cpu" }, "gap", 5)], [2, 12, E]);
  t("gap não entra no resolve do widget por engano (só pelo pageGap)", "gap" in LOOK.resolve(g2, "cpu", PG), true);
}
// ---- limites: nada de valor solto
{
  const bad = { g: { font: "Comic Sans; } body{display:none", fs: 49, r: 33, gap: 25, bd: "sim", sh: 1, gl: null }, pg: { "land.3": { r: 1 }, "x.0": { r: 1 }, "land.0": { r: -1, fs: 200 } }, w: { "A B": { r: 1 }, cpu: { gap: 5, r: 32, font: "mono" } } };
  const c = LOOK.clean(bad);
  t("fora da lista/faixa é descartado", c.g, {});
  t("página inválida some, válida fica só com o que passa", c.pg, { "land.0": { fs: 200 } });
  t("widget: id torto some; gap não vale; faixa cheia passa", c.w, { cpu: { font: "mono", r: 32 } });
  t("lixo vira vazio", [LOOK.clean(null), LOOK.clean("x"), LOOK.clean([1])].map(LOOK.isEmpty), [true, true, true]);
  t("limites exatos passam", LOOK.clean({ g: { fs: 50, r: 0, gap: 24 } }).g, { fs: 50, r: 0, gap: 24 });
  t("booleans: false é valor (desligar), não herdar", LOOK.clean({ g: { bd: false, sh: true, gl: false } }).g, { bd: false, sh: true, gl: false });
  t("sem CSS livre: toda fonte vem da tabela", LOOK.FONTS.every((f) => typeof LOOK.FONT_CSS[f] === "string" && !/[;{}]/.test(LOOK.FONT_CSS[f])), true);
  t("não aceita campo desconhecido", LOOK.clean({ g: { color: "red", background: "url(x)", r: 3 } }).g, { r: 3 });
  const many = { w: {} }; for (let i = 0; i < 200; i++) many.w["w" + i] = { r: 1 };
  t("limita a quantidade de widgets guardados", Object.keys(LOOK.clean(many).w).length, 60);
}
// ---- pilha
{
  const known = (id) => ["cpu", "mem", "net", "now", "stack", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"].includes(id);
  t("pilha: até 8, sem repetir, sem a própria pilha, sem desconhecido", LOOK.cleanStack({ ids: ["cpu", "cpu", "stack", "xxx", "mem", 5, "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"], auto: 8 }, known), { ids: ["cpu", "mem", "a1", "a2", "a3", "a4", "a5", "a6"], auto: 8 });
  t("girar sozinho só nos valores da lista (0 = desligado)", [0, 5, 8, 12, 20, 30, 7, -1, "8", null].map((a) => LOOK.cleanStack({ ids: [], auto: a }, known).auto), [0, 5, 8, 12, 20, 30, 0, 0, 0, 0]);
  t("lixo vira pilha vazia e desligada", [LOOK.cleanStack(null, known), LOOK.cleanStack("x", known)], [{ ids: [], auto: 0 }, { ids: [], auto: 0 }]);
  t("passo vertical dá a volta", [LOOK.stackStep(0, 3, 1), LOOK.stackStep(2, 3, 1), LOOK.stackStep(0, 3, -1), LOOK.stackStep(1, 3, -1), LOOK.stackStep(0, 0, 1)], [1, 0, 2, 0, 0]);
}
// ---- papel de parede
{
  t("padrão: desligado, escurecer 40, desfocar 0", LOOK.cleanWp(undefined), { on: false, dark: 40, blur: 0 });
  t("faixas: escurecer 0–90, desfocar 0–20", [LOOK.cleanWp({ on: true, dark: 90, blur: 20 }), LOOK.cleanWp({ on: true, dark: 91, blur: 21 }), LOOK.cleanWp({ on: true, dark: -1, blur: 2.5 }), LOOK.cleanWp({ on: "sim", dark: 0 })],
    [{ on: true, dark: 90, blur: 20 }, { on: true, dark: 40, blur: 0 }, { on: true, dark: 40, blur: 0 }, { on: false, dark: 0, blur: 0 }]);
}
// ---- modelos de página
{
  // catálogo de widgets lido do próprio index.html: id -> tamanhos
  const CAT = {}; for (const m of html.matchAll(/\n  (\w+): \{\s*\n?\s*name: "[^"]+", icon: "[^"]*", sizes: "([PALG]+)"/g)) CAT[m[1]] = m[2];
  const can = (id, z) => !!CAT[id] && CAT[id].includes(z);
  t("o catálogo foi lido (tem agendalist, work, pomo)", ["agendalist", "work", "pomo"].every((i) => CAT[i]), true);
  t("seis modelos, com os nomes pedidos", LOOK.TPL.map((x) => x.name), ["Trabalho", "Foco", "Jogos", "Mesa à noite", "Sistema", "Música"]);
  for (const tp of LOOK.TPL) for (const mode of ["land", "tablet", "port"]) for (const [id, z] of tp[mode]) if (!can(id, z)) t(`modelo ${tp.name}/${mode}: ${id} ${z} existe`, false, true);
  const base = [{ id: "now", size: "L", page: 0, c: 1, r: 1 }, { id: "weather", size: "P", page: 0, c: 3, r: 1 }];
  for (const tp of LOOK.TPL) for (const mode of ["land", "tablet"]) {
    const p = LOOK.plan(HG.settle(base, mode).list, tp, mode, HG, can);
    if (p.error) { t(`modelo ${tp.name}/${mode} entra numa página nova`, p.error, null); continue; }
    const np = HG.pagesUsed(HG.settle(base, mode).list);
    t(`modelo ${tp.name}/${mode}: na página nova ${np}, sem mexer nos widgets antigos`, [p.page, p.list.filter((x) => x.page === np).length === p.added.length, base.every((b) => p.list.find((x) => x.id === b.id && x.page === 0 && x.c === b.c && x.r === b.r))], [np, true, true]);
    t(`modelo ${tp.name}/${mode}: sem sobreposição e dentro da grade`, HG.settle(p.list, mode).over.length, 0);
  }
  const l1 = HG.settle([{ id: "work", size: "L", page: 0, c: 1, r: 1 }], "land").list, p1 = LOOK.plan(l1, LOOK.TPL[0], "land", HG, can);
  t("o que já está no Início não é duplicado nem movido", [p1.added, p1.skipped.map((s) => [s.id, s.why]), p1.list.find((x) => x.id === "work").page], [["trello"], [["work", "já está no Início"]], 0]);
  const all = LOOK.TPL[0].land.map(([id, size]) => ({ id, size })), l2 = HG.settle(all, "land").list;
  t("modelo todo já presente = aviso, nada muda", LOOK.plan(l2, LOOK.TPL[0], "land", HG, can).error !== undefined, true);
  const three = ["a", "b", "c"].map((id, i) => ({ id, size: "G", page: i, c: 1, r: 1 }));
  t("com as 3 páginas usadas não cria a 4ª", /3 páginas/.test(LOOK.plan(three, LOOK.TPL[1], "land", HG, can).error), true);
  t("widget que o app não tem é pulado", LOOK.plan([], { land: [["inexistente", "G"], ["cpu", "A"]] }, "land", HG, can).skipped[0], { id: "inexistente", why: "não existe neste app" });
  t("em pé (uma página só) acrescenta ao fim", LOOK.plan(HG.settle(base, "port").list, LOOK.TPL[4], "port", HG, can).page, null);
}
{
  const keys = html.match(/const DEVKEYS = Object\.freeze\(\[([^\]]*)\]/)[1];
  t("chaves novas no backup/exportação do aparelho", ["appear", "stack", "wallp"].map((k) => keys.includes('"' + k + '"')), [true, true, true]);
}
console.log(fail ? `\n${fail} falha(s)` : "\ntudo certo");
process.exit(fail ? 1 : 0);

// Cota Claude: horário do reset (CLW.at) — puro, sem DOM. node tests/test_cota_reset.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const src = fs.readFileSync(path.join(__dirname, "..", "windows", "server", "web", "js", "claude-agenda.js"), "utf8");
const m = src.match(/const CLW = \{[\s\S]*?\n\};/);
const CLW = vm.runInNewContext(m[0] + "; CLW");
let bad = 0;
const t = (n, got, want) => { if (got !== want) { bad++; console.log("FALHA", n, JSON.stringify(got), "!=", JSON.stringify(want)); } else console.log("ok", n); };
const d = (h, mi, day) => new Date(2026, 11, day, h, mi).getTime() / 1000;   // hora local
t("hoje", CLW.at(d(14, 20, 1), d(10, 0, 1)), "14:20");
t("outro dia tem dia da semana", /^[a-zà-ú]{3} 09:00$/.test(CLW.at(d(9, 0, 5), d(10, 0, 1))), true);
t("sem dado: null", CLW.at(null, 0), "");
t("sem dado: NaN", CLW.at(NaN, 0), "");
t("sem dado: texto", CLW.at("x", 0), "");
process.exit(bad ? 1 : 0);

// Monta o texto do app web como se ainda fosse um arquivo só: troca cada <link css/…> e <script src="js/…"> pelo conteúdo do arquivo.
// Os testes procuram blocos por marcadores (LOOK, HG, RC…) e não dependem de em qual arquivo cada bloco ficou.
const fs = require("fs"), path = require("path");
const web = path.join(__dirname, "..", "windows", "server", "web");
function html() {
  const rd = (p) => fs.readFileSync(path.join(web, p), "utf8");
  return rd("index.html")
    .replace(/<link rel="stylesheet" href="(css\/[\w-]+\.css)">/g, (_, p) => "<style>\n" + rd(p) + "</style>")
    .replace(/<script src="(js\/[\w-]+\.js)"><\/script>/g, (_, p) => "<script>\n" + rd(p) + "</script>");
}
module.exports = { html, web };

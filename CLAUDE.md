## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Regras
- Gate: antes de mexer, conferir a pasta, `git status` limpo e o HEAD; árvore suja → PARE.
- Uma sessão do Claude Code por vez nesta pasta. Perguntar antes de editar código ou dar push.
- Privacidade: nunca imprimir nem logar `token`, `panel_token` ou o conteúdo do `config.json`; nunca logar caminho, nome de arquivo, cliente, job, texto de comando ou de notificação. `config.json` nunca entra no backup.
- Trello, monday e agenda são SOMENTE LEITURA (nada é escrito neles). Sem dado = campo vazio/estado explícito, nunca valor inventado.
- PROIBIDO: screenshot, clique por coordenada, mouse/teclado; verificar por DOM/JS. Não mexer em rede/firewall no PC do trabalho. Não encerrar o Companion fora do install-server.ps1 (reinício só pela bandeja ou por ele; nunca Stop-Process por fora).
- Instalação: `windows/install-server.ps1` copia para `%USERPROFILE%\companion-pc\server`; testar = rodar o install de novo.
- Design "como a Apple faria"; celular DEITADO é prioridade; temas Moderno, Fallout e Líquido. Antes de mexer no visual, ler só a seção relevante de docs/DESIGN.md.
- Economia: ler só trechos, testar só o que mudou (`py -3 tests/test_X.py`, `node tests/test_X.js`), relatório de até 5 linhas com PRONTO PARA REVISÃO.
- Depois de mudar código: `graphify update .`. Mudou o web/index.html: atualizar docs/modulos/app-index-html.md no mesmo commit. legacy.html é ES5 (validar com es-check es5).
- Grafo só dos .py (.graphifyignore exclui web/, extras/, docs). Consulte o grafo e o Mapa ANTES de abrir arquivos.

## Mapa rápido
- companion_server.py: HTTP+WebSocket porta 8770. ACTIONS = lista fechada de ações do celular (send("nome",{...}) no JS); QUIET_ACTIONS = não vão para o log; PANEL_OPS + io_call = operações do painel PC (tray) na fila de disco IO_POOL; push_now/push_* = estado para os celulares; config.json tem o token (nunca imprimir).
- tray.py: painel tkinter (ttk.Notebook: Status, Trabalho, Configurações; padrão _build_work / self.app.ops[...]).
- extras.py: deck, área de transferência, arquivos, tela. games.py: jogos. pc_info.py: info do PC. watchers.py: observadores.
- web/index.html (windows/server/web): app do celular (PWA); a página só monta o HTML e carrega web/css/*.css e web/js/*.js (scripts clássicos, ordem das tags; `function` só é içada no mesmo arquivo: código de carga não usa função de arquivo posterior; mapa dos arquivos em docs/modulos/app-index-html.md). SECTIONS = seções da barra de baixo + sub-abas; store = localStorage prefixo "pcc.". Testes leem tests/_web.js (remonta tudo); arquivo novo = tag + PRECACHE do sw.js + SHELL++.
- Detalhes por módulo (leia SÓ o que for mexer; texto completo, com testes e decisões) em docs/modulos/:
  - sistema-servidor.md: tasks, audio_profiles, steam_dl, supervisor, multipc, web/sw.js, painel web, pomodoro, pair, weather, alerts (+ Avisos Importantes), FolderWatcher, Deck, backup, devbackup, updater, reminders, timers, procs, recap, testes estáticos.
  - work.md: work.py (rastreio, regras, histórico, ociosidade), autolink, tela Trabalho.
  - trello.md / monday.md / agenda-calendario.md: integrações somente leitura e widgets.
  - dota.md: dota.py, dota_img, GSI, OpenDota, coach, build, widget.
  - noise-cowork.md, claude-code-celular.md, battery.md, icons.md.
  - app-index-html.md: web/index.html (Início/HG, nav, temas, Lume, layouts, PCs, widgets), modo painel, legacy.html.

# Companion PC — Design (redesign 2026-11)
Mockups aprovados: canvas "Companion PC — visual moderno". Prioridade: celular DEITADO.

## 1. Temas
- data-theme="modern" (padrão) | "fallout" (visual atual de terminal, preservado; as opções verde/âmbar/ciano e linhas de varredura só aparecem com Fallout).
- Moderno: data-mode = auto (prefers-color-scheme) | light | dark; data-accent = blue | purple | green | orange | pink.
- Preferências por aparelho em store: theme, mode, accent.

## 2. Tokens — Moderno escuro
--bg #000000 | --surface #1C1C1E | --surface-2 #2C2C2E | --surface-3 #3A3A3C | --nav-bg #121214 | --separator #38383A
--text #F2F2F7 | --text-2 #A1A1A6 | --text-3 #98989D
--accent-fill #1F6FEB (texto branco) | --accent-text #4C9AFF | --accent-soft #1C2B45
--success #30D158 | --warning #FF9F0A | --danger-text #FF6961 | --danger-fill #D70015 | --danger-soft #3A1214
Gráficos: cpu #4C9AFF, gpu #BF5AF2, memória #FF9F0A, download #64D2FF, upload #FF9F0A; clientes em sequência #4C9AFF, #BF5AF2, #FF9F0A, #64D2FF, #30D158.
## 3. Tokens — Moderno claro
--bg #F2F2F7 | --surface #FFFFFF | --surface-2 #E5E5EA | --surface-3 #D1D1D6 | --nav-bg #F9F9FB | --separator #C6C6C8
--text #000000 | --text-2 #3C3C43 | --text-3 #636366 | --accent-text #0066CC | --accent-soft #E1ECFB | --success #1B7431 | --warning #9A4600 | --danger-text #D70015
Destaques (fill, texto branco): blue #1F6FEB, purple #8E44EC, green #187F3B, orange #B4530A, pink #D6336C.
Todo texto ≥ 4,5:1 de contraste nos dois modos.

## 4. Forma e tipo
Fonte: -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif (sem fonte baixada).
Títulos: 24px/700 (celular deitado), 34px/700 (em pé), 30px/700 (tablet/PC). Corpo 17/15px. Legenda 13px. Rótulo 11–12px/600 maiúsculas.
Raios: card 22 | grupo de lista 16–18 | botão 18 | pílula 999 | pequeno 10. Espaços: 4/8/12/16/20/24.
Alvo de toque ≥ 44px. Ícones: SEMPRE do sprite existente web/icons/lucide.svg (traço 1.9), nunca emoji.

## 5. Layout por tela (safe-area via env())
- Celular deitado (landscape, altura < 500): trilho à esquerda de 92px, 5 itens (ícone 26 + rótulo 11), item ativo com fundo --accent-soft e cor --accent-text; selo vermelho com as tarefas pendentes. Conteúdo com padding 14/20/18/16.
- Celular em pé (largura < 600): barra de abas embaixo, 84px, com fundo desfocado (backdrop-filter) e os mesmos 5 itens.
- Tablet/PC (≥ 1000×600): barra lateral de 220px, grupo "Principal" (Início, Controle, Botões, Tarefas) + grupo "Mais" (Rádio e mixer, Jogos, Trabalho, Arquivos, Energia, Ajustes) direto, sem tela "Mais".
- Espaços e uso da altura: escala 4/8/12/16 (nada de 6, 10, 14). Deitado (altura ≤ 560): padding da tela 4/8/8/8, gap das páginas do Início 8, widget P com padding 8; sem a barra "‹ Mais" (o botão Mais do trilho volta à lista); Início leva título, pontinhos e "Editar" numa coluna de 60 px à direita; Tarefas sem título quando já está no trilho. Widgets A e G ocupam a altura da célula: listas mostram quantos itens couberem (só dados reais; as linhas crescem até 72 px e o resto é escondido, nunca inventado), capa do Tocando e anéis (Memória, Foco) crescem, atalhos em grade que preenche. Botões (deck): linhas de 88–160 px ocupando a tela. Medir com a mesma métrica antes e depois: folga abaixo do último conteúdo, maior vão entre blocos, alvos ≥ 44 px, sem overflow nem sobreposição.
- Widgets do Início, gramática por tamanho (só dados reais; um destaque principal por widget): **P** (princípio "como a Apple faria": denso mas respirável, um número/destaque grande, rótulos pequenos em cinza, alinhado à esquerda, nada de espaço morto) = coluna `.pq` de cima para baixo: cabeçalho `.hw-t` (rótulo + dado secundário), destaque (`.hmain`, `.pq-two`), bloco que cresce com a altura (`.pq-fill`: gráfico, anel, capa, lista) e linha de apoio na base; o que não couber na altura some de baixo para cima (a ordem do HTML é a prioridade; texto longo usa `data-lc` = só linhas inteiras), alvos ≥ 44 px, rótulo ao lado do número quebra em vez de cortar. Por widget: PC (3 barras CPU/GPU/Mem. + temperaturas), CPU e Rede (destaque + gráfico de 60 s), Memória (anel + disco mais cheio), Tempo (ícone + temperatura, condição / mín·máx / chuva, 3 horas fixas na base; cidade pequena no topo só se a largura permitir), Tocando (capa grande + play, título em até 2 linhas, artista, progresso), Tarefas (faltam N + barra + próximas), Hoje (trabalho | jogos + clientes), Notificações (último aviso inteiro), Processos (linhas com barra), Atalhos (grade 2×2, 2×1 se faltar altura), Foco (anel com o tempo + botão), Trabalho/Jogos (total + 7 barras), Dota (relógio/MMR + herói), Trello (número + cards com prazo); **L** = destaque e apoio à esquerda, gráfico ou lista curta à direita; **A** = pilha vertical (destaque, apoio, lista que cresce com a altura); **G** = duas colunas (resumo | detalhe). Selo do PC: ícone de monitor na cor do PC (nome no aria-label e na lista; cor escolhível na edição do PC). Relógio do trilho no deitado: 22 px (26 px no Início, onde o selo vai para a coluna da direita).
Seções: inicio | ctrl | deck | tasks | mais (lista → radio, games, work, files, power, settings). Em telas largas, a seção Mais vira lista à esquerda (250px) + detalhe à direita.

## 6. Telas
- Início: widgets em 4 tamanhos — P pequeno (1×1, só o essencial), A alto (1×2), L largo (2×1) e G grande (2×2); cada widget diz quais suporta e tem um layout próprio para cada um (nunca esticado de outro tamanho). Celular deitado: grade 3 colunas × 2 linhas por página; tablet: 4×3 (A = 1×2, L = 2×1, G = 2×2). Os widgets entram na ordem da lista, cada um no primeiro espaço livre (esquerda→direita, cima→baixo); o que não cabe vai para a página seguinte (máx. 3). Páginas por rolagem horizontal com scroll-snap (sem biblioteca) e bolinhas tocáveis (44px) na linha do título; a página atual é lembrada por aparelho (store "homepg"). Em pé: os mesmos widgets empilhados com rolagem vertical (P lado a lado em 2 colunas; A, L e G na largura toda). Faixa do Foco: com o Pomodoro rodando ou pausado e o widget Foco fora do layout, uma faixa compacta (fase, tempo, Pausar/Continuar de 44px) aparece junto ao título do Início; tocar nela abre Tarefas › Foco; some ao voltar a idle e não aparece se o widget está no layout.
- Tarefas: à esquerda um anel de progresso 140px ("Faltam N" / "Só falta 1!"); quando todas estão feitas, tela "Tudo feito!" com check verde e vibração curta. À direita, as pendentes e depois "Feitas" (riscadas, --text-3). Tocar marca na hora; toast "Desfazer" por 4 s. Rodapé: "Adicionar e editar: painel do PC".
- Tarefas › Foco (Pomodoro, relógio no servidor): seletor segmentado "Lista | Foco" no topo. Anel grande (240 em pé, 180 deitado) com mm:ss em algarismos tabulares e o nome da fase; bolinhas do ciclo; Começar/Pausar/Continuar em --accent-fill (56px) + Pular e Zerar; "Focando em" (pendentes, opcional); "Hoje: N pomodoros"; "Ajustes do Pomodoro" abre durações, a cada N focos e começar a próxima fase sozinho. Pausas usam --success no anel. Sem animação do anel (salta por segundo). No fim da fase: toast + vibração curta + som curto.
- Botões: título + páginas em pílulas (a página ativa é clara/invertida; ponto verde = aberta automaticamente pelo programa em foco) + "Editar" em texto. Grade de 5×3 (deitado) / 3 colunas (em pé), cada botão com ÍCONE colorido (cor da categoria) + nome 15/600 + atalho 12/600 --text-3. Ao tocar: escala 0,95 por 120 ms. O editor mostra o básico; macros e opções avançadas ficam atrás de "Mais opções".
- Rádio: capa grande | título, artista, barra de posição, anterior / Play 72 (--accent-fill) / próxima, volume, pílula da saída de áudio. Seletor no topo: Tocando | Mixer.
- Mais › Energia: Bloquear, Desligar monitor, Suspender (neutros); Reiniciar… (--warning) e Desligar… (--danger-soft/--danger-text) abrem uma contagem com anel de 30 s e um botão "Cancelar" grande; pílulas de timer 15 min / 30 min / 1 h / 2 h.
- Ajustes › Aparência: 2 cartões de tema com prévia (Moderno / Fallout), seletor Automático/Claro/Escuro, 5 bolinhas de destaque.
- Mais › Tempo (previsão da Open-Meteo, buscada pelo servidor só para a cidade escolhida em Ajustes › Tempo; nunca localização automática): cartão "Agora" (cidade, ícone grande, temperatura 72px, condição, sensação, umidade, vento, nascer e pôr do sol); "Próximas 24 horas" em faixa rolável na horizontal (colunas de 64px: hora, ícone, temperatura, % de chuva); "Próximos 7 dias" em lista (dia, ícone, % de chuva, mín, barra mín→máx na mesma escala entre os dias — barra --accent-fill sobre trilho --surface-3 — e máx), estilo app Tempo do iPhone; rodapé "Atualizado às HH:MM" (ou "Desatualizado desde HH:MM" sem internet, mantendo a última previsão) e botão "Atualizar" de 44px (o servidor aceita 1 por minuto). Dado ausente fica escondido (nada inventado); sem cidade = cartão "Escolher a cidade em Ajustes". Ícones: Lucide (sun, moon, cloud, cloud-sun, cloud-moon, cloud-fog, cloud-drizzle, cloud-rain, cloud-snow, cloud-lightning, wind, droplets, sunrise, sunset); texto e ícone de cada código WMO (dia/noite) vêm da tabela única do servidor (weather.py).
- Widget Tempo (P, A, L, G; entra nos padrões só de quem nunca personalizou o Início): P = ícone + temperatura; L = ícone, temperatura, condição e mín/máx à esquerda e, à direita, a curva de temperatura das próximas 12 h (área --chart-up com escala Agora · mín–máx · hora final); A = ícone + temperatura + condição, as próximas 24 h em 6 colunas (hora, ícone, temperatura, de 4 em 4 h) e 3 dias com barra mín→máx; G = igual ao A com 4 dias (barra mín→máx) à esquerda e, à direita, a curva das 24 h + colunas de hora/ícone/temperatura; cidade no título; "Desatualizado desde HH:MM" sem internet; sem cidade = "Escolha sua cidade em Ajustes › Tempo" (tocar leva lá); aguardando a primeira busca = esqueleto. Dado ausente fica escondido; menos de 2 temperaturas = sem curva (nunca valores simulados). Tocar abre Mais › Tempo.
- Gráficos dos widgets do Início (SVG desenhado no app, sem biblioteca, cores da seção 2, variáveis do tema no Fallout): CPU e GPU = linhas com área, últimos 60 s, escala "−60 s · 100% · agora" (L compacto sem escala; A/G com temperatura, consumo, ventoinha e GHz em legenda); Rede = ↓ (área --chart-down) e ↑ (linha --chart-up) com pico na escala; Memória = anel --chart-mem (P pequeno; A/L com barras dos discos; G anel 120px + até 4 discos); Tarefas = anel de progresso (P/L/G) ou barra (A) + próximas pendentes; Trabalho e Jogos = barras por dia da semana (L compacto; A/G com barra empilhada por cliente / top jogos); Mais pesados = barra de CPU em cada processo (A/G); Tocando = capa grande (A e G) e barra da faixa (A/L/G); Foco = anel da fase (L/A/G). Sem histórico suficiente o gráfico mostra só os pontos que existem. Atualização 1×/s só com o Início visível: os SVG nascem uma vez e só mudam atributos (points, stroke-dashoffset, textos); nunca refeitos a cada segundo.
- Ajustes › Tempo: cidade atual + "Remover", campo de busca ("Buscar cidade") e até 5 resultados (nome, estado, país) de 52px; a escolhida fica salva no servidor (config.json weather.place) e vale para todos os aparelhos.
- Mais › Widgets do Início (também pelo botão "Editar" no topo do Início): seletor Celular | Tablet (listas separadas, salvas por aparelho em store "home", v2 = [{id,size}]). Cada linha: remover (círculo vermelho), subir/descer, a página em que o widget cai ("Página 1") e um seletor segmentado P·A·L·G só com os tamanhos que o widget suporta (desativa o que não cabe nas 3 páginas). Embaixo, pílulas "+" com os widgets de fora (entram no tamanho padrão do widget, ou num menor se não couber). O aviso "Lotado" só aparece quando as 3 páginas estão cheias (nem um P cabe). Remover tem Desfazer; "Restaurar" volta ao padrão. Migração do layout antigo (v1): widgets do celular viram A; no tablet Grande vira G e Pequeno vira P (se o widget não tem P, o tamanho mais parecido que ele suporta); layout inválido cai no padrão. Catálogo (tamanhos): now PALG, tasks PALG, pcquick PAG, cpu PALG, net PALG, mem PALG, work PALG, today PAL, procs PALG, games PALG, notif PALG, quick PAL, pomo PALG, dota PAG, weather PALG. Padrão celular: now A, tasks A, pcquick A. Padrão tablet: cpu L, net L, now G, tasks A, mem A, work L, games L, procs L, notif L, quick L.

## 7. Comportamento (regras de UX)
- Resposta < 400 ms: toques mudam a tela NA HORA (atualização otimista); se o PC recusar, volta ao estado anterior e mostra um toast de erro.
- Desfazer em vez de "tem certeza?"; confirmação só para desligar/reiniciar (contagem com cancelar).
- Carregando: esqueleto (blocos --surface-2 pulsando), nunca "Buscando…".
- Conexão caiu: faixa discreta "Reconectando…" no topo; nunca voltar à tela de token por queda de rede.
- Uma única ação em --accent-fill por tela. Ações principais na metade de baixo / perto do polegar.
- prefers-reduced-motion: sem escala, sem animação de anel, sem pulsar.
- Painel do PC: o MESMO app web, numa janela própria no PC, em "modo painel" (seção Gerenciar: tarefas, pastas de clientes, QR code, ajustes do PC).
- Painel › Trabalho › "Não identificado": cada arquivo tem caixa de seleção (.pn-chk, 44px) + botão "Atribuir"; com seleção, barra fixa embaixo (--surface-3) "N selecionados · Atribuir · Não é trabalho · Limpar". Diálogo nativo <dialog> (--surface, 480px, ::backdrop 55%): Cliente (lista + "Novo cliente…"), Job (lista + "Novo job…" + "sem job"), caixa "Lembrar para este arquivo" (desativada para nomes genéricos), prévia "X desta semana · Y no total vão para Cliente › Job". Toast com Desfazer. Seção recolhível "Regras e ignorados" (apagar / Restaurar). Programas com bolinha de cor (Photoshop #31A8FF, Illustrator #FF9A00, Premiere #9999FF, After #CF96FD, CapCut #14C3B5) no painel e na vista Trabalho do celular (sem edição no celular).
- Avisos de arquivo (exportação concluída, arquivo fora do lugar) e resumo do modo foco: toast com ação (`undoToast`, 44px por botão; com dois botões vira `.toast.undo.two`: texto em cima, botões embaixo à direita, `width: max-content`, `max-width: 100vw − --rail − 40px`) + entrada na lista de notificações do Início (tocável: `go` abre a vista). Medido em 844×390 e 390×844 (Moderno e Fallout) e no painel 1280×800, sem rolagem horizontal. Faixa/tela do Pomodoro: "Modo foco: N notificações seguradas" (ellipsis na faixa; `.pm-strip { max-width: 100% }`).
- Painel › Ajustes: seções "Exportação concluída" (interruptor + lista de pastas, até 10, seletor de pasta nativo), "Modo foco do Pomodoro" (interruptor, apps de exceção, botão "Abrir Foco do Windows") e, em Trabalho, o seletor dos minutos do aviso (Desligado/5/10/20).
- Painel › Trabalho › Histórico: calendário do mês em grade de 7 colunas (`.pn-cal`, células ≥ 48 px, intensidade = mistura de --accent-fill sobre --surface-2 proporcional ao maior dia; hoje com contorno em --accent-fill; ponto = dia com nota), totais por cliente/job com diferença para o mês anterior, nota do dia (textarea 500) abaixo do calendário. App › Trabalho: segmentado Semana | Mês (só totais, sem notas).
- Trello (somente leitura): em Tarefas, seção separada da lista manual, grupos Atrasados (título em --alert) / Hoje / Amanhã / Esta semana / Depois / Sem prazo; cada card = nome 15/600 + prazo à direita, "quadro › lista" 13px, etiquetas em pílulas coloridas (texto escuro #1d2125) e, se ligado a um job, "Tempo: hoje · semana · total". Linhas ≥ 44 px. Widget P (número de atrasados/hoje), L (número + 1 card), A (número + 3 cards). Painel › Ajustes: Backup e Trello (campos mascarados); Trabalho › "Ligar ao card do Trello…" abre diálogo com cliente, job e busca de cards.

## 8. Ajustes (estilo iOS)
- Grupos claros (PCs e conexão · Aparência e layout · Início e widgets · Avisos e Lume · Foco, trabalho e integrações · Este aparelho e Sobre); cada linha mostra ícone colorido, título, valor atual em cinza e seta; detalhes em subtelas (Barra de navegação, Tempo, Alertas, Lume em 4 partes). Nada de formulário longo.
- Em pé: lista -> subtela com "‹ voltar". Deitado e tablet (container >= 600 px): lista (~230-290 px) à esquerda e detalhe à direita, cada um com rolagem própria. Busca no topo leva direto à linha (abre a subtela, rola e destaca).
- Linhas >= 44 px de alvo; só presentação: ids, handlers e chaves salvas não mudam.


## Tema Líquido (`data-fx="liquid"`) — estilo "vidro líquido" (só estilo, sem marca)
Escolhido em Ajustes › Aparência (3º cartão). Grava `theme="liquid"`, mas o `pccTheme.apply` define `data-theme="modern"` + `data-fx="liquid"`: herda os tokens do Moderno (claro/escuro, 5 cores);
tudo o que é novo mora sob `[data-fx="liquid"]` (Moderno e Fallout não têm regra nova). Chave extra `liqLight` (Vidro leve; em DEVKEYS e devbackup.KEYS).
**Modos** (`fxMode()` → `data-fxm`): `full` (tudo), `calm` (Reduzir movimento do sistema: só esmaecer, sem deslocar/escalar/borrar), `off` (Economia do Lume: nada anima). O Líquido nunca liga a Economia.
Diagnóstico em Ajustes › Aparência (cartão "Diagnóstico do Líquido": Reduzir movimento, Economia, :has(), backdrop-filter, sensor; botão "Testar animação" usa Web Animations, que a regra global de reduzir movimento não derruba).
**Material:** fundo `#liq-bg` (3 manchas de gradiente radial nas cores do destaque, animadas só por transform, 38–55 s, pausam com a página oculta; Vidro leve = parado); vidro = `backdrop-filter: blur(22px) saturate(1.7)` (com -webkit-), brilho especular em box-shadow inset (forte no topo) e camadas de gradiente; reflexo `--mx/--my/--gl` segue o dedo (`@property --gl`) e `--tx/--ty/--gg` a inclinação (DeviceOrientation, só por botão, só HTTPS no iOS).
**iOS/Safari:** blur/saturate, gradientes, @property (16.4+) e WAAPI funcionam; refração real (feDisplacementMap) só existe no Chromium e foi retirada da lente do menu (duplicava o rótulo); em todo lugar a lente é gradiente + brilho + ícone ampliado 1,15×.
| Animação | Duração | Curva / forma |
|---|---|---|
| Lente do menu: estica (até 2,4×) e se achata no caminho, passa 8 px e volta (WAAPI) | 700 ms | keyframes + `cubic-bezier(.3,.7,.4,1)` |
| Ícone ativo sobe e amplia 1,3× | 500 ms | `cubic-bezier(.34,1.7,.5,1)` |
| Cápsula encolhe ao rolar para baixo (.84×) e volta ao rolar para cima | 550 ms | `cubic-bezier(.34,1.56,.64,1)` |
| Tela que entra: 72 px + escala .94, passa 8 px, assenta | 620 ms | 3 passos + `cubic-bezier(.22,1,.36,1)` |
| Tela que sai: cópia sem ids recua (.9, -18%), desfoca 8 px, some | 520 ms | `cubic-bezier(.4,0,.2,1)` |
| Página do Início: .92 → 1,02 → 1 | 600 ms | idem |
| Widgets em cascata: 40 px + .88 → overshoot → 1, 70 ms por degrau (até 9) | 780 ms | idem |
| Toque: cresce 1,045× (widget) / 1,06× (botão) e o vidro acende; volta com spring | 140–160 ms / 700 ms | ease-out / `cubic-bezier(.34,1.8,.5,1)` |
| Número que nasce vazio conta de 0 | 900 ms | ease-out cúbica (rAF) |
| Barras (width), anéis (dashoffset), barras SVG (scaleY com sobra) | 1 s / 1,2 s / 900 ms | spring / ease-out |
Custos: o fundo animado é o único gasto contínuo; blur custa por área (Vidro leve: 8 px); o sensor só escuta em modo completo com a página visível (≤ 15 atualizações/s). `legacy.html` intacto.

### Contraste do Líquido (WCAG AA; medido contra o PIOR ponto do fundo atrás do vidro)
Pior ponto = entre a base, cada mancha, pares e trio de manchas do `#liq-bg` (com a tinta `--lq-scrim` por cima), o mais claro quando o texto é claro (escuro) e o mais escuro quando o texto é escuro (claro); no vidro soma `--g-fill` e o brilho `--g-sheen`. Correção: fundo menos vivo (`--lq-o` .5 + `--lq-scrim`), vidro mais opaco e tintado (`--g-fill`, `--g-strong`) e tokens de texto/estado próprios do Líquido (`--text-2/-3`, `--accent-text` por cor, `--danger-text`, `--success`, `--warning`); bordas de campos/segmentos `--ctl-b`.
| Texto (cor azul, escuro) | Antes (fundo pior) | Depois (fundo pior) | Antes no vidro card | Depois no vidro card |
|---|---|---|---|---|
| `--text` | 2,26 | 10,32 | 1,81 | 10,38 |
| `--text-2` | 1,02 | 7,57 | 1,27 | 7,61 |
| `--text-3` | 1,14 | 5,83 | 1,42 | 5,87 |
| `--accent-text` | 1,13 | 6,05 | 1,41 | 6,08 |
| `--danger-text` | 1,12 | 6,10 | 1,40 | 6,14 |
| `--success` | 1,24 | 7,49 | 1,00 | 7,54 |
| `--warning` | 1,22 | 6,99 | 1,02 | 7,03 |

| Texto (cor azul, claro) | Antes (fundo pior) | Depois (fundo pior) | Antes no vidro card | Depois no vidro card |
|---|---|---|---|---|
| `--text-2` | 3,03 | 8,64 | 6,07 | 12,43 |
| `--text-3` | 1,66 | 5,47 | 3,32 | 7,87 |
| `--accent-text` | 1,54 | 5,51 | 3,09 | 7,93 |
| `--danger-text` | 1,49 | 4,89 | 2,99 | 7,03 |
| `--success` | 1,62 | 5,06 | 3,24 | 7,28 |
| `--warning` | 1,79 | 5,94 | 3,58 | 8,54 |
Nas 5 cores o pior caso depois ficou em 4,55 (claro/roxo, `--danger-text` sobre fundo sem vidro). Varredura do DOM (texto de Início, Tarefas, Trabalho, Ajustes, Dota, Calendário, Rádio, Jogos; claro/escuro; 5 cores; 844x390, 390x844, 1024x768): 0 textos abaixo de 4,5:1 (3:1 para texto grande), exceto os rótulos inativos da barra em pé, que ficam invisíveis de propósito (opacidade 0). Não texto: ícone inativo da barra 4,2–4,3 (era 3,2–3,5), bordas de segmentos/cartões de tema 3,8–4,2 (era 1,0–1,5). Limite do método: o conteúdo dinâmico (dados reais dos widgets) não existe no servidor estático; as cores de texto dele vêm dos mesmos tokens.

## Claude Code no celular (permissões, sessões, cota)

Ideia e protocolo conferidos no PhoneBox (https://github.com/ersinkoc/phonebox, MIT, © 2026 Ersin KOÇ): hook `PermissionRequest` do Claude Code (resposta `hookSpecificOutput.decision.behavior` allow/deny; resposta vazia = o terminal pergunta), hooks curtos que retiram o cartão, leitura de `~/.claude/projects/*/*.jsonl` e consulta de uso com o login do Claude Code. A implementação aqui é própria, em Python (`claude_perm.py`, `claude_hook.py`, `claude_sessions.py`, `claude_quota.py`); nenhum código, nome, logo ou ícone do PhoneBox foi copiado.

Decisões:
- Tudo desligado por padrão (`config.json` "claude", só pelo painel). Widgets `claude` (sessões + pendentes) e `quota` (anel P/L, barras A/G) em P/A/L/G; cartão de permissão fixo (`#cl-card`) para deitado e em pé.
- O hook chama `127.0.0.1:8772` (porta própria só em loopback, `COMPANION_CLAUDE_PORT` em teste), não a 8770: o servidor do app (websockets) não lê corpo de POST. Sem Origin, sem X-Forwarded-For, só POST. A espera roda no loop asyncio (vários pedidos ao mesmo tempo, nada trava).
- Comando do hook: só `curl.exe` + `--max-time` + `|| exit 0` (nunca o `timeout` do Unix). Permissão: `--max-time timeout_s+5` e `timeout` do settings.json `timeout_s+15` (maior que a espera, para o Claude Code não cortar antes); hooks curtos 3 s / 10 s. Mudou o prazo em Ajustes = reinstalar o hook (o painel avisa).
- `settings.json`: só entradas do Companion são mexidas (identificadas por `127.0.0.1` + `/hook/claude/`); cópia `settings.json.companion.bak` do arquivo de antes da primeira instalação; JSON inválido ou formato estranho = nada é gravado. Os hooks do graphify em `.claude/settings.json` do repositório nunca são tocados.
- Sessões: só projeto (pasta do cwd), modelo, início, última atividade e tokens; o texto da conversa nunca é guardado, mostrado nem logado.
- Cota: o login de `~/.claude/.credentials.json` é lido só no PC e só para a consulta (nunca vai ao celular, ao log ou ao disco; não é renovado); só consulta com widget de cota na tela (vale 3 min) e no máximo a cada 5 min; falhou = último valor "desatualizado"; "acaba em X" só com 2+ medições reais da mesma janela (≥ 10 min entre elas, em alta, antes do reset). Resposta fora do esperado = "sem dado".
- Comando/arquivo do cartão vai só ao celular pareado; o log registra apenas "permitida/negada".

## Tempo e foco (widgets)
Oito widgets PALG no catálogo do Início: Relógios mundiais (cidades e fuso pelo Intl, até 6), Progresso do tempo (dia/semana/mês/ano), Contagem regressiva, Timer rápido (5/10/15/25 min), Cronômetro (voltas), Histórico de foco (14 dias), Sol e lua (nascer/pôr, luz restante, UV, fase) e Qualidade do ar (AQI europeu, PM2,5, PM10, O₃, NO₂). Timer e cronômetro usam o relógio do servidor (igual em todos os aparelhos, como o Pomodoro). Sem dado = "sem dado" (nunca estimativa). O Calendário ganhou a opção "só o mês" (L e G) em vez de um widget separado. Visual: só as classes do Início existentes (`.hmain`, `.hsub1`, `.hbar`, `.hw-t`) mais o bloco CSS "Tempo e foco"; alvos ≥ 44 px; medido em 844×390 e 390×844 (Moderno). O PhoneBox (MIT, © 2026 Ersin KOÇ) foi consultado, mas nada dele foi copiado nesta parte.

## Parte B: ajustes do Início, Tocando, Deck e Tarefas
Páginas do Início ganham nomes opcionais (a barra substitui os pontinhos), visão geral por toque longo, volta à primeira página depois de X min parado e troca de tela pelo programa em foco com aviso de 3 s (Ficar / Ir agora; nunca com toque nos últimos 10 s; desligada por padrão). Encerrar processo fica desligado por padrão, com chave no painel do PC, confirmação em 2 toques e nunca atinge processos do sistema. Tocando ganha brilho na cor da capa (só com capa). Medido por DOM em 844×390 nos temas Moderno, Fallout e Líquido: alvos ≥ 44 px, contraste ≥ 4,5:1 e nada fora da tela nas folhas e no aviso. Nada do PhoneBox (MIT, © 2026 Ersin KOÇ) foi copiado.

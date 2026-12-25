# DESIGN

Regras visuais, de motion, toque e viewport do cliente web (`web/`). Cada regra traz o porquê e a origem. O padrão de feedback por jogada e por fim de partida está em `docs/feel-feedback.md`.

## Visual

Direção "Photocard" (ADR 058). Paleta e contraste são testados em `web/src/styles/tokens.test.ts`.

- **Paleta rosa em `tokens.css`, com contraste de 4,5:1 para texto e 3:1 para contorno de UI.** Acerto, erro, níveis de Conexões, achados do Caça-palavras e foco (`#0067CC` / `#7CC4FF`) mantêm as cores de antes.
  Why: o público é jovem e de K-pop; as cores de jogo já tinham contraste conferido.
  <!-- 2026-12-04: spec do redesign Photocard, "Contrato visual > Cores"; decisão do operador por Q&A: direção B -->
- **Cada jogo tem uma cor (`--color-game-*`, tinta `--color-game-ink`), usada só no ícone do jogo, no destaque do Quiz, na carta de resultado e nos cartões OG.**
  Why: cor de jogo espalhada pela interface vira enfeite e disputa com as cores de estado.
  <!-- 2026-12-04: spec, "Cor por jogo" -->
- **Títulos e placares em Bricolage Grotesque; texto e controles em DM Sans.** As duas são autohospedadas, e cada uma tem fonte de reserva com métricas calculadas; o `size-adjust` da reserva em Arial sai da largura do texto que as páginas renderizam, em pt e en (`e2e/font-fallback-metrics.spec.ts`).
  Why: a troca de fonte sem métricas fazia o texto mudar de linha ao carregar (PR #578).
  <!-- 2026-12-04: spec, "Tipografia" -->
- **As duas fontes carregam com `font-display: swap` e preload; não use `optional`.** A troca é discreta porque a reserva tem as métricas casadas, e o título do Mapa, o caso mais apertado, mantém a altura com a reserva e com a fonte final (`e2e/loading-reserve-cls.spec.ts`).
  Why: `optional` deixaria os títulos em Arial ou Roboto na primeira visita, fora da identidade Photocard. A quebra de linha que motivava a troca (CLS 0,17 no Mapa a 360 px com o aviso de cookies, 05/12) não acontece mais: o CLS medido em produção em 10/12 foi 0,003.
  <!-- 2026-12-10: decisão do operador, "font-display" -->
- **Botão é pílula, em três níveis: primário sólido, secundário tonal (`--color-surface-muted`) e terciário em texto.**
  Why: o contorno cinza de 2 px em todo botão pesava igual para a ação principal e para "Desistir".
  <!-- 2026-12-04: spec, "Forma e elevação"; diagnóstico: "contorno cinza de 2px em quase todo botão e peça" -->
- **"Desistir" e o "Revelar respostas" da Cruzadinha são botões terciários em texto (`.btn-tertiary`), sublinhados, com alvo de 44 px e a mesma confirmação.** Check: `e2e/game-screens.spec.ts`.
  Why: com fundo tonal e largura cheia no celular, "Desistir" pesava quase como a ação principal.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 2; spec, Problem Statement: "Desistir pesa como a ação principal" -->
- **Preferência de exibição dentro do jogo, como o alto contraste do Adivinhe, é um interruptor em texto com trilho e botão; o estado aparece na posição do botão, além da cor.**
  Why: o botão tonal grande de "Cores de alto contraste" disputava com as ações da partida.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 3 -->
- **Peça e opção em repouso são superfície preenchida (`--color-piece`) com raio de 1rem, sem contorno; selecionada, preenchida com `--color-action`, inclusive `.btn[aria-pressed="true"]`. Painéis e cartões têm raio de 1,25rem.** Check: `e2e/pieces-tokens-text.spec.ts`.
  Why: o contorno cinza em cada peça era um dos sinais de template que o operador pediu para tirar. A pista ativa da Cruzadinha saía quase preta no tema claro e quase branca no escuro, enquanto o resto das seleções era rosa.
  <!-- 2026-12-04: spec, "Forma e elevação" -->
  <!-- 2026-12-05: polimento pós-redesign, ticket 04 (CO-08) -->
- **Raio de canto sempre por token (`--radius-*` em `tokens.css`), além de `0` e `50%`. Peça densa (casa do Adivinhe e da Caça-palavras, marca pequena) usa `--radius-small` ou `--radius-mark`; a tecla do Adivinhe, `--radius-key`, que desconta a borda transparente de 2 px; o ícone de jogo, `--radius-icon`; a carta de resultado, `--radius-result-card` e `--radius-result-face`.**
  Why: havia 13 raios literais (3 px, 0,3rem, 0,6rem, 0,8rem, 1,375rem...) e cada peça arredondava de um jeito.
  <!-- 2026-12-05: polimento pós-redesign, ticket 04 (CO-07, CO-17) -->
- **Texto da interface nunca fica abaixo de 0,75rem (12 px); quando não cabe, vai para a segunda linha. A exceção é o rótulo do critério da Grade (`.criterion-label`), que encolhe com a largura até 0,625rem.**
  Why: a categoria dos critérios e os nomes da Grade chegavam a 10 px a 390 e o número da posição do Código tinha 11 px. O rótulo do critério é nome de agência numa palavra só ("Entertainment", 83 px a 12 px) numa coluna de 71 px a 360, e não quebra no meio.
  <!-- 2026-12-05: polimento pós-redesign, ticket 04 (CO-18) -->
- **O destaque do Quiz no hub é sempre claro (`color-scheme: light`) e o "Jogar" dele é o `.btn-primary` comum.**
  Why: com tinta escura sobre o rosa, o "Jogar" era um quarto estilo de primário; no tema escuro o rosa de ação sobre o rosa do jogo ficaria sem contraste.
  <!-- 2026-12-05: polimento pós-redesign, ticket 04 (CO-14) -->
- **Elevação é sombra desfocada no tema claro (`--shadow-card`, `--shadow-piece`) e diferença de tom no escuro. Sombra sólida deslocada nunca.**
  Why: a sombra `0 0.5rem 0` embaixo do cartão aparecia nos prints do operador.
  <!-- 2026-12-04: spec, Problem Statement: "a sombra sólida deslocada embaixo (`--shadow-card: 0 0.5rem 0 ...`)" -->
- **Nenhuma faixa colorida no topo ou na lateral de cartão, aviso ou item. Acerto e erro de uma lista usam fundo tonal e marca ✓/✗.**
  Why: a faixa rosa grossa no topo do `.game-card` foi a primeira coisa que o operador apontou.
  <!-- 2026-12-04: pedido do operador: "remova essas bordas ridiculas"; spec, "Proibido" -->
- **Maiúsculas só nas letras de peças, teclado e resposta (`.name-guess-cell`, `.name-guess-target-name`, `.crossword-cell input`). Kicker e rótulo ficam em texto normal.**
  Why: kicker em maiúsculas espaçadas é outro sinal de template.
  <!-- 2026-12-04: spec, "Proibido": "kicker em maiúsculas com espaçamento" -->
- **No celular (abaixo de 48rem) o jogo fica direto no fundo da página e a barra de ações ocupa a largura da tela. A partir de 48rem o jogo fica num painel `surface` sem borda.**
  Why: moldura, padding e borda do cartão comiam cerca de 34 px de largura no celular.
  <!-- 2026-12-04: spec, "Forma e elevação"; parecer de UX: "Excesso de caixas e bordas comendo espaço útil no 390×844" -->
- **Em `forced-colors`, o que dependia de fundo ou sombra ganha contorno do sistema (`ButtonBorder`, `CanvasText`, `Highlight`).**
  Why: no modo de alto contraste o navegador apaga fundos e sombras, e a peça sumiria.
  <!-- 2026-12-04: spec, "Forma e elevação" -->
- **Em `forced-colors`, seleção preenchida com `Highlight` leva `forced-color-adjust: none` e texto `HighlightText`.** Check: `e2e/forced-colors.spec.ts`.
  Why: sem isso o navegador desenha um fundo `Canvas` atrás do texto, e a opção marcada vira um bloco ilegível.
  <!-- 2026-12-04: revisão da PR #581: "Texto ilegível (preto sobre preto) em forced-colors: active" -->
- **Casa de entrada vazia (Adivinhe, Cruzadinha, posição vazia do Código) leva contorno de 1px `--color-border`. É a exceção à peça sem contorno.**
  Why: só com preenchimento e sombra, a casa vazia fica a cerca de 1,1:1 do fundo, abaixo dos 3:1 da WCAG 1.4.11.
  <!-- 2026-12-04: revisões da PR #581: "As casas da Cruzadinha perderam o contorno: 1.4.11 falha num campo de texto" -->
- **Na Cruzadinha só a casa em foco tem contorno forte; a palavra ativa fica no preenchimento. Em `forced-colors`, a palavra ativa volta a ter contorno `Highlight`.** Check: `e2e/game-screens.spec.ts`.
  Why: o contorno rosa em cada casa da palavra competia com o foco e fazia a grade parecer um bloco de caixas.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 8 -->
- **Todo fim de partida é a carta de resultado (`ResultCard`): moldura branca, face na cor do jogo, número e data do desafio, placar grande, veredito, marcas de acerto e erro com ícone e métricas numa linha. Só entra dado que o jogo já calcula; jogo livre sai sem número. Compartilhar vem logo abaixo, depois "Próximo: <jogo>".** Check: `e2e/result-card.spec.ts`.
  Why: o fim de partida é o momento de recompensa e o convite ao próximo jogo; o resultado antigo era uma grade de números igual em todo jogo.
  <!-- 2026-12-04: ticket 04 do redesign Photocard, itens 1, 7 e 9; spec, "resultado em formato de carta" -->
- **Em toda largura, a barra de ações que recebe a carta deixa de ser fixa e fica neutra, sem a cor de acerto ou erro. Se a carta ou "Copiar resultado" nascem fora da tela, a página rola até eles (`revealResult`, chamado pela `ResultCard` que entra), sem rolagem suave com movimento reduzido.** Check: `e2e/result-card.spec.ts`.
  Why: fixa, a barra com a carta cobria o tabuleiro final (300 a 400 px no celular, 507 a 548 px no desktop no Caça-palavras e em Palavras conectadas); e o foco com `preventScroll` deixava a carta embaixo do tabuleiro na Cruzadinha, no Caça-palavras, em Palavras conectadas e no Mapa.
  <!-- 2026-12-04: ticket 04 do redesign Photocard, item 6; medida em 390x844: barras de resultado de 300 a 400 px antes da carta -->
  <!-- 2026-12-05: polimento pós-redesign, ticket 01 (CO-01, CO-02): carta fora da tela em 5 casos de 20 e barra sticky de 507 a 548 px a 1440 -->
- **Número que muda a cada segundo (contagem do próximo desafio, cronômetro e pontos do Quiz) usa a Bricolage com `tabular-nums`.**
  Why: a DM Sans não tem algarismos tabulares nem a feature `tnum`; com ela, a contagem mudava de largura a cada segundo e, a 360 px, a carta pulava 26 px sozinha.
  <!-- 2026-12-05: polimento pós-redesign, ticket 01 (LS-03); GSUB da DM Sans 4.004 sem tnum e sem glifos .tf -->
- **Proibido também: degradê, brilho neon, glassmorphism, emoji como ícone de interface, cor oficial de fandom, logo, foto de idol, silhueta de lightstick e gíria de fandom. Estado nunca depende só de cor.**
  <!-- 2026-12-04: spec, "Proibido" -->
- **Texto de tela não une palavras com "·" ou "|".**
  Why: a frase diz a relação entre as partes; o ponto só as empilha. Dados independentes na mesma linha separam por espaço no layout. Continuam com "·": crédito e licença de fonte, links do rodapé, texto compartilhado e nomes de grupos no enunciado das perguntas.
  <!-- 2026-12-24: pedido do operador: aplicar o post deslop-ui -->
- **Seleção não muda o peso da fonte.**
  Why: o texto muda de largura e a linha treme ao selecionar; o fundo já mostra a seleção.
  <!-- 2026-12-24: pedido do operador: aplicar o post deslop-ui -->
- **Número de posição não ganha pílula.**
  Why: a pílula colorida no índice da carta vira enfeite; o número em texto simples basta.
  <!-- 2026-12-24: pedido do operador: aplicar o post deslop-ui -->

## Motion

Antes de criar ou mudar animação, transição, keyframe, `element.animate` ou vibração, leia `.agents/skills/motion-do-kpop/SKILL.md`: as regras de motion, com o porquê de cada uma, estão lá.
<!-- 2026-12-02: resposta do operador por Q&A: a seção Motion passou de 40 linhas e foi para uma skill de projeto, como manda a learn-taste -->

## Interaction

- **Hover só em `@media (hover: hover) and (pointer: fine)`.**
  Why: os botões ↑↓ da Linha do Tempo ficavam rosa depois do toque.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "hover só em @media (hover: hover) and (pointer: fine)"; spec, Problem Statement: "Os botões ↑↓ da Linha do Tempo ficam rosa depois do toque" -->
- **Todo alvo de toque tem estado próprio de pressão: `:active` com `scale(0.97)` em botões. `-webkit-tap-highlight-color: transparent` só entra depois disso.**
  Why: no celular o app parecia não ouvir o toque, e o único retorno era o flash cinza do navegador.
  <!-- 2026-12-01: DECISOES.md, regras comuns: ":active com scale(0.97) em botões; -webkit-tap-highlight-color: transparent com estado próprio de pressão"; spec, Problem Statement: "o único retorno é o flash cinza do navegador" -->
- **Campo de texto com 16 px em `pointer: coarse`. A busca de nomes próprios leva `enterkeyhint="search"`, `autocapitalize="none"`, `autocorrect="off"` e `spellcheck="false"`.**
  Why: um campo de 15 px faz o iPhone dar zoom a cada abertura da busca da Grade, e o jogador digita nomes próprios.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "inputs com 16 px em pointer: coarse"; spec, Problem Statement e ticket 04: "porque o jogador digita nomes próprios" -->
- **Controle desabilitado e `aria-disabled="true"` não reagem à pressão.**
  Why: um controle desabilitado que reage parece acionável.
  <!-- 2026-12-02: resposta do operador por Q&A ao item G3 (item 6 da #572): "um controle desabilitado que reage parece acionável"; correção do coordenador na #563: "tecla desabilitada escalava" -->
- **Células de arrasto (Caça-palavras, Strands) e de digitação (Cruzadinha) não escalam na pressão. Navegação, abas e links respondem só pela cor.**
  Why: são ações de alta frequência (regra "Nada anima em ação de teclado nem de alta frequência", em Motion).
  <!-- 2026-12-02: resposta do operador por Q&A ao item K6 da #572: arrasto e digitação seguem a regra de alta frequência -->
- **A vibração de 15 ms sai por `vibrateOnSuccess` (`web/src/lib/motion.ts`), só onde `navigator.vibrate` existe, e nunca com movimento reduzido.**
  Why: a preferência do sistema vale também para vibração.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K10 da #572: "a preferência do sistema vale também para vibração" -->

## Spacing & layout

- **`100dvh` no lugar de `100vh`. O `100vh` só vale como fallback logo antes da mesma declaração em `100dvh`.**
  Why: a barra de endereço do iOS muda a altura de `100vh`.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K7 da #572: regra e check; DECISOES.md: 100dvh no lugar de 100vh -->
- **O cabeçalho é uma linha de até 56 px, sem rolagem horizontal em nenhuma largura. Abaixo de 16rem (texto a 200% num celular), os alvos de `2.75rem` escalam e o cabeçalho ocupa três linhas (~281 px medidos a 320×844 com fonte a 200%). Os jogos ficam no botão "Jogos" (folha embaixo no celular, popover a partir de 48rem) e na página inicial, nunca numa barra rolável.** Check: `e2e/header-one-line.spec.ts`, `e2e/home-hub.spec.ts`.
  Why: a barra mostrava três ou quatro jogos no celular e já cortava "Palavras conectadas" a 1440 px. Reduzir os alvos a 200% quebraria o tamanho mínimo de toque.
  <!-- 2026-12-04: ticket 02 do redesign Photocard, itens 1 e 7; decisão do operador por Q&A: os 10 jogos na mesma URL da página inicial (ADR 059) -->
  <!-- 2026-12-09: auditoria R2 (BU-R2): medido 281 px / 3 linhas a 320×844 com Page.setFontSizes standard=32; a menção anterior a 97 px / 2 linhas estava desatualizada -->
- **A introdução de um jogo tem o título e uma linha de apoio, com "Como jogar" em texto à direita dela. A frase de introdução e os passos abrem dentro de "Como jogar". No celular o jogo começa a até 160 px do topo.** Check: `e2e/game-screens.spec.ts`.
  Why: cabeçalho e introdução ocupavam cerca de 200 px antes do jogo em 390x844.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 1; spec, Problem Statement: "Cabeçalho, barra e introdução ocupam cerca de 300px antes do jogo no celular" -->
- **Quando o jogador monta uma sequência a partir de poucas opções (Código), as opções são fichas tocáveis e as posições são botões. `<select>` nativo não.**
  Why: quatro listas nativas pediam oito toques por palpite e escondiam as opções.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 4; spec, Problem Statement: "Código é um formulário com 4 <select> nativos" -->
- **Nos dez jogos, a barra de ações (`.game-actions`) fica embaixo do tabuleiro em toda largura, sticky durante a partida. Abaixo de 16rem de largura ou 30rem de altura, a barra fica `position: static` (BU-01), para não cobrir o tabuleiro com texto a 200% ou em paisagem baixa. A coluna lateral (`.game-layout-side`, a partir de 60rem) guarda só status e informação, e a barra ocupa a linha inteira embaixo dela. A carta de fim fica centralizada, com "Copiar resultado" e o resto de `EndActions` em até 24rem.** Check: `e2e/game-shell.spec.ts`, `src/tests/game-layout.test.ts`.
  Why: a barra no alto da coluna lateral em quatro jogos e no rodapé nos outros punha a ação principal e a carta em quatro lugares diferentes a 1440 px (x de 317 a 908). Sticky a 320 px com fonte a 200% cobria até 63% da viewport.
  <!-- 2026-12-05: polimento pós-redesign, ticket 03 (CO-03); decisão 1 do operador por Q&A; ADR 060 -->
  <!-- 2026-12-09: fatia F1 (BU-01): static abaixo de 16rem / 30rem -->
- **No celular (até 30rem), o primário é o primeiro botão da barra e ocupa a largura toda; os secundários dividem a linha seguinte e o terciário não estica. A ordem vem do DOM, nunca de `order` no CSS.** Check: `e2e/game-shell.spec.ts`.
  Why: o primário era a 3ª célula de uma grade 2x2 nas Conexões, ficava à direita do select no Mapa e mudava de lado no Quiz depois de responder; com `order`, a ordem de tabulação deixaria de seguir a tela (WCAG 2.4.3).
  <!-- 2026-12-05: polimento pós-redesign, ticket 03 (CO-05, CO-15) -->
- **Em Palavras conectadas a barra fica numa linha só no celular: "Confirmar" vem primeiro e cresce, "Limpar" e "Desistir" ficam na própria largura.** Check: `e2e/game-shell.spec.ts`.
  Why: com o primário sozinho numa linha, a barra ganhava 52 px e o tabuleiro caía de 304 para 254 px a 390x844 (letras de 32 para 26 px); numa linha, ele volta a 300 px.
  <!-- 2026-12-05: polimento pós-redesign, ticket 02; review da #591: tabuleiro de 304 para 254 px a 390x844 -->
- **Em página com mais de um jogo (página de grupo), as barras de ações dos jogos embutidos ficam no fluxo, sem `position: sticky`.**
  Why: a barra do caça-palavras grudava no rodapé quando só o topo do cartão aparecia, cobria o outro jogo e ficava 30 px sob o aviso de consentimento.
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 6: relato de sobreposição das barras fixas, medido em 390x844 com o aviso aberto -->
- **Palavra com hífen curta ("K-pop", "WON-HO") não quebra no hífen em título, cabeçalho de seção e nome da carta: o texto passa por `NoBreakHyphen` / `hyphenParts`, que põe a palavra num `<span class="no-break">`. Não use U+2011. `GameAbout` também usa `hyphenParts` no título "Outros jogos…".** Check: `e2e/pieces-tokens-text.spec.ts`.
  Why: o título do Mapa saía "K-/pop" a 360 px. A DM Sans e a Bricolage autohospedadas não têm o glifo U+2011, que cairia numa fonte de reserva, e o U+2060 mudaria o nome acessível do título.
  <!-- 2026-12-05: polimento pós-redesign, ticket 04 (CO-12) -->
  <!-- 2026-12-09: fatia F6 (BU-06): GameAbout alinhado a hyphenParts -->
- **Cabeçalho de grade e rótulo curto nunca usam `hyphens: auto`.**
  Why: o navegador hifenizava nomes próprios para encher a linha ("Entertain-ment").
  <!-- 2026-12-04: ticket 03 do redesign Photocard, item 5; spec, Problem Statement: "na Grade Entertain-ment quebra com hífen" -->
- **O viewport nunca leva `maximum-scale` nem `user-scalable=no`. O meta inclui `viewport-fit=cover` para `env(safe-area-inset-*)` valer no iOS (barra sticky, painel "Jogos" e banner de consentimento somam `safe-area-inset-bottom`).**
  Why: não travar o zoom de quem precisa; sem `viewport-fit=cover`, o navegador resolve os insets como 0 px.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K12 da #572: "não travar o zoom de quem precisa" -->
  <!-- 2026-12-09: fatia F1 (MN-01): viewport-fit=cover -->

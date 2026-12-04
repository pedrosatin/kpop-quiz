# ADR 059. Botão "Jogos" no cabeçalho e página inicial com os jogos do dia

## Status

Aceita em 2026-12-04.

## Contexto

A página inicial (`/pt-br/` e `/en/`) era o formulário do Quiz. Os outros nove jogos ficavam numa barra rolável abaixo do cabeçalho: no celular, só três ou quatro nomes apareciam, e a 1440 px a barra já cortava "Palavras conectadas". Cabeçalho, barra e introdução ocupavam cerca de 300 px antes do jogo no celular. O operador escolheu, em 2026-12-04, manter os dez jogos na mesma URL da página inicial, com o Quiz do dia em destaque começando ali mesmo, sem mudar URLs, links compartilhados (`?s=quiz`) nem indexação.

## Decisão

1. **Cabeçalho de uma linha (56 px)** com marca, botão "Jogos N/M", estatísticas, tema e idioma. A barra rolável (`.game-nav-bar`) e o script inline que a rolava saem; o hash dele sai do `_headers`.
2. **Painel dos jogos** (`GamesMenu`, `web/src/components/GameNav/GameNav.tsx`): diálogo modal com foco no botão Fechar, Tab preso no painel (`web/src/lib/focus-trap.ts`, o mesmo das estatísticas), Escape e clique fora fecham, e o foco volta ao botão sem rolar (ADR 048). Abaixo de 48rem é uma folha presa à borda de baixo; a partir de 48rem, um popover sob o cabeçalho. Entra com `modal-enter` (opacidade e `scale(0.96)`, origem embaixo ou no canto) e sai sem animação.
3. **HTML estático e sem JavaScript.** O painel vai no HTML de toda página com `hidden`, com os dez jogos em `<a>`. Antes da hidratação, o botão é um link para `/<idioma>/#games`, onde a página inicial lista os jogos em `<a>`; depois, vira `<button aria-expanded>`.
4. **Estado por jogo** (`dailyGameStates`, `web/src/lib/daily-progress.ts`): "feito" vem das estatísticas e do save do Mapa, como antes; "fora do dia" vem do `daily-set.json`; "em andamento" vem de uma marca nova, `kpop-daily-started-v1` (`{ date, games }`, só o dia corrente), gravada por `useGameAnalytics().start()` na primeira jogada de uma rodada diária. O contador conta só os jogos publicados no dia, a mesma regra do set do dia.
5. **Página inicial com o hub** (`HomeHub`): data e progresso, título, o Quiz do dia em destaque e os outros nove jogos em cartões com ícone, cor do jogo e estado. "Jogar" começa a partida no mesmo lugar; "Usar Quiz geral" troca o tema dentro do próprio destaque, que mostra onde parou um geral salvo, e "Personalizar" abre a configuração completa. Quando a partida começa, o título sai da tela (fica para leitor de tela) e os cartões somem; no resultado, os cartões voltam abaixo dele. O texto de SEO (título antigo, introdução e "Como jogar") desce para depois do hub.
6. **Ícones próprios** em SVG de traço (`GameIcon`), sobre a cor do jogo (`--color-game-*`).

## Alternativas consideradas

- **Ler o save de cada jogo para saber o que está em andamento:** a maioria dos saves usa o `puzzle_id` do tabuleiro na chave, então o hub teria de baixar os nove tabuleiros do dia só para mostrar o estado.
- **`<details>` como painel:** funciona sem JavaScript, mas `aria-expanded` e papel de diálogo num `<summary>` ficam fora do que o ARIA permite, e o foco preso exigiria contornar o comportamento nativo.
- **Hub numa URL nova:** mudaria a página de entrada indexada e os links já compartilhados.

## Consequências

- Cada ilha com contador (o botão "Jogos" e o hub) pede o `daily-set.json`; são cerca de 80 bytes. Sem resposta, o contador conta os dez jogos.
- A marca de "em andamento" só existe para partidas começadas depois desta mudança e não sai do aparelho.
- O `h1` da página inicial passa a ser "Quiz e jogos de K-pop" / "K-pop quiz and games", mantendo "quiz" no título principal; `<title>`, descrição, canonical e hreflang não mudam.
- Quem volta com o Quiz do dia feito continua vendo o resultado salvo, agora com os outros jogos embaixo.

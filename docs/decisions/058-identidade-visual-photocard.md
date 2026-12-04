# ADR 058. Identidade visual Photocard

## Status

Aceita em 2026-12-04.

## Contexto

O operador pediu para remover "essas bordas ridículas e características de IA" e deixar o site mais amigável para o público de K-pop. A auditoria em 390×844 e 1440×900 apontou sinais de template gerado: faixa colorida de 0,35rem no topo do `.game-card`, sombra sólida deslocada (`0 0.5rem 0`), barra colorida lateral em `.callout`, `.review-item` e `.timeline-results-item`, kicker rosa em maiúsculas espaçadas e contorno cinza de 2 px em quase todo botão e peça. O público é jovem e joga no celular.

Entre duas direções desenhadas em mockup, o operador escolheu a "B · Photocard" em 2026-12-04.

## Decisão

1. **Paleta rosa em `tokens.css`**, com contraste conferido em `tokens.test.ts` (texto 4,5:1, contorno de UI 3:1). As cores semânticas de jogo (acerto, erro, níveis de Conexões, achados do Caça-palavras) e as de foco ficam como estavam.
2. **Uma cor por jogo** (`--color-game-*`, tinta `--color-game-ink`), só para o ícone do jogo, o destaque do Quiz, a carta de resultado e os cartões OG. Em `forced-colors` viram `Canvas` e `CanvasText`.
3. **Fontes Bricolage Grotesque (títulos e placares) e DM Sans (texto e controles)**, autohospedadas a partir dos pacotes `@fontsource-variable` 5.3.0, recorte latin, OFL 1.1. Saem Space Grotesk e Noto Sans, e o script de recorte que as gerava. As fontes de reserva (Arial ou Liberation Sans e Roboto, regular e negrito) levam `size-adjust` e overrides calculados com o capsize sobre instâncias 400 e 700.
4. **Forma e elevação.** Botões em pílula, em três níveis: primário sólido, secundário tonal (`--color-surface-muted`) e terciário em texto. Peças e opções com raio de 1rem, painéis com 1,25rem. Peça em repouso é superfície preenchida (`--color-piece`) com sombra ambiente desfocada no claro e diferença de tom no escuro; selecionada é preenchida com `--color-action`.
5. **Sem moldura no celular.** Abaixo de 48rem o jogo fica direto no fundo da página e a barra de ações ocupa a largura da tela. A partir de 48rem o jogo fica num painel `surface` sem borda.
6. **Proibições com teste.** `visual-rules.test.ts` barra borda grossa no topo ou na lateral, sombra sólida sem desfoque e `text-transform: uppercase` fora das letras de peças e respostas. Acerto e erro nas listas de revisão usam fundo tonal e marca ✓/✗.

## Alternativas consideradas

- **A · Papel** (fundo creme, serifa Fraunces, contornos finos): o operador escolheu a B na mesma rodada de perguntas.
- **Manter a identidade e só tirar a faixa e a sombra:** resolveria os prints, mas deixaria os contornos cinza, os kickers e as barras laterais que o operador chamou de "características de IA".
- **Fontes do sistema:** sem download, mas sem identidade e com métrica diferente em cada aparelho.

## Consequências

- As reservas de carregamento com altura fixa (Grade, Conexões, Caça-palavras, Palavras conectadas, Cruzadinha, Código e o resultado de quem volta ao Adivinhe, Conexões e Caça-palavras) foram recalibradas porque o jogo sem moldura ficou mais largo e mais baixo no celular.
- Caracteres fora do recorte latin (por exemplo, ō) caem na fonte de reserva.
- Mudar cor, fonte ou nome de jogo continua pedindo `npm run og:generate` (ADR 021).

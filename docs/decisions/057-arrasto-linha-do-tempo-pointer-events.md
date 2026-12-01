# ADR 057. Arrasto da Linha do Tempo por Pointer Events próprios

## Status

Aceita em 2026-12-01.

## Contexto

Na Linha do Tempo ("Quando foi?"), o arrasto das cartas usava Drag and Drop nativo do HTML5 (`draggable`, `dragstart`, `dragover`, `drop`, `dragend`), complementado pelos botões explícitos ↑ e ↓ exigidos pela ADR 012.

Esse mecanismo tem três limites práticos no cliente web:

1. **Toque não confiável no celular:** o Drag and Drop do HTML5 não dispara arrasto consistente em navegadores móveis; sob emulação de toque no Chromium (`hasTouch`, `isMobile`), arrastar uma carta pela alça não move a carta nem altera a ordem.
2. **Sem rastreio 1:1 nem assentamento:** o navegador pinta uma imagem fantasma fora do controle da página, não permite abrir espaço nas vizinhas enquanto o dedo move e faz a carta saltar ao soltar.
3. **Autorrolagem dependente do motor:** em janelas baixas com a barra adesiva `.timeline-controls`, a autorrolagem de borda do Drag and Drop nativo variava entre motores (ADR 048, item 10).

A ADR 048 já rejeitou a inclusão de bibliotecas terceiras de gesto e foco pelo peso no bundle estático (Astro + Preact, sem `preact/compat`) e pela superfície de CSP.

## Decisão

Substituir o Drag and Drop nativo do HTML5 na Linha do Tempo por uma implementação própria baseada em Pointer Events (`web/src/components/Timeline/useTimelineBoardDrag.ts` e `web/src/components/Timeline/timeline-drag-geometry.ts`), reaproveitando o FLIP via Web Animations API (`web/src/components/Timeline/timeline-slide.ts`):

1. **Um único caminho para mouse e toque:** um gesto pertence a um único `pointerId` com captura de ponteiro (`setPointerCapture`), limiar de 6 px antes de ativar o arrasto e proteção contra múltiplos toques simultâneos. Com mouse, a carta inteira fora dos botões inicia o arrasto; com toque, apenas a alça `.timeline-drag-handle` (com `touch-action: none` e área de toque de 44×44 px via `::before`) inicia o arrasto, mantendo a rolagem nativa no resto da carta e da página.
2. **Rastreio 1:1 sem re-render:** durante `pointermove`, a carta segue o ponteiro por `transform: translateY(...)` escrito direto no elemento, compensando `window.scrollY`. O estado do Preact não é atualizado durante o movimento; a nova ordem entra uma única vez no `pointerup`, com o mesmo anúncio `aria-live` dos botões.
3. **Vizinhas e assentamento via WAAPI:** quando o ponto de inserção muda, as vizinhas abrem espaço com `--duration-ui` (200 ms) e `--ease-in-out`. Ao soltar ou cancelar (`Escape`, `pointercancel`), a carta assenta da posição visual atual até a vaga em `--duration-ui` com `--ease-out`. Tocar novamente durante o assentamento interrompe a animação e retoma a carta exatamente de onde ela está na tela.
4. **Autorrolagem e barra adesiva:** perto do topo e da borda inferior / barra adesiva, um loop de `requestAnimationFrame` rola a página e atualiza a posição da carta e das vizinhas; a roda do mouse durante o arrasto também atualiza o rastreio via listener de `scroll`. A barra adesiva continua oculta por `visibility: hidden` durante `is-dragging` e a carta solta continua revelada acima dela com `scrollIntoView({ block: "nearest" })`.
5. **Movimento reduzido e acessibilidade:** sob `prefers-reduced-motion: reduce`, a carta continua seguindo o dedo (manipulação direta), enquanto vizinhas e assentamento trocam sem animação. Botões ↑↓, teclado, foco, guarda contra ativação repetida (ADR 048, item 8) e a garantia da ADR 012 de que ordenar nunca depende só de arrasto permanecem inalterados.

## Alternativas consideradas

- **Manter o Drag and Drop do HTML5 e depender só dos botões ↑↓ no celular:** descartada porque a decisão de produto desta rodada incluiu o arrasto por toque como melhoria dedicada após o FLIP dos botões, e o HTML5 DnD não oferece rastreio 1:1 nem toque confiável.
- **Adotar biblioteca de gesto (`@dnd-kit`, Motion, etc.):** rejeitada conforme a ADR 048; exigiria `preact/compat` e adicionaria dependências ao bundle estático.
- **Reordenar o estado Preact a cada `pointermove`:** descartada por causar re-renders do tabuleiro durante o movimento, em desacordo com o orçamento de quadros em celulares modestos.

## Consequências

- Os testes unitários e E2E de arrasto (`TimelineBoard.test.tsx`, `Timeline.characterization.test.tsx`, `timeline-drag-scroll.spec.ts`, `timeline-drag-under-bar.spec.ts`, `timeline-reorder-motion.spec.ts`) foram atualizados para Pointer Events em vez da semântica de eventos HTML5 (`dragstart`/`dragover`/`drop`). O `timeline-mouse-drag.spec.ts` já usava `page.mouse` e continua válido sem mudança de lógica; só o comentário que explicava o arrasto HTML5 foi reescrito. Os testes preservam todos os cenários anteriores (roda do mouse, borda sob a barra, soltura fora do tabuleiro) e somam cobertura de toque em 390×844.
- A autorrolagem na borda passa a depender da própria implementação com `requestAnimationFrame` em vez do comportamento interno do Drag and Drop do navegador.
- O comportamento tátil em aparelhos reais (iPhone e Android) continua exigindo conferência manual do operador na revisão.

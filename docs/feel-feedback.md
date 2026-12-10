# Micro-feedback de acerto, erro e fim de partida

O Quiz, a Grade, Conexões, o Caça-palavras, Palavras conectadas, a Cruzadinha e o Mapa usam o mesmo feedback por jogada nas barras de ações. Os títulos de fim de partida usam a entrada de resultado. O título do set do dia usa essa mesma entrada quando o último jogo publicado fecha o set. O Adivinhe usa a entrada de resultado só no título do fim de partida (veja "Reveal do Adivinhe").
<!-- 2026-12-09: fatia F4 (MX-02): Palavras conectadas entra na lista, com tom e data-feedback derivados de actionBarFeedback como no Caça-palavras -->

## Tokens (`web/src/styles/tokens.css`)

| Token | Valor | Uso |
| --- | --- | --- |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Entrada e resposta ao jogador |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Movimento na tela, como reordenação |
| `--transition-fast` | `150ms ease` | Mudanças de cor |
| `--duration-press` | `160ms` | Pressão em controles |
| `--duration-ui` | `200ms` | Entrada de faixa ou modal e reordenação |
| `--duration-fade` | `150ms` | Fade com movimento reduzido |
| `--duration-feedback` | `180ms` | Acerto e erro, elementos **não** interativos |
| `--duration-feedback-result` | `220ms` | Título de fim de partida |

Use até 250 ms em elementos não interativos e até 300 ms em qualquer token de duração. Controles clicáveis não devem ter animação infinita.

## Movimento reduzido

Em `web/src/styles/base.css`, `prefers-reduced-motion: reduce` reduz as durações de animações e transições a 0,01 ms. O atributo `data-reduced-motion="fade"` devolve a duração de 150 ms apenas ao elemento marcado e apenas com essa preferência ativa. Use o atributo quando a variante animar somente opacidade ou cor. Se a versão padrão mover o elemento, troque a animação na media query antes de usar o atributo.

Por exemplo, marque a faixa com `class="result-banner" data-reduced-motion="fade"` e use a variante abaixo quando a preferência estiver ativa:

```css
@media (prefers-reduced-motion: reduce) {
  .result-banner {
    animation: result-banner-fade var(--duration-fade) var(--ease-out) both;
  }
}

@keyframes result-banner-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
```

No JavaScript, consulte `prefersReducedMotion()` de `web/src/lib/motion.ts` antes de iniciar movimento com a Web Animations API, pois a regra de CSS não limita essas animações. O mesmo módulo oferece `vibrateOnSuccess()`, que usa 15 ms quando o navegador oferece vibração e a preferência por movimento reduzido está desativada.

## Entradas de faixa e de modal

Em Conexões, só a faixa que entra durante a visita recebe `data-enter`. A faixa do acerto recebe `data-enter="solved"` e entra de `scale(0.97)` e opacidade 0 em `--duration-ui`. Na derrota e ao desistir, as faixas reveladas recebem `data-enter="revealed"` e fazem a mesma entrada em `--duration-feedback`, com `data-enter-step` de 0 a 3 para os atrasos de 0, 50, 90 e 120 ms. As faixas ficam na ordem em que o jogador resolveu os grupos, e as reveladas vêm depois. Recarregar a página não anima nenhuma faixa, e os tiles restantes mudam de lugar sem animação.

Os modais de desistir e de estatísticas usam a classe `modal-enter`. Pelo `@starting-style`, o cartão entra de `scale(0.96)` e opacidade 0, a partir do centro, e o fundo entra só com opacidade, os dois em `--duration-ui`. Fechar desmonta o modal na hora, e o foco segue as regras da ADR 048. O seletor da Grade não usa a classe, porque abre várias vezes por partida e acompanha o `visualViewport`. Navegador sem `@starting-style` abre os modais sem animação.

O painel "Jogos" do cabeçalho usa `modal-enter` e `data-reduced-motion="fade"` no fundo e no painel, mas parte da borda onde fica preso (`web/src/styles/hub.css`). No celular, a folha presa embaixo sobe de `translateY(1rem)` com opacidade. A partir de 48rem, o popover cresce de `scale(0.96)` a partir do botão "Jogos": ao abrir, `GameNav.tsx` grava no painel o `transform-origin` com o centro do botão, e `top right` fica de reserva antes da hidratação. Os dois usam `--duration-ui` e `--ease-out`. O painel anima porque abre por toque deliberado, poucas vezes por dia; a troca de jogo, que vem depois, não anima, e a busca da Grade também não. Fechar (Esc, ✕, toque fora ou escolha de um jogo) esconde o painel na hora.

O painel "Como jogar" da introdução cresce a partir do botão que o abre: `scale(0.97)` e opacidade 0, com `transform-origin: top right`, em `--duration-ui` e `--ease-out` (`how-to-play-enter`, em `web/src/styles/base.css`). Ele continua no fluxo e empurra o jogo para baixo no mesmo quadro, porque a altura não anima. Fechar é instantâneo.

Com movimento reduzido, faixas, modais, o painel "Jogos" e o "Como jogar" mudam só a opacidade, em `--duration-fade` e sem atraso.

## Entrada do Quiz

Quando o jogador toca "Jogar" e a partida do Quiz começa nesta visita, a pergunta 1 entra: o tabuleiro (`.quiz-round[data-enter]`) faz fade de opacidade e o cabeçalho da pergunta (progresso e enunciado) entra de `scale(0.96)` e opacidade 0, os dois em `--duration-ui` com `--ease-out`. As opções só acompanham a opacidade do tabuleiro, porque escala em elemento clicável atrasa o clique. Retomar uma partida salva, recarregar, jogar de novo pela carta e as perguntas 2 a 10 não animam. Com movimento reduzido, só o fade do tabuleiro fica, em `--duration-fade`.

É exceção à regra "nada anima em navegação entre jogos": começar uma partida acontece uma vez, só na pergunta 1, e não é trocar de jogo.

## Hover e foco

Coloque seletores `:hover` em `@media (hover: hover) and (pointer: fine)` para que o toque não deixe o controle no estado de hover. Mantenha `:focus-visible` fora dessa condição para que o foco apareça ao navegar por teclado.

As guardas de Vitest que varriam `:hover` fora da media query e `var(--…)` indefinidas (`motion-rules`, `motion-guards`, `visual-rules`) saíram de propósito na #604. A conferência dessas regras fica manual: ao mudar CSS em `web/src/styles/` ou `web/src/components/`, revise se todo `:hover` está em `@media (hover: hover) and (pointer: fine)` e se cada `var(--…)` tem definição.

## Reordenação da Linha do Tempo

Na Linha do Tempo, as cartas trocadas deslizam da posição antiga para a nova (FLIP com a Web Animations API, em `web/src/components/Timeline/timeline-slide.ts`). O tabuleiro mede onde cada carta está na tela, aplica a nova ordem, rola a carta movida para a vista e só então mede de novo e anima a diferença em `transform`, com `--duration-ui` e `--ease-in-out`. Medir depois da rolagem mantém a carta no lugar da tela em que o jogador a viu.

Só anima a troca feita por clique ou toque nos ↑↓ (`event.detail > 0`) e o arrasto por Pointer Events (`web/src/components/Timeline/useTimelineBoardDrag.ts`). Enter, Espaço e `prefers-reduced-motion: reduce` trocam na hora. Um novo toque cancela o deslize em curso e parte da posição visível, então toques seguidos não empilham animações.

No arrasto, a carta segue o ponteiro 1:1 por `transform` direto no elemento, sem `setState` por `pointermove`; com toque, só a alça `.timeline-drag-handle` (`touch-action: none`, alvo de 44×44 px via `::before`) inicia o gesto para o resto da carta continuar rolando a página. Quando o ponto de inserção muda, as vizinhas abrem espaço com `--duration-ui` e `--ease-in-out`. Ao soltar ou cancelar (`Escape`, `pointercancel`), a carta assenta da posição atual até a vaga em `--duration-ui` com `--ease-out`, e tocar de novo durante o assentamento pega a carta de onde ela está. Com `prefers-reduced-motion: reduce`, a carta continua seguindo o dedo (manipulação direta), enquanto vizinhas e assentamento trocam sem animação.

O foco volta ao botão com `preventScroll`, porque a carta já foi revelada. `revealIfCovered`, em `web/src/lib/sticky-bar-space.ts`, espera o fim do movimento de um ancestral antes de medir o elemento focado. Sem essas duas regras, o foco e a barra adesiva mediriam o botão ainda na posição antiga, sob a barra, e a página rolaria no meio do deslize.

## Opt-in por atributo

A animação é **opt-in**: só anima quem define `data-feedback`. Classes de cor (`is-correct`, `is-incorrect`, `is-won`, `is-lost`) sozinhas não disparam motion.

| Momento | Como marcar | Motion |
| --- | --- | --- |
| Acerto | `data-feedback="correct"` em `.game-actions` | `@keyframes feedback-correct` no título / `.feedback-mark` (`display: inline-block` só neste seletor) |
| Erro | `data-feedback="incorrect"` em `.game-actions` | `@keyframes feedback-incorrect` |
| Fim de partida | `data-feedback="result"` no título e `.result-card--enter` na carta, só quando a partida termina nesta visita | `@keyframes result-card-enter` na carta; o título dentro da carta não anima |
| Palpite do Código | `data-feedback="attempt"` na mensagem da barra (`.code-feedback`), só com o resultado de um palpite enviado nesta visita | `@keyframes feedback-result` no parágrafo da mensagem, que remonta a cada palpite; com movimento reduzido, `feedback-fade` |
| Recusa do Código | `data-feedback="incorrect"` na mensagem da barra (`.code-feedback`): posições vazias, grupo repetido ou palpite repetido | `@keyframes feedback-incorrect` no parágrafo da mensagem; com movimento reduzido, não move. A recusa por posições cheias explica sem animar (`ddd84487`) |

O movimento aplica-se ao **texto/ícone da mensagem**, nunca ao botão. Feedback não depende só de cor: o Quiz anuncia o veredito em `aria-live` e mostra um `.feedback-mark` decorativo (✓ / ✗ / ⏱︎) ao lado do título.

## Como outro jogo adota

Na barra, derive o atributo e a cor do mesmo veredito. Nas barras que já retornam a classe de cor, `actionBarFeedback` traduz `is-correct` e `is-incorrect` para o atributo durante a partida. Cada aviso novo remonta seu texto, o que permite repetir a animação em jogadas consecutivas. No resultado, a barra pode manter a cor e o título usa `data-feedback="result"` por conta própria.

No Código, a mensagem da barra (`.code-feedback`) leva o atributo, e não a barra: `attempt` para o resultado do palpite e `incorrect` para a recusa. O valor `result` fica reservado ao fim de partida, porque `[data-feedback="result"]` é seletor global. Recarregar a página não mostra mensagem nem anima.

Mantenha o texto do veredito no aviso de status e os botões da barra disponíveis durante a animação. As regras e keyframes das barras e títulos ficam em `web/src/styles/components.css`. O aviso de erro do Adivinhe usa `feedback-incorrect` em `--duration-feedback`. Letras digitadas no Adivinhe, a letra inicial marcada no Caça-palavras e as barras de estatística não animam: digitação é ação de teclado, a letra inicial fica na tela enquanto o jogador procura e as barras mostram dado. A barra de progresso do Quiz anda por `transform: scaleX()`, sem mudar a largura.

## Letras e vibração

O Caça-palavras e Palavras conectadas marcam as células da palavra recém-aceita com `is-just-accepted` por 180 ms. A folha `word-search.css`, carregada pelos dois jogos, aplica o flash com `--ease-out`.

Quiz, Grade, Conexões, Caça-palavras, Palavras conectadas e Mapa vibram por 15 ms no acerto, quando o navegador oferece a API e a preferência de movimento reduzido está desativada. O fim da partida também vibra em vitória ou derrota se a transição ocorreu nesta visita. Restaurar o resultado salvo mantém o dispositivo em silêncio.

## Compartilhar

Quando o resultado vai para a área de transferência, o rótulo "Resultado copiado." entra num `span` dentro do botão (`.share-label[data-copied]`), de `scale(0.96)` e opacidade 0, em `--duration-feedback` com `--ease-out`, na carta (`EndActions`) e no set do dia (`DailyNext`). O botão fica parado. Na carta ele mantém a largura; no set do dia, "Compartilhar o dia" tem a largura do texto e acompanha a troca. A volta ao rótulo original, 3 s depois, é instantânea. O compartilhamento nativo não anima, porque a folha do sistema já é o retorno. Com movimento reduzido, o rótulo só muda de opacidade (`feedback-fade`, `--duration-fade`).

## Carta de resultado

A carta (`ResultCard`) entra uma vez, de `scale(0.96)` e opacidade 0, em `--duration-feedback-result` com `--ease-out`, quando a partida termina nesta visita (`enter`). O título dentro dela mantém `data-feedback="result"`, mas não anima por conta própria, para a entrada ser única. Restaurar um resultado salvo mostra a carta parada, sem o atributo. Com movimento reduzido, a carta usa `data-reduced-motion="fade"` e só muda a opacidade (`result-card-fade`, `--duration-fade`). A leve inclinação da carta é estática.

Em Conexões, no Caça-palavras e em Palavras conectadas, a carta entra junto com a última faixa (ou a onda das faixas reveladas) ou com o flash da última palavra, sem esperar. É exceção à regra de esperar a animação em curso: esperar levaria a sequência a 400–520 ms, acima do teto de 300 ms, e a carta nasce abaixo do tabuleiro, então as duas entradas leem como um só momento.

Quando a carta entra fora da tela, ou deixa "Copiar resultado" abaixo da dobra, a página rola o mínimo para mostrar os dois (`revealResult`, em `web/src/components/Results/reveal-result.ts`): a linha de compartilhar vai para o pé da tela, ou o topo da carta vai para o topo quando os dois não cabem juntos. A rolagem é suave e vira salto (`behavior: "auto"`) com movimento reduzido. É o único ponto que rola no fim de partida, nos 10 jogos.

## Set do dia

Quando o último jogo publicado conclui o set, `DailyNext` grava o progresso e dispara uma vibração. O título do jogo entra de imediato. O título do set começa após 80 ms, o texto após 140 ms e o compartilhamento após 180 ms. Texto e compartilhamento entram com opacidade e deslocamento de 4 px durante 180 ms, com `--ease-out`. A sequência termina em 360 ms. Ao reabrir o dia, o resumo aparece estático. Com movimento reduzido, a sequência também aparece estática.

## Carga

O indicador de carga (`.loader` e o parágrafo irmão) só aparece se a espera passar de 300 ms: entra com fade de `--duration-fade` e `--ease-out`, e o spinner continua em `spin` linear. Em rede rápida o indicador fica em opacidade 0 o tempo todo e some com o tabuleiro; em espera real, fica visível depois do atraso. Com movimento reduzido, a rede global zera a duração do fade, mas o atraso de 300 ms permanece.

## Troca de tema

No clique do tema, `data-theme-switching` no `:root` desliga `transition` por um quadro (`transition: none !important` em `base.css`). Assim a troca de cores não anima; o atributo sai no próximo `requestAnimationFrame`.

## Safe area

O meta viewport inclui `viewport-fit=cover`. A barra sticky (`.game-actions`), o painel "Jogos" e o banner de consentimento somam `env(safe-area-inset-bottom, 0px)` no padding inferior, para os botões não encostarem no home indicator do iOS.

## Reveal do Adivinhe

O palpite enviado vira letra a letra, em ordem de leitura, como no Wordle: acontece uma vez por palpite, e a ordem é a leitura do resultado.

- **Só a linha recém-enviada gira.** No envio, as células da linha ganham `data-reveal` e `data-reduced-motion="fade"`, e perdem os dois quando o giro termina. O render inicial e a retomada do `localStorage` nunca recebem o marcador, então recarregar mostra as linhas salvas paradas. As classes `is-correct`, `is-present` e `is-absent` dão só a cor final, sem transição.
- **Tempos.** Cada letra gira 250 ms (`--ng-flip`). A curva `--ease-in-out` vale para a volta inteira; cada metade usa a sua parte da curva (divisão de Casteljau em t = 0,5 nos keyframes `0%` e `50%`), para o giro não parar de lado. O atraso de cada letra vem em `--ng-reveal-delay`, gravado na célula: 0, 70, 130, 180 e 220 ms para 5 letras, ou seja, intervalos que encolhem. Em outros comprimentos o intervalo segue encolhendo 10 ms por letra até o piso de 30 ms (370 ms na décima letra). Com 5 letras, a linha termina em 470 ms.
- **Cor no meio do giro.** A keyframe `name-guess-flip-color` mantém o visual de digitação (fundo, cor, borda escura e sombra) até 50% e troca com `step-start` quando a peça está de lado. Não há transição de cor partindo do início do giro. O anel de 2 px da peça digitada é borda de 1 px mais sombra interna de 1 px, porque a largura da borda é propriedade de layout e não entra na keyframe; com `forced-colors`, que descarta sombras, a peça digitada volta à borda de 2 px.
- **Teclado e resultado depois da linha.** O teclado virtual muda de cor quando todas as animações da linha terminam (`getAnimations()` e `finished`). Na jogada final, o resultado e a cor da barra também esperam a linha. Digitar o próximo palpite durante o giro continua possível, e um envio no meio do giro não reinicia a linha anterior.
- **Fim de partida.** Quando a partida termina nesta visita, o título ganha `data-feedback="result"`, o foco vai para ele e `vibrateOnSuccess()` vibra uma vez. Reabrir uma partida concluída não vibra nem anima o título. A barra não ganha `data-feedback`, para o título não animar duas vezes.
- **Movimento reduzido.** Sem giro e sem atraso: as letras da linha trocam de cor juntas num fade de `--duration-fade` (keyframe `name-guess-fade`), pelo opt-in `data-reduced-motion="fade"`. O teclado e o resultado mudam na hora.
- **Acessibilidade.** Os rótulos das células e a contagem de tentativas (`aria-live`) mudam no envio, como antes. Só o foco no título do resultado chega depois da linha, porque o título só aparece quando ela termina.

## Testes

- Vitest verifica os atributos nos componentes, a vibração por acerto e por fim, a ausência de vibração ao restaurar e as proteções do helper.
- O Playwright verifica nomes e durações das animações no navegador, botões estáticos, a retirada do flash e os atrasos do set. `e2e/modal-entrance.spec.ts` mede o primeiro quadro dos modais e do painel "Jogos" a 390 e 1440 px, e `e2e/result-card.spec.ts` confere que a carta usa `result-card-enter` em 220 ms com o título parado. Com movimento reduzido, a duração efetiva das barras e dos títulos fica abaixo de 20 ms.
- `e2e/name-guess-reveal.spec.ts` segura a linha do tempo de animações pelo CDP para checar o reveal sem tempo fixo: recarga sem animação, atrasos crescentes só na linha nova, sombra e borda de digitação até o meio do giro de cada letra, tecla colorida no fim da linha, digitação durante o giro, título com `data-feedback="result"` depois da linha e a variante de movimento reduzido.

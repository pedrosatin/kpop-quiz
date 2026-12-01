# Micro-feedback de acerto, erro e fim de partida

O Quiz, a Grade, Conexões, o Caça-palavras, a Cruzadinha e o Mapa usam o mesmo feedback por jogada nas barras de ações. Os títulos de fim de partida usam a entrada de resultado. O título do set do dia usa essa mesma entrada quando o último jogo publicado fecha o set.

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

## Hover e foco

Coloque seletores `:hover` em `@media (hover: hover) and (pointer: fine)` para que o toque não deixe o controle no estado de hover. Mantenha `:focus-visible` fora dessa condição para que o foco apareça ao navegar por teclado.

O Vitest verifica todas as folhas em `web/src/styles/`. Uma guarda aponta seletores de hover fora da condição e a outra aponta referências `var(--…)` sem definição em folha de estilo ou na lista de propriedades preenchidas em tempo de execução.

## Opt-in por atributo

A animação é **opt-in**: só anima quem define `data-feedback`. Classes de cor (`is-correct`, `is-incorrect`, `is-won`, `is-lost`) sozinhas não disparam motion.

| Momento | Como marcar | Motion |
| --- | --- | --- |
| Acerto | `data-feedback="correct"` em `.game-actions` | `@keyframes feedback-correct` no título / `.feedback-mark` (`display: inline-block` só neste seletor) |
| Erro | `data-feedback="incorrect"` em `.game-actions` | `@keyframes feedback-incorrect` |
| Fim de partida | `data-feedback="result"` no título (`.result-title` ou `.game-actions-title`) | `@keyframes feedback-result` |

O movimento aplica-se ao **texto/ícone da mensagem**, nunca ao botão. Feedback não depende só de cor: o Quiz anuncia o veredito em `aria-live` e mostra um `.feedback-mark` decorativo (✓ / ✗ / ⏱︎) ao lado do título.

## Como outro jogo adota

Na barra, derive o atributo e a cor do mesmo veredito. Nas barras que já retornam a classe de cor, `actionBarFeedback` traduz `is-correct` e `is-incorrect` para o atributo durante a partida. Cada aviso novo remonta seu texto, o que permite repetir a animação em jogadas consecutivas. No resultado, a barra pode manter a cor e o título usa `data-feedback="result"` por conta própria.

Mantenha o texto do veredito no aviso de status e os botões da barra disponíveis durante a animação. As regras e keyframes das barras e títulos ficam em `web/src/styles/components.css`.

## Letras e vibração

O Caça-palavras e Palavras conectadas marcam as células da palavra recém-aceita com `is-just-accepted` por 180 ms. A folha `word-search.css`, carregada pelos dois jogos, aplica o flash com `--ease-out`.

Quiz, Grade, Conexões, Caça-palavras, Palavras conectadas e Mapa vibram por 15 ms no acerto, quando o navegador oferece a API e a preferência de movimento reduzido está desativada. O fim da partida também vibra em vitória ou derrota se a transição ocorreu nesta visita. Restaurar o resultado salvo mantém o dispositivo em silêncio.

## Set do dia

Quando o último jogo publicado conclui o set, `DailyNext` grava o progresso e dispara uma vibração. O título do jogo entra de imediato. O título do set começa após 80 ms, o texto após 140 ms e o compartilhamento após 180 ms. Texto e compartilhamento entram com opacidade e deslocamento de 4 px durante 180 ms, com `--ease-out`. A sequência termina em 360 ms. Ao reabrir o dia, o resumo aparece estático. Com movimento reduzido, a sequência também aparece estática.

## Testes

- Vitest verifica os atributos nos componentes, a vibração por acerto e por fim, a ausência de vibração ao restaurar e as proteções do helper.
- O Playwright verifica nomes e durações das animações no navegador, botões estáticos, a retirada do flash e os atrasos do set. Com movimento reduzido, a duração efetiva das barras e dos títulos fica abaixo de 20 ms.

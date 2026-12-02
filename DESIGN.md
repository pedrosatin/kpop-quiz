# DESIGN

Regras de motion, toque e viewport do cliente web (`web/`). Cada regra traz o porquê e a origem. O padrão de feedback por jogada e por fim de partida está em `docs/feel-feedback.md`. As regras marcadas com "Check" são testadas em `web/src/styles/motion-rules.test.ts`.

## Motion

- **Só `transform` e `opacity` se movem. Largura, altura, margem e posição nunca animam; cor transiciona com `ease`.** Check: `layout-property`.
  Why: a barra de progresso do Quiz trocou `width` por `scaleX()` para sair do layout.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "só transform e opacity"; spec do polimento, ticket 02: "troca largura por transform: scaleX() ... mas sai do layout" -->
- **Nada anima em ação de teclado nem de alta frequência: digitação, setas, troca de aba, navegação entre jogos, busca da Grade, seleção por arrasto.**
  Why: o Adivinhe revela o palpite letra a letra porque isso acontece uma vez por palpite, e a digitação acontece a cada tecla; a troca de aba é navegação frequente e a busca da Grade abre nove ou mais vezes por partida.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "nada animado em ação de teclado ou de alta frequência"; kpop-quiz 2: "regra estrita para a digitação (sai o pulso a cada tecla); o reveal continua letra a letra, como no Wordle, porque acontece uma vez por palpite"; spec, ticket 02: fade das células do Caça-palavras removido por "alta frequência" -->
- **Cada elemento anima em até 300 ms, modal incluído. A soma de uma sequência passa disso só no reveal do Adivinhe e na celebração do set do dia.** Check: `duration-over-300` (o spinner `spin` fica fora).
  Why: da skill `animate`, adotada pelo operador para esta rodada: "A 180ms dropdown feels more responsive than a 400ms one". Além disso, uma animação em elemento clicável atrasa o clique do Playwright, que espera o elemento parar.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "UI abaixo de 300 ms, modal e drawer até 300 ms"; spec, Testing Decisions (Playwright); spec, tickets 03 e 05 (reveal de cerca de 500 ms e set do dia de até 400 ms, por serem "o momento mais raro do dia" e uma vez por palpite); porquê da skill animate -->
- **`ease-out` forte (`--ease-out`) em entrada e saída; `--ease-in-out` (`cubic-bezier(0.77, 0, 0.175, 1)`) em movimento na tela; `ease` em cor. `ease-in` nunca.** Check: `ease-in`.
  Why: da skill `animate`, adotada pelo operador para esta rodada: "It starts slow, delaying the exact moment the user is watching."
  <!-- 2026-12-01: DECISOES.md, regras comuns: "ease-out em entrada e saída"; spec, regras comuns: "nunca ease-in"; porquê da skill animate -->
- **Entradas partem de `opacity: 0` e `scale(0.96)` a `scale(0.97)`. `scale(0)` nunca.** Check: `scale-zero`.
  Why: da skill `animate`, adotada pelo operador para esta rodada: "Nothing in the real world appears from nothing."
  <!-- 2026-12-01: DECISOES.md, regras comuns: "nunca scale(0)"; spec, regras comuns: "entradas partem de 0,96 a 0,97 com opacidade 0"; porquê da skill animate -->
- **`transition` lista as propriedades. `transition: all` nunca.** Check: `transition-all`.
  Why: da skill `animation-performance`, adotada pelo operador para esta rodada: "`all` animates whatever changes next, including layout properties nobody intended to animate."
  <!-- 2026-12-01: regra e porquê da skill animation-performance ("Never `transition: all`"), que o operador mandou aplicar em 2026-11-30; ticket 09 do polimento, exemplo de check "`transition: all`" -->
- **Nenhuma animação infinita em elemento persistente. O spinner de carga (`spin`) é a única exceção.** Check: `infinite-loop`.
  Why: o loop infinito repinta o elemento a cada quadro (o pulso de `box-shadow` da âncora do Caça-palavras); o spinner fica porque indica carga.
  <!-- 2026-12-01: spec, ticket 02: "gate: loop infinito em elemento persistente; também é repintura de box-shadow" e "O spinner fica, porque indica carga" -->
- **Movimento reduzido: a rede global de `base.css` reduz `animation` e `transition` a 0,01 ms. O elemento que anima só opacidade ou cor opta por um fade de `--duration-fade` com `data-reduced-motion="fade"`. Todo `element.animate` consulta `prefersReducedMotion()` antes.**
  Why: as skills pedem "menos e mais suave, não zero", e sem o opt-in a rede global apagaria o fade de cor do Adivinhe e o de opacidade de Conexões; a WAAPI ignora a rede de CSS.
  <!-- 2026-12-01: spec, ticket 01, "Movimento reduzido" e "Checagem em JS"; rede global documentada em docs/feel-feedback.md -->
- **Motion só com CSS e Web Animations API. Nenhuma biblioteca de motion, gesto ou foco.**
  Why: peso no bundle estático e superfície de CSP (ADR 048); a lista de bibliotecas da skill `pick-ui-library` é de React e exigiria `preact/compat` em cada ilha.
  <!-- 2026-11-22: ADR 048, alternativas rejeitadas: "bibliotecas terceiras de foco/gesture"; 2026-12-01: spec do polimento, regras comuns: "Nenhuma dependência nova"; docs/feel-feedback.md: "Não introduza dependência de motion (Rive etc.) sem aprovação" -->
- **Sequências escalonadas usam intervalos que encolhem, nunca uniformes: Adivinhe 0, 70, 130, 180 e 220 ms; Conexões 0, 50, 90 e 120 ms.**
  Why: da skill `choreograph`: "Equal gaps read as mechanical." Ela pede 30 a 80 ms entre itens em UI de produto.
  <!-- 2026-12-02: resposta do operador por Q&A ao item G4 (item 9 da #572): escrever citando a skill choreograph -->
- **Modais entram de `opacity: 0` e `scale(0.96)` em `--duration-ui`, com origem no centro, e saem sem animação. A regra é de cada componente, não uma regra geral de saída.**
  Why: quem fecha já decidiu.
  <!-- 2026-12-02: resposta do operador por Q&A ao item G5 (item 8 da #572): "quem fecha já decidiu"; regra por componente; texto da #569 -->
- **O Adivinhe só gira a linha recém-enviada, nunca as linhas que voltam ao recarregar.**
  Why: o giro é o resultado daquela jogada, e repeti-lo ao recarregar mostra de novo um resultado antigo.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K3 da #572: "o giro é o resultado daquela jogada, e repeti-lo ao recarregar mostra de novo um resultado antigo" -->
- **No Adivinhe, a cor da peça muda no meio do giro, não antes.**
  Why: a 50% a peça está de lado, e a cor nova só aparece quando ela vira.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K4 da #572: "a 50% a peça está de lado, e a cor nova só aparece quando ela vira" -->
- **Em todo jogo, o efeito que repete o resultado de uma animação em curso espera ela terminar: teclado colorido, título do resultado, vibração do fim.**
  <!-- 2026-12-02: resposta do operador por Q&A ao item K5 da #572: regra de classe, para todos os jogos; spec do polimento, ticket 03: "causa e efeito" -->
- **A celebração do set do dia é modesta, sem confete.**
  Why: o resultado e o compartilhamento já dão o retorno.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K11 da #572: "o resultado e o compartilhamento já dão o retorno"; DECISOES.md, kpop-quiz: "modesta" -->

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

- **`100dvh` no lugar de `100vh`. O `100vh` só vale como fallback logo antes da mesma declaração em `100dvh`.** Check: `viewport-height`.
  Why: a barra de endereço do iOS muda a altura de `100vh`.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K7 da #572: regra e check; DECISOES.md: 100dvh no lugar de 100vh -->
- **O viewport nunca leva `maximum-scale` nem `user-scalable=no`.**
  Why: não travar o zoom de quem precisa.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K12 da #572: "não travar o zoom de quem precisa" -->

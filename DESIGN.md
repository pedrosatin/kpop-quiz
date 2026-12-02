# DESIGN

Regras de motion, toque e viewport do cliente web (`web/`). Cada regra traz o porquê e a origem. O padrão de feedback por jogada e por fim de partida está em `docs/feel-feedback.md`. As regras marcadas com "Check" são testadas em `web/src/styles/motion-rules.test.ts`.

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

- **`100dvh` no lugar de `100vh`. O `100vh` só vale como fallback logo antes da mesma declaração em `100dvh`.** Check: `viewport-height`.
  Why: a barra de endereço do iOS muda a altura de `100vh`.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K7 da #572: regra e check; DECISOES.md: 100dvh no lugar de 100vh -->
- **O viewport nunca leva `maximum-scale` nem `user-scalable=no`.**
  Why: não travar o zoom de quem precisa.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K12 da #572: "não travar o zoom de quem precisa" -->

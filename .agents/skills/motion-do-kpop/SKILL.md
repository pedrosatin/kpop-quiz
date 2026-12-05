---
name: motion-do-kpop
description: Motion rules of the kpop-quiz web client (what may move, durations, curves, sequences, reduced motion, haptics), each with its why and source. Use before creating or changing any animation, transition, keyframe, element.animate call or vibration in web/.
---

# Motion do kpop-quiz

Regras de motion do cliente web (`web/`), com o porquê e a origem de cada uma. Elas saíram do `DESIGN.md` quando a seção passou de 40 linhas; interação, toque e viewport continuam lá. As marcadas com "Check" são testadas em `web/src/styles/motion-rules.test.ts`, e o padrão de feedback por jogada está em `docs/feel-feedback.md`.

- **Só `transform` e `opacity` se movem. Largura, altura, margem e posição nunca animam; cor transiciona com `ease`.** Check: `layout-property`.
  Why: a barra de progresso do Quiz trocou `width` por `scaleX()` para sair do layout.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "só transform e opacity"; spec do polimento, ticket 02: "troca largura por transform: scaleX() ... mas sai do layout" -->
- **Nada anima em ação de teclado nem de alta frequência: digitação, setas, troca de aba, navegação entre jogos, busca da Grade, seleção por arrasto.**
  Why: o Adivinhe revela o palpite letra a letra porque isso acontece uma vez por palpite, e a digitação acontece a cada tecla; a troca de aba é navegação frequente e a busca da Grade abre nove ou mais vezes por partida.
  <!-- 2026-12-01: DECISOES.md, regras comuns: "nada animado em ação de teclado ou de alta frequência"; kpop-quiz 2: "regra estrita para a digitação (sai o pulso a cada tecla); o reveal continua letra a letra, como no Wordle, porque acontece uma vez por palpite"; spec, ticket 02: fade das células do Caça-palavras removido por "alta frequência" -->
- **Exceção: começar uma partida do Quiz não é navegação entre jogos. Ao tocar "Jogar", a pergunta 1 entra uma vez (fade do tabuleiro e `scale(0.96)` só no cabeçalho, `--duration-ui`), só quando a partida começa nesta visita; retomada, recarga, "jogar de novo" e as perguntas 2 a 10 não animam.**
  Why: o hub some e a pergunta aparece no mesmo quadro; a entrada tira o corte seco de um momento que acontece uma vez por dia, e repetir a cada pergunta seria alta frequência.
  <!-- 2026-12-05: auditoria de oportunidades pós-redesign (AO-02, R-05); decisão 4 do operador no spec do polimento: "começar uma partida (uma vez, só na pergunta 1, só quando começa nesta visita) não é navegação entre jogos" -->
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
- **O painel "Jogos" do cabeçalho anima a entrada, como os modais, mas parte da borda onde fica preso. No celular é uma folha presa embaixo e sobe de `translateY(1rem)` com opacidade; no desktop é um popover que cresce de `scale(0.96)` a partir do botão "Jogos". Os dois usam `--duration-ui` e `--ease-out`, e fechar esconde o painel na hora.**
  Why: o painel abre por um toque deliberado no botão, poucas vezes por dia; a troca de jogo acontece depois, ao escolher um link, e essa não anima. A busca da Grade, que abre nove ou mais vezes por partida, continua sem animação. A folha sobe da borda em vez de encolher nas laterais, e o popover cresce de onde o jogador tocou.
  <!-- 2026-12-05: auditoria de motion pós-redesign (MO-03, MO-04); spec do polimento, decisões técnicas: "no celular o painel 'Jogos' é uma folha presa embaixo; entra por translateY curto (cerca de 16 px) com opacidade, não por scale. No desktop, popover que cresce do botão 'Jogos'" -->
- **O Adivinhe só gira a linha recém-enviada, nunca as linhas que voltam ao recarregar.**
  Why: o giro é o resultado daquela jogada, e repeti-lo ao recarregar mostra de novo um resultado antigo.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K3 da #572: "o giro é o resultado daquela jogada, e repeti-lo ao recarregar mostra de novo um resultado antigo" -->
- **No Adivinhe, a cor da peça muda no meio do giro, não antes.**
  Why: a 50% a peça está de lado, e a cor nova só aparece quando ela vira.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K4 da #572: "a 50% a peça está de lado, e a cor nova só aparece quando ela vira" -->
- **Em todo jogo, o efeito que repete o resultado de uma animação em curso espera ela terminar: teclado colorido, título do resultado, vibração do fim.**
  <!-- 2026-12-02: resposta do operador por Q&A ao item K5 da #572: regra de classe, para todos os jogos; spec do polimento, ticket 03: "causa e efeito" -->
- **Em Conexões, no Caça-palavras e em Palavras conectadas, a carta de resultado entra junto com a última faixa ou com o flash da última palavra, sem esperar.**
  Why: esperar levaria a sequência a 400–520 ms, acima do teto de 300 ms; a carta nasce abaixo do tabuleiro, e as duas entradas leem como um só momento.
  <!-- 2026-12-05: auditoria de motion pós-redesign (MO-07); decisão do operador: opção A -->
- **A celebração do set do dia é modesta, sem confete.**
  Why: o resultado e o compartilhamento já dão o retorno.
  <!-- 2026-12-02: resposta do operador por Q&A ao item K11 da #572: "o resultado e o compartilhamento já dão o retorno"; DECISOES.md, kpop-quiz: "modesta" -->

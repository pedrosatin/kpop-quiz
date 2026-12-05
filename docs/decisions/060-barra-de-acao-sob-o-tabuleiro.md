# ADR 060. Uma casca para os dez jogos: barra de ação sob o tabuleiro

## Status

Aceita em 2026-12-05.

## Contexto

Depois do redesign Photocard (ADR 058), cada jogo punha a ação principal e a carta de fim num lugar diferente. A 1440 px, Grade, Conexões, Adivinhe e Cruzadinha usavam uma coluna lateral com a barra no alto, à direita do tabuleiro. Caça-palavras, Palavras conectadas, Mapa e Linha do Tempo tinham a barra no rodapé, e o Código não tinha barra nenhuma. A carta aparecia em quatro posições x diferentes (317, 569, 872 e 908 px), e "Copiar resultado" media de 290 a 960 px. No celular, o primário era a 3ª célula de uma grade 2x2 nas Conexões, ficava à direita do select no Mapa e trocava de lado no Quiz depois de responder. O Código era o único jogo sem "Desistir" e mostrava a carta dentro de um painel próprio. A auditoria de consistência de 2026-12-05 (CO-03 a CO-06, CO-09, CO-10, CO-13, CO-15 e CO-21) registrou esses casos. O operador decidiu por Q&A que a barra fica embaixo do tabuleiro nos dez jogos e que o Código entra na casca comum.

## Decisão

1. **Barra sob o tabuleiro em toda largura.** `.game-actions` vem depois do tabuleiro e da coluna lateral, no DOM e na tela. Ela fica sticky durante a partida e estática e neutra com a carta (regra de 2026-12-05, ticket 01). A partir de 60rem, um `.game-layout` com `.game-layout-side` vira grade de duas colunas, e a barra ocupa a linha inteira embaixo delas (`grid-column: 1 / -1`). Sem coluna lateral, o layout fica em uma coluna.
2. **Coluna lateral só para status e informação:** o aviso de correção da Grade, o HUD e as opções do Adivinhe, as pistas da Cruzadinha. As Conexões e a Grade sem correção ficam sem coluna lateral. No Adivinhe, a carta ocupa a linha inteira sob o teclado.
3. **Carta no mesmo lugar.** A carta fica centralizada na largura do jogo, com 18,5rem, e a partir de 48rem `EndActions` tem no máximo 24rem, centralizada. O fim do Quiz deixa de pôr os botões ao lado da carta.
4. **Ordem da barra no celular (até 30rem).** O primário vem primeiro e ocupa a largura toda, os secundários dividem a linha seguinte e o terciário não estica. A ordem é a do DOM, nunca `order` no CSS (WCAG 2.4.3), e os grupos de botões usam `.game-actions-buttons`. No Quiz, "Próxima pergunta" ocupa o lugar de "Responder", e "Ver fonte" vem depois. Exceção: em Palavras conectadas os três botões ficam numa linha, com "Confirmar" primeiro e crescendo e "Limpar" e "Desistir" na própria largura (decisão de 2026-12-05, ticket 02 do polimento).
5. **O Código na casca.** "Enviar palpite" vai para a barra: é sempre `btn-primary`, fica desabilitado até as quatro posições estarem preenchidas e se liga ao formulário pelo atributo `form`. "Desistir" usa o `ConfirmDialog` dos outros jogos. A desistência grava `gave_up: true` no save, conta como derrota nas estatísticas, manda `give_up` no analytics e sai no share como "Código não descoberto: desisti.". A carta perde o painel próprio, o foco vai para `#code-result-title`, as fontes ficam atrás de "Ver fonte" e "Histórico de palpites" só aparece a partir do primeiro palpite.
6. **Fonte recolhida no fim dos dez jogos.** A Grade e o Mapa deixam de abrir a fonte sozinhos depois da desistência.
7. **Linha do Tempo e Stray Kids na casca.** A Linha do Tempo entra num `.game-card--wide`, sem a tipografia própria no título, no primário e na revisão. A página do Stray Kids passa a usar `--game-max-wide`, e suas barras continuam estáticas (`DESIGN.md`).

## Alternativas consideradas

- **Manter a coluna lateral e pôr a barra no rodapé só dos outros jogos:** mantém dois padrões e a carta em duas posições.
- **Mudar a ordem visual com `order` no CSS:** a ordem de tabulação deixaria de seguir a tela (WCAG 2.4.3).
- **Deixar o Código sem saída antecipada:** era o único dos dez sem "Desistir".

## Consequências

- No desktop, as barras de Grade, Conexões e Cruzadinha passam a ficar presas ao pé da tela durante a partida, e o tabuleiro dessas três ganha a largura que era da coluna lateral, ou parte dela.
- A barra das Conexões e do Mapa ganha uma linha no celular (o primário sozinho). O ticket 02 do polimento mediu as reservas de altura que dependem da barra: `--cx-actions` é 13,65625rem até 30rem e 11,40625rem a partir dele, `--grid-below` é 6,0625rem e `--ws-actions` de Palavras conectadas até 420 px é 9,96875rem.
- No desktop, a carta fica abaixo do tabuleiro em todos os jogos. Quando ela nasce fora da tela, `revealResult` rola até ela.
- Em Palavras conectadas, com o primário sozinho numa linha, o tabuleiro caía de 304 para 254 px a 390x844 (letras de 32 para 26 px). A barra desse jogo voltou a uma linha (item 4), e o tabuleiro tem 300 px a 390x844. Abaixo de 360 px os três botões não cabem lado a lado e a barra quebra.
- O save do Código ganha `gave_up: true`. Se esta mudança for revertida, a versão anterior lê um save com desistência como partida não terminada, já contada nas estatísticas, e mostra o aviso de tabuleiro atualizado, que não é verdade.
- `e2e/game-shell.spec.ts` confere a regra nos dez jogos, e `src/tests/game-layout.test.ts` falha se uma folha de estilo puser a barra de volta na coluna lateral.

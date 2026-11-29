# ADR 056. Relevância do conteúdo diário

## Status

Aprovado em 2026-11-29 pelo conselho de auditoria (A7 4–0, B3.1 4–0, B3.2 4–0, B3.3 empate 2–2 com desempate do coordenador). Complementa a [ADR 014](014-pageview-relevance.md) (sinal de pageviews) e a regra medida no playtest de 11/11 (`prod-playtest/05`) para a Grade. As fatias de Conexões (selos japoneses) e Cruzadinha (mínimo de 4 palavras) saem em PRs seguintes; esta ADR já as registra.

## Contexto

No playtest de 11/11/2026, fãs desde 2015 encontraram conteúdo factualmente correto e obscuro: alvo SIMYEONG (BVNDIT) no Adivinhe, TinTin Five e Baechigi na Linha do Tempo, selos japoneses no Conexões, Cruzadinha com 3 palavras, Código com AHOF/Roo'ra/Tuide/Big Ocean, Strands com C-REAL/HINAPIA/TRCNG, e Grade com casas de resposta única sem grupo reconhecível.

A ADR 014 já define o sinal (percentil de pageviews da Wikipédia em inglês, 0–10 000) e o corte de relevância alta do modo assistido (`ASSISTED_MIN_SCORE = 6 667`, terço superior). O relatório do ticket 05 mostrou que exigir ≥ 1 resposta com nota ≥ 6 667 por casa na Grade, com volta ao comportamento atual quando nenhum tabuleiro passa, publica as 30 datas e reduz casas de resposta única.

## Decisão

### 1. Piso de relevância por pageviews (B3.1 / A7)

Os geradores diários usam o score da ADR 014 gravado em `group_relevance_scores`.

| Jogo | Piso | O que precisa passar |
|---|---|---|
| Adivinhe (`name_guess`) | quartil superior (`DAILY_TARGET_MIN_SCORE = 7 500`) | o alvo; pessoa usa o maior score dos grupos documentados dela |
| Código (`code_groups`) | 7 500 | cada um dos 6 símbolos |
| Strands | 7 500 | tema de elenco: o grupo; tema de década: subconjunto viável para fechar o grid só com palavras de score ≥ piso (sem recuar em silêncio para o pool completo) |
| Grade | relevância alta (`ASSISTED_MIN_SCORE = 6 667`) | ≥ 1 resposta por casa com score ≥ 6 667 |
| Linha do Tempo | 7 500 | cada um dos 5 eventos (grupo, pessoa pelo maior score de seus grupos, ou lançamento pelo maior score de seus intérpretes) |
| Caça-palavras | 7 500 | tema de elenco: o grupo-alvo; outros temas: ≥ 3 candidatos com score ≥ piso |

O Quiz diário permanece no modo `standard` da ADR 014 (sem filtro de relevância). Os modos assistido e expert já aplicam os terços 6 667 / 3 333.

**Fallback.** Se o piso deixar o gerador sem candidato publicável, ele volta ao comportamento anterior à regra e registra o evento em log (`relevance floor fallback: …`). A publicação do dia nunca falha só por causa do piso. Sem snapshot completo de relevância na base, o piso não se aplica (equivalente ao comportamento atual, sem log de fallback).

Não há modo “só grupos grandes” opcional no cliente.

### 2. Conexões sem selos japoneses (B3.2)

Categorias de gravadora ou agência no Conexões admitem só empresas coreanas de origem. Selos de distribuição japoneses (Avex Trax, Universal Music Group e semelhantes) saem. Implementação na PR 2.

### 3. Cruzadinha com mínimo de 4 palavras (B3.3)

A Cruzadinha diária exige pelo menos 4 palavras (preferindo 5 ou mais quando o gerador conseguir). Com menos de 4, o dia omite o jogo de forma graciosa (`daily-set.json`, ADR 051) e a sequência diária não é punida (coerente com o dia perdoado da ADR 054). Implementação na PR 3.

## Sinal

O único sinal é o `relevance_score` da ADR 014 (percentil tie-aware de pageviews EN, algoritmo `group-relevance-pageview-percentiles-v1`). Não se misturam inscritos do YouTube, buscas do Google nem cortes absolutos de visualizações.

## Efeito esperado em cobertura

Medição em cópia da base, 30 datas consecutivas, sem gravar em `data/` nem `web/public/data/`:

- Dias publicados por gerador continuam iguais ou quase iguais ao comportamento atual; o fallback cobre as datas em que o piso esvazia o pool.
- Na Grade, casas sem resposta de relevância alta caem (meta: 0 quando há tabuleiro elegível); casas de resposta única tendem a cair, com menos variedade de tabuleiros (o relatório do ticket 05 mediu 3 tabuleiros em rodízio na regra ≥ 1 alta / casa).
- Adivinhe, Código, Strands, Linha do Tempo e Caça-palavras deixam de escolher alvos abaixo de 7 500 quando existe alternativa elegível.

## Alternativas consideradas

- **Modo “só grupos grandes” no cliente:** rejeitada (A7 opção b). Mistura de dificuldade no mesmo dia e superfície a mais; o piso no gerador resolve o playtest sem UI nova.
- **Mínimo de 2 respostas por casa na Grade:** no catálogo medido, 0/30 datas publicavam; rejeitado em favor de ≥ 1 resposta de relevância alta com fallback.
- **Cruzadinha com mínimo de 5:** empate 2–2; o coordenador escolheu 4 para não omitir o dia com frequência que quebre o hábito.

## Consequências

- Geradores passam a ler `load_latest_relevance_scores`. O cron precisa gravar pageviews e scores (já previsto na ADR 014); sem isso o piso fica inerte.
- Artefatos e schemas publicados não mudam: só a escolha do alvo/tabuleiro.
- Conexões e Cruzadinha ficam documentadas aqui e saem em PRs seguintes, para a medição de 30 datas do piso não misturar com essas mudanças.

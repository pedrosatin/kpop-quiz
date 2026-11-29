# ADR 026: catálogo estático de perguntas para novas partidas

## Status

Aceita

## Data

2026-10-28

A decisão de produto foi aceita pelo operador em 25/10/2026, após o playtest de produção, com o rascunho "ADR 025 sobre catálogo publicado, replay e retomada do Quiz". Esse número passou a ser da [ADR 025](025-manifesto-v3-pistas-relacionadas.md) (manifesto v3), publicada antes. Este registro leva o texto adiante com o número 026 e o contrato implementado na fatia Q02. A fatia Q03 (replay) consome o catálogo no Quiz geral; a retomada (Q04) está descrita na seção abaixo.

## Contexto

As ADRs 005 e 007 definem geração factual offline, sessões de dez perguntas e publicação com manifesto, identidades e hashes. O carregador consome sessões fechadas. Repetir a mesma sessão no Quiz geral não oferece a nova seleção desejada pelo jogador, e `create_session` já escolhe dez perguntas de um conjunto elegível maior que o publicado.

Fatos que moldam o contrato, verificados no código e nos artefatos:

- Hoje o jogador alcança 60 perguntas distintas por idioma e modo: seis sessões do manifesto v2 (base, diário e quatro décadas), cada uma com dez. O diretório guarda 926 arquivos de sessão acumulados, mas só os do manifesto são lidos.
- Clientes publicados validam o manifesto v2 e o v3 com conjunto exato de chaves (`dataset_version`, `schema_version`, `sessions`) e rejeitam qualquer chave a mais. A ADR 025 já registrou que um formato novo precisa de manifesto novo.
- `dataset_version` muda a cada geração diária, porque a base é reconstruída da Wikipedia e do Wikidata na CI. O diretório de dados é versionado e o cron publica por pull request.
- O banco local de desenvolvimento não é o de produção. Ele gera 3.393 perguntas lógicas (20.358 variantes), cada idioma e modo com cerca de 6,4 MB em JSON canônico, 1,66 MB comprimido.

## Decisão

Publicar um catálogo estático validado de perguntas elegíveis, versionado por conteúdo e referenciado por um manifesto com integridade verificável. O navegador monta, na fatia seguinte, uma seleção de dez perguntas com `semantic_id` distintos, restrita ao idioma, ao modo e aos filtros escolhidos. Nenhuma pergunta, pista ou evidência é coletada ou gerada durante a partida.

### Contrato

**Manifesto próprio.** `catalog-manifest-v1.json` (`kpop-quiz-catalog-manifest-v1`), separado de `manifest-v2.json` e `manifest-v3.json`. Nenhum cliente publicado o pede, e as sessões e os dois manifestos de sessão mantêm forma e bytes. Campos: `schema_version`, `catalog_version`, `dataset_version`, `reference_date` e `shards`.

**Um shard por idioma e modo.** São seis: `catalog.<idioma>.<modo>.<sha256>.json` (`kpop-quiz-catalog-v1`). O manifesto lista os seis, sem catálogo parcial. Cada entrada traz `path`, `sha256`, `questions` e a contagem elegível de cada pool.

**Perguntas como a sessão as carrega.** Cada pergunta é o objeto do dataset, com `id`, `semantic_id`, opções, evidências e pistas, validado pelo mesmo `validate_question`. Os IDs são os das sessões publicadas, então histórico de resultados e partidas salvas continuam compatíveis. O catálogo guarda as opções na ordem do dataset; uma sessão as embaralha com a própria semente, e a seleção de Q03 deve fazer o mesmo.

**Elegibilidade por filtro.** `pools` lista, em índices crescentes de `questions`, o que cada filtro permite: `all`, `decade.1990`, `decade.2000`, `decade.2010` e `decade.2020`. A publicação calcula os pools com `eligible_questions`, a função que `create_session` usa, incluindo o limiar de relevância de grupo do modo. Filtros de tema e de grupo existem no gerador, mas não na interface, e ficam fora do contrato até serem usados.

**Versão por conteúdo.** O nome do shard carrega o hash dos bytes. `catalog_version` é o SHA-256 de linhas simples: o identificador do manifesto, o `dataset_version` e `<chave>:<sha256>` de cada shard em ordem. O cliente o recalcula sem escritor de JSON canônico. Qualquer mudança de pergunta, evidência, pista ou pool muda a versão.

**Pistas relacionadas.** O catálogo sai do mesmo dataset que as sessões do manifesto v3: com `--related-clues` leva as pistas relacionadas, sem a opção não leva. Ligar ou desligar a variável muda `catalog_version`, nunca o `dataset_version`.

**Classificação do pool.** Mais de dez perguntas: `ok`. Exatamente dez: `repeats` (avisar que a partida repete o conjunto). Menos de dez: `unavailable`. O manifesto traz as contagens, então a interface sabe a classificação sem baixar o shard.

### Validação em três pontos

- **Publicador.** Valida dataset, cada pergunta, cada shard e o manifesto antes de gravar. Grava os shards, depois o manifesto, depois apaga a geração anterior. Uma falha antes do manifesto deixa o catálogo anterior inteiro.
- **Verificação.** `web_publish --verify` relê tudo: hash de cada shard contra o manifesto, schema, identidade, idioma, modo, versão e pools, e compara o manifesto recalculado byte a byte. Quando catálogo e sessões vêm do mesmo `dataset_version`, toda pergunta de sessão precisa estar no pool correspondente e igual à do catálogo, exceto as pistas e a ordem das opções. `--require-catalog` torna a presença obrigatória.
- **Consumidor.** `catalog-loader.ts` confere o manifesto, o hash dos bytes antes do parse, o schema, o idioma e o modo pedidos, a versão do dataset, a data de referência, a unicidade de IDs, a ordem, os pools e a contagem declarada. Só então devolve o catálogo. Qualquer divergência: erro `invalid` com o motivo; não há fallback para conteúdo não validado nem para outro manifesto. **Ausente (decisão do operador em 28/10/2026):** o carregador ainda sinaliza `missing`, e o Quiz geral cai nas sessões publicadas legadas **com aviso visível de repetição** na interface (carga inicial e “Jogar novamente” simétricos; revisto em 12/11/2026, ver a nota no fim de "Replay no Quiz geral"). Catálogo corrompido/inválido permanece erro fechado. O diário não lê o catálogo.

### Publicação no build do Pages, fora do Git

O job de build de produção do Cloudflare Pages (`.github/workflows/pages.yml`) restaura o cache `data/kpop.db` escrito pelo cron diário, gera o catálogo com `web_publish --catalog-only` (offline, sem Wikipedia/Wikidata) e o inclui só em `dist/` no deploy. Pull requests pulam a geração. Em produção, base ausente ou com schema incompatível falha o build de forma explícita, sem publicar catálogo parcial. Os shards entram em `.gitignore` e nunca no histórico da `master`.

`daily_puzzles_cli --catalog` / a variável `QUIZ_CATALOG` no cron continuam no código por compatibilidade, mas ficam desligadas: ligá-las voltaria a commitar cerca de 40 MB por dia. Com a opção desligada no cron, um catálogo deixado por execução anterior é retirado do diretório versionado. O catálogo vive só no diretório principal do deploy, nunca em `next/`, e segue o banco do cache restaurado, não o dia: um dia mantido ou promovido de `next/` conserva as sessões, enquanto o catálogo não guarda histórico. Mantém-se uma geração por deploy; os shards substituídos saem na publicação do `dist/`.

Com `QUIZ_RELATED_CLUES=true`, o build do Pages passa `--related-clues` ao gerar o catálogo, alinhado às sessões enriquecidas do cron.

### Replay no Quiz geral (Q03)

O Quiz geral (`history` e filtros de década) monta a partida a partir do catálogo quando `catalog-manifest-v1.json` está publicado: dez `semantic_id` distintos, restritos ao idioma, modo e filtros escolhidos, com opções embaralhadas pela mesma regra de `create_session`. O replay evita o conjunto semanticamente igual ao imediatamente anterior quando existe outra combinação; só mudar a ordem não conta. Com exatamente dez elegíveis, a interface avisa que a partida repetirá o conjunto; com menos de dez, informa indisponibilidade sem duplicatas nem troca de filtro. O diário continua na sessão publicada do dia e não lê o catálogo. A identidade da partida de catálogo inclui `catalog_version`, configuração e ids das perguntas selecionadas, para estatísticas idempotentes na mesma seleção e distintas entre seleções. Catálogo ausente no Quiz geral volta às sessões publicadas legadas **com aviso de repetição na UI** (decisão do operador em 28/10/2026; vale na carga e no restart). Catálogo corrompido é erro fechado, sem fallback para conteúdo não validado. A partida montada do catálogo inclui `catalog_version` de forma aditiva na sessão em memória (e no envelope de progresso de Q04), sem alterar o schema publicado das sessões legadas. A implementação vive em `web/src/data/catalog-session.ts` e no carregamento do `Quiz`.

**Nota de 12/11/2026.** Os dois avisos de repetição saem da tela de montagem e aparecem só no resultado do Quiz geral, ao lado de "Jogar novamente". Valem para o catálogo ausente e para o filtro com exatamente dez perguntas. A simetria entre a carga e o restart deixa de valer. Na montagem, o aviso falava de um botão que ainda não estava na tela, e a visita sem tema passou a abrir o Quiz do dia, que não oferece "Jogar novamente". O aviso fica junto da ação cujo efeito descreve, e o resultado do Quiz do dia não o mostra. Continua valendo a decisão de 28/10/2026. Sem catálogo, o Quiz geral usa as sessões publicadas e avisa que "Jogar novamente" repete as perguntas.

A retomada (Q04) persiste a partida em `localStorage` com schema `kpop-quiz-progress-v1`, em **um slot por configuração** (`locale|playMode|theme|decades`, chave `kpop-quiz-progress:<fnv1a64>`). A chave legada única `kpop-quiz-progress` é adotada no slot da config atual quando compatível e então removida; se for de outra config, a UI avisa incompatibilidade e **não apaga** o legado nem os demais slots. Abrir outra config sem save próprio mostra setup limpo sem destruir partidas alheias; sobrescrita ocorre só no slot da própria config, quando o jogador inicia ou continua. Cada slot guarda identidade (`session_id`, `dataset_version`, `session_source`, `catalog_version` quando houver), sequência, questão ativa, seleção pendente, histórico, pistas, prazo absoluto e conclusão. O save é validado contra o artefato/sessão antes de restaurar; inválido ou incompatível gera aviso e a página segue utilizável. O orçamento típico do `localStorage` é ~5 MiB por origem; cada slot embute a sessão completa, e `setItem` com falha devolve `unavailable` com aviso explícito, sem tocar nos outros slots. O cronômetro usa o prazo original; ao expirar na volta, a regra normal aplica-se uma vez. Confirmação de desistência aberta não é persistida como autorização. Recarga da conclusão restaura o resultado (com “Jogar novamente”) e não duplica estatísticas; recusa de analytics não impede a persistência.

**Nota de 12/11/2026.** O slot do Quiz do dia guarda a rodada de uma data. A sessão diária muda de `session_id` todo dia, então um save de outra data é apagado sem aviso, e a montagem mostra o desafio do dia como numa primeira visita. O aviso de incompatibilidade fica para saves da mesma data que não batem com a sessão publicada.

## Alternativas consideradas

- **Acrescentar o catálogo a `manifest-v3.json`.** O cliente atual valida o v3 com chaves exatas, rejeitaria o manifesto e voltaria ao v2, perdendo as pistas relacionadas.
- **Manifesto v4 com sessões e catálogo.** Repete a lista de sessões e obriga cada manifesto novo a carregar o anterior. O catálogo não é uma sessão e não precisa ser lido junto com elas.
- **Repetir uma sessão fixa com aviso.** Não atende ao replay com nova seleção escolhido pelo operador.
- **Publicar várias sessões prontas.** Limita a variedade às combinações antecipadas.
- **Buscar ou gerar perguntas por backend durante a partida.** Acrescenta dependência operacional e perde a proveniência fixa.
- **Catálogo único com os seis idiomas e modos.** Cerca de 37 MB para um jogador que usa um deles. O shard por idioma e modo baixa 1,66 MB comprimido.
- **Compactar pelo fato comum entre modos e idiomas.** Reduziria o tamanho, mas exige reconstruir a pergunta no cliente e reescrever a validação que já cobre o objeto publicado. Fica como evolução se o custo de transferência pesar.
- **Reter várias gerações de shards, como nas sessões.** Cada geração acrescentaria cerca de 37 MB ao diretório versionado.

## Consequências

- O build de produção do Pages acrescenta cerca de 40 MB (cerca de 10 MB comprimidos) ao `dist/` e cerca de 1 a 1,6 min ao job, sem crescer o histórico do Git. O maior shard fica perto de 6,8 MB, abaixo do limite de 25 MiB por arquivo do Cloudflare Pages. O cron diário não publica o catálogo.
- Um deploy de produção sem o cache `data/kpop.db` do cron falha antes do build; pull requests não geram catálogo e não dependem desse cache.
- Um cliente com o manifesto do catálogo em memória que peça um shard depois de nova publicação recebe `missing` e resolve recarregando. Só existe uma geração por deploy.
- Dez perguntas continuam sendo o tamanho da rodada. Fontes, critérios de elegibilidade e correção factual das ADRs anteriores permanecem obrigatórios.
- A cobertura por pool é relatada a cada publicação (`web_publish` e `daily_puzzles_cli`) e quantidade insuficiente não autoriza completar a sessão com duplicatas ou filtros diferentes.
- Q03 consome `loadQuizCatalog`, `eligibleQuestions`, `replayStatus` e `selectCatalogRound`. Q04 persiste e restaura a partida localmente por config (`web/src/components/Quiz/storage.ts`), rejeitando saves cuja `catalog_version` ou identidade não coincidem com o artefato atual, e isola slots entre locale/modo/tema/décadas.

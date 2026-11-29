# Gerador de Cruzadinha diária

`crossword-daily-v1` é independente de `crossword-pilot-v1`. O gerador não chama
rede nem migra banco. O runner diário o chama para publicar
`crossword.daily.json` e o registro `crossword-publication.<data>.json`
(seed `kpop-crossword-daily`); a política de falha e o histórico durável estão
em [Cruzadinha](crossword-game.md). Regras na
[ADR 024](decisions/024-cruzadinha-diaria-e-unicidade.md). A Cruzadinha diária
exige pelo menos 4 palavras (preferindo 5 quando o gerador consegue); abaixo
disso o dia sai `status: omitted`, não bloqueia o conjunto do dia
(`daily-set.json`, ADR 051), e um dia isolado de omissão fica coberto pelo dia
perdoado da sequência (ADR 054) — dois dias omitidos seguidos ou uma omissão
após o perdão já usado ainda reiniciam a sequência individual do jogo. A CLI
abaixo continua servindo para gerar, verificar e medir fora do runner.

## CLI

O caminho do banco deve ser absoluto. A leitura usa uma transação SQLite com
`mode=ro` e `query_only=ON`. Exemplos a partir da raiz:

```bash
python -m kpop_scraping.crossword_daily_cli \
  --database /caminho/absoluto/kpop.db \
  --reference-date 2026-10-21 --seed daily-v1 --bootstrap \
  --output .scratch/crossword/2026-10-21.json

python -m kpop_scraping.crossword_daily_cli \
  --database /caminho/absoluto/kpop.db \
  --reference-date 2026-10-22 --seed daily-v1 \
  --previous-artifact .scratch/crossword/2026-10-21.json \
  --output .scratch/crossword/2026-10-22.json

python -m kpop_scraping.crossword_daily_cli \
  --database /caminho/absoluto/kpop.db \
  --verify .scratch/crossword/2026-10-22.json
```

`--previous-context contexto.json` aceita uma declaração explícita como
`{"state":"played","date":"2026-10-21","qids":["Q1","Q2","Q3"]}`.
Esses QIDs ilustram o formato; o chamador fornece os QIDs realmente publicados.
Uma omissão confirmada usa `{"state":"omitted","date":"2026-10-21","qids":[]}`.
Histórico ausente é erro, não uma lista vazia. `--bootstrap` declara a primeira
partida e deve ser usado somente nessa situação. A data do contexto precisa ser
a véspera exata, exceto no bootstrap, que identifica a data inicial.

A verificação exige a mesma base factual. Se a base mudou entre dias, um registro
explícito dos QIDs efetivamente jogados permite continuar sem reutilizar fatos
antigos. Um artefato antigo não é validado contra uma base diferente por checksum
apenas. Erros de entrada retornam código 1 e preservam a saída existente. Uma
omissão válida retorna 0 e grava o envelope `status: omitted`, `puzzle: null`,
com a contagem de tentativas rejeitadas.

## API

`load_base(Path(...))` lê o universo factual; `read_base(conexão)` faz o mesmo
numa conexão já aberta (a do runner). `validate_published(envelope)` aplica as
regras que não dependem da base, usadas pelo publicador; a página aplica as
mesmas, exceto a ordem canônica das entradas (ver `docs/crossword-game.md`). `generate(base, data, seed,
contexto, limits=None)` retorna o envelope, e `validate(envelope, base)` recalcula
as correspondências e a prova. `next_context(envelope, base)` valida uma saída e
produz o contexto da próxima data. As funções não escrevem arquivos nem fazem
coleta. A identidade inclui grupos, aliases, índice factual completo dos
predicados suportados e fontes publicáveis com revisões/localizadores/trechos.
A ordenação ignora a ordem física de inserção no SQLite.

A geração usa pistas de integrante documentado ou formação + gravadora
documentada. Não afirma vínculo atual. Todas as correspondências são calculadas
contra o universo inteiro; o corte de até nove caracteres vem depois. A prova
aceita uma única atribuição de respostas aos slots e pistas fixados, sem exigir
um único layout possível. Ver a ADR para as limitações epistemológicas.

Quando o grupo tem um `formed_on` com fonte publicável e o trecho citado traz o
mesmo ano, a pista de integrante cita também o ano de formação ("Grupo formado
em 2009 que já teve Jung Yong-hwa entre os integrantes." / "Group formed in 2009
that has had Jung Yong-hwa as a member."). A entrada passa a ter duas fontes,
integrante e formação, cada uma com revisão e localizador. O ano vem do valor do
fato e precisa aparecer no trecho; sem isso, ou com dois anos diferentes, a pista
continua "Grupo com participação documentada de …". O integrante sozinho já
identifica o grupo, então o ano não muda quais grupos entram nem o sorteio das
palavras, só o texto da pista. O validador recalcula o texto e recusa um ano que
o trecho não sustenta.

## Benchmark sequencial

```bash
python -m kpop_scraping.crossword_daily_cli \
  --database /caminho/absoluto/kpop.db \
  --reference-date 2026-10-21 --seed daily-v1 --bootstrap \
  --benchmark-days 366 --benchmark-dir .scratch/crossword/benchmark
```

As 366 datas incluem 2026-10-21 e 2027-10-21. Cada saída validada fornece o
contexto da seguinte, inclusive em omissões. O benchmark verifica interseções
vazias entre dias consecutivos e registra por dia prova, grupos, tempo,
tentativas e rejeições. `benchmark.json` separa rejeição por tentativa de falha
por dia e inclui hashes do banco antes/depois. Saídas operacionais devem ficar
em `.scratch/`, fora do Git. `--attempts`, `--placement-nodes` e `--proof-nodes`
controlam limites determinísticos; os padrões são 200, 5.000 e 10.000.

A busca é gulosa com reinícios aleatórios determinísticos. Esgotar as tentativas
não prova impossibilidade matemática de construir uma grade. Não há fallback
para o piloto nem relaxamento de evidência ou de exclusão da véspera.

A [medição inicial de 366 datas](crossword-daily-benchmark.md) registra os resultados
observados e as limitações da base e da seed usadas.

# ADR 027 sobre evidência de pessoa pela infobox da própria página

## Status

Aprovado em 2026-10-29. Altera a regra de atributos de pessoa da [ADR-004](004-wikidata-facts-and-evidence.md), repetida na [ADR-019](019-evidencia-da-infobox.md), apenas para `born_on` e `born_in`.

Adendo de 2026-11-29: a regra passa a valer no banco de produção e no cron diário, só para `born_on` (seção Adendo: ativação de `born_on` em produção).

## Contexto

A ADR-004 aceita atributos de pessoa somente com referência confiável do Wikidata, porque o projeto não coletava páginas de pessoas e a página do grupo não comprova esses atributos. No banco de 19 de outubro de 2026, 843 fatos `born_on` e 926 `born_in` estavam rejeitados por `missing_evidence` (1.091 pessoas), e só 2% das datas de nascimento estavam aceitas. Isso bloqueia perguntas de idade, décadas e distratores de pessoa.

Uma medição sobre 100 pessoas sorteadas entre as 636 rejeitadas com sitelink `enwiki` (ordem `sha256` de semente fixa, 7 requisições, revisões de 19 de outubro de 2026) mostrou:

- 88 títulos levavam à página da própria pessoa; 12 redirecionavam para a página do grupo, cuja infobox traz `origin = [[Seoul]]` e casaria com o local de nascimento por coincidência.
- Nas 88 páginas próprias, a primeira infobox é `Infobox person` (83) ou `Infobox musical artist` (5) e confirmou por igualdade exata 50 de 52 datas e 68 de 80 locais. Houve 1 data e 9 locais divergentes e 3 campos vazios ou ausentes. A conferência manual dos 118 aceitos não achou valor errado.
- Resumo, corpo e categorias erram mais: a regra de frase no corpo aceita "grew up in Goyang" e "raised in Incheon" como nascimento, e as categorias "Musicians from X" não afirmam nascimento. O resumo não acrescenta nada à infobox para datas e quase nunca cita o local.
- Cinco divergências são conflitos reais (1 data, 4 locais). Em duas delas o Wikidata parece ter registrado o lugar onde a pessoa cresceu.

A reaplicação da regra implementada às mesmas 100 páginas dá 50 datas e 68 locais aceitos, 1 data e 9 locais divergentes, 1 local ambíguo e 3 campos sem veredito.

## Decisão

### Fonte única

`born_on` e `born_in` podem ser provados pela primeira infobox da página da própria pessoa na Wikipedia em inglês, nos campos `birth_date` e `birth_place`. A primeira infobox da página, de qualquer tipo, precisa ser `Infobox person` ou `Infobox musical artist`; se for de outro tipo, a página não prova nada, mesmo que uma infobox posterior seja de pessoa. Infoboxes dentro de comentário ou `<nowiki>` não existem para o parser. Resumo, corpo do wikitext, categorias, outros campos da infobox e página de grupo não provam atributo de pessoa. Os demais atributos (`citizenship`, `speaks_language`, `plays_instrument`) continuam exigindo referência do Wikidata, e `member_of` continua como na ADR-004.

A referência confiável do Wikidata continua tendo prioridade. A infobox só é consultada quando nenhuma referência sustenta o fato. Um fato aceito por referência não é rebaixado por divergência da infobox.

### Identidade da página

A página só serve de evidência quando o título do sitelink `enwiki` do Wikidata resolve sem redirecionamento, a página não é de desambiguação, `pageprops.wikibase_item` é igual ao QID da pessoa (o QID resolvido, quando a entidade foi redirecionada) e o wikitext da revisão foi obtido. O validador confere de novo `wikibase_item` e o indicador de redirecionamento antes de ler a infobox. Falhando qualquer condição, a página não prova nem contradiz, e o fato mantém o motivo anterior (`missing_evidence`, `unreliable_reference_source` ou `unreviewed_reference_source`).

### Equivalência

Data (`birth_date`). O campo precisa conter uma só data, lida de um destes modos: template `birth date`, `birth date and age`, `bda` ou `dob` com ano, mês e dia numéricos e uma data civil válida (as opções `df` e `mf` são ignoradas; o template pode vir sozinho ou como único argumento posicional de `{{nowrap|...}}`, ver abaixo), ou data escrita por extenso (`March 9, 1989`, `9 March 1989`, `1989-03-09`, com ou sem links), com nota final entre parênteses, referência, comentário e tag de quebra fora da conta. Invólucro `nowrap`. `{{nowrap|{{birth date and age|1993|1|12}}}}` é lido como o template de dentro, porque o invólucro só impede a quebra de linha. O desembrulho é restrito: o nome é `nowrap` sem diferenciar maiúsculas, com espaços ao redor permitidos, há um único argumento, posicional, e ele é exatamente um dos quatro templates de nascimento, sem texto, nota ou outro template ao lado dentro do invólucro. Nota entre parênteses, referência e comentário depois do invólucro seguem a regra geral. Todo o resto continua `wikipedia_value_ambiguous`: `{{nowrap|January 12, 1993}}` (data escrita por extenso), argumento nomeado (`1=`), dois argumentos, texto ou nota dentro do invólucro, invólucros aninhados ou misturados com `small`, `nobr`, e o template de nascimento inválido dentro do invólucro. O localizador e o `snippet` cobrem o invólucro inteiro, como a página o escreveu (`birth_date = {{nowrap|{{birth date and age|1993|1|12}}}}`), para que o trecho citado seja o texto da revisão.

Com precisão de dia no Wikidata, ano, mês e dia precisam ser iguais. Com precisão de ano, só o ano é comparado. Outras precisões e outros calendários ficam sem veredito: o gate não as cobre.

Local (`birth_place`). O campo é dividido em itens pela regra da ADR-019. Um item prova o valor quando é o próprio valor: alvo ou texto de um link, ou texto simples, igual (sem diferenciar maiúsculas) ao nome ou a um alias em inglês ou português do lugar, ou a uma romanização. Um nome contido num item maior não prova nada. Quando o item que casa não é o primeiro, o valor do Wikidata é mais grosseiro que a infobox e a evidência recebe a marca `coarse_place` (por exemplo, país no Wikidata e cidade e país na infobox).

### Rejeições

- `wikipedia_value_differs`: o campo é legível e afirma outra data ou outros lugares. Vale também quando o Wikidata é mais fino que a infobox (`Seongbuk District` contra `Seoul, South Korea`). O fato fica `rejected`, nunca aceito.
- `wikipedia_value_ambiguous`: o campo tem texto, mas não permite concluir sem adivinhar: data parcial, duas datas, template desconhecido, data impossível, item com texto além do link, ou item que só qualifica o valor (`Nam District, Busan` contra `Nam District`).
- Campo ausente ou vazio, e precisões fora do gate, não geram rejeição nova.

Nos dois casos o texto lido na infobox e o localizador ficam em `fact_issues` (código igual ao motivo, detalhe com o ID da afirmação, o trecho e o localizador), para o operador decidir se o problema está no Wikidata. Esse trecho não é evidência e não entra em `fact_evidence`.

### Localizador

`wikipedia:en:pageid=<pageid>:revid=<revid>#wikitext[início:fim]`, em pontos de código Unicode do wikitext da revisão. Para data, o intervalo é o do template ou do texto da data; quando a data está dentro de `{{nowrap|...}}` permitido, o intervalo cobre o invólucro inteiro, como a página o escreveu. Para local, é o do item. Referências e comentários que seguem o valor ficam fora do intervalo. `fact_evidence.snippet` guarda o campo e o valor, como `birth_date = {{Birth date and age|1993|1|12}}` ou `birth_date = {{nowrap|{{birth date and age|1993|1|12}}}}`.

### Notas finais no valor

Referências (`<ref …>`, `<ref …/>`) e comentários HTML (`<!-- … -->`) no fim do valor do campo ou do item são removidos antes da comparação e ficam fora do localizador. Cada nota fecha no próprio `</ref>` ou `-->`: o texto entre duas notas consecutivas permanece (por exemplo, `Busan<ref>a</ref>, Korea<ref>b</ref>` preserva `, Korea`). Nota sem fechamento no trecho não é cortada. O scanner percorre o trecho uma vez, em tempo linear no tamanho do texto.

Adendo de 2026-11-22: a remoção gulosa anterior (um comentário podia fechar em qualquer `-->` posterior e uma ref em qualquer `</ref>` posterior) foi corrigida; `EVIDENCE_RULES_VERSION` passa a `text-evidence-v11`. Na cópia de auditoria medida (base de 03–04/11 com 629 páginas de pessoa aceitas) nenhum fato `born_on`/`born_in` mudou de status nem de evidência; a base de produção pode divergir.

### Coleta

Na extração de fatos, para cada pessoa com `born_on` ou `born_in` sem referência confiável e com sitelink `enwiki`, o pipeline resolve o título (lotes de 20, em sequência, com `maxlag`), guarda a revisão como snapshot imutável (ADR-002) em `source_pages` e `source_revisions` sem criar entrada de catálogo, e baixa o wikitext em lotes de 50 para `source_revision_wikitext` (ADR-019). Revisões já guardadas não são baixadas de novo. A migração 10 cria `person_source_pages`, uma linha por pessoa com a revisão mantida ou o motivo da recusa (`page_missing`, `page_redirect`, `page_disambiguation`, `page_wikidata_mismatch`, `wikitext_unavailable`). A execução só coleta quando recebe um cliente de pessoa, e a CLI só o fornece com `--person-evidence` (seção Ativação). O resumo da página é guardado pelo snapshot da revisão, mas o validador recebe a página sem resumo.

`EVIDENCE_RULES_VERSION` passa a `text-evidence-v7` e `EXTRACTOR_VERSION` a `wikidata-facts-v3`. `SOURCE_POLICY_VERSION` não muda: nenhuma origem de referência foi reclassificada.

### Rastro

Coleta (`collection_runs`, `person_source_pages`, `source_revisions`) → fato (`facts.status`, `status_reason`, `quality_flags_json`; `fact_issues` para divergência e ambiguidade) → evidência (`fact_evidence` com `source_revision_id` e `#wikitext[...]`) → consumo (`quiz_repository` monta a URL `curid=<pageid>&oldid=<revid>` da revisão da pessoa) → artefato (`evidence` e a versão do conjunto de dados). Uma nova revisão da página cria outro snapshot e a evidência passa a apontar para ela; os snapshots anteriores permanecem.

### Ativação

A regra é opt-in e vem desligada. Nada a liga por conta própria: `--facts`, `--facts-limit`, `--facts-report` e `--releases` (que implica a etapa de fatos) não a ativam, e nenhuma variável de ambiente, arquivo de configuração ou workflow a ativa. A única entrada é `python main.py --person-evidence`, que:

- exige a etapa de fatos (`--facts`, `--facts-limit`, `--facts-report` ou `--releases`; a flag vale também com `--releases`);
- recusa o banco padrão (`data/kpop.db`) e o diretório `data/raw` padrão, que o cron diário usa. A checagem não comprova que o destino seja uma cópia, nem impede hardlinks ou caminhos equivalentes por montagem. Para a execução, copie `data/kpop.db` e `data/raw` juntos para um diretório em disco (nunca `/tmp`, que é RAM) e passe `--database <cópia>/kpop.db` (o `--raw-dir` padrão é `raw` ao lado do banco);
- imprime a cobertura de `born_on` e `born_in` antes e depois da execução (aceitos, aceitos pela página da pessoa, rejeitados por falta de evidência e rejeitados pela página).

O cron (`daily-puzzles-cron.yml`) continua com `python main.py --facts --releases`, sem a flag, no banco que restaurou do cache. Esse banco nunca recebe a regra, então não aceita nem publica fato novo dessa fonte. Um teste de regressão lê todos os workflows e falha se algum citar a flag.

O adendo de 2026-11-29 substitui este parágrafo e a recusa do banco padrão quanto ao cron: o cron roda a regra para `born_on`.

### Preservação sem a opção

Todo fato é regravado a cada execução. Sem tratamento, uma execução sem a opção sobre um banco que já tem fatos aceitos pela infobox os regravaria como `missing_evidence`: um rebaixamento causado só por desligar a opção. A decisão:

- Com a opção desligada, a execução não busca página nenhuma (nenhuma requisição). Ela reaplica a regra apenas aos fatos que já guardam como evidência uma revisão da página da pessoa (`fact_evidence` do tipo `wikipedia_revision` em `born_on` ou `born_in`), lendo a revisão e o wikitext já gravados. A identidade vem de `source_pages` (QID declarado e redirecionamento) e é conferida de novo pelo validador.
- O conjunto de afirmações que a página pode servir é fechado nessas mesmas afirmações. Uma afirmação nova do Wikidata nunca é aceita por uma página já guardada: sem a opção, a regra não aceita fato novo.
- A decisão não mexe em `person_source_pages`: ela guarda só a última coleta de cada pessoa, e a preservação usa a revisão que de fato evidenciou o fato.
- Falha fechada. Se a revisão, o wikitext ou o snapshot não puderem ser lidos, se uma pessoa tiver fatos evidenciados por duas revisões, ou se um fato preservado com o mesmo valor do Wikidata terminar rejeitado por falta de evidência ou por divergência da página, a execução inteira falha com `PersonEvidenceUnavailable`, nenhum fato é alterado e a execução fica registrada como `failed`. O operador decide: corrigir os snapshots ou rodar com `--person-evidence` numa cópia.
- Não é rebaixamento: valor alterado no Wikidata (outro fato, que a página pode contradizer), afirmação removida do Wikidata, conflito ou substituição por outra afirmação, e execução com a opção ligada, em que a validação continua sendo refeita contra a revisão atual da página.
- Fatos que a página rejeitou (`wikipedia_value_differs` e `wikipedia_value_ambiguous`) voltam ao motivo que tinham antes da regra quando a opção está desligada. Continuam rejeitados e o trecho lido permanece em `fact_issues`.

A cobertura antes e depois sai no resumo de cada execução de fatos, inclusive sem a opção, e permite conferir que `aceitos pela página da pessoa` não diminui.

## Alternativas consideradas

### Resumo e corpo do wikitext

Rejeitada. O resumo não acrescenta cobertura. O corpo acrescenta 5 aceitos de local, dos quais 1 está errado e 1 é ambíguo, por regras de frase que confundem onde a pessoa cresceu com onde nasceu.

### Categorias e página do grupo

Rejeitada. "Musicians from X" não afirma nascimento, e `origin = [[Seoul]]` do grupo descreve o grupo.

### Aceitar divergência quando o Wikidata é mais fino

Rejeitada. Sem a hierarquia `P131` o sistema não sabe se `Seoul` contém `Seongbuk District`, e a mesma regra aceitaria os dois casos em que o Wikidata erra o lugar de nascimento.

### Outras Wikipedias

Fora do escopo. A kowiki usa outra infobox e outro formato de data, e 455 das 1.091 pessoas não têm `enwiki`.

## Licença, atribuição e limites

- O wikitext da Wikipedia é CC BY-SA 4.0. O projeto guarda o trecho citado, o `pageid` e o `revid`. Qualquer exibição mantém o link da revisão (`oldid`), que dá acesso ao histórico de autores. O Wikidata continua CC0.
- Requisições à Wikipedia seguem as invariantes do projeto: sequenciais, `maxlag`, timeout e `User-Agent` identificável.
- Cobertura: só pessoas com sitelink `enwiki` (cerca de 58% das rejeitadas), primeira infobox de pessoa, `birth_date` com precisão de dia ou ano e `birth_place` por igualdade de item inteiro. Romanizações diferentes do mesmo lugar não casam.
- Aliases curtos ou históricos do Wikidata (`Silla` para a Coreia do Sul) valem como nome do lugar quando o item inteiro é igual a eles.
- Dois lugares diferentes com o mesmo nome em texto simples continuam indistinguíveis. A regra rejeita o item qualificado, mas aceita o item igual ao alias.

## Consequências

- Esta ADR e a mudança de código não reprocessam o banco nem publicam dados. A regra só roda quando o operador passa `--person-evidence`; o operador deve usar uma cópia do banco, pois a checagem de caminhos não comprova a cópia; o cron e qualquer `--facts` ou `--releases` sem a flag seguem como antes. A extração com a opção coleta cerca de 45 requisições para as pessoas com `enwiki` e muda o estado de fatos da cópia. A auditoria editorial por amostra e o reprocessamento ficam para a fatia seguinte, antes de qualquer fato novo chegar a um puzzle publicado.
- O critério de aceite do reprocessamento: pelo menos 50% dos `born_on` e `born_in` hoje rejeitados de pessoas com `enwiki` passam a aceitos; a auditoria de 30 fatos aceitos por predicado aceita zero erros em `born_on` e no máximo um em `born_in`; todo fato rejeitado por divergência aparece com o trecho da infobox.
- Com a opção ligada, fatos aceitos pela infobox deixam de ser aceitos se uma revisão posterior da página mudar o campo, porque a validação é refeita a cada execução. A revisão antiga permanece guardada. Com a opção desligada, a revisão guardada continua valendo e nenhum fato aceito é rebaixado (seção Preservação sem a opção).
- Levar a regra ao banco de produção exige uma mudança posterior e explícita (a auditoria do C-03 e a retirada da recusa do banco padrão), não um merge desta fatia.
- `born_in` ainda não é predicado do gerador de quizzes; `born_on` é, e perguntas de idade exigem a precisão de dia.
- Decisão do operador em 2026-11-03: locais menos específicos que a infobox (marca `coarse_place`) ficam fora de qualquer pergunta sobre o local de nascimento. O fato continua `accepted`, com marca, evidência e localizador intactos, e só deixa de ser entrada de consumo: os geradores que usam `quiz_repository._load_facts` o descartam e o contam em `coarse_birth_place_excluded`, e o relatório de cobertura geográfica o conta à parte (`excluded_coarse_place_facts`) fora dos candidatos. A exclusão cobre só o que a infobox provou: um valor aceito por referência do Wikidata não é comparado com a infobox e não recebe a marca. O gate de 50% deste critério de aceite segue pela leitura literal, sobre os fatos aceitos (a marca não os tira da conta), e a amostra de auditoria de `born_in` sai da população que ainda chega a uma pergunta.

## Adendo: ativação de `born_on` em produção

Adendo de 2026-11-29. A auditoria de 30 fatos `born_on` aceitos pela página, feita por dois auditores independentes sobre a revisão exata (`oldid`), deu 30 corretos e 0 erros, e o reprocesso offline de 2026-11-22 atendeu o gate (322 de 635, 50,71%). O operador liberou `born_on` para produção. `born_in` fica fora: o gate não foi atendido (258 de 656, 39,33%) e o gerador de quizzes não usa esse predicado.

### Escopo por predicado

`--person-evidence` aceita os predicados como valor: `--person-evidence=born_on`, `--person-evidence=born_in` ou `--person-evidence=born_on,born_in`. Sem valor, a flag vale para os dois, como antes. Um predicado fora do escopo segue a seção Preservação sem a opção: não aceita fato novo da página, e os fatos que a regra já tinha aceitado ficam pela revisão guardada que os evidenciou. A coleta só pede a página das pessoas que têm fato de um predicado do escopo sem referência confiável. Se uma pessoa tem fato fora do escopo evidenciado por uma revisão diferente da conferida para o escopo, a execução falha com `PersonEvidenceUnavailable` e nenhum fato muda; o operador acerta a pessoa rodando os dois predicados numa cópia. Isso só acontece num banco que já rodou `born_in` com a regra, o que o banco de produção nunca fez.

### Banco padrão

A recusa do banco padrão e do `data/raw` padrão continua. Ela só cede com a confirmação explícita `--person-evidence-on-default-database`, e essa confirmação aceita apenas os predicados liberados para produção (`DEFAULT_DATABASE_PERSON_PREDICATES` em `cli.py`, hoje só `born_on`). `--person-evidence` sem valor, ou com `born_in`, continua recusado no banco padrão mesmo com a confirmação. Variável de ambiente e arquivo de configuração continuam sem ativar a regra. A confirmação e `--person-pages-max-age` sem `--person-evidence` são recusados.

### Custo na Wikimedia

Medição sem rede: o código deste adendo rodou a etapa de fatos sobre cópias do banco do reprocesso de 2026-11-22 (`kpop-evidencia-03/depois`, 629 páginas de pessoa guardadas), com clientes que servem os snapshots guardados e contam cada chamada que iria à Wikipédia em inglês. A resolução de título usa lotes de 20 e o wikitext, lotes de 50 (seção Coleta).

| Execução | Títulos pedidos | Requisições de título | Páginas mantidas | Requisições de wikitext | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| `born_on`, primeira coleta | 650 | 33 | 586 | 12 | 45 |
| `born_on` e `born_in`, primeira coleta | 693 | 35 | 629 | 13 | 48 |
| `born_on`, coleta seguinte | 650 | 33 | 586 | 1 por 50 revisões novas | cerca de 34 |
| `born_on`, conferência com páginas guardadas | 0 | 0 | 0 | 0 | 0 |

Com a regra ligada, toda coleta resolve de novo o título de cada pessoa, porque a validação usa a revisão atual da página. O wikitext só é baixado para revisão nova: entre as duas coletas de 03 e 04/11/2026, com 3 horas de intervalo, 4 das 629 páginas mudaram de revisão. Coletar toda noite custaria cerca de 34 requisições por noite, 238 por semana.

As requisições vão à Action API da Wikipédia em inglês, cujo `maxlag` não soma o atraso do WDQS que derruba a fase `revisions` do Wikidata (ADR-033, ticket `ci-desempenho/18`), e ficam depois das requisições ao Wikidata da etapa de fatos. Elas não pioram essa espera, mas cada requisição a mais é mais uma chance de erro transitório que encerra a tentativa e leva às repetições do `rebuild_database.py` (ADR-043). Por isso o cron coleta uma vez por semana:

- `--person-pages-max-age DIAS`: a execução baixa as páginas quando a última coleta concluída do banco (`collection_runs` da categoria `person-wikipedia-evidence`) terminou há `DIAS` dias UTC ou mais, ou quando nunca houve coleta. Nas outras execuções, a regra confere os predicados do escopo contra a revisão que cada pessoa manteve na última coleta (`person_source_pages` com `state = 'accepted'`), lida de `source_revisions` e `source_revision_wikitext`, sem requisição. O validador confere de novo `wikibase_item` e redirecionamento, como na coleta.
- O cron usa 7 dias. A idade vem do banco, e não do dia da semana, porque uma noite com refresh falho restaura o banco anterior (ADR-032), que não tem a coleta, e a noite seguinte tenta de novo. Um dia fixo esperaria mais uma semana a cada falha.
- Na mesma cópia, a conferência com páginas guardadas deu o mesmo resultado da coleta (`born_on` 355 aceitos, 329 pela página) com 0 requisições.

Custo semanal: cerca de 34 requisições na noite da coleta (45 na primeira) e nenhuma nas outras seis.

### Comando do cron e teste

O passo de rebuild do `daily-puzzles-cron.yml` roda `python main.py --facts --releases --release-rotate "$mode" --database data/kpop.db --person-evidence=born_on --person-pages-max-age 7 --person-evidence-on-default-database`. O log imprime `Person pages: ...` (coleta ou conferência sem requisição, com a data da última coleta) e a cobertura de `born_on` antes e depois. O teste de regressão que lê os workflows passou a exigir esse comando no cron, recusar `born_in` em qualquer linha do cron que não seja comentário e recusar a flag nos outros workflows. Outro teste roda o comando do cron duas vezes numa cópia e confere que a segunda execução não pede página de pessoa.

### Consequências

- No cron, uma revisão nova da página só entra na conferência na coleta seguinte, até 7 dias depois, mais as noites com refresh falho. A frase "a validação é refeita a cada execução" da seção Consequências vale só nas execuções que coletam.
- Uma pessoa que entra no catálogo entre duas coletas fica sem página até a coleta seguinte, e seus fatos mantêm o motivo anterior.
- Um snapshot guardado que não pode ser lido faz a execução falhar com `PersonEvidenceUnavailable` sem alterar fatos, e o dia sai do banco anterior (ADR-032). O refresh falha toda noite até o operador corrigir o snapshot no cache.
- Nas noites sem coleta, um fato `born_on` que a página guardada já aceitou, com o mesmo valor no Wikidata e ainda sem referência confiável, também falha a execução em vez de virar `missing_evidence` quando a pessoa fica sem página aceita em `person_source_pages`, quando a revisão guardada não é a que evidencia o fato ou quando a página deixa de ser a da pessoa (redirecionamento, QID declarado diferente ou título diferente do sitelink atual). Nenhum fato muda, o dia sai do banco anterior e o refresh falha toda noite até a coleta seguinte, que refaz a validação contra a página atual e, aí sim, pode rebaixar o fato.
- Para desligar, retire as três flags `--person-evidence*` do passo de rebuild. Sem elas, o cron não faz requisição de pessoa, não aceita fato novo dessa fonte e mantém os fatos já aceitos pela revisão guardada (seção Preservação sem a opção). Retirar esses fatos do consumo exige outra mudança.

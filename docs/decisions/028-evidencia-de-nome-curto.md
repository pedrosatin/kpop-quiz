# ADR 028 sobre evidência de nome curto em crédito e lista de integrantes

## Status

Proposta em 2026-11-08. Altera as regras de `performed_by` e de lista de integrantes da [ADR-004](004-wikidata-facts-and-evidence.md). Fato novo só entra em jogo publicado depois da auditoria por amostra e da aprovação do operador.

## Contexto

A regra de `performed_by` só usava nomes com 4 caracteres ou mais (`MIN_NAME_LENGTH`), salvo nome com espaço ou dígito. O limite protege contra palavras comuns, mas tira da evidência todo grupo cujo nome é sigla ou palavra curta. No banco de 19 de outubro de 2026, BTS tinha 65 afirmações `performed_by`, todas rejeitadas por `missing_evidence`, 43 delas com página em inglês aceita. A mesma frase aceitava "Stray Kids" e recusava "BTS". O catálogo tem 40 grupos nessa situação, alguns com nome que é palavra comum, como `Can`, `Toy` e `UN`.

Nas listas de integrantes, `membership_evidence` já usa mínimo 2 caracteres: "RM" passa e "V" não, no resumo da revisão 1376754986 da página de BTS. Com isso o grupo fica com 6 dos 7 integrantes.

A regra de crédito não descobre artista. Ela só confere o artista que o P175 do Wikidata já declara para aquele lançamento, numa página ligada ao mesmo QID. O risco de um nome curto é outro: casar uma palavra da frase que não é o nome.

## Decisão

### Crédito de artista

Um nome com menos de 4 caracteres, sem espaço nem dígito, conta no crédito quando tem pelo menos 2 caracteres e uma letra maiúscula, e quando a frase o escreve com a mesma grafia, maiúsculas incluídas. `Can` não casa `can` nem `CAN`; `BTS` não casa `bts` nem `Bts`. Nome em alfabeto sem maiúsculas, como hangul, fica de fora da regra curta.

As demais condições continuam valendo: substantivo de lançamento logo antes de "by" ou "por", o nome como item inteiro de uma lista feita só de artistas declarados no P175, e fim de item em vírgula, ponto, ponto e vírgula ou fim da frase. "by Toy Story", "by UN Women", "by Can's producer" e "produced by Can" continuam sem provar nada. Nomes com 4 caracteres ou mais, ou com espaço ou dígito, seguem sem diferenciar maiúsculas, como antes.

### Grafia do título da página do grupo

A Wikipedia em inglês escreve "Exo" onde o Wikidata só tem "EXO". O título da página que o catálogo aceitou para o grupo, sem o sufixo de desambiguação, entra na lista de nomes quando é um alias já conhecido em outra caixa. O título não acrescenta nome diferente: "Exo (group)" só vale para um grupo que já tenha o alias `EXO`.

### Uma letra em lista de integrantes

Uma letra só, como `V`, `L`, `Q` ou `J`, prova `has_member` e `member_of` apenas como item inteiro de lista explícita (`consists of`, `composed of`, `comprised of`, `members:`, `line-up of`). A letra precisa estar em maiúscula, separada dos vizinhos e ao lado de pelo menos outro item da lista. Como `V.` pode ser inicial e `I.M` é outro nome, um ponto depois da letra só conta quando encerra a frase e "and" fecha a lista antes dela.

Os gatilhos `addition of` e `graduations of`, as formas "member X left" e a infobox não aceitam nome de uma letra. O nome continua precisando ser alias da pessoa declarada no P527.

### Localizador e versão

Nada muda no formato do localizador: `wikipedia:<idioma>:pageid=<pageid>:revid=<revid>#extract[início:fim]`, com o intervalo da grafia que a frase usa. `EVIDENCE_RULES_VERSION` passa a `text-evidence-v8`. `EXTRACTOR_VERSION` e `SOURCE_POLICY_VERSION` não mudam.

### Fora desta decisão

- `released_on`, cujas regras não mudam.
- O adjetivo `South Korean–Chinese` antes do artista. Muitas páginas de EXO usam esse adjetivo e continuam rejeitadas.
- Crédito fora do formato "by <artista>" no fim do item, como "by BTS for their first album" ou "released by BTS". Essas páginas continuam rejeitadas.

## Alternativas consideradas

### Baixar `MIN_NAME_LENGTH`

Rejeitada. O limite é usado por gravadora, gênero, lugar e formação, e os nomes casam sem diferenciar maiúsculas. Um valor global menor abriria falso positivo em todos esses predicados.

### Aceitar nome curto sem diferenciar maiúsculas no crédito

Rejeitada. Daria a palavras comuns (`can`, `toy`, `un`) o mesmo peso de um nome próprio. A grafia exata custa pouco: "BTS", "NCT" e "Ive" aparecem como no Wikidata, e a exceção de caixa (`Exo`) vem do título da própria página do grupo.

### Lista de palavras proibidas

Rejeitada. Toda lista dessas fica incompleta e não resolve o caso em que o nome de um grupo é palavra comum e está escrito corretamente. A posição do crédito, a grafia exata e o P175 já restringem o caso.

### Exigir descrição antes do nome curto ("South Korean boy band BTS")

Rejeitada. A descrição varia entre páginas e recusaria créditos corretos, como "by BTS". A identidade do artista vem do P175 e do sitelink da página.

## Consequências

- A reaplicação às revisões já guardadas de 19 de outubro de 2026, sem rede, mudou 71 fatos: 62 `performed_by` e 8 fatos de integrante aceitos, e 1 `has_member` em conflito por falta do lado `member_of` (`membership_counterpart_unverified`). Nenhum fato aceito antes perdeu o aceite. BTS passou a 25 `performed_by` aceitos, 13 deles com `released_on` aceito, e V passou a aceito.
- Controles sobre as mesmas revisões: 76 nomes curtos do catálogo testados em 2.160 páginas de lançamento não passaram em nenhuma página em que o grupo não fosse o artista declarado; 147 grafias diferentes da citada não foram aceitas; `Can`, `Toy` e `UN` não passaram em nenhuma página.
- Se o P175 do Wikidata apontar para o grupo errado, a frase "by Can" da página continua confirmando esse erro. Esse risco já existia para nomes longos e depende da identidade da afirmação, não do comprimento do nome.
- Esta decisão e a mudança de código não publicam dados. O reprocessamento é feito em cópia do banco, e a entrada de fatos novos em jogos depende da aprovação do operador sobre a amostra.

## Adendo: nomes de exibição consistentes (B6.1, B6.2, B6.3)

Adendo de 2026-11-29. Consolida as decisões do conselho de auditoria (4–0) sobre nomes mostrados nos jogos. A evidência de nome curto das seções anteriores continua valendo para crédito e lista de integrantes; este adendo fixa o que o jogador lê na interface e nos artefatos publicados.

### B6.1 — Grupos

O nome de exibição de um grupo é o **nome canônico curto comprovado**, igual em `pt-BR` e `en`, quando houver evidência revisada (rótulo ou alias do Wikidata, título ou grafia estilizada da Wikipédia em inglês em revisão fixada). Exemplos: `AKMU` (não "Akdong Musician"), `BIGBANG` (grafia em maiúsculas citada na página do grupo), `(G)I-DLE` (mantido conforme critério do conselho; ressalva: em 2025 o grupo passou a usar oficialmente `i-dle`, então o operador pode revisar essa entrada se preferir a grafia pós-rebrand).

Todo nome publicado passa por limpeza dos caracteres de largura zero `U+200B`, `U+200C`, `U+200D` e `U+FEFF` antes de entrar no artefato ou na camada de exibição. A limpeza não altera `puzzle_id`, chaves de resposta nem aliases de busca dos artefatos já publicados: a camada web aplica a limpeza e as sobrescritas revisadas só na renderização; a regeneração futura emite o nome já limpo.

No Mapa em inglês, país com nome longo demais para o botão na lista de desktop (ex.: "United States of America") usa sigla curta no rótulo visível (`USA`) com `aria-label` começando pela sigla (`"USA, United States of America"`, preservando WCAG 2.5.3 Label in Name); o `<select>` nativo do celular mantém o nome completo.

### B6.2 — Integrantes

O nome de exibição de um integrante é o **nome artístico comprovado**: Wikidata `P742` (pseudônimo) ou rótulo curto pela regra de evidência desta ADR. O nome civil só aparece quando não houver evidência de nome artístico. A implementação desta regra e os testes de `P742` ficam no passo seguinte do ticket `prod-playtest/18`.

### B6.3 — Recorte no Caça-palavras

Quando o tema lista só parte dos integrantes de um grupo, o título ou o subtítulo declara o recorte (ex.: "5 integrantes do BTS"). A implementação fica no passo seguinte do mesmo ticket.

### Regra de fallback

1. Grupo com sobrescrita revisada de nome curto: os dois idiomas recebem essa grafia.
2. Grupo sem sobrescrita: cada idioma mantém o rótulo publicado da fonte, depois da limpeza de largura zero e da remoção segura de desambiguadores (ADR 050).
3. Integrante com `P742` ou evidência de nome artístico curto: usa esse nome; senão, o nome civil disponível.
4. Artefato já publicado: `puzzle_id`, identidades e saves permanecem; só a exibição muda via limpeza e sobrescritas revisadas.

### Nota de implementação (2026-11-29)

A B6.3 entrou no passo 3 do ticket `prod-playtest/18`, só no Caça-palavras: depois da colocação, quando a grade traz menos palavras que o elenco documentado do grupo (QIDs únicos de `has_member` e `member_of`), o título e a descrição publicados dizem o recorte ("5 integrantes do BTS", "Recorte de 5 de 7 integrantes documentados do grupo BTS."). Com o elenco completo, título e descrição não mudam. O tema extraído, o Strands e o filtro de tema seguem com o título "Integrantes do grupo …". A B6.2 e a extração de `P742` ficaram para o ticket `auditoria-2026-11-29/22`.

### Nota de implementação, passo 1 do ticket `auditoria-2026-11-29/22` (2026-11-29)

O `P742` passa a ser gravado como dado, sem mudar nenhum nome exibido. A migração 14 recria `entity_aliases` com `pseudonym` no CHECK e exige `source_property='P742'` nesse tipo. `extract_pseudonyms` descarta afirmações `deprecated` e as que têm `P582` com valor ou valor desconhecido, põe o rank `preferred` antes do `normal` e mantém a ordem da revisão dentro do rank. Cada linha aponta para o snapshot da revisão da entidade, como os demais aliases. `extract_aliases`, e com ele os nomes de evidência, não inclui o pseudônimo; `quiz_repository`, `crossword_daily_repository`, `crossword_cli` e `release_pipeline` filtram `alias_type`, que a reserva de publicação preserva. Na cópia do banco de 29/11/2026, 185 pseudônimos de 141 pessoas e 1 grupo foram gravados, e os artefatos de 40 datas não mudaram. A regra que escolhe o nome artístico (passo 2) continua pendente.

A migração muda `schema_version()`. No primeiro cron depois do merge, o cache do Actions tem `kpop.db.schema` antigo: `rebuild --schema-cache` instala a reserva em `.cached`, descarta banco e snapshots e faz o refresh completo (ADR 043). Até esse cron terminar, o build de produção do `pages.yml` recusa o cache incompatível na geração do catálogo.

### Nota de implementação, passo 2 do ticket `auditoria-2026-11-29/22` (2026-11-29)

A B6.2 entra no Quiz, no Adivinhe, no Caça-palavras e na Linha do tempo. O integrante aparece pelo nome artístico só quando o resumo (`extract`) da página da própria pessoa na Wikipédia em inglês, na revisão que a coleta guardou em `person_source_pages`, apresenta o nome como aquele pelo qual a pessoa é conhecida hoje, e a mesma grafia é rótulo ou alias do Wikidata (en ou pt), `P742` ou o título dessa página sem o desambiguador. Sem essa prova, o jogo mostra o nome canônico, como antes.

A frase vale só no trecho antes do verbo principal da primeira frase ("is", "was"), fora de parênteses, aberta por vírgula e nas formas "known professionally as", "known mononymously as", "professionally known as", "known as", "known by his/her/the stage name" e "by the mononym", com ou sem "better", "best" ou "commonly" na frente. O nome precisa terminar ali: depois dele só cabe um parêntese e a vírgula ou o verbo. A regra recusa:

- "also known as", "formerly known as", "previously", "originally", "simply", "often" e frases abertas por "and" ou "or": nomes antigos, de projeto paralelo ou secundários (`Doh Kyung-soo`, "also known as D.O.", fica no nome canônico; `Kim Jae-joong`, "also known mononymously as Jaejoong in South Korea", também);
- nome seguido de "or" ou "and" outro nome, ou de um lugar ("in South Korea");
- nome que não é grafia confirmada pelo Wikidata ou pelo título da página, o que tira apelidos como `Loey`, `Red Angel` e `SpearB`, que só o `P742` traz;
- nome de duas palavras ou mais que compartilha sobrenome (com as variantes de romanização conhecidas, como Lee/Yi/Rhee, Doh/Do, Ock/Ok) com o nome canônico ou com o sujeito da frase, e nome igual ao canônico na comparação sem caixa, diacrítico, espaço, hífen e pontuação: romanizações do nome civil (`Do Gyeongsu`, `Seo Kang-joon`) e grafias do nome atual (`Rosé` para `ROSÉ`, `G-dragon` para `G-Dragon`, `Kim Hyun-a` para `Hyuna`) mantêm o nome canônico;
- um nome que mostraria duas pessoas, ou uma pessoa e um grupo, do mesmo jeito: todas ficam no nome canônico (`Wooyoung` de 2PM e de ATEEZ, `Jin` de BTS e de Lovelyz).

A grafia publicada é a da revisão, com diacríticos, maiúsculas e pontuação (`S.Coups`, `The8`, `D.O.` com o ponto final; `D.O` sem ponto diante de "D.O." não casa). Quando o parêntese logo depois do nome declara a estilização das mesmas letras ("Choa (stylized as ChoA)", "Taeyong (stylized in all caps)"), vale a estilização: `ChoA`, `TAEYONG`. Cada parte desse parêntese, separada por ";" e ",", precisa ser transcrição em hangul, kana, hanzi ou tailandês (com ou sem "Korean:", "Japanese:", "Chinese:", "Thai:"), "Korean pronunciation: [...]", as mesmas letras entre aspas ou estilização das mesmas letras ("also stylized as The 8" só confirma `The8`). Qualquer outra coisa recusa o nome: alternativa ("Jisoo (or Jichu)", "(also Jichu)", "aka", barra, outro nome latino depois da vírgula), data ("(until 2016)", "(2016–2020)", "since") ou nome antigo ("formerly"). Na cópia medida, essa validação não tira nenhuma das 112 pessoas: os parênteses depois dos nomes aceitos são todos transcrições ou estilizações.

O `P742` sozinho nunca troca o nome; ele só confirma a grafia que o resumo já apresenta. Grupos não passam pela regra.

Cada afirmação aponta para a revisão: `fact_base_id` `stage_name:<QID>`, localizador `wikipedia:en:pageid=<pageid>:revid=<revid>#extract[início:fim]` com o intervalo do nome em pontos de código e a URL `curid`/`oldid`; quando a grafia vem do Wikidata, um segundo item cita `wikidata:<QID>:revid=<revid>#aliases.en` (ou `labels.pt`, `claims.P742`). O Quiz põe essa evidência e o `fact_base_id` em toda pergunta que mostra a pessoa, no enunciado ou numa opção; o Adivinhe, o Caça-palavras e a Linha do tempo, no item da pessoa. `canonical_name` continua com o nome canônico e segue valendo como palpite; o nome artístico entra nos nomes de identidade.

O nome artístico e a evidência entram no `dataset_version` só dos jogos que os mostram. Grade, Conexões, Código, Cruzadinha e Strands não leem a regra, e os artefatos deles não mudam. O Strands fica de fora de propósito nesta fatia. No Caça-palavras, um nome artístico com menos de 3 letras (`L`) deixa a palavra com o nome anterior. Uma base sem `person_source_pages`, como a reserva de publicação, não prova nada, e o dia que sair dela mostra o nome canônico.

A cobertura depende das páginas de pessoa que a coleta guarda, hoje as das pessoas cujo `born_on` precisa da infobox (`--person-evidence=born_on`). Na cópia de 4/11/2026 usada na medição, 629 das 1.255 pessoas têm página aceita. Pessoa sem página fica no nome canônico.

Na mesma cópia, migrada para a migração 14 e com os 191 `P742` de 146 entidades extraídos dos snapshots, 112 pessoas passam ao nome artístico. Por jogo, contando as pessoas que ele mostra: Quiz, 62 de 736 no banco inteiro (5.393 perguntas lógicas, as mesmas de antes); Caça-palavras, 43 de 433 nos temas viáveis 12×12; Adivinhe, 60 de 609 no conjunto de alvos possíveis, que ganha 22 pessoas cujo nome artístico cabe em 3 a 10 letras e não perde nenhuma; Linha do tempo, 61 de 349 nascimentos candidatos. As demais ficam no nome canônico (674, 390, 549 e 288), e 321, 185, 229 e 153 delas têm duas palavras ou mais, a forma de um nome civil. Em 30 datas a partir de 30/11/2026, Adivinhe, Caça-palavras e Linha do tempo mudam todo dia, porque o `dataset_version` deles passa a incluir os nomes artísticos; Grade, Conexões, Código e Strands saem idênticos byte a byte aos do `origin/master`, e com a regra desligada os sete jogos e o banco do Quiz também. Uma amostra de 40 pessoas que mudam, sorteada com semente registrada e conferida uma a uma contra a revisão citada, achou 1 erro de grafia (`Choa` em vez de `ChoA`), corrigido com a regra da estilização; a segunda amostra, com outra semente, conferiu 40 sem erro.

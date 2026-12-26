# Contratos dos jogos de tabuleiro

Regras, geração e verificação da cruzadinha, do código de grupos e das palavras conectadas.

## Cruzadinha

A cruzadinha fica em `/pt-br/cruzadinha/` e `/en/crossword/`, no menu de
jogos, no sitemap e com cartões OG. Uma grade nova de 3 a 5 grupos sai por
dia, gerada pelo runner diário (`crossword.daily.json`, contrato
`crossword-daily-v1`), sem repetir grupos da véspera. Use as pistas para escolher a
palavra, digite por célula (Tab e setas), verifique a grade quantas vezes
quiser ou revele as respostas. O resultado mostra o veredito, o
compartilhamento e o painel "Ver fonte" com os trechos e as revisões citadas.

A pista de integrante cita o ano de formação do grupo quando a base tem esse
fato com fonte e o trecho citado traz o ano ("Grupo formado em 2009 que já teve
Jung Yong-hwa entre os integrantes."); sem esse fato, fica "Grupo com
participação documentada de …". O ano entra como segunda fonte da entrada, com
revisão e localizador, e não muda a escolha das palavras
([guia](crossword-daily.md)).

Backspace apaga a casa preenchida. Numa casa vazia, volta à anterior da
palavra selecionada e apaga sua letra; na primeira casa vazia não faz nada.
A direção selecionada permanece nos cruzamentos. Tocar ou clicar de novo na
casa que já tem o foco, num cruzamento, troca a palavra entre horizontal e
vertical. Tab passa à casa seguinte, linha por linha, e as setas levam à
próxima casa na direção da seta. Ao focar ou digitar, a página rola quando
necessário para manter a casa acima da barra e do banner de consentimento.
Escolher uma pista na lista, que no celular fica abaixo da grade, traz de
volta à tela a pista ativa e a grade inteira quando as duas cabem acima da
barra.

Uma verificação sem vitória marca as casas erradas ou vazias com fundo,
triângulo no canto e `aria-invalid="true"`. A barra diz quantas são ("3
quadrados a corrigir."), e o foco volta à casa em que o jogador estava, com a
mesma pista. Numa partida restaurada, antes de tocar na grade, o foco fica no
botão. Editar uma casa tira a marca dela; a próxima verificação refaz as
marcas. A frase cabe numa linha, então a barra fixa não cresce.

As rotas antigas `/pt-br/cruzadinha-piloto/` e `/en/crossword-pilot/`
respondem `301` no Cloudflare Pages pelo `web/public/_redirects`; no GitHub
Pages de homologação elas dão 404, como no código de grupos
([ADR 023](decisions/023-promocao-de-piloto-a-jogo.md)).

O input transforma letras em maiúsculas, remove acentos, espaços e pontuação,
e conserva dígitos. Apenas a grafia canônica normalizada ocupa a grade. Aliases
são verificados para colisões entre as identidades selecionadas. As pistas
usam fatos `accepted` e evidência de revisão Wikipedia. A seleção confronta
cada conjunção de fatos com todos os grupos do SQLite, e rejeita uma pista
que corresponda a mais de uma identidade. A ausência de fatos em outros
grupos limita essa prova ao snapshot coletado, não a todo o universo K-pop.

```bash
python -m kpop_scraping.crossword_cli --database data/kpop.db --output web/public/data/crossword-pilot.json --reference-date 2026-10-12
python -m kpop_scraping.crossword_cli --verify web/public/data/crossword-pilot.json
```

A CLI abre o SQLite em modo read-only e seleciona apenas o tabuleiro auditado
BTS / BtoB / SISTAR, que o site serviu até a integração diária. O arquivo
continua publicado: antes do primeiro registro diário, o runner lê esse
tabuleiro como a partida da véspera. O contrato `crossword-pilot-v1`
(`schemas/crossword-pilot-v1.json`) declara modo, identidade do piloto,
impressão SHA-256 do conteúdo selecionado, data de referência, dimensões,
entradas, aliases, coordenadas, pistas PT/EN, evidências e células, sem campos
extras. O schema cobre a estrutura; `validate()` em
`kpop_scraping/crossword_cli.py` e `validateCrosswordPuzzle()` em
`web/src/data/crossword.ts` rejeitam os mesmos casos, lidos de uma fixture compartilhada
(`tests/fixtures/crossword_invalid_cases.json`, rodada pelos testes Python e
Vitest). A verificação recalcula a impressão em JSON
canônico compacto e testa as invariantes sem consultar o banco. A impressão
detecta alterações, sem garantir a autenticidade editorial da fonte.
`matching_qids` registra o conjunto observado pela seleção, e
`audited_group_count` informa o tamanho do vocabulário comparado. A seleção
exclui conflitos abertos e candidatos sem evidência. A saída é atômica e não
pode apontar para o banco de origem. O validador rejeita cruzamentos
incompatíveis, grade desconectada, células órfãs, colisões de aliases, pistas
sem fonte e revisões inconsistentes.

A página só joga a grade datada de hoje (horário de São Paulo), lida de
`data/` ou, publicada antes, de `data/next/`. Uma grade de outro dia nunca
aparece no lugar da de hoje: sem envelope nem registro do dia, a página diz
que a cruzadinha ainda não foi publicada; com o envelope omitido, diz que não
há cruzadinha hoje; com só o registro `omitted` (histórico da véspera ausente
ou erro de geração), diz que a cruzadinha de hoje está indisponível, sem
mostrar o motivo interno. O navegador confere o checksum do envelope, o
histórico, a contagem de tentativas, a geometria, as fontes e a exclusão da
véspera; a correspondência factual e a prova de unicidade são recalculadas
pelo runner, que tem a base. O progresso fica no
`localStorage` em `kpop-crossword-<dataset_version>` (checksum do envelope,
que cobre a data), a partida concluída conta uma vez nas estatísticas (aba
"Cruzadinha" / "Crossword", no dia local em que terminou) e o texto
compartilhado abre com `K-pop Quiz #N · Cruzadinha` / `K-pop Quiz #N · Crossword`,
o veredito e um quadrado por palavra, e termina no link com `?s=crossword`. Resolver com "Verificar
respostas" conta como vitória; "Revelar respostas" conta como partida sem
vitória. Detalhes em [Cruzadinha](crossword-game.md).

Os arquivos publicados incluem respostas, como os demais jogos estáticos.
Falhas de conteúdo aparecem com opção de tentar novamente, sem fixture de
substituição. As fontes Wikipedia mantêm atribuição e CC BY-SA 4.0; o cadastro
Wikidata usa CC0. Nenhuma fonte externa foi acrescentada.

## Jogo de código de grupos

O jogo de lógica fica em `/pt-br/codigo/` e `/en/code/`, no menu de jogos, no sitemap e com cartões OG. Seis grupos distintos do catálogo aceito servem como símbolos. O jogador descobre uma sequência de quatro sem repetição em dez tentativas, com contagens agregadas de posições exatas e grupos deslocados. Um palpite já enviado é recusado sem gastar tentativa, e ao fim da partida o formulário fica desabilitado e o resultado aparece antes do histórico. A sequência sorteada não afirma uma relação factual entre grupos. O artefato diário (`code-groups.daily.json`) segue o contrato `code-groups-pilot-v1` e traz revisões Wikidata da classificação P31.

As rotas antigas `/pt-br/codigo-piloto/` e `/en/code-pilot/` respondem `301` no Cloudflare Pages pelo `web/public/_redirects`; no GitHub Pages de homologação elas dão 404, o que é aceitável porque a homologação inteira é `noindex` ([ADR 023](decisions/023-promocao-de-piloto-a-jogo.md)).

```bash
python -m kpop_scraping.code_groups_cli --database data/kpop.db --date 2026-10-12 --seed group-code-pilot --output web/public/data/code-groups.pilot.json
python -m kpop_scraping.code_groups_cli --verify web/public/data/code-groups.pilot.json
# Conferir também a origem no catálogo do banco
python -m kpop_scraping.code_groups_cli --verify web/public/data/code-groups.pilot.json --database data/kpop.db
```

A geração abre o SQLite somente para leitura e exige seis QIDs aceitos com classificação musical compatível. O mesmo catálogo, data e seed produzem o mesmo artefato. A verificação confere o hash de identidade e rejeita contratos inválidos; carga ausente ou inválida no navegador oferece nova tentativa de carregamento. As fontes de classificação aparecem no resultado. O runner diário publica também o artefato do dia (`code-groups.daily.json`, seed `kpop-code-groups-daily-{data}`); quando a geração falha, o dia sai sem o arquivo e sem bloquear os outros jogos, com o registro em `code_groups_skipped`, e a página avisa que o código do dia não foi publicado. O progresso da partida fica no `localStorage` (`kpop-code-<data>`, com o `puzzle_id` do tabuleiro, e um save de outro tabuleiro da mesma data é descartado), as estatísticas entram na janela de estatísticas e o resultado compartilhado abre com `K-pop Quiz #N · Código` / `K-pop Quiz #N · Code` e leva ao jogo com `?s=code`. Detalhes em [Jogo de código de grupos](code-groups-game.md).

## Palavras conectadas (Strands)

O jogo fica em `/pt-br/palavras-conectadas/` e `/en/strands/`, no menu de jogos, no sitemap e com cartões OG. O jogador liga letras vizinhas (oito direções) para achar as palavras do tema e o spangram; um arraste confirma ao soltar, e toques sucessivos usam Confirmar. Limpar e Esc cancelam a trilha. A barra mostra o progresso, o estado do spangram e o tempo; ao concluir, o resultado, o compartilhamento e o painel de fontes seguem o padrão da caça-palavras. A partida fica no `localStorage` (`kpop-strands-<puzzle_id>`), então recarregar a página devolve as palavras achadas, o tempo ou o resultado. A partida diária entra nas estatísticas e no set do dia. Sem `strands.daily.json` no dia, a página mostra o estado ausente com nova tentativa.

## Contrato do Strands

O contrato `kpop-strands-puzzle-v1` fica em `schemas/strands-puzzle-v1.json`, com o validador em `kpop_scraping/strands_schema.py`. O runner diário publica `strands.daily.json` quando o solver fecha uma grade única; se não fechar, o dia segue sem o arquivo e `daily-set.json` registra a ausência (`strands_skipped`). As rotas web acima carregam esse artefato. O jogador procura palavras ligadas a um tema central bilíngue, o campo `theme` em pt-BR e en, numa grade de letras de A a Z. Os temas iniciais previstos são elencos de grupos e décadas.

A grade tem de 9 a 10 linhas e de 9 a 10 colunas, contadas de forma independente; 9×10 e 10×9 também são aceitos. Cada item de `words` traz `cells`, a trilha em ordem de leitura como pares `[linha, coluna]` a partir de zero, com uma célula por letra. O validador exige:

- passos entre os 8 vizinhos de uma célula, sem repetir célula na mesma palavra nem entre palavras;
- cobertura total: cada célula da grade pertence a exatamente uma palavra;
- nenhum passo diagonal cruza outro em X dentro do mesmo quadrado 2×2, na mesma palavra ou entre palavras;
- letras da grade ao longo de `cells` iguais a `word`;
- de 6 a 9 palavras, contando o spangram;
- exatamente uma palavra com `is_spangram: true`, cuja trilha toca a primeira e a última linha ou a primeira e a última coluna;
- `puzzle_id` igual ao SHA-256 do JSON canônico sem o próprio `puzzle_id`.

A regra do cruzamento em X mantém as trilhas legíveis quando a interface as desenha. Relaxar a regra depois não invalida artefatos publicados.

Palavras do tema exigem `id` (QID), `canonical_name` e `evidence` com revisão e URL https. As duas legendas de `labels` precisam normalizar para `word`.

O spangram declara `spangram_kind`, campo que só ele tem. Com `entity`, o spangram nomeia uma entidade, como o grupo de um tema de elenco. Ele leva então `id`, `canonical_name` e `evidence`, e as duas legendas normalizam para `word`. Com `theme`, o spangram é uma expressão do tema sem afirmação própria, como num tema de década. Os três campos de entidade ficam ausentes e basta uma legenda normalizar para `word`, porque a grade usa uma grafia só para os dois idiomas. As afirmações publicáveis ficam nas palavras do tema.

A unicidade da solução cabe ao gerador; o validador confere apenas a estrutura. O fixture fictício `tests/fixtures/strands_puzzle_valid.json` mostra uma grade 9×9 com seis integrantes e o grupo como spangram `entity`.

### Gerador do Strands

```bash
python -m kpop_scraping.strands_cli --database data/kpop.db --date 2026-11-01 --verify --output /tmp/strands.json
# Palavras, descartes com motivo e tamanhos de grade que cada tema consegue cobrir
python -m kpop_scraping.strands_cli --database data/kpop.db --list-themes
# Benchmark de fechamento e tempo por tamanho de grade
python -m kpop_scraping.strands_benchmark --database data/kpop.db
```

O gerador abre o SQLite somente para leitura e monta uma grade 9×9 por padrão (`--rows` e `--cols` aceitam 9 ou 10). A seed padrão é `kpop-strands-daily-<data>`; a mesma base, seed, data e dimensões produzem o mesmo arquivo, porque o esforço de busca é limitado por contagem de nós. Os temas são elencos de integrantes atuais e antigos documentados por evidência de integração, com o nome do grupo como spangram `entity`, e as décadas de formação 1990, 2000 e 2010, com spangram `theme` em grafia pt-BR. Um tema só entra quando as letras de 5 a 8 palavras mais o spangram somam a área exata da grade e o spangram tem letras para ligar dois lados opostos. Nomes com menos de 3 letras ou com letras fora do alfabeto latino são descartados com motivo.

Antes de publicar, `enumerate_strands_solutions` acha todas as trilhas de cada palavra do tema, com poda por prefixo, e a grade só sai quando existe uma única escolha de trilhas disjuntas para essas palavras. A enumeração tem orçamento determinístico de 100000 nós, compartilhado entre prefixos e combinações de trilhas. Exceder esse orçamento interrompe a geração com `StrandsGenerationError`, sem prova de unicidade. O prazo é verificado durante as buscas e antes da saída; leituras SQLite são verificadas antes e depois da chamada. Palavras fora do tema não entram na prova. `--verify` refaz a prova a partir do JSON. Sem tema viável, sem grade única dentro do orçamento ou ao passar de `--time-limit` (30 s), a CLI sai com código 1 e `StrandsGenerationError`. No runner diário o mesmo erro omite só o Strands e deixa os demais jogos do dia. A seed do dia é `kpop-strands-daily-<data>`. Na base da medição registrada, só a década de 2010 e o elenco de Girls' Generation cobrem uma grade 9×9. O embaralhamento por seed permite repetir temas em dias consecutivos; números e limites em [Benchmark do gerador Strands](strands-benchmark.md). `--require-strands` no `web_publish --verify` torna o arquivo obrigatório; sem a flag, a ausência passa quando `daily-set.json` a explica.

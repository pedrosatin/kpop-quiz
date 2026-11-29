# ADR 055. Arquivo de dias anteriores, piloto no Conexões

## Status

Aprovado em 2026-11-29. Decisão A8 do conselho da auditoria de 28 e 29/11/2026, depois do dia perdoado ([ADR 054](054-dia-perdoado-por-sequencia.md)).

## Contexto

Quem chega por um diretório joga o tabuleiro do dia e não tem mais nada daquele jogo. Só a Grade e a Cruzadinha guardavam publicações datadas, e eram registros de identidade, não o tabuleiro. O Conexões sobrescrevia `connections.daily.json` todo dia. Ele é o piloto porque é a página com sinal de busca em inglês e a que foi enviada aos diretórios.

## Decisão

### Publicação

Cada tabuleiro do Conexões sai também como `connections.<data>.json`, com os mesmos bytes de `connections.daily.json`. As cópias se acumulam em `web/public/data/`, como os registros da Grade e da Cruzadinha; em `next/` fica só a do dia seguinte. Um set publicado antes desta mudança ganha a cópia do próprio dia quando uma execução o mantém ou promove. Os dias anteriores à mudança não são reconstruídos a partir do histórico do git.

O verificador dos artefatos diários (`web_publish --verify`) confere toda cópia datada presente: esquema do Conexões, data igual à do nome e, para o dia do set, o mesmo tabuleiro de `connections.daily.json`. O job de publicação do cron roda o mesmo verificador com `--require-daily-archives`, que exige a cópia datada de cada jogo diário presente no set (a flag `--require-connections-archive` do piloto continua válida só para o Conexões). O gate do deploy (Pages e staging) não exige a cópia, para que o primeiro deploy depois desta mudança não dependa do cron.

### Páginas

`/pt-br/conexoes/arquivo/` e `/en/connections/archive/` são indexáveis, entram no sitemap e listam os dias publicados, do mais recente ao mais antigo. A lista vem dos arquivos datados que o build encontra; carregada a página, ela tira o dia que ainda é hoje em São Paulo. Cada dia tem página própria (`/pt-br/conexoes/arquivo/<data>/`, `/en/connections/archive/<data>/`), com `noindex`, canonical para a própria URL e sem dados estruturados. A página do jogo e a tela de fim do desafio do dia levam ao arquivo. A página de um dia que ainda é hoje manda o jogador para a página do jogo.

### Partida

A partida de dia antigo é jogo livre. Ela soma uma vez por data em `played` e `won` (marca `archive-<data>`) e não grava data: não mexe na sequência geral, na sequência do jogo, no dia perdoado, em `lastPlayedDate` nem no set do dia. Se a data já contou como desafio do dia, a partida do arquivo não conta de novo. O evento de analytics sai com `daily: "no"`. O compartilhamento mantém o `#N` daquele dia e aponta para a página do dia.

## Alternativas consideradas

### Uma página só com a data na query

Gera um arquivo em vez de dois por dia, mas o canonical com query é frágil e a lista não teria links rastreáveis para cada dia.

### Reconstruir os dias antigos pelo histórico do git

Os 69 tabuleiros de 17/09 a 28/11/2026 passam no esquema atual, mas alguns foram servidos com problemas conhecidos (partição ambígua, ADR 039) e o arquivo viraria vitrine deles. A decisão de reconstruir fica para o operador.

### Exigir a cópia datada no gate do deploy

Quebraria o deploy de um master cujo dia publicado ainda não tem cópia. A exigência fica no job do cron, que roda depois do runner.

## Consequências

No piloto do Conexões, cada dia acrescentava 3 arquivos: a cópia datada (cerca de 7,5 KB) e as duas páginas do dia (cerca de 123 KB cada, 24 KB com gzip). Com os oito jogos diários do runner, cada dia acrescenta 24 arquivos (8 cópias datadas + 16 páginas do dia); as 16 listas do arquivo são fixas. O Cloudflare Pages aceita 20.000 arquivos por deploy no plano gratuito; a medição está no ticket 03.

# ADR 062. Bloqueio de bots de treino no robots.txt

## Status

Aceita em 2026-12-19. Altera a política de rastreio da [ADR 018](018-seo-llm-indexing.md) e da [ADR 022](022-renderizacao-e-texto-indexavel.md), que liberava todos os agentes.

## Contexto

O `robots.txt` de produção permitia qualquer agente. O operador decidiu recusar a coleta para treino de modelos e manter o site aberto à busca e aos assistentes que leem uma página a pedido de uma pessoa. A referência é a lista que a Cloudflare gerencia em `palpitae.com.br`, do mesmo operador.

## Decisão

1. **Bloqueio por agente.** `web/src/lib/robots.ts` gera um grupo `Disallow: /` para cada um dos 32 agentes de `web/src/data/blocked-crawlers.json`, cópia da lista de referência sem alteração.
2. **Sinal de uso.** O grupo `User-agent: *` declara `Content-Signal: search=yes,ai-train=no,use=reference`.
3. **Busca e fetchers de usuário continuam liberados.** Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot e Perplexity-User seguem o grupo `*`, com `Disallow: /data/next/` e `Allow: /`. O Markdown da [ADR 061](061-markdown-por-rota-gerado-no-build.md) continua disponível para eles.
4. **Homologação não muda:** `Disallow: /` para todos.
5. **Travas.** `robots.test.ts` confere os 32 bloqueados, os agentes liberados e que nenhum agente aparece em dois grupos. `seo:verify` exige no `dist` exatamente os agentes da lista, com as regras e o `Content-Signal` esperados. O teste tem a própria cópia da lista: mudá-la pede alterar os dois lugares.

## Efeitos além do treino

Alguns agentes da lista fazem mais do que coletar para treino:

- `Google-Extended` também controla o uso do conteúdo como apoio a respostas do Gemini fora da Busca. Não afeta a inclusão nem a posição no Google.
- `Baiduspider` é o rastreador da busca do Baidu. O site sai desse buscador.
- `GoogleOther` é um rastreador genérico do Google, sem efeito em um produto específico.
- `Google-CloudVertexBot` só rastreia a pedido do dono do site, para agentes do Vertex AI.
- `Amazonbot` e `meta-externalagent` combinam treino com melhoria de produtos.
- `Applebot-Extended` só controla treino. O `Applebot`, da busca da Apple, continua liberado.

## Alternativas consideradas

- **Manter tudo liberado:** não atende à decisão do operador.
- **Bloquear na borda da Cloudflare:** impede o acesso de quem ignora o `robots.txt`, mas depende do painel, fora do repositório. Pode se somar a esta decisão.
- **Lista própria, só com agentes de treino puro:** preservaria o Baidu, mas divergiria da política já adotada pelo operador.

## Consequências

- O `robots.txt` é um pedido. Agentes que o ignoram continuam com acesso.
- O bloqueio vale para coletas futuras e não retira o que já foi coletado.
- O Search Console pode acusar `Syntax not understood` na linha `Content-Signal`, segundo a Cloudflare. As outras regras continuam válidas.
- A lista não se atualiza sozinha quando a Cloudflare muda a dela.

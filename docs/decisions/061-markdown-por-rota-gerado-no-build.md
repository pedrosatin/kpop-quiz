# ADR 061. Markdown por rota gerado no build

## Status

Aceita em 2026-12-19.

## Contexto

A ADR 018 publicou `web/public/llms.txt` e um Markdown por rota em `web/public/llms/`, escritos à mão. Os 22 arquivos eram curtos e já divergiam do site: não traziam o FAQ, as fontes por jogo nem os fatos com revisão, e cada mudança de texto na página exigia lembrar de editar o resumo. Crawlers e fetchers de IA que leem o Markdown recebiam menos do que a página diz, e nada impedia que dissessem outra coisa.

O site é estático no Cloudflare Pages ([ADR 013](013-cloudflare-pages.md)). O Pages serve `.md` como `text/markdown; charset=utf-8` pela extensão.

## Decisão

1. **O Markdown nasce das mesmas strings do HTML.** `web/src/lib/route-markdown.ts` recebe uma rota e devolve o Markdown com o H1 visível, a URL canônica, a URL no outro idioma, o intro e o conteúdo estático da página na ordem dela: passos de como jogar, `GameAbout` inteiro (com um `###` por pergunta do FAQ), jogos relacionados, a visão geral da home, as seções da página de grupo (fatos com o link da revisão, integrantes, ex-integrantes com nota) e as fontes e licenças do rodapé. Não há frase nova de conteúdo, só rótulos curtos como `Canonical:`. O U+2011 vira `-`.
2. **Uma URL por rota, as mesmas de antes.** `web/src/pages/llms/[slug].md.ts` gera `/llms/<seoRouteSlug>.md` para cada rota de `INDEXABLE_SEO_ROUTES`. `web/public/llms/` foi apagado.
3. **`llms.txt` gerado** por `web/src/pages/llms.txt.ts` no formato do llmstxt.org, com uma linha por rota: título e descrição do `meta` da página, a URL HTML e a do Markdown. A seção de proveniência e licença mantém o texto anterior.
4. **Textos compartilhados saem do layout.** A frase de fontes do mapa, os rótulos de Wikidata e Wikipedia, os jogos relacionados e o rótulo da revisão dos fatos passam a ficar em módulos usados pelo HTML e pelo Markdown. O HTML não muda.
5. **Descoberta e canônica.** `BaseLayout.astro` emite `<link rel="alternate" type="text/markdown">` só nas páginas indexáveis de `INDEXABLE_SEO_ROUTES` (privacidade, 404 e arquivo de dias ficam sem). `web/public/_headers` tem uma regra por `.md` com `Link: <URL HTML>; rel="canonical"`, para o Markdown não competir com a página na busca. São 22 regras, abaixo do limite de 100 do Pages.
6. **Travas.** Um teste compara as regras de `_headers` com `INDEXABLE_SEO_ROUTES` nos dois sentidos. `seo:verify` (`web/scripts/markdown-twin.mjs`) exige que cada título, parágrafo, item de lista e link do conteúdo estático do HTML (introdução, texto do jogo ou do grupo, outros jogos e fontes do rodapé, fora das ilhas Astro) tenha uma linha própria e igual no `.md` da rota, com o mesmo destino nos links, que o `.md` não traga linha ausente da página, que o HTML tenha exatamente um link `text/markdown` para um arquivo existente no `dist` e que nenhuma outra página o tenha.

## Alternativas consideradas

- **Negociação por `Accept` ou `User-Agent` na mesma URL:** exige uma Pages Function em toda página, tira o site do modo estático e depende de listar agentes. O Markdown for Agents da Cloudflare faz isso na borda, mas só existe em plano pago.
- **Só `llms.txt` com resumos manuais:** é o que havia, e os resumos divergem do site.
- **`llms-full.txt`:** duplica todo o conteúdo num arquivo grande, sem URL por página para citar.

## Consequências

- Mudar um texto da página muda o Markdown no mesmo build; a trava do `seo:verify` reprova o build se o `.md` perder texto do HTML.
- O Markdown cobre só o texto estático. Tabuleiros, perguntas do dia e resultados são ilhas interativas e não entram.
- Cada rota nova entra sozinha no `llms.txt`, no `.md` e no `seo:verify`, mas precisa de uma regra em `_headers`; o teste aponta a que faltar.
- A agenda oficial da YG, que o resumo antigo do mapa citava com URL, não existe no texto do site e por isso não aparece mais no Markdown.

# Privacy, analytics, and indexing

What the site measures, what it asks consent for, and what search engines read.

Production pages include the Cloudflare Web Analytics beacon only when `PUBLIC_CF_BEACON_TOKEN` is set at build time; the staging build never includes it. What is collected: page URL, referrer, and coarse device/geo aggregates in the Cloudflare dashboard. What is not collected: no cookies, no personal data, no cross-site tracking.

Google Analytics 4 loads only after explicit opt-in through the consent banner, which appears solely in production builds with `PUBLIC_GA4_ID` set. Accepting stores `accepted` in localStorage (`kpop-quiz-consent`) and loads `gtag`; rejecting stores `rejected` and nothing from Google loads. The "Preferências de privacidade" button in the footer remains available after either choice. It reopens the banner, and choosing "Recusar" ("Decline" in English) disables future GA4 measurement in the current visit and later visits. At 360x740, 390x664 and 390x844 with the default font size, the open banner is at most 130px tall: plain-language copy asking about Google cookies to count how many people play (and noting the game works the same if declined), the privacy policy link, and "Recusar"/"Aceitar Google Analytics" ("Decline"/"Accept Google Analytics" in English) side by side with the same style. Cloudflare Web Analytics stays cookieless and is documented on the privacy policy pages rather than in the banner. It stays fixed at the bottom and publishes its height as `--consent-banner-height`, so the sticky action bars sit above it and the boards subtract it. The banner is in the static HTML, and the stylesheet shows it only while `<html>` has `data-consent-pending`. A script in the head sets that attribute when no choice is stored, and a script right after the banner writes its height, both before the first paint, so the boards reserve their final height before any island hydrates (`e2e/consent-first-paint.spec.ts` holds the island scripts to check it). Without JavaScript the banner stays hidden, since GA4 cannot load either. The page reserves the same height at its end, and keyboard focus scrolls clear of the banner. Keyboard focus also stops above the sticky action bar. The bar's height is `--game-actions-height`, described with `components.css` in [the styles table](web-interface.md#styles). The dual setup is recorded in [ADR 017](decisions/017-web-analytics.md). Both IDs end up in every built page, so `pages.yml` reads them from repository variables, `${{ vars.PUBLIC_GA4_ID || secrets.PUBLIC_GA4_ID }}` and the same for `PUBLIC_CF_BEACON_TOKEN`; the secret of the same name is only the fallback until the variable exists ([ADR 040](decisions/040-integridade-da-cadeia-de-publicacao.md)). To finish the move, create the repository variables `PUBLIC_GA4_ID` and `PUBLIC_CF_BEACON_TOKEN` with the values of the current secrets, check that the next production build still has the beacon and the banner, and then delete both secrets. Until each ID is configured, production builds ship without that beacon by design.

The post-game rating posts the vote and the optional comment straight to `tbbc.app`, without cookies or a referrer. The privacy pages in both languages say so, and a test requires them to name every third-party host the policy lets the page connect to. See [Feedback do quiz](feedback.md). After a confirmed vote, the comment receives focus only when focus is on the document body. External controls keep focus, including during a programmatic vote.

The offline `web/e2e/feedback-focus.spec.ts` builds its own rating-enabled output with analytics disabled, uses frozen quiz fixtures without published manifests, intercepts the rating response, and compares normal voting with external focus before and during the request.

Production sends its Content Security Policy as a header from `web/public/_headers`. `npm run csp:verify` fails when that file has only `Content-Security-Policy-Report-Only`, which blocks nothing, when an inline script's SHA-256 is missing from `script-src`, or when an external script comes from a source the policy does not allow. `script-src` admits Google Tag Manager only at `https://www.googletagmanager.com/gtag/js`, the loader the consent banner requests. GitHub Pages ignores `_headers`, so a build with a base path, which `ASTRO_BASE` gives the staging build, gets the same policy in a `<meta http-equiv="Content-Security-Policy">` tag right after `<meta charset>` in every page. That copy leaves out the analytics hosts, which staging never loads, and `frame-ancestors`, which browsers ignore in a meta tag. The build then checks every page against both the header and the copy. It fails if an inline script's hash is missing or an external script comes from a source either policy leaves out, so an analytics `<script src>` in a staging page fails the build. Staging therefore has no clickjacking protection, and it also lacks HSTS and `X-Frame-Options`, which GitHub Pages does not let a site set. The quiz, grid, connections, name guess, timeline, word search and map validators check published URLs with `isHttpsUrl` in `web/src/lib/https-url.ts`, which parses each URL with `new URL` and accepts only https with a host. That covers evidence `source_url`, the map game's `musicbrainz_event_url`, and licensed media `asset_url` and `license_url`. Crossword and code groups keep stricter checks of their own. `kpop_scraping/media_registry.py` and `schemas/licensed-media-v1.json` also require https for media. See [ADR 041](decisions/041-csp-de-homologacao-e-urls-https.md).

For search and LLM indexing, production serves `sitemap.xml` (38 canonical routes: ten games, the Stray Kids group landing and every daily-game archive list in both languages, each with `xhtml:link` language alternates and English `x-default`), a `404.html` page with `noindex` that Cloudflare Pages returns with HTTP 404 for unknown paths, an environment-aware `robots.txt` (staging answers `Disallow: /`; production blocks 32 AI-training and other listed crawlers and keeps search engines and user-triggered fetchers allowed, ADR 062), canonical URLs with `hreflang` (`pt-BR`/`en`/`x-default`), per-route titles and descriptions, Open Graph and Twitter tags with a 1200x630 card per route (`summary_large_image`, PNGs in `web/public/og/` regenerated by `npm run og:generate`), and a generated `llms.txt` and, for each of the 22 indexable routes, a generated Markdown twin at `/llms/<slug>.md` that repeats the page's static text (served with `Link: rel="canonical"` to the HTML page, and announced by `<link rel="alternate" type="text/markdown">` in the page head; ADR 061). JSON data files under `/data/` are excluded from the sitemap and carry `X-Robots-Tag: noindex`; `robots.txt` leaves them crawlable so Google can render the game islands and read that header. Every game route has a K-pop H1 and a static block under the game (`GameAbout.astro`, copy in `web/src/i18n/game-about.ts`) with How to play, data sources and FAQ sections. Every game's shared result opens with `K-pop Quiz #N · <Jogo>` (the daily challenge number from the artifact date) and ends with the production URL of the game in the player's language tagged `?s=<game>` (for example `?s=grid`, `?s=connections`, `?s=word-search`, `?s=crossword`, `?s=code`); the share sheet and the clipboard both get the whole text with the link on the last line, and the share sheet receives no separate `url` field. "Compartilhar o dia" / "Share the day" opens instead with `K-pop Quiz · <date>` (the São Paulo reference day, written in the player's language), lists each game's result without its `#N` and ends with one `?s=quiz` link. After consent, the banner maps `?s=` to the standard GA4 campaign fields. The body keeps the score, emoji grid and the link, without spoilers. Player-facing group labels keep the spelling the source published: no casing is inferred from `canonical_name`, because neither side is a proven authority (`ATEEZ`/`Ateez`, `tripleS`/`TripleS` and `izna`/`Izna` differ only by case and stay as published). They strip a trailing Wikipedia-style disambiguator such as `(grupo)`, `(banda)`, `(grupo musical)`, `(band)` or `(girl group)` only when that short form stays unique among the labels shown together. The page does that for each set it shows at once: the Grid pool, the Connections items, the Word Search words and the Group code symbols; a label shown alone is never stripped. A spelling changes only through an entry in `web/src/data/display-label-overrides.json`, read by the page; an entry names the QID and locale, the exact published label it replaces and evidence with a pinned revision, and it stops applying if the published label changes. The only entry is `shinee` (pt-BR, Q269836) → `SHINee`, backed by the English Wikipedia lead of revision 1374819748 ("stylized as SHINee") and the Wikidata revision 2550137162, whose `en` label is `SHINee`. No generator cleans labels: every artifact publishes them as collected, so `dataset_version`, `puzzle_id`, `grid_id` and the code-groups draw do not depend on display cleanup. Name Guess shows one target, so no peers prove a short form unique: its result keeps the published label (`Tahiti (banda)`) and applies only reviewed overrides, as for any label shown alone. Its `puzzle_id`, the key of the browser saves, is the SHA-256 of the canonical payload without `puzzle_id`; `validate_name_guess_puzzle` recomputes it, so editing a label or any other published field without sealing a new id is rejected. Every name-guess artifact in the repository history already satisfies this, so older artifacts, their ids and their saves are unaffected. QIDs, answer keys and alias search stay on the raw published names; Boyfriend/`BF` stay as published when the strings differ. After a production deploy triggered by a code change, `pages.yml` sends the sitemap URLs to IndexNow with the public key in `web/public/<key>.txt`; a failed ping only logs a warning. The strategy is recorded in [ADR 018](decisions/018-seo-llm-indexing.md), [ADR 020](decisions/020-pagina-404-e-sitemap.md), [ADR 021](decisions/021-cartoes-og-e-link-no-compartilhamento.md), [ADR 022](decisions/022-renderizacao-e-texto-indexavel.md), [ADR 044](decisions/044-raiz-301-para-pt-br.md) and [ADR 045](decisions/045-paginas-de-grupo.md). The quiz landing pages also render a linked guide to all ten games and explain quiz settings and source review. Each page's `x-default` points to its English equivalent. The sitemap omits `lastmod` until reliable dates of significant modification are available for each route; the build date does not establish when a page's content last changed. Game pages also link to two related games with descriptive anchors. `WebApplication` JSON-LD identifies each game by its canonical URL and page language; quiz landing pages declare the site name through `WebSite` JSON-LD. The domain root answers `301` to `/pt-br/` via `web/public/_redirects` on Cloudflare Pages ([ADR 044](decisions/044-raiz-301-para-pt-br.md)); staging ignores `_redirects` and the staging root 404s, which stays acceptable because staging is noindex. Search Console verification and sitemap submission remain operator steps.

## Feedback do quiz

O piloto de feedback após uma partida concluída do quiz, sua configuração e rollback estão descritos em [Feedback do quiz](feedback.md).

## Game measurement with GA4

When production has `PUBLIC_GA4_ID` configured and the visitor accepts analytics,
quiz, grid, connections, name-guess, word-search, timeline, map and code emit
these events:

- `game_start` records the first game action in a round. This is Start in Quiz,
  a tile selection in Connections, a valid letter in Guess, a selection of at
  least two cells in Word Search, reordering or submitting Timeline, an answer
  in Map, an attempt in Grid, or a position choice in Code. Giving up also
  starts an untouched round.
- `game_complete` records finishing or giving up after an interaction in the
  current visit, once per round. Opening a saved result emits neither start nor
  completion. A saved round restored later in the same visit, such as the
  general quiz opened from the daily result, sends no `game_start` and sends
  `game_complete` when it ends, as it would on a new visit.
- `share` records successful native sharing or clipboard copy. Cancellation,
  failure and manual text selection do not count. `method` is `native` or
  `clipboard`, `content_type` is `game_result`, and `item_id` is the fixed game key.
  See [Google's share event contract](https://developers.google.com/analytics/devguides/collection/ga4/reference/events#share).

All events include `game` with one of the eight keys above and `locale` with
`pt-BR` or `en`. Quiz also includes `mode`, either `assisted`, `standard` or
`expert`. Events contain no answers, artist names, shared text, user IDs or
puzzle IDs.

`game_start` and `game_complete` also include `daily`: `yes` for the day's
challenge, `no` for the general Quiz and for a replay of a board already
finished. `game_complete` also includes:

- `outcome`: `win`, `loss` or `give_up`. A give-up counts as `give_up` even with
  a winning score. Word Search and Crossword have no loss. The other games use the win rule of their stats; Map counts a round
  with at least half the dates right as a win, the same rule as its stats.
- `days_since_last`: `first`, `0` (another round the same day), `1`, `2-7` or
  `8+`. It compares the game's last recorded date, read before this round is
  saved, with the current day in Sao Paulo. A stored date ahead of that day
  sends no value.
- `streak_bucket`: `0` (no active streak), `1`, `2-3`, `4-7` or `8+`, from the
  game's streak after this round is saved.

Both bands are computed in the browser from `player-stats`. Map sends neither,
although it records its stats. A change to the streak or last-date rules in `player-stats`
changes what the bands mean from that release on.

Register `game`, `locale`, `mode`, `daily`, `outcome`, `days_since_last` and
`streak_bucket` as event-scoped dimensions in GA4 to compare them.

Restored partial games with saved attempts or progress consume the start without
sending it again. Finishing one during the current visit can emit completion.
Transient selections and letters are not saved, so reloading after those actions
cannot identify an earlier start. Play again resets deduplication. Activity before
consent is never queued or replayed, and revoking consent stops events.
Measurement requires the production consent banner. An empty measurement ID or
staging pages without the banner emit no events, even with saved acceptance and
another `gtag` function present.

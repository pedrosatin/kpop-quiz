# Development

Requirements, commands, tests and CI of the collector and the web interface.

## Requirements

- Python 3.11 or newer
- Node.js 24.15 or newer within the 24.x release line for the web interface
- Internet access to run the collector

The collector uses only the Python standard library. The daily reference date is the date in São Paulo (`America/Sao_Paulo`); without that time zone, generation stops with an error instead of falling back to UTC. Where the system has no time zone database (Windows, minimal containers), `pip install -r requirements.txt` adds `tzdata`.

Every HTTP request goes through `kpop_scraping/http_request.py`, which refuses a request without a positive timeout or without a `User-Agent` that carries a contact URL or e-mail. Retries, rate limits and `maxlag` stay in each client. The same module reads at most 64 MiB of a response body, the value of `DEFAULT_MAX_RESPONSE_BYTES`, and a caller can pass another limit in `max_bytes`. It also refuses a redirect from https to any other scheme. Both raise `ResponseRefusedError`, which the collector reports as a failed run. The largest bodies the pipeline stores are Wikidata country entities. On 2026-11-14 the 24 `country-v1` snapshots added up to 17 MB, and the largest, Q30, to 1.6 MB. One `wbgetentities` batch asks for up to 50 entities. `tests/test_pipeline_rules.py` fails when `urlopen` appears outside that module, or when importing a `kpop_scraping` module opens a connection or a SQLite database.

## Quick start

```bash
python3 -m venv .venv
source .venv/bin/activate
python main.py --limit 10
```

This creates `data/kpop.db`, writes snapshots to `data/raw`, and exports `data/catalog-report.csv`. Drop `--limit 10` to walk through the whole category.

The snapshot directory can live outside the database folder:

```bash
python main.py --limit 10 --database /tmp/kpop.db --raw-dir /tmp/kpop-raw
```

Use a custom identifier for recurring runs:

```bash
python main.py --user-agent "kpop-quiz/0.1 (https://your-site.example/contact)"
```

## Commands

```bash
python main.py --help
python main.py --limit 3 --database /tmp/kpop-quiz.db
python main.py --limit 3 --catalog-report /tmp/kpop-catalog.csv
python main.py --limit 45 --database /tmp/kpop.db --facts-limit 30 --facts-report /tmp/kpop-facts.csv
python main.py --limit 45 --database /tmp/kpop.db --releases --release-group-limit 10 --release-report /tmp/kpop-releases.csv
python main.py --limit 60 --database /tmp/kpop.db --releases --release-group-limit 25 --release-group-offset 25
python main.py --facts --releases --release-rotate --database /tmp/kpop.db
python -m kpop_scraping.group_relevance_cli --database /tmp/kpop.db --reference-date 2026-09-21 --user-agent "kpop-quiz/0.1 (https://your-site.example/contact)"
python -m kpop_scraping.group_relevance_score_cli --database /tmp/kpop.db
python -m kpop_scraping.quiz_cli --database /tmp/kpop.db --output /tmp/questions.json --report /tmp/quiz-report.json --session-output /tmp/session.json --seed round-1 --timer-seconds 20
python -m kpop_scraping.web_publish --database /tmp/kpop.db --output-dir web/public/data --seed web-launch-v1 --timer-seconds 20
python -m kpop_scraping.web_publish --output-dir web/public/data --verify
python -m unittest discover -v
python -m compileall -q .
```

CI runs the same `unittest` tests through pytest and pytest-xdist, one worker per vCPU, with the versions and hashes pinned in `requirements-ci.txt` (including `hypothesis` for parser property tests and `jsonschema` for published-artifact checks against `schemas/`; without those packages the matching tests skip). To run them the same way locally: `pip install --require-hashes -r requirements-ci.txt`, then `python -m pytest tests -n 4 --durations=20`. The artifact → schema map lives in `schemas/artifact-map.json` and is shared by the Vitest suite and `tests/test_published_schemas.py` ([ADR 053](decisions/053-schemas-como-fonte-validacao-nos-testes.md)).

`python main.py` exits with `0` when the run finished, `75` when a transient error stopped it and `65` for any other handled failure. [Database rebuild and fallback](daily-publication.md#database-rebuild-and-fallback) lists what each code means for the daily job. When Wikipedia or Wikidata answers `maxlag`, the run waits out the lag for up to 15 minutes in total; `MAXLAG_BUDGET_SECONDS` changes that budget (`0` gives up on the first `maxlag`).

## Web interface

The static interface uses Astro and Preact. The production build produces the `/pt-br/` and `/en/` routes at the site root. Both home pages open on "Quiz e jogos de K-pop" / "K-pop quiz and games": the day's progress, the daily Quiz featured with a "Jogar" / "Play" button that starts it in place ("Usar Quiz geral" switches the theme inside the card, which says where a saved general round stopped, and "Personalizar" opens the full setup), and the other nine games as cards with their state. Every page has a one-row header whose "Jogos" / "Games" button opens the ten games as a bottom sheet on phones and a popover from 48rem; the list is in the static HTML as links, and before hydration the button links to the home list ([ADR 059](decisions/059-navegacao-e-pagina-inicial-com-os-jogos.md)). Opening `/` responds with a permanent redirect to `/pt-br/` on Cloudflare Pages ([ADR 044](decisions/044-raiz-301-para-pt-br.md)). The site is published on Cloudflare Pages at <https://kpopquiz.online> (with `kpopquiz.pages.dev` as the platform URL). A push to the `dev` branch deploys a staging build to GitHub Pages at <https://pedrosatin.github.io/kpop-quiz/pt-br/>. The staging workflow sets `ASTRO_SITE` and `ASTRO_BASE`, so page and asset URLs start with `/kpop-quiz/`. The browser validates the manifest, the SHA-256, and the session contract before starting the quiz.

```bash
cd web
npm ci
npm test
npm run build
ASTRO_SITE=https://pedrosatin.github.io ASTRO_BASE=/kpop-quiz npm run build  # staging build under /kpop-quiz/
npm run playwright:install   # Chromium once per machine
npm run test:e2e             # builds via pretest, then full Chromium suite on dist/
npm run test:e2e:ci          # full Chromium suite on an existing dist/ (no rebuild)
npm run test:e2e:boot        # Chromium boot smoke only
npm run test:e2e:playthrough # Chromium pt-BR playthroughs only
npm run test:e2e:nightly     # Firefox + WebKit boot smoke
npm run test:e2e:staging     # Chromium suite against staging, without @local-build tests
npm run test:e2e:prod        # Chromium suite against https://kpopquiz.online, without @local-build tests
```

### Security overrides

In `web/package.json`, SVGO and the Preact prerender plugin need overrides for
`css-what` and `domutils` because their selector libraries still request older
major versions. Stryker requests `minimatch` 10 and its `typed-rest-client`
dependency pins `qs` 6.15.1. Revisit each override when its parent updates.
After removing one, refresh the lockfile and run `npm ci`, `npm audit`,
`npm test` and `npm run build` in `web/`. The Stryker dry-run
(`npm run test:mutation -- --dryRunOnly`) also fails on `master` under the
mutation runner (environment-sensitive cases); keep it as a separate gate,
not as a blocker for these overrides.

### End-to-end tests

On mobile, the Quiz keeps a scrollable question area above its sticky actions.
Long feedback and source details scroll independently without covering answers.
`cd web && npx playwright test --config playwright.quiz-layout.config.ts` checks
PT/EN at 360, 390 and 1280 pixels with consent open and rejected. It creates a
separate local build with a fictitious GA4 ID and blocks external browser requests;
it does not require analytics credentials or replace the production artifact.

Playwright's Chromium gate runs boot smoke plus pt-BR playthroughs. The gate covers game routes and privacy in pt-BR and EN.

Boot for games checks HTTP 200, the shell, a setup or start CTA, and a visible board (or Grid missing+retry when the daily artifact is absent). Privacy boot checks the shell and privacy content only.

Playthroughs are pt-BR only. They drive each of the six board-and-question games to `game-result`. Connections and Name Guess lose or exhaust wrong guesses. Word Search completes from daily JSON coordinates. Quiz and Map take any-answer paths through to the end. Timeline submits the default order. Grid fills when the artifact exists, else uses the missing+retry UI. Both specs seed `kpop-quiz-consent` to `rejected` so the GA4 banner does not block the suite. The group code game has its own spec, `code.spec.ts`, in both languages.

Locally, `npm run test:e2e` runs `pretest:e2e` first, which builds `dist/`. CI already has a build, so the workflows call `npm run test:e2e:ci` against that artifact. Do not use `test:e2e` in CI, because pretest would rebuild. Narrower scripts are `test:e2e:boot` and `test:e2e:playthrough`.

The Code feedback spec has three build contracts selected with `CODE_FEEDBACK_ENV`: `banner` requires the real consent island and runs open/rejected banner cases; `root` requires no GA4 or banner and, by default, no Cloudflare beacon; `staging` requires a path prefix, no analytics or banner, and `noindex`. All three exercise PT/EN at 360, 390 and 1280 pixels. A mismatched build fails its contract assertions.

The default is `staging` when `ASTRO_BASE` or `BASE_URL` has a prefix, otherwise `root`. The nightly workflow runs all three contracts with dummy IDs where needed, without retries or secrets. The full-suite jobs select the contract for their built artifact. The nightly build declares `CODE_FEEDBACK_CF_BEACON=true` when it includes the independent Cloudflare beacon; staging always forbids it.

For local reproduction, run each build and its browser check sequentially from `web/`. An empty ID removes analytics; a dummy ID renders the real banner only at the root. External requests in this spec are aborted unless their exact origin matches the target, including scheme and port. The known puzzle is intercepted only at the target's prefixed data paths.

```bash
ASTRO_BASE= PUBLIC_CF_BEACON_TOKEN= PUBLIC_GA4_ID=G-CODEFEEDBACKTEST npm run build
CODE_FEEDBACK_ENV=banner BASE_URL=http://127.0.0.1:4321/ npx playwright test e2e/code-visible-feedback.spec.ts --project=chromium --retries=0 --workers=1
ASTRO_BASE= PUBLIC_CF_BEACON_TOKEN= PUBLIC_GA4_ID= npm run build
CODE_FEEDBACK_ENV=root BASE_URL=http://127.0.0.1:4321/ npx playwright test e2e/code-visible-feedback.spec.ts --project=chromium --retries=0 --workers=1
ASTRO_SITE=https://example.test ASTRO_BASE=/kpop-quiz PUBLIC_CF_BEACON_TOKEN=staging-guard-dummy-token PUBLIC_GA4_ID=G-STAGINGGUARD npm run build
ASTRO_BASE=/kpop-quiz CODE_FEEDBACK_ENV=staging BASE_URL=http://127.0.0.1:4321/kpop-quiz/ npx playwright test e2e/code-visible-feedback.spec.ts --project=chromium --retries=0 --workers=1
```

On PRs that touch the web paths and on pushes to `master`, `pages.yml` runs the boot smoke and the playthroughs (`test:e2e:smoke`) against the `dist/` of the build job, without building again. The Python check (skipped on PRs), Vitest and the production build with the SEO and CSP checks run in the same workflow. On `master`, `deploy` waits for all of them and publishes that same `web-dist` artifact. After a push to `master` deploys production, `smoke-prod` runs the boot smoke against `https://kpopquiz.online`. Pushes to `dev` run the full suite before and after the staging deploy. Draft pull requests run no checks. A red post-prod suite fails the workflow. That is the alert. There is no automatic rollback, so fix or roll back by hand.

A run against a published site leaves out the tests tagged `@local-build` (`web/e2e/target.ts`). Those tests serve a fixture build of the checkout, such as the consent build behind most of `quiz-clues.spec.ts`, so they say nothing about the live site, and the remote run builds no fixture. One short case in `quiz-clues.spec.ts` checks the clue states and the resume of the daily round on the target itself and records the URL it opened as a `url` annotation. `playwright.config.ts` sets separate time limits for remote and local runs: a whole-run limit, a maximum number of failed tests, and per-action and per-navigation timeouts. The longer waits set by the boot smoke and the playthroughs stay as they are.

A nightly workflow (`.github/workflows/e2e-nightly.yml`) runs at 06:00 UTC on `master` (cron `0 6 * * *`, plus `workflow_dispatch`). It runs the whole Chromium suite with `E2E_FULL_MATRIX=1`, the three Code feedback contracts, and the boot smoke on Firefox and WebKit (`test:e2e:nightly`). A red nightly is visible in Actions; it does not block PR merges.

Suite decisions are in `.scratch/e2e-playwright-v2/spec.md`. The earlier boot-only contract is in `.scratch/e2e-playwright-smoke/spec.md`.

## Published dataset photos

Photo downloads install complete responses atomically and keep a local `.sha256` sidecar. The download command reuses files only when their checksum matches; older files without a sidecar are downloaded once more.

## Pinned GitHub Actions

Every Action in the workflows (`ci`, `changes`, `actionlint`, `daily-puzzles-cron`, `pages`, `staging`, `e2e-nightly`, `map-pilot-refresh`) is pinned to a full commit SHA, with the exact release tag in a trailing comment (for example `# v7.0.1`), and each Action uses the same commit in every workflow. To update one, check out the new release tag, copy the SHA it resolves to (`git ls-remote --tags https://github.com/<owner>/<repo>`) and replace both the SHA and the comment in every workflow that uses it. `.github/dependabot.yml` opens weekly pull requests for these pins, one for all the minor and patch updates and one for each major.

The Cloudflare Pages deploy runs the `wrangler` of `web/package-lock.json`, a devDependency of `web/` at an exact version that Dependabot updates with the other npm dependencies. The deploy job installs it with `npm ci --ignore-scripts`, like the production build in `pages.yml` and the generating job of `daily-puzzles-cron`, and runs `npx --no-install wrangler pages deploy`, so the job that holds `CLOUDFLARE_API_TOKEN` never resolves a package at deploy time. `esbuild` and `workerd` take their binaries from the platform packages in the lockfile and work without their install scripts.

Which checks a pull request runs depends on what it changes (`.github/workflows/changes.yml`, called by `ci` and `pages` as their `changes` job). `pages` skips the site build, Vitest and the E2E smoke unless a file the site reads changed, and runs `npm test` once per pull request; `ci` runs only the Python verification and skips it unless a file the Python suite reads changed. When the detection fails, everything runs. Pushes to `master` and the other events run everything. `actionlint` checks the pull requests that touch `.github/workflows`; run it locally with `mise x shellcheck@0.11.0 actionlint@1.7.12 -- actionlint`.

Workflow commands go through `kpop_scraping/workflow_commands.py`. It escapes `%`, CR and LF in the message and also `:` and `,` in properties such as `title`, so a Wikipedia title or the stderr of `gh` stays inside one annotation. Text without those characters prints unchanged.

## Pilot browser checks

The graduated-pilot suite covers the crossword and the group code game in both languages, light and dark themes, 320, 390 and 1440 pixel viewports, keyboard play, touch submission, 200% text reflow, cited results, and recovery from missing or invalid artifacts. It checks page overflow, 44 pixel controls and automated WCAG A/AA rules with axe-core. Screenshots support manual inspection but do not replace device or screen-reader testing.

```bash
cd web
npm run build
npm run test:e2e:ci -- --retries=0
npx playwright install firefox
npx playwright test code crossword pilot-visual-a11y --project=firefox --retries=0
# Save optional screenshots outside the repository.
PILOT_EVIDENCE_DIR=/tmp/kpop-pilot-screenshots npm run test:e2e:ci -- --grep 'layout and accessible controls|percent text reflow|keyboard completion|feedback, keyboard|unavailable artifact' --retries=0
```

Run browser suites sequentially when sharing their default output directory. The local preview uses `--ignore-lock` to stay in the foreground so Playwright can start and stop its server. The readiness URL keeps the path from `BASE_URL` and appends `pt-br/` (for example `/kpop-quiz/pt-br/` on staging, `/pt-br/` locally), because the site root is no longer a page after ADR 044.

Run `npm run test:e2e -- grid-mobile-actions --retries=0` from `web/` for the eight consent scenarios. They build their own temporary production fixture with `PUBLIC_GA4_ID=G-E2EGRID296` and an empty Cloudflare beacon token. They run against a loopback server on an OS-assigned port, even when `BASE_URL` points elsewhere. All requests outside that fixture's origin are aborted, consent is never accepted, and every scenario asserts the real banner is visible before checking its open or rejected state. No secret is required. The fixture is removed after the worker finishes and does not overwrite `web/dist`; normal builds and `astro dev` retain their existing analytics configuration.

`consent-compact.spec.ts` builds its own fixture the same way (`PUBLIC_GA4_ID=G-E2ECONSENT01`). With the banner open, in PT and EN, it checks that the banner is at most 130px tall at 360x740, 390x664 and 390x844 with both buttons on one row, that the Quiz start button and the setup bar sit above it, and at 360x740 that the Name Guess, Grid, Connections and Crossword boards start above their action bar and every bar control is above the banner and not covered. After scrolling to the end of the page, the footer controls sit above the banner too. It also tabs from the start button into the banner, checks that each focused control is above it, rejects with Enter, and checks that the banner, its height variable and Google scripts are gone. At 1280x800 and 1440x900 the text takes at most two lines beside the buttons.

`quiz-daily-done-locale.spec.ts` pins the clock to the published daily quiz's date and runs at 360x800 in PT and EN. It finishes the daily quiz, goes to the general quiz, picks the daily quiz again and checks that the saved result comes back with no Start button, the same save and one played match. It also leaves a general round at question 3, switches language and checks the notice below the setup card, that Start keeps its position on every frame from the first paint, the 44px resume link, and that the saved round is untouched and resumes there. `QUIZ_DAILY_SHOTS_DIR` saves its screenshots outside the repository.

`quiz-other-locale-hint.spec.ts` uses the consent build of `e2e/fixtures/consent-build.ts`. It leaves a general round at question 3 in one language and opens the other one at 360x740 with the consent banner open and at 390x844, in both directions. It checks that the action bar's link is on screen without scrolling, above the banner, uncovered, at least 44px tall and 8px above Start; that Start keeps its position from the frame before the link arrives to the end (the banner's height is on the page from the first paint, and a later change of it may only lift the bar as a whole); that the page's CLS stays at or below 0.1; and that the link resumes the round.

`quiz-no-shift-daily-default.spec.ts` uses the consent build of `e2e/fixtures/consent-build.ts`. At 360x740, 390x844 and 1440x900 it answers the first question of today's challenge as published and of three general-quiz fixtures (Standard without a clue, Standard with a closed clue, Assisted with the clue shown) and checks that every option keeps its box within 4px vertically and 1px otherwise. The fixtures put a published question with a clue first and recompute only the session and manifest hashes. At 360x740 in PT and EN, with the banner open and refused, it checks that a visit to the bare locale path loads today's session and no catalog, selects "Quiz do dia" / "Daily quiz", shows Start above the banner or the fold without scrolling, and opens "Personalizar" / "Customize" with Enter.

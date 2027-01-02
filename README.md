# K-pop Quiz

Ten free K-pop games in the browser, in Portuguese and English. Each one has a new challenge every day, and the result links to the sources behind it.

**[Play in English](https://kpopquiz.online/en/)** · **[Jogar em português](https://kpopquiz.online/pt-br/)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/home-dark.png">
  <img src="docs/img/home-light.png" alt="Home page of K-pop Quiz with the daily quiz on top and the other games as cards">
</picture>

<details>
<summary>See three of the games: Connections, Strands and Map</summary>

![Connections board with 16 groups to sort into 4 categories](docs/img/connections.png)

![Strands board with the theme on the left and the letter grid on the right](docs/img/strands.png)

![Map question with the world map and the list of countries](docs/img/map.png)

</details>

## Why play it

- **You can check the answers.** At the end of a round, "Show source" opens the Wikipedia revision, the Wikidata record or the tour schedule behind it.
- **No account.** Progress, streaks and statistics stay in your browser, and you can export them to a file.
- **Missed a day?** Eight of the games keep an archive of past boards, and a streak forgives one missed day.
- **Wrong answer?** Every result has a link that opens a GitHub issue already filled in with the game and the date.

## The games

| Game | What you do |
| --- | --- |
| [Quiz](https://kpopquiz.online/en/) | Answer 10 questions in assisted, standard or expert mode |
| [Grid](https://kpopquiz.online/en/grid/) | Fill a 3x3 grid with groups that match each row and column, in 9 guesses |
| [Connections](https://kpopquiz.online/en/connections/) | Sort 16 groups into 4 categories |
| [Guess](https://kpopquiz.online/en/guess/) | Find the idol or group in 6 tries |
| [Word search](https://kpopquiz.online/en/word-search/) | Find the hidden groups and members |
| [Timeline](https://kpopquiz.online/en/timeline/) | Put 5 events in order |
| [Group code](https://kpopquiz.online/en/code/) | Work out a sequence of 4 groups in up to 10 tries |
| [Crossword](https://kpopquiz.online/en/crossword/) | Name groups from clues about year, label and members |
| [Strands](https://kpopquiz.online/en/strands/) | Link neighboring letters to find the theme words |
| [Map](https://kpopquiz.online/en/map/) | Pick the country of 10 dates from BLACKPINK's DEADLINE tour |

In the general Quiz, replay moves through the shuffled question catalog for your filters. Questions can overlap between rounds. If the connection drops while the game checks a saved catalog round, retry after reconnecting to resume it.

## For developers

<details>
<summary>How it works, from Wikipedia to the daily board</summary>

1. A Python collector reads the Wikipedia and Wikidata APIs and records each revision it consulted in SQLite.
2. The pipeline accepts a fact only when it points to a Wikidata reference or an excerpt of a Wikipedia revision. The games use only accepted facts.
3. A daily GitHub Actions job generates and validates each board, then publishes it as static JSON.
4. The site, in Astro and Preact, checks the published data in the browser before the round starts. It has no server of its own.

The map uses a separate dataset, built from the YG schedule, MusicBrainz and the country of each venue on Wikidata.

```text
kpop_scraping/   client, pipeline, CLI, and persistence
schemas/         JSON contracts for datasets and sessions
tests/           unit tests and fixtures
web/             static interface and published sessions
```

</details>

<details>
<summary>Run it on your machine</summary>

You need Python 3.11 or newer, and Node.js 24.15 or newer within the 24.x line for the site.

Collect 10 pages into `data/kpop.db`:

```bash
python3 -m venv .venv
source .venv/bin/activate
python main.py --limit 10
```

Build and test the site:

```bash
cd web
npm ci
npm test
npm run build
```

The other commands are in [Development](docs/development.md).

</details>

<details>
<summary>Technical documentation</summary>

| Document | Contents |
| --- | --- |
| [Development](docs/development.md) | Requirements, commands, end-to-end tests and CI |
| [Data pipeline](docs/data-pipeline.md) | Collection, evidence rules and quiz datasets |
| [Daily publication](docs/daily-publication.md) | The daily job, partial days and the database rebuild |
| [Web interface](docs/web-interface.md) | How each screen behaves, statistics and archive |
| [Game contracts](docs/game-contracts.md) | Crossword, group code and Strands, in Portuguese |
| [Architecture](docs/architecture.md) and [decisions](docs/decisions/) | Design and its reasons, in Portuguese |

</details>

<details>
<summary>Privacy and analytics</summary>

Google Analytics loads only after you accept it in the banner, and the footer lets you change your mind. Cloudflare Web Analytics runs without cookies. The optional rating after a game goes to `tbbc.app`. The full list is in the [privacy page](https://kpopquiz.online/en/privacy/) and in [Privacy, analytics, and indexing](docs/privacy-and-indexing.md).

</details>

## License and data

The code is [MIT](LICENSE). The data keeps the license of its source: Wikipedia excerpts are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and Wikidata is [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). [Licensing and provenance](docs/data-pipeline.md#licensing-and-provenance) has the details.

Found a bug or have an idea? [Open an issue](https://github.com/pedrosatin/kpop-quiz/issues). Made by [@pedrosatin](https://github.com/pedrosatin).

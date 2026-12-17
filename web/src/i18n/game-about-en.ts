import type { GameAboutMessages } from "./game-about";

const EN_FREE =
  "Yes. Every game on K-pop Quiz is free and runs in the browser on a phone or a computer. There is nothing to install.";
const EN_ACCOUNT =
  "No. There is no sign-up and no login. Your streak and stats are saved in your browser. To move them to another device, use export and import in the stats window.";
const enLanguages = (ptPath: string) =>
  `English and Brazilian Portuguese. The Português link at the top of the page opens the Portuguese version at kpopquiz.online${ptPath}, with the same daily puzzle.`;
const enNameGuessWordle = (_ptPath: string) =>
  "Yes. It plays like Wordle with K-pop names: you have 6 guesses to find today's idol or group, and after each guess the tiles turn green, yellow or gray. Everyone gets the same name each day, and a new one goes live at midnight São Paulo time.";

export const gameAbout: GameAboutMessages = {
    dataSourcesDetailsLabel: "For the curious",
    games: {
      grid: {
        howToPlayHeading: "How to play the K-pop Group Grid",
        dataSourcesHeading: "Where the K-pop Group Grid data comes from",
        faqHeading: "K-pop Group Grid FAQ",
        howToPlay: [
          "The grid has 3 rows and 3 columns. Each row and each column carries a rule about K-pop groups, such as the agency, the formation decade or the number of members. For each of the 9 squares, pick a group that matches both its row and its column.",
          "You get 9 guesses for 9 squares, and a wrong guess still uses one up. A group can fill only one square, so if a name fits several crossings, save it for the square with the fewest options. The search box only lists groups from the game's catalog, so spelling and romanization won't trip you up.",
          "When the game ends, the answers screen lists every group that would have counted in each square, along with the source behind each rule.",
        ],
        dataSourcesSummary:
          "Every answer comes from Wikipedia and Wikidata, and every square in the grid has at least one valid answer.",
        dataSources: [
          "The rules are built from each group's formation date, record label and member list. A member count is used only when every current member of the group has an accepted source. If any member is disputed, the group is left out of the member-count rules. The generator rejects any grid with an empty square and never uses the same kind of rule on both axes.",
          "A program reads the Wikipedia and Wikidata APIs, stores the revision of every page it reads and records where each fact came from. A fact reaches the games only if it points to a Wikidata reference or to a passage in a specific Wikipedia revision.",
          "Every day at 15:00 UTC, noon in São Paulo, an automated process refreshes the database and builds the next day's games. Each file goes through a format check, and nothing goes live when one of them fails.",
        ],
        faq: [
          {
            question: "Why wasn't my group accepted?",
            answer:
              "A square only takes a group that matches both its row and its column. If the group shows up in the search but doesn't complete the square, it fails one of the two rules. A group that already filled another square is out too, because each group fills one square only.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
          {
            question: "Does the puzzle change every day?",
            answer:
              "Yes. A new grid goes live at midnight São Paulo time (03:00 UTC), and everyone plays the same one that day. If the generator can't build a valid grid, the site repeats the previous one as long as it stays valid.",
          },
        ],
      },
      connections: {
        howToPlayHeading: "How to play K-pop Connections",
        dataSourcesHeading: "Where the K-pop Connections data comes from",
        faqHeading: "K-pop Connections FAQ",
        howToPlay: [
          "The board shows 16 K-pop group names. They split into 4 categories of 4, and each name belongs to exactly one category. Pick 4 names that share something and submit them. If you're right, the category leaves the board and its label is revealed.",
          "You can make 4 mistakes. When 3 of your 4 picks belong to the same category, the game tells you you're one away. Shuffle moves the names around, which can help you spot a different grouping. Yellow marks the easiest category and purple the hardest. At the end, the shareable result shows how many categories you solved and how many mistakes you made, without giving the categories away.",
        ],
        dataSourcesSummary:
          "The categories come from Wikipedia, and the board only goes live when there is one way to split the 16 names into four categories.",
        dataSources: [
          "Categories group the names by record label or agency, by formation decade or by member count. The generator only publishes boards whose split into 4 groups of 4 is unique. The difficulty order comes from how many outside names could be confused with each category.",
          "The answers come from facts on Wikipedia and Wikidata. At the end of the game, Show source lists each category's explanation, links to its sources and the revision number used. The program stores the revision of every page and the origin of every claim. The database is refreshed every day at 15:00 UTC, noon in São Paulo, and the next board goes live only after its format check passes.",
        ],
        faq: [
          {
            question: "What are the connections in K-pop Connections?",
            answer:
              "Each board hides 4 connections, one for each set of 4 names. A connection is something the 4 groups share: the same record label or agency, the same formation decade or the same number of members. A category's label appears when you solve it, and Show source explains each one at the end of the game.",
          },
          {
            question: "Why does a name seem to fit two groups?",
            answer:
              "A name can fit more than one category, but only one split completes all four groups. If two splits work, the board is thrown out.",
          },
          {
            question: "Does everyone get the same board?",
            answer:
              "Yes. The board changes at midnight São Paulo time (03:00 UTC) and is the same for every player that day, so shared results can be compared. Only today's board is available to play; there is no archive of past boards yet.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      nameGuess: {
        howToPlayHeading: "How to play K-pop Name Guess",
        dataSourcesHeading: "Where the K-pop Name Guess data comes from",
        faqHeading: "K-pop Name Guess FAQ",
        howToPlay: [
          "Guess the name of a K-pop artist or group. The answer is 3 to 10 letters long, and you have 6 guesses. The row of tiles shows how long the name is. Spaces and symbols are dropped, so (G)I-DLE becomes GIDLE and LE SSERAFIM becomes LESSERAFIM.",
          "After each guess the tiles change color. Green means the right letter in the right spot. Yellow means the letter is in the name but somewhere else, and gray means it isn't in the name at all. A guess has to be on the list of accepted names. If it isn't, the game tells you and the attempt doesn't count. High-contrast mode swaps green and yellow for blue and orange.",
        ],
        dataSourcesSummary:
          "Today's name comes from artists and groups sourced on Wikipedia, and only guesses on the accepted list count.",
        dataSources: [
          "Today's name is picked from artists and groups in the catalog that have at least one sourced fact. The accepted guesses combine the catalog's names and aliases that have the same number of letters with a short list of well-known K-pop names. You can ask for up to two clues if the catalog has sourced facts. You might learn when a group formed, which label it was on, or which group an artist has belonged to. Your result and shared score include any clues you used. After the game, Show source opens the available details about the answer and a link to a cited revision.",
          "A program reads the Wikipedia and Wikidata APIs to build the catalog and stores the revision of every page. The next day's name is picked at 15:00 UTC, noon in São Paulo, and the file is published only after its format check.",
        ],
        faq: [
          {
            question: "Why does (G)I-DLE become GIDLE?",
            answer:
              "The game only counts letters A through Z. Spaces, accents and symbols are dropped before the round starts, so (G)I-DLE becomes GIDLE and LE SSERAFIM becomes LESSERAFIM. After that cleanup, the answer is 3 to 10 letters long.",
          },
          {
            question: "Why wasn't my word accepted?",
            answer:
              "A guess has to be on the list of accepted names, which combines the catalog's names and aliases with the same number of letters as the answer plus a few well-known K-pop names. A name that isn't on the list is refused and the attempt doesn't count.",
          },
          {
            question: "Is there a new Name Guess every day?",
            answer:
              "Yes. A new name goes live at midnight São Paulo time (03:00 UTC), and everyone gets the same one that day, so shared results can be compared. The archive lists available games from previous days.",
          },
          { question: "Is this a K-pop Wordle?", answer: enNameGuessWordle("/pt-br/adivinhe/") },
        ],
      },
      wordSearch: {
        howToPlayHeading: "How to play the K-pop Word Search",
        dataSourcesHeading: "Where the K-pop Word Search data comes from",
        faqHeading: "K-pop Word Search FAQ",
        howToPlay: [
          "Each puzzle has a theme, such as the members of one group, the groups on one record label or the groups that formed in one decade. The names are hidden in a grid of letters in straight lines, across, down or diagonally, and they can run backwards. The list beside the grid shows how many letters each name has.",
          "To mark a name, tap its first and last letter or drag from one end to the other. On a keyboard, the arrow keys move around the grid and Enter or Space marks the start and the end. A timer tracks how long you take. If you get stuck, Show words reveals the names.",
        ],
        dataSourcesSummary:
          "Theme names come from Wikipedia and Wikidata, cleaned so they fit letter by letter in the grid.",
        dataSources: [
          "Themes and names come from facts about groups and their members, such as who belongs to each group, when it formed and which label it is on. Names lose accents, spaces and symbols before they go into the grid. When a fact sets one name apart from the rest of the theme, that fact becomes the name's clue, for example a birth year, a formation year, a record label or another group the person belongs to. At the end, Show source lists the Wikipedia revision or Wikidata entry behind each name.",
          "The facts come from Wikipedia and Wikidata, read by a program that records the revision of every page. The next theme is built at 15:00 UTC, noon in São Paulo, and nothing goes live without passing the file's format check.",
        ],
        faq: [
          {
            question: "Can names cross each other?",
            answer:
              "They can. Two names can share the same square when the letter is the same for both, and the crossing counts for both at once.",
          },
          {
            question: "Why do the names show up without accents?",
            answer:
              "Before entering the grid, names are uppercased and lose accents, spaces and symbols. It's the same theme name, cleaned up to fit letter by letter.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
        ],
      },
      mapPilot: {
        howToPlayHeading: "How to play the K-pop Map Quiz",
        dataSourcesHeading: "Where the K-pop Map Quiz data comes from",
        faqHeading: "K-pop Map Quiz FAQ",
        howToPlay: [
          "The map quiz is built on BLACKPINK's DEADLINE world tour. Each round has 10 dates from the official schedule. For each date, select the country of the show on the map or from the list, then press Answer. On smaller screens the list sits in a menu in the bottom bar, and a tap on the map zooms into that region, where small countries such as Singapore can be tapped.",
          "After you answer, the bar shows the correct country with links to the official schedule and to MusicBrainz for that date. At the end you see your score, and Show source lists all 10 dates with your answer. With a keyboard, Tab moves between countries, Enter selects one, and Answer submits.",
        ],
        dataSourcesSummary:
          "A date enters only when the official schedule, MusicBrainz and Wikidata agree on the country of the show.",
        dataSources: [
          "A date makes it into the game only when three sources agree. YG's official schedule lists the date and city, MusicBrainz records the concert at a venue, and the venue's country on Wikidata matches the one MusicBrainz records. The country's Wikidata ID then links it to the matching shape on the Natural Earth map.",
          "The date list is rebuilt once a month. The question asks which country the official schedule listed. A date on the schedule doesn't prove the show happened, and the game doesn't claim it did. MusicBrainz core data and Wikidata are published under CC0.",
          "Your browser draws each day's round from the date, so everyone playing on the same day sees the same 10 dates.",
        ],
        faq: [
          {
            question: "What if the city's country changed since the show?",
            answer:
              "The right answer is the venue's country today, confirmed on Wikidata and MusicBrainz and drawn with the Natural Earth shape. If borders moved since the show, the game follows the country as it is now.",
          },
          {
            question: "Why are there only DEADLINE tour dates?",
            answer:
              "Because every date needs the three sources to agree, and that check covers BLACKPINK's official DEADLINE tour schedule.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      timeline: {
        howToPlayHeading: "How to play the K-pop Timeline",
        dataSourcesHeading: "Where the K-pop Timeline data comes from",
        faqHeading: "K-pop Timeline FAQ",
        howToPlay: [
          "Each puzzle has 5 K-pop events tied to a theme, such as when groups formed, when artists were born or when records came out. The dates are hidden. Drag the cards, or use the ↑ and ↓ buttons, to put the events in order from earliest to latest. Everyone gets the same 5 events that day.",
          "When you're happy with the order, click Check order. You get one attempt a day. The result marks each event right or wrong, reveals the dates and gives you a score out of 5. The shareable result shows your score and which events you got right, without revealing the dates or the right order.",
        ],
        dataSourcesSummary:
          "Events come from Wikipedia and Wikidata dates, always with different years in the same puzzle.",
        dataSources: [
          "Events come from group formation dates, artist birth dates and release dates of albums, EPs and singles recorded on Wikidata and Wikipedia, always from 1980 on. A release card names the artist only when that credit also has a source. The 5 events in a puzzle fall in different years, with at least 30 days between any two of them, so no two events can tie.",
          "A program reads the Wikipedia and Wikidata APIs and records where each date came from. The next day's events are picked at 15:00 UTC, noon in São Paulo, and the published file goes through a format check.",
        ],
        faq: [
          {
            question: "What happens if two facts fall in the same year?",
            answer:
              "That never comes up. The generator only assembles a puzzle from events in different years, so there is no tie to settle.",
          },
          {
            question: "Does a date known only by its year count?",
            answer:
              "It does. An event known only by its year counts as the whole year. Because each puzzle uses different years, a partial date is never ambiguous next to its neighbor.",
          },
          { question: "Which languages can I play in?", answer: enLanguages("/pt-br/linha-do-tempo/") },
        ],
      },
      code: {
        howToPlayHeading: "How to play the K-pop Group Code",
        dataSourcesHeading: "Where the K-pop Group Code data comes from",
        faqHeading: "K-pop Group Code FAQ",
        howToPlay: [
          "The daily code is a sequence of 4 distinct groups chosen from the board's 6 symbols. Pick a group for each of the 4 positions and submit your guess. You get 10 attempts.",
          "After each attempt, the game shows two numbers: how many groups are in the exact position and how many belong to the code but sit in another one. The numbers are aggregates and never say which positions you got right, so an attempt with 2 exact does not tell you which two. At the end, the result reveals the sequence and lists each group's classification on Wikidata, with the revision consulted.",
          "If the day's code is not published, the page says so and offers a retry, because the daily publish can go out without this file without blocking the other games.",
        ],
        dataSourcesSummary:
          "The groups come from the catalog with a Wikidata classification; the day's sequence is a logic challenge, not a fact.",
        dataSources: [
          "The six symbols come from the accepted group catalog, each with a music type classification recorded on Wikidata, pointing at the consulted revision. The generator draws the symbols and the secret sequence from a date-derived seed, so the same day and the same catalog always produce the same code, and everyone plays the same sequence.",
          "The sequence is a logic challenge, not a fact: the game claims no relationship between the groups that form the code. Each answer links to the Wikidata item that classifies the group. Wikidata's license is CC0.",
        ],
        faq: [
          {
            question: "Why don't the numbers show which positions I got right?",
            answer:
              "Because that is all the information the game gives: a guess returns only how many groups are exact and how many are misplaced. Knowing which positions are right would be a different game; finding that out in few attempts is the challenge.",
          },
          {
            question: "Does everyone get the same code?",
            answer:
              "Yes. The sequence changes at midnight São Paulo time and is the same for every player that day, so shared results can be compared. If the day's file is not generated, the page says so and the code stays unavailable until the next day.",
          },
          { question: "Do I need an account?", answer: EN_ACCOUNT },
        ],
      },
      crossword: {
        howToPlayHeading: "How to play the K-pop Crossword",
        dataSourcesHeading: "Where the K-pop Crossword data comes from",
        faqHeading: "K-pop Crossword FAQ",
        howToPlay: [
          "The grid holds K-pop group names that cross at shared letters. Tap or click a clue to pick its word, then type the group's name. After each letter the game moves to the next square. Where two words cross, tap the square again to switch between across and down. With a keyboard, the arrows move in their direction and Tab moves to the next square.",
          "Type the name without spaces, punctuation or accents, and keep any digits: a digit takes one square. A letter where two words cross counts for both.",
          "Check your answers as often as you like. Each check marks empty or wrong squares; once every square is right, the round ends. Confirming Reveal answers ends the round and shows the names. At the end, Show source lists each clue with the quoted passage and a link to the Wikipedia revision.",
        ],
        dataSourcesSummary:
          "The clues come from Wikipedia facts, and the grid only goes live when there is a single fit for the names.",
        dataSources: [
          "The clues come from accepted facts in the project database, such as each group's formation year, record label and members. Every fact has evidence in a Wikipedia revision, with the page ID, the revision number and the position of the quoted passage. Before publishing, the selection compares each clue with every group in the collected catalog and rejects a clue that fits more than one group. That check covers the collected catalog, not every K-pop group in existence.",
          "The grid changes every day, with no group from the day before, and comes out only when the generator proves a single fit of the groups to the clues; otherwise the day has no crossword. Before showing the grid, the browser recomputes the file's SHA-256 fingerprint and checks crossings, numbering and sources. Wikipedia text is licensed CC BY-SA 4.0 and Wikidata data is CC0.",
        ],
        faq: [
          {
            question: "Does the crossword change every day?",
            answer:
              "Yes, at midnight Brasília time, with the same grid for everyone that day. Your progress is saved in this browser, and a finished round counts once in your stats.",
          },
          {
            question: "Why does the grid accept only one spelling?",
            answer:
              "The grid uses the group's main spelling in the catalog, in capitals and without spaces, punctuation or accents. Aliases and other spellings stay out of the grid, but the selection checks that no group's alias matches another group's name.",
          },
          {
            question: "What counts as a win in the stats?",
            answer:
              "Solving the grid with Check answers counts as a win. Reveal answers counts as a played round without a win. Playing again after the end does not change your stats.",
          },
          { question: "Is it free?", answer: EN_FREE },
        ],
      },
      strands: {
        howToPlayHeading: "How to play K-pop Strands",
        dataSourcesHeading: "Where the K-pop Strands data comes from",
        faqHeading: "K-pop Strands FAQ",
        howToPlay: [
          "Today's theme sits at the top. Link neighboring letters, including diagonals, to form the theme words. Each cell belongs to at most one word, and every letter on the board is part of the solution.",
          "Drag to draw a trail and release to confirm. With cell-by-cell taps, use Confirm or Enter to check and Clear or Esc to discard. With a keyboard, move with the arrows and extend with Space.",
          "The theme phrase spans opposite sides of the board and names the theme. Progress shows how many words you found and whether the theme phrase is out. At the end, Show source lists the revision behind each name.",
        ],
        dataSourcesSummary:
          "The words come from Wikipedia themes, and the board only goes live when the trails cover the letters in one way.",
        dataSources: [
          "The words come from roster and decade themes built from accepted facts in the project database. Each name points to a Wikipedia or Wikidata revision and the place of the quoted passage. The generator publishes a grid only when it proves a single covering of the words by trails, with the theme phrase spanning opposite sides.",
          "The grid changes every day. If the solver cannot close a unique solution, the day ships without this file and the page says so. Before showing the grid, the browser checks the file's structure and hash. Wikipedia text is licensed CC BY-SA 4.0 and Wikidata data is CC0.",
        ],
        faq: [
          {
            question: "What is the theme phrase?",
            answer:
              "It is the longest theme word. It spans opposite sides of the board and names today's theme. It counts as one of the words to find.",
          },
          {
            question: "Does everyone play the same grid?",
            answer:
              "Yes. The grid changes at midnight Brasília time and is the same for everyone that day. If the day's file is not generated, the page says so and the game stays unavailable until the next day.",
          },
          { question: "Which languages can I play in?", answer: enLanguages("/pt-br/palavras-conectadas/") },
        ],
      },
    },
  };

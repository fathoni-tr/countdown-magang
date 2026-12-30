# Intern Countdown

A single-page countdown to the last day of an internship — **29 January 2027, 16:00** local time — with daily motivational quotes, an anonymous live chat, and **56 mini-game cards** across five categories, most of them with a leaderboard.

The UI is in Bahasa Indonesia. Built with Next.js 16, React 19, and Tailwind CSS 4, and deployed on Vercel.

## Features

- **Flip-clock countdown** with two modes:
  - **All days** — the plain calendar time left until the target.
  - **Work days only** — counts only working hours (Mon–Fri, 07:30–16:00), skips national holidays and *cuti bersama*, and freezes outside working hours.
- **Quotes** that change with the time of day (morning, work, lunch break, after work, day off) and the day of the week.
- **Anonymous bubble chat** — messages float up the screen for every visitor online at that moment, then vanish after 5 seconds. No accounts, no chat history.
- **Games** — 56 cards in five categories (word, geography, math/logic, arcade, other) on a dedicated `/games` page. Each card links back to the countdown page with the game open, so a game URL can be shared.
- **Per-game leaderboards** — top 10 players per game, with a second ranking value for win/loss games (fewest guesses, fewest moves, and so on) and boards ranked by fastest time for timed games (Word Search, Connect, Memory, Sudoku, Minesweeper, Solitaire, Unwordle). Krillion also keeps a shared answer pool.
- **Confetti** when the workday ends (once per day per device) and when the internship is over.
- **Link previews** with an image and description when shared on WhatsApp, Telegram, X, and others.
- **Search & AI discoverability**: `robots.txt`, `sitemap.xml`, schema.org JSON-LD (`WebSite` + `WebApplication`), a text summary in the static HTML for crawlers that don't run JavaScript, and [`/llms.txt`](https://llmstxt.org) for AI agents.
- **Security headers** (CSP, frame denial, MIME sniffing protection, permissions policy) applied to every route.
- Light/dark theme, an installable PWA, and a mobile-friendly layout.

## Games

`/games` groups the same list that `lib/game-list.ts` uses for the game dock and the games page. A card opens `/?game=<id>`; a game can be closed again to return to the countdown.

Each category shows its newest games first, and the latest release in each category carries a "Baru" (new) label. Both come from the `added` date in `lib/game-list.ts`.

Many of these games are Indonesian versions of existing web games; see [Credits](#credits) for the originals.

| Category | Cards |
| --- | --- |
| **Game Kata** (20) | Furdle, Dordle, Quordle, Octordle, Sedecordle, SpellBee, Connect, Squares, Combinations, Phrazle, Waffle, Crosswordle, Strands, Weaver, Word Search, Unwordle, Mothshot, CloseWord, Krillion, Word500 |
| **Game Geografi** (7) | Worldle, Globle, Flagle, Geo Riddle, Townle, GeoGuesser, GeoGuesser Timeline |
| **Matematika & Logika** (12) | Cryptarithm, Numberle, Sudoku, 2048, Blue Puzzle, Minesweeper, Memory, Tic-Tac-Go, Connect Four, Color Tiles, Puzzle 15, Blocade |
| **Arkade** (10) | Tetris, Snake, PAC-MAN, Block Breaker, Space Invaders, Dino Run, Garden Gnomes, Flappy Rupiah, Snow Rider, Drift Boss |
| **Lainnya** (7) | Tes Buta Warna, Warna Beda, Solitaire, Simon, Block Blast, Skala Asli, Color Match |

Multidle is one game with four cards: Dordle, Quordle, Octordle, and Sedecordle (mode is stored in the URL as `&mode=0..3`).

Word length can be picked inside the game: 4–7 letters in Furdle and Word500, 5 or 7 in Unwordle and the four Multidle modes.

Some games are more than they look:

- **Flappy Rupiah** is a USD/IDR trading chart: flapping moves the exchange rate, and the score is the highest rate reached.
- **Krillion** asks for the least-obvious answer to a prompt. Answers submitted by three or more players are automatically approved into the shared pool.
- **Tes Buta Warna** is an Ishihara-style colour test, not a medical diagnosis.
- **Mothshot** sends a moth climbing a ladder from the garden to the Moon: the closer the estimate, the higher it flies.
- **PAC-MAN** uses the original arcade ghost targets and scatter/chase timing; **Tetris** uses SRS rotation with wall kicks; **Space Invaders** runs at the original 224×256 resolution.
- **Warna Beda** shrinks the colour difference on every correct answer.

Game logic lives in `lib/*.ts` as pure functions (no React, no browser APIs) and is covered by the test suite.

## Getting started

Requirements: **Node.js 20.9 or newer** and npm.

```bash
git clone https://github.com/fathoni-tr/countdown-magang.git
cd countdown-magang
npm install
npm run dev
```

Then open <http://localhost:3000>; the games page is at <http://localhost:3000/games>.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | All 69 checks in `tests/`, run with `tsx` |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type-check the whole project |

`npm test` must run from the project root: some checks read project files such as `app/globals.css`, `next.config.ts`, and `lib/quotes.ts`. To run one check directly, for example `npx tsx tests/test-schedule.ts`.

## Environment variables

The countdown, quotes, chat, and all game logic need **no environment variables**. Two optional groups:

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_SITE_VERIFICATION` | Optional | The code from Google Search Console's "HTML tag" method. When set, the `google-site-verification` meta tag is added at build time. |
| `SUPABASE_URL` | Optional | Base URL of a Supabase project. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | Server-only service role key used for the leaderboard and Krillion storage. Never expose it with a `NEXT_PUBLIC_` prefix. |
| `RUN_SECRET` | Optional | Secret for signing leaderboard round tickets. Defaults to a key derived from `SUPABASE_SERVICE_ROLE_KEY`; without either, a random per-process key is used (fine for local dev). |

Without the Supabase pair, leaderboards and Krillion answers live in server memory: they reset when the process restarts and are not shared between serverless instances. With them, set up the database once:

1. Before deploying, in the Supabase SQL editor, run `supabase/verified-runs.sql` (verified leaderboard) and `supabase/krillion.sql` (Krillion answers). Both are safe to run repeatedly; run `verified-runs.sql` again when it changes (Krillion's cumulative Total needs the current version).
2. Add both variables to the deployment environment and redeploy.
3. Upgrading from the old leaderboard: after deploying, run `supabase/import-old-scores.sql`. It copies every old score into the new board (nothing is deleted; the old `leaderboard` table stays as an archive), skips only the known fake `Lab AP` rows, and drops the old `submit_score` function that accepted raw scores and the old `submit_run` without name ownership.
4. Blocking a cheater: add the name to `supabase/purge-cheaters.sql` and run it. The name goes into `banned_names` (every later submission is answered `banned`) and all its scores are deleted.

### How scores are verified

Client-submitted numbers are never stored. A round is a server story:

- **`GET /api/run`** issues a ticket. The server picks the seed. For games with a hidden answer the seed stays on the server (sealed rounds, below); for open games the client receives it.
- **Puzzles from the seed** (`?o=` picks the level / word length / daily day): the client replays the *same pure logic* as the server and the server stores its own recomputation (`verify`), so a client score cannot exceed the real board. The written rounds are replayed from the recorded moves — e.g. a sokoban/15-puzzle/tetris move log that doesn't win is rejected.
- **Hidden answers** (Wordle-likes, geo guesses, memory, minesweeper, hidden word lists, Waffle, Solitaire, Blue Puzzle, Ishihara): *sealed* rounds. `lib/runs/sealed.ts` keeps `{seed, moves, timing}` inside an AES-GCM token; the 128-bit seed is never sent, and is too large to recover by brute force from the visible board. The client only gets a `view` (what the player sees) and asks the server for one `POST /api/run/step` per move. Feedback comes back only after the step is locked in (`advance_run`, compare-and-swap per nonce), so an old token cannot be reused to probe guesses, and steps are paced by the *server clock* (`minStepMs`), so a bot cannot compress a round.
- **Names have an owner.** Each browser keeps a random key (`player-key` in localStorage). The first run submitted or started under a name claims it (`player_names` stores only a hash of the key); anyone else using that name gets `taken`. A player who clears site data loses the name until an admin runs `delete from public.player_names where name_key = '...'`.
- **Sealed rounds count from the first move.** `start_run` ties the round to a name and to the daily cap before the first feedback is returned, so losing rounds cannot be discarded silently and a winning round cannot be moved to another name.
- Per-player daily caps (`dailyCap`), single-use round keys (`score_runs`), a name/`origin` cross-site check, and per-IP rate limits bound the farming that would remain even with honest rounds.

Residual: there are no accounts, so one person can still create many names, each with its own caps. Games whose full state is public (Sudoku, 2048, action games, Puzzle 15, ...) can still be solved by a scripted player at human speed — that is bounded only by pacing, caps, and the "can I prove the round" rule. Games whose answer is an image (Ishihara plates, flags, silhouettes, Wikimedia photos) can still be read by a computer-vision bot.

### Question banks

The ranked questions **and answers** for Connect, Phrazle, Mothshot, GeoGuesser and GeoGuesser Timeline are JSON files on the [`soal` branch](https://github.com/fathoni-tr/countdown-magang/tree/soal). Edit them on GitHub: production re-reads them at most every 5 minutes (GitHub's own cache can add about 5 more), without a deploy. `lib/runs/bank.ts` checks every file; if GitHub is down or a file is invalid, the last valid version stays in use.

- Run `npm run soal` after editing. It checks each file, names the broken entry, and refreshes the fallback copies in `lib/runs/data/`.
- Connect: only append. Its position in the list is the key that makes a puzzle count once per player.
- The drawn questions are sealed inside the round token, so editing a bank never disturbs a round in progress.
- The browser never receives these files. Offline play uses the small public `PRACTICE` lists in `lib/<game>.ts` (photos in `public/latihan/`) and is not ranked.
- The files are readable by anyone who finds this repository. To close that, make the repository private and send a read-only GitHub token from `fetchBank`.

No table seed is needed for Krillion: the server inserts the built-in answers from `lib/krillion.ts` lazily on first use.

## Using it for your own internship

Every date and working hour lives in one file, [`lib/config.ts`](lib/config.ts):

```ts
SITE_URL:   "https://countdown-magang.vercel.app",          // your deployed address
END_TARGET: { y: 2027, m: 0, d: 29, hour: 16, minute: 0 }, // m is 0-based: 0 = January
INTERNSHIP_START: null,                                     // optional start date for a progress bar
WORK_START: { hour: 7, minute: 30 },
WORK_END:   { hour: 16, minute: 0 },
BREAK_START: { hour: 12, minute: 0 },                       // affects quote choice only
BREAK_END:   { hour: 13, minute: 0 },
WORK_DAYS:  [1, 2, 3, 4, 5],                                // 0 = Sunday
```

Change the values and redeploy. The page title, the link-preview text, the link-preview image, the manifest, the JSON-LD, and `/llms.txt` are built from these values automatically.

Also update:

- `ORG` (campus/company name, currently `ITPLN`), `BATCH` (cohort label in the heading, currently `2023`), `SITE_NAME`, `SITE_URL`, and `REPO_URL` in [`lib/seo.ts`](lib/seo.ts) — they feed the page title, description, search keywords, JSON-LD, manifest, and `/llms.txt`.
- the holiday lists in [`public/data/holidays-<year>.json`](public/data/) for every year your countdown covers. Each entry looks like:

  ```json
  { "date": "2026-01-01", "name": "Tahun Baru Masehi", "type": "nasional" }
  ```

  `type` is either `nasional` or `cuti_bersama`.

## Project structure

```
app/
  page.tsx             Main page (static): countdown, quotes, chat, game dock
  layout.tsx           Fonts, metadata, JSON-LD, analytics
  games/page.tsx       All games, grouped by category
  manifest.ts          PWA manifest
  opengraph-image.tsx  Link-preview image (1200 × 630, built from config)
  llms.txt/route.ts    Plain-text summary for AI agents
  robots.ts, sitemap.ts
  globals.css          Theme colours and all game styles
  api/chat/route.ts    Chat endpoint: POST sends, GET streams (SSE)
  api/leaderboard/route.ts  Leaderboard top 10 (read only, CDN-cached)
  api/run/route.ts     Round tickets and verified score submission
  api/run/step/route.ts    One server-judged move of a sealed round
  api/run/photo/route.ts   GeoGuesser photo proxy (photo only after its round is played)
  api/krillion/route.ts     Krillion prompts, shared answers, and ranking
components/
  Countdown.tsx        Flip clock and mode toggle
  QuoteTicker.tsx      Rotating quotes
  ChatBubbles.tsx      Chat input and floating bubbles
  InfoBar.tsx          Time zone, clock, next holiday, service worker
  Globe.tsx            Background globe
  games/               One component per game + GameDock, GamesGrid, GameArt, Leaderboard
  magicui/             Theme toggle and text animation
lib/
  config.ts            Dates and working hours — the single source of truth
  seo.ts               Title, description, keywords, JSON-LD (built from config)
  theme.ts             Theme colours for metadata, manifest, and the preview image
  schedule.ts          Time-left calculations
  holidays.ts          Loads public/data/holidays-*.json
  quotes.ts            Quote sets by mood and weekday
  time.ts, storage.ts  Date formatting and safe localStorage
  confetti.ts          End-of-workday confetti
  chat/protocol.ts     Chat contract shared by server and client (limits, error reasons)
  chat/bus.ts          In-memory broadcast and rate limit
  chat/moderation.ts   Message cleanup and word filter (server-only)
  leaderboard.ts       Leaderboard storage: Supabase or memory
  runs/                Round tickets + one server-side verifier per game (runs/games/<id>.ts)
  runs/sealed.ts       Sealed rounds: AES-GCM ticket holding the secret seed and the judged moves
  runs/guess.ts        Sealed-round helper for "one answer in N guesses" games
  runs/bank.ts         Server-only question banks, read from the `soal` branch (fallback: runs/data/)
  http.ts              Capped body reads and per-IP rate limiting for API routes
  krillion-round.ts    Krillion prompts and round picking, safe for the browser (no answers)
  krillion-store.ts    Krillion answer storage: Supabase or memory
  game-list.ts         Game ids, names, categories, and links
  games.ts             Shared game logic (2048, Furdle, Block Blast, Minesweeper)
  <game>.ts            Pure logic for each remaining game
  words.ts             Word lists for Furdle and other word games
  closeword-data/      Generated CloseWord vocabulary and ranks
  geo/                 Generated country/city data and map helpers
  krillion-data/       Krillion prompt data
assets/fonts/          Fonts for the preview image (OFL)
public/
  data/                Holiday lists
  latihan/             Photos for offline practice rounds
  sw.js                Service worker (network-first; skips /api/)
  icon-192.png, icon-512.png
scripts/
  closeword-build.mjs  Generates lib/closeword-data/
  gen-geo.mjs          Generates lib/geo/countries.ts
  gen-regencies.mjs    Generates lib/geo/regencies-* (514 regencies and cities)
  krillion-sim.ts      Checks which typed answers Krillion does not know
  soal.ts              Checks the `soal` branch and refreshes lib/runs/data/ (npm run soal)
supabase/
  verified-runs.sql    Verified leaderboard tables, submit_run, start_run and advance_run RPCs
  purge-cheaters.sql   Bans a name and deletes its scores
  import-old-scores.sql  One-off copy of the old leaderboard into the verified one
  backfill-4x4.sql     One-off copy of old Memory and Puzzle 15 totals into their 4x4 boards
  backfill-unwordle-5.sql  One-off copy of old Unwordle times into the 5-letter board
  schema.sql, leaderboard-best.sql  Old (unverified) leaderboard, kept for reference
  krillion.sql         Krillion answers table and RPC
tests/                 self-checks run by npm test (including the sealed-round route tests)
```

## How the chat works

The chat uses **Server-Sent Events held in memory** — there is no database and messages are never stored. A `POST` to `/api/chat` is validated and pushed to every open `GET` stream, then forgotten.

Limits:

- 120 characters per message
- 1 message every 3 seconds per IP address, at most 5 messages per second per server instance
- At most 25 open streams and 30 new streams per minute per IP; the page closes its stream while the tab is hidden
- An Indonesian + English profanity filter
- Bubbles disappear after 5 seconds; at most 15 are on screen at once

Because messages live in a single server process's memory, visitors only see each other when their requests reach the same instance. On serverless platforms (including Vercel) streams are also cut after the function's time limit and the client reconnects automatically. That is fine for a small, casual chat, but it is not a guaranteed-delivery system.

## Leaderboards and Krillion

Scores are never taken from the browser. When a round starts the game asks `GET /api/run?game=<id>` for a signed ticket with a server-chosen seed, builds the round from that seed, and records the player's moves. At the end it sends `POST /api/run?game=<id> { token, name, data }`. The game's verifier in `lib/runs/games/<id>.ts` replays or re-checks the round with the same pure logic and the server stores the score it computed itself. Each ticket counts once, rounds faster than real time are rejected, and each player has a daily cap per game.

`/api/leaderboard` returns the top 10 for `?game=<id>`. Games with difficulty levels, board sizes, or modes also have one board for each (`&level=mudah`, `&level=4x4`, and so on) next to the total. `best` is the tie-breaker for games that measure fewest guesses or similar. Timed games (`timed` in `lib/leaderboard.ts`) rank their level boards by `best` in seconds, fastest first, using the server's clock; their total board ranks by wins. There are no accounts: a name belongs to the first browser that uses it, and a bot that really plays a valid round can still score, so scores are not meant for prizes.

`/api/krillion` serves a prompt's answers and accepts `POST { prompt, answer }`. Normalization maps spelling variants to a canonical answer, and an answer becomes part of the official pool after three submissions. Both endpoints use Supabase when the environment variables are set and an in-memory fallback otherwise.

## Testing

All checks live in [`tests/`](tests/) and run in one chain with `npm test`. They are plain TypeScript files using `node:assert` (no test framework) and cover:

- countdown modes, holidays, quote slots, and SEO/theme values
- chat length, word filter, rate limits, and pub/sub
- pure game logic for every game, including deterministic solvers and generated boards
- Krillion normalization, scoring, and in-memory storage
- server rendering of every game component, and the CSP image allow-list

The test suite is intentionally run from the repository root, because a few checks read project files to compare data against them.

## Deployment

The project deploys to [Vercel](https://vercel.com) with no extra configuration: import the repository and deploy. The main page and `/games` are pre-rendered; `/api/*` runs on the server. If you want persistent leaderboards, add the Supabase variables described above.

Any host that runs Next.js (`npm run build && npm start`) also works.

## Privacy

- **Chat**: messages are not logged or saved. IP addresses are held in server memory only to enforce the rate limit — never written to disk or logs — and are gone whenever the server process restarts.
- **Leaderboards and Krillion**: when Supabase is configured, the player's chosen display name and scores (or submitted Krillion answers) are stored in that database. Without Supabase they exist only in server memory. No email, account, or device identifier is collected.
- **Settings** (countdown mode, theme, game best scores, player name) are stored in your browser's `localStorage` and never leave your device except when a score is submitted to the leaderboard.
- **Analytics**: the site uses [Vercel Web Analytics](https://vercel.com/docs/analytics), which collects anonymous page-view data without cookies.

## Contributing

Bug reports, ideas, and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Credits

### Wordly and its game family

The biggest inspiration for the games here is **[Wordly.org](https://wordly.org/)** and the games it links to under "Play Other Games". The word games follow the screen layout of those sites, rebuilt for this project with Indonesian content and this site's own theme. Please visit and play the originals:

| Game here | Original site |
| --- | --- |
| Furdle | [wordly.org](https://wordly.org/) |
| Dordle | [dordlewordle.com](https://dordlewordle.com/) |
| Quordle | [quordly.com](https://quordly.com/) |
| Octordle | [octordly.com](https://octordly.com/) |
| Sedecordle | [sedecordlegame.org](https://sedecordlegame.org/) |
| Mothshot | [mothshot.com](https://mothshot.com/) |
| Krillion | [krillion.game](https://krillion.game/) |
| CloseWord | [closeword.org](https://closeword.org/) |
| SpellBee | [spellbee.org](https://spellbee.org/) |
| Connect Game | [connect.game](https://connect.game/) |
| Squares | [squares.org](https://squares.org/) |
| Combinations | [combinations.org](https://combinations.org/) |
| Phrazle | [phrazle.gg](https://phrazle.gg/) |
| Waffle | [wordwaffle.org](https://wordwaffle.org/) |
| Crosswordle | [crosswordle.org](https://crosswordle.org/) |
| Strands | [strands.game](https://strands.game/) |
| Weaver | [weavergame.org](https://weavergame.org/) |
| Word Search | [wordsearch.io](https://wordsearch.io/) |
| Unwordle | [unwordle.org](https://unwordle.org/) |
| Townle | [townle.com](https://townle.com/) |
| Globle | [globle.org](https://globle.org/) |
| Worldle | [worldlegame.io](https://worldlegame.io/) |
| Geo Riddle | [georiddle.org](https://georiddle.org/) |
| Flagle | [flagle.org](https://flagle.org/) |
| GeoGuesser | [geoguesser.io](https://geoguesser.io/) |
| Numberle | [numberle.org](https://numberle.org/) |
| Sudoku | [sudoku-online.com](https://sudoku-online.com/) |
| 2048 | [2048.gg](https://2048.gg/) |
| Solitaire | [solitaire.online](https://solitaire.online/) |
| Snow Rider | [snowrider.com](https://snowrider.com/) |
| Drift Boss | [driftboss.org](https://driftboss.org/) |

The links are the ones Wordly.org lists. Some of those sites are themselves versions of earlier games, most notably [Wordle](https://www.nytimes.com/games/wordle/index.html), created by Josh Wardle, and The New York Times' Connections, Strands, and Spelling Bee.

### Other game inspirations

- **Google**: Minesweeper, Snake, and Color Tiles follow Google's versions; Dino Run follows Chrome's offline T-Rex game.
- **Arcade classics**: PAC-MAN (Namco), Space Invaders (Taito), and Tetris (created by Alexey Pajitnov).
- **Blocade** uses the rules of the board game Quoridor.
- **Tes Buta Warna** is based on Ishihara plates, with a layout inspired by the EnChroma test.

This is a non-commercial fan project. It is not affiliated with or endorsed by Wordly.org or any other site or company named here; all names and trademarks belong to their owners.

### Data and media

- Indonesian word lists: [geovedi/indonesian-wordlist](https://github.com/geovedi/indonesian-wordlist) (public domain). The answer list is narrowed down using word frequencies from [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (content licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).
- CloseWord data: [fastText](https://fasttext.cc) Common Crawl Indonesian vectors (CC BY-SA 3.0) and the same Indonesian word lists above.
- Geography data: [world-countries](https://www.npmjs.com/package/world-countries) (ODbL) and [world-atlas](https://www.npmjs.com/package/world-atlas) / Natural Earth (public domain). Indonesian provinces: [Indonesia GeoJSON & TopoJSON Maps (38 Provinces)](https://github.com/denyherianto/indonesia-geojson-topojson-maps-with-38-provinces) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); properties removed, province codes corrected). Regencies and cities: Badan Informasi Geospasial (BIG), 2026 Semester 1 edition, via [indonesia-admin-boundaries](https://github.com/dmxsan/indonesia-admin-boundaries) (simplified; not a legal reference for boundaries).
- GeoGuesser and GeoGuesser Timeline photos: [Wikimedia Commons](https://commons.wikimedia.org/). Each photo keeps its own author and license, shown on its Commons page.
- GeoGuesser map tiles: [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL).
- Flag images: [Flagcdn](https://flagcdn.com/) by Flagpedia.

### Libraries, design, and fonts

- Framework: [Next.js](https://nextjs.org), [React](https://react.dev), and [Tailwind CSS](https://tailwindcss.com) (MIT)
- Maps: [d3-geo](https://github.com/d3/d3-geo) and [topojson-client](https://github.com/topojson/topojson-client) (ISC), [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3-Clause)
- Flip clock: [@leenguyen/react-flip-clock-countdown](https://www.npmjs.com/package/@leenguyen/react-flip-clock-countdown) (MIT)
- Globe: [cobe](https://github.com/shuding/cobe) (MIT)
- Confetti: [canvas-confetti](https://github.com/catdad/canvas-confetti) (ISC)
- Theme toggle and text animation adapted from [Magic UI](https://magicui.design) (MIT)
- Fonts: [Audiowide](https://fonts.google.com/specimen/Audiowide) and [IBM Plex Sans](https://fonts.google.com/specimen/IBM+Plex+Sans) (SIL Open Font License)

## License

[MIT](LICENSE) © 2026 fathoni-tr

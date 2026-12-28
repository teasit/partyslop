# Tests: what runs when

```bash
npm test                         # build + the tests your changes can affect (vs. origin/main)
npm run test:all                 # build + every test
node scripts/test.ts --list      # only show which tests would run, and why
node scripts/test.ts test/quiz.test.ts test/e2e.test.ts   # exactly these files
node --test test/poker.test.ts   # one file, plain node:test (filters: --test-name-pattern)
```

## Parallel

`scripts/test.ts` runs every test file in its own `node --test` process, as many side by side as
the machine has cores (`-j 4` for fewer). That works because the tests share nothing: every file
starts its own server (`test/helpers.ts` → `startServer`) on ports the OS hands out, with its own
temp folders, and that server ends with its test process (IPC channel), even when it is killed.
The slowest files start first (durations of the last run, kept in
`node_modules/.cache/partyslop/test-times.json`). A file's output is shown only when it fails
(`TEST_VERBOSE=1` shows everything).

|                                   | before | now        |
| --------------------------------- | ------ | ---------- |
| every test, one after another     | 761 s  | ≈ 430 s    |
| every test, 16 cores              | –      | **≈ 70 s** |
| one game changed (e.g. Snake)     | 761 s  | ≈ 70 s     |
| one game changed (e.g. Wortsalat) | 761 s  | ≈ 10 s     |

Three things made the files themselves faster:

- `startServer().stop()` left a 5 s timer behind – every file waited 5 s after its last test.
- The demo test played ~25 demos one after another (3.5 s intro each) and waited a full 60 s
  demo; now it plays them on six servers side by side and the time limit is checked with a 5 s
  demo (`DEMO_SECONDS`).
- Ports were random in 20000–40000, which collides with Linux's ephemeral ports (and with servers
  of killed test runs); now the OS picks free ports.

The floor is the longest single test: a full Snake round with 16 bots (60 s – the shortest round
the game allows). See _Ideas_ below.

## Only what a change can affect

`npm test` asks git what changed against `origin/main` (merge base; committed, staged, unstaged
and new files – `--base <ref>` for another reference) and `scripts/test-impact.ts` picks the
test files. Each changed file goes through these rules, the first that matches wins:

| changed file                                                                                                                                       | tests                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `package.json`, lockfile, `tsconfig*.json`, `test/helpers.ts`, `test/fixtures/`, `i18n/`, `mounts/`, `types/`, the test scripts, the CI workflow   | **all**                                                                    |
| a test file                                                                                                                                        | that file, and `test-impact` (it lists the browser tests)                  |
| a game: `server/games/<id>/…`, `client/games/<id>/…`, `public/games/<id>/…`, `shared/games/<id>.ts`, its content folder `content/<lang>/<folder>/` | the game's tests (below)                                                   |
| docs (`*.md`, `docs/`), `.vscode/`, `.github/` (except the test workflow), Docker files, `scripts/*.sh`                                            | none                                                                       |
| other code in `server/`, `shared/`, `client/`, `scripts/`                                                                                          | every test that **loads** it (below); for `client/` also the browser tests |
| other files in `public/` (CSS, pictures, pages), `docs/partyslop.svg`                                                                              | the delivery tests: e2e, platform, ui-icons, and the browser tests         |
| anything else                                                                                                                                      | **all** (better safe)                                                      |

**A test loads a file** when the file is in its import graph – static imports, plus the server it
starts: `test/helpers.ts` counts as importing `server/index.ts`, and the game registry
(`server/games/index.ts`) as importing every game. So a change to `server/room.ts`,
`server/games/base.ts` or `shared/items.ts` – shared library code – runs nearly everything, while a
change inside a game folder does not run the other games' tests.

**The tests of a game** are

- `test/<id>.test.ts`,
- tests that import the game's modules (directly – not through shared code like
  `server/botbrain.ts`, which wires up every game's bot),
- tests that name it on a line about games (`gameId: 'quiz'`, `'/games/quiz/'`),
- tests with `// test-impact: games=quiz,poker` (for what the rules above can't see),
- the games that import this game's modules (Quiz Poker uses the quiz questions → a quiz change
  also runs the poker tests),
- and the tests over every game (`// test-impact: every-game`: `demo`, `browser-previews-*`) – limited to the
  changed games through the `TEST_GAMES` environment variable.

A content folder belongs to the games whose server code names it (`content/de/wortverbot/` →
`server/games/taboo/…` mentions `'wortverbot'`).

The type check (`npm run build`) always covers everything, so a change that breaks another game's
types still fails `npm test`.

## CI

A pull request waits for the **quick tests** only; everything longer runs beside it.

| check                | what                                                                         | required      |
| -------------------- | ---------------------------------------------------------------------------- | ------------- |
| **Tests passed**     | type check, bundle, formatting and the quick tests: about 2 minutes          | yes           |
| **All tests passed** | every test the pull request can affect, up to 8 jobs (`full tests (3/8)`, …) | no            |
| push to `main`       | every test; one run at a time, of the pushes meanwhile only the newest       | –             |
| a release            | every test (`docker.yml` reuses `tests.yml`)                                 | for `:latest` |

The quick tests (`node scripts/test.ts --quick`, `quick()` in `scripts/test-impact.ts`) are, of the
tests the change can affect:

- every file that takes up to 20 s,
- a changed game's own test and changed tests up to 75 s, at most four of them,
- the previews in a browser, when they are limited to the changed games,

and always the smoke tests: bots play every game (`demo`; only the changed games if the change stays
inside games), `platform`, `games`, `channels`, `web-build`, `keys`.

Only the release PR and Dependabot's pull requests wait for all their tests: nobody is held up
there, and nobody looks at the change before it is merged. There the two checks swap: the full
result is called **Tests passed**, the quick one **Quick tests passed**.

A test that fails after the merge shows up on `main`: fix it in a pull request of its own. A red
`main` publishes `:beta` but never `:latest`.

How the jobs are split:

- The account gets 20 runners at once, for all pull requests together. One job per test file (as
  it was) meant 100 jobs per run, which waited for each other and for other pull requests:
  12 to 13 minutes, of them a good 2 minutes of waiting per job, and half of the runner time was `npm ci` and
  the bundle. Now the files are packed into parts of about 5 minutes of tests (`--shard 2/8`, two
  files at once), and the full tests start only after the quick ones.
- `scripts/test-times.json` holds the measured seconds per file; the parts and the quick selection
  use it. A file that is not listed counts as 10 s, so a new test needs no entry. Measure again
  with `node scripts/test.ts --all --save-times`.
- A failed file is an annotation on the run's page, with its whole output in the job's log. The
  run's summary page has a table of what runs and why.

## The browser tests

The tests marked `// test-impact: browser` load the built pages in headless Chromium and fail on
page errors and failed requests – they guard the bundle, the import map and the lazily loaded game
modules, and run for every change in `client/` or `public/`. They share a server, a browser and a
page that records its errors from [`test/browser-kit.ts`](../../test/browser-kit.ts):

- `test/browser.test.ts`: the phone, TV, admin and demo pages, and what only a browser shows (the
  Besiedeln dice, the arcade pause, the busts, the sound).
- `test/browser-previews-1.test.ts`, `-2`: every TV and phone preview of every game with fixtures
  (400-odd pages, `TEST_GAMES` limits them), every second page each – the sweep took ¾ of the
  browser test's time, so its parts can run side by side. The pages of a part share one
  browser context, so the bundle is loaded once and not for every page. The 3D screens cost the
  most (WebGL in software, SwiftShader); taking every second page shares them out evenly. With
  more fixtures, another part is another three-line file.

They are skipped when no Chromium is found (`CHROMIUM_PATH`, `/usr/bin/chromium(-browser)`,
`/usr/bin/google-chrome`; GitHub's runners have Chrome).

## Writing tests

- A test file must not depend on another one (they run side by side, in any order).
- Long games: use the shortest settings the game allows; a test that plays a whole round in real
  time sets the floor for the whole suite.
- A test over every game should honour `TEST_GAMES` and carry `// test-impact: every-game`.
- If a test reads files the import graph can't see, add `// test-impact: games=<ids>` or a rule
  in `scripts/test-impact.ts` (`test/test-impact.test.ts` shows the expected selections).

## Ideas (not done)

- A time scale for the server's game clocks (`TIME_SCALE=4` in tests) would cut the bot rounds
  (Snake, Blast, Tanks, Horde: 30–60 s each) to a quarter. It touches every realtime game's loop,
  so it belongs to the realtime kit (`RealtimeLoop`, see the architecture plan).
- Splitting `e2e.test.ts` (54 s, many unrelated games in one file) by game would make it part of
  the per-game selection.

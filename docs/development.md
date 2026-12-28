# Development

Everything is TypeScript (strict). Node ≥ 24 runs the server's `.ts` files directly (type
stripping – no compile step for the server); the browser code is bundled with
[esbuild](https://esbuild.github.io/) into hashed, precompressed files in `dist/web/assets`
([`scripts/build-web.ts`](../scripts/build-web.ts)) and type-checked with `tsc`. See
[Delivery](#delivery-bundles-caching-compression) below.

## Running without Docker

### Prerequisites

|                                            |                                                                                                                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js ≥ 24** (with npm)                | required – the server relies on Node's TypeScript type stripping                                                                                                                  |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | optional, for [Song Quiz](games/song-quiz.md) downloads (on the `PATH`, or `YTDLP_PATH=/path/to/yt-dlp`); without it use `MUSIC_MODE=stream`                                      |
| [ffmpeg](https://ffmpeg.org)               | optional, scales animated emote GIFs faster and with better colours (on the `PATH`, or `FFMPEG_PATH=/path/to/ffmpeg`; `FFMPEG_PATH=off` uses sharp only). The Docker image has it |
| Chrome / Chromium                          | optional, for debugging the browser code from VS Code                                                                                                                             |

### Start

```bash
git clone https://github.com/teasit/partyslop.git
cd partyslop
npm install
npm run dev
```

`npm run dev` ([`scripts/dev.ts`](../scripts/dev.ts)) bundles the browser code on every change
(esbuild watch → `dist/web`, a reload in the browser picks it up), type-checks it (`tsc --watch`)
and runs the server with `node --watch` (restarts on changes). A new game folder needs a restart.
`npm run dev -- --inspect` adds the Node debugger on port 9229.

Then:

1. Open the admin page <http://localhost:8081> and create a VIP (name + PIN).
2. Open `http://<your-lan-ip>:8080` → **HOSTEN** → your VIP → the TV screen of a new lobby. The QR
   code uses the address the TV page was opened with, so open it via the LAN IP (not `localhost`)
   when real phones should join, or set `PUBLIC_URL`.
3. Join with phones on the same Wi-Fi, or with simulated players:
   `node scripts/bots.ts <CODE> 5` (code = the TV's address `/tv/ABCDE`).

For a production-like run without the watchers: `npm run build && npm start`.

#### Pre-rendered music

The chiptune songs are also rendered to audio files, which are not in git: `npm run music` writes
them to `public/music/` (served at `/music/`). It needs Chromium (`CHROMIUM_PATH`, or chromium /
google-chrome in the usual places) and ffmpeg with libopus on the `PATH`; the first run takes a few
minutes, later runs render only what changed (`npm run music -- <song> …` renders some songs).
[Audio performance](dev/audio-performance.md#pre-rendered-music) has the details.

### Folders

Outside Docker the server uses folders in the repository instead of the container mounts – the
[`mounts/`](../mounts/) examples work out of the box:

| Container mount | Local default       | Variable        |
| --------------- | ------------------- | --------------- |
| `/data`         | `data/`             | `DATA_DIR`      |
| `/questions`    | `mounts/questions/` | `QUESTIONS_DIR` |
| `/emotes`       | `mounts/emotes/`    | `EMOTES_DIR`    |
| `/music`        | `mounts/music/`     | `MUSIC_DIR`     |
| `/drawings`     | `mounts/drawings/`  | `DRAWINGS_DIR`  |
| `/songs`        | `mounts/songs/`     | `SONGS_DIR`     |
| `/figures`      | `mounts/figures/`   | `FIGURES_DIR`   |
| `/content`      | `mounts/content/`   | `CONTENT_DIR`   |
| `/voices`       | `mounts/voices/`    | `VOICES_DIR`    |

Paths are relative to the working directory (start the server from the repository root).
`data/`, `dist/`, `mounts/music/`, `mounts/drawings/` and `mounts/voices/` are gitignored.

### Configuration

There is no `.env` file: set [environment variables](configuration.md) in the
shell, e.g.

```bash
HTTPS_PORT=8443 GAME_LANG=de ANTHROPIC_API_KEY=sk-ant-… npm run dev
```

`HTTPS_PORT` is needed to test the microphone ([Karaoke](games/karaoke.md)) and motion sensors
([Bowling](games/bowling.md)) on real phones – the self-signed certificate is created in `data/tls`.

### Without Node on the host

- **Dev container:** open the folder in VS Code and run **Dev Containers: Reopen in Container**
  ([`.devcontainer/`](../.devcontainer/), Node 24, runs `npm ci`).
- **Plain Docker:**
  `docker run --rm -it -v "$PWD":/app -w /app -p 8080:8080 -p 8081:8081 node:24-slim sh -c "npm install && npm run dev"`

## VS Code & debugging

With the dev container or a local Node 24 ([`.vscode/launch.json`](../.vscode/launch.json)):

- **F5 → "Server"**: the server with breakpoints in `server/` and `shared/` (restarts on changes,
  the browser code is compiled in the background).
- **"TV (Chrome)" / "Phone (Chrome)"**: Chrome with breakpoints in `client/` (source maps).
- **"Server + TV"**: both at once. **"Bots"**: simulated players. **"Tests: all"** /
  **"Tests: current file"**.

Editor features come from VS Code's own TypeScript (the TypeScript 7 package that builds the
project ships no language server for the editor).

### Formatting

Run `npm ci`, trust the workspace, and install the recommended Prettier VS Code extension. VS Code
formats JavaScript, TypeScript, CSS, HTML, JSON and JSONC files on save using the project's pinned
Prettier version and configuration. Agents use the same commands:

```bash
npm run format -- path/to/file.ts path/to/file.css
npm run format:check -- path/to/file.ts path/to/file.css
```

Formatting rewrites whole files. Apply it only to files you change and review the diff, especially
when a file contains unrelated work. Existing files are adopted gradually; pull requests check
formatting only for changed files in these languages, not the entire repository.
Generated files, runtime data, and mounts are ignored by Prettier.

## Build, type check, tests

```bash
npm run build        # type-check everything, bundle the browser code (dist/web)
npm run typecheck    # type-check only
npm test             # build + the tests your changes can affect, in parallel
npm run test:all     # build + every test (~70 s on 16 cores)
node --test test/poker.test.ts   # one test file
```

`npm test` picks the tests from what changed against `origin/main`: a change inside one game's
folders runs that game's tests, shared code runs every test that loads it, docs run nothing –
[Tests: what runs when](dev/testing.md) has the rules. Pull requests run the same selection in CI,
`main` runs everything. For TV and phone layouts there is `scripts/shoot.sh <id> [--phone]`.

The music plays from pre-rendered files in `<audio>` elements, the sound effects are synthesized
live: [Audio performance](dev/audio-performance.md) has why (slow TV boxes lagged with the live
music), how the player works and what to measure on a device.

Server code uses only TypeScript syntax that can simply be erased (no `enum`, `namespace` or
constructor parameter properties – `erasableSyntaxOnly` enforces it). Server and test imports end
in `.ts`; browser imports use logical URLs (`/js/common/dom.js`, `/shared/items.js`), which
`client/tsconfig.json` and the bundler map to the sources.

The oldest browsers the pages are built for are Safari 16.4 and Chromium 94, the browser of the smart
TVs of 2023: [Old TV browsers](dev/old-tvs.md) has what that means for code and CSS.

### Delivery: bundles, caching, compression

Nothing is loaded from a CDN – fonts, PixiJS and everything else come from the server.

- `npm run build` bundles every page (`client/js/<page>/main.ts`) and every game part
  (`client/games/<id>/host|player|fixtures.ts`) with esbuild; code they share goes into common
  chunks. File names carry a content hash (`/assets/js/host/main-AB12CD34.js`), every file is
  stored next to a `.br` and a `.gz` copy.
- `dist/web/manifest.json` maps the logical URLs to the hashed files. The server
  ([`server/web.ts`](../server/web.ts)) writes it into every page as an import map, so
  `import(`/games/${id}/host.js`)` keeps working; stylesheets and worklets go through `asset()`
  (`client/js/common/assets.ts`). PixiJS stays a separate vendor file (`pixi.js` in the import map).
- Caching: `/assets/…` is `immutable` (a new build has new names); pages and the logical URLs are
  revalidated (`ETag` → `304`), so a reload picks up a new build at once and loads only what
  changed. Pictures in `public/img` carry the build id (`?v=`), the translations a hash.
- Update pending: every page carries the version it was made from (`ps-version`: build +
  translations + theme), and every websocket connection starts with the running server's (`version`).
  When the server was updated and restarted while a TV or phone stayed open, the two differ and
  the page shows _UPDATE PENDING_ with a refresh button (`client/js/common/update.ts`). Nothing
  asks the registry: an image that is only available changes nothing until the server runs it.
- Compression: brotli or gzip, whatever the browser accepts – precompressed for the build, cached
  in memory for everything else (SVGs, JSON).

### TV and phone layouts without playing

`/preview.html` renders a game's TV and phone screens from sample data
(`client/games/<id>/fixtures.ts`) for any number of fake players – no lobby, bots or timers.
`scripts/shoot.sh poker --players 3,8 --size 16:9,4:3` takes screenshots of all TV screens into
`shots/`, `--phone` of the phone screens (needs Docker: Playwright image, `node_modules` cached in
a volume per lockfile, ~20 s for 32 shots) and fails on page errors; `--still` makes two runs
comparable pixel by pixel.
Details in [Writing a game](../server/games/README.md#tv-preview--screenshots-fixturests).

### Content

`node scripts/check-content.ts` checks the built-in content of all games (parse errors, number of
entries per game and set, duplicates); `-v` lists every set, `-s` also warns about similar
questions. The formats are described in [Content files](shares/content.md).

`node scripts/lang-status.ts` rewrites the [language table](../README.md#languages) in the README
(UI strings per language, playable games, content entries per game, from `GameDef.countContent`);
run it after adding or translating content or strings – `test/lang-status.test.ts` fails while
the table is out of date.

## Project layout

```
server/            Node.js server (no framework): HTTP, WebSockets (ws), JSON store
  types.ts         stored data, services (deps) and the game module contract (GameDef, GameCtx)
  room.ts          room / game orchestration, teams, audience, VIP, achievements, results
  rooms.ts         all lobbies (owned by the VIP that opened them), idle detection, admin actions
  arcade.ts        arcade minigames: best scores and hidden achievements (games run in client/js/player/arcade/)
  admin.ts         the admin page's HTTP API (admin port, LAN only)
  content.ts       loader for the *.txt content files (shared by all games)
  text.ts          cleaning, profanity filter and forgiving matching of typed answers
  cards.ts         decks, hands and cheat tracking for card games
  geo.ts           pixel maps (Natural Earth) and distances for Kartenraten
  items.ts         the item catalog: built-in (content/shop/) and own items, pictures → cache
  botbrain.ts      bot players (scripts/bots.ts, demo mode): every game brings its own (GameDef.bot)
  discord/         optional Discord bot, see docs/discord-bot.md
  moderator/       optional AI moderator, see docs/ai-moderator.md
  web.ts           delivery of the pages and bundles: import map, compression, caching
  kit/             shared mechanics: timing.ts (fair timing for remote players), loop.ts
                   (realtime simulation), history.ts (lag compensation)
  games/base.ts    base class for round based games (timers, scores, waitFor)
  games/<id>/      server side of each game (+ bot.ts, i18n/<lang>.json)
shared/            code and types for server and browser
  protocol.ts      every websocket message, view and profile (types only)
  games/<id>.ts    the views, events and messages of each game (+ small rule helpers the phone shares)
  items.ts         shop item types, slots, prices and avatar constants
  itemfiles.ts     the item JSON (name, price, placement …): what is valid
  draw-core.ts     drawing operations (Kritzeln)
client/            browser code (bundled to dist/web/assets; imports use the URLs /js/…, /games/…)
  js/common/       pixel renderer (avatars, crown, emoji), sound (music player, sound effects), websocket, i18n,
                   ui.ts (screens, timers, intros, standings), api.ts (what game screens get),
                   clock.ts (server clock sync), ticks.ts (smooth realtime ticks),
                   drawing pad, cards (hands, piles, touch drag & drop), text input, settings form
  js/host/         host screen: lobby, podium, stats
  js/player/       start page (HOST / JOIN, host login), phone app: auth, profiles, selfies (common/sticker-editor.ts,
                  then align.ts: eyes and mouth), shop.tsx and achievements.tsx (pages on top of the
                  profile, page.tsx), emote bar
  js/admin/        admin page: nav.ts is the menu (one view per section, tabs, #section/tab), needs.ts
                   what the red "needs you" box lists; lobbies, Discord bot and profiles in main.ts,
                   the other sections in files of their own
  js/preview/      preview (/preview.html): TV and phone screens from fixtures, fake players
  js/ui/           Preact kit: screen() for screenRouter, components, pad hooks, countdown signals;
                  lobby.tsx: the lobby's controls, the same on the TV and the owner's phone;
                  party.tsx: the Slop-Party's
  games/<id>/      host.tsx + player.tsx of each game (Preact) + fixtures.ts: sample screens
public/            static files: HTML, CSS (incl. games/<id>/*.css), images
types/             declarations for the untyped bits of packages (qrcode)
content/<lang>/    built-in content per language: questions/, songs/, figures/ and one folder per game
content/shop/      the built-in shop items: <id>.png (+ .back.png, .pattern.png) + <id>.json per item
mounts/            examples of every share (also the local defaults, see above)
i18n/              core translations
test/              node:test unit + e2e tests
scripts/           bots.ts (simulated players), dev.ts (npm run dev), shoot.ts/.sh (TV screenshots),
                   check-content.ts (content checks), lang-status.ts (README language table),
                   avatars.ts (contact sheet of avatars wearing items), shop-art.ts (draws the shop items
                   for women), item-views.ts (their side and top pictures),
                   build-web.ts (bundles), test.ts + test-impact.ts (test runner, docs/dev/testing.md),
                   social-preview.ts + discord-banner.ts + demo-reel.ts (README image, Discord
                   bot banner, promo clip – see below)
docs/              this documentation
```

## Adding a game

See [Writing a game](../server/games/README.md) for the module contract, and the design docs of
the existing games (linked from each [game page](../README.md#games)) for worked examples. Ideas
for future games are collected in [`IDEAS.md`](../IDEAS.md).

## Translations

The language is server-wide: `GAME_LANG=<lang>` (default `de`, currently `de` and `en`).

**UI strings**

- Core strings: `i18n/<lang>.json` (`_locale` drives number formatting and speech, `_language`
  is the language's own name, `bots` the bot texts, `items` the shop item names)
- Per game: `server/games/<id>/i18n/<lang>.json`
- A missing file or key falls back to German, key by key.

**Content** (questions, words, figures, songs, …) lives in `content/<lang>/<kind>/` – e.g.
`content/en/questions/`, `content/en/wortverbot/`. There is no fallback to German content: a game
with no content files for the selected language is greyed out in the lobby, shows a "not
translated yet" note and cannot be started. Custom content from the mounts (`/questions`,
`/content/<game>`, …) counts for every language. Check new files with
`GAME_LANG=<lang> npm run check-content`.

Translating a game: copy the German folder, adapt the items to the target culture (don't
translate 1:1 what only makes sense in Germany), and run the check. Then update the
[language table](../README.md#languages) with `node scripts/lang-status.ts`.

## CI / Docker image

[`.github/workflows/docker.yml`](../.github/workflows/docker.yml) runs the type check and the tests
on every push/PR and publishes a multi-arch image (amd64 + arm64, so it runs on a Raspberry Pi/NAS)
to GHCR:

| Trigger                    | Tags                                                       | Channel                                     |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------- |
| every commit to `main`     | `:beta`, `:sha-<commit>`                                   | `RELEASE_CHANNEL=beta`: beta games included |
| a release (release-please) | `:latest`, `:<version>` (e.g. `0.1.0`), `:<major>.<minor>` | `RELEASE_CHANNEL=stable`: beta games hidden |

`:latest` only ever moves with a release.

Every image contains the [pre-rendered music](dev/audio-performance.md#pre-rendered-music):
[`music.yml`](../.github/workflows/music.yml) renders it (cached by its input hash, so usually it
is only restored) and the image build gets `public/music/` as an artifact in its build context.
The tests get the same files. Every release also has it as `partyslop-music-<version>.zip`.

The image builds (`docker.yml`, `pr-image.yml`) pull Docker Hub images (BuildKit, binfmt, `node`)
through Google's copy `mirror.gcr.io`: Docker Hub limits anonymous pulls from GitHub's shared
runners, and a build that hit the limit failed in "set up buildx".

## Beta games

A game with `beta: true` in its `GameDef` (`server/games/<id>/index.ts`) is only offered in the
beta channel (`:beta` image, dev checkouts) or with `BETA_GAMES=1`, and gets a **BETA** badge in
the game selection (TV lobby and VIP remote). Its texts and achievements stay registered in every
channel (`allGames` in [`server/games/index.ts`](../server/games/index.ts)), so earned titles and
items don't disappear; only the picker, demo mode and everything else that uses `deps.games`
leave it out. New games start with the flag. When a game is ready, remove the flag and add its id
to `STABLE` in `test/channels.test.ts` – it ships with the next release.

## Public server

`PUBLIC_SERVER=1` is for a server that strangers use. It only offers the games with `public: true`
in their `GameDef`; new games are off until somebody has checked them. The questions:

- Do we have the rights to everything the game shows and plays (pictures, songs, texts)?
- Are its name and look clearly our own?
- Does it name real people or companies in a way they could object to?

Not released: Song Quiz (songs from YouTube), Besiedeln (close to a known board game) and
Tretstart (names real companies and how they failed). New lobbies also start family-friendly (the
host can switch to 18+), and there is no music library. A VIP can have three lobbies open (`MAX_LOBBIES`), and
the AI moderator keeps no notes and sees no profile pictures. Self-hosted servers don't set the variable
and keep everything.

## Commits & releases

Commits on `main` follow [Conventional Commits](https://www.conventionalcommits.org/), with the
game or area as scope:

```
feat(bowling): training mode with target per throw
fix(lobby): keep the game tiles' gap on 4:3
docs: split the README
chore(deps): bump sharp
```

- `feat` → minor version, `fix` / `perf` → patch, `feat!:` or a `BREAKING CHANGE:` footer →
  breaking (minor while below 1.0). Only `feat`, `fix`, `perf` and `revert` show up in the
  changelog; `docs`, `refactor`, `test`, `build`, `ci`, `chore`, `style` don't trigger a release.
- In a squash merge the **PR title** becomes the commit message: the _PR title_ workflow checks it.
  In a rebase merge the messages of the PR's commits count instead, each one on its own. They and
  commits pushed straight to `main` need the format too – nothing enforces it there.

[release-please](https://github.com/googleapis/release-please) (config:
[`release-please-config.json`](../release-please-config.json), current version:
[`.release-please-manifest.json`](../.release-please-manifest.json)) keeps a release PR open that
collects every `feat`/`fix` since the last release, with the next version, `CHANGELOG.md` and the
`package.json` version. Merging it tags `vX.Y.Z`, publishes the GitHub release and builds
`:latest`. To force a version, add a `Release-As: 1.0.0` footer to a commit.

### Correcting the release notes

A feature can be merged and then be redesigned or dropped before the next release. Its commit is on
`main` and stays there, but release-please reads the description of the merged PR too: a block in it
[replaces the commit message](https://github.com/googleapis/release-please#how-can-i-fix-release-notes)
in the release notes and for the next version number. Add it at the end of the **old** PR's
description and keep the rest of the text:

```
BEGIN_COMMIT_OVERRIDE
chore(tanks): glass dome, replaced by #123
END_COMMIT_OVERRIDE
```

- **The feature is gone or was replaced:** a `chore` line as above. It is hidden from the notes, and
  the new PR's own `feat` or `fix` describes what players get.
- **The feature is still there, but the note is wrong:** the corrected `feat(…): …` line. Several
  entries are separated by a blank line.
- **When:** just before the new PR is merged (when you turn on its auto-merge). Editing a PR starts
  nothing: release-please reads the block on the next push to `main`, which is that merge. If the
  new PR is already merged, the next push picks it up; if the release should come first, run the
  `release-please` job of the last _Docker_ run on `main` again. If the new PR is closed instead,
  remove the block. Then check the notes in the open release PR.
- **PRs with several commits, merged with rebase:** the block replaces the message of _every_ commit
  of the PR. A `chore` line therefore hides all of them, and a `feat` line appears once per commit.
  So use it only if none of the PR's entries should stay. Otherwise leave the PR alone and tell the
  owner which entry is wrong: it can be corrected in `CHANGELOG.md` and the GitHub release after the
  release.
- **Already released:** the block has no effect any more. The new PR's entry in the next release
  describes the change.

Don't edit the release PR or its `CHANGELOG.md` by hand: release-please overwrites both.

### Auto-merge

The `main` ruleset requires four checks: **Tests passed** (build and quick tests of _Tests_),
**PR title**, **PR image** and **Core review** (see [below](#core-review)). They are made to take
about two minutes. Press **Enable auto-merge** on a PR (or `gh pr merge --auto --squash <number>`)
and GitHub merges it as soon as all four pass; if one fails, the PR stays open. A PR does not have
to be up to date with `main` before it is merged – otherwise every merge would hold up all other
auto-merging PRs.

The long tests run on the PR too (**All tests passed**), but nothing waits for them, and `main`
runs every test after the merge. So `main` can be red for a while: fix it in a PR of its own. A
release never is – on the release PR and on Dependabot's PRs **Tests passed** stands for every
test the change can affect ([what runs when](dev/testing.md#ci)).

The release PR works the same way: enable auto-merge on it, and once its checks pass it is merged –
the _Docker_ workflow then tags `vX.Y.Z`, publishes the GitHub release, runs every test and builds
`:latest`; beside them it makes the README's promo GIF again ([Promo reel](#promo-reel)). If more `feat`/`fix` commits land on `main` in the meantime, release-please updates the
PR, its checks run again and auto-merge stays on.

The job names of the first three checks and the status name **Core review** are what the ruleset
lists: renaming one means updating the ruleset (_Settings → Rules → Rulesets → main_).

### Release app

Workflows on a PR that `GITHUB_TOKEN` pushed (release-please's default) only start after someone
presses _Approve workflows to run_. So release-please acts as a small GitHub App of its own, whose
pushes start the checks right away. The app also publishes the README's promo GIF: the ruleset
_media branch_ lets only admins and this app change or delete the branch `media`. One-time setup:

1. [Create the app](https://github.com/settings/apps/new?name=partyslop-release&description=release-please%20for%20partyslop&url=https://github.com/teasit/partyslop&public=false&webhook_active=false&contents=write&pull_requests=write&issues=write)
   – the link fills in the name, no webhook, and the permissions _Contents_, _Pull requests_ and
   _Issues_: read and write. Press _Create GitHub App_.
2. On the app's page, copy the **Client ID** and under _Private keys_ generate a key (a `.pem`
   file is downloaded).
3. _Install App_ → this account → _Only select repositories_ → `partyslop`.
4. Store both for the workflow, then delete the `.pem`:

   ```sh
   gh variable set RELEASE_APP_CLIENT_ID --body <client id>
   gh secret set RELEASE_APP_PRIVATE_KEY < ~/Downloads/partyslop-release.*.private-key.pem
   ```

Without them, `docker.yml` falls back to `GITHUB_TOKEN` and the release PR's checks wait for
approval again. The issue triage (below) uses the same app for its pull requests.

### Issue triage

[`issue-triage.yml`](../.github/workflows/issue-triage.yml) lets Claude look at new issues, on
GitHub's runners (nothing has to run at home). It checks whether the problem is real, already fixed
in a newer release (the 🚩 reports name the running version), fixed on `main` but not released yet,
or already being fixed in an open PR. It answers on the issue in German and labels it (`confirmed`,
`fixed in release`, `fixed, not released`, `fix in PR`, `duplicate`, `not a bug`, `needs info`).
For a confirmed problem it opens a PR from `claude/issue-N` with "Closes #N" – auto-merge stays off,
you review and merge it.

It starts for:

- a new issue from you, a collaborator or a **trusted user**
- the label **`claude`** on any issue, e.g. one from someone else – you vouch for its text; the run
  removes the label again, so adding it once more starts another run
- _Actions → Issue triage → Run workflow_ with an issue number, or
  `gh workflow run issue-triage.yml -f issue=67`

Trusted users are the repository variable `CLAUDE_TRUSTED_USERS`: GitHub logins separated by commas,
without spaces. To add someone, set the whole list again (or edit it under _Settings → Secrets and
variables → Actions → Variables_):

```sh
gh variable get CLAUDE_TRUSTED_USERS
gh variable set CLAUDE_TRUSTED_USERS --body "teasit,klopverli,Crytek420,newname"
```

Anyone on that list can make Claude work on your subscription with text they wrote, so only add
people you trust. Issue text never reaches a step that holds a token with write access: Claude gets
a read-only `GITHUB_TOKEN`, the comment, labels, branch and PR are made afterwards with a token of
the release app, from Claude's answer.

Claude runs on the Claude subscription behind the secret `CLAUDE_CODE_OAUTH_TOKEN`. When it expires
or is revoked, make a new one and store it again:

```sh
claude setup-token
gh secret set CLAUDE_CODE_OAUTH_TOKEN
```

Every run counts towards the subscription's usage limits (at most 80 turns per run).

### Core review

Tests show that code does what its tests say – not whether the tests were bent to make a change
pass, or whether a game rebuilt what the kit already has. So pull requests that change code shared
by all games are checked against the house rules in [`AGENTS.md`](../AGENTS.md#house-rules) by
Claude: [`core-review.yml`](../.github/workflows/core-review.yml) sets the commit status
**Core review**, a required check, so auto-merge waits for it.

| The PR changes …                                                                   | Core review                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------- |
| only games' own files (`server/games/<id>/`, `client/games/<id>/`, a new test …)   | passes at once                                    |
| only version and changelog, from release-please                                    | passes at once                                    |
| only `package*.json` / workflow versions, from Dependabot                          | passes at once ([Dependabot](#dependabot) merges) |
| shared code or an existing test – a draft                                          | waits until the PR is ready for review            |
| shared code or an existing test – from the owner, a collaborator or a trusted user | Claude reviews it: passes or **needs owner**      |
| shared code or an existing test – from anyone else                                 | **needs owner** (Claude isn't asked)              |

Which case applies is decided by [`scripts/pr-policy.ts`](../scripts/pr-policy.ts) (tested in
`test/pr-policy.test.ts`). The release and Dependabot cases also require that every commit is the
bot's own, signed one and that no other file changed. A changed or deleted test always counts as
shared: house rule 6.

**Needs owner**: Claude's findings are in a comment on the PR (one, updated with every review).
Fix them and push – that reviews again – or, if the change is fine as it is, the owner adds the
label **`review-core-ok`**, which passes the check. Only the owner's label counts (anyone else's is
removed again), and a new push removes it: the approval was for the code as it was.

How it is built: the workflow runs on `pull_request_target`, so it and `scripts/pr-policy.ts` come
from `main` – a PR can't change how it is judged. Claude Code starts in a checkout of `main`, so
it loads `main`'s settings and hooks, never a PR's; the PR's code lies next to it as plain files
(without `.git`, `.claude/` and `.mcp.json`), and Claude reads it and the diff with Read, Grep and
Glob only – no shell, no editing, no web, no write token – and judges it by `AGENTS.md` as it is
on `main`. Nothing of the PR is run. GitHub blocks `pull_request_target` on public repositories
unless an Actions policy allows it: this repository's policy (_Settings → Actions → Policies_)
allows it for `core-review.yml` and `dependabot-auto-merge.yml` only. It uses the same
`CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_TRUSTED_USERS` as the [issue triage](#issue-triage), at most
30 turns per review. Other labels don't start a review.

To see what it would say about any PR, old ones included, without touching the PR: _Actions → Core
review → Run workflow_ with the PR number (`dry_run` on: the verdict lands in the run's summary
only), or `gh workflow run core-review.yml -f pr=112`.

### Dependabot

[`.github/dependabot.yml`](../.github/dependabot.yml) looks for updates every Monday: npm packages
(all patch and minor updates in one grouped PR, each major update on its own) and the GitHub
Actions. Its PR titles are Conventional Commits: `fix(deps): …` for what ships in the image (a
patch release), `chore(deps-dev): …` and `ci(deps): …` for the rest.

[`dependabot-auto-merge.yml`](../.github/workflows/dependabot-auto-merge.yml) turns on auto-merge
for **patch and minor** updates: they merge once the required checks pass (Core review passes
Dependabot updates by itself). **Major** updates – and minor ones below 1.0, like `@pixi/3d`
0.1 → 0.2 – get the label **major update** and wait: a maintainer reads the changelog and merges
by hand. The decision is `dependabotMerge()` in `scripts/pr-policy.ts`. Auto-merge is turned on with
the [release app](#release-app)'s token, so the merge starts the workflows on `main` like any other.
The app can't merge changes to `.github/workflows/`, so updates of the GitHub Actions are merged
by hand – they are major updates anyway (`@v7` → `@v8`).

## Social preview

[`docs/partyslop.svg`](partyslop.svg) is the feature overview in the README and the repository's
social preview (1280×640). It is generated by [`scripts/social-preview.ts`](../scripts/social-preview.ts)
from the app's own branding: the PARTY📺SLOP wordmark with the TV buddy (`shared/tvbuddy.ts`), the
English `app.tagline`, the game count from `server/games/index.ts`, the colours of the default theme ([`shared/themes.ts`](../shared/themes.ts)) and the
embedded fonts. The feature tiles are the `TILES` list in the script – edit that, never the SVG.
A test fails when the committed SVG is stale (e.g. after adding a game).

GitHub's social preview only accepts PNG/JPG, so the script also renders
[`docs/partyslop.png`](partyslop.png) with headless Chromium; upload it under
_Settings → General → Social preview_:

```bash
node scripts/social-preview.ts            # SVG + PNG (set CHROMIUM=… if it isn't on PATH)
node scripts/social-preview.ts --no-png   # SVG only
node scripts/social-preview.ts --check    # fails if the SVG is out of date
```

### Discord bot banner

[`docs/discord-banner.svg`](discord-banner.svg) (680×240) is the banner hosts can give their
[Discord bot](discord-bot.md), generated the same way by
[`scripts/discord-banner.ts`](../scripts/discord-banner.ts) from the same branding (wordmark,
tagline, stable game count, colours, fonts) plus the `CHIPS` list. Discord lays the bot's avatar
over the bottom left corner, so that stays empty. It also renders
[`docs/discord-banner.png`](discord-banner.png) (Discord takes no SVG), and a test fails when the
SVG is stale – so adding a stable game means re-running both scripts:

```bash
node scripts/discord-banner.ts            # SVG + PNG
node scripts/discord-banner.ts --check    # fails if the SVG is out of date
```

### Promo reel

[`scripts/demo-reel.ts`](../scripts/demo-reel.ts) cuts a looping promo animation for
social media from the demo mode: bots play each game on a throwaway server, headless Chromium
records the TV screen, and the liveliest stretch of every recording (no intro, waiting or podium
screens) becomes a 3.6-second clip with the game's name below it. The last 4 seconds are the
PARTY📺SLOP wordmark with the slogan (22 s with the five default games). Out come a GIF (800 px,
loops forever), on request an MP4 for YouTube & co., and the animated SVG they are rendered from.
Everything lands in the gitignored `shots/reel/`; recordings are cached there.

```bash
node scripts/demo-reel.ts                         # default games → shots/reel/partyslop-reel.gif + .svg + sheet.png
node scripts/demo-reel.ts poker draw geo memory   # these games, 3.6 s each
node scripts/demo-reel.ts --at draw=40 --speed poker=1.5   # pick the moment / play faster
node scripts/demo-reel.ts --mp4                   # also partyslop-reel.mp4 (1280×720, H.264)
node scripts/demo-reel.ts --record-only --all     # record every demo, a contact sheet each
node scripts/demo-reel.ts --style tv              # the TV buddy plays them, static in between → partyslop-tv.*
```

Needs Chromium and ffmpeg. The reel is German by default. `--lang en` writes `partyslop-reel-en.*`
and by default runs Colonize, Doodle, Durak, Map Guess, Snake Pit, Nine Men's Morris and Pair
Hunt; English content covers only some games (see the language table in the README). Claude Code has a skill for the whole loop:
`.claude/skills/demo-reel/SKILL.md`.

The GIF in the README's Games section is `partyslop.gif` on the branch `media`: one commit that
holds only that GIF and is replaced every time, so the GIFs don't pile up in the history of main
(a release asset can't be shown in a README – GitHub serves it as a download). Every release makes
it again with [`promo-reel.yml`](../.github/workflows/promo-reel.yml) – English, TV style, the
moments picked automatically – and attaches the GIF and the MP4 to the release. Only admins and
the [release app](#release-app) may change or delete `media` (ruleset _media branch_). To replace a dull
one, run that workflow by hand (Actions → Promo reel → Run workflow, or
`gh workflow run promo-reel.yml`), or pick the moments yourself:

```bash
node scripts/demo-reel.ts --readme                 # English TV reel → shots/reel/readme/partyslop.gif + .mp4 + sheet.png
node scripts/demo-reel.ts --readme --at besiedeln=20.8 --publish   # …and replace the README's GIF (branch media)
```

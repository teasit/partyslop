---
name: demo-reel
description: Make the looping promo animation for social media (22 s: 3.6 s per game, then 4 s of slogan) – a GIF (plus MP4 for YouTube and an animated SVG) cut from the demo mode, where bots play the games, ending on the PARTY📺SLOP wordmark and slogan. Use when asked for a promo, teaser, trailer, reel, GIF, preview video or animation of the games, or to change which games or moments it shows.
---

# Demo reel (shots/reel/partyslop-reel.gif)

`scripts/demo-reel.ts` does everything; never edit its outputs by hand. It

1. **records** each game's demo (`server/demo.ts`: four bots in their own in-memory room) from a
   throwaway server (`test/helpers.ts` `startServer`) in headless Chromium, ~15 frames/s with the
   TV's screen and phase (`turn:draw` …), cached in `shots/reel/rec/<lang>/<game>/`,
2. **picks** a clip per game: the stretch with the most motion (plus a little colour), on one
   screen and phase, never the intro, loading or the demo's podium (or `--at game=second`),
3. **composes** an animated SVG – the master: 3.6 s per game (`CLIP`; 5 games → 18 s),
   scaled to 7/8 in a frame with an accent border; the band below shows the game's icon,
   name and tagline (sliding in) and a small PARTY📺SLOP; yellow/pink/cyan bars wipe between clips;
   the last 4 s (`END`) are the end card (wordmark with the animated TV buddy, `app.tagline` · cyan
   highlight, the stable games' icons, the GitHub URL), then a hard cut back to the first clip,
4. **renders** from the SVG's clock (`setCurrentTime`): `partyslop-reel.gif` (800 px, 20 frames/s,
   loops forever, ~2 MB), `sheet.png` (every 0.5 s) and with `--mp4` an H.264 MP4 (1280×720, 30
   frames/s).

## Loop

1. `npm ci` if `node_modules` is missing. Chromium on PATH (`chromium`, `chromium-browser`,
   `google-chrome`) or in `CHROMIUM=…`, and ffmpeg.
2. To choose games: `node scripts/demo-reel.ts --record-only --all` records every demo game (~1 min
   each, 3 at a time) and writes `rec/<lang>/<game>/sheet.jpg` – a frame every 2 s labelled with
   its second and screen:phase. **Look at the sheets**: pick games that look different and show
   something happening (cards, chips, a map, a drawing, the roast battle). Default: `DEFAULT_GAMES` (per language).
3. `node scripts/demo-reel.ts [games…] [--mp4]` prints per game the start second, speed, score
   and size and writes `picks.json` with the command line that repeats exactly these clips; each
   recording's `sheet.jpg` now frames its clip in yellow.
4. **Look at it**: Read `shots/reel/sheet.png` (and a frame or two of the GIF at its real size:
   `ffmpeg -i shots/reel/partyslop-reel.gif -vf "select=eq(n\,20)" -fps_mode passthrough f.png`).
   Check that every clip shows the game in action – not a waiting or word-choice screen, a
   scoreboard, an empty canvas or a half-finished transition. The automatic pick favours motion, so
   it sometimes takes a blinking "VS" over the actual joke, or the finished drawing on the
   scoreboard over the bot drawing it: move such a clip with
   `--at game=second` (read the second off the recording's sheet), or speed a slow one up with
   `--speed game=1.5`. Iterate – recordings are reused, `--fresh` records them again (new random
   content, so the seconds change).
5. Check the files: GIF ≲ 5 MB (`--gif-width 640` or `--gif-fps 10` if not), the end card
   18–22 s, and `ffprobe` says 22.0 s (games × 3.6 s + 4 s).
6. Hand over `shots/reel/partyslop-reel.gif` (and `.mp4`/`.svg`). `shots/` is gitignored – commit
   a reel only if the user asks, e.g. to `docs/`. Most networks take the MP4 as it is (YouTube, X,
   LinkedIn, Mastodon); the GIF suits READMEs, chats and forums.

## Options

| | |
|---|---|
| `games…` | the games, in order (any game with a demo, beta ones too) |
| `--lang de` | language of the demos and the slogan. Built-in content (quiz questions, words, places) is German only, so `en` runs only games without content – Besiedeln, Durak, Nine Men's Morris, Pair Hunt (its defaults) and the beta action games – and the script says so before it records. Files get the language: `partyslop-tv-en.gif`, `tv-sheet-en.png` |
| `--at draw=21.5,poker=40` | clip start in seconds of the recording, instead of the automatic pick |
| `--speed 1.5,poker=2` | playback speed: for all games, and/or per game |
| `--gif-width 800`, `--gif-fps 20` | GIF size and frame rate (keep fps a divisor of 100: 10, 20, 25) |
| `--mp4`, `--no-gif` | also the MP4 / skip the GIF |
| `--fps 10`, `--quality 80` | frames per second of the clips and their WebP quality inside the SVG |
| `--style tv` | the TV buddy style (below) instead of the framed clips |
| `--fresh`, `--jobs 3`, `--record-only`, `--all` | see above |

## TV style (`--style tv`)

The TV buddy itself – `shared/tvbuddy.ts`, its screen widened to 16:9 – fills the frame and plays
the clips like TV channels: its animated face (looks around, blinks) → static → channel 01 with a
banner (icon, name, tagline) at the bottom left of the screen → static → … → its face with heart
eyes → it shrinks into the PARTY📺SLOP wordmark with the slogan, icons and URL → grows back into
the first frame, so the loop has no cut. 3.6 s per game, 26 s with five games. The same picks and
`--at`/`--speed` work for both styles; its files are `partyslop-tv.*`, `tv-sheet.png`,
`tv-picks.json`. The static is the expensive part of the GIF (noise hardly compresses): it changes
every 0.1 s in 8 px blocks on the 8 px grid, so the 800 px GIF keeps it as whole 5 px blocks –
other `--gif-width`s cost more.

## Where to change what

Constants at the top of the script: `CLIP` (3.6 s per game), `END` (4 s end card; the loop is
games × `CLIP` + `END`), `DEFAULT_GAMES`, `HIGHLIGHT`
(second half of the slogan per language), `SKIPPED` (screens never picked), `URL_TEXT`, the frame
(`SCALE`, `FY`); `COLOUR` weighs colour against motion in the pick. Layout: `label()`,
`miniWordmark()`, `wipe()`, `endCard()`; TV style: `TV_T` (its timeline), `U`/`SCREEN` (size),
`bigTvArt()`, `staticFrames()`, `channelBanner()`, `tvEndCard()`. Colours, fonts and the wordmark's geometry come from
`scripts/social-preview.ts`, the TV buddy from `shared/tvbuddy.ts`, game names and taglines from
`server/games/<id>/i18n/<lang>.json`, the icons from `public/img/games/<id>.svg`.

Docs for humans: `docs/development.md#promo-reel`.

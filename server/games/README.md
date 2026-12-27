# Writing a game

A game consists of four parts:

```
shared/games/<id>.ts              the contract: views, events and messages (types only)
server/games/<id>/index.ts        game logic (authoritative, runs on the server)
server/games/<id>/i18n/de.json    texts: name, tagline, settings.*, ach.*, stats.*, …
client/games/<id>/host.tsx        renders the TV screen (Preact)
client/games/<id>/player.tsx      renders the phone controller (Preact)
client/games/<id>/fixtures.ts     sample TV and phone screens for the preview (recommended)
public/games/<id>/<id>.css        styles (optional)
server/games/<id>/bot.ts          the bot player, GameDef.bot (optional, recommended)
scripts/game-icons/<id>.ts        the pixel-art icon → public/img/games/<id>.svg
docs/games/<page>.md              the player docs
```

There is no list to register in: `server/games/index.ts` picks up every `server/games/<id>/`
folder (the folder name must equal the `id`), and `order` in the `GameDef` sets its place in the
game selection (gaps of 10, so pick a free number in between). That's it: the lobby, settings form,
podium (with poses + crown), stats screen, achievements and emotes are provided by the core.

### Keep a new game in its own files

Several games are often developed in parallel branches. Everything a game needs is a field of its
`GameDef` or a file in its own folders, so two game branches never edit the same file:

| What                                                  | Where                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| place in the game selection                           | `order`                                                                      |
| bot player (demo mode, lobby bots, `scripts/bots.ts`) | `bot(kit)` in `server/games/<id>/bot.ts` (see `BotKit` in `server/types.ts`) |
| 60-second demo on the join page                       | `demo: { …short settings }`, `demoRuns` (screens it must not skip)           |
| AI moderator: how chatty, what the game is            | `moderator: { talk, about }`                                                 |
| TV and phone preview                                  | `client/games/<id>/fixtures.ts`                                              |
| pixel-art icon                                        | `scripts/game-icons/<id>.ts`, then `node scripts/game-icons.ts`              |
| beta                                                  | `beta: true` – new games start in beta                                       |

Don't add the game to shared lists: the README's games table and the "N games" in
`docs/partyslop.svg` only count released games, and `STABLE` in `test/channels.test.ts` only
changes when a game leaves beta – those edits belong in that later change.

### Kit at a glance

Before you build something for a game, look here. If it's close but not quite right, add an option
to the kit part instead of writing your own; if a second game needs something one game has, move
it into the kit ([AGENTS.md](../../AGENTS.md), house rules 2 and 3) and add its row here.

| You need …                                                          | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| rounds, deadlines, scores, "go on when everybody is done"           | `RoundGame` (`server/games/base.ts`) – `after`, `waitFor`, standings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| standings between rounds, the end of the game                       | `RoundGame.sendStandings(key, last, deltas?)` + `Scores` (TV) and `PlayerScores`, `Points` (phone) of `/js/ui/scores.js`; `RoundGame.finishRanked(achievement)`: the lone winner's achievement, saves, podium                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| a vote on answers                                                   | `Ballot` (`server/kit/ballot.ts`): who may vote, own answers, the audience apart, censoring; its screens: `Writing`, `VoteFoot`, `CensorButton`, `useVotersIn`, `Voters`, `AnswerAuthor` (TV), `PhoneVote`, `AllDone` (phone) of `/js/ui/vote.js`, texts `common.vote.*`, CSS `.vt-*` in `shared-host.css`                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| fair reaction times and deadlines for remote players                | `ctx.elapsed`, `ctx.actedAt`, `ctx.grace`, `ctx.latency` (`server/kit/timing.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| a realtime simulation                                               | `RealtimeLoop` (`server/kit/loop.ts`); lag compensation: `History` (`server/kit/history.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| a training mode (raw sensor data to tune the controls)              | `server/kit/training.ts` + `GameDef.training` (admin page: list, download, delete); a `GameDef.solo` for one tester without teams (Kanu-Cup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| smooth realtime pictures on the TV                                  | `TickQueue` (`/js/common/ticks.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| a realtime picture as of now, not as old as the tick                | `Predictor` (`/js/common/predict.js`): moves every tick on by its age with the game's own movement rule, shared with the server (`moveHead` in `shared/games/snake.ts`, `coast` in `shared/games/blast.ts`); instead of `TickQueue`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| a late input counts from when it was made                           | `credit(ctx.actedAt(pid))` (`server/kit/timing.ts`, at most 150 ms) with `History`: a snake's turn starts where it looked back then, a bomber goes back to the corner (`Arena.rewind`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| screens per view, game events, emotes in the game                   | `screenRouter` (`/js/common/ui.js`), `screen`, `useGameEvent`, `useEmote`, `useMusic`, `useOnce` (`/js/ui/screen.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| intro, rules, countdown bar, standings, teams, waiting faces        | `HostIntro` (`aside`: a preview next to the rules), `PlayerIntro` (every game's phone intro – a PC then shows only the TV picture; `icon`: a quiz variant's own), `Rules`, `TimerBar` (`tick`: the last seconds are heard), `Standings`, `TeamsBar` (TV and phone), `DoneFaces` (`/js/ui/components.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| show how to hold and move the phone                                 | the how-to kit `/js/common/howto/index.js`: a phone in 3D with hands, played as a script of steps with a caption each – `padHowto` (sideways, left thumb on the stick, right thumb on a button or stick), or your own from `sideways`, `stick`, `tap`, `together`, `strokes` …; shown by the `howto` prop of `HostIntro` and `PlayerIntro` (`<HowTo>`, `/js/ui/howto.js`). See its [README](../../client/js/common/howto/README.md)                                                                                                                                                                                                                                                                                                                     |
| "Bereit": the players cut the intro short                           | nothing to do: a TV view with `screen: 'intro'` is one (a new `key`: a new intro). The page shows "Bereit!" on the phones and the ready faces on the TV (`/js/common/intro-ready.js`); once every online player (bots aside) pressed it, the game gets `{ a: 'next' }` as from "Weiter" (`Room.intro`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| a reveal on the phone: answers with authors and voters              | `RevealList` (`/js/ui/reveal.js`) – in step with the TV (`first`, `step`), stamps, own answer outlined; makes a game playable without a TV                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| play without a TV on a PC: the PC layout                            | `useWide`, `WideFrame` (`/js/ui/wide.js`) – from 900×600 the stage big on the left, "Dein Zug" (`mine`) and the table as panels on the right; `fill`: the stage as high as the window; `corner`: no side column – the stage is the whole width, laid out like the TV, and `mine` (if any) a small panel in its bottom left corner (Durak; Kritzeln without one, its guess field sits under the guesses); `WideTable`: everybody's seat, score and turn. It asks for the whole page (`usePageLayout('whole')`, `/js/ui/layout.js`): no TV picture next to it. A screen with nothing to press asks for `'watch'` (`PlayerIntro` does): a PC shows only the TV picture. All others keep the phone layout beside the TV picture. CSS `.wf*` in `player.css` |
| a phone with a big picture (map, board) and controls                | `PictureColumns` (`/js/ui/columns.js`) – upright one column (head, picture, controls); held sideways the picture left as big as the height allows, the head right and the controls below it scrolling on their own. One component tree: turning keeps every state. Size the picture with `--pcols-h` / `--pcols-pic-max`. Besiedeln, Schrabbeln                                                                                                                                                                                                                                                                                                                                                                                                         |
| keys on a PC                                                        | `useKeys` (`/js/ui/keys.js`) – one map for every game: Enter/Space `main`, 1–9 `choice` (both once per press), arrows/WASD `move`, Esc `back`, `more` for a game's own keys; text fields are never taken, nor the digits of the number pad (the player's emotes)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| countdowns that don't re-render, clock text                         | `useTimeLeft`, `useEverySecond`, `barStyle` (`/js/ui/time.js`), `fmtClock` (`/shared/clock.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| typed answers, numbers, confirm buttons on the phone                | `TextEntry`, `NumberPad`, `ConfirmButton`, `CoinButton` (a price as number + coin icon, the word for coins in its aria-label) (`/js/ui/components.js`); cleaning and matching on the server: `server/text.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| a picture that stays in view while one types about it               | `useKeyboardFit(ref)` (`/js/ui/layout.js`) – while a field in the element has the focus on a phone, the page fits above the on-screen keyboard instead of being pushed up by it; lay the screen out for it with `.kb-fit .xy-…` (Kritzeln's guessers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| an emoji on a canvas                                                | `EMOJI_FONT` (`/js/common/emoji-font.js`) as its `font`: a device without emoji (Raspberry Pi OS Lite) gets ours. In the DOM nothing to do: `Emoji`, `emojiImg`, and text in `--title` / `--body` have it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| a player's face, avatar, mood                                       | `Face`, `Avatar`, `Bust` (`/js/ui/components.js`), `MoodBust` (`/js/common/bust.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| a player's avatar in the game's own picture (it walks, sits)        | `AvatarSprite` (`/js/common/pixel.js`): `set` it in every frame, it only paints what never showed before. `frame` is the picture (shared, never painted again: one texture per canvas, `onFrameDrop` says when to free it); `canvas` always shows the latest one. From the waist up on a 2D canvas: `BustSprite`. In PixiJS (2D and 3D): `sprite.texture = avatarTexture(avatar)` (`/js/common/avatar-texture.js`) in every frame – each picture is uploaded once and shared                                                                                                                                                                                                                                                                            |
| playing cards                                                       | `PlayingCard`, `Hand`, `Pile`, `Suit` (`/js/ui/cards.js`); decks and hands on the server: `server/cards.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| a map or picture with pins                                          | `PinMap` (`/js/common/pinmap.js`) – fitted on the TV; pan, pinch, wheel and tap on the phone; markers, lines and circles on it (`over`). Extend it for a game's own marks (Kartenraten, Wimmelbild)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| drawing                                                             | `DrawBoard`, `drawPad` (`/js/common/draw.js`: palette, sizes, fill, eraser, two-finger zoom, undo/redo buttons and Ctrl+Z / Ctrl+Y – redo re-sends the undone group, no op of its own), operations and checks: `shared/draw-core.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| the phone as a game pad                                             | `usePadSession`, `isPc` (`/js/common/device.js`), `useController`, `EmoteStrip` (`/js/ui/pad.js`), `<pp-joystick>` … (`/js/common/controller/`), `cleanPad` on the server – on a PC the pad is a column next to the TV picture (the field), played with the keys, no touch stick/buttons (`.pad-desk`; `desk: 'hud'`: a HUD over the full TV picture; `desk: 'dock'`: a bar of buttons along the bottom under the TV picture, e.g. Epochenschlacht; `desk: false`: own view)                                                                                                                                                                                                                                                                            |
| pad settings, toasts, a start screen                                | `usePadMenu` – the ⚙ menu every pad with a stick has (`test/pad-menu.test.ts`): size, hand, inverted axes (`labels` names them for the game), aim by tilt or touch, the game's own switches (`more`); a pad outside of Preact: `PadGear` + `PadSettings` + `loadPadPrefs` / `savePadPrefs`, `PadToast`, `PadKeys`, `PadStart` + `Controller.lock` (`/js/ui/pad.js`); CSS `.pp-pad*` themed with `--pp-accent`                                                                                                                                                                                                                                                                                                                                           |
| the field on the phone, the camera on the own player                | `usePhoneView(api, game)` (the player's switch; on without a TV), `PhoneViewButton` (📱/📺), `PhoneField` (makes and destroys the game's stage), `PhoneTop` (standings between the rounds) of `/js/ui/phoneview.js`, `.pp-viewing` on the pad; `FollowCam` (`/js/common/follow-cam.js`). Used by Bombenstimmung (moves the canvas), Schlangengrube (draws the part around the snake) and Hordenalarm (a second camera for its Pixi stage) – such a game is `screen: 'helps'`                                                                                                                                                                                                                                                                            |
| looking around, aiming by touch, tilt                               | `<pp-look>` / `lookZone`, `<pp-button>` `drag`, `Controller.addLook` / `setInvert` / `setTiltInput` / `set`, `<pp-tilt>` (filtered, `calibrate`, `warn`) (`/js/common/controller/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| smoothing a noisy sensor or stick                                   | `OneEuro`, `stickAxis` (`shared/controller.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| screen shake (2D and 3D)                                            | `Shake` (`/js/common/shake.js`); 3D: `shakeCamera` (`/js/common/3d/fx.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| landscape-only / portrait-only phone screens                        | `screenRouter(…, { landscape: true })`, `landscapeOnly`, `portraitOnly(root, { busy })` (`/js/common/landscape.js`), `<PlayerIntro landscape>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| a button pressed while the other thumb steers                       | `onTap` (`/js/common/tap.js`): a second finger makes no `click`, so a button that listens to one is dead while the player holds the stick. Used by `EmoteStrip` and `createEmoteButtons`; a `<pp-button>` does not need it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| a player's emote buttons (cooldown, ★ favorites)                    | `createEmoteButtons` (`/js/common/emote-buttons.js`) – the phone's emote bar and panel, a PC's floating emote bar; `numpadEmote` / `press`: the number pad's digits send the first ten of the bar (so `useKeys` never takes them); CSS in `player.css`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| the top bar (host screen, and a PC that plays)                      | `createTopbar`, `publishTopbar` (`/js/common/topbar.js`) – fixed top right over the screen: a player's icons, the host's ⏸/▶ ⏩ 🏠 (icons only), 🔊; a › tab in front folds it (`.folded`, kept in localStorage); `--topbar-w`/`--topbar-h` say how far it reaches (`--topbar-room` in `shared-host.css`); CSS in `pixel.css`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| a PC's floating emote bar (draggable, unfolds, resizable)           | `createEmoteFloat` (`/js/common/emote-float.js`) – above every screen on a PC, so a game never draws emotes there (`EmoteStrip` shows none on a PC); CSS in `player.css`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 3 … 2 … 1 after a pause                                             | `createResumeCount` (`/js/common/resume-count.js`) – the TV and the phones show it over every real-time game, a game needs nothing for it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| emotes popping up in free space                                     | `createEmotePops` (`/js/common/emote-pop.js`), `emoteSpot` (`/js/common/emote-space.js`) – the TV, and a PC's page while a game shows its own PC layout (the hidden TV picture hands its emotes over: `window.psEmote`); CSS in `pixel.css`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| emotes over the players' heads in the game's picture                | `HeadEmotes` (`/js/common/head-emotes.js`): `show` in `onEmote`, `update` every frame; size `--head-emote`. On the phones, too: `GameDef.phoneEmotes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| bring a phone to a PC (motion games)                                | `pairPanel`, `phoneReady` (`/js/common/phone-pair.js`) – the QR code with the one-time link, or that the phone is there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| an achievement toast                                                | `achievementToast` (`/js/common/achievement-toast.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| a phone or a big screen?                                            | `isPhone()` (`/js/common/device.js`): touch and a short side under 600 px (an iPad mini is not a phone), `?tv` overrides                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| inviting to a lobby: its link, QR code, copy, share sheet           | `lobbyLink`, `qrSrc`, `copyLink`, `shareLink` (`/js/common/share.js`) – the TV lobby and the VIP remote                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| the TV picture on a player's screen                                 | `createTvView()` (`/js/common/tvview.js`): `/tv/<CODE>?embed` (read-only, plays on the page's music engine: `audio.shareWith`) scaled from 1280×720 – next to the controls from 744 px, full screen behind 📺 in the owner's remote on phones                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| motion sensors, microphone                                          | `needs: ['motion']` + `/js/common/motion.js`; `mic` (`/js/common/mic.js`), pitch: `shared/pitch.ts`; the phone's orientation (attitude filter, quaternions): `shared/attitude.ts`, gyro axis order: `AxisOrderCheck`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| "your turn" and "hurry" buzzes                                      | `useAttention(api, owes ? { key, endsAt, turn } : null)` (`/js/ui/screen.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| music and sounds                                                    | `useMusic('thinking', { intensity, fade })` (`/js/ui/screen.js`) names a screen's music; `api.audio` (`playMusic`, `setIntensity`, `ding`, `fanfare` …), on phones with sound on too (`SFX_NAMES`); calm thinking music: `/js/common/music-puzzle.js`; party music by genre and the podium's tunes: `/js/common/music-party.js`; a race track's own tunes: `/js/common/music-kart.js` (all written with the arranger, `/js/common/audio/arranger.js`: chords, melodies as text, drums); a new menu track goes into a genre (`GENRES` in `/js/common/audio/songs.js`), `playMusic('victory')` plays another victory tune every time; music through the ages (`stoneAge`, `medieval`, `gunpowder`, `modern`): `/js/common/music-ages.js`; `switchMusic(name)` changes the playlist mid-game like a skip; music from pre-rendered files (`npm run music`; intensity = tempo, `stakes`/`countdown` calm or tense), live sound effects; phones and PCs play the TV's track along from where it is (`followMusic`, [Audio performance](../../docs/dev/audio-performance.md))                                      |
| how something ended: won, lost, out, a draw                         | `audio.win()`, `roundOver()`, `oops()`, `thud()`, and `fanfare()` for the podium only – jingles never overlap; `roundEnd(audio, { winners, players, teamOf }, wait)` (`/js/common/round-end.js`) picks one for the end of a round; [which sound when](../../docs/dev/sound-design.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| one sound button: music and effect sliders                          | `soundButton(audio, { track, skip, note })` (`/js/common/sound-panel.js`) – the TV's top bar and the phone's header; its rows alone: `soundRow(kind, control)` (the VIP remote, for the TV)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| guns, explosions, hits, creatures, signals                          | `audio.fx('ak')`, `audio.fx('explosion', { vol, rate, wait })`, `audio.loadFx(…)` when the screen opens – 52 sounds, thinned out in a burst, on the phones too; listen: `/preview.html?sounds` ([the sound library](../../docs/dev/sound-library.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| a popover that closes on a click outside                            | `dismissOutside([button, pop], close)` (`/js/common/popover.js`) – also Escape, and a click on an iframe (a PC's host screen) while it is open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| something over the phone's screen that the back gesture closes      | `closeOnBack(el, close)` (`/js/common/back.js`) when it opens – for sheets, pages and editors; change the address with `setAddress(url)`, and give an iframe a new element for a new address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| wake audio, start it on a tap, ring through Silent Mode             | `/js/common/audio-wake.js` (`wakeAudio(ctx)` for "interrupted" iOS too; `onGesture(fn)` – also the end of a tap, iOS refuses pointerdown; `playThroughSilentMode(on)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| a repeating timer that keeps its pace in a background tab           | `/js/common/every.js` (`every(ms, fn)` → stop; a worker's timer, setInterval without workers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| many moving sprites, particles (2D)                                 | PixiJS from `/vendor/pixi.mjs` ([Using a rendering engine](#using-a-rendering-engine-eg-pixijs))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| a 3D scene                                                          | the 3D kit `/js/common/3d/index.js` (PixiJS 3D: `Stage3D`, `Geo`, `Props`, `Billboard`, `ChaseCam` …), see its [README](../../client/js/common/3d/README.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| a 2D pixel stage on the TV                                          | `Stage2D` (`/js/common/stage2d.js`): the PixiJS canvas, its loop and its end; a game's stage has `start()` and `frame(dt)`; when `frame` returns false, nothing is drawn: a scene that stands still is free; `transparent`: over a painted floor, `resize()`: fills a box                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| a picture that fits a slow device (a Raspberry Pi, an old phone)    | `Stage2D` and `Stage3D` (`scale: 'auto'`) give up pixels, then every second frame, while frames are missing; `stage.quality.lean`: leave out extras. A stage with its own loop: `Quality` (`/js/common/quality.js`) Pixels that do not make it faster come back; `Stage3D` keeps 252 on its short side (`keepSharp`).                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 3D trees, explosions, knock-outs, split screen                      | 3D kit: `trees` (`fir`, `leafy`, `poplar`, `birch`), `Effects` (`explode`, `puff`, `stars`), `knockout()` for a `Billboard`, `MultiView` (one canvas, `fit` + `onGrid`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| where the views of a split screen lie, how many a slow device draws | `/js/common/3d/viewgrid.js`: `fitGrid(n, W, H, aspect, gap)` – the grid that shows `n` cells biggest in a box; `viewGrid` – the same in whole canvas pixels; `ViewTurns` – fewer views per frame while the page stutters. `MultiView` uses all three; take them alone for a split screen of your own                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| a world around a 3D game: sky, ground, sea, weather                 | 3D kit: `moodStage('sunset')` + `new Environment(stage, 'sunset', { seed })` – 17 moods (day, night, winter, storm, space, synthwave, volcano, underwater …, [pictures](../../client/js/common/3d/README.md#a-world-in-five-lines)); the parts alone: `Sky3D`, `Water` (`heightAt`, `float`), `Weather`, `islandGround`, `landGround`, `NeonGrid`                                                                                                                                                                                                                                                                                                                                                                                                       |
| hits, pick-ups, shots, magic in 3D                                  | 3D kit `Effects`: `explode`, `splash`, `sparkle`, `confetti`, `muzzle`, `beam`, `electric`, `freeze`, `heal`, `portal`, `trail` …                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| hills, dunes, craters, islands from a seed; ground tiles            | `shared/scenery/` (pure maths, for server and screens): `hills`, `dunes`, `craters`, `islandShape`, `levelled`, `waveHeight`; seamless pixel tiles `tilePixels(kind)` (2D too), in 3D `tileTexture(kind)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| things to look at: crates, trees, buildings, pickups …              | the models of `shared/models/packs/` ([README](../../shared/models/README.md), pictures in [`docs/dev/models/`](../../docs/dev/models/), gallery `/preview.html?models=basics`) – one source for 3D (`ModelKit` of the 3D kit: `scenery`, `add`, `crowd`) and pixel sprites in 2D games (`modelSprite`, `modelFrames` in `/js/common/model-sprites.js`); team colours, variants, moving parts, sizes for collisions                                                                                                                                                                                                                                                                                                                                     |
| game mechanics that run on the server and on the screens            | [`shared/kit/`](../../shared/kit/README.md) – pure building blocks (time and dice come in as arguments), "you want … → use …" and ten game ideas in its README; the next rows are the short version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| tile maps, ways, who sees whom                                      | `Grid`, `distances` + `flowStep` (many chasers), `findPath`, `lineFree`, `raycast` (`shared/kit/grid.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| walking along walls, crowds, shoves, steering                       | `slideMove`, `outOfCircle` / `outOfBox`, `separate`, `addKnock` / `stepKnock`, `seek`, `flee` … (`shared/kit/move.ts`); who is near among hundreds: `SpatialHash` (`shared/kit/spatial.ts`); shapes and angles: `shared/kit/geom.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| bullets, grenades, lasers, explosions                               | `volley`, `flyShot` (pierce, bounce, gravity), `homeIn`, `lob`, `castBeam`, `splash`, `assistAim` (`shared/kit/projectiles.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| status effects (slow, burn, shield, giant …)                        | `Effects` with `EFFECTS` or a game's own (`shared/kit/effects.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| item boxes, weighted dice, shuffling, spawn places                  | `Loot` (helps whoever is behind, pity), `pickWeighted`, `ShuffleBag`, `shuffled`, `pickSpawn`, `farSpawn` (`shared/kit/loot.ts`); combos and comeback points: `shared/kit/combo.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| waves of monsters that fit the players                              | `WaveDirector`, `planWave`, `Pacer` (`shared/kit/waves.ts`); their minds: `Machine`, `canSee`, `Memory`, `Patrol`, `Stuck` … (`shared/kit/brain.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| a goal for the round: laps, flags, zones, sudden death              | `LapCounter`, `Checkpoints`, `Flags`, `Collection`, `Escort`, `LastStanding`, `MatchClock` (`shared/kit/objectives.ts`); `CapturePoint`, `Hill`, the shrinking safe zone, `Danger` with a warning (`shared/kit/zones.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| platforms, hammers, belts, launch pads, portals                     | `shared/kit/movers.ts` – the same `Motion` as the models, so what is drawn is what hits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| levels from a seed                                                  | `rooms`, `caves`, `arena`, `island`, `loop`, `scatter` (`shared/kit/mapgen.ts`): everything reachable; smooth hills: `shared/kit/noise.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| floors, walls and whole levels seen from above (2D)                 | the pixel-art kit `shared/pixels/` ([README](../../shared/pixels/README.md), pictures `tiles`, `walls`, `decals`, `level-<theme>` in [`docs/dev/models/`](../../docs/dev/models/)): `buildLevel` makes a level from rows of text in one of 12 themes (arcade, graveyard, lab, street, beach …), `readLevel` tells the server where the walls are, `LevelView` (`/js/common/pixel-stage.js`) shows it with moving liquids and its light (gallery `/preview.html?level=castle`, also `?fx=` and `?backdrop=meadow`); single parts: `paintGround`, `edgeTile`, `wallPieces`, `decal`, `scatter` (as canvases: `/js/common/pixel-art.js`)                                                                                                                   |
| a hundred small pictures in a 2D stage without a slow TV            | `Atlas` (`/js/common/atlas.js`): canvases on a few shared textures, `atlas.of(canvas)`; lamps that don't flicker: `steady: true` (`shared/pixels/light.ts`) One picture as big as the screen (a floor, the night): `Picture` (`/js/common/picture.js`), half the fill cost of a `Sprite`.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| explosions, sparks, smoke, shields, confetti … (2D)                 | `FxPlayer` (`/js/common/pixel-stage.js`): `fx.play('explosion', x, y)`, the frames for a canvas: `fxFrames` (`/js/common/pixel-art.js`), all effects: [`fx.webp`](../../docs/dev/models/fx.webp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| light and mood (2D): night, torches, fog, dark corners              | `shared/pixels/light.ts`: `darkness`, `lightCircle`, `lightCone`, `vignette`, `fogTile`, `flicker` … ([`light.webp`](../../docs/dev/models/light.webp))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| painting pixels without a canvas (server, scripts, browser)         | `Raster` (`shared/raster.ts`): an RGBA buffer with rects, lines, polygons, `blit` and `lay`; `rasterCanvas` (`/js/common/pixel-art.js`) makes a canvas of it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| a landscape behind a side view or a menu (parallax)                 | `Backdrop` (`/js/common/backdrop.js`; PixiJS: `BackdropView`, `/js/common/backdrop-pixi.js`) with one of the 25 themes of `shared/backdrops/themes/` ([README](../../shared/backdrops/README.md), pictures `docs/dev/models/backdrop-*.webp`): layers, animations, lights, snow and rain, `wind`; only a sky: `Sky2D`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ground, water and platforms seen from the side                      | `paintTerrain(mask, w, h, TERRAINS.grass, seed)` paints any solid mask (craters: only the changed `area`), `FluidStrip` / `paintFluid` (water, lava, acid …), `piece('wood', 'ledge', { n: 5 })` for ledges, bridges, ladders, lifts, spikes, springs, doors with their boxes ([README](../../shared/backdrops/README.md))                                                                                                                                                                                                                                                                                                                                                                                                                              |
| repeatable random numbers (maps, scenery)                           | `rng(seed)` (`shared/rng.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| questions, words, songs, pictures, maps                             | `server/content.ts` (`content/<lang>/`), `ctx.music`, `WikiImageCache` (`server/wikiimg.ts`), `server/geo.ts`; a game that needs content sets `contentDirs` (lobby: "not translated yet") and `countContent(lang)` (with `countEntries`, for the README's language table)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| a bot player                                                        | `bot(kit)` in `server/games/<id>/bot.ts` (`BotKit` in `server/types.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## The contract

Everything the server sends to the screens and back is described once, in
`shared/games/<id>.ts`. Server and browser both import it, so a renamed field is a build error
on both sides.

```ts
export type DrawingHostView =
  | { screen: 'intro'; key: string; endsAt: number; rounds: number }
  | { screen: 'vote'; key: string; drawings: { pid: string; likes: number }[] };

export type DrawingPlayerView =
  { screen: 'intro'; key: string } | { screen: 'vote'; key: string; voted: boolean };

export type DrawingTypes = {
  host: DrawingHostView; // ctx.host(…)
  player: DrawingPlayerView; // ctx.player(…) / ctx.allPlayers(…)
  hostEvent: { e: 'liked'; pid: string }; // ctx.hostEvent(…)
  playerMsg: { a: 'like'; pid: string }; // what the phone sends (onPlayer)
  // optional: audience, playerEvent, hostMsg
};
```

Views are plain JSON. Give each view a `screen` and a `key` that changes whenever the screen
should be rebuilt (e.g. `q3`), and keep it the same for updates of the same screen.

## Server module

```ts
import { RoundGame } from '../base.ts';
import type { GameDef } from '../../types.ts';
import type { DrawingTypes } from '../../../shared/games/drawing.ts';

interface DrawingSettings {
  rounds: number;
}

class Drawing extends RoundGame<DrawingTypes, DrawingSettings> {
  override start() {
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + 10_000,
      rounds: this.s.rounds,
    });
  }

  onPlayer(pid: string, msg: DrawingTypes['playerMsg']) {
    // msg comes from a phone: check every field before using it
  }
}

const drawing: GameDef<DrawingSettings, DrawingTypes> = {
  id: 'drawing',
  icon: '🎨', // emoji, rendered as pixel art
  minPlayers: 3,
  maxPlayers: 12,
  screen: 'own', // what it needs from a shared screen: own, helps or shared (below)
  achievements: [{ id: 'liked_by_all', icon: '❤️' }], // texts in i18n: ach.<id>.name/desc
  // a crude name: { id, icon, nsfw: true } – SFW lobbies show ach.<id>.sfwName/sfwDesc (else ★-masked)
  stats: ['likes'], // keys of profile.stats.games.<id> shown in the profile (i18n: stats.<key>)

  // Settings shown in the lobby. Types: number {min,max,step,default,unit}, multi {options,default},
  // select {options,default,iconOnly}, bool {default}, info {text,warn} (display only).
  // An option's `icon` is an emoji (pixel icon if shared/ui-icons.ts has one – flags too: 🇩🇪 via
  // flagEmoji('de')); `iconOnly: true` shows only the icons, the label becomes the tooltip.
  async settingsSchema({ config }) {
    return [{ key: 'rounds', type: 'number', min: 1, max: 10, step: 1, default: 3 }];
  },

  create(ctx, settings) {
    return new Drawing(ctx, settings);
  },
};
export default drawing;
```

A game instance (`GameInstance` in `server/types.ts`) has `start()` and optionally
`onPlayer(pid, msg)`, `onHost(msg)` (`{ a: 'next' }` when the host presses "Weiter" – or, on an intro, every player pressed "Bereit"),
`onAudience(pid, msg)`, `onLeave(pid)`, `onReconnect(pid)` (back within the grace period) and
`dispose()`. Nobody joins a running game: who comes in later (or comes back after the grace
period) watches as audience – until the lobby: everybody plays the next game.
`RoundGame` (`games/base.ts`) adds one pending step at a time (`after(ms, fn)`, skipped by
"Weiter"), scores and tie-aware standings, and "go on when everybody is done":

```ts
this.phase = 'write';
this.after(this.s.writeTime * 1000, () => this.vote()); // the deadline
this.waitFor(
  (p) => this.lies.has(p),
  800,
  () => this.vote(),
); // or earlier, when all wrote
```

`waitFor` is checked after every game message and when somebody drops out (an `onLeave` for it is
not needed); with nobody online it waits. A last argument `() => pids` waits for those players
only (e.g. the voters of a duel).

### Shared mechanics (`server/kit/`)

|                                |                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RealtimeLoop` (`kit/loop.ts`) | Fixed-rate simulation with the measured `dt` (timers fire late under load), stops by itself when `while()` is false; a pause ends with a countdown ([Pause](#pause))                                                                                                                                          |
| `ctx.elapsed(pid, since)`      | How long a player took (reaction times, "fastest answer"): measured on their phone, bounded by what the server saw – the same reaction counts the same, 20 ms or 400 ms away. Use it, not `Date.now() - since`                                                                                                |
| `ctx.actedAt(pid)`             | When the player acted (server clock) – e.g. reject answers given after the deadline: `if (ctx.actedAt(pid) > this.endsAt) return`                                                                                                                                                                             |
| `ctx.grace()`                  | How long a deadline should wait for answers still on their way: `this.after(answerMs + ctx.grace(), …)`                                                                                                                                                                                                       |
| `ctx.latency(pid)`             | The player's round trip (ms)                                                                                                                                                                                                                                                                                  |
| `History` (`kit/history.ts`)   | Lag compensation for realtime games: poses of the last second, `ctx.viewAge(pid)` says how far to look back (see Schnappschuss)                                                                                                                                                                               |
| `kit/training.ts`              | Training mode of sensor games: `saveTraining` / `labelTraining` one JSON file per throw or race in `<DATA_DIR>/<id>-training/`, `cleanSamples` / `cleanEvents` check phone recordings. With `GameDef.training.row` the admin page lists, downloads and deletes (`clearTraining`) them (see Bowling, Kanu-Cup) |

Rules that the screens compute, too (movement, projectiles, zones, levels …), are in
[`shared/kit/`](../../shared/kit/README.md); each part has its row in the
[kit table](#kit-at-a-glance) above.

The server runs its TypeScript directly (Node type stripping): only syntax that can simply be
erased – no `enum`, `namespace` or constructor parameter properties.

### `ctx` API (`GameCtx<DrawingTypes>`)

|                                                                                   |                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.host(data)`                                                                  | Set the current host view (sent to all host screens, re-sent on reconnect)                                                                                                                                                                                                                                                                              |
| `ctx.player(pid, data)` / `ctx.allPlayers(pid => data)`                           | Set the view of one/all players                                                                                                                                                                                                                                                                                                                         |
| `ctx.audience(data)`                                                              | Set the view of watching phones (`audience: true` in the game definition)                                                                                                                                                                                                                                                                               |
| `ctx.hostEvent(data)`                                                             | Fire-and-forget event to the host (sounds etc.)                                                                                                                                                                                                                                                                                                         |
| `ctx.playerEvent(pid, data)` / `ctx.broadcastEvent(data)`                         | Fire-and-forget events to phones; `pid` may be a list of players, the event is then put together once for all of them                                                                                                                                                                                                                                   |
| `ctx.timer(ms, fn)`                                                               | Timer that is cleared automatically when the game ends; returns a cancel function                                                                                                                                                                                                                                                                       |
| `ctx.everyOnline(done)`                                                           | Every online player is `done` (false when nobody is online) – `RoundGame.waitFor` does this for you                                                                                                                                                                                                                                                     |
| `ctx.participants()` / `ctx.onlineParticipants()` / `ctx.isOnline(pid)`           | Players                                                                                                                                                                                                                                                                                                                                                 |
| `ctx.teams()` / `ctx.teamOf(pid)`                                                 | Teams (`teams: { min, max }` in the game definition; `maxPerTeam`: no bigger teams, so the lobby offers at least as many as hold everybody; with `optional: true` the lobby chooses free-for-all or teams, and in free-for-all `teams()` is `[]` / `teamOf()` is `null`; with `solo(settings)` true one person plays and the lobby has no teams)        |
| `ctx.isBot(pid)`                                                                  | A lobby bot plays: nobody to wait for (a vote, a "skip")                                                                                                                                                                                                                                                                                                |
| `ctx.profile(pid)`                                                                | The public profile (name, color, avatar …)                                                                                                                                                                                                                                                                                                              |
| `ctx.heldUntil()`                                                                 | The countdown after a pause runs until then (0: none): a clock of your own stands still that long                                                                                                                                                                                                                                                       |
| `ctx.unlock(pid, achId)`                                                          | Unlock an achievement (shows toasts on TV + phone)                                                                                                                                                                                                                                                                                                      |
| `ctx.stat(pid, key, n=1)` / `ctx.getStat(pid, key)`                               | Persistent per-game stats                                                                                                                                                                                                                                                                                                                               |
| `ctx.data()` / `ctx.save()`                                                       | Persistent per-game storage, shared by all lobbies                                                                                                                                                                                                                                                                                                      |
| `ctx.content(ns?)`                                                                | Content tracking of the hosting VIP: pass it to `pickFresh` (unused content first) and call `.markUsed(keys)` at the end – a new cycle starts once everything was used (admin page shows progress)                                                                                                                                                      |
| `ctx.moderate({ kind, what, facts?, secrets?, hidden?, weight, image?, stale? })` | Offer a moment to the AI moderator (no-op without API key): `what` in plain German, player **names** in `facts`, the still-secret solution in `secrets` (never said – also filtered from the answer), `weight` 0…1 (1 = always, queued if it is talking), `image` a lazy PNG, `stale` → stay silent once the moment has passed. See `server/moderator/` |
| `this.pname(pid)` / `this.modStandings(round, rounds, deltas?)`                   | `RoundGame` helpers: a player's name for `facts`, and a low-weight comment on the standings between rounds. Don't comment while players need to listen or talk (song playing, explaining) – comment before or after.                                                                                                                                    |
| `ctx.finish([{ id, score, rank?, label? }])`                                      | End the game → podium, stats, core achievements. Optional `rank` (e.g. elimination order) and `label` ("1.200 Chips"). A game played in teams also passes `{ teams: [{ id, score }] }`: the podium shows them, and a Slop-Party (`server/party.ts`) gives its points by these scores (without them nobody gets any)                                                                                                                                                                                                                                   |
| `ctx.music`                                                                       | Song library (Song Quiz)                                                                                                                                                                                                                                                                                                                                |
| `ctx.t(key, params)`                                                              | Server-side translation                                                                                                                                                                                                                                                                                                                                 |

## Frontend modules

The screens are [Preact](https://preactjs.com) components (bundled with esbuild, nothing from a
CDN). `host.tsx` and `player.tsx` export `mount(root, api)`; `screenRouter` (`/js/common/ui.js`)
picks the component for the view's `screen` and wraps it with `screen(…)`: it is rendered when the
screen starts, re-rendered with every update of the view (same key: state and effects live on)
and unmounted when the key changes. Example: `client/games/zeitstrahl/host.tsx`.

```tsx
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, TimerBar } from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { DrawingHostView, DrawingTypes } from '/shared/games/drawing.js';

type Api = HostApi<DrawingTypes>;
type Ev = GamePart<DrawingTypes, 'hostEvent'>;
type View = DrawingHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/drawing/drawing.css');

export const mount = (root: HTMLElement, api: Api) =>
  screenRouter<View, Api, Ev>(root, api, { intro: screen(Intro), vote: screen(Vote) });

function Intro({ data, api }: Props<'intro'>) {
  return <HostIntro game="drawing" endsAt={data.endsAt} rules={[api.t('drawing.intro.rule1')]} />;
}

function Vote({ data, api }: Props<'vote'>) {
  useMusic('tension', { fade: 0.4 });
  useGameEvent<Ev>((e) => e.e === 'vote' && api.audio.submit());
  return (
    <div class="panel">
      <TimerBar endsAt={data.endsAt} tick />
      {data.done.map((pid) => (
        <Face key={pid} p={api.player(pid)} size={40} />
      ))}
    </div>
  );
}
```

Browser imports use the URLs the files are served at (`/js/common/ui.js`, `/shared/items.js`,
`.js` endings); `client/tsconfig.json` maps them to the TypeScript sources.

**State and signals.** State that changes between updates of the view – a selected card, a draft,
an open panel – is `useState` or a signal ([@preact/signals](https://preactjs.com/guide/v10/signals/)).
Use signals for what changes often: countdowns ([`/js/ui/time.ts`](../../client/js/ui/time.ts)):
`const left = useTimeLeft(data.endsAt)`, then `<div>{left.seconds}</div>` or
`<div class="bar" style={left.bar} />` – the text and the bar change on their own, without
re-rendering the component, from one clock (20 ticks a second) that runs only while a countdown is
shown; `useEverySecond(left, (s) => …)` for ticking sounds, `useCountdown` for what isn't JSX. A bar
of your own: `barStyle(fraction, color)` scales it – a new `width` per tick makes the TV lay out the
whole page again, and slow TV PCs then stutter. A clock
as text: `useComputed(() => fmtClock(endsAt - serverClock.value))`. Live rows (a scoreboard fed by
ticks) go into a small component that reads the signal, so only it re-renders.

**Canvases, Pixi/three.js stages, pad widgets** stay imperative: create them in a
`useLayoutEffect` on a `ref` and destroy them in its cleanup; DOM nodes made elsewhere
(`api.avatarEl`, a joystick) go in with `useMount(node)` / `useWidget(make, destroy)`. Things that
change every animation frame (a first-person overlay, a power bar) are updated through refs, not
state. Preact leaves nodes it didn't render alone, so a stage can append its canvas into a JSX box.

`/js/ui/screen.js`: `screen`, `useGameEvent`, `useEmote` (show a player's emote in the game itself,
return true), `useCountdown`, `useMusic` (the screen's music), `useOnce` (sounds), `useScreenRoot`.
`/js/ui/components.js`: `HostIntro`, `PlayerIntro`, `IntroBar`, `Rules`, `TimerBar`,
`PlayerMessage`, `DoneFaces`, `Standings`, `TeamsBar`, `ConfirmButton`, `TextEntry`, `NumberPad`,
`Face`, `Avatar`, `Emoji`, `IconText`, `GameIcon`, `Dom`, `useMount`, `useWidget`.
`/js/ui/pad.js` (game pads): `usePadSession` (screen on, full screen, sideways only),
`useController`, `useListener`, `EmoteStrip`. `/js/ui/cards.js`: `PlayingCard`, `Hand`, `Pile`,
`Suit`. Give list items a `key` (a player id) – `Face` only redraws when its player changes.

Useful parts of `api` (`client/js/common/api.ts`): `send(msg)` (phone → `onPlayer`; host:
`api.game(msg)` → `onHost`), `player(pid)`, `t`, `fmt`, `points`, `serverNow()` (for timers),
`audio` (chiptune engine with `playMusic('tension')`, `setIntensity(0..1)`, `ding()`, `fanfare()` …
– the TV plays a game's sound; a phone only what belongs to its own player, with its sound effects
off until the player turns them on: Vollgas' `sound.ts` hears the race from the own kart),
`avatarEl`, `faceEl`, `emojiImg`, `crownEl`, `vibrate` (phone), `audience` (phone: watching instead
of playing). `avatarEl(p, { hd: 4, head: 'mystery' })` draws a higher-res head (for real faces) or a question-mark head (see `client/games/whoami`).

**Moods in turn-based games**: `<Bust p={p} mood={…} />` (components) or `new MoodBust(p)`
(`/js/common/bust.js`) draws a player's avatar from the waist up, showing how they feel: `turn`
(thinking, a question mark above the head), `waiting`, `scored`, `lost` (sad), `timeout`
(angry) or any avatar pose. `mood` is the resting mood; `flash` plays one for a moment whenever
`flashKey` changes (imperative: `bust.flash('timeout')`), then the resting mood comes back. The
game decides where the bust goes (e.g. above the row of the player whose turn it is); it keeps
emote reactions and look changes. All moods side by side: the avatar lab
(`/preview.html?lab`).

Games that paint their own canvas (a game loop) use `new BustSprite(p)` from the same module:
the same `set` / `flash` moods, `face('front' | 'left' | 'right' | 'back')` to turn it (left /
right: the profile of the side view), and `draw(ctx, x, y)` every frame with the bottom centre
of the cut at (x, y). The cut is the waist (`BUST_H`) or any `cut` height; draw something over
it to seat the player in it (a tank's hull, see `client/games/tanks/scene.ts`). One art
pixel is one canvas pixel, so draw it on a canvas big enough for that (tanks paints its field
three times as big). Emote reactions and look changes reach it, too; `destroy()` it when it
leaves the screen.

**A sky for 2D scenes**: `new Sky2D({ w, h, colors, body: 'sun' | 'moon', stars, clouds })`
(`/js/common/sky.js`) paints an animated pixel sky – banded gradient, sun or moon, twinkling
stars, clouds in two layers drifting with `sky.wind`, birds now and then – with `draw(ctx, dt)`
first thing every frame (see tanks). Options passed as `undefined` keep their defaults. Whole
landscapes in parallax layers: `Backdrop` ([shared/backdrops](../../shared/backdrops/README.md)).

**Zoom on the phone**: `new ZoomView(canvas)` (`/js/common/zoom.js`) wraps a picture so it can be
pinched, wheeled and dragged, with + − ⟲ buttons; append `zoom.wrap`, and `zoom.dragged` tells a
tap from a pan (Besiedeln's island, the Panzerschlacht map). Markup rendered by Preact: pass the
element that already wraps it as `wrap` (nothing moves in the DOM) and an element as `controls` to
put the buttons in a column of their own beside the picture (Pärchenjagd's card grid). The pointer
is captured only once it pans or pinches, so a tap reaches the element under it. A picture that is
drawn on: `pan: false` leaves one finger to the drawing, `onPinch` tells it to drop the stroke the
first finger began, `buttons: false` and `onZoom` are for a zoom button of your own (`drawPad`).

Styling: the shared pixel CSS (`.panel`, `.btn`, `.chip`, `.card`, pixel fonts) is always loaded.
Game CSS lives in `public/games/<id>/` and is loaded with `useCss(…)` – and stays in the page
once loaded, so every class and `@keyframes` name gets the game's own prefix (`.xy-board`);
`test/game-css.test.ts` fails when two games define the same one. The TV's top bar (Pause /
Weiter / Beenden / sound) is fixed in the top right corner, over the screen: a header row in its
reach keeps clear with `padding-right: var(--topbar-room)` (the measured width, which changes with
Pause and the language; `--topbar-h` is its bottom edge).

### Emotes on the TV

Players' emotes pop up on the TV only in empty space: never over texts, pictures, canvases,
buttons or small painted boxes (rows, cards, chips, bars) – the TV finds those on its own. Big
things drawn with CSS that it can't tell from a background (a board, a figure, a panel that fills
up later) must be named: `screenRouter(…, { keepOut: '.xy-board, .xy-feed' })`, or
`emoteKeepOut()` returning the elements. Check a screen with `&emotes=1` in the preview
(`/preview.html?game=<id>&emotes=1`) or the demo (`/demo.html?game=<id>&emotes=1`): red is kept
free, yellow shows where a burst of emotes would land. `onEmote(pid, emote)` returning true shows
an emote in the game itself instead (Bombenstimmung: over the player). A game whose phones show the
players sets `phoneEmotes: true`: then every phone's `onEmote` gets them as well (Vollgas). A PC playing a game in its
own PC layout (`WideFrame`) has no TV picture to show them: its page shows them itself – in its
empty space, else over the stage – so a game does nothing for it.

### Preview & screenshots of TV and phone screens (`fixtures.ts`)

Working on a layout doesn't need a running game: `client/games/<id>/fixtures.ts` exports
`fixtures: Fixtures<XTypes>` – named host views – and `phone: PhoneFixtures<XTypes>` – named phone
views (whose phone: `me`, the audience: `audience: true`), built for any number of fake players
(typed against the contract, so they break the build instead of silently going stale). The
preview finds the file on its own (the server lists the games that have one at
`/preview/games.json`). Then:

- `/preview.html` lists every fixture; `/preview.html?game=<id>&fixture=<name>&players=8`
  renders a TV screen, `…&phone=<name>` a phone screen inside the phone app's frame (header,
  emote bar with two favourites) – reload after a change, `npm run dev` recompiles.
  A screen that is only played sideways (`landscapeOnly`) opened in an upright mouse window is
  shown in a 915×412 frame, as a phone held sideways shows it (a PC window keeps its own layout,
  a touch device shows the real gate) – don't design a portrait layout for it.
- `scripts/shoot.sh <id> --players 3,8 --size 16:9,4:3` screenshots every TV fixture into
  `shots/<id>/`, `--phone` the phone fixtures (390×844; `--size phone,phone-s` also 360×640); it
  fails on page errors (see `scripts/shoot.ts --help`).
- `--still` (`&still` in the URL) freezes what changes from load to load – the clock stands
  still (countdowns stay full, animated items show their first frame), `Math.random` is seeded,
  and once the screen has settled, animations jump to their end (endless ones stand at their
  start) – so two runs (before and after a change) can be compared pixel by pixel.

A fixture may return several views, applied in order – for screens that animate from the
previous state (see `showdown` in `client/games/poker/fixtures.ts`), plus `events` to fire. A
phone fixture's `taps` (CSS selectors) are clicked one after the other once the view is on – for
screens that are the phone's own state, like a selected card or a tab (see `card` and `trade` in
`client/games/besiedeln/fixtures.ts`).
Cover the states that stress the layout: min/max players, long texts, everybody out/all-in.

### Using a rendering engine (e.g. PixiJS)

The core deliberately uses plain DOM + small canvases: most party-game screens are text and UI.
For action-heavy games (many moving sprites, particles, physics) the engine is **PixiJS**, and
for 3D its `@pixi/3d` through the [3D kit](../../client/js/common/3d/README.md). Use those; don't
add another engine (house rule 1 in [AGENTS.md](../../AGENTS.md)). Import them only inside the
game's own scene files, so the rest of the app stays free of them.

`pixi.js` and `@pixi/3d` are dependencies; `copyVendor()` in `scripts/build-web.ts` copies their
browser builds (only those files, nothing else from `node_modules`) into the bundle, the import
map serves them at `/vendor/pixi.mjs` and `/vendor/pixi3d/…`, and `client/tsconfig.json` maps
those URLs to the packages' types. Bowling, Bombenstimmung and Hordenalarm use PixiJS in 2D;
`client/games/bowling/scene.ts` renders at 480×270 and scales up pixelated
(`image-rendering: pixelated`), which keeps the pixel look.

### What a game needs from the phones

`needs: ['motion']` in the game definition (Bowling) tells the lobby that the phones must deliver
motion sensors. Every phone probes them after connecting (`client/js/common/motion.ts`) and reports
`{ t: 'caps', motion }`; `RoomPlayer.motion` carries it to the TV, which marks players whose phone
can't play while that game is selected. The game itself should still offer a fallback.

### What a game needs from a shared screen

`screen` (required) says how much a game needs the TV – or the TV picture on a player's own screen
(`tvView`, see the kit table):

| `screen` | means                                                                     | e.g.                            |
| -------- | ------------------------------------------------------------------------- | ------------------------------- |
| `own`    | every phone shows what its player needs; no shared screen at all          | Besiedeln, Schätzomat, Mühle    |
| `helps`  | playable on phones alone, a shared screen makes it nicer (answers, board) | Lügenbaron, Schlangengrube      |
| `shared` | the game happens on the shared screen or its speaker                      | Hordenalarm, Bowling, Song Quiz |

The 📺 button in the lobby owner's remote lights up while a `shared` game is selected. A game that needs motion
sensors is `shared` (the throw is watched there). A game that is `helps` today can become `own` by
showing on the phones what only the TV shows.

A screen in the PC layout (`WideFrame`, see the kit table) is the whole game on a big screen:
while it shows, there is no TV picture next to it (📺 in the owner's remote still opens it). Screens without it – and
games without one – get the phone layout with the TV picture beside it.

### Beta

`beta: true` in the definition keeps a new game out of release images (`:latest`): it is only
offered in the beta channel (`:beta`, dev checkouts) or with `BETA_GAMES=1`, with a **BETA** badge
in the game selection. Remove the flag once the game is ready. See
[docs/development.md](../../docs/development.md#beta-games).

### Pause

The host can pause any game – on the TV and with the remote – unless its definition says
`pausable: false` (Karaoke: a song in step with the phones; Bowling, Golf, Kanu-Cup: throws and
strokes with the phone). While paused, every `ctx.timer` (and so `after`) stands still, player and
host game messages are dropped, bots wait, and the screens show a pause screen. On resume the room
moves every timestamp in the game object and in the sent views by the paused time – it knows them by
their value (a time between the game's start and tomorrow), whatever they are called – and sends the
views again: the screens are mounted fresh. So keep deadlines as absolute `Date.now()` timestamps
and schedule with `ctx.timer`/`after`, never with `setTimeout`.

**A game with a simulation** (`loop = new RealtimeLoop(…)` in a `RoundGame`) counts down 3 … 2 … 1
first, over the game that is already on screen: the loop beats, but with `dt` 0 and a `now` that
stands still, so ticks go out and nothing moves. Sticks and buttons are let go (`onLeave`), what a
phone holds during the countdown counts from the first step on (`whileHeld`). What such a game adds:

- `timed()`: its simulation objects (class instances) that keep timestamps – the room doesn't look
  into class instances by itself. Private `#fields` stay out of reach.
- `onResume()`: `super.onResume()`, then its full views – the last ones may be from the start of the
  round.
- A phone that simulates by itself (Vollgas) needs its state in the view (`mine`) and a clock that
  waits for the end of the countdown (`at`).

### Phone as a game pad (`/js/common/controller/`)

For action games the phone can be a game pad (Schnappschuss Spektakel uses it). The building blocks
are native custom elements (shadow DOM, Pointer Events) that work on their own:

|                 |                                                                                                                                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<pp-joystick>` | thumb stick: appears where the thumb lands (`mode="fixed"`: stays in the middle), value x/y in −1 … 1 with a dead zone, `stick` events                                                                                                                      |
| `<pp-button>`   | action button around a native `<button>`: `press` on pointer down (no click delay), `cooldown(ms)` shows a ring that fills up again, `denied` while it runs                                                                                                 |
| `<pp-tilt>`     | tilt of the phone from gravity (DeviceMotion), relative to how it was held at the start (`calibrate()`, double tap); iOS gets a permission button, phones without sensors a native vertical `<input type="range">`; `setMarks()` shows targets on the gauge |

`new Controller({ send, stick, tilt, buttons })` collects them into one `PadState`
(`shared/controller.ts`: `{ x, y, p, b }`) and sends it as `{ a: 'pad', … }`: at most every 16 ms
when something changed, at once when a button changes, once a second as a heartbeat. Desktops play
with the keyboard (WASD/arrows, Q/E, Space). On the server `cleanPad(msg)` checks it.
`padSession()` keeps the screen on (Wake Lock); full screen and the sideways lock: see below.

**Every pad with a stick has the ⚙ menu**: size S / M / L, the hand for the stick (left-handed: stick
and buttons swap sides) and inverted axes, kept on the phone. In a Preact screen that is one call,
`usePadMenu(api, 'x.pad', { stick, radius, ctl })` (`/js/ui/pad.js`): `menu.cls('x-pad')` for the root,
`menu.gear` in the HUD, `menu.panel` last. A game's own switches go into the same panel:
`PadSettings` takes them as `more: [{ label, on, set }]` (the game keeps their values). Use `.pp-pad-left` / `.pp-pad-right` for the two sides and
multiply button sizes by `--k`. `test/pad-menu.test.ts` finds every game with a stick and tries the
menu on its phone samples (`fixtures.ts`).

### Sideways only

A phone screen made for landscape (a game pad, or the same board as on the TV) calls
`landscapeOnly(root)` ([`client/js/common/landscape.ts`](../../client/js/common/landscape.ts)) and
calls the function it returns in `destroy()`. A touch device held upright then sees nothing of the
game but a full-screen "turn your phone" gate (with a "full screen & sideways" button where the
browser can lock the orientation; an iPhone's browser cannot go full screen from a page, there the
gate and the intro say how to start the game from the home screen instead) – **don't build a
portrait layout for such a screen**. Desktop
browsers never see the gate. While it is active the player shell drops its width limit, slims the
header and moves the emote bar to the right. Use `<PlayerIntro landscape …>` so the intro tells the players
beforehand; `usePadSession(ref)` (`/js/ui/pad.js`) calls `landscapeOnly` for a game pad. Used by Pärchenjagd (board),
Bombenstimmung, Hordenalarm, Schlangengrube and Schnappschuss Spektakel (pads).

**Every game played sideways also passes `landscape: true` to `screenRouter`** in its `mount`: the
first tap anywhere in the game (already in the intro) goes full screen and locks landscape where the
browser can (Android), and it stays so between rounds and screens until the game ends. A refused
request is tried again with the next tap, and so is full screen the player left by accident
(`lockOrientation`, same file). Without it only the screens with `landscapeOnly` hold the lock and
the phone falls back to upright in between.

A phone that is moved while playing (Kanu-Cup) also calls `landscapeOnly(root, { busy })` once in
`mount`, like `portraitOnly` below: the gate lies over every screen, but never while `busy()`. The preview page shows such a screen in a 915×412 frame when the window is an
upright mouse window.

### Upright only

The mirror image for a game made for portrait that is held or swung: `portraitOnly(root, { busy })`
(same file, same gate code). A touch phone held sideways (`(orientation: landscape) and
(max-height: 500px) and (pointer: coarse)`, never a tablet or a PC) sees only a "hold your phone
upright" gate. Where the browser can (Android), the first tap that isn't `busy` – and the gate's
button – go full screen and lock portrait. While `busy()` says true (Bowling: from pressing the ball
until the throw is sent) the gate never appears, so a swing that turns the page is not interrupted;
it comes once the throw is over. Call it once in `mount` and give it back in screenRouter's
`onDestroy`: its gate lies on `document.body`, over every screen of the game. Used by Bowling.

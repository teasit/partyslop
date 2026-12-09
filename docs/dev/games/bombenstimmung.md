# Bombenstimmung – plan

Game id `blast` · status: **plan, nothing built yet** · general module contract:
[Writing a game](../../../server/games/README.md)

A grid arena game in the spirit of the bomb-laying genre: everybody runs through a maze of crates,
drops bombs, blows up crates and each other, and picks up power-ups. Last one standing wins the
round. Up to **8 players per arena**; with 9–16 players **two arenas run in parallel** on the same
TV. The game is original in name, art, maps, items and rules. It takes nothing from any existing
title.

`pausable: false`, `beta: true` until tested with 16 phones, `teams: { min: 2, max: 4, optional: true }`.

## What we reuse

| From | What |
|------|------|
| Schnappschuss Spektakel (`snapshot`) | server-side sim loop with `ctx.timer` ticks, `PadState` / `cleanPad`, `<pp-joystick>` + `<pp-button>`, compact tick rows, deterministic map from a seed, bot brain fed by tick events |
| Mühle (`muehle`) | parallel games in one lobby: split the players, one TV `play` view with every board, each phone gets only its own board, end when the last board is decided |
| Bowling / Snapshot | PixiJS TV stage (`/vendor/pixi.mjs`), low-res canvas scaled up pixelated |
| `teams.ts` | `balanceTeams` / `shuffleTeams`, the 4 team colours |
| `RoundGame` | `after()` for intro, round break and final; scores; `rankScores` |

## Files (planned)

| File | |
|------|-|
| `shared/games/blast.ts` | **the world**: tile codes, `buildArena(seed, layout)`, `step()` (movement with corner sliding), flame spread, power-up table, constants, contract (`BlastTypes`, `TickRow`, views, events) for server, TV, phones and bots |
| `server/games/blast/index.ts` | `Blast`: arena split, rounds, the scoring across arenas, views, achievements |
| `server/games/blast/arena.ts` | `Arena`: the simulation of **one** arena (pure state + `tick(dt, now)` that returns events, no timers, no I/O), so it can be unit tested and run twice |
| `client/games/blast/scene.ts` | TV: PixiJS stage (640×360, ×3 on 1080p), one or two arena viewports + HUD |
| `client/games/blast/sprites.ts` | pixel sprites: tiles, crates, bombs, flames, power-ups, players drawn from the profile colour + face |
| `client/games/blast/host.ts` / `player.ts` | screen routers (`intro`, `play`, `break`, `final`) |
| `client/games/blast/fixtures.ts` | TV preview: 2, 8, 9, 16 players; sudden death; ghost phase |
| `server/games/blast/i18n/de.json` (+ `en`) | texts |
| `test/blast.test.ts` | arena rules and the arena split |

## Arenas and the split

| Players | Arenas | Layout |
|---------|--------|--------|
| 2–8 | 1 | **wide**: 31×19 tiles (16 px) – fills the 16:9 TV |
| 9–16 | 2 | **square**: 19×19 tiles each, side by side (A left, B right), HUD strip in between |

Setting `arenas: auto | one | two` (default `auto`, switching at 9 players). `two` with fewer than
4 players falls back to one. Both layouts have 8 spawn corners/edges with the 2 tiles next to each
spawn kept free of crates. Pillars on every even tile, crates on ~70 % of the remaining tiles from
the seed. Only the seed and the layout travel over the network; TV, phones and bots build the
same arena with `buildArena` (integer maths only, as in snapshot).

**Who plays where** (setting `mix`):

- `ladder` (default with 2 arenas): round 1 random. After every round the **top 2 of arena B move
  up** and the **bottom 2 of arena A move down**. Arena A becomes the "Oberliga", which gives the
  B arena a reason to fight for every round.
- `shuffle`: new random split every round, so everybody meets everybody.
- `fixed`: the split stays (for two friend groups on the couch).

With **teams**, every team is split evenly over both arenas. A team scores in both, so one TV shows
two fronts of the same match.

Odd numbers: the arenas differ by at most one player (9 = 5 + 4). Late joiners spectate until the
next round, then join the smaller arena (`onJoin` → true from the next round on).

## A round

```
intro (10 s) → countdown 3-2-1 → play (≤ roundTime, default 2:30) → sudden death → round over
            → break (standings, ladder moves, 8 s, "Weiter" skips) → next round … → final → podium
```

- Both arenas **start together**. An arena ends when ≤ 1 player (or one team) is left. The other
  keeps playing, and the finished arena shows its winner plus a "waiting for arena B" banner.
- **Sudden death** starts 60 s before `roundTime`: pillars spiral in from the edges, one tile
  every 0.25 s, crushing whoever stands there. This caps both arenas at the same length, so neither
  waits long for the other.
- Round points: placement in the arena (1st 5, 2nd 3, 3rd 2, 4th 1) + 1 per opponent eliminated.
  In two-arena mode, arena A placements get a +1 bonus so the ladder means something.
- `rounds` setting (3–10, default 5). Optional **grand final** (`final: true`, two arenas only): the
  last round merges the best 4 of each arena into one 8-player wide arena.
- `ctx.finish` with the summed points; teams → `{ teams }`.

## Rules (one arena)

- **Movement**: continuous position in tile units, speed 3.5 tiles/s (+0.5 per speed item, max 6).
  The stick is snapped to 4 directions. **Corner sliding**: if the target tile is blocked but the
  player is within 0.4 tiles of a free lane, they are nudged into it. This matters most for touch
  sticks.
- **Bombs**: dropped on the rounded tile under the player (button A). Fuse 2.5 s. Start: 1 bomb,
  range 2. The owner can walk off their fresh bomb, and nobody can walk onto a bomb.
- **Flames**: a cross with `range` tiles, stopped by pillars, a crate takes the flame and breaks, burns
  for 0.5 s. Flames set off other bombs at once (chains). A player whose centre tile burns is out.
- **Crates** drop a power-up with 30 % probability (seeded per crate, so it's decided at map build
  but hidden).
- **Power-ups** (our own set and pixel icons):
  `+bomb`, `+range`, `speed`, `boots` (walk into a bomb to push it until it hits something),
  `magnet` (button B: pull your bombs one tile towards you), `fuse` (button B detonates your oldest
  bomb), `pierce` (flames go through crates), `bubble` (survives one hit, then pops),
  **mystery** – random for 10 s: reversed stick, tiny range, bombs drop by themselves, super speed.
  Settings `items: multi` (like snapshot's `pickups`) and `startKit: basic | loaded`.
- **Ghosts**: eliminated players don't just wait. Their phone becomes a ghost pad: they float
  over the arena (drawn transparent on the TV) and can **once per round** drop a random power-up or
  a mystery on a free tile. This keeps them watching and creates chaos without taking the round
  over.
- Offline players stand still (`NEUTRAL_PAD`, as in snapshot). After 10 s offline they're eliminated
  ("fell asleep").

## Simulation & network

```
phone ── PadState {x, y, b} ──▶ server: per arena Arena.tick(33 ms) ──▶ { e: 'tick', arena, … }
         (on change, buttons at once,      movement, bombs, flames,         ├─▶ TV (hostEvent)
          1/s heartbeat)                   pickups, sudden death            └─▶ the arena's phones (playerEvent)
```

- **30 Hz** sim (`TICK_MS = 33`). Bomb dodging is tighter than snapshot's walking, so the TV
  interpolates one tick behind. No prediction: the TV is the screen everybody watches.
- One `ctx.timer` loop ticks **both** arenas in the same call, so they never drift apart.
- Tick payload per arena: `TickRow[]` for players `[x×100, y×100, dir, flags]` + a **diff** of changed
  tiles `[[i, code], …]` + new/expired bombs and flames. A full snapshot every 2 s and on
  reconnect. ~300 B per tick per arena → about 20 KB/s to the TV with two arenas, and phones only get
  their own arena's ticks.
- Phones get ticks too, but only for **bots** (`botbrain.ts` needs the board) and the ghost pad.
  The human phone shows a controller, not the map.
- Events to the TV (`hostEvent`): `boom` (sound + shake, per arena so the volume can pan left/right),
  `out`, `pickup`, `chain` (≥ 3 bombs, a combo text), `sudden`, `arenaOver`.

**Load check** before beta: 16 bots (`scripts/bots.ts`) + TV + one `/tv` viewer + one Chromecast.
Measure tick jitter (`ctx.timer` drift) and TV frame time. Fallback if it struggles: 20 Hz and send the
TV every second tick.

## TV (`scene.ts`)

- 640×360 base, `image-rendering: pixelated`, scale to the screen.
- One arena: 31×19 × 16 px = 496×304 centred, HUD left/right with the 8 players (face, bombs,
  range, items, out ✗).
- Two arenas: 19×19 × 16 px = 304×304 each, at x = 8 and x = 328. A thin centre strip has the
  clock and round. Under each arena is a row of 8 faces. Arena labels and frame colours: **A** gold,
  **B** silver.
- Players: top-down body in the profile colour + the profile face (`faceEl` rendered to a texture),
  team colour as outline. With 16 people the face is the only way to find yourself quickly.
- Juice: screen shake per arena viewport, crate debris particles, flame flicker, chiptune music
  (`audio.playMusic('tension')`, `setIntensity` rising in sudden death).

## Phone (`player.ts`)

- Landscape pad: `<pp-joystick>` left (snapped to 4 directions in `cleanPad` + game code) and two buttons
  right: **💣 A** and **B** (greyed until an item uses it).
- A header names the player's arena and colour ("Arena A · 🟥 Team Rot"), with lives/bubble, bomb
  count, range and active mystery with a countdown. **Vibrate** on own death, pickup and nearby
  explosion (`api.vibrate`). People look at the TV, so the phone should be felt more than seen.
- Ghost pad after death: stick + "🎁 Drop" (once), and a ghost-eye view of the arena (the ticks are
  already there) for small TVs.
- Keyboard on desktop (arrows/WASD, space, shift), as in snapshot.

## Bots (`botbrain.ts`)

Needed early: nobody tests 16 players by hand. Bot brain is built from the tick events:
danger map (tiles any bomb's flame reaches, with time-to-boom) → BFS to the nearest safe tile; if
safe and next to a crate or player with an escape route, drop a bomb. Bad but alive. That is enough
for `scripts/bots.ts` load tests and demo mode.

## Achievements (ideas)

`kettenreaktion` (one bomb sets off 4+), `letzter_mann` (win with the bubble popped), `aufsteiger`
(ladder: from B to A and win in A), `geisterhand` (a ghost drop kills somebody), `pazifist` (win
without eliminating anyone), `abrissbirne` (30 crates in one round). Stats: `wins`, `kills`,
`crates`, `rounds`.

## AI moderator

`ctx.moderate` moments: round start ("Arena A vs B"), `chain`, a comeback in the ladder, the grand
final line-up. Weight low during play: it shouldn't talk over the explosions.

## Build order

1. **`shared/games/blast.ts` + `arena.ts` + tests** – map build determinism, movement and corner
   sliding, bomb/flame/chain rules, sudden death spiral. No UI.
2. **One arena end to end** – server module with 1 arena, TV scene, phone pad, `beta: true`. Play
   it with 2–4 people.
3. **Bots** in `botbrain.ts` → `scripts/bots.ts` with 8 bots in one arena.
4. **Two arenas** – split, side-by-side scene, `ladder`/`shuffle`/`fixed`, synchronized rounds,
   waiting banner. 16-bot load test (incl. Chromecast).
5. Power-ups beyond the basics, ghosts, teams, grand final.
6. Juice (sound, shake, particles), achievements, AI moderator, i18n `en`, player docs
   (`docs/games/bombenstimmung.md`), fixtures + `scripts/shoot.sh blast`.
7. Drop `beta` after a real game night with ≥ 12 people.

## Open questions

- **Latency through the Chromecast**: the receiver is a weak device. If PixiJS at 30 Hz with two
  arenas drops frames there, render the arenas into one shared texture or lower the tick rate. Measure
  this in step 4 before building more.
- **Two arenas on a small TV**: 16 px tiles at 19×19 are fine at 1080p from a couch. Test at 720p
  before deciding against a "zoom to the busier arena" option.
- **Do 9–10 players really want two arenas?** 5 + 4 is quieter than one crowded 9–10 arena. The
  threshold may want to be 11. Decide after playtests (it's one constant).

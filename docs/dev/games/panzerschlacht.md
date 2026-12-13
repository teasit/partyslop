# Panzerschlacht – design

Game id `tanks` · [Player docs](../../games/panzerschlacht.md) · general module contract:
[Writing a game](../../../server/games/README.md)

Artillery in the spirit of the turn-based tank genre, with **simultaneous turns**: everybody aims at
the same time on the phone, then every shot flies at once – or, with the setting `mode: 'turns'`,
one tank after the other. The name, art, weapons and rules are our
own. 2–8 players, `beta: true`, `teams: { min: 2, max: 4, minPerTeam: 1, optional: true }`,
pausable (only the aiming and the replay are timed, both with `…At` timestamps).

## Files

| File | |
|------|-|
| [`shared/games/tanks.ts`](../../../shared/games/tanks.ts) | **the world and the contract**: constants, weapons, `buildTerrain(seed)`, `placeTanks`, `carve` / `addDirt` (the height map), `tankY`, `trajectory` (one plain shell: the phone's guide and the bot), the wire format (`Volley`, `TankInfo`, `AimRow`), views and events |
| [`server/games/tanks/sim.ts`](../../../server/games/tanks/sim.ts) | `simulate()`: one volley – all projectiles at 60 steps per second, explosions, damage, kills, crates. Plain state in, `Volley` + `BoomInfo[]` out; no timers, no I/O |
| [`server/games/tanks/index.ts`](../../../server/games/tanks/index.ts) | `Tanks`: rounds, turns (aim → fire → next), driving, wind, crates, scoring, achievements, views |
| [`server/games/tanks/bot.ts`](../../../server/games/tanks/bot.ts) | `botAim()`: nearest enemy, a grid search over angle × power with the real flight, then human-like error (used by [`botbrain.ts`](../../../server/botbrain.ts)) |
| [`client/games/tanks/scene.ts`](../../../client/games/tanks/scene.ts) | `Battlefield`: the TV canvas (Canvas 2D, a 640 × 360 field painted 3× as big, scaled up pixelated) – the animated sky (`Sky2D`), ground, tanks with their players (`BustSprite`), crates, the volley replay, particles, shake |
| [`client/games/tanks/host.ts`](../../../client/games/tanks/host.ts) | TV: intro, the battle (wind, clock, roster, names, labels, banners, sounds), the break |
| [`client/games/tanks/player.ts`](../../../client/games/tanks/player.ts) | phone: the others' faces, the timer, a zoomable map (`ZoomView`) with the guide, angle / power bars to drag along plus ◀ ▶ − + (hold to repeat), weapons, driving, FEUER!, result toasts, keyboard |
| [`client/games/tanks/fixtures.ts`](../../../client/games/tanks/fixtures.ts) | TV and phone previews: intro (both modes), aiming (4 / 8 tanks), one after another, a volley in the air, teams, the winner banner, the break |

## The world

A **height map**: `surf[x]` (640 columns) is the y of the topmost ground pixel; y grows downwards,
the field is 640 × 360. `buildTerrain(seed)` overlays four sine waves with random phases, sometimes
a mountain or a valley in the middle (mulberry32 `rng`). `placeTanks` spreads the tanks evenly
with some jitter and levels the ground under each tank, blending into the slope (no step to get
stuck on).

- `carve(cx, cy, r)` removes the part of a column inside the circle; what was above it **sinks in**
  (no overhangs, no floating ground). Never below the bedrock (`FLOOR_Y`).
- `addDirt(cx, cy, r)` (the clod): the part of the circle above the ground falls onto it and piles
  up.
- `tankY(x)` stands a tank on the highest ground under its tracks.

The server sends the height map as a string (one character per column, `48 + y`). The TV applies
the same `carve`/`addDirt` while it replays a volley, and the next view carries the server's ground
again, so the two can't drift apart.

## A turn

```
aim (aimTime s)  ── phones: aim / drive / weapon / fire ──▶  Tanks.onPlayer
                    every 50 ms: drive; ≤ 10 per second: { e: 'aim', t: AimRow[] } → TV + phones
all locked in (+0.6 s) or time up
fire             ── simulate() ──▶ view phase 'fire' { volley, fireAt = now + 0.7 s,
                                   surf/tanks/crates from BEFORE the volley }
fireAt + dur + 1.6 s ── { e: 'result' } to every phone, then: round over? → 'over' (4.5 s) → break
                                                          else → next turn (wind drifts, fuel refills)
```

- **Everybody fires**, also without pressing FEUER! (the time is up: the tank fires what it aimed).
  Only a tank whose phone is gone and never locked in stays quiet; the "all ready" check only waits
  for phones that are online.
- **Driving**: `{ a: 'drive', dir }` while a button is held; 32 px/s, 60 px of fuel per turn, no
  climbing steeper than 1.6. Positions go out with the aim rows (`[x×10, angle, flags]`).
- **The wind** is −10 … 10 (`WIND_MAX` per setting), random at the start of a round, drifting
  by up to ±3 per turn; it accelerates every projectile sideways by `WIND_ACC` × wind.
- **Crates** drop every other turn (at most two at a time) where no tank stands. An explosion near
  one opens it for the shooter: a random enabled special, or a repair (+30).
- **One after another** (`mode: 'turns'`): a turn is a queue of the living tanks in the line-up's
  order. `active` (in every play view) is the one whose shot it is: only it may aim, drive and
  fire (`onPlayer` ignores the others), it gets the full `aimTime`, and only its shot is in the
  volley; then `afterVolley` takes the next from the queue (offline tanks are skipped). When the
  queue is empty the turn is over (wind drift, crates, `maxTurns` as above).

## The volley (`simulate`)

All shots start at step 0 (`triple` spawns three). Each step (1/60 s): gravity and wind, then

1. off the field (sides, bottom) → gone; above the top is fine (the TV shows an arrow);
2. touching a tank (circle `TANK_R` around its middle) → explodes there, a **direct hit** (+6 damage);
   the own tank is ignored for the first 8 steps (leaving the barrel);
3. in the ground → `bouncer`: reflect off the slope and lose speed (3 times), `roller`: start rolling
   along the surface (downhill freely, up only gentle slopes, 3 s at most), otherwise explode;
4. `cluster` at the top of its arc (vy turns positive) → 5 `bomblet`s from that point.

An explosion carves the ground, hurts every tank in reach (`damageAt`: full at the centre, ~40 % at
the edge), destroys tanks at 0, opens crates, and lets tanks and crates settle. The `Volley` carries
every shot's path (x×10, y×10 every 2 steps = 30 per second, from its `t0`) and the timed events
(`boom`, `hit`, `die`, `crate`, `bounce`, `split`); `BoomInfo[]` feeds points and achievements.

## Scoring and rounds

Per round: 1 point per damage point dealt to an opponent, +50 per kill, +100 for the winners. A round
ends when one side is left (a player, or a team – its destroyed members win too), when everybody is
gone at once (nobody wins), or after `maxTurns` (the side with the most armour left; ties share).
Places: the winners, then the survivors by armour, then the destroyed by when they went. The live
score in the TV roster is the total plus this round so far.

## TV

`Battlefield` draws the 640 × 360 field into a canvas three times as big (so the avatars keep every
art pixel), scaled up with `image-rendering: pixelated`: the animated sky (`Sky2D` from
`/js/common/sky.js`: banded gradient, sun/moon, twinkling stars, clouds drifting with the turn's
wind, birds now and then), far hills, the ground as an `ImageData` (top layer, dithered earth
bands, specks; repainted after every crater), tanks from `fillRect`s in the player colour – the
gun on the front (the side the barrel points to, `gunSide`), the player sitting in an open hull
behind it (`BustSprite`: front while standing, a profile while driving, moods: thinking when it's
their shot, surprised when hit, laughing after a kill, sad at ≤ 25, cheering when the round is
won) and a health bar above, crates on parachutes, shots with trails, explosions as pixel disks and rings, debris and a screen shake. The
replay runs on the server clock (`serverNow() − fireAt`); events that are more than 1.2 s old (a
reconnected TV) are applied without effects. Names, damage numbers, ✔, emotes and the banners are
DOM over the canvas.

Themes per round: meadow, desert, snow, night (`PALETTES`).

The TV previews: `/preview.html?game=tanks`, screenshots with `scripts/shoot.sh tanks`.

## Phone

A portrait pad in the page, laid out like Besiedeln's (landscape: map left, controls right; the
emote bar stays below): the own face and armour, the others' faces (whose shot it is glows), the
wind, the `TimerBar`. The **map** is the battlefield (everybody's face over their tank), zoomable
with the shared `ZoomView` (pinch, wheel, + − ⟲). **Angle**, **power** and **fuel** are bars of the
same size with an icon and the value in the middle; dragging along the angle / power bar sets it
(the angle bar's left end points the barrel left). The **guide** is the first 40 % of a windless
flight, a line that fades out. The phone keeps its own angle and
power while the player fiddles (sends at most every 80 ms), and takes the server's at a new turn.
Fuel is counted on the phone from the own tank's movement in the aim rows. After a volley a toast
says what happened (kills, damage dealt / taken, gifts) and the phone buzzes.

## Bots

`botAim()` searches angle 20°–80° (mirrored to the left) × power 20–100 in steps of 4 with
`trajectory()` (gravity, wind, the ground), refines ±3 around the best, then adds error: full at the
first shot at a target, less with every further shot at the same one (30 % per shot, at least 15 %),
like a player correcting. 40 % of the time a special (never the dirt). `botbrain.ts` aims once per
turn (one after another: when its shot comes) after a moment and locks in.

## AI moderator

`ctx.moderate` moments: `round` (a new battlefield), `kill` (more weight for a long shot),
`roundOver`, the standings between rounds.

## Tests

[`test/tanks.test.ts`](../../../test/tanks.test.ts) – terrain determinism and bounds, spread-out
levelled start places, craters / bedrock / dirt, the parabola and the wind, direct hits and kill
credit, own goals, shots landing in order, every special weapon, tanks sliding into craters,
crates, the bot hitting with and without wind and ignoring teammates; over the network: aim and
drive on the TV, locking in, the volley, the result and the next turn; one after another (only the
active tank aims and fires, then the next one); four bots playing a whole game to the podium.

## Open questions

- **Turn length**: 25 s may be long once everybody knows the controls – watch whether most turns end
  early because everybody locked in.
- **Chromecast**: one 640 × 360 canvas with a full `ImageData` repaint per crater should be cheap,
  but measure a volley with the big bang and eight tanks.
- **Readability of eight tanks** on small TVs: the players sit 24 px tall in their tanks; check
  720p.

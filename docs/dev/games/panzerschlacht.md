# Panzerschlacht – design

Game id `tanks` · [Player docs](../../games/panzerschlacht.md) · general module contract:
[Writing a game](../../../server/games/README.md)

Artillery in the spirit of the turn-based tank genre, with **simultaneous turns**: everybody aims at
the same time on the phone, then every shot flies at once – or, with the setting `mode: 'turns'`,
one tank after the other. The name, art, weapons and rules are our
own. 2–8 players, `beta: true`, `teams: { min: 2, max: 4, minPerTeam: 1, optional: true }`,
pausable (only the aiming and the replay are timed, both with `…At` timestamps).

## Files

| File                                                                        |                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/tanks-world.ts`](../../../shared/games/tanks-world.ts)       | **the world**: the cell grid, the maps (`buildWorld(theme, size, n, seed, bedrock)`), `carve` / `addDirt`, fluids (`settleFluids`), how a tank stands, falls, sinks and drives (`stand`, `settleTank`, `driveTank`), the wire encoding (`toView` / `fromView`) |
| [`shared/games/tanks.ts`](../../../shared/games/tanks.ts)                   | **the contract** (re-exports the world): constants, weapons, aiming (`shotFrom`, `flight` – one plain shell: the phone's guide and the bot – `bomberRun`), the wire format (`Volley`, `TankInfo`, `AimRow`), settings, views and events                        |
| [`shared/games/tanks-things.ts`](../../../shared/games/tanks-things.ts)     | **what stands around**: the models of the kit as pictures from the side (`thingPicture`), what fits which map (`MIXES`), `furnish()` puts it there. The screens load it on demand                                                                              |
| [`server/games/tanks/sim.ts`](../../../server/games/tanks/sim.ts)           | `simulate()`: one volley – all projectiles at 60 steps per second, the strikes from above, hook, teleport, explosions, fluids, damage, kills, sinking, crates. Plain state in, `Volley` + `BoomInfo[]` + lost tanks out; no timers, no I/O                     |
| [`server/games/tanks/index.ts`](../../../server/games/tanks/index.ts)       | `Tanks`: rounds, turns (aim → fire → next), driving, wind, crates, scoring, achievements, views                                                                                                                                                                |
| [`server/games/tanks/bot.ts`](../../../server/games/tanks/bot.ts)           | `botAim()`: nearest enemy, a grid search over angle × power with the real flight, then human-like error (used by [`botbrain.ts`](../../../server/botbrain.ts))                                                                                                 |
| [`client/games/tanks/scene.ts`](../../../client/games/tanks/scene.ts)       | `Battlefield`, on the TV and the phone's map: a stack of Canvas 2D layers, each painted only when it changes – the animated sky (`Sky2D`), the ground, a small canvas per tank with its player (`BustSprite`), fluids, the volley replay, particles, shake     |
| [`client/games/tanks/ground.ts`](../../../client/games/tanks/ground.ts)     | `Ground`: the ground and the fluids from the cells, one canvas pixel each; `update()` repaints the columns that changed                                                                                                                                        |
| [`client/games/tanks/host.ts`](../../../client/games/tanks/host.ts)         | TV: intro, the battle (wind, clock, roster, names, labels, banners, sounds), the break                                                                                                                                                                         |
| [`client/games/tanks/player.tsx`](../../../client/games/tanks/player.tsx)   | phone: the others' faces, the timer, a zoomable map (`ZoomView`) with the guide and the aiming arrow, the touchpad (`lookZone`) plus ◀ ▶ − + (hold to repeat), weapons, driving, FEUER!, result toasts, keyboard                                               |
| [`client/games/tanks/fixtures.ts`](../../../client/games/tanks/fixtures.ts) | TV and phone previews: intro (both modes), aiming (4 / 8 tanks), every map, the strikes from above, one after another, a volley in the air, teams, the winner banner, the break; on the phone also marking an air strike and a planet                          |

## The world

A **cell grid** `world.cells` (`Uint8Array`, row-major, y grows downwards): `AIR`, `DIRT`, `ROCK`
(bedrock and planet cores – indestructible), `STONE` (buildings, towers,
bunkers), `FLUID` (water or lava, `world.fluid`), `THING` + index (cover, below). Everything solid behaves the same: shots stop on
it, tanks stand on it, explosions break all but rock. Sizes (`DIMS`): S 512 × 288, M 640 × 360,
L 768 × 432, XL 896 × 504; `autoSize(n)` picks one by the number of players.

`buildWorld(theme, size, n, seed, bedrock)` (mulberry32 `rng`) builds the map and the start poses:

- **hills** (meadow, desert, snow, night): four sine waves, sometimes a mountain or a valley; the
  ground under each start place is levelled and blended into the slope.
- **lava** / **island**: the same with a fluid level (lava lakes in the valleys, the sea around an
  island); start places are kept above it.
- **warzone**: hills plus `STONE` towers, hangars (an arch) and bunkers (with a slit).
- **space**: n + 1 (or n + 2) planets (`world.planets`, noisy circles of dirt around a rock core);
  one tank on top of each.
- **city**: a street and `STONE` high-rises of different heights; everybody starts on a roof.
- bedrock off: no rock rows at the bottom (and no planet cores) – tanks can fall out.

Changing it:

- `carve(cx, cy, rx, ry)` removes the breakable cells in an ellipse (the bunker buster's is tall).
  The ground does **not** sink in any more: overhangs stay; tanks and crates above fall.
- `addDirt(cx, cy, r)`: the clod piles up per column below where it lands (pushing fluid up).
- `settleFluids()`: after every change the fluid flows (unless no air is under or beside it): every body of it (connected cells) is
  lifted out and poured back into its basin, deepest reachable cell first (a bucket priority
  queue), bodies that run into each other merge (union-find) and are poured together. The number
  of fluid cells never changes, it cannot leave the field (the field's sides and bottom hold it),
  and the result is deterministic.

**Tanks** (`stand`, `settleTank`, `driveTank`): "up" is (0, −1), in space it points away from the
nearest planet's centre. Under the tracks (22 px) the solid surface is looked for in every column
(from 5 px above down to 8 px below); the three highest columns are ignored (thin spikes don't lift
the tank), a line is fitted through the rest and its angle **rounded to 15° steps** (`ROT_STEP`,
with some hysteresis, at most ±60° on a map with gravity down). Fewer than 4 supporting columns:
the tank falls (2 px steps along −up). `driveTank` moves it 1 px at a time along the ground's
tangent: it climbs steps up to 5 px, drives down ledges, stops at walls, at slopes steeper than 1.6,
at the edge of the field and before a fluid. `settleTank` returns `dead: 'sink'` when a fluid
touches the tracks, `'fall'` when the tank left the field.

**Things** (`world.things`): `furnish(world, spawns, cover, seed)` puts sandbags, vehicles, ruins …
on the finished map, one beside most tanks (at least 27 px from every start) and the rest anywhere.
A thing is a side view of a [battlefield model](../../../shared/models/README.md), 10 px per metre;
every pixel of it becomes a cell with the thing's own code, so `carve`, the shells, the tanks and the
bots need nothing special. The screens take the colours from the same picture (charred where a
neighbour pixel is gone). `settleThings()` lets every piece that nothing holds fall straight down; a
piece that breaks off becomes a thing of its own, crumbs under 6 px vanish. `settleWorld()` = things,
then fluids. The kinds in `BOOMS` go off: `simulate` finds them with `explosivesIn` when an
explosion touches them, `FUSE_STEPS` later they explode as `blast` for the shooter's account (the
`boom` event names the `thing`, the screens call `removeThing`), which can light the next one. To
add one: `ThingKind`, `DEFS` and at least one of the `MIXES`.

| Snow                                     | A fuel tank goes off                       | War zone                                        |
| ---------------------------------------- | ------------------------------------------ | ----------------------------------------------- |
| ![Snow](../models/tanks-cover-snow.webp) | ![Blast](../models/tanks-cover-blast.webp) | ![War zone](../models/tanks-cover-warzone.webp) |

The server sends the grid as `WorldView` with `cells` run-length encoded per column (letters a–f
for the cell kinds, `g<index>:` for things, decimal run lengths). The TV and the phone apply the same `carve` / `addDirt` /
`settleWorld` while a volley is replayed, and the next view carries the server's
world again, so they can't drift apart.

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
- **Driving**: `{ a: 'drive', dir }` while a button is held; the vehicle's `speed` (tank: 32 px/s) and
  `fuel` per turn (60 px) (`driveTank`). Poses go out with the aim rows (`[x×10, y×10, rot, angle, flags]`).
- **Targets**: `{ a: 'target', x, y, dir }` sets the marked spot (and the bomber's side) for the
  weapons in `TARGETED` (teleport, airstrike, sunEye, fatman).
- **The wind** is −10 … 10 (`WIND_MAX` per setting), random at the start of a round, drifting
  by up to ±3 per turn; it accelerates every projectile sideways by `WIND_ACC` × wind.
- **Crates** drop by the `drops` setting (`DROP_RATE`: none, rare = every 4th turn / 1 at a time,
  normal = every 2nd / 2, lots = every turn / 4) where no tank stands. An explosion near one opens
  it for the shooter (`crateGift`): a special from `crateWeapons` (Fat Man 10 %, Sun Eye 12 % when
  enabled) or a repair (+30). A tank that touches one (`touchesCrate`, `PICKUP_R` from its middle)
  picks it up itself: while driving in the aim phase (`pickUp` in `drive()`, then a `crate` host and
  player event and a broadcast) and in a volley whenever tanks and crates settle (it fell, was
  teleported or pulled onto one, or the crate fell onto it – a `crate` volley event).
- **One after another** (`mode: 'turns'`): a turn is a queue of the living tanks in the line-up's
  order. `active` (in every play view) is the one whose shot it is: only it may aim, drive and
  fire (`onPlayer` ignores the others), it gets the full `aimTime`, and only its shot is in the
  volley; then `afterVolley` takes the next from the queue (offline tanks are skipped). When the
  queue is empty the turn is over (wind drift, crates, `maxTurns` as above).

### Aids while aiming

With the setting `aids` (off by default, an experiment for the balance) the weapons in `AIDS` (dirt,
hook, teleport) don't wait for the shots: `fire` with one of them calls `useAid`, once per turn
(`Tank.aid`, the phone's view has it as `aid`: ready, flying, used; null: off). An aid is a volley of
its own (`shoot`, the same as for the shots) in the phase `aim`: the view carries `volley` and `fireAt`
together with the ground, crates and moved tanks (`held`) from before it, and the screens replay it
like any other. The rows of `held` tanks have the flag `A_HELD` (the replay moves them). There is
only one such volley at a time: who uses one meanwhile waits in `aidQueue`, all of them go together
next. When the time runs out or everybody is locked in while one flies, the shots follow right
after it (`fireDue`). Bots use no aids.

## Vehicles

`VEHICLE` (`shared/games/tanks.ts`) has the numbers: `hp` (a share of the setting _Panzerung_), `fuel`,
`speed` and `ammo` (more of every special a round starts with). Hit box, tracks and gun are the same
for all. The phone sends `{ a: 'vehicle', v }` in the intro and in the break; the server checks it
(`choose`), remembers it for the next rounds and answers with the view (`vehicle`: the choice, null:
nothing to choose). Bots take any. Every `TankInfo` has its `v` and its own `maxHp`; "healthiest" at
the end of the turns means the share of the own armour that is left, so a heavy tank has no head start.

`client/games/tanks/vehicles.ts` draws them (`paintVehicle`, `paintGun`) on the TV, on the phone's map
and in the phone's choice: the tank by hand, the others as [battlefield
models](../../../shared/models/README.md) in the player's colour (`vehiclePicture` in
`tanks-things.ts`) – the player sits between the picture and its lower rows (`SEAT`). To add one:
`VEHICLES`, `VEHICLE`, `HULLS`, `SEAT` and the texts `tanks.vehicle.*`.

![Four vehicles](../models/tanks-vehicles.webp) ![The choice on the phone](../models/tanks-vehicles-phone.webp)

The numbers were tuned with four bots that never drive, one of each vehicle (1300 rounds): heavy tank
28 % of the wins, half-track 21 %, tank 19 %, jeep 17 %. The jeep's fuel and the heavy tank's lack of it
don't show in that, so people should even it out.

## The volley (`simulate`)

All shots start at step 0 (`triple` spawns three). Each step (1/60 s), in small sub-steps so thin
walls stop them: gravity and wind, then

1. beside the field and flying away, or below it → gone; above the top is fine (the TV shows an
   arrow);
2. touching a tank (circle `TANK_R` around its middle) → explodes there, a **direct hit** (+6
   damage); the own tank is ignored for the first 8 steps (leaving the barrel);
3. in the ground → `bouncer`: reflect off the surface (the normal from the cells around) and lose
   speed (3 times), `roller`: roll along it (falling off ledges, 3 s at most), `hook`: pull
   (below), `bunker`: drill on **straight down** up to 36 px (or a tank, or rock), then a tall
   crater, otherwise explode; in a fluid everything just explodes;
4. `cluster` at the top of its arc (vy turns positive) → 5 `bomblet`s from that point.

Other weapons are scheduled `Action`s at a step:

- **airstrike / fatman**: `bomberRun(tx, ty, dir, w)` computes when and where the plane (at
  `PLANE_Y`, 150 px/s, from the chosen side) releases the bomb so that its fall – simulated with
  the same steps, without wind – ends on the mark; the bomb then flies as a projectile (`bunker` /
  `fatman`), so the wind and the ground in the way count. The air strike drops `BOMBS` (3)
  bunker busters `BOMB_GAP` (26 px) apart along the flight, the middle one on the mark. The TV
  gets `plane`.
- **sunEye**: `beam` at once; after `BEAM_MS` the column under the mark is searched from the top:
  the first tank or ground there takes the strike (medium damage, not through the ground).
- **teleport**: the target is lifted out of the ground; `tele`, then after `TELE_MS` the tank is
  there and settles.
- **hook**: a projectile that sticks to the ground (or a tank) and then drags the tank's centre
  towards it in 1 px steps (stopping at ground in the way), lets go onto a ledge near the hook if
  there is one; `pull` carries the path.

An explosion carves the ground, hurts every tank in reach (`damageAt`: full at the centre, ~40 % at
the edge), destroys tanks at 0, opens crates; then fluids flow and tanks and crates settle — a tank
that falls out of the field or into a fluid is destroyed (`die` with `how`), and the kill counts
for whoever made the ground go (`lost`). The `Volley` carries every shot's path (x×10, y×10 every 2
steps = 30 per second, from its `t0`) and the timed events (`boom`, `hit`, `die`, `crate`,
`bounce`, `split`, `move`, `plane`, `beam`, `tele`, `pull`); `BoomInfo[]`
feeds points and achievements.

## Scoring and rounds

Per round: 1 point per damage point dealt to an opponent, +50 per kill, +100 for the winners. A round
ends when one side is left (a player, or a team – its destroyed members win too), when everybody is
gone at once (nobody wins), or after `maxTurns` (the side with the largest share of its armour left; ties share).
Places: the winners, then the survivors by armour, then the destroyed by when they went. The live
score in the TV roster is the total plus this round so far.

## TV

`Battlefield` draws the field (512 × 288 to 896 × 504) as a **stack of layers** (canvases in one
element, scaled up with `image-rendering: pixelated`), because a Raspberry Pi and cheap phones
can't paint a big canvas in every frame. Each layer is painted only when its own picture changes:

| Layer  | Canvas pixels per field px              | Painted                                                                                                |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| sky    | what the screen can show (1 … 3)        | when its clouds or birds move on by a pixel (at most 30 × a second)                                    |
| ground | 1                                       | the columns in which cells changed; on top each light and crate when it blinks or falls (`Ground.low`) |
| tanks  | 3 (`S`: every art pixel of the avatars) | a small canvas each, when the tank looks different; moved with a CSS transform                         |
| fluid  | 1                                       | the columns that changed, the shimmer 8 × a second                                                     |
| fx     | 1                                       | in every frame of a volley; hidden otherwise (a few bubbles or smoke are elements, `.tk-dots`)         |
| marks  | what the screen can show (phone only)   | when the aim or my tank changes (`Overlay.seen()`)                                                     |

So anything new belongs into the layer that changes as often as it does, and whatever a tank's
picture depends on has to be in the list of `drawTank`. The shake moves all layers but the sky.

What is in the picture: the animated sky (`Sky2D` from
`/js/common/sky.js`: banded gradient, sun/moon, twinkling stars, clouds drifting with the turn's
wind, birds now and then; in space a nebula and far planets, in the city a skyline, on lava a
red glow), far hills, the ground from the cells (top layer, dithered earth bands,
specks, rock, concrete with windows), the fluid with a shimmering surface, a blinking light on everything explosive, tanks from `fillRect`s in the player colour
(drawn upright into a small sprite, then turned by the tank's `rot`) – the
gun on the front (the side the barrel points to, `gunSide`), the player sitting in an open hull
behind it (`BustSprite`: front while standing, a profile while driving, moods: thinking when it's
their shot, surprised when hit, laughing after a kill, sad at ≤ 25, cheering when the round is
won) and a health bar above, crates on parachutes, shots with trails, explosions as pixel disks and rings (Fat Man: a mushroom
cloud and a flash), debris and a screen shake; the flying wing and the four-engine bomber, the
three lasers closing in and the beam, the teleport's sparkle, the
hook's rope, a tank sinking. The
replay runs on the server clock (`serverNow() − fireAt`); events that are more than 1.2 s old (a
reconnected TV) are applied without effects. Names, damage numbers, ✔, emotes and the banners are
DOM over the field.

Colours per map: `PALETTES`.

The TV previews: `/preview.html?game=tanks`, screenshots with `scripts/shoot.sh tanks`.

## Phone

A portrait pad in the page (landscape: map left, controls right; the emote bar stays below): the own face and armour, the others' faces (whose shot it is glows), the
wind, the `TimerBar`. The **map** is the battlefield (everybody's face over their tank), zoomable
with the shared `ZoomView` (pinch, wheel, + − ⟲). Below it the **touchpad**, the kit's
`lookZone`: a swipe anywhere on it pulls the tip of the **aiming arrow** (`arrowTip()` / `arrowAim()`:
direction = angle, length = power, in space from the tank's own horizon), slowly for fine steps and
further with a fast finger (`GAIN…`). ◀ ▶ − + next to the values step by one. The **guide** is the first 40 % of a windless
flight, a line that fades out. With a weapon from `TARGETED` the touchpad and ◀ ▶
move the mark, and for the `BOMBERS` two plane buttons (left, right) take the place of − +; a tap on the map sets
the mark too (through the zoom: the field's bounding box), and the map shows the bomb's fall, the
beam or the tank's ghost. The phone keeps its own angle and
power while the player fiddles (sends at most every 80 ms), and takes the server's at a new turn.
Fuel is counted on the phone from the own tank's movement in the aim rows. After a volley a toast
says what happened (kills, damage dealt / taken, gifts) and the phone buzzes.

A tablet (`.wf`) has the map left, and the touchpad and all weapons right. A **PC** (`.wf.dock`) has no
touchpad: the map fills the window, a bar below it holds the controls. The mouse drags the arrow (or
the mark) on the map itself and the wheel changes the power, so the map does not zoom there.

## Bots

`botAim()` uses a strike from above at its target when it has one (35 % of the time), otherwise
searches angle 20°–80° (mirrored to the left; in space 0°–180°) × power 20–100 in steps of 4 with
`flight()` (gravity, wind, the ground), refines ±3 around the best, then adds error: full at the
first shot at a target, less with every further shot at the same one (30 % per shot, at least 15 %),
like a player correcting. 40 % of the time a special shell (triple, bouncer, cluster, roller). `botbrain.ts` aims once per
turn (one after another: when its shot comes) after a moment and locks in.

## AI moderator

`ctx.moderate` moments: `round` (a new battlefield), `kill` (more weight for a long shot),
`roundOver`, the standings between rounds.

## Tests

[`test/tanks.test.ts`](../../../test/tanks.test.ts) – every map deterministic with everybody on
solid ground (not in a fluid, spread out), cover (on every map, off the starts, standing still, shot
to pieces, falling, chain reactions), the grid encoding, craters / bedrock / dirt / a thin
wall as ground, fluid volume when the sea flows into a channel and pools merge, driving up a spiky slope
in 15° steps, stopping at a wall and around a planet, sinking and falling out, the parabola and the
wind, direct hits and kill credit, every weapon (hook, teleport, the strikes from above, the
bunker buster's tall crater), the bombs landing on the mark from both sides, the laser
stopped by a roof, a tank blown into the lava credited to the bomber, crate contents, the bot
hitting with and without wind and ignoring teammates; over the network: aim and drive on the TV,
locking in, the volley, the result and the next turn; one after another; four bots playing a whole
game on random maps to the podium.

## Open questions

- **Turn length**: 25 s may be long once everybody knows the controls – watch whether most turns end
  early because everybody locked in.
- **Chromecast**: an XL map (896 × 504, painted 3×) with a full repaint per change and the fluid
  settling (up to ~11 ms on XL) – measure a volley with Fat Man and eight tanks on lava.
- **Readability of eight tanks** on small TVs: the players sit 24 px tall in their tanks; check
  720p.

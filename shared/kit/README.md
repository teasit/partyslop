# Game mechanics: building blocks for the rules

What several games need between "the stick points there" and "you have won": moving along walls,
finding a way, shooting, effects, item boxes, waves, zones, laps, levels from a seed. The pictures come
from the [models](../models/README.md), the screens and the network from the
[kit of the games](../../server/games/README.md#kit-at-a-glance).

## The rules of this folder

- **Pure.** No `Date.now`, no `Math.random`, no timers, no network: the time and the dice come in as
  arguments. So the server decides with it, a phone predicts with it, and a test plays a whole round
  in milliseconds ([`test/kit-sandbox.test.ts`](../../test/kit-sandbox.test.ts) does).
- **The same words everywhere.** `(x, y)` is the ground, `z` the height, `r` a radius; an angle is in
  radians, 0 = right, + = clockwise on the screen. `dt` is in seconds; `now` and everything called `ms`,
  `at` or `until` in milliseconds of the server's clock; the `t` of [`movers.ts`](movers.ts) in seconds
  since the start of the round (as the models' motions). `rnd` is a function like `Math.random`:
  that one on the server, `rng(seed)` ([`shared/rng.ts`](../rng.ts)) when everybody has to get the
  same.
- **Plain data where it is sent.** A map is its seed; a `Lob`, a `Danger`, a `SafeZonePlan`, a `Mover` is
  sent once and every screen computes where it is.
- **Referees say what happened** (`step` returns events); the game decides what that means.
- Import a file, not the folder: `import { slideMove } from '../../../shared/kit/move.ts'` (client:
  `/shared/kit/move.js`).

## You want … → use …

| You want …                                                     | Use                                                                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| angles, distances, "is it in this cone / ring / beam"          | [`geom.ts`](geom.ts): `wrapAngle`, `turnTo`, `segDist`, `nearest`, `Shape` + `inShape`                            |
| hills, clouds, wind from a seed                                | [`noise.ts`](noise.ts): `noise`, `fractal`                                                                        |
| what blocks on a tile map                                      | [`grid.ts`](grid.ts): `Grid`, `blockedAt`, `tileOf`, `freeTiles`                                                  |
| many chasers, few targets                                      | `distances` + `flowStep` (one field for all of them)                                                              |
| the way for one walker, around danger                          | `findPath` (`cost`), `smoothPath`                                                                                 |
| who sees whom, how far a torch shines                          | `lineFree`, `raycast`                                                                                             |
| is everything reachable?                                       | `regions`, `connected`                                                                                            |
| walking and sliding along walls                                | [`move.ts`](move.ts): `slideMove` (tiles), `outOfCircle`, `outOfBox` (without tiles)                              |
| a crowd that doesn't stand in each other                       | `separate`                                                                                                        |
| shoves, explosions that push, rubber walls                     | `addKnock` + `stepKnock`, `bounce`                                                                                |
| chase, flee, cut off, stroll, surround                         | `seek`, `arrive`, `flee`, `intercept`, `wander`, `surround`, `freeHeading`                                        |
| who is near, among hundreds                                    | [`spatial.ts`](spatial.ts): `SpatialHash`                                                                         |
| bullets, pellets, homing, bouncing, piercing, shells in a wind | [`projectiles.ts`](projectiles.ts): `volley`, `shot`, `flyShot`, `homeIn`                                         |
| help for thumbs, bots that lead their target                   | `assistAim`, `leadAngle`                                                                                          |
| grenades, jumps, coins that pop out                            | `lob` + `lobAt`                                                                                                   |
| explosions, lasers (with mirrors)                              | `splash`, `castBeam`                                                                                              |
| slowed, burning, frozen, shielded, giant, invisible, double …  | [`effects.ts`](effects.ts): `Effects`, `EFFECTS`                                                                  |
| item boxes that help whoever is behind                         | [`loot.ts`](loot.ts): `Loot`, `behindOf`; plain dice: `pickWeighted`                                              |
| the same, but never twice in a row                             | `ShuffleBag`, `shuffled`                                                                                          |
| where to appear                                                | `pickSpawn` (monsters), `farSpawn` (players)                                                                      |
| waves with bosses, harder for good players                     | [`waves.ts`](waves.ts): `WaveDirector`, `planWave`, `Pacer`                                                       |
| capture points, king of the hill                               | [`zones.ts`](zones.ts): `CapturePoint`, `Hill`                                                                    |
| a shrinking safe zone                                          | `planSafeZone`, `safeZoneAt`                                                                                      |
| attacks everybody sees coming, shock waves                     | `Danger`, `dangerAt`, `strikes`, `shockwave`                                                                      |
| laps, checkpoints                                              | [`objectives.ts`](objectives.ts): `LapCounter` (a road), `Checkpoints` (in the open)                              |
| carry the flag, collect and bank, escort a cart                | `Flags`, `Collection`, `Escort`                                                                                   |
| the last one standing, a clock with sudden death               | `LastStanding`, `MatchClock`                                                                                      |
| combos, streaks, "double!", a comeback bonus                   | [`combo.ts`](combo.ts): `Combo`, `Streak`, `Multi`, `comeback`                                                    |
| moving platforms, hammers, turning bars                        | [`movers.ts`](movers.ts): `Mover`, `onMover`, `carried`, `struck` – with the `Motion` of the models               |
| belts, currents, trampolines, portals                          | `beltPush`, `launch`, `Portals`                                                                                   |
| a level from a seed                                            | [`mapgen.ts`](mapgen.ts): `rooms`, `caves`, `arena`, `island`, `loop` (a race track); hand-made ones: `joinParts` |
| trees, stones, coins spread evenly; start places far apart     | `scatter`, `farApart`                                                                                             |
| monsters and bots that patrol, notice, remember, hesitate      | [`brain.ts`](brain.ts): `Machine`, `canSee`, `Memory`, `Patrol`, `Cooldowns`, `choose`, `Reaction`, `shakyAim`    |
| somebody hangs in a door                                       | `Stuck`                                                                                                           |
| a team buys something together: equal shares, a vote           | [`pool.ts`](pool.ts): `poolShares`, `tally`                                                                       |

Every file begins with an example. Around it you need the usual parts: `RealtimeLoop` for the heartbeat,
`History` for fair hits, `Predictor` for smooth pictures
([kit at a glance](../../server/games/README.md#kit-at-a-glance)).

**Who uses it already:** Hordenalarm (grid, movement, crowd, shots, spawns), Zivten (sight, ways),
Schnappschuss Spektakel (obstacles, noise), Kart (item dice, laps), Schlangengrube (turning),
Epochenschlacht and Turmsturm (paying together), and the shuffles of Bombenstimmung, Pärchenjagd and Wimmelbild.

## A moving thing: model and mechanics from one line

A `Mover` takes the same `Motion` as the part of a model, so what is drawn is what hits:

```ts
const swing: Motion = { kind: 'sway', angle: 1.2, period: 2.4 };
// the model (what one sees):  parts: [{ at: [0, 4, 0], motion: swing, build: … }]
// the server (whom it hits):
const hammer: Mover = { x: 9, y: 5, z: 4, motion: swing };
const v = struck(hammer, { a: [0, -3.4, 0], r: 0.6 }, t0, t1, player);
if (v) addKnock(player.knock, player, { x: player.x - v[0], y: player.y - v[1] }, Math.hypot(...v));
```

`t` has to be the same everywhere: seconds since the round's start by the server's clock
(`api.serverNow` on the screens).

## Ten games that are half done

Each is a mix of parts from the table and models from [`shared/models/packs/`](../models/packs/).

1. **Schatzinsel** (treasure hunt, everybody against everybody): `island` + `scatter` for the palms;
   `Collection` with `carry: 3`, bank at the own boat, a `Lob` of coins when somebody is knocked over
   (`addKnock`), `MatchClock`. _Models: palms, huts, chests, boats._
2. **Raumstation** (co-op survival): `rooms`, `WaveDirector` with aliens from the last room, `Effects`
   from item boxes, doors as tiles that open, `CapturePoint` as "repair the reactor". _Models: space
   station, crates, consoles, aliens._
3. **Arcade-Arena** (last one standing): `arena` with `symmetry: 'quarter'`, `castBeam` with `bounces` in
   neon, `planSafeZone`, `LastStanding`, `Multi` for "Doppelt!". _Models: arcade cabinets, neon._
4. **Hindernislauf** (obstacle race): `Checkpoints`, platforms (`carried`), hammers and bars (`struck`),
   `launch` pads, `beltPush`; who falls starts at the last gate. _Models: hammers, platforms, flags._
5. **Flaggenklau** (two teams): `Flags`, `arena`, `COVER` one shoots over (`lowCover`), `farSpawn`,
   `EFFECTS.safe` after a respawn, `MatchClock` with sudden death. _Models: flags, sandbags, bunkers._
6. **Karawane** (escort): a way from `findPath` over an `island`, `Escort` with `back`, waves that spawn
   ahead of the cart (`pickSpawn`), two turns with swapped roles. _Models: cart, camels, desert or
   jungle._
7. **Königshügel** (king of the hill): `Hill` that moves to a new place every 30 s (`ShuffleBag`),
   `giant` / `tiny` / `magnet` boxes from a `Loot` that helps whoever is behind. _Models: podium, crates,
   pickups._
8. **Bosskampf** (all against one big one): a `Machine` with `Danger` circles, a `shockwave`, `surround`ing
   helpers, `volley` fans; the `Pacer` sets its health for the next fight. _Models: creatures, crystals,
   lava._
9. **Badewannen-Rennen** (race on water): a `loop` as the course, `LapCounter` with `find(p).s`, currents
   (`Belt`), `scatter`ed rocks outside of the road, `Loot` by place, `bounce` off the banks. _Models:
   buoys, boats, islands._
10. **Museumsnacht** (stealth): `rooms`, guards with `Patrol`, `canSee` (a cone, drawn with `raycast`),
    `Memory` and a `Machine`; `invisible` and thrown stones (`Lob`) that lure them; `Collection` with
    `carry`. _Models: paintings, vases, lamps._

## Adding something

A part belongs here when a second game could use it and it is a rule, not a picture. Keep it pure
and small, begin the file with an example, and test what it promises over many seeds
(`test/kit-*.test.ts`), not one value. If a game already has it, move it and let the game use it, with
the same behaviour – its tests stay as they are.

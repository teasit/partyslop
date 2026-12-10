# Zombie Überleben – design

Game id `zombie` · [Player docs](../../games/zombie-ueberleben.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A top-down co-op survival game in the open-world zombie-survival genre: scavenge, eat and drink,
craft, barricade, and survive the nights. The name, art, map generator, items and rules are our own.
**1–4 players** with **split screen on the TV** (one view per survivor). The phones are game pads.
Server-side simulation at 20 ticks per second. `pausable: false`, `beta: true`, no teams (all co-op).

## Files

| File | |
|------|-|
| [`shared/games/zombie.ts`](../../../shared/games/zombie.ts) | **the world and the contract**: constants, tiles, items, weapons, recipes, loot tables, zombie kinds, day lengths and difficulty, `darkness()`, `layoutOf()` (the split screen), `buildWorld(seed)` (the procedural town), `reachable()`, the wire format (`WorldTick`, rows, flags), views and events |
| [`server/games/zombie/world.ts`](../../../server/games/zombie/world.ts) | `World`: the simulation. Plain state + `step(dt, now) → WorldEvent[]`, no timers, no I/O. Survivors, inventory, crafting, combat, zombies with a flow field, barricades, down/revive/dead, spawning |
| [`server/games/zombie/index.ts`](../../../server/games/zombie/index.ts) | `Zombie`: the tick loop, day/night, team lives and wipes, scoring, views, late joins, achievements, the AI moderator hooks |
| [`server/games/zombie/bot.ts`](../../../server/games/zombie/bot.ts) | the bot: `botPad()` (revive > fight > loot > follow > roam, BFS paths) and `botAction()` (heal, eat, drink, equip). Used by [`botbrain.ts`](../../../server/botbrain.ts) |
| [`client/games/zombie/sprites.ts`](../../../client/games/zombie/sprites.ts) | the pixel art drawn into canvases: 16 px tiles with variants, item icons, survivors (the player's face and colour) and zombies in 4 poses, front and back, the night vignette |
| [`client/games/zombie/scene.ts`](../../../client/games/zombie/scene.ts) | `ZombieScene`: **one** Pixi app for all views. The map is drawn once into a big texture and shared, each view is a masked container with its own camera. Survivors interpolated one tick behind, culling, particles, tracers, darkness per view, the minimap |
| [`client/games/zombie/host.ts`](../../../client/games/zombie/host.ts) | TV: intro, the game (the stage + one HTML HUD per view, clock, lives, banners, countdown, labels), the results |
| [`client/games/zombie/player.ts`](../../../client/games/zombie/player.ts) | phone: joystick, attack and use buttons, bars, inventory (tap = use, hold = drop), crafting panel, down/dead overlay, toasts, vibration, emote strip, keyboard |
| [`client/games/zombie/fixtures.ts`](../../../client/games/zombie/fixtures.ts) | TV preview: intro, 1–4 survivors, a night with a downed and a dead survivor, won, lost |
| [`public/games/zombie/zombie.css`](../../../public/games/zombie/zombie.css) | TV HUD and phone pad |

## The world

`buildWorld(seed)` makes a 96 × 96 tile town, the same on the server, the TV and the phones (so only
the seed and the changed tiles travel):

- a forest border (3 tiles, the outermost row is always trees), scattered trees and bushes
- two crossing roads with branches, about 16 houses with doors, an inner wall and windows-as-walls,
  car wrecks on the roads, a fenced farm with fields, a lake with a sandy shore
- loot spots per kind of place (`house`, `car`, `farm`, `wild`). Spots that can't be reached from the
  camp are dropped. Doors never open onto the inner wall, so every house can be entered (tested
  over 40 seeds, checked over 300 while building it)

Tiles are encoded as one character each. Changes (a felled tree → stump, a barricade built or smashed)
go out as `[index, tile]` diffs, separately for the TV and for the phones.

## The simulation (`World.step`)

- **Survivors** move with box collision against solid tiles (each axis on its own, so you slide
  along walls). The stick sets the facing. Walking over loot picks it up (stacking; `full` when no
  slot is free). Dropped items are locked for the dropper for a moment.
- **Hunger/thirst** drain by difficulty. Empty → health loss; both over 60 → slow regeneration.
  `low` events once per crossing.
- **Attacks**: melee hits the nearest zombie in a cone and pushes it back. The axe hits a tree in front
  if there's no zombie (3 hits → `STUMP` + 2 planks). Guns use ammo from the inventory, aim at the
  best target within ±0.6 rad, ray-march their pellets until a wall stops them, and alert every
  zombie within `SHOT_NOISE` tiles.
- **Zombies** follow a **flow field** (Dial's algorithm from all standing survivors, step cost 2,
  barricades cost 14, so they would rather go around but will smash through). The field is rebuilt
  a few times per second. Zombies sense survivors within 9 tiles by day and 22 at night (or when
  alerted). Idle zombies wander, and at night they drift toward the nearest survivor. They push
  each other apart, bite on contact with a cooldown and hammer barricades (`smash`, `broken`).
- **Population**: a target from the number of survivors, day/night, the day number and the difficulty
  (`(6 + 4n) × 2.2 at night × (1 + 0.3 (day − 1)) × horde`, at most 70). New zombies appear 15–27
  tiles away and at least 14 tiles from every survivor. Far ones despawn. More runners and brutes
  at night.
- **Down/revive/dead**: 0 health → `down` for `DOWN_MS` (30 s). A standing teammate holding USE
  within `REVIVE_RANGE` for `REVIVE_MS` (2.5 s) brings them back at 35 health. Otherwise → `dead`:
  the inventory spills on the ground, and the survivor respawns at dawn next to a living
  teammate.
- **Wipe**: nobody standing → after 2.5 s everybody respawns at the camp with nothing, zombies near
  the camp are removed, and the group loses a life. At 0 lives the game is lost.

## Day and night (`index.ts`)

Day (90/150/240 s) and night (60/90/120 s) alternate. `darkness(phase, endsAt, now)` gives the
light for the TV and phones (dusk in the last 15 s of the day, dawn in the last 10 s of the night).
At dawn, everyone who isn't dead scores, the dead respawn, the loot spots restock, and after the
last night the game is won.

## The wire

`WorldTick = { p, z, d, l?, full? }`:

- `p`: one `PlayerRow` per survivor `[x·100, y·100, angle(0–63), flags, hp, food, water, hand item, ammo]`,
  where the flags are `P_ALIVE/DOWN/DEAD/MOVING/HURT/SWING/REVIVING`
- `z`: `[id, x·100, y·100, kind, flags, angle]` per zombie
- `d`: tile diffs; `l`: the loot list when it changed; `full`: every `FULL_EVERY` ticks the whole
  loot list and all tiles (encoded), for late joiners and lost packets

The TV gets every tick (≈ 0.7 KB, full ≈ 11 KB every 3 s). The phones get every second tick (their
own bars and the use hint). Inventory changes go to the phone as a view update (`inv` event), not in
the tick.

## TV

One `ZombieScene` (1536 × 864 canvas, scaled to the 16:9 stage) with `layoutOf(n)`:

| Survivors | Views | Zoom |
|-----------|-------|------|
| 1 | whole screen | 4 |
| 2 | side by side | 3 |
| 3 | 2 × 2, the fourth quarter is the **minimap** | 2 |
| 4 | 2 × 2 | 2 |

Integer zoom keeps the pixel art crisp. Each view culls the zombies outside its camera. The HUD is HTML
over the canvas, positioned from the same layout (face + name, bars and the item in hand at the top left
of each view). The clock sits at the bottom middle, so it doesn't cover any HUD or the host toolbar. A dead
survivor's view follows a living teammate. A late join rebuilds the scene with one more view.

## Phone

Landscape pad: `<pp-joystick>` on the left, ✊ attack (hold) and ✋ use (`.active` when there's
something to use: revive / drink) on the right, bars and the clock on top, the 8-slot inventory and 🔨
at the bottom. A `pad` message goes out on every change and every 100 ms while held. `use`, `drop` and
`craft` are separate messages. The server checks every message (slot range, known recipe, numbers).

## Bots

`botbrain.ts` sends a pad every 100 ms from `botPad()` and every 10th time an action from
`botAction()`. The bot helps up a downed teammate within 14 tiles, fights zombies within 4 tiles
(7 with a gun), loots within 14 tiles if it has room, follows the group when it's more than 8 tiles
away, and otherwise roams. Paths come from a BFS over the tiles. The demo (`server/demo.ts`) plays one short night.

## Tests

[`test/zombie.test.ts`](../../../test/zombie.test.ts): world generation (determinism, reachability over
40 seeds), darkness, the split-screen layout, walking and walls, loot/inventory/drop lock, eating and
healing and crafting, melee and guns (auto-aim, ammo, noise), chopping trees, zombie pathing around a
wall, barricades being smashed, down → revive → dead → spill → respawn, wipe, hunger and the lake,
spawning, the bot. Over the network: two phones (views, ticks, walking, inventory, invalid
messages) and four bots playing for 15 s.

## Open questions

- Balance (drain, zombie counts, loot) is a first pass and needs real play-testing.
- No persistence between games (a base, stored loot). That's deliberately out of scope for a party game.

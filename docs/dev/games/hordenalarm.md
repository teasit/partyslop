# Hordenalarm – design

Game id `horde` · [Player docs](../../games/hordenalarm.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A co-op top-down wave shooter: everybody on **one shared arena** on the TV (no split screen), seen
from a slanted view, with their own avatar. The map is bigger than the screen: the camera follows the
middle of the players. The phones are twin-stick pads that can show the arena, too (`screen: 'helps'`). The name,
art, maps, weapons and rules are our own. Server-side simulation at 30 ticks per second.
`pausable: false`, `beta: true`, no teams (all co-op), 1–8 players.

## Files

| File                                                                          |                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/horde.ts`](../../../shared/games/horde.ts)                     | **the world and the contract**: constants, weapons, zombie kinds, `wavePlan()`, the maps as ASCII rows and `buildMap()`, `distanceField()`, `lineFree()`, the wire format (rows, flags), views, messages and events |
| [`server/games/horde/world.ts`](../../../server/games/horde/world.ts)         | `World`: the simulation – plain state + `step(dt, now) → WorldEvent[]`, no timers, no I/O. Movement and walls, shooting and bullets, levels, zombies with a flow field, the boss, bites, revives, pickups, spawning |
| [`server/games/horde/index.ts`](../../../server/games/horde/index.ts)         | `Horde`: the tick loop, intro → countdown → wave → break → … → won / overrun, scoring, views, late joins, achievements                                                                                              |
| [`server/games/horde/bot.ts`](../../../server/games/horde/bot.ts)             | `botInput()` (shoot the nearest zombie in sight, back off, revive, pickups, stay with the group) and `hordeBot` (`GameDef.bot`)                                                                                     |
| [`client/games/horde/sprites.ts`](../../../client/games/horde/sprites.ts)     | the pixel art drawn into canvases: floor, gates, wall and crate blocks in three neon themes, zombie sheets, guns, pickups                                                                                           |
| [`client/games/horde/scene.ts`](../../../client/games/horde/scene.ts)         | `HordeStage`: the arena (PixiJS) – blocks and everything standing sorted by depth, the avatars with guns, zombies, bullets, splats, particles, shake                                                                |
| [`client/games/horde/quads.ts`](../../../client/games/horde/quads.ts)         | `Quads`: shadows, splats, tracers, sparks and bars as pictures of the atlas, a layer in one draw                                                                                                                    |
| [`client/games/horde/phoneview.ts`](../../../client/games/horde/phoneview.ts) | `PhoneStage`: the same stage on the phone – a camera on the own player, arrows to teammates outside the picture                                                                                                     |
| [`client/games/horde/host.tsx`](../../../client/games/horde/host.tsx)         | TV: intro, the game (stage, wave + zombies left, boss bar, player cards, banners, labels, sounds)                                                                                                                   |
| [`client/games/horde/player.tsx`](../../../client/games/horde/player.tsx)     | phone: the twin-stick pad (two `<pp-joystick>`, the ⇄ `<pp-button>`), health / XP / ammo, keyboard, emote strip, vibration                                                                                          |
| [`client/games/horde/fixtures.ts`](../../../client/games/horde/fixtures.ts)   | TV preview: intro, one player, four with one down, a boss wave with eight, the break, overrun                                                                                                                       |
| [`shared/games/horde-maps.ts`](../../../shared/games/horde-maps.ts)           | the furnished maps: rows and the things that stand in the way – all the server and the phones need                                                                                                                  |
| [`shared/games/horde-levels.ts`](../../../shared/games/horde-levels.ts)       | their look (`LOOKS`): theme, model packs, lamps, small things, decals, holes – only the TV loads it                                                                                                                 |
| [`client/games/horde/furnished.ts`](../../../client/games/horde/furnished.ts) | `Arena`: such a map on the TV – `LevelView` of the pixel kit, the things as pictures of their models, glowing gates, torches, tall things that turn see-through                                                     |

## The view and the camera

The maps are 44 × 26 tiles, bigger than the screen. One world unit is one **logical avatar pixel**:
a tile is 32 units, and at zoom 1 the canvas has up to 2 pixels per unit (a stage of 896 × 504 units,
no more pixels than the screen shows), so the players' own avatars (`avatarEl`, front and back) are drawn 1:1
and the zombies have the same pixel size. The **camera** (`HordeStage.updateCamera`) looks at the
middle of the bounding box of all standing players (everybody, when nobody stands) and zooms out
until they all fit with a margin of 6 × 4 tiles – never further out than the whole map, never
closer than zoom 1. It glides there (exponential smoothing, zoom a little slower than position) and
stops at the edges of the map. DOM labels and emotes use `rel()`, which knows the camera.

**On the phone** the arena is under the pad if the player wants it
([`/js/ui/phoneview.js`](../../../client/js/ui/phoneview.tsx), shared with Bombenstimmung and
Schlangengrube; when it is on or off: `usePhoneView`). `PhoneStage` extends `HordeStage` with a camera
of its own (`FollowCam`): the own player is always in the middle, also at the edge of the map, because
the thumbs cover the corners. The canvas is 12 tiles high at zoom 1 and as wide as the phone; CSS
scales it. What only the TV shows otherwise: the zombies left (HUD), the boss's health (over its
head), a new wave, a boss and who is down (toasts), and where the others are (arrows at the edge).
No sounds: they come from the TV or the lobby's speaker.

Blocks are drawn from a slanted view: a wall is a full-tile top face that reaches 16 units up into
the tile above, plus a front face where the tile below is no wall. Walls, crates, players, zombies
and pickups share one container sorted by where they touch the floor, so a zombie behind a wall is
hidden by it.

**Effects** (drawn by the stage – `HordeStage.show(fx)` –, nothing on the wire beyond the events): tracers with a
glowing core, a white-hot head and a fading trail (long and cyan for the rifle), a muzzle-flash star
and recoil per shot, shell casings that fly out sideways and bounce on the floor, sparks where a bullet
ends, green splashes on hits, smoke for the big guns, a spinning, blinking, smoking grenade, and a
flash + shock wave + fire + smoke + black mark for its burst. Glows are drawn additively.

## Maps

Eight maps, all 44 × 26, all hand-made. `mapRows(id)` gives the rows, `buildMap(id)` the tiles.

**Three halls** (`MAP_QUARTERS`), symmetric: each is written as its top-left 22 × 13 quarter
and mirrored right and down (`mapRows`). `#` wall, `o` crate (lower, also solid and also cover), `.`
floor, `Z` gate (zombies come in here), `P` player spawn (the four tiles in the middle). Each map has
a neon colour (`sprites.ts` draws them).

**Five furnished maps** (`FURNISHED` in `horde-maps.ts`): whole rows plus `things` – models of
[`shared/models/packs/`](../../../shared/models/README.md) on whole tiles (24 px per metre, so a car
is about three tiles long). Besides the characters above there are three floors (`.` `,` `:`), `~`
liquid (`LIQUID`: `solid()` for walkers, but `stopsShots()` says no) and `G`, a hole in the floor
that is a gate like `Z`, only that zombies grow out of it on the TV. Things are `THING` tiles. The look is apart, in
`horde-levels.ts`, so that the phones don't load it. To add a map: rows and things, a look, a name in
both `i18n` files, a fixture. Things that overlap throw when the map is built.

Pictures: [street](../models/horde-strasse.webp), [graveyard](../models/horde-friedhof.webp),
[mall](../models/horde-kaufhaus.webp), [sewers](../models/horde-kanal.webp),
[station](../models/horde-station.webp).

**What a frame costs.** The floor (of a hall, too), its decals, the shadows of all things, the night
and the lamps (`steady`) are painted once; walls and things share a few textures (`Atlas`), and so do
zombies, guns, pickups and a hall's blocks; liquids move only where they are. The camera moves one
container (`isRenderGroup`), so nothing that stands still is worked out again. Shadows, splats,
tracers, sparks and health bars are painted anew in every frame, but not with a `Graphics`, which would
cut each circle into triangles again: `Quads` ([`quads.ts`](../../../client/games/horde/quads.ts))
draws them as stretched pictures of the atlas, each layer in one draw. `Graphics` is left for what is
rare (shock waves, the boss's windup, reviving, the arrows on the phone). A device that is still too
slow gets one canvas pixel per unit instead of two (`Stage2D`). `prepareArena` paints the map
during the intro (the packs are loaded on demand), so the countdown doesn't stutter; when that
fails, the plain blocks are drawn instead.

The tests build every map and check that every free tile can be reached from the
spawn.

## The simulation (`World.step`)

1. **Spawning** – `startWave(plan)` queues the kinds of the wave (the first three are walkers; a
   boss wave puts the boss fifth). One comes every `plan.every` s (±40 %) through a gate at least 5
   tiles from every survivor, while fewer than `MAX_ZOMBIES` (45) are on the map.
2. **Survivors** move with circle-vs-tile collision, one axis after the other (slides along walls),
   at 4 tiles/s.
3. **Shooting** – the aim stick past `FIRE_DEAD` fires. Aim assist: a zombie in sight within
   `AIM_ASSIST` (0.18 rad) of the stick is aimed at. Bullets are projectiles, moved in 0.2-tile steps:
   walls stop them, `pierce` counts the zombies they go through, the launcher's grenade bursts at
   the first zombie, a wall or the end of its range.
4. **Zombies** follow a **flow field** (BFS from all standing survivors, rebuilt every 250 ms): each
   steers to the best of its 8 neighbour tiles (no corner cutting); closer than 2.5 tiles with a free
   line it goes straight at the survivor. Against walls a zombie never uses a radius above 0.45, so
   the big ones fit through every gap. Several in a one-tile gap can still block each other: whoever
   gets nowhere for 2.5 s (`Stuck` of the kit) is not pushed by the others until it is through. They push each other apart (the heavier one moves less) and
   are pushed out of the survivors.
5. **The boss** – every 5 s, with a survivor in sight within 9 tiles: 0.9 s windup (flashing red on
   the TV), then a 0.8 s charge at 7 tiles/s in a straight line, stopped by walls; bites ×1.3 while
   charging. Every 8 s it calls 4 walkers, only where a walker fits.
6. **Bites** – on contact, once per `cd` of the kind. At 0 health a survivor goes **down**; an
   alive teammate within 1.2 tiles for 2.5 s brings them back at 40 %.
7. **Kills** give XP and points to the shooter (the boss: a quarter of its XP to everybody else
   standing); 5 % drop a first-aid kit, 9 % an ammo box.

**Levels**: `xpFor(level) = 8 + 6 · level`, up to level 10. +10 max health, +30 health, +6 % damage
per level; levels 2, 3, 5, 7 unlock a weapon (half full, straight into the hand).

**Waves** (`wavePlan`): `(4 + 3n) · (0.7 + 0.3 · players)` zombies (×0.6 in a boss wave), health
×(1 + 0.1 (n − 1)), runners from wave 2, brutes from wave 4; difficulty scales health, damage and
count.

## The game (`index.ts`)

Intro (12 s, "Weiter" skips) → countdown (3 s) → wave → when `left()` is 0: +50 points for everybody
standing, the break (7 s, the downed get up, everybody heals 25) → the next wave. The last wave
beaten → won; nobody standing → overrun. Then 4.5 s on the TV and the podium.

## The wire

```
phone ── { a: 'in', mx, my, ax, ay } ──▶ World.input      (at most every 16 ms, heartbeat 1 s)
phone ── { a: 'weapon', d: ±1 }     ──▶ World.cycle
phone ── { a: 'view', on }              ──▶ Horde.viewers  (shows the arena, or not any more)
TV     ◀── { e: 'tick', p, z, b, k }        every tick
phones ◀── { e: 'tick', p, z, b, k, me }    every 3rd tick (own numbers; the bots use the rest)
viewers ◀── the same every tick, and { e: 'arena', fx }: the TV's events (shot, kill, boom, …)
```

Rows: players `[x·100, y·100, aim 0–63, flags, hp, maxHp, weapon, revive %]`, zombies
`[id, x·100, y·100, kind, flags, hp %]`, bullets `[id, x·100, y·100, angle, weapon]`, pickups
`[id, x·100, y·100, kind]`. Discrete moments are events (`shot`, `kill`, `boom`, `hit`, `level`,
`down`, `revive`, `pickup`, `wave`, `clear`, `summon`) for sounds and effects; the hero list (level,
XP, points) goes out with the host view at most every 500 ms. The TV draws everything one tick
behind, interpolated.

## Bots

`botInput()`: aims at the nearest zombie in sight within 9 tiles; backs off from zombies closer than
3.2 tiles (turning until the way is free); otherwise walks to a downed teammate, a pickup within 8
tiles or the group (BFS step). Sends the sticks 10 times a second.

## Tests

[`test/horde.test.ts`](../../../test/horde.test.ts): every map (size, reachable, things as big as their models, liquids, holes, every zombie gets
away from its gate), walking and walls, the pistol, levels
and weapon unlock and running out of ammo, the launcher's burst, pathing around a wall, down and
revive, a wave through the gates, the boss's charge, the bot; over the network: views, ticks, the
sticks, the weapon switch, who gets the arena on the phone, and three bots beating wave 1.
[`test/browser.test.ts`](../../../test/browser.test.ts): the arena on the phone, the own player in
the middle, with and without a TV.

## Open questions (first prototype)

- Balance (zombie counts, health, XP curve, drop rates) is a first guess – needs play-testing.
- Generated maps; destructible crates; placeable things (barricades, mines).
- The arena on the phone is not tried on real phones yet: 12 tiles, the size of the controls, the
  battery, and 30 ticks a second (about 1 KB each with many zombies) on a mobile connection.
- Bigger players counts: 8 avatars + 45 zombies on a weak TV browser (Chromecast) – measure.

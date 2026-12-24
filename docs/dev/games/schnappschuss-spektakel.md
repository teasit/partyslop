# Schnappschuss Spektakel – design

Game id `snapshot` · [Player docs](../../games/schnappschuss-spektakel.md) · general module
contract: [Writing a game](../../../server/games/README.md)

The only real-time action game: a server-side simulation at 20 ticks per second, a deterministic
procedural map, client-side prediction on the phones and one 3D forest for everything: the phones
show their player's view, the TV every player's view side by side (split screen). The map from above
is only a preview (the intro; later the choice of a map). `pausable: false`, `needs: ['motion']`.

## Files

| File                                                                                                                              |                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/snapshot.ts`](../../../shared/games/snapshot.ts)                                                                   | **the world**: sizes, `buildMap(seed)`, `heightAt`, movement `step()`, line of sight, `photo()`, scoring, pickups, contract (`TickRow`, `PhotoInfo` …) – shared by server, TV and phones |
| [`server/games/snapshot/index.ts`](../../../server/games/snapshot/index.ts)                                                       | `Snapshot`: the simulation loop, pickups, items, photos, slideshow                                                                                                                       |
| [`server/games/snapshot/bot.ts`](../../../server/games/snapshot/bot.ts) + [`route.ts`](../../../server/games/snapshot/route.ts)   | the bots: laps on a loop round the manor (walk grid + breadth-first paths), photos of whoever is new within 135° ahead                                                                   |
| [`server/games/snapshot/grenade.ts`](../../../server/games/snapshot/grenade.ts)                                                   | grenade ballistics (Worms-like arcs, bounces off ground, walls, roofs, trunks)                                                                                                           |
| [`shared/controller.ts`](../../../shared/controller.ts) + [`client/js/common/controller/`](../../../client/js/common/controller/) | the game pad: `<pp-joystick>`, `<pp-button>`, `<pp-tilt>`, `PadState`                                                                                                                    |
| [`client/games/snapshot/map.ts`](../../../client/games/snapshot/map.ts)                                                           | `MapView`: the map of a seed from above (PixiJS, 960×640 = 8 px/m, scaled up pixelated) – a preview (intro, `MapPreview` in host.tsx)                                                    |
| [`client/games/snapshot/ground.ts`](../../../client/games/snapshot/ground.ts)                                                     | the ground texture (heights, hill shading, contours, paths, water, gardens, shadows) – TV map and 3D terrain                                                                             |
| [`client/games/snapshot/world3d.ts`](../../../client/games/snapshot/world3d.ts)                                                   | the 3D forest (PixiJS 3D)                                                                                                                                                                |
| [`client/games/snapshot/tv3d.ts`](../../../client/games/snapshot/tv3d.ts)                                                         | TV: every player's view (one `Forest3D`, a `MultiView` of the 3D kit, a chase camera and a shake per player)                                                                             |
| [`client/games/snapshot/runners.ts`](../../../client/games/snapshot/runners.ts)                                                   | `RunnerTicks`: the last two ticks, interpolated looks, who is down since when – phone and TV                                                                                             |
| [`client/games/snapshot/phone3d.ts`](../../../client/games/snapshot/phone3d.ts)                                                   | phone view: behind the own avatar, first person while aiming; predicts the own player; `shotPoints()` for the quality bar                                                                |
| [`client/games/snapshot/photo3d.ts`](../../../client/games/snapshot/photo3d.ts)                                                   | renders a photo from the photographer's camera (offscreen 448×252) for the slideshow                                                                                                     |
| [`client/games/snapshot/icons.ts`](../../../client/games/snapshot/icons.ts)                                                       | 12×12 pixel icons of the pickups                                                                                                                                                         |
| [`client/games/snapshot/dev3d.ts`](../../../client/games/snapshot/dev3d.ts)                                                       | dev scenes for `scripts/scene3d.ts` (not used by the game)                                                                                                                               |

## A deterministic world

The map (120×80 m: terrain heights, firs, the manor with its gardens and hedge maze, shacks,
creek, pond, spawn and pickup spots) is built from a **seed** with arithmetic only – no `sin`/`exp`
in decisions – so the server and every browser build exactly the same forest from the seed in the
view. Nothing but the seed travels over the network.

## Simulation

```
phones ── PadState { x, y, p, b } ──▶ server tick (50 ms) ──▶ { e: 'tick' }: TickRow per player ──▶ phones
          (every 16 ms when changed,          step() for every runner,
           at once on buttons, 1/s heartbeat)  pickups, traps, grenades
```

- Pads are checked with `cleanPad`. A player whose phone dropped stands still; stunned players
  can only look up and down.
- **Controls** are relative to the player, like the camera behind them: stick up/down walks
  forward/back (back slower, `BACK_SPEED`), stick sideways turns (`turnRate`: a dead zone, slow when
  pushed lightly, `TURN` °/s at the edge). The phone owns the heading – stick plus drag-to-look
  (`<pp-look>`) – and sends it as `h`; the server takes `h` when there is one, otherwise turns from
  the stick (bots, tests). Inverting the axes is a phone setting (`Controller.setInvert`), the server
  never sees it.
- Players walk **through the trees** (`collide` skips them); rocks, the pond, buildings, hedges and
  fences still stop them. Trees still hide players from photos and stop grenades.
- `TickRow` = `[x, y, yaw, pitch, moving, flash ready, aiming, status, item, dazzled]` – compact
  arrays instead of objects, 20 times a second.
- The phone runs the same `step()` as the server on its own pad (**prediction**), so walking feels
  instant; the other players come from the server's rows.
- The ticks go to the phones and the TV. The TV plays them through a `TickQueue` (jitter buffer) and
  draws everybody one tick behind, interpolated (`RunnerTicks`); it does not predict. Its views use
  the TV's GPU in turns (`MultiView`: one WebGL context and one canvas, a frame budget, round robin
  when it runs out; a slow TV gets fewer pixels and fewer views per frame). The names and
  frames of the page lie over the canvas.

## What a view draws

A view of the whole forest would be 140,000 triangles, eight times per frame – more than the graphics
chip of a Raspberry Pi manages. So the ground and the buildings are cut into tiles (`TILES` in
`world3d.ts`), and the trees are left out one by one: what is behind the camera or behind the end of the
fog (`camera.far` = where the fog is opaque) is not drawn. A slow device (`quality.lean`) also gets firs
with fewer branches and a nearer fog (`setLean`). Players the camera can't see (`look()` once
per view, then `sees()`) are not placed, get no name and no line-of-sight check; their walk goes on
(`walk()`). `warm()` draws one of everything before the round begins, so that no shader is built in the
middle of it.

## Grenades: down and back

A blast knocks the players in its radius **down** (`status: 'down'`, `STATUS_MS.down` = 3 s): they
fall over where they stand (`knockout()` of the 3D kit: lying, darker, blinking before they get
up), can't walk, shoot or be photographed. When the time is up the server puts them at a free spawn
facing the middle (`respawn()`, events `respawn` to the TV and the phone). The explosion is the 3D
kit's `Effects.explode` (flash, fireball, smoke, sparks, dirt, shock ring, scorch mark); every view
within 22 m shakes (`Shake` – more the closer it was), a phone close by also vibrates.

## Bots

`botRoute(map)` puts 16 waypoints on an ellipse round the manor, each pushed out of obstacles with
`collide`. `RouteWalker` heads for the next one along a path over `walkGrid(map)` (1 m cells where
`collide` leaves a player alone; `findPath` = breadth-first search, 8 directions, no cut corners) and
aims at the furthest of the next path cells in a straight free line. It plans again when it makes no
progress and gives a waypoint up after two tries – so a bot that spawned in a fenced garden finds the
gate. The test walks two laps from every spawn, both ways round, on 24 maps.

While walking a bot looks within `PERIPHERAL` = 135° of the way ahead (`sight` with a wider
`maxH`) for somebody not yet in its album, in range and not hidden; it stops, turns and tilts
towards them with a small error of its own, holds the shutter (the TV shows its camera) for 450 ms
and snaps, then walks on.

## The tilt and the start

`<pp-tilt>` reads gravity (`devicemotion`) through a One Euro filter (`OneEuro` in
`shared/controller.ts`: hard smoothing while the phone is still, little lag while it turns) and only
moves the pitch past a 0.6° hold band; the phone camera also eases its pitch (~80 ms). The round
starts behind `PadStart` (client/js/ui/pad.tsx): the pad is locked (`Controller.lock`) until _Start_
is tapped, which calibrates the tilt and asks for the sensors on iOS. Held more than 60° off level
for 5 s, `<pp-tilt>` sets `warn` (⟲ pulses) and fires `tiltwarn` (the phone shows a hint).

**Aiming by touch** (pad setting _Kamera hoch / runter → Auf dem Auslöser wischen_, not the default):
the tilt is not used (`Controller.setTiltInput(false)`, the gauge is hidden, no start screen). The
held shutter is a touchpad (`<pp-button>` fires `drag`, fed to `Controller.addLook`): sideways turns,
up/down moves the camera. The pitch follows the terrain – parallel to the slope 3 m ahead and behind
(`heightAt`), eased – plus the dragged offset, which springs back once the shutter is let go; the
phone sends it as `p`.

## Photos

`shoot(pid)` (shutter released, flash charged): `photo(map, me, others, album)` checks every
other player with `sight()` – in the camera's horizontal/vertical field of view (16:9, `FOV_H` × `FOV_V`;
there is no zoom), in range (`RANGE`), and not hidden behind trees, hedges, buildings or the terrain. For each:

- `counted` = not yet in the photographer's album;
- points `10 + 2 × (distLevel + aimLevel)` (levels 1…5: apparent distance, centrality);
- every caught player is dazzled for 3 s.

While the shutter is held the phone runs the same `photo()` on where the last ticks put everybody
(`PhoneStage.shotPoints`) and shows `shotQuality(pts)` as a bar in the viewfinder (`qualityStep`:
red, orange, yellow, green) – no numbers, the points stay a secret until the slideshow.

A photo is **kept** only if it has somebody new on it. Points are added at once but hidden: the TV
gets `PhotoInfo` with `pts = 0` while the round runs.

## Items

Boosts (`speed`, `cloak`, `tiny`) are statuses with a timer; items (`grenade`, `banana`, `claymore`)
are held and used with the item button. Grenades follow `grenade.ts` (power = how long the button
was held, elevation = camera pitch); `trip()` handles bananas and traps. Taking a photo removes the
cloak.

## End: slideshow

`timeUp()` → "Zeit um!" → `showPhoto(i)` for every kept photo (points count up, then the picture
stays; any player can stop it) → `showFinal()` with the totals. The round itself is not a pending
step, so "Weiter" on the TV can't end it.

## Tests

[`test/snapshot.test.ts`](../../../test/snapshot.test.ts) – pad messages and tilt, map determinism
(the same seed builds the same forest), terrain, spawns, walking forward/back and turning, the
heading from the phone, grenades knocking players down and the respawn, ticks on the TV, and more. 3D dev scenes: `node scripts/scene3d.ts`.

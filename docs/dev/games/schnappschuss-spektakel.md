# Schnappschuss Spektakel – design

Game id `snapshot` · [Player docs](../../games/schnappschuss-spektakel.md) · general module
contract: [Writing a game](../../../server/games/README.md)

A real-time game in a small, flat hedge maze: a server-side simulation at 20 ticks per second, a maze
from a seed, client-side prediction on the phones and one 3D garden for everything: the phones show
their player's view, the TV every player's view side by side (split screen).

## Files

| File                                                                            |                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`shared/games/snapshot.ts`](../../../shared/games/snapshot.ts)                 | **the world**: sizes, `buildMaze(seed, size)`, movement `step()` and `TurnRound`, line of sight, `photo()` and its points, contract (`TickRow`, `PhotoInfo` …) – shared by server, TV and phones |
| [`server/games/snapshot/index.ts`](../../../server/games/snapshot/index.ts)     | `Snapshot`: the simulation loop, photos, dazzled / safe / fast, slideshow                                                                                                                        |
| [`server/games/snapshot/bot.ts`](../../../server/games/snapshot/bot.ts)         | the bots: `MazeWalker` goes from place to place, photos of whoever is within 135° ahead                                                                                                          |
| [`client/games/snapshot/world3d.ts`](../../../client/games/snapshot/world3d.ts) | `Garden3D`: the maze in 3D (hedges, fountain, props, landmarks, players)                                                                                                                         |
| [`client/games/snapshot/models.ts`](../../../client/games/snapshot/models.ts)   | the models only this game has: fountain, gnome, topiary                                                                                                                                          |
| [`client/games/snapshot/plan.ts`](../../../client/games/snapshot/plan.ts)       | canvases of the maze from above: the gravel of the 3D ground, the plan in the intro                                                                                                              |
| [`client/games/snapshot/phone3d.ts`](../../../client/games/snapshot/phone3d.ts) | phone view: behind the own avatar, first person while aiming; predicts the own player; `preview()` for the quality bar                                                                           |
| [`client/games/snapshot/tv3d.ts`](../../../client/games/snapshot/tv3d.ts)       | TV: every player's view (one `Garden3D`, a `MultiView` of the 3D kit, a chase camera per player)                                                                                                 |
| [`client/games/snapshot/photo3d.ts`](../../../client/games/snapshot/photo3d.ts) | renders a photo from the photographer's camera (offscreen 448×252) for the feed and the slideshow                                                                                                |
| [`client/games/snapshot/runners.ts`](../../../client/games/snapshot/runners.ts) | `RunnerTicks`: the last two ticks, interpolated looks – phone and TV                                                                                                                             |
| [`client/games/snapshot/dev3d.ts`](../../../client/games/snapshot/dev3d.ts)     | dev scenes for `scripts/scene3d.ts` (not used by the game)                                                                                                                                       |

## The maze

`buildMaze(seed, size)` works on a tile grid (`shared/kit/grid.ts`): odd rows and columns are cells,
the tiles between them hedge or opening. A passage is 3 m wide, a hedge 1 m thick and 2.4 m high.

1. A random walk with backtracking connects all cells.
2. The 2 × 2 cells in the middle become the square with the fountain, with at least three ways in.
3. Dead ends beyond the limit of the size (`SIZES`: 3 / 5 / 7) are opened towards the neighbour with
   the fewest ways out. That also makes loops: there is mostly a second way to run.
4. Every straight run of hedge becomes one box, so nobody gets caught on a seam.
5. Each dead end that is left gets a prop (bench, gnome, topiary, scarecrow, sunflowers).
6. `farApart` picks eight places to start.

Only seed and size travel over the network (`MazeRef`). `mazeSize(setting, players)` picks the size.

## Simulation

```
phones ── PadState { x, y, b, h } ──▶ server tick (50 ms) ──▶ { e: 'tick' }: TickRow per player ──▶ phones, TV
          (every 16 ms when changed,          step() for every runner
           at once on buttons, 1/s heartbeat)
```

- Pads are checked with `cleanPad`. A player whose phone dropped or who is dazzled stands still.
- The phone owns the heading: the stick turns it (`turnRate`: a dead zone, slow when pushed lightly,
  `TURN` °/s at the edge, `AIM_TURN` of it while aiming), pulling the stick back turns round
  (`TurnRound`, once per pull). It sends the heading as `h`; without one (tests) the server turns
  from the stick. Walking is always forward.
- `TickRow` = `[x, y, yaw, moving, flash ready, aiming, dazzled, safe, fast]`.
- The phone runs the same `step()` as the server on its own pad (**prediction**), with the same boost.
  The others are drawn one tick behind, interpolated.
- The TV plays the ticks through a `TickQueue` (jitter buffer) and does not predict.

## What a view draws

The ground, the hedges and the scenery around the maze are one mesh each. What stands in the passages
(props, lanterns) is a mesh of its own, so a camera that would end up inside of it leaves it out
(`look()`). The chase camera stays below the top of the hedges – no peeking over them – and its boom
ends before a hedge. Players the camera can't see (`look()` once per view, then `sees()`) are not
placed and get no name. A slow device (`quality.lean`) leaves out the flowers. `warm()` draws one of
everything before the round begins, so that no shader is built in the middle of it.

## Photos

`shoot(pid)` (shutter released, flash charged): `photo(maze, me, others, best)` checks every other
player with `sight()` – in the camera's horizontal field of view (`FOV_H`), in range (`RANGE`), no
hedge in between. The others are taken where the photographer's phone showed them (`History`, at most
250 ms back).

- points = `nearPoints` + `aimPoints` + `POINTS.front` when the target looks back within ± 60°;
- `gain` = what it adds: the points beyond the best photo of that player so far (`Runner.album`);
- everybody caught is dazzled (`DAZZLE_MS`), then safe (`SAFE_MS`); a safe player in the frame is
  reported to the photographer but doesn't count;
- the photographer is faster for `BOOST_MS`.

While the shutter is held the phone runs the same `photo()` on where the last ticks put everybody
(`PhoneStage.preview`) for the bar in the viewfinder (`qualityStep`: red, orange, yellow, green).

## Bots

`MazeWalker` follows `findPath` over the tile grid to a goal – any free place or, in `HUNT` of the
cases, somebody – and plans again when it makes no progress. While walking a bot looks within
`PERIPHERAL` = 135° of the way ahead for the closest one it has no `GOOD` photo of; it stops, turns
with a small error of its own, holds the shutter for 450 ms (the TV shows its camera) and snaps.

## End: slideshow

`timeUp()` → "Zeit um!" → `showPhoto(i)` for the best photo of every player, sorted by score (points
count up, then the picture stays; any player can stop it) → `showFinal()`. The round itself is not a
pending step, so "Weiter" on the TV can't end it.

## Tests

[`test/snapshot.test.ts`](../../../test/snapshot.test.ts) – the maze (deterministic, connected, few
dead ends, free starts), walking and turning round, the points of a photo, the bots in every size,
dazzled / safe / fast, the slideshow, a game over the network. 3D dev scenes:
`node scripts/scene3d.ts snapshot [pose …]`.

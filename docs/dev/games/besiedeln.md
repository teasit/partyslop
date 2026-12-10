# Besiedeln – design

Game id `besiedeln` · [Player docs](../../games/besiedeln.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File | |
|------|-|
| [`shared/games/besiedeln.ts`](../../../shared/games/besiedeln.ts) | rules tables (costs, weather, colours), hex helpers, the island generator and the contract |
| [`server/games/besiedeln/engine.ts`](../../../server/games/besiedeln/engine.ts) | `IslandEngine`: harvest, weather deck, storm, building, merchant, scoring, a bot move |
| [`server/games/besiedeln/index.ts`](../../../server/games/besiedeln/index.ts) | `Besiedeln`: seats, round flow (intro → harvest → build … → end), views |
| [`client/games/besiedeln/island.ts`](../../../client/games/besiedeln/island.ts) | `Island`: the animated pixel-art canvas, used by the TV and the phones |
| [`client/games/besiedeln/`](../../../client/games/besiedeln/) | `host.ts`, `player.ts`, `fixtures.ts` (TV preview) |

## The island

Hexes in axial coordinates (`q`, `r`), pointy side up. `generateIsland(seats, rng)` cuts the land
from a hexagon of `landRadius(seats)` (2 / 3 / 4 for ≤2 / ≤5 / more players): the outer ring sinks
now and then, bumps grow one ring further out, only the part connected to the middle stays. About
22 % rocks (rather in the middle), the rest half forest, half orchard. About 40 % of the water hexes
along the coast become fishing grounds. Start tiles are coastal (not rocks if possible), picked
greedily as far apart as possible, each with a fishing ground next to it. The map order is stable
(land, then fishing grounds, each sorted by position): tile indices are the ids everywhere.

Every tile gets a number (`n`): the start tiles one of `START_NUMBERS` (5, 6, 8, 9), the others
from shuffled copies of `NUMBER_POOL` (2–12 without 7). `rollChance(n)` is how many of the 36
rolls give `n`.

It lives in `shared/` (seeded with `seeded(n)`), so the preview fixtures can build islands too.

## Rounds

`IslandEngine.startRound(dice?)` draws a weather card (`WEATHER_DECK`, reshuffled when empty), lets the
storm drift to a neighbouring tile (twice with wind, two more steps on a 7) and rolls two dice
(`rollDice`, or given in tests). Buildings on tiles with the rolled sum produce: hut/jetty
`HUT_YIELD` (2), town `TOWN_YIELD` (3), +1 on the terrain the weather favours, nothing under the
storm. A seat that got nothing gets `CONSOLATION` (1) of a random tile of theirs (`Gain.consolation`).
The `harvest` event carries the dice; the TV and phones tumble them (`dice.ts`), then the tokens with
the sum flash and the yields rise from the tiles. The build phase accepts `build` (the server
works out hut, jetty or town from the tile), `trade` (3 : 1) and `done` in any order – first come,
first served. When every online player is done, the phase ends early (`skip()`); "Weiter" on the
host does the same.

Scores: `points` (tile levels) during the game, `finalScore` adds `BONUS_POINTS` for the seat(s)
with the most tiles.

## The canvas

`Island` renders at a low resolution (TV 384×288, phone 300×300) and is scaled up pixelated:

- **Rasterizing once:** every pixel is mapped to a hex (with a little value noise, so the coast and
  tile seams look natural), then two BFS distance fields (water → coast, land → coast) give the
  sand rim, the depth bands of the sea and the surf. The land is painted once into an `ImageData`.
- **Water** (12 fps): only the sea pixels are recomputed – depth level, short wavy crests, surf
  pulses along the coast, sparkles. Fishing grounds use a teal palette.
- **Objects** (every frame, sorted by y): pines and fruit trees with 4 lean frames chosen by a gust
  that rolls across the island; mountains and boulders; huts (smoking chimney, a villager walking
  around), towns (tower with a waving flag), jetties (planks from the shore, a bobbing boat).
- **Life:** gulls with shadows, dolphins jumping out of deep water with splashes, fish circling in
  the fishing grounds, the storm cloud with rain and lightning, rain/snow for the weather, harvest
  icons rising from the tiles, a drop-in with dust for new buildings (`built()`).

- **Tokens:** a parchment plate in the middle of every tile with the resource icon and the number
  (3×5 pixel digits, 6 and 8 red); buildings stand `LIFT` px above the centre.

Taps on the phone canvas map to the tile under the finger (`hexAt`). On the phone (`zoom: true`)
the canvas sits in a wrapper: pinch (pointer events, two fingers) or the wheel zooms 1–4× around
the fingers, one finger pans while zoomed, + − ⟲ buttons; a drag of more than 8 px is not a tap.
The wrapper captures the pointer, so the tap's click is listened for on the wrapper.

## AI moderator

`ctx.moderate` moments: `town` (a hut becomes a town) and `over` (the island is settled).

## Bots

`botbrain.ts`: builds what it can (town > hut > jetty), else trades its biggest surplus (keeps at
least one), else presses "Fertig".

## Tests

[`test/besiedeln.test.ts`](../../../test/besiedeln.test.ts) – island generation for every player
count, harvest/weather/storm, building rules, the merchant, random games, and a whole game over the
network.

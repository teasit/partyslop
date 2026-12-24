# Backdrops: pixel worlds seen from the side

Everything a side-view game (artillery, platformer, runner, volleyball …) needs around its
figures, and a moving background for any other screen. All of it is painted by code: no files to
load, the same on every screen, any size, another landscape with another `seed`.

| What                                                 | Where                                 | Pictures ([docs/dev/models](../../docs/dev/models/)) |
| ---------------------------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| 25 **backdrops** in parallax layers, with animations | `themes/*.ts`, `BACKDROPS`            | `backdrop-<theme>.webp`                              |
| 25 **grounds** with things buried in them            | `paintTerrain`, `TERRAINS`            | `terrain.webp`                                       |
| 8 **fluids** that move                               | `paintFluid`, `fluidStrip`, `FLUIDS`  | `fluids.webp`                                        |
| 12 **platform pieces** in 6 styles                   | `piece`, `pieceTiles`, `PIECES`       | `platforms.webp`                                     |
| snow, rain, bubbles, fireflies …                     | `motesAt` (part of a theme's `motes`) |                                                      |

The themes: `meadow` `alps` `canyon` `snowforest` `nightforest` `tropics` `reef` `volcano` `storm`
`cave` `aurora` (nature.ts; exported as `aurorawinter`) · `harbour` `city` `citynight` `ruins` `synthwave` `neonstreet`
`factory` (town.ts) · `nebula` `moon` `mars` `alien` (space.ts) · `castle` `graveyard` `candy`
(tale.ts). Each names the ground, the fluid and the platforms that go with it (`theme.terrain`,
`theme.fluid`, `theme.platforms`).

## A backdrop

```ts
import { Backdrop } from '/js/common/backdrop.js';
import { meadow } from '/shared/backdrops/themes/nature.js';

const back = await Backdrop.load(meadow, { w: 640, h: 360 }); // paints a layer at a time
back.wind = 1.5; // clouds and snow; negative: to the left
back.draw(ctx, { x: cameraX, t: seconds }); // every frame, first
```

- One art pixel is one unit of the canvas: use a canvas of 640 × 360 (or 480 × 270 …) and let CSS
  scale it with `image-rendering: pixelated`.
- Behind a menu or a quiz: the same with `x: seconds * 12`.
- `motes: false` and `back.drawMotes(ctx, …)` at the end puts the snow in front of the game.
- PixiJS stage: `new BackdropView(back)` from `/js/common/backdrop-pixi.js`, `update({ x, t })`.
- Import a theme from its file. `BACKDROPS` (all of them) is for galleries and random picks.
- **`Sky2D` or a backdrop?** `Sky2D` (`/js/common/sky.js`) is only a sky, with birds and clouds that
  follow the wind. To put land in front of it, draw it first and leave the backdrop's sky out:
  `skip: ['sky', 'clouds-far', 'clouds']`.

## Ground

```ts
import { paintTerrain } from '/shared/backdrops/terrain.js';
import { TERRAINS } from '/shared/backdrops/materials.js';
import { rasterCanvas } from '/js/common/raster-canvas.js';

const mask = new Uint8Array(w * h); // 1 = solid
const ground = paintTerrain(mask, w, h, TERRAINS.grass, seed);
const canvas = rasterCanvas(ground);

// a shot tore a hole into it: change the mask, then
paintTerrain(mask, w, h, TERRAINS.grass, seed, { out: ground, area: { x, y, w: 40, h: 40 } });
```

A pixel depends only on its place, the seed and the ground up to `REACH` px around it. So a crater
repainted alone fits into the picture, bones and pipes stay where they were, and a scrolling world can
be painted in pieces (`at`: where the mask lies in the world; give each piece `REACH` px more on every
side and cut them off). Little planets: `around: true` puts the grass all the way round.

## Fluids

`new FluidStrip(FLUIDS.sea, 60)` (`/js/common/backdrop.js`) draws a moving stretch of any width;
`paintFluid(mask, …, { frame })` fills any shape. A loop has `FLUID_FRAMES` pictures at `FLUID_FPS`.
`fluidLift(fluid, x, t)` says how high the wave is at x, for boats and ducks (t: part of the loop,
0 … 1).

## Platforms

```ts
import { piece, PIECES } from '/shared/backdrops/platforms.js'; // the server may use the boxes, too
import { pieceCanvas } from '/js/common/backdrop.js';

const p = piece('stone', 'ledge', { n: 6 }); // 6 tiles of 16 px; p.box: where one can stand
ctx.drawImage(pieceCanvas('stone', 'ledge', { n: 6 })[0], x, y);
```

`ledge` `block` `bridge` `ladder` `oneway` `mover` (4 frames, wheels turn) `spikes` `spring` (rest,
pressed, shot up) `door` (closed … open in 5) `pillar` `chain` `button` (up, pressed) in `wood` `stone`
`metal` `neon` `ice` `candy`. `PIECES[id].act` says what it does (solid, oneway, climb, hurt …),
`scale: 2` makes tiles of 32 px, `pieceTiles` cuts out first, middle and last tile for tile maps.

Figures and things on the ground: `modelSprite(model, { view: 'side' })`
([models](../models/README.md)).

## A new theme

A theme is a list of layers, far → near, each a small painter that puts parts together:
[`heaven.ts`](heaven.ts) (skies, sun, moon, planets, clouds), [`land.ts`](land.ts) (hills, mountains,
mesas, dunes, sea, caves), [`flora.ts`](flora.ts) (trees, cacti, corals, mushrooms) and
[`built.ts`](built.ts) (skylines, houses, castles, ships, factories).

```ts
export const heath: BackdropTheme = {
  id: 'heath',
  title: 'Heath',
  tags: ['nature', 'purple'],
  haze: 0xd8c8f0, // the sky's colour at the horizon
  terrain: 'grass',
  fluid: 'water',
  platforms: 'wood',
  layers: [
    …, // the sky and its clouds: see common.ts
    {
      id: 'hills',
      scroll: 0.3, // share of the camera's way: 0 sky … 1 ground
      fade: 0.4, // share of haze: far things are paler
      mist: [0.6, 0.9, 0.5], // and more of it at the foot
      paint(b, y) { … }, // y(0.6): 60 % down
    },
  ],
};
```

- Paint in plain colours: `fade` and `mist` make them distant. The brush wraps round at the edges, so
  anything painted over one comes in at the other. Use `b.wave`, `b.jag` and `b.along` for lines and
  places that join.
- Random numbers only from `b.r`. Moving things: `frames` and `b.frame`; blinking ones: `b.light`.
- Export it from a file in `themes/` and look at it: `node scripts/backdrop-sheet.ts heath`
  (→ `shots/backdrops/`), then `--docs` for the catalogue. A new ground is an entry in
  [`materials.ts`](materials.ts), a new find a few rows of letters in [`finds.ts`](finds.ts).
- `test/backdrops.test.ts` checks that it repeats without a seam and covers the view.

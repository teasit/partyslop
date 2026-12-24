# Pixels: floors, walls, effects and light for 2D games

The 2D half of the asset kit. The [models](../models/README.md) give the things that stand around
(baked with `view: 'field'`); this folder gives what they stand on and what happens there. All of it is
drawn by code into a [`Raster`](../raster.ts) – no files, no canvas needed, the same on the server, in
a script and on every screen. One pixel is one pixel of the avatars, a cell is 32 of them (`TILE`).

| File                       | What                                                                                  | Picture                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`level.ts`](level.ts)     | a whole level from rows of text: `buildLevel`, `readLevel` (no pictures), `drawLevel` | [arcade](../../docs/dev/models/level-arcade.webp), [beach](../../docs/dev/models/level-beach.webp), … `level-<theme>.webp` |
| [`themes.ts`](themes.ts)   | 12 themes: floors, walls, colours, decals, light, fitting models (`propsFor`)         |                                                                                                                            |
| [`samples.ts`](samples.ts) | one finished 20 × 12 level per theme, to look at or to start from                     |                                                                                                                            |
| [`tiles.ts`](tiles.ts)     | 22 floors: `paintGround`, `materialTile`, `edgeTile`                                  | [tiles](../../docs/dev/models/tiles.webp)                                                                                  |
| [`walls.ts`](walls.ts)     | 14 kinds of blocks: `wallPieces`, `wallShadows`, `wallTile`                           | [walls](../../docs/dev/models/walls.webp)                                                                                  |
| [`decals.ts`](decals.ts)   | 36 things painted on the floor, road markings too: `decal`, `scatter`                 | [decals](../../docs/dev/models/decals.webp)                                                                                |
| [`fx.ts`](fx.ts)           | 25 effects as frames: `effect`                                                        | [fx](../../docs/dev/models/fx.webp)                                                                                        |
| [`light.ts`](light.ts)     | glows, torches, night, vignette, fog, sun rays                                        | [light](../../docs/dev/models/light.webp)                                                                                  |
| [`pack.ts`](pack.ts)       | `packShelves`: many pictures on a few textures (`Atlas` of `/js/common/atlas.ts`)     |                                                                                                                            |
| [`paint.ts`](paint.ts)     | what they paint with: colour ramps, dithering, noise (`Field`)                        |                                                                                                                            |

## A level in five lines

```ts
import { FxPlayer, LevelView } from '/js/common/pixel-stage.js';

const rows = ['########', '#..,,..#', '#..~~..#', '#......#', '########'];
// in start() of a Stage2D (one unit = one pixel, scale the world container):
const level = new LevelView({ theme: 'castle', rows, seed: 3 });
world.addChild(level.floor, objects, level.light, fx); // fx = new FxPlayer()
objects.addChild(...level.walls); // objects.sortableChildren = true; figures: zIndex = their foot y
fx.play('explosion', x, y);
// in frame(dt): level.update(dt); fx.update(dt);   in destroy(): level.destroy(); fx.destroy();
```

`.` floor · `,` second floor · `:` way · `~` liquid · `#` wall · `=` cover. The server asks the same
rows with `readLevel(def).blocked(x, y)`. Decals (`decals: [{ id: 'rug', x: 4, y: 2.5 }]`) and lamps
count in cells; the theme's litter lies around by itself (`litter: 0` turns it off).

`level.light` is the light of the theme: its night and fog, the lamps of the level (they flicker) and
dark corners. Leave it out for light of your own: lay a `darkness` picture over the world (repainted in
every frame: `coarse: 4`, scaled up), and put `lightCanvas` sprites with the blend mode "add" on lamps.

**On a weak TV** every layer as big as the screen counts. Lamps with `steady: true` don't flicker: they are
painted into the night (`nightWithLamps`) and cost nothing per frame, so give it to all but a few.
Liquids are drawn only where they are (`liquidAreas`), walls as short runs from one texture. Put the
pictures of your things into one texture, too:

```ts
import { Atlas } from '/js/common/atlas.js';
const atlas = new Atlas(pics.map((p) => p.canvas)); // destroy() it with the stage
const sprite = new Sprite(atlas.of(pics[0].canvas));
```

## Single parts

```ts
// a floor of your own: any function from cell to material
const ground = paintGround(26, 14, (x, y) => (pond(x, y) ? 'water' : 'grass'), seed);
ground.lay(decal('scorch', { seed: 2 }), 200, 120);
const canvas = rasterCanvas(ground); // /js/common/raster-canvas.js

// tiles for a tile map or a TilingSprite
tileCanvas('metal', { variant: 3 });
tileCanvas('lava', { frame, size: 2 }); // moves: LIQUID_FRAMES frames, 6 per second
edgeCanvas(
  'grass',
  bitsAround(x, y, (i, j) => isGrass(i, j)),
  { on: 'sand' },
);
```

- **Prefer `paintGround` to tiles.** It paints the map in one go: no repetition, details differ from cell
  to cell, every pair of materials has its border. A repeated tile shows its 32 px rhythm.
- A material's place in `MATERIALS` is its height: at a border the later one lies on the earlier one, with
  its rim and its shadow. Borders run along the cells, so collisions by cell look right.
- `edgeTile` needs the tiles around: also call it with `self: false` for cells beside a material, its
  rounded inner corners reach into them.
- `neon: [a, b]` colours the neon grid, the arcade carpet, the lights of walls and hatches.
- Effects take a `color` (a pink shield, green splashes); those with a direction point to the right.

## Adding to it

One entry in `MATERIALS`, `WALLS`, `DECALS`, `EFFECTS` or `THEMES`: the sheets, the tests and the types
find it. A floor is a function of the pixel's place. For seamless tiles, use only noise of `Field` (with
cells of 4, 8, 16 or 32 / 3 px) and patterns that repeat after 32 px; `detail` draws the small things
of a cell, at least 1 px away from its rim. The style is that of the [models](../models/README.md#the-style):
colours from the palette, purple shadows (`SHADE`), few tones, light from the top left – and calm
floors: the figures must stand out.

```sh
node scripts/tile-sheet.ts                          # → shots/pixels/*.png, no browser needed
node scripts/tile-sheet.ts fx --only portal,fire    # a close look
node scripts/tile-sheet.ts levels --only castle     # a sample level, with the models of all packs
node scripts/tile-sheet.ts --docs                   # the catalogue in docs/dev/models/
node --test test/pixels.test.ts
```

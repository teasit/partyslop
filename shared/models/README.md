# Models: one source for 3D and pixel art

A **model** is a small function that draws a low-poly thing – a palm, a rocket, an arcade cabinet –
from code: no files to load, no licences, the same on every screen. Each model works in both worlds:

- **3D games** (PixiJS 3D): `ModelKit` puts it into a scene, whole sets as one or two draw calls.
- **2D games** (canvas, PixiJS): `modelSprite` bakes it into a crisp pixel sprite with the avatars'
  outline – slanted from above (Hordenalarm), from the side (Panzerschlacht), from the top, or as
  an icon.

**What is there?** The pictures in [`docs/dev/models/`](../../docs/dev/models/) show every pack.
The gallery `/preview.html?models=<pack>` shows them moving, with their sprites and the import line.
To search: `grep -rn "tags:.*pirate" shared/models/packs/`.

## Using models

```ts
// 3D
import { ModelKit } from '/js/common/3d/index.js';
import { palm, hut } from '/shared/models/packs/island.js';

const kit = new ModelKit(stage.view.root);
kit.scenery([
  { model: palm, x: 3, z: 2, seed: 4 },
  { model: hut, x: -4, z: 1, turn: 0.5 },
]);
const flagNode = kit.add(flag, { z: 5, tint: 0xff4f9a }); // flagNode.node: move it
stage.onFrame((dt) => kit.update(dt)); // parts that move (flags, rotors, lamps)

// 2D
import { modelSprite, modelFrames } from '/js/common/model-sprites.js';
const s = modelSprite(barrel, { view: 'field', scale: 24, variant: 1 });
ctx.drawImage(s.canvas, x - s.ax, y - s.ay); // (x, y): where it stands
```

- `seed`: another copy that differs a little · `tint`: the team or player colour · `variant`: another
  kind (crate: wood, steel, military, supply).
- `solid` is the room a model blocks (`{ r }` or `{ w, d }`, metres). This folder is shared code, so
  the server can use the same numbers for its collisions.
- Metres, y up, the ground at y = 0, the front looks to **+z**. A figure is 1.8 m tall.
- `scale` of a sprite is pixels per metre; 24 gives a 1.8 m figure the avatars' pixel size.
- Colours come out as written in `ModelKit`. Scenes made with `Geo.build()` look paler; use
  `new ModelKit(root, { pale: true })` to match them.
- Import a model from its pack, not from a list of all packs: only what a game uses is bundled.

## Making a model

A pack is one file, `packs/<pack>.ts`: `export const <name> = model('<id>', { … })` for every model
(`palm-tall` → `palmTall`) and `export const PACK: ModelPack = { … models: […], scenes: […] }`. There
is no list to register in. [`packs/basics.ts`](packs/basics.ts) is the example.

```ts
export const crate = model('crate', {
  tags: ['box', 'wood', 'cover'],
  solid: { w: 1, d: 1, h: 1 },
  build(s, { rnd, tint, variant }) {
    s.block(1, 1, 1, C.wood, { top: C.woodLight });
  },
  parts: [{ at: [0, 1, 0], motion: { kind: 'spin', speed: 2 }, build: (s) => s.ball(0.2, C.red) }],
});
```

`Sculpt` ([`sculpt.ts`](sculpt.ts)) has the shapes – `block`, `wedge`, `cyl`, `lathe`, `ball`,
`dome`, `torus`, `beam`, `pipe`, `extrude`, `disc`, `panel`, `pixels` (pixel art as a relief),
`label` (3 × 5 pixel text), `rock`, `crystal`, `sheet` (two-sided) – and the frames they stand in:
`at`, `turn`, `tilt`, `roll`, `scaled`, `mirror`, `ring`, `along`. `s.glow(() => …)` shines at night.

### The style

1. **Chunky and readable.** Big, slightly exaggerated shapes; the silhouette tells what it is, also
   at 24 px per metre. Nothing thinner than 5 cm, no tiny details.
2. **Colours from [`palette.ts`](palette.ts).** Dark parts are purple (`ink`, `dark`, `coal`), never
   black or grey. Two or three main colours and one accent per model.
3. **Two tones per surface**: `top` lighter than the sides, or `tone(c, 0.85)` for a second part. The
   light does the rest.
4. **Glow is for light**: lamps, neon, screens, lava, crystals, engines.
5. **Repeatable**: random numbers only from `rnd` / `range` / `pick`.
6. **Cheap**: aim for 50–400 triangles, up to 1500 for a landmark (tested: ≤ 2500).
7. **For everybody**: no blood, no real brands or trademarked characters.

No two faces in the same plane: they flicker in 3D. Leave 1–2 cm between a surface and what lies on it.

### Looking at it

```sh
node scripts/model-sheet.ts island                       # → shots/models/island.png, no browser needed
node scripts/model-sheet.ts island --only palm --turn 90 # closer, from another side
node scripts/model-sheet.ts island --scenes              # the pack's scenes
node scripts/model-sheet.ts island --docs                # the catalogue picture docs/dev/models/island.webp
node --test test/models.test.ts                          # names, budget, on the ground, repeatable
scripts/browser.sh --test test/browser-models.test.ts    # the gallery in a browser (Docker)
```

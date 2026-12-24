# Own shop items (`/content/shop/`)

Add your own pixel art to the accessory shop of every profile: PNG images with a transparent
background in one sub folder per slot of `/content/shop/`. The file name is the item name.

| Folder      | Slot                          | Max. size (art pixels) |
| ----------- | ----------------------------- | ---------------------- |
| `hut/`      | hat                           | 48×20                  |
| `frisur/`   | hair                          | 56×44                  |
| `brille/`   | glasses                       | 36×12                  |
| `kleidung/` | outfit (drawn over the torso) | 36×30                  |
| `hose/`     | pants                         | 36×16                  |
| `arme/`     | arms                          | 12×10                  |
| `umhang/`   | cape                          | 52×48                  |
| `schuhe/`   | boots                         | 18×12                  |

- Images are scaled down to pixel size on start. One image pixel is one art pixel of the 16-bit
  avatar (head 40×40, torso 24×28) – draw them that small for crisp results.
- **Player colour:** pixels in pure magenta are painted in the wearer's colour – `#ff00ff` the
  colour itself, `#800080` a darker and `#ff80ff` a lighter shade of it (any opacity). The lighter
  one is bare skin. The colours in `limb` (settings below) understand the same three.
- **18+ items:** put them into a sub folder `ab18/` of the slot (e.g. `/content/shop/kleidung/ab18/`).
  They are hidden in [SFW lobbies](../features.md#18-and-sfw-lobbies) and taken off there.
- **Boots** are drawn for the left foot (toe pointing left) and mirrored for the right one; the back
  picture shows the heel in the same columns.
- **Gloves** (`"attach": "hand"`) are drawn for a hanging arm, the cuff on top; raised arms turn them
  over.
- **Views:** avatars are seen from the front, from behind (the bowler in
  [Bowling](../games/bowling.md)), from the side (Golf, Horde, Snapshot) and from above (future
  top-down games). Put `<name>.back.png`, `<name>.side.png` (facing right) and `<name>.top.png`
  next to `<name>.png`. Without them the avatar makes one: from behind the mirrored front, from the
  side the left half of the front and the right half of the back picture put around the body (what
  is on the belly or the forehead is at the right edge then), from above a disc in the item's
  colours; glasses disappear from behind. Horns, ears, peaks and bellies need their own side
  picture. `"views": { "back": false }` hides an item in a view.
- **Animated items:** the frames side by side in one picture, `"frames"` and `"frameMs"` in the
  settings.
- **Patterns** (arms, pants): a `<name>.pattern.png` is tiled over the arms or trousers (tattoos,
  plaid). An arm skin may be just a pattern or colours, without a picture.
- Own items cost the price of their tier in gold – set in the admin panel (see
  [Features → Gold](../features.md#gold)) – unless their settings say otherwise.

## Settings: `<name>.json`

Next to `<name>.png` an optional `<name>.json` sets the name, the price and where the item sits.
Every key is optional; what is wrong is skipped (the server log says why).

```json
{
  "version": 2,
  "name": { "de": "Goldene Krone", "en": "Golden crown" },
  "tier": "epic",
  "offset": [0, 6]
}
```

| Key                 | For     | Meaning                                                                       |
| ------------------- | ------- | ----------------------------------------------------------------------------- |
| `version`           | all     | `2` – this format (without it: format 1, see below)                           |
| `name`              | all     | shop name – a text, or one per language (`de`, `en`, …)                       |
| `price`             | all     | gold (0 = free for everybody); default: the price of its tier (admin panel)   |
| `tier`              | all     | `rare`, `epic` or `legendary`: coloured border and the tier's price           |
| `unlock`            | all     | `"<game>:<achievement>"` – not for sale, the reward for that achievement      |
| `nsfw`              | all     | `true`: an 18+ item (like the `ab18/` folder)                                 |
| `gender`            | all     | `male` or `female`: ♂ or ♀ in the shop's filter; without: for everybody       |
| `order`             | all     | position in the shop (lower first; items without come last, by name)          |
| `frames`, `frameMs` | all     | animated: that many frames side by side, shown `frameMs` each                 |
| `bevel`             | all     | `true`: light top and dark bottom edges (the look of the built-in items)      |
| `views`             | all     | `{ "back": false, "side": false, "top": false }`: not visible in that view    |
| `attach`            | all     | where it sits: `head`, `face`, `chest`, `back`, `hip`, `upperArm`, `forearm`, |
|                     |         | `hand`, `grip` (held), `foot` – the slot's default fits most items            |
| `pivot`             | all     | the pixel of the picture that sits on that point, e.g. `[7, 9]` (the grip)    |
| `offset`            | all     | moves it, art pixels, `[x, y]` (y down) – e.g. a hat's rows over the head     |
| `viewOffset`        | all     | the same for one view only: `{ "side": [1, 0] }`                              |
| `fit`               | glasses | `"mouth"`: on a lined up selfie it follows the mouth (a moustache), not the   |
|                     |         | eyes                                                                          |
| `sides`             | arms    | `"one"`: on one arm only                                                      |
| `depth`, `rest`     | arms    | held things: `"front"` = drawn over the hand; `"high"` = the hand is raised   |
| `limb`              | arms,   | colours and shape of the limbs: `sleeve`, `hand`, `radius` (wider), `stretch` |
|                     | outfit  | (longer forearms), `muscle`; trousers: `legs`, `shorts`, `stripe`, `skin`     |
| `hidesArms`         | outfit  | the outfit draws the arms itself                                              |
| `wrap`              | outfit, | the picture is this many pixels wider than the body on each side              |
|                     | pants   |                                                                               |
| `skirt`             | outfit, | this many rows of the picture hang down over the legs (a dress: 28 + `skirt`  |
|                     | pants   | rows tall; own pictures may be that much taller than the slot's maximum)      |
| `patternBevel`      | arms,   | edges on the tiles of the pattern                                             |
|                     | pants   |                                                                               |

Slot defaults (see `SLOT_DEFAULTS` in [`shared/items.ts`](../../shared/items.ts)): hats sit on the
head 4 rows deep (`offset [0, 4]`), hair 12, glasses on the face at row 14, outfits on the chest,
trousers at the hip, capes on the back, boots on the feet, arm items on the forearms.

**Format 1** (no `"version"`, the keys `sink`, `y`, `dx`, `back`, `arms`, `legs`, `noArms`,
`pants`, `arm`) is still read and translated when the server starts. The built-in items were
rewritten once with `node scripts/items-v2.ts` (`--check` lists what it would change).

The server reads the files when it starts; phones and TVs pick up changed pictures and settings on
their next load (no stale cache).

## Starting from a built-in item

The built-in items are the same kind of files, shipped with the app in
[`content/shop/`](../../content/shop/) (`<id>.png`, `.back.png`, `.json`; same folders). Copy one to
`/content/shop/<folder>/`, give it a new name, edit it in any pixel editor (Aseprite, Piskel,
GIMP …) and restart. Built-in pictures are used as they are; own ones are trimmed and scaled down
to the slot's size.

The side and top pictures are made by `node scripts/item-views.ts` (`--force <id>` after changing a
front or back picture) with the same rules as for your own items
([`shared/avatar/views.ts`](../../shared/avatar/views.ts)); what these can't know is drawn by hand in
`scripts/shop-art/sides.ts`.

The items for women (`"order"` 2000 and up) and the funny ones for everybody (4000 and up,
`fun-*.ts`) are drawn in code: `scripts/shop-art/*.ts`, written by `node scripts/shop-art.ts`
(`node scripts/shop-art.ts hair-pixie` draws one of them again). A new item is one more entry in
these lists.

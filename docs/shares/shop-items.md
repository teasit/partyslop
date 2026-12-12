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
  colour itself, `#800080` a darker and `#ff80ff` a lighter shade of it (any opacity).
- **18+ items:** put them into a sub folder `ab18/` of the slot (e.g. `/content/shop/kleidung/ab18/`).
  They are hidden in [SFW lobbies](../features.md#18-and-sfw-lobbies) and taken off there.
- **Boots** are drawn for the left foot (toe pointing left) and mirrored for the right one.
- **Back sides:** avatars can be seen from behind (the bowler in [Bowling](../games/bowling.md)).
  Put a `<name>.back.png` next to `<name>.png` (seen from behind, left/right as on screen); without
  one the front is mirrored and glasses disappear (`"back": false` hides other items too).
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
  "name": { "de": "Goldene Krone", "en": "Golden crown" },
  "tier": "epic",
  "sink": 6
}
```

| Key                 | For                  | Meaning                                                                     |
| ------------------- | -------------------- | --------------------------------------------------------------------------- |
| `name`              | all                  | shop name – a text, or one per language (`de`, `en`, …)                     |
| `price`             | all                  | gold (0 = free for everybody); default: the price of its tier (admin panel) |
| `tier`              | all                  | `rare`, `epic` or `legendary`: coloured border and the tier's price         |
| `unlock`            | all                  | `"<game>:<achievement>"` – not for sale, the reward for that achievement    |
| `nsfw`              | all                  | `true`: an 18+ item (like the `ab18/` folder)                               |
| `order`             | all                  | position in the shop (lower first; items without come last, by name)        |
| `frames`, `frameMs` | all                  | animated: that many frames side by side, shown `frameMs` each               |
| `bevel`             | all                  | `true`: light top and dark bottom edges (the look of the built-in items)    |
| `back`              | all                  | `false`: not visible from behind                                            |
| `sink`              | hat, hair            | rows that overlap the head (default 4 / 12; negative: floats above it)      |
| `y`                 | glasses, cape, pants | top row relative to the head (glasses) or the torso (default 14 / −2 / 20)  |
| `dx`                | boots                | moves the left boot sideways (the toe sticks out)                           |
| `arms`, `legs`      | outfit               | colour of sleeves / trousers, e.g. `"#223344"`                              |
| `noArms`, `wrap`    | outfit               | the outfit draws the arms itself and is `wrap` pixels wider on each side    |
| `pants`             | pants                | `{ "legs": "#3a5aa8", "shorts": 9, "stripe": "#fff", "skin": "#f2c79b" }`   |
| `arm`               | arms                 | `{ "place": "wrist" \| "hand" \| "upper" \| "gadget", "grip": [7, 9], … }`  |
| `patternBevel`      | arms, pants          | edges on the tiles of the pattern                                           |

`arm` in detail (see `ArmSpec` in [`shared/items.ts`](../../shared/items.ts)): `place` – at the
wrists, over the hands (gloves), on the upper arms, or held in one hand (`gadget`, `grip` = the
pixel in the middle of the hand, `over` = drawn over the hand, `hold: "high"` = raised); `sides:
"one"` – one hand only; `sleeve` / `hand` – colours; `puff` – wider arms; `stretch` – longer
forearms; `muscle` – muscle arms of that size.

The server reads the files when it starts; phones and TVs pick up changed pictures and settings on
their next load (no stale cache).

## Starting from a built-in item

The built-in items are the same kind of files, shipped with the app in
[`content/shop/`](../../content/shop/) (`<id>.png`, `.back.png`, `.json`; same folders). Copy one to
`/content/shop/<folder>/`, give it a new name, edit it in any pixel editor (Aseprite, Piskel,
GIMP …) and restart. Built-in pictures are used as they are; own ones are trimmed and scaled down
to the slot's size.

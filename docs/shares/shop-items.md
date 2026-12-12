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
- **18+ items:** put them into a sub folder `ab18/` of the slot (e.g. `/content/shop/kleidung/ab18/`).
  They are hidden in [SFW lobbies](../features.md#18-and-sfw-lobbies) and taken off there.
- **Boots** are drawn for the left foot (toe pointing left) and mirrored for the right one.
- **Back sides:** avatars can be seen from behind (the bowler in [Bowling](../games/bowling.md)).
  Put a `<name>.back.png` next to `<name>.png` (seen from behind, left/right as on screen); without
  one the front is mirrored and glasses disappear.
- Own items cost the normal item price in gold (see [Features → Gold](../features.md#gold)),
  unless their settings say otherwise.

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

| Key              | For                  | Meaning                                                                        |
| ---------------- | -------------------- | ------------------------------------------------------------------------------ |
| `name`           | all                  | shop name – a text, or one per language (`de`, `en`, …)                        |
| `price`          | all                  | gold (0 = free for everybody); default: the normal item price                  |
| `tier`           | all                  | `rare`, `epic` or `legendary`: coloured border, priced like the built-in tiers |
| `unlock`         | all                  | `"<game>:<achievement>"` – not for sale, the reward for that achievement       |
| `nsfw`           | all                  | `true`: an 18+ item (like the `ab18/` folder)                                  |
| `sink`           | hat, hair            | rows that overlap the head (default 4 / 12; negative: floats above it)         |
| `y`              | glasses, cape, pants | top row relative to the head (glasses) or the torso (default 14 / −2 / 20)     |
| `dx`             | boots                | moves the left boot sideways (the toe sticks out)                              |
| `arms`, `legs`   | outfit               | colour of sleeves / trousers, e.g. `"#223344"`                                 |
| `noArms`, `wrap` | outfit               | the outfit draws the arms itself and is `wrap` pixels wider on each side       |

The server reads the files when it starts; phones and TVs pick up changed pictures and settings on
their next load (no stale cache).

## Starting from a built-in item

Built-in items are pixel art in code ([`shared/items.ts`](../../shared/items.ts)). To change one or
to start from one, export it as files:

```sh
node scripts/export-items.ts hat-propeller        # one item (or a slot: hat, cape, …)
node scripts/export-items.ts --out my-items       # every hat, hair, glasses, cape, boots, outfit
```

This writes `item-templates/<folder>/<id>.png` (+ `.back.png`, + `.json`). Copy the files to
`/content/shop/<folder>/`, give them a new name, edit them in any pixel editor (Aseprite, Piskel,
GIMP …) and restart. Outfits are exported for the normal body build; animated items as their first
frame.

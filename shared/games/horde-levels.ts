/**
 * How the furnished maps of Hordenalarm (./horde-maps.ts) look: the theme of the pixel kit
 * (../pixels/), the small things nobody bumps into, what is painted on the floor, the lamps, and
 * what the holes look like that zombies come out of. Only the TV loads this.
 */
import { C } from '../models/palette.ts';
import type { DecalId } from '../pixels/decals.ts';
import type { FxId } from '../pixels/fx.ts';
import type { LevelDef, PlacedDecal } from '../pixels/level.ts';
import type { Lamp } from '../pixels/light.ts';
import type { ThemeId } from '../pixels/themes.ts';
import { FURNISHED, type HordeThing } from './horde-maps.ts';
import type { FurnishedId } from './horde.ts';

/** A small thing: a model whose foot point is at (x, y), in tiles. Nobody bumps into it. */
export type HordeDeco = Omit<HordeThing, 'w' | 'h'>;

/** the packs of shared/models/packs/ these maps use */
export type HordePack =
  'basics' | 'battlefield' | 'city' | 'nature' | 'pickups' | 'retro' | 'seasons' | 'space';

export interface HordeLook {
  /** where its models are (the TV loads only these) */
  packs: HordePack[];
  theme: ThemeId;
  seed: number;
  /** so many decals of the theme lie around (default: one per 14 free tiles) */
  litter?: number;
  /** darker walls, where they look too much like the floor */
  walls?: number;
  /** what a hole is: something painted on the floor, or a model */
  hole: { decal: DecalId; size?: number } | { model: string };
  /** the effect when somebody comes out of a hole */
  rise: FxId;
  /** hazard stripes on the gates at the border */
  stripes: boolean;
  deco: HordeDeco[];
  decals: PlacedDecal[];
  lamps: Lamp[];
}

const QUARTER = Math.PI / 2;
const deco = (
  model: string,
  x: number,
  y: number,
  look: Partial<Omit<HordeDeco, 'model' | 'x' | 'y'>> = {},
): HordeDeco => ({ model, x, y, ...look });
/** the same thing at several places */
const each = (model: string, at: [number, number][], look: Partial<HordeDeco> = {}) =>
  at.map(([x, y]) => deco(model, x, y, look));
const paint = (id: DecalId, x: number, y: number, o: Partial<PlacedDecal> = {}): PlacedDecal => ({
  id,
  x,
  y,
  ...o,
});
const row = (n: number, make: (i: number) => PlacedDecal) =>
  Array.from({ length: n }, (_, i) => make(i));
const lamp = (x: number, y: number, r: number, color: number, power = 1): Lamp => ({
  x,
  y,
  r,
  color,
  power,
  // only flames flicker: every other lamp is one more picture to draw
  steady: true,
});

/** Models that shine: how far above their foot point (tiles), how far and how bright. */
const SHINES: Record<
  string,
  { up: number; r: number; color?: number; power?: number; flickers?: boolean }
> = {
  'street-lamp': { up: 1.2, r: 4.2 },
  lantern: { up: 0.9, r: 3.8 },
  'fire-barrel': { up: 0.6, r: 3.2, color: 0xff9a40, flickers: true },
  'work-light': { up: 0.7, r: 4.4, color: 0xfff0c0 },
  'space-lamp': { up: 0.8, r: 4 },
  'snack-machine': { up: 0.6, r: 1.8, power: 0.6 },
  'phone-booth': { up: 0.8, r: 2, power: 0.6 },
  'slime-tank': { up: 0.8, r: 2.6, color: 0x7dff9a, power: 0.8 },
  'plasma-generator': { up: 0.6, r: 3.6, color: C.cyan },
  'holo-table': { up: 0.8, r: 2.8, color: C.cyan, power: 0.8 },
  pumpkin: { up: 0.2, r: 1.8, color: 0xffa040, power: 0.8, flickers: true },
  'arcade-cabinet': { up: 0.6, r: 1.8, color: C.pink, power: 0.5 },
};

export const LOOKS: Record<FurnishedId, HordeLook> = {
  strasse: {
    packs: ['basics', 'city'],
    theme: 'street',
    seed: 21,
    walls: 0x9080b0,
    hole: { decal: 'manhole' },
    rise: 'smoke',
    stripes: true,
    deco: [
      ...each('street-lamp', [
        [18.4, 9.6],
        [25.6, 9.6],
        [18.4, 17],
        [25.6, 19.4],
        [7.5, 9.6],
        [34.5, 9.6],
        [8.5, 17],
        [37.5, 17],
        [27.4, 7.4],
        [10.6, 21.6],
        [2.4, 2.4],
      ]),
      deco('traffic-light', 18.6, 16.6),
      deco('traffic-light', 25.4, 9.8, { turn: Math.PI }),
      ...each('hydrant', [
        [13.4, 9.5],
        [31.4, 17.6],
      ]),
      deco('mailbox', 11.4, 9.4),
      deco('news-box', 33.6, 18.6),
      ...each('road-cone', [
        [15.6, 11.8],
        [18.5, 13.4],
        [25.6, 14.6],
        [28.4, 11.4],
      ]),
      ...each('trash-can', [
        [27.5, 9.4],
        [10.6, 17.4],
      ]),
      ...each('parking-meter', [
        [29.5, 8.6],
        [33.5, 8.6],
        [38.5, 8.6],
      ]),
    ],
    decals: [
      ...[2, 4, 6, 15, 17, 26, 28, 30, 32, 34, 36, 38, 40, 42].map((x) =>
        paint('roadDash', x, 13, { turn: 1 }),
      ),
      ...[2, 4, 6, 8, 18, 22, 24].map((y) => paint('roadDash', 22, y)),
      ...[10.5, 11.5, 12.5, 13.5, 14.5, 15.5].flatMap((y) => [
        paint('roadZebra', 18.1, y),
        paint('roadZebra', 25.9, y),
      ]),
      ...[28, 30, 32, 34, 36, 38, 40].map((x) => paint('roadPark', x + 0.5, 3.4)),
      paint('skid', 14, 13.6, { size: 90 }),
      paint('skid', 22.6, 8, { size: 70, turn: 1 }),
      paint('oil', 30.4, 6.6, { size: 44 }),
      paint('oil', 32.4, 12.6, { size: 50, seed: 3 }),
      paint('puddle', 4.6, 12.4, { size: 56, seed: 2 }),
      paint('puddle', 39.6, 14.4, { size: 48, seed: 5 }),
      paint('puddle', 8.6, 8, { size: 40, seed: 4 }),
      paint('hopscotch', 14.5, 18.9),
      paint('scorch', 24, 11.4, { size: 80 }),
      paint('grate', 25.5, 16.2),
      paint('grate', 18.5, 9.3),
    ],
    lamps: [
      { ...lamp(28.2, 14.4, 5.5, 0xfff0b8, 0.9), turn: Math.PI, spread: 0.8 },
      lamp(14.5, 20.6, 3, C.cyan, 0.5),
      lamp(15.5, 4.4, 2.6, C.pink, 0.7),
      lamp(6, 23.4, 2.6, C.teal, 0.6),
    ],
  },
  friedhof: {
    packs: ['basics', 'city', 'nature', 'seasons'],
    theme: 'graveyard',
    seed: 5,
    hole: { model: 'open-grave' },
    rise: 'dust',
    stripes: false,
    deco: [
      ...each('lantern', [
        [17.4, 11.8],
        [26.6, 11.8],
        [17.4, 14.7],
        [26.6, 14.8],
        [10.5, 11.8],
        [33.5, 11.8],
        [10.5, 14.7],
        [31.5, 14.8],
        [20.4, 2.6],
        [23.6, 23.6],
        [12.4, 7.6],
        [36.4, 18.8],
      ]),
      deco('pumpkin', 24.6, 11.6),
      deco('pumpkin', 7.6, 14.8, { variant: 1 }),
      deco('pumpkin', 30.4, 8.8, { variant: 2 }),
      deco('pumpkin', 18.6, 20.6),
      ...each('zombie-hand', [
        [8.6, 5.8],
        [35.6, 20.2],
        [28.6, 14.8],
      ]),
      ...each('zombie-hand', [[15.6, 18.6]], { variant: 1 }),
      deco('signpost', 23.7, 5.7, { variant: 2 }),
    ],
    decals: [
      paint('chalkCircle', 22, 13, { size: 120, color: 0x7dffb0 }),
      paint('bones', 18, 11),
      paint('bones', 27.6, 19.8, { seed: 3 }),
      paint('bones', 40.6, 11),
      paint('leaves', 14, 17, { size: 60 }),
      paint('leaves', 37, 6, { size: 60, seed: 4 }),
      paint('footprints', 24.6, 15.6, { turn: 1 }),
      paint('footprints', 25.6, 15.6, { turn: 1 }),
    ],
    lamps: [
      lamp(17, 9.4, 3.6, 0x7dff9a, 0.7),
      lamp(28, 22.4, 4.2, 0x7dff9a, 0.7),
      lamp(39.5, 9, 3, 0x7dff9a, 0.6),
      lamp(33.5, 7.4, 3, C.violet, 0.8),
      lamp(27.5, 6.8, 2, 0x7dffb0, 0.6),
      lamp(39.5, 17.8, 2, 0x7dffb0, 0.6),
      lamp(4.5, 17.8, 2, 0x7dffb0, 0.6),
    ],
  },
  kaufhaus: {
    packs: ['basics', 'city', 'pickups', 'retro'],
    theme: 'mall',
    seed: 9,
    litter: 26,
    hole: { decal: 'stairs' },
    rise: 'dust',
    stripes: true,
    deco: [
      ...each('trash-can', [
        [14.6, 8.6],
        [29.4, 8.6],
        [14.6, 17.6],
        [29.4, 17.6],
      ]),
      deco('balloon', 11.6, 10.8, { variant: 1 }),
      deco('balloon', 5.4, 20.6),
      deco('balloon', 38.6, 21.6, { variant: 2 }),
      deco('gift', 36.5, 22.6),
      deco('gift', 37.5, 23.2, { variant: 1 }),
      deco('gift', 34.6, 21.4, { variant: 2 }),
      deco('disco-ball', 10, 3.8),
      ...each(
        'arcade-stool',
        [
          [1.5, 2.8],
          [3.5, 2.8],
          [4.5, 2.8],
        ],
        { tint: C.pink },
      ),
      ...each('neon-palm', [
        [18.4, 10.6],
        [25.6, 10.6],
        [18.4, 15.6],
        [25.6, 15.6],
      ]),
    ],
    decals: [
      paint('rug', 7, 9.4, { size: 80 }),
      paint('rug', 37, 9.4, { size: 80, color: C.teal }),
      paint('rug', 7, 17, { size: 80, color: C.orange }),
      paint('rug', 37, 17, { size: 80, color: C.violet }),
      paint('confetti', 10, 5.6, { size: 70 }),
      paint('papers', 33.6, 13, { size: 50 }),
      paint('papers', 12.6, 14.6, { size: 50, seed: 3 }),
      paint('puddle', 25.6, 13, { size: 40 }),
      paint('arrow', 22, 2.2),
      paint('arrow', 22, 23.8, { turn: 2 }),
    ],
    lamps: [
      lamp(22, 13, 5, C.cyan, 0.5),
      lamp(10, 5, 3.4, C.pink, 0.9),
      lamp(3.5, 2, 3.4, C.violet, 0.8),
    ],
  },
  kanal: {
    packs: ['basics', 'battlefield', 'city'],
    theme: 'sewer',
    seed: 13,
    hole: { decal: 'grate' },
    rise: 'bubbles',
    stripes: true,
    deco: [
      ...each('lantern', [
        [19.6, 7.6],
        [24.4, 7.6],
        [19.6, 16.6],
        [24.4, 16.6],
        [13.6, 11.7],
        [16.5, 14.8],
        [5.6, 7.6],
        [9.4, 10.8],
        [36.5, 10.8],
        [2.6, 16.6],
        [34.6, 19.8],
        [30.6, 3.8],
        [33.5, 3.8],
      ]),
      ...each('slime-puddle', [
        [27.5, 6.8],
        [12.5, 15.4],
      ]),
    ],
    decals: [
      paint('hazardZone', 28, 13, { size: 110 }),
      paint('hazardZone', 38.5, 4, { size: 80 }),
      paint('slime', 22.8, 5, { size: 40 }),
      paint('slime', 33, 21, { size: 50, seed: 3 }),
      paint('puddle', 21, 15.4, { size: 46 }),
      paint('puddle', 5.6, 20.4, { size: 46, seed: 3 }),
      paint('bones', 41.4, 12.6),
      paint('paws', 21.5, 20.5),
      paint('paws', 21.5, 21.5),
    ],
    lamps: [
      ...[4, 13, 28, 35, 42].map((x) => lamp(x, 9, 3.6, 0x8aff5a, 0.7)),
      ...[8, 13, 27, 32, 41].map((x) => lamp(x, 18, 3.6, 0x8aff5a, 0.7)),
      lamp(15, 11, 3, 0x8aff5a, 0.6),
      lamp(15, 15.4, 3, 0x8aff5a, 0.6),
      lamp(32, 2.4, 3.2, 0x8aff5a, 0.6),
      lamp(12, 22, 3.6, 0xffb060, 0.7),
      lamp(38.4, 4, 3.4, 0xffb060, 0.8),
    ],
  },
  station: {
    packs: ['basics', 'city', 'retro', 'space'],
    theme: 'station',
    seed: 8,
    litter: 40,
    hole: { model: 'teleporter' },
    rise: 'teleport',
    stripes: true,
    deco: [
      ...each('space-lamp', [
        [20.4, 9.6],
        [23.6, 9.6],
        [20.4, 16.6],
        [23.6, 16.6],
        [14.6, 11.8],
        [29.4, 11.8],
        [14.6, 14.8],
        [29.4, 14.8],
        [4.5, 9.6],
        [38.6, 9.6],
        [4.5, 16.6],
        [38.6, 16.6],
        [34.5, 19.4],
        [11.5, 21.6],
        [2.5, 6.6],
        [20.4, 2.6],
        [23.6, 23.6],
      ]),
      ...each('warning-beacon', [
        [33.5, 5.4],
        [39.5, 5.4],
      ]),
      ...each('service-droid', [
        [16.5, 13.8],
        [6.6, 5.8],
      ]),
      deco('service-droid', 38.8, 21.4, { variant: 1 }),
    ],
    decals: [
      paint('hazardZone', 36, 21.5, { size: 150 }),
      paint('glowRing', 22, 13, { size: 110, color: C.cyan }),
      paint('cable', 5.5, 2.5, { turn: 1 }),
      paint('cable', 6.5, 2.5, { turn: 1 }),
      paint('cable', 7.5, 2.5, { turn: 1 }),
      paint('cable', 8.5, 2.5, { turn: 1 }),
      paint('scorch', 26, 5, { size: 60 }),
      paint('scorch', 13, 11, { size: 50, seed: 3 }),
      paint('papers', 5, 6, { size: 50 }),
      paint('arrow', 6.5, 10, { color: C.yellow }),
      paint('arrow', 36.5, 10, { color: C.yellow }),
    ],
    lamps: [
      lamp(36.5, 3.5, 4, 0x7dff9a, 0.8),
      lamp(17.5, 5, 3, 0x7dff9a, 0.7),
      lamp(26.5, 21, 3, 0x7dff9a, 0.7),
      lamp(22, 13, 4.5, C.cyan, 0.7),
      lamp(33.5, 5, 2.4, C.orange, 0.8),
      lamp(39.5, 5, 2.4, C.orange, 0.8),
      lamp(32, 1.8, 2.4, C.cyan, 0.7),
    ],
  },
};

/** The foot point of a thing: the middle of its tiles. */
export const footOf = (t: HordeThing) => ({ x: t.x + t.w / 2, y: t.y + t.h / 2 });

/** The level for the pixel kit: `buildLevel` (./pixels) and `LevelView` paint it. */
export function levelOf(id: FurnishedId, lampColor: number): LevelDef {
  const { theme, seed, litter, decals, lamps, deco: small } = LOOKS[id];
  const { rows, things } = FURNISHED[id];
  const shine = (model: string, x: number, y: number): Lamp[] => {
    const s = SHINES[model];
    if (!s) return [];
    return [{ ...lamp(x, y - s.up, s.r, s.color ?? lampColor, s.power), steady: !s.flickers }];
  };
  return {
    theme,
    seed,
    litter,
    decals,
    // the gates and spawns take the floor beside them
    rows: rows.map((r) => r.replaceAll('o', '=')),
    lamps: [
      ...lamps,
      ...small.flatMap((d) => shine(d.model, d.x, d.y)),
      ...things.flatMap((t) => shine(t.model, footOf(t).x, footOf(t).y)),
    ],
  };
}

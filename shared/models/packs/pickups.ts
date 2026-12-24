/**
 * Pickups & items: what a player collects, holds or throws. Small things, made bigger than they are
 * (0.4–0.9 m), so that they read as an icon of 16 px and from across the room.
 *
 * - **To collect** (coins, gems, hearts, power-ups, keys): they float and turn by themselves. Any
 *   other model does so with `pickup(sword)` (../parts/pickup.ts).
 * - **To hold** (tools, weapons): the grip is at the origin and they point to +x, as in a side view.
 *   `turn: -angle` aims them (`angle` as in Math.atan2 on the screen), `turn: -Math.PI / 2` lets them
 *   point to +z, where a figure looks.
 * - **To lie around** (food, gifts, ammo): they stand on the ground.
 *
 * As a HUD icon: `modelSprite(coin, { view: 'icon', scale: 24 })`; flat things look straight at the
 * viewer with `turn: 0.6`. A symbol of your own on the common token: `powerUp` (../parts/pickup.ts).
 */
import { textRows } from '../font.ts';
import {
  model,
  type Model,
  type ModelPack,
  type ModelPart,
  type Placed,
  type SceneDef,
} from '../model.ts';
import { C } from '../palette.ts';
import { alongX, alongZ, both, hover, plump, powerUp, star, xy } from '../parts/pickup.ts';
import { mixColor, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { barrel, chest, crate, lantern } from './basics.ts';

// --- helpers ---------------------------------------------------------------------------------

/** things with a handle are held up at a slant, like the items of a role-playing game */
const held = (s: Sculpt, fn: () => void) => s.roll(-Math.PI / 4, fn);

/** gold, silver, bronze: light, middle, dark */
const METALS = [
  [0xffe88a, C.yellow, C.gold],
  [C.white, C.silver, C.stone],
  [0xf5b27c, 0xd0803f, 0x99522a],
] as const;

const HEART = both([0, -0.34, 0.2, -0.16, 0.34, 0.03, 0.36, 0.17, 0.28, 0.29, 0.14, 0.3, 0, 0.19]);
const heartOf = (k: number) => HEART.map(([x, y]): V2 => [x * k, y * k]);

/** a stone cut into rows of facets, light and dark in turns */
function facets(s: Sculpt, line: V2[], c: Color, sides: number) {
  const p = (i: number, k: number): V3 => {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    return [Math.sin(a) * line[k][0], line[k][1], Math.cos(a) * line[k][0]];
  };
  const end = line.length - 1;
  for (let i = 0; i < sides; i++)
    for (let k = 0; k < end; k++) {
      const pts = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
      if (line[k + 1][0] < 0.001) pts.length = 3;
      else if (line[k][0] < 0.001) pts.splice(1, 1);
      s.poly(pts, tone(c, (i + k) % 2 ? 0.86 : 1.12));
    }
  const ring = (k: number) => Array.from({ length: sides }, (_, i) => p(i, k));
  if (line[end][0] > 0.001) s.poly(ring(end), mixColor(c, C.white, 0.45));
  if (line[0][0] > 0.001) s.poly(ring(0).reverse(), tone(c, 0.7));
}

/** a bar with sloping sides: w0 × d0 at the bottom, w1 × d1 at the top */
function ingot(s: Sculpt, [w0, d0]: V2, [w1, d1]: V2, h: number, c: Color, top: Color) {
  const p = (w: number, d: number, y: number): V3[] => [
    [-w / 2, y, d / 2],
    [w / 2, y, d / 2],
    [w / 2, y, -d / 2],
    [-w / 2, y, -d / 2],
  ];
  const [a, b] = [p(w0, d0, 0), p(w1, d1, h)];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    s.poly([a[i], a[n], b[n], b[i]], tone(c, [1, 0.85, 0.9, 0.8][i]));
  }
  s.poly(b, tone(top, 1));
  s.poly([...a].reverse(), tone(c, 0.6));
}

/** a flat ring that looks to +z: gears, wrenches, key bows */
const washer = (s: Sculpt, r: number, R: number, d: number, c: Color, sides = 12) =>
  alongZ(s, () =>
    s.lathe(
      xy([r, d / 2, r, -d / 2, R, -d / 2, R, d / 2, r, d / 2]),
      [tone(c, 0.7), tone(c, 0.95), tone(c, 0.85), c],
      { sides, cap: false, base: false },
    ),
  );

/** a hoop around something round: a band, a stripe */
const band = (s: Sculpt, r: number, y0: number, y1: number, c: Color, sides: number, out = 0.012) =>
  s.lathe(xy([r, y0, r + out, y0, r + out, y1, r, y1]), c, { sides, cap: false, base: false });

/** the shine on hearts, bombs and balloons: two pixels of light */
const shine = (s: Sculpt, x: number, y: number, z: number, k = 1) => {
  s.block(0.09 * k, 0.09 * k, 0.03, C.white, { x, y, z });
  s.block(0.06 * k, 0.06 * k, 0.03, C.white, { x: x - 0.03 * k, y: y - 0.08 * k, z });
};

/** a wick */
const fuse = (s: Sculpt, pts: V3[]) => s.pipe(pts, 0.03, C.bone, { sides: 5 });
/** the spark at its end */
const spark = (at: V3): ModelPart => ({
  at,
  motion: [
    { kind: 'pulse', amount: 0.3, period: 0.35 },
    { kind: 'spin', axis: 'z', speed: 5 },
  ],
  build(s) {
    s.glow(() => {
      s.extrude(star(6, 0.14, 0.065), 0.04, C.orange);
      s.extrude(star(4, 0.09, 0.045), 0.09, 0xffe88a);
    });
  },
});

// --- money and treasure ----------------------------------------------------------------------

export const coin = model('coin', {
  tags: ['money', 'gold', 'silver', 'bronze', 'score', 'loot'],
  variants: 3,
  free: true,
  build() {},
  parts: hover(
    (s, { variant }) => {
      const [light, mid, dark] = METALS[variant];
      alongZ(s, () =>
        s.lathe(
          xy([
            0, -0.03, 0.25, -0.03, 0.25, -0.08, 0.31, -0.08, 0.35, -0.04, 0.35, 0.04, 0.31, 0.08,
            0.25, 0.08, 0.25, 0.03, 0, 0.03,
          ]),
          [dark, dark, light, mid, dark, mid, light, dark, dark],
          { sides: 12 },
        ),
      );
      s.extrude(star(5, 0.21, 0.1), 0.14, light, { side: mid, back: light });
    },
    { y: 0.5, lean: 0.25, spin: 2.4 },
  ),
});

export const coinStack = model('coin-stack', {
  tags: ['money', 'gold', 'loot', 'price', 'shop'],
  variants: 3,
  build(s, { variant, rnd }) {
    const [light, mid, dark] = METALS[variant];
    const stack = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++)
        s.at(x + (rnd() - 0.5) * 0.04, i * 0.085, z + (rnd() - 0.5) * 0.04, () =>
          s.lathe(
            xy([0.19, 0, 0.21, 0.025, 0.21, 0.06, 0.19, 0.085]),
            [dark, i % 2 ? mid : dark, mid],
            { sides: 10, cap: light },
          ),
        );
    };
    stack(-0.12, -0.12, 6);
    stack(0.3, -0.02, 4);
    stack(-0.02, 0.29, 2);
  },
});

export const gem = model('gem', {
  tags: ['jewel', 'treasure', 'ruby', 'emerald', 'sapphire', 'amethyst', 'topaz', 'loot'],
  variants: 5,
  free: true,
  build() {},
  // each colour has a cut of its own: they are told apart without the colour, too
  parts: hover(
    (s, { variant }) => {
      const [c, sides, line] = (
        [
          [C.red, 8, [0, -0.32, 0.34, 0.04, 0.34, 0.1, 0.2, 0.24]],
          [C.green, 6, [0.13, -0.36, 0.26, -0.22, 0.26, 0.22, 0.13, 0.36]],
          [C.blue, 6, [0, -0.4, 0.3, 0, 0, 0.4]],
          [C.violet, 5, [0.12, -0.36, 0.22, 0.12, 0, 0.42]],
          [C.orange, 10, [0.16, -0.22, 0.34, -0.07, 0.34, 0.07, 0.16, 0.22]],
        ] as const
      )[variant];
      facets(s, xy(line), c, sides);
    },
    { y: 0.52, spin: 1.4 },
  ),
});

export const goldBar = model('gold-bar', {
  tags: ['gold', 'treasure', 'bank', 'loot'],
  // one, or a pile of three
  variants: 2,
  build(s, { variant }) {
    const bar = () => {
      ingot(s, [0.72, 0.36], [0.58, 0.22], 0.24, C.yellow, 0xffe88a);
      s.block(0.34, 0.014, 0.09, C.gold, { y: 0.24 });
    };
    if (!variant) return bar();
    for (const z of [-0.2, 0.2]) s.at(0, 0, z, bar);
    s.at(0, 0.255, 0, bar);
  },
});

export const moneyBag = model('money-bag', {
  tags: ['money', 'loot', 'bank', 'robber'],
  build(s) {
    s.lathe(
      xy([0.22, 0, 0.35, 0.1, 0.37, 0.26, 0.26, 0.44, 0.11, 0.54]),
      [C.woodLight, C.straw, C.straw, C.woodLight],
      { sides: 9, cap: false },
    );
    s.lathe(xy([0.11, 0.52, 0.2, 0.7, 0.13, 0.67]), [C.straw, C.woodLight], {
      sides: 9,
      base: false,
      cap: C.woodDark,
    });
    s.torus(0.12, 0.045, C.red, { sides: 9, tube: 5, y: 0.54 });
    s.put({ y: 0.25, z: 0.33, tilt: -0.12 }, () => {
      alongZ(s, () => s.cyl(0.2, 0.05, C.gold, { sides: 10, cap: C.yellow }));
      s.at(0, -0.14, 0.052, () =>
        s.pixels(['..#..', '.####', '##...', '.###.', '...##', '####.', '..#..'], 0.04, {
          '#': C.woodDark,
        }),
      );
    });
  },
});

export const cash = model('cash', {
  tags: ['money', 'notes', 'loot', 'bank'],
  build(s) {
    const c = 0x4fa35a;
    for (let i = 0; i < 3; i++)
      s.put({ y: i * 0.125, turn: [0.08, -0.1, 0.05][i] }, () => {
        s.block(0.7, 0.12, 0.38, tone(c, 0.8), { top: tone(c, 1.15) });
        s.block(0.17, 0.132, 0.4, C.bone, { y: -0.002, top: C.white });
        if (i < 2) return;
        for (const x of [-0.22, 0.22])
          s.put({ x, y: 0.128, tilt: -Math.PI / 2 }, () =>
            s.disc(0.085, tone(c, 0.75), { sides: 8 }),
          );
      });
  },
});

export const pearl = model('pearl', {
  tags: ['shell', 'treasure', 'sea', 'loot'],
  build(s) {
    // half a scallop: a fan with a wavy edge, hollow towards the pearl; its hinge at the origin
    const inside = 0xffb4c6;
    const shell = () => {
      const n = 7;
      const p = (i: number, far: boolean): V3 => {
        const a = (i / n - 0.5) * 2.3;
        const r = 0.52 * (far ? 1 : 0.55) * (i % 1 ? 1.06 : 0.94);
        return [Math.sin(a) * r, far ? 0.17 : 0.03, Math.cos(a) * r];
      };
      for (let i = 0; i < n * 2; i++) {
        const [a, b, k] = [i / 2, (i + 1) / 2, i % 2 ? 0.88 : 1];
        s.sheet(
          [p(a, false), p(b, false), p(b, true), p(a, true)],
          tone(C.coral, k * 0.9),
          tone(inside, k),
        );
        s.sheet(
          [[0, 0.05, 0], p(b, false), p(a, false)],
          tone(C.coral, k * 0.8),
          tone(inside, k * 0.9),
        );
      }
    };
    s.at(0, 0, -0.24, shell);
    s.put({ y: 0.13, z: -0.24, tilt: -1.3 }, () => s.scaled([1, -1, 1], shell));
    s.at(0, 0.21, 0.04, () => s.ball(0.18, C.white, { sides: 9, rings: 6 }));
    s.put({ x: -0.05, y: 0.28, z: 0.195, tilt: -0.4 }, () =>
      s.glow(() => s.disc(0.035, 0xffffff, { sides: 5 })),
    );
  },
});

// --- health and food -------------------------------------------------------------------------

export const heart = model('heart', {
  tags: ['life', 'health', 'love', 'hud'],
  // full, empty (a place for a life in the HUD), golden
  variants: 3,
  free: true,
  build() {},
  parts: hover(
    (s, { variant }) => {
      plump(s, HEART, 0.26, [C.red, 0x55457f, C.yellow][variant]);
      if (variant === 1) return;
      for (const turn of [0, Math.PI]) s.turn(turn, () => shine(s, -0.16, 0.1, 0.13));
    },
    { y: 0.5, lean: 0.2, spin: 1.6 },
  ),
});

export const halfHeart = model('half-heart', {
  tags: ['life', 'health', 'hud'],
  free: true,
  build() {},
  parts: hover(
    (s) => {
      const half = HEART.filter((p) => p[0] >= -0.001);
      s.mirror((side) => plump(s, half, side < 0 ? 0.26 : 0.24, side < 0 ? C.red : 0x55457f));
      shine(s, -0.16, 0.1, 0.13);
    },
    { y: 0.5, lean: 0.2, spin: 0 },
  ),
});

export const medkit = model('medkit', {
  tags: ['health', 'first aid', 'heal', 'box'],
  build(s) {
    s.block(0.78, 0.5, 0.34, C.white, { bevel: 0.05 });
    s.block(0.8, 0.07, 0.36, C.leaf, { y: 0.02 });
    for (const x of [-0.12, 0.12]) s.block(0.06, 0.12, 0.08, C.slate, { x, y: 0.49 });
    s.block(0.3, 0.06, 0.08, C.slate, { y: 0.6 });
    for (const turn of [0, Math.PI])
      s.turn(turn, () => {
        s.block(0.13, 0.35, 0.03, C.leaf, { y: 0.11, z: 0.175 });
        for (const x of [-0.12, 0.12]) s.block(0.11, 0.13, 0.03, C.leaf, { x, y: 0.22, z: 0.175 });
      });
  },
});

export const bandage = model('bandage', {
  tags: ['health', 'plaster', 'heal'],
  free: true,
  build(s) {
    const strip = (d: number, c: Color) =>
      s.extrude(
        both([0, -0.13, 0.27, -0.13, 0.36, -0.09, 0.4, 0, 0.36, 0.09, 0.27, 0.13, 0, 0.13]),
        d,
        c,
      );
    s.put({ y: 0.36, tilt: -0.3 }, () => {
      s.roll(-0.78, () => strip(0.07, tone(C.skin, 0.86)));
      s.roll(0.78, () => {
        strip(0.13, C.skin);
        s.block(0.24, 0.24, 0.16, C.bone, { y: -0.12 });
        for (const x of [-0.055, 0.055])
          for (const y of [-0.055, 0.055])
            s.block(0.05, 0.05, 0.18, tone(C.skin, 0.75), { x, y: y - 0.025 });
      });
    });
  },
});

export const pill = model('pill', {
  tags: ['health', 'medicine', 'capsule'],
  tint: C.pink,
  free: true,
  build(s, { tint }) {
    s.put({ y: 0.34, roll: -0.8 }, () =>
      s.lathe(
        xy([0, -0.36, 0.1, -0.33, 0.17, -0.24, 0.17, 0, 0.19, 0, 0.19, 0.22, 0.12, 0.32, 0, 0.36]),
        [C.white, C.white, C.white, tone(tint, 0.8), tint, tint, tone(tint, 1.15)],
        { sides: 9 },
      ),
    );
  },
});

export const potion = model('potion', {
  tags: ['magic', 'flask', 'mana', 'poison', 'heal', 'drink'],
  tint: C.violet,
  // round, pointed, tall
  variants: 3,
  build(s, { tint, variant }) {
    const [body, neck, front] = (
      [
        [[0.16, 0, 0.29, 0.1, 0.32, 0.24, 0.27, 0.36, 0.2, 0.42], 0.1, 0.29],
        [[0.31, 0, 0.33, 0.05, 0.2, 0.34], 0.1, 0.27],
        [[0.2, 0, 0.21, 0.04, 0.21, 0.42], 0.09, 0.205],
      ] as const
    )[variant];
    const line = xy(body);
    s.lathe(
      line,
      line.map((_, i) => tone(tint, 0.85 + i * 0.1)),
      { sides: 9, cap: false },
    );
    // above: empty glass, then the cork
    const [r, y] = line[line.length - 1];
    s.lathe(
      xy([r, y, neck, y + 0.12, neck, y + 0.26, neck + 0.04, y + 0.28, neck + 0.04, y + 0.33]),
      [C.ice, C.glass, C.ice, C.white],
      { sides: 9, base: false, cap: C.glass },
    );
    s.at(0, y + 0.32, 0, () => s.cyl(neck - 0.01, 0.1, C.wood, { sides: 7, cap: C.woodLight }));
    // bubbles
    for (const [a, h, q] of [
      [0.35, 0.14, 0.05],
      [0.1, 0.23, 0.04],
      [-0.35, 0.12, 0.035],
    ])
      s.turn(a, () =>
        s.at(0, h, front - (variant === 1 ? (h - 0.1) * 0.4 : 0), () =>
          s.scaled([1, 1, 0.45], () =>
            s.ball(q, mixColor(tint, C.white, 0.7), { sides: 6, rings: 4 }),
          ),
        ),
      );
  },
});

export const burger = model('burger', {
  tags: ['food', 'snack', 'health', 'kitchen'],
  build(s, { rnd }) {
    const bun = 0xd98a3e;
    s.lathe(xy([0.3, 0, 0.36, 0.04, 0.36, 0.13]), bun, { sides: 10 });
    s.at(0, 0.12, 0, () => s.lathe(xy([0.36, 0, 0.39, 0.04, 0.37, 0.11]), 0x6e3520, { sides: 10 }));
    s.turn(0.4, () => s.block(0.6, 0.04, 0.6, C.yellow, { y: 0.21 }));
    // a wavy leaf
    const p = (i: number, r: number): V3 => {
      const a = (i / 16) * Math.PI * 2;
      return [Math.sin(a) * r, 0.27 + (i % 2) * 0.05, Math.cos(a) * r];
    };
    for (let i = 0; i < 16; i++)
      s.sheet([p(i, 0.3), p(i, 0.44), p(i + 1, 0.44), p(i + 1, 0.3)], C.green, C.leaf);
    s.at(0, 0.27, 0, () => s.cyl(0.35, 0.07, C.red, { sides: 10 }));
    s.at(0, 0.33, 0, () => {
      s.lathe(
        xy([0.36, 0, 0.38, 0.06, 0.32, 0.18, 0.18, 0.26, 0, 0.28]),
        [0.95, 1, 1.08, 1.14].map((k) => tone(bun, k)),
        { sides: 10 },
      );
      for (let i = 0; i < 9; i++) {
        const k = i % 3;
        s.put({ turn: i * 2.4 + rnd() }, () =>
          s.put({ y: 0.268 - k * 0.045, z: 0.08 + k * 0.085, tilt: 0.25 + k * 0.2 }, () =>
            s.block(0.05, 0.025, 0.07, C.bone),
          ),
        );
      }
    });
  },
});

export const pizzaSlice = model('pizza-slice', {
  tags: ['food', 'snack', 'health', 'italian'],
  free: true,
  build(s) {
    s.put({ y: 0.4, tilt: -0.35 }, () => {
      s.extrude(both([0, -0.4, 0.33, 0.26, 0, 0.3]), 0.08, C.straw, { back: C.woodLight });
      s.at(0, 0, 0.045, () =>
        s.extrude(both([0, -0.33, 0.28, 0.24, 0, 0.28]), 0.04, C.yellow, { side: C.orange }),
      );
      for (const [x, y, r] of [
        [-0.1, 0.12, 0.085],
        [0.12, 0.14, 0.075],
        [0, -0.1, 0.08],
      ])
        s.at(x, y, 0.05, () =>
          alongZ(s, () => s.cyl(r, 0.04, tone(C.red, 0.8), { sides: 7, cap: C.red })),
        );
      s.pipe(
        [
          [-0.36, 0.27, 0.01],
          [-0.14, 0.34, 0.02],
          [0.14, 0.34, 0.02],
          [0.36, 0.27, 0.01],
        ],
        0.075,
        0xd98a3e,
      );
    });
  },
});

export const donut = model('donut', {
  tags: ['food', 'sweet', 'snack', 'health'],
  tint: C.pink,
  free: true,
  build(s, { tint, rnd }) {
    s.put({ y: 0.4, tilt: Math.PI / 2 - 0.35 }, () => {
      const dough = 0xd99a52;
      s.lathe(
        xy([
          0.13, 0.02, 0.17, -0.09, 0.26, -0.13, 0.35, -0.08, 0.39, 0.02, 0.4, 0.05, 0.35, 0.13,
          0.26, 0.17, 0.16, 0.12, 0.13, 0.02,
        ]),
        [dough, dough, dough, dough, tint, tint, tone(tint, 1.12), tone(tint, 1.08), tint],
        { sides: 12, cap: false, base: false },
      );
      for (let i = 0; i < 12; i++) {
        const k = i % 3;
        s.turn((i / 12) * Math.PI * 2 + rnd() * 0.3, () =>
          s.put({ z: 0.2 + k * 0.055, y: k === 1 ? 0.15 : 0.12, turn: rnd() * 3 }, () =>
            s.block(0.035, 0.05, 0.085, [C.white, C.yellow, C.cyan][k]),
          ),
        );
      }
    });
  },
});

export const apple = model('apple', {
  tags: ['food', 'fruit', 'health', 'tree'],
  // red, green
  variants: 2,
  build(s, { variant }) {
    const c = [C.red, C.green][variant];
    s.lathe(
      xy([0.12, 0, 0.25, 0.08, 0.33, 0.26, 0.3, 0.42, 0.18, 0.5, 0.05, 0.44]),
      [0.85, 0.94, 1, 1.1, 0.7].map((k) => tone(c, k)),
      { sides: 9 },
    );
    s.pipe(
      [
        [0, 0.42, 0],
        [0.02, 0.55, 0],
        [0.07, 0.64, 0],
      ],
      0.03,
      C.woodDark,
      { sides: 5 },
    );
    s.put({ x: 0.04, y: 0.56, roll: 0.35 }, () =>
      s.sheet(
        [
          [0, 0, 0],
          [0.13, 0, 0.08],
          [0.3, 0.02, 0],
          [0.13, 0, -0.08],
        ],
        C.leaf,
        C.moss,
      ),
    );
    s.put({ y: 0.33, turn: -0.35 }, () =>
      s.block(0.08, 0.1, 0.03, mixColor(c, C.white, 0.65), { z: 0.3 }),
    );
  },
});

export const banana = model('banana', {
  tags: ['food', 'fruit', 'health', 'ape', 'jungle'],
  free: true,
  build(s) {
    // rings along an arc, five-sided like the fruit
    const r = [0.045, 0.05, 0.055, 0.1, 0.13, 0.135, 0.13, 0.11, 0.06, 0.055];
    const at = [-3.14, -2.95, -2.75, -2.55, -2.2, -1.75, -1.3, -0.9, -0.55, -0.4];
    const p = (k: number, i: number): V3 => {
      const b = (i / 5) * Math.PI * 2;
      const q = 0.41 + Math.cos(b) * r[k];
      return [Math.cos(at[k]) * q, 0.55 + Math.sin(at[k]) * q, Math.sin(b) * r[k]];
    };
    for (let k = 0; k + 1 < r.length; k++)
      for (let i = 0; i < 5; i++)
        s.poly(
          [p(k, i), p(k, i + 1), p(k + 1, i + 1), p(k + 1, i)],
          k < 2 || k > 7 ? tone(C.woodDark, 1) : tone(C.yellow, k === 2 || k === 7 ? 0.9 : 1),
        );
    const end = (k: number) => Array.from({ length: 5 }, (_, i) => p(k, i));
    s.poly(end(0).reverse(), tone(C.woodDark, 0.8));
    s.poly(end(r.length - 1), tone(C.woodDark, 0.8));
  },
});

export const iceCream = model('ice-cream', {
  tags: ['food', 'sweet', 'beach', 'health', 'cold'],
  // strawberry, mint, chocolate
  variants: 3,
  free: true,
  build(s, { variant }) {
    const [a, b] = (
      [
        [C.pink, C.white],
        [C.teal, 0xf7d9a0],
        [0x8a5230, C.pink],
      ] as const
    )[variant];
    s.lathe(
      xy([0.02, 0, 0.1, 0.17, 0.2, 0.4, 0.23, 0.4, 0.23, 0.46]),
      [C.woodLight, 0xd98a3e, C.woodLight, C.straw],
      { sides: 8 },
    );
    s.at(0, 0.53, 0, () => s.ball(0.24, b, { sides: 9, squash: 0.8 }));
    s.at(0.01, 0.74, 0, () => s.ball(0.2, a, { sides: 9 }));
    s.at(0.02, 0.95, 0, () => s.ball(0.075, C.red, { sides: 7, rings: 4 }));
    // it runs down
    for (const [t, y] of [
      [0.4, 0.62],
      [1.7, 0.6],
      [-0.9, 0.64],
      [3.2, 0.62],
    ])
      s.turn(t, () => s.at(0, y, 0.18, () => s.ball(0.06, a, { sides: 5, rings: 4 })));
  },
});

export const drumstick = model('drumstick', {
  tags: ['food', 'meat', 'health', 'barbecue'],
  free: true,
  build(s) {
    const meat = 0xc0672f;
    s.put({ x: -0.24, y: 0.14, roll: -0.8 }, () => {
      s.at(0, 0.02, 0, () => s.cyl(0.055, 0.28, C.bone, { sides: 6 }));
      for (const x of [-0.055, 0.055])
        s.at(x, 0, 0, () => s.ball(0.08, C.white, { sides: 6, rings: 4 }));
      s.at(0, 0.2, 0, () =>
        s.lathe(
          xy([0.07, 0, 0.14, 0.09, 0.24, 0.24, 0.25, 0.36, 0.17, 0.48, 0, 0.53]),
          [0.85, 0.95, 1, 1.12, 1.2].map((k) => tone(meat, k)),
          { sides: 8 },
        ),
      );
    });
  },
});

export const drinkCan = model('drink-can', {
  tags: ['drink', 'soda', 'energy', 'vending'],
  tint: C.red,
  build(s, { tint }) {
    s.lathe(xy([0.17, 0, 0.23, 0.06, 0.23, 0.56, 0.18, 0.63]), [C.steel, tint, C.steel], {
      sides: 10,
      cap: C.silver,
    });
    band(s, 0.23, 0.22, 0.42, C.white, 10);
    s.torus(0.165, 0.02, C.white, { sides: 10, tube: 4, y: 0.63 });
    s.block(0.07, 0.025, 0.15, C.slate, { y: 0.63, z: 0.04 });
    s.at(0, 0.32, 0.235, () =>
      s.extrude(
        xy([-0.02, -0.17, 0.09, 0.04, 0.02, 0.04, 0.05, 0.17, -0.09, -0.03, -0.02, -0.03]),
        0.05,
        C.yellow,
      ),
    );
  },
});

export const coffeeMug = model('coffee-mug', {
  tags: ['drink', 'coffee', 'tea', 'office', 'kitchen'],
  tint: C.teal,
  build(s, { tint }) {
    s.lathe(
      xy([0.2, 0, 0.24, 0.04, 0.24, 0.42, 0.2, 0.42, 0.2, 0.36]),
      [tone(tint, 0.85), tint, tone(tint, 1.2), tone(tint, 0.7)],
      { sides: 10, cap: 0x5a3018 },
    );
    band(s, 0.24, 0.1, 0.18, C.white, 10);
    s.pipe(
      [
        [0.22, 0.34, 0],
        [0.38, 0.33, 0],
        [0.4, 0.17, 0],
        [0.22, 0.1, 0],
      ],
      0.04,
      tone(tint, 0.9),
      { sides: 5 },
    );
  },
  // steam
  parts: [-0.07, 0.07].map((x, i) => ({
    at: [x, 0.5, 0],
    motion: [
      { kind: 'bob', height: 0.05, period: 1.8, phase: i * 0.5 },
      { kind: 'sway', angle: 0.25, period: 1.8, phase: i * 0.3 },
    ],
    build(s) {
      s.extrude(
        xy([-0.03, 0, 0.03, 0, 0.055, 0.1, 0.02, 0.2, 0.05, 0.3, -0.01, 0.2, 0, 0.1]),
        0.03,
        C.white,
      );
    },
  })),
});

// --- power-ups -------------------------------------------------------------------------------
// All are the same token; `powerUp` (../parts/pickup.ts) makes more of them.

export const powerSpeed = powerUp('power-speed', {
  tags: ['speed', 'boost', 'fast', 'turbo'],
  color: C.orange,
  symbol: [
    '##..##...',
    '.##..##..',
    '..##..##.',
    '...##..##',
    '..##..##.',
    '.##..##..',
    '##..##...',
  ],
});

export const powerShield = powerUp('power-shield', {
  tags: ['shield', 'armour', 'protect'],
  color: C.blue,
  accent: C.ice,
  symbol: [
    '####oooo',
    '####oooo',
    '####oooo',
    '####oooo',
    '####oooo',
    '.###ooo.',
    '.###ooo.',
    '..##oo..',
    '...#o...',
  ],
});

export const powerMagnet = powerUp('power-magnet', {
  tags: ['magnet', 'collect', 'pull'],
  color: tone(C.red, 0.92),
  accent: C.dark,
  symbol: [
    'ooo..ooo',
    'ooo..ooo',
    '###..###',
    '###..###',
    '###..###',
    '########',
    '.######.',
    '..####..',
  ],
});

export const powerDouble = powerUp('power-double', {
  tags: ['double', 'points', 'score', 'x2'],
  color: C.gold,
  symbol: [
    '....####.',
    '...##..##',
    '.......##',
    '#.#...##.',
    '.#...##..',
    '#.#.##...',
    '....#####',
  ],
});

export const powerGiant = powerUp('power-giant', {
  tags: ['giant', 'grow', 'big', 'size'],
  color: C.leaf,
  symbol: [
    '..####..',
    '..####..',
    '...##...',
    '########',
    '########',
    '#.####.#',
    '..####..',
    '.##..##.',
    '.##..##.',
  ],
});

export const powerTiny = powerUp('power-tiny', {
  tags: ['tiny', 'shrink', 'small', 'size'],
  color: tone(C.teal, 0.72),
  symbol: [
    '..oo..',
    'oooooo',
    '.oooo.',
    '..oo..',
    '......',
    '..##..',
    '.####.',
    '..##..',
    '.#..#.',
  ],
});

export const powerGhost = powerUp('power-ghost', {
  tags: ['ghost', 'invisible', 'stealth'],
  color: C.lilac,
  symbol: [
    '..####..',
    '.######.',
    '########',
    '#ee##ee#',
    '#ee##ee#',
    '########',
    '########',
    '##.##.##',
  ],
});

export const powerFreeze = powerUp('power-freeze', {
  tags: ['freeze', 'ice', 'snow', 'slow', 'stop'],
  color: C.water,
  symbol: [
    '....#....',
    '.#..#..#.',
    '..#.#.#..',
    '...###...',
    '#########',
    '...###...',
    '..#.#.#..',
    '.#..#..#.',
    '....#....',
  ],
});

export const powerFire = powerUp('power-fire', {
  tags: ['fire', 'flame', 'burn'],
  color: tone(C.red, 0.8),
  symbol: [
    '...o.....',
    '...oo....',
    '.o.ooo...',
    '.ooooo.o.',
    '.ooooooo.',
    'ooo##ooo.',
    'oo####oo.',
    '.o####o..',
    '..o##o...',
  ],
});

export const powerLightning = powerUp('power-lightning', {
  tags: ['lightning', 'energy', 'shock', 'bolt'],
  color: C.violet,
  symbol: [
    '...oooo',
    '..oooo.',
    '..ooo..',
    '.oooooo',
    '...ooo.',
    '..ooo..',
    '..oo...',
    '.oo....',
    '.o.....',
  ],
});

export const powerStar = powerUp('power-star', {
  tags: ['star', 'invincible', 'bonus'],
  color: C.pink,
  symbol: [
    '....o....',
    '...ooo...',
    '...ooo...',
    'ooooooooo',
    '.ooooooo.',
    '..ooooo..',
    '.ooooooo.',
    '.oo...oo.',
  ],
});

export const powerClock = powerUp('power-clock', {
  tags: ['time', 'clock', 'slow motion'],
  color: 0x2a9d8a,
  symbol: [
    '..#####..',
    '.###e###.',
    '####e####',
    '####e####',
    '####eee##',
    '#########',
    '.#######.',
    '..#####..',
  ],
});

export const powerBomb = powerUp('power-bomb', {
  tags: ['bomb', 'explosion', 'blast'],
  color: C.orange,
  symbol: [
    '......##',
    '.....e.#',
    '....e...',
    '..eeee..',
    '.e##eee.',
    'ee#eeeee',
    'eeeeeeee',
    '.eeeeee.',
    '..eeee..',
  ],
});

export const powerJump = powerUp('power-jump', {
  tags: ['jump', 'high', 'spring'],
  color: C.leaf,
  symbol: ['...#...', '..###..', '.#####.', '#######', '..###..', '..###..', '.......', 'ooooooo'],
});

export const powerSwap = powerUp('power-swap', {
  tags: ['swap', 'exchange', 'places', 'chaos'],
  color: C.blue,
  symbol: [
    '.....#..',
    '.....##.',
    '########',
    '.....##.',
    '..o..#..',
    '.oo.....',
    'oooooooo',
    '.oo.....',
    '..o.....',
  ],
});

export const powerLuck = powerUp('power-luck', {
  tags: ['luck', 'clover', 'chance'],
  color: tone(C.leaf, 0.8),
  symbol: [
    '.##.##.',
    '###.###',
    '.#####.',
    '...#...',
    '.#####.',
    '###.###',
    '.##.##.',
    '....#..',
    '.....#.',
  ],
});

export const mysteryBox = model('mystery-box', {
  tags: ['question', 'random', 'surprise', 'power-up', 'kart'],
  tint: C.violet,
  free: true,
  build() {},
  parts: hover(
    (s, { tint }) => {
      const mark = () =>
        s.glow(() =>
          s.pixels(['.###.', '##.##', '...##', '..##.', '.....', '..##.'], 0.062, {
            '#': C.white,
          }),
        );
      s.at(0, -0.3, 0, () => {
        s.block(0.56, 0.56, 0.56, tint, { y: 0.02, top: tone(tint, 1.15) });
        for (const y of [0, 0.52])
          s.ring(4, 0.26, () => s.block(0.44, 0.08, 0.08, C.yellow, { y }));
        for (const x of [-0.26, 0.26])
          for (const z of [-0.26, 0.26])
            s.block(0.1, 0.62, 0.1, C.yellow, { x, y: -0.01, z, top: 0xffe88a });
        s.ring(4, 0.29, () => s.at(0, 0.115, 0, mark));
        s.put({ y: 0.59, z: 0.19, tilt: -Math.PI / 2 }, mark);
      });
    },
    { y: 0.58, spin: 0.9 },
  ),
});

// --- finding things, tools -------------------------------------------------------------------

export const key = model('key', {
  tags: ['door', 'lock', 'quest', 'secret'],
  tint: C.yellow,
  // gold (tint), red, blue, green – each with a bow of its own
  variants: 4,
  free: true,
  build() {},
  parts: hover(
    (s, { variant, tint }) => {
      const c = [tint, C.red, C.blue, C.green][variant];
      s.at(0, 0.2, 0, () => {
        if (variant === 0) washer(s, 0.09, 0.22, 0.13, c, 10);
        else if (variant === 1) plump(s, heartOf(0.72), 0.16, c);
        else if (variant === 2) washer(s, 0.1, 0.25, 0.13, c, 4);
        else
          for (const [x, y] of [
            [-0.13, -0.04],
            [0.13, -0.04],
            [0, 0.13],
          ])
            s.at(x, y, 0, () => washer(s, 0.05, 0.13, 0.13, c, 8));
      });
      s.block(0.1, 0.46, 0.1, tone(c, 0.95), { y: -0.42 });
      s.block(0.18, 0.07, 0.15, tone(c, 1.1), { y: -0.04 });
      s.block(0.18, 0.09, 0.09, c, { x: 0.12, y: -0.415 });
      s.block(0.13, 0.08, 0.09, c, { x: 0.1, y: -0.26 });
    },
    { y: 0.56, lean: 0.3, spin: 1.8 },
  ),
});

export const keycard = model('keycard', {
  tags: ['door', 'lock', 'access', 'space', 'office'],
  tint: C.red,
  free: true,
  build() {},
  parts: hover(
    (s, { tint }) =>
      s.at(0, -0.24, 0, () => {
        s.block(0.72, 0.48, 0.06, C.white);
        for (const turn of [0, Math.PI])
          s.turn(turn, () => {
            s.panel(0.72, 0.17, tint, { y: 0.28, z: 0.036 });
            s.block(0.17, 0.14, 0.03, C.gold, { x: -0.21, y: 0.08, z: 0.035, top: C.yellow });
            s.panel(0.32, 0.05, C.lilac, { x: 0.12, y: 0.17, z: 0.036 });
            s.panel(0.22, 0.05, C.lilac, { x: 0.07, y: 0.08, z: 0.036 });
          });
      }),
    { y: 0.5, lean: 0.35, spin: 0 },
  ),
});

export const treasureMap = model('treasure-map', {
  tags: ['pirate', 'paper', 'quest', 'island', 'way'],
  free: true,
  build(s) {
    const rows = [
      'ssssssssssssssss',
      'ssggggssssssssss',
      'sggggggsskksrssr',
      'sgggggsskssksrrs',
      'ssggggkksssssrrs',
      'sssggkssssssrssr',
      'ssssksssswwsssss',
      'sssksssswwwwssss',
      'sskksssssswwwsss',
      'ssssssssssssssss',
    ];
    const px = 0.054;
    // folded three times
    const [w, fold] = [4 * px, 0.42];
    s.put({ y: 0.02, tilt: -0.35 }, () => {
      for (let i = 0; i < 4; i++) {
        const light = i % 2 ? 0.92 : 1;
        s.put({ x: (i - 1.5) * w * Math.cos(fold), turn: i % 2 ? -fold : fold }, () => {
          s.block(w, rows.length * px, 0.025, tone(C.straw, light));
          s.pixels(
            rows.map((r) => r.slice(i * 4, i * 4 + 4)),
            px,
            { s: tone(C.sand, light), g: C.grass, k: C.woodDark, w: C.water, r: C.red },
            { z: 0.018 },
          );
        });
      }
    });
  },
});

export const compass = model('compass', {
  tags: ['way', 'direction', 'navigation', 'pirate', 'quest'],
  free: true,
  build(s) {
    s.at(0, 0.32, 0, () => {
      alongZ(s, () =>
        s.lathe(
          xy([0.24, -0.08, 0.32, -0.05, 0.32, 0.06, 0.29, 0.09, 0.25, 0.09, 0.25, 0.03]),
          [C.gold, C.gold, C.yellow, 0xffe88a, C.gold],
          { sides: 14, cap: C.white },
        ),
      );
      for (let i = 0; i < 4; i++)
        s.roll((i * Math.PI) / 2, () =>
          s.block(0.05, 0.07, 0.02, i ? C.lilac : C.red, { y: 0.17, z: 0.04 }),
        );
      s.block(0.09, 0.09, 0.09, C.gold, { y: 0.3 });
      s.at(0, 0.45, 0, () => washer(s, 0.05, 0.1, 0.05, C.yellow, 8));
    });
  },
  parts: [
    {
      at: [0, 0.32, 0.06],
      motion: { kind: 'sway', axis: 'z', angle: 0.6, period: 2.6 },
      build(s) {
        s.roll(-0.6, () => {
          s.extrude(xy([-0.06, 0, 0.06, 0, 0, 0.2]), 0.03, C.red);
          s.extrude(xy([0.06, 0, -0.06, 0, 0, -0.2]), 0.03, C.navy);
          alongZ(s, () => s.cyl(0.035, 0.03, C.gold, { sides: 6 }));
        });
      },
    },
  ],
});

export const handTorch = model('hand-torch', {
  tags: ['fire', 'light', 'cave', 'castle', 'night'],
  free: true,
  build(s) {
    s.roll(-0.35, () => {
      s.at(0, -0.16, 0, () => s.cyl(0.055, 0.56, C.wood, { top: 0.08, sides: 6 }));
      s.at(0, -0.04, 0, () => s.cyl(0.08, 0.12, C.woodDark, { sides: 6 }));
      s.at(0, 0.36, 0, () =>
        s.lathe(xy([0.08, 0, 0.14, 0.05, 0.15, 0.17, 0.1, 0.2]), [C.coal, C.slate, C.coal], {
          sides: 7,
          cap: C.lava,
        }),
      );
    });
  },
  parts: [
    {
      at: [0.18, 0.5, 0],
      motion: [
        { kind: 'pulse', amount: 0.1, period: 0.5 },
        { kind: 'sway', angle: 0.1, period: 0.8 },
      ],
      build(s) {
        s.glow(() => {
          s.lathe(xy([0.08, 0, 0.16, 0.12, 0.11, 0.27, 0, 0.45]), [C.lava, C.orange, C.yellow], {
            sides: 6,
          });
          s.at(0.09, 0.05, 0.05, () =>
            s.lathe(xy([0.04, 0, 0.08, 0.08, 0, 0.26]), [C.orange, C.yellow], { sides: 5 }),
          );
        });
      },
    },
  ],
});

export const handLantern = model('hand-lantern', {
  tags: ['light', 'lamp', 'cave', 'night', 'camping'],
  tint: C.red,
  build(s, { tint }) {
    s.lathe(xy([0.24, 0, 0.24, 0.07, 0.17, 0.14]), [tone(tint, 0.85), tint], { sides: 8 });
    s.at(0, 0.13, 0, () =>
      s.glow(() =>
        s.lathe(xy([0.13, 0, 0.19, 0.09, 0.19, 0.17, 0.12, 0.27]), [0xffc860, 0xffe08a, 0xfff0b8], {
          sides: 8,
        }),
      ),
    );
    s.ring(4, 0.2, () => s.block(0.04, 0.3, 0.04, C.dark, { y: 0.11 }));
    s.at(0, 0.39, 0, () =>
      s.lathe(
        xy([0.22, 0, 0.22, 0.04, 0.1, 0.13, 0.1, 0.18]),
        [tone(tint, 0.85), tint, tone(tint, 0.85)],
        { sides: 8 },
      ),
    );
    s.pipe(
      [
        [-0.21, 0.4, 0],
        [-0.21, 0.62, 0],
        [-0.1, 0.75, 0],
        [0.1, 0.75, 0],
        [0.21, 0.62, 0],
        [0.21, 0.4, 0],
      ],
      0.028,
      C.steel,
      { sides: 4 },
    );
  },
});

export const ropeCoil = model('rope-coil', {
  tags: ['rope', 'climb', 'ship', 'harbour', 'tool'],
  build(s) {
    for (let i = 0; i < 4; i++)
      s.at((i % 2) * 0.02, i * 0.1, 0, () =>
        s.torus(0.26 - (i === 3 ? 0.02 : 0), 0.065, i % 2 ? C.straw : C.woodLight, {
          sides: 12,
          tube: 5,
        }),
      );
    // the end hangs out
    s.pipe(
      [
        [0.2, 0.4, 0.14],
        [0.36, 0.34, 0.24],
        [0.4, 0.06, 0.3],
        [0.52, 0.06, 0.42],
      ],
      0.05,
      C.straw,
      { sides: 5 },
    );
    s.at(0.52, 0.07, 0.42, () => s.ball(0.075, C.red, { sides: 6, rings: 4 }));
  },
});

export const grappleHook = model('grapple-hook', {
  tags: ['hook', 'rope', 'climb', 'pirate', 'swing'],
  free: true,
  build(s) {
    s.at(0, 0.02, 0, () => s.cyl(0.065, 0.56, C.steel, { sides: 6 }));
    s.ring(
      3,
      0,
      () => {
        s.pipe(
          [
            [0, 0.05, 0.02],
            [0, 0.03, 0.17],
            [0, 0.12, 0.29],
            [0, 0.28, 0.33],
          ],
          0.055,
          C.silver,
          { sides: 5 },
        );
        s.along([0, 0.28, 0.33], [0, 0.44, 0.3], (len) =>
          s.cyl(0.09, len, C.white, { top: 0, sides: 5 }),
        );
      },
      Math.PI / 2 + 0.25,
    );
    s.at(0, 0.66, 0, () => washer(s, 0.05, 0.115, 0.06, C.steel, 8));
    s.pipe(
      [
        [0, 0.66, -0.02],
        [0.05, 0.78, 0.05],
        [0.16, 0.84, 0.05],
        [0.26, 0.78, 0.02],
        [0.32, 0.6, 0],
      ],
      0.04,
      C.straw,
      { sides: 5 },
    );
  },
});

/** a round handle on the y axis with a knob at its lower end */
function handle(s: Sculpt, from: number, to: number, c: Color = C.wood, r = 0.05) {
  s.at(0, from, 0, () => s.cyl(r, to - from, c, { sides: 6 }));
  s.at(0, from - 0.02, 0, () => s.cyl(r + 0.02, 0.07, tone(c, 0.75), { sides: 6 }));
}

export const shovel = model('shovel', {
  tags: ['tool', 'dig', 'garden', 'beach', 'treasure'],
  tint: C.steel,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      s.at(0, -0.16, 0, () => s.cyl(0.045, 0.7, C.wood, { sides: 6 }));
      s.pipe(
        [
          [-0.13, -0.32, 0],
          [-0.1, -0.2, 0],
          [0, -0.14, 0],
          [0.1, -0.2, 0],
          [0.13, -0.32, 0],
        ],
        0.035,
        C.red,
        { sides: 5 },
      );
      s.at(-0.16, -0.32, 0, () => s.cyl(0.045, 0.32, C.red, { axis: 'x', sides: 6 }));
      s.at(0, 0.44, 0, () => s.cyl(0.065, 0.14, tone(tint, 0.8), { sides: 6 }));
      s.at(0, 0.74, 0, () =>
        plump(s, both([0, -0.2, 0.17, -0.18, 0.2, -0.1, 0.18, 0.12, 0, 0.28]), 0.09, tint, {
          k: 0.62,
        }),
      );
    }),
});

export const pickaxe = model('pickaxe', {
  tags: ['tool', 'mine', 'dig', 'stone', 'cave'],
  tint: C.steel,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      handle(s, -0.2, 0.74);
      s.at(0, 0.6, 0, () => {
        s.extrude(both([0, 0.02, 0.2, -0.03, 0.44, -0.2, 0.24, 0.09, 0, 0.15]), 0.1, tint);
        s.block(0.16, 0.2, 0.15, tone(tint, 0.75), { y: -0.02 });
      });
    }),
});

export const axe = model('axe', {
  tags: ['tool', 'weapon', 'wood', 'viking'],
  tint: C.red,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      handle(s, -0.2, 0.74);
      s.at(0, 0.56, 0, () => {
        s.extrude(
          xy([-0.1, -0.09, 0.08, -0.08, 0.25, -0.2, 0.25, 0.22, 0.08, 0.1, -0.1, 0.09]),
          0.12,
          tint,
        );
        // the edge
        s.extrude(
          xy([0.24, -0.21, 0.31, -0.22, 0.37, 0.01, 0.31, 0.24, 0.24, 0.23]),
          0.07,
          C.white,
        );
      });
    }),
});

export const hammer = model('hammer', {
  tags: ['tool', 'build', 'repair', 'weapon'],
  tint: C.orange,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      handle(s, -0.2, 0.55, tint, 0.055);
      s.at(0, 0.58, 0, () => {
        s.block(0.18, 0.18, 0.18, C.slate, { y: -0.09 });
        s.at(0.08, 0, 0, () =>
          alongX(s, () =>
            s.lathe(
              xy([0.075, 0, 0.075, 0.08, 0.13, 0.11, 0.13, 0.22, 0.11, 0.24]),
              [C.steel, C.steel, C.silver, C.white],
              { sides: 8, cap: C.white },
            ),
          ),
        );
        // the claw
        s.extrude(
          xy([-0.08, 0.085, -0.2, 0.06, -0.33, -0.08, -0.24, -0.08, -0.08, -0.085]),
          0.15,
          C.steel,
        );
      });
    }),
});

export const wrench = model('wrench', {
  tags: ['tool', 'repair', 'workshop', 'garage'],
  tint: C.steel,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      s.block(0.12, 0.62, 0.08, tint, { y: -0.12 });
      s.block(0.05, 0.4, 0.1, tone(tint, 0.75), { y: 0 });
      s.at(0, -0.22, 0, () => washer(s, 0.07, 0.16, 0.12, tint, 6));
      s.put({ y: 0.6, roll: 0.35 }, () =>
        s.extrude(
          both([
            0, -0.19, 0.09, -0.19, 0.22, -0.06, 0.22, 0.12, 0.13, 0.24, 0.09, 0.24, 0.09, 0.02, 0,
            -0.04,
          ]),
          0.13,
          tone(tint, 1.1),
        ),
      );
    }),
});

export const fishingRod = model('fishing-rod', {
  tags: ['fish', 'lake', 'beach', 'tool'],
  tint: C.red,
  free: true,
  build(s, { tint }) {
    held(s, () => {
      s.at(0, -0.18, 0, () => s.cyl(0.06, 0.34, C.woodLight, { sides: 6 }));
      s.at(0, 0.16, 0, () => s.cyl(0.045, 0.86, tint, { top: 0.025, sides: 5 }));
      s.at(0.11, 0.13, -0.06, () =>
        alongZ(s, () => s.cyl(0.1, 0.12, C.slate, { sides: 8, cap: C.steel })),
      );
    });
    // the line, a float, the hook
    const tip = Math.SQRT1_2;
    s.beam([tip, 0.22, 0], [tip, tip, 0], 0.022, C.white);
    s.at(tip, 0.16, 0, () =>
      s.lathe(xy([0, -0.1, 0.1, 0, 0, 0.11]), [C.white, C.red], { sides: 7 }),
    );
    s.pipe(
      [
        [tip, 0.08, 0],
        [tip, -0.06, 0],
        [tip + 0.06, -0.12, 0],
        [tip + 0.12, -0.05, 0],
      ],
      0.022,
      C.silver,
      { sides: 4 },
    );
  },
});

export const landingNet = model('landing-net', {
  tags: ['net', 'catch', 'butterfly', 'fish', 'tool'],
  tint: C.green,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      handle(s, -0.22, 0.4, C.woodLight);
      s.put({ y: 0.66, tilt: Math.PI / 2 }, () => {
        s.torus(0.26, 0.045, tint, { sides: 12, tube: 5, y: 0 });
        // the bag: a chequered cloth, seen from both sides
        const p = (i: number, k: number): V3 => {
          const a = (i / 10) * Math.PI * 2;
          const r = [0.26, 0.21, 0.12, 0.02][k];
          return [Math.sin(a) * r, [0, -0.13, -0.24, -0.3][k], Math.cos(a) * r];
        };
        for (let i = 0; i < 10; i++)
          for (let k = 0; k < 3; k++) {
            const c = (i + k) % 2 ? C.white : 0xa9bfe0;
            s.sheet([p(i, k + 1), p(i + 1, k + 1), p(i + 1, k), p(i, k)], c, tone(c, 0.95));
          }
      });
    }),
});

// --- weapons (toys) --------------------------------------------------------------------------

export const waterGun = model('water-gun', {
  tags: ['weapon', 'toy', 'water', 'summer', 'shoot'],
  tint: C.green,
  free: true,
  build(s, { tint }) {
    s.extrude(
      xy([
        -0.07, -0.18, 0.07, -0.18, 0.12, 0.05, 0.5, 0.06, 0.5, 0.2, -0.2, 0.2, -0.22, 0.08, -0.04,
        0.04,
      ]),
      0.14,
      tint,
    );
    s.at(0.5, 0.13, 0, () =>
      alongX(s, () =>
        s.lathe(xy([0.05, 0, 0.05, 0.1, 0.08, 0.12, 0.08, 0.17]), C.orange, { sides: 7 }),
      ),
    );
    // the pump, the trigger
    s.block(0.24, 0.11, 0.18, C.orange, { x: 0.34, y: 0 });
    s.block(0.04, 0.09, 0.05, C.orange, { x: 0.12, y: -0.05 });
    // the tank
    s.at(-0.18, 0.31, 0, () =>
      alongX(s, () =>
        s.lathe(xy([0.06, 0, 0.14, 0.05, 0.14, 0.4, 0.06, 0.45]), [C.water, 0x5ab8f0, C.water], {
          sides: 8,
        }),
      ),
    );
    s.at(-0.25, 0.31, 0, () => s.cyl(0.06, 0.1, C.orange, { axis: 'x', sides: 7 }));
  },
});

export const blasterPistol = model('blaster-pistol', {
  tags: ['weapon', 'laser', 'space', 'ray gun', 'shoot'],
  tint: C.cyan,
  free: true,
  build(s, { tint }) {
    s.extrude(xy([-0.12, -0.2, 0.03, -0.2, 0.09, 0.06, -0.08, 0.06]), 0.11, C.dark);
    s.block(0.04, 0.09, 0.05, C.red, { x: 0.12, y: -0.05 });
    s.at(-0.2, 0.15, 0, () =>
      alongX(s, () =>
        s.lathe(
          xy([
            0.05, 0, 0.13, 0.05, 0.15, 0.16, 0.13, 0.28, 0.07, 0.34, 0.06, 0.5, 0.09, 0.52, 0.09,
            0.57,
          ]),
          [C.silver, C.white, C.white, C.silver, C.slate, C.steel, C.steel],
          { sides: 9 },
        ),
      ),
    );
    s.glow(() => {
      s.at(0.4, 0.15, 0, () => s.ball(0.07, tint, { sides: 7, rings: 4 }));
      for (const x of [0.18, 0.27])
        s.at(x, 0.15, 0, () =>
          alongX(s, () =>
            s.lathe(xy([0.06, -0.025, 0.115, 0, 0.06, 0.025]), tint, {
              sides: 9,
              cap: false,
              base: false,
            }),
          ),
        );
    });
    // a fin on top
    s.extrude(xy([-0.2, 0.24, 0.04, 0.26, -0.18, 0.4]), 0.05, C.red);
  },
});

export const blasterRifle = model('blaster-rifle', {
  tags: ['weapon', 'laser', 'space', 'soldier', 'shoot'],
  tint: C.cyan,
  free: true,
  build(s, { tint }) {
    s.extrude(xy([-0.08, -0.2, 0.05, -0.2, 0.09, 0.06, -0.06, 0.06]), 0.1, C.dark);
    s.extrude(
      xy([-0.46, -0.08, -0.34, -0.08, -0.14, 0.06, -0.14, 0.19, -0.46, 0.17]),
      0.11,
      C.slate,
    );
    s.block(0.52, 0.18, 0.16, C.white, { x: 0.1, y: 0.05, bevel: 0.04 });
    s.block(0.34, 0.1, 0.12, C.slate, { x: 0.52, y: 0.08 });
    s.at(0.68, 0.13, 0, () => alongX(s, () => s.cyl(0.08, 0.14, C.dark, { sides: 7 })));
    // the scope
    s.block(0.06, 0.06, 0.05, C.dark, { x: 0.06, y: 0.22 });
    s.block(0.24, 0.08, 0.08, C.dark, { x: 0.06, y: 0.27 });
    // the cell, a stripe, the muzzle
    s.block(0.13, 0.22, 0.1, C.slate, { x: 0.25, y: -0.16 });
    s.glow(() => {
      s.block(0.14, 0.1, 0.12, tint, { x: 0.25, y: -0.12 });
      s.block(0.32, 0.05, 0.175, tint, { x: 0.12, y: 0.1 });
      s.put({ x: 0.83, y: 0.13, turn: Math.PI / 2 }, () => s.disc(0.05, tint, { sides: 7 }));
    });
  },
});

export const shotgunBlaster = model('shotgun-blaster', {
  tags: ['weapon', 'zombie', 'shoot', 'close'],
  tint: C.orange,
  free: true,
  build(s, { tint }) {
    s.extrude(
      xy([-0.42, -0.2, -0.32, -0.22, -0.06, 0, 0.06, 0.02, 0.06, 0.17, -0.08, 0.18, -0.44, 0.03]),
      0.12,
      C.wood,
    );
    s.block(0.24, 0.19, 0.17, C.slate, { x: 0.12, y: 0.01, top: C.steel });
    for (const z of [-0.075, 0.075])
      s.at(0.22, 0.13, z, () =>
        alongX(s, () =>
          s.lathe(
            xy([0.07, 0, 0.07, 0.42, 0.095, 0.42, 0.095, 0.54, 0.055, 0.54, 0.055, 0.5]),
            [C.coal, tint, tint, tint, C.ink],
            { sides: 7, cap: C.ink },
          ),
        ),
      );
    s.block(0.24, 0.1, 0.25, C.woodLight, { x: 0.4, y: 0 });
    s.block(0.04, 0.09, 0.05, C.gold, { x: 0.08, y: -0.07 });
  },
});

export const bubbleGun = model('bubble-gun', {
  tags: ['weapon', 'toy', 'bubbles', 'party', 'shoot'],
  tint: C.pink,
  free: true,
  build(s, { tint }) {
    s.extrude(
      xy([
        -0.12, -0.2, 0.02, -0.2, 0.07, 0.02, 0.28, 0.05, 0.28, 0.19, 0.08, 0.27, -0.16, 0.25, -0.22,
        0.1, -0.07, 0.04,
      ]),
      0.15,
      tint,
    );
    // the bottle with the soap
    s.at(0.19, -0.22, 0, () =>
      s.lathe(
        xy([0.08, 0, 0.09, 0.03, 0.09, 0.2, 0.05, 0.25, 0.05, 0.29]),
        [C.violet, C.violet, C.lilac, C.white],
        { sides: 7 },
      ),
    );
    // the ring that blows them
    s.block(0.1, 0.07, 0.07, C.yellow, { x: 0.29, y: 0.1 });
    s.put({ x: 0.37, y: 0.14, roll: Math.PI / 2 }, () =>
      s.torus(0.13, 0.04, C.yellow, { sides: 10, tube: 5, y: 0 }),
    );
  },
  parts: [
    [0.6, 0.18, 0.12],
    [0.74, 0.38, 0.075],
    [0.52, 0.43, 0.055],
  ].map(([x, y, r], i) => ({
    at: [x, y, 0],
    motion: { kind: 'bob', height: 0.04, period: 1.7 + i * 0.3, phase: i * 0.4 },
    build(s) {
      s.ball(r, C.foam, { sides: 8 });
      s.block(r * 0.5, r * 0.5, 0.03, C.white, { x: -r * 0.35, y: r * 0.2, z: r * 0.85 });
    },
  })),
});

/** a rocket along +y, its tail at the origin */
function rocketShell(s: Sculpt, c: Color) {
  s.at(0, 0, 0, () => s.cyl(0.085, 0.2, C.white, { sides: 8 }));
  s.at(0, 0.2, 0, () =>
    s.lathe(xy([0.12, 0, 0.12, 0.05, 0.07, 0.17, 0, 0.22]), [tone(c, 0.85), c, tone(c, 1.15)], {
      sides: 8,
    }),
  );
}

export const rocketLauncher = model('rocket-launcher', {
  tags: ['weapon', 'bazooka', 'explosion', 'shoot'],
  tint: C.red,
  free: true,
  build(s, { tint }) {
    s.at(-0.45, 0.2, 0, () =>
      alongX(s, () => {
        s.lathe(
          xy([0.17, 0, 0.11, 0.12, 0.11, 0.7, 0.15, 0.72, 0.15, 0.84]),
          [C.slate, C.olive, C.slate, C.slate],
          { sides: 9, cap: C.ink, base: C.ink },
        );
        for (const y of [0.22, 0.6]) band(s, 0.11, y, y + 0.06, C.yellow, 9);
        s.at(0, 0.78, 0, () => rocketShell(s, tint));
      }),
    );
    s.extrude(xy([-0.07, -0.18, 0.05, -0.18, 0.08, 0.12, -0.05, 0.12]), 0.1, C.dark);
    s.block(0.09, 0.2, 0.09, C.dark, { x: 0.24, y: -0.07 });
    s.block(0.06, 0.12, 0.06, C.dark, { x: 0, y: 0.29 });
    s.block(0.15, 0.11, 0.11, C.slate, { x: 0, y: 0.38 });
    s.glow(() =>
      s.put({ x: 0.078, y: 0.395, turn: Math.PI / 2 }, () => s.panel(0.08, 0.08, C.cyan)),
    );
  },
});

export const sword = model('sword', {
  tags: ['weapon', 'knight', 'steel', 'quest'],
  tint: C.blue,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      s.at(0, 0.13, 0, () => {
        s.extrude(both([0, 0, 0.1, 0, 0.1, 0.63, 0, 0.8]), 0.05, C.white, { side: C.white });
        s.extrude(both([0, 0, 0.035, 0, 0.035, 0.57, 0, 0.62]), 0.08, C.steel);
      });
      s.at(0, -0.1, 0, () => s.cyl(0.05, 0.18, tint, { sides: 6 }));
      s.block(0.4, 0.09, 0.12, C.yellow, { y: 0.07 });
      for (const x of [-0.2, 0.2]) s.block(0.09, 0.13, 0.14, C.gold, { x, y: 0.06 });
      s.at(0, -0.14, 0, () => s.ball(0.08, C.yellow, { sides: 6, rings: 4 }));
    }),
});

export const woodenSword = model('wooden-sword', {
  tags: ['weapon', 'toy', 'training', 'pirate'],
  tint: C.red,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      s.at(0, 0.12, 0, () =>
        s.extrude(both([0, 0, 0.09, 0, 0.09, 0.52, 0, 0.64]), 0.09, C.woodLight, { side: C.wood }),
      );
      s.block(0.05, 0.4, 0.11, C.straw, { y: 0.18 });
      s.block(0.34, 0.1, 0.13, C.wood, { y: 0.06, top: C.woodLight });
      s.at(0, -0.15, 0, () => s.cyl(0.055, 0.22, tint, { sides: 6 }));
      for (const y of [-0.09, 0]) s.at(0, y, 0, () => s.cyl(0.065, 0.035, C.white, { sides: 6 }));
    }),
});

export const handShield = model('hand-shield', {
  tags: ['shield', 'armour', 'knight', 'protect', 'team'],
  tint: C.blue,
  // a knight's, a round one of wood
  variants: 2,
  free: true,
  build(s, { tint, variant }) {
    // the grip behind it is at the origin
    s.beam([0, -0.13, -0.02], [0, 0.13, -0.02], 0.06, C.straw);
    for (const y of [-0.13, 0.09]) s.block(0.06, 0.05, 0.08, C.straw, { y, z: 0.02 });
    s.at(0, 0, 0.09, () => {
      if (variant === 1) {
        alongZ(s, () => {
          s.lathe(
            xy([0.36, -0.05, 0.4, -0.02, 0.4, 0.04, 0.33, 0.06]),
            [C.steel, C.steel, C.silver],
            { sides: 12, cap: tint, base: C.wood },
          );
          s.at(0, 0.06, 0, () =>
            s.lathe(xy([0.13, 0, 0.12, 0.04, 0.06, 0.09]), [C.steel, C.silver], {
              sides: 8,
              cap: C.white,
            }),
          );
        });
        for (let i = 0; i < 4; i++)
          s.roll((i * Math.PI) / 2, () => s.panel(0.09, 0.2, C.white, { y: 0.12, z: 0.072 }));
        return;
      }
      const line = both([0, -0.46, 0.2, -0.3, 0.33, -0.05, 0.35, 0.33, 0.17, 0.36, 0, 0.42]);
      plump(s, line, 0.1, C.silver, { k: 0.8, face: C.steel });
      s.at(0, 0, 0.05, () =>
        s.extrude(
          line.map(([x, y]): V2 => [x * 0.78, y * 0.78]),
          0.05,
          tint,
        ),
      );
      s.at(0, 0.02, 0.08, () => s.extrude(star(4, 0.22, 0.085), 0.05, C.yellow));
    });
  },
});

/** an arrow along +x, its nock at the origin */
function arrowFrom(s: Sculpt, c: Color) {
  s.cyl(0.03, 0.66, C.woodLight, { axis: 'x', sides: 5 });
  s.at(0.64, 0, 0, () => s.extrude(xy([0, -0.1, 0.22, 0, 0, 0.1, 0.05, 0]), 0.07, C.silver));
  for (const tilt of [0, Math.PI / 2])
    s.tilt(tilt, () =>
      s.extrude(xy([0.02, -0.11, 0.16, -0.11, 0.25, 0, 0.16, 0.11, 0.02, 0.11, 0.08, 0]), 0.03, c),
    );
}

export const bow = model('bow', {
  tags: ['weapon', 'archer', 'arrow', 'shoot', 'hunt'],
  tint: C.red,
  // relaxed, or drawn with an arrow on the string
  variants: 2,
  free: true,
  build(s, { tint, variant }) {
    const pull = variant ? -0.34 : -0.17;
    for (const k of [-1, 1]) {
      s.pipe(
        [
          [0.03, 0, 0],
          [0.02, 0.2 * k, 0],
          [-0.06, 0.38 * k, 0],
          [-0.17, 0.5 * k, 0],
          [-0.15, 0.58 * k, 0],
        ],
        0.05,
        C.wood,
        { sides: 5, r2: 0.03 },
      );
      s.beam([-0.17, 0.5 * k, 0], [pull, 0, 0], 0.025, C.white);
    }
    s.at(0.03, -0.1, 0, () => s.cyl(0.07, 0.2, tint, { sides: 6 }));
    if (variant) s.at(pull, 0, 0, () => arrowFrom(s, C.cyan));
  },
});

export const arrow = model('arrow', {
  tags: ['weapon', 'bow', 'ammo', 'shoot'],
  tint: C.red,
  free: true,
  // its middle at the origin: it turns around it in flight
  build: (s, { tint }) => s.at(-0.42, 0, 0, () => arrowFrom(s, tint)),
});

export const boomerang = model('boomerang', {
  tags: ['weapon', 'throw', 'return', 'toy'],
  tint: C.orange,
  free: true,
  build(s, { tint }) {
    s.put({ y: 0.34, tilt: -0.35 }, () => {
      const arm = [0, 0.02, 0.33, -0.26, 0.44, -0.24, 0.44, -0.12, 0.14, 0.26, 0, 0.3];
      s.extrude(both(arm), 0.09, tint);
      s.mirror((k) =>
        s.put({ x: 0.31, y: -0.08, roll: 0.73 }, () =>
          s.block(0.18, 0.07, 0.11, k > 0 ? C.white : C.cyan, { y: -0.035 }),
        ),
      );
    });
  },
});

export const slingshot = model('slingshot', {
  tags: ['weapon', 'toy', 'shoot', 'stone'],
  tint: C.red,
  free: true,
  build(s, { tint }) {
    s.at(0, -0.24, 0, () => s.cyl(0.065, 0.32, C.wood, { sides: 6 }));
    s.mirror(() => {
      s.pipe(
        [
          [0, 0.06, 0],
          [0.13, 0.15, 0],
          [0.2, 0.28, 0],
          [0.2, 0.42, 0],
        ],
        0.055,
        C.wood,
      );
      s.at(0.2, 0.34, 0, () => s.cyl(0.07, 0.06, tint, { sides: 6 }));
      s.beam([0.2, 0.37, -0.05], [0.05, 0.22, -0.2], 0.035, tint);
    });
    s.block(0.17, 0.12, 0.05, C.woodDark, { y: 0.16, z: -0.22 });
    s.at(0, 0.22, -0.15, () => s.ball(0.07, C.stone, { sides: 6, rings: 4 }));
  },
});

export const boxingGlove = model('boxing-glove', {
  tags: ['weapon', 'punch', 'box', 'sport'],
  tint: C.red,
  // in the hand; on a spring that shoots out
  variants: 2,
  free: true,
  build(s, { tint, variant }) {
    s.at(variant ? 0.42 : 0, 0, 0, () => {
      alongX(s, () => {
        s.lathe(xy([0.15, -0.1, 0.17, 0, 0.15, 0.09]), C.white, { sides: 9 });
        band(s, 0.165, -0.03, 0.02, tone(tint, 0.8), 9, 0.02);
      });
      s.at(0.27, 0.05, 0, () =>
        s.scaled([1.1, 0.95, 0.85], () => s.ball(0.25, tint, { sides: 9, rings: 6 })),
      );
      s.put({ x: 0.2, y: 0.14, z: 0.2, roll: -0.25 }, () =>
        s.scaled([1.5, 0.85, 0.8], () =>
          s.ball(0.115, mixColor(tint, C.white, 0.22), { sides: 7 }),
        ),
      );
    });
    if (!variant) return;
    s.block(0.09, 0.34, 0.3, C.wood, { x: -0.08, y: -0.17 });
    s.pipe(
      Array.from({ length: 13 }, (_, i): V3 => {
        const a = (i / 12) * Math.PI * 6;
        return [-0.04 + i * 0.032, Math.cos(a) * 0.12, Math.sin(a) * 0.12];
      }),
      0.03,
      C.steel,
      { sides: 4 },
    );
  },
});

// --- to throw, to drop -----------------------------------------------------------------------

export const snowball = model('snowball', {
  tags: ['throw', 'winter', 'snow', 'ice'],
  build(s, { rnd }) {
    s.at(0, 0.24, 0, () => s.ball(0.25, C.snow, { sides: 9, rings: 6 }));
    for (let i = 0; i < 6; i++)
      s.put({ y: 0.24, turn: i * 2.4 + rnd(), tilt: 0.5 + rnd() * 1.1 }, () =>
        s.at(0, 0.2, 0, () => s.ball(0.09, i % 2 ? 0xdcecff : C.white, { sides: 6, rings: 4 })),
      );
  },
});

export const tomato = model('tomato', {
  tags: ['throw', 'food', 'vegetable', 'stage', 'boo'],
  build(s) {
    s.lathe(
      xy([0.12, 0, 0.27, 0.08, 0.32, 0.22, 0.26, 0.37, 0.13, 0.43, 0, 0.4]),
      [0.85, 0.94, 1, 1.1, 0.8].map((k) => tone(C.red, k)),
      { sides: 9 },
    );
    s.ring(
      5,
      0,
      () =>
        s.sheet(
          [
            [0, 0.42, 0],
            [0.06, 0.46, 0.09],
            [0, 0.4, 0.27],
            [-0.06, 0.46, 0.09],
          ],
          C.green,
          C.leaf,
        ),
      0.3,
    );
    s.at(0, 0.42, 0, () => s.cyl(0.035, 0.1, C.leaf, { sides: 5 }));
    s.put({ y: 0.24, turn: -0.35 }, () => s.block(0.09, 0.08, 0.03, 0xffb0a8, { z: 0.3 }));
  },
});

export const waterBalloon = model('water-balloon', {
  tags: ['throw', 'water', 'summer', 'toy'],
  tint: C.blue,
  build(s, { tint }) {
    s.lathe(
      xy([0.1, 0, 0.25, 0.08, 0.29, 0.22, 0.22, 0.38, 0.08, 0.5, 0.04, 0.54]),
      [0.85, 0.95, 1, 1.12, 0.9].map((k) => tone(tint, k)),
      { sides: 9 },
    );
    s.at(0, 0.53, 0, () => s.cyl(0.035, 0.1, tone(tint, 0.85), { top: 0.1, sides: 7 }));
    s.put({ y: 0.24, turn: -0.35 }, () => shine(s, 0, 0.05, 0.25));
  },
});

export const grenade = model('grenade', {
  tags: ['throw', 'explosion', 'weapon', 'soldier'],
  tint: 0x5f9a3c,
  build(s, { tint }) {
    s.lathe(
      xy([
        0.13, 0, 0.21, 0.05, 0.24, 0.13, 0.2, 0.155, 0.2, 0.175, 0.25, 0.2, 0.25, 0.3, 0.2, 0.325,
        0.2, 0.345, 0.23, 0.37, 0.12, 0.48,
      ]),
      [0.85, 1, 0.6, 0.6, 1, 1, 0.6, 0.6, 1, 1.15].map((k) => tone(tint, k)),
      { sides: 8 },
    );
    s.at(0, 0.47, 0, () => s.cyl(0.09, 0.12, C.steel, { sides: 7, cap: C.silver }));
    s.pipe(
      [
        [0, 0.61, 0],
        [0.18, 0.59, 0],
        [0.3, 0.42, 0],
        [0.31, 0.2, 0],
      ],
      0.04,
      C.slate,
      { sides: 4 },
    );
    s.at(-0.18, 0.53, 0.03, () => washer(s, 0.055, 0.12, 0.05, C.yellow, 8));
  },
});

export const roundBomb = model('round-bomb', {
  tags: ['bomb', 'explosion', 'throw', 'pirate', 'fuse'],
  tint: 0x3d3560,
  build(s, { tint }) {
    s.at(0, 0.29, 0, () => s.ball(0.3, tint, { sides: 10, rings: 7 }));
    s.put({ y: 0.29, roll: -0.35 }, () =>
      s.at(0, 0.27, 0, () => s.cyl(0.11, 0.1, C.slate, { sides: 8, cap: C.steel })),
    );
    fuse(s, [
      [0.12, 0.63, 0],
      [0.18, 0.74, 0],
      [0.3, 0.78, 0],
    ]);
    s.put({ y: 0.29, turn: -0.4, tilt: -0.35 }, () => shine(s, 0, 0, 0.285));
  },
  parts: [spark([0.33, 0.79, 0])],
});

export const dynamite = model('dynamite', {
  tags: ['bomb', 'explosion', 'mine', 'western', 'fuse'],
  tint: C.red,
  build(s, { tint }) {
    s.ring(3, 0.115, () => s.cyl(0.105, 0.5, tint, { sides: 8, cap: C.sand }), 0.5);
    s.at(0, 0.17, 0, () => s.cyl(0.23, 0.13, C.dark, { sides: 9 }));
    s.block(0.17, 0.17, 0.05, C.yellow, { y: 0.15, z: 0.235 });
    fuse(s, [
      [0, 0.48, 0],
      [0.03, 0.62, 0],
      [0.13, 0.7, 0],
    ]);
  },
  parts: [spark([0.16, 0.72, 0])],
});

export const toyMine = model('toy-mine', {
  tags: ['mine', 'trap', 'explosion', 'drop'],
  tint: C.red,
  build(s, { tint }) {
    s.lathe(xy([0.4, 0, 0.42, 0.05, 0.36, 0.13, 0.24, 0.17]), [C.coal, C.slate, C.slate], {
      sides: 12,
      cap: C.steel,
    });
    s.ring(6, 0.375, () =>
      s.put({ y: 0.06, tilt: 0.75 }, () => s.cyl(0.055, 0.14, C.yellow, { top: 0.035, sides: 5 })),
    );
    s.at(0, 0.16, 0, () => s.cyl(0.17, 0.06, C.dark, { top: 0.14, sides: 8 }));
    s.at(0, 0.21, 0, () => s.dome(0.11, tone(tint, 0.55), { sides: 8 }));
  },
  parts: [
    {
      at: [0, 0.21, 0],
      motion: { kind: 'blink', period: 1, on: 0.6 },
      build: (s, { tint }) =>
        s.glow(() => {
          s.dome(0.125, tint, { sides: 8, base: false });
          s.put({ x: -0.03, y: 0.1, z: 0.07, tilt: -0.8 }, () =>
            s.disc(0.03, 0xffffff, { sides: 5 }),
          );
        }),
    },
  ],
});

export const bananaPeel = model('banana-peel', {
  tags: ['trap', 'slip', 'drop', 'kart', 'joke'],
  build(s) {
    s.at(0, 0.18, 0, () =>
      s.lathe(xy([0.13, 0, 0.1, 0.13, 0.045, 0.24]), [C.yellow, C.yellow], { sides: 5 }),
    );
    s.at(0, 0.4, 0, () => s.cyl(0.055, 0.09, C.woodDark, { sides: 5 }));
    s.ring(
      4,
      0,
      (i) => {
        const [w, long] = [0.12, i % 2 ? 0.42 : 0.5];
        // three widths, from the middle down to the tip
        const rows: [number, number, number][] = [
          [0.07, 0.3, 0.05],
          [w, 0.2, 0.24],
          [w * 0.8, 0.03, long - 0.06],
        ];
        const at = (k: number, side: number): V3 => [rows[k][0] * side, rows[k][1], rows[k][2]];
        s.sheet([at(1, -1), at(1, 1), at(0, 1), at(0, -1)], tone(C.yellow, 1.05), C.sand);
        s.sheet([at(2, -1), at(2, 1), at(1, 1), at(1, -1)], C.yellow, C.sand);
        s.sheet([[0, 0.02, long + 0.05], at(2, 1), at(2, -1)], C.gold, C.sand);
      },
      0.5,
    );
  },
});

export const oilCan = model('oil-can', {
  tags: ['oil', 'slip', 'garage', 'kart', 'workshop'],
  tint: C.red,
  build(s, { tint }) {
    s.lathe(
      xy([0.27, 0, 0.29, 0.04, 0.29, 0.22, 0.09, 0.42]),
      [tone(tint, 0.8), tint, tone(tint, 1.12)],
      { sides: 9, cap: C.steel },
    );
    band(s, 0.29, 0.08, 0.17, C.yellow, 9);
    s.pipe(
      [
        [0, 0.4, 0],
        [0.05, 0.55, 0],
        [0.34, 0.76, 0],
      ],
      0.065,
      C.steel,
      { sides: 6, r2: 0.035 },
    );
    s.pipe(
      [
        [-0.14, 0.34, 0],
        [-0.32, 0.42, 0],
        [-0.4, 0.26, 0],
        [-0.28, 0.08, 0],
      ],
      0.035,
      C.steel,
      { sides: 5 },
    );
    // a drop
    s.at(0.4, 0.62, 0, () => s.lathe(xy([0, -0.08, 0.055, -0.01, 0, 0.1]), C.ink, { sides: 6 }));
  },
});

export const creamPie = model('cream-pie', {
  tags: ['throw', 'food', 'cake', 'clown', 'joke'],
  tint: C.white,
  build(s, { tint }) {
    s.lathe(xy([0.26, 0, 0.4, 0.13, 0.43, 0.17, 0.36, 0.17]), [0xc98544, 0xd99a52, C.straw], {
      sides: 12,
    });
    s.at(0, 0.15, 0, () => s.dome(0.34, tint, { sides: 10, squash: 0.45 }));
    s.ring(8, 0.3, () =>
      s.at(0, 0.2, 0, () =>
        s.lathe(xy([0.09, 0, 0.085, 0.06, 0, 0.15]), tone(tint, 0.94), { sides: 6 }),
      ),
    );
    s.at(0, 0.27, 0, () => s.lathe(xy([0.12, 0, 0.1, 0.07, 0, 0.15]), tint, { sides: 7 }));
    s.at(0, 0.43, 0, () => s.ball(0.08, C.red, { sides: 7, rings: 5 }));
  },
});

// --- supplies --------------------------------------------------------------------------------

export const ammoBox = model('ammo-box', {
  tags: ['ammo', 'weapon', 'supply', 'loot'],
  // foam darts, shells, energy cells
  variants: 3,
  build(s, { variant }) {
    const c = [C.olive, 0x9a4038, C.slate][variant];
    const rim = tone(c, 1.25);
    s.block(0.66, 0.34, 0.42, c, { top: C.dark });
    s.block(0.7, 0.07, 0.46, rim, { y: 0.02 });
    // the rim of the open box
    for (const z of [-0.205, 0.205]) s.block(0.7, 0.08, 0.05, rim, { y: 0.3, z });
    for (const x of [-0.325, 0.325]) s.block(0.05, 0.08, 0.36, rim, { x, y: 0.3 });
    for (let i = 0; i < 6; i++)
      s.at(((i % 3) - 1) * 0.19, 0.335, i < 3 ? -0.09 : 0.09, () => {
        if (variant === 0) {
          s.cyl(0.07, 0.16, C.blue, { sides: 7 });
          s.at(0, 0.16, 0, () => s.dome(0.08, C.orange, { sides: 7, rings: 2 }));
        } else if (variant === 1) {
          s.cyl(0.08, 0.08, C.gold, { sides: 7 });
          s.at(0, 0.08, 0, () =>
            s.cyl(0.07, 0.13, C.red, { sides: 7, cap: mixColor(C.red, C.white, 0.4) }),
          );
        } else {
          s.glow(() => s.cyl(0.065, 0.15, C.cyan, { sides: 6 }));
          s.at(0, 0.15, 0, () => s.cyl(0.075, 0.05, C.silver, { sides: 6 }));
        }
      });
    s.at(0, 0.1, 0.212, () => {
      if (variant === 2)
        s.glow(() =>
          s.extrude(
            xy([-0.03, 0, 0.07, 0.11, 0.01, 0.11, 0.04, 0.2, -0.07, 0.08, -0.01, 0.08]),
            0.02,
            C.cyan,
          ),
        );
      else for (const x of [-0.12, 0, 0.12]) s.block(0.06, 0.16, 0.03, C.yellow, { x });
    });
  },
});

export const battery = model('battery', {
  tags: ['energy', 'power', 'charge', 'hud'],
  // full, half, nearly empty
  variants: 3,
  build(s, { variant }) {
    const c = [C.green, C.yellow, C.red][variant];
    s.lathe(xy([0.2, 0, 0.22, 0.03, 0.22, 0.09]), C.steel, { sides: 10 });
    s.at(0, 0.09, 0, () => s.cyl(0.18, 0.46, C.dark, { sides: 10 }));
    s.glow(() => {
      for (let i = 0; i < 3 - variant; i++)
        s.at(0, 0.115 + i * 0.145, 0, () => s.cyl(0.21, 0.105, c, { sides: 10 }));
    });
    s.at(0, 0.55, 0, () =>
      s.lathe(xy([0.22, 0, 0.22, 0.06, 0.18, 0.1]), [C.steel, C.silver], {
        sides: 10,
        cap: C.silver,
      }),
    );
    s.at(0, 0.65, 0, () => s.cyl(0.08, 0.07, C.yellow, { sides: 8 }));
  },
});

export const gear = model('gear', {
  tags: ['cog', 'machine', 'part', 'workshop', 'settings'],
  tint: C.steel,
  free: true,
  build() {},
  parts: [
    {
      at: [0, 0.4, 0],
      motion: { kind: 'spin', axis: 'z', speed: 0.8 },
      build(s, { tint }) {
        washer(s, 0.13, 0.29, 0.14, tint, 16);
        washer(s, 0.1, 0.18, 0.2, tone(tint, 0.7), 8);
        for (let i = 0; i < 6; i++)
          s.roll((i / 6) * Math.PI * 2, () =>
            s.extrude(both([0, 0.25, 0.115, 0.25, 0.08, 0.4, 0, 0.4]), 0.13, tone(tint, 0.94)),
          );
      },
    },
  ],
});

export const fuelCan = model('fuel-can', {
  tags: ['fuel', 'petrol', 'kart', 'garage', 'supply', 'fire'],
  tint: C.red,
  build(s, { tint }) {
    const dark = tone(tint, 0.72);
    s.block(0.56, 0.58, 0.28, tint, { bevel: 0.06, top: tone(tint, 1.1) });
    for (const turn of [0, Math.PI])
      s.turn(turn, () => {
        for (const k of [-1, 1])
          s.put({ y: 0.27, z: 0.145 + k * 0.004, roll: 0.75 * k }, () =>
            s.block(0.08, 0.5, 0.025, dark, { y: -0.25 }),
          );
      });
    for (const x of [-0.17, 0.05]) s.block(0.06, 0.13, 0.09, dark, { x, y: 0.57 });
    s.block(0.28, 0.06, 0.09, dark, { x: -0.06, y: 0.69 });
    s.put({ x: 0.2, y: 0.54, roll: -0.6 }, () => {
      s.cyl(0.06, 0.2, C.yellow, { sides: 7 });
      s.at(0, 0.18, 0, () => s.cyl(0.08, 0.07, C.dark, { sides: 7 }));
    });
  },
});

// --- party, prizes, little things ------------------------------------------------------------

export const gift = model('gift', {
  tags: ['present', 'party', 'birthday', 'christmas', 'surprise'],
  tint: C.pink,
  // a cube, a flat one, a tall one
  variants: 3,
  build(s, { tint, variant }) {
    const [w, h, ribbon] = (
      [
        [0.56, 0.4, C.yellow],
        [0.7, 0.24, C.white],
        [0.4, 0.58, C.cyan],
      ] as const
    )[variant];
    s.block(w, h, w, tint);
    s.block(w + 0.06, 0.12, w + 0.06, tone(tint, 1.12), { y: h });
    s.block(0.12, h + 0.135, w + 0.09, ribbon);
    s.block(w + 0.09, h + 0.13, 0.12, tone(ribbon, 0.96));
    // the bow
    s.at(0, h + 0.13, 0, () => {
      s.mirror(() =>
        s.put({ roll: -0.75, turn: 0.4 }, () =>
          s.extrude(
            xy([-0.03, 0, 0.03, 0, 0.12, 0.15, 0.09, 0.27, -0.03, 0.3, -0.1, 0.2]),
            0.12,
            ribbon,
          ),
        ),
      );
      s.block(0.13, 0.11, 0.15, tone(ribbon, 0.82));
    });
  },
});

export const balloon = model('balloon', {
  tags: ['party', 'birthday', 'fair', 'float'],
  tint: C.red,
  // round, a heart, a star
  variants: 3,
  free: true,
  build() {},
  parts: [
    {
      // the hand holds the string at the origin
      at: [0, 0, 0],
      motion: [
        { kind: 'sway', angle: 0.1, period: 3 },
        { kind: 'bob', height: 0.04, period: 2.2 },
      ],
      build(s, { tint, variant }) {
        s.pipe(
          [
            [0, 0, 0],
            [0.04, 0.22, 0],
            [-0.03, 0.42, 0],
            [0, 0.62, 0],
          ],
          0.02,
          C.white,
          { sides: 4 },
        );
        s.at(0, 0.6, 0, () => s.cyl(0.075, 0.09, tone(tint, 0.8), { top: 0.02, sides: 6 }));
        if (variant === 0) {
          s.lathe(
            xy([0.03, 0.66, 0.16, 0.74, 0.27, 0.9, 0.3, 1.06, 0.24, 1.23, 0.12, 1.32, 0, 1.34]),
            [0.82, 0.92, 1, 1.05, 1.12, 1.16].map((k) => tone(tint, k)),
            { sides: 10 },
          );
          s.put({ y: 1.06, turn: -0.4 }, () => shine(s, 0, 0.03, 0.26));
          return;
        }
        s.at(0, variant === 1 ? 1 : 0.99, 0, () => {
          plump(s, variant === 1 ? heartOf(1.05) : star(5, 0.42, 0.22), 0.32, tint, { k: 0.6 });
          shine(s, -0.1, 0.08, 0.16, 0.8);
        });
      },
    },
  ],
});

export const partyHat = model('party-hat', {
  tags: ['party', 'birthday', 'hat', 'wear'],
  tint: C.pink,
  build(s, { tint }) {
    const n = 5;
    s.lathe(
      Array.from({ length: n + 1 }, (_, i): V2 => [0.27 * (1 - i / n) + 0.02, (i / n) * 0.64]),
      Array.from({ length: n }, (_, i) => (i % 2 ? C.yellow : tint)),
      { sides: 10 },
    );
    s.torus(0.27, 0.045, C.white, { sides: 10, tube: 5, y: 0.03 });
    s.at(0, 0.67, 0, () => s.ball(0.1, C.cyan, { sides: 7 }));
  },
});

export const crownItem = model('crown-item', {
  tags: ['crown', 'king', 'queen', 'winner', 'leader', 'gold'],
  variants: 3,
  free: true,
  build() {},
  parts: hover(
    (s, { variant }) => {
      const [light, mid, dark] = METALS[variant];
      const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
      s.at(0, -0.2, 0, () => {
        s.lathe(
          xy([0.3, 0.12, 0.28, 0, 0.34, 0, 0.35, 0.12, 0.3, 0.12]),
          [dark, dark, mid, light],
          { sides: 10, phase: 0, cap: false, base: false },
        );
        // five points that lean out a little, a gem below each
        const q = Math.PI / 5;
        for (let i = 0; i < 5; i++) {
          const a = i * 2 * q;
          const [top, foot] = [at(a, 0.41, 0.47), at(a, 0.345, 0.12)];
          const [l, r] = [at(a - q, 0.345, 0.12), at(a + q, 0.345, 0.12)];
          const [l2, r2] = [at(a - q, 0.36, 0.21), at(a + q, 0.36, 0.21)];
          s.sheet([foot, r, r2, top], mid, dark);
          s.sheet([l, foot, top, l2], light, dark);
          s.at(...top, () => s.ball(0.06, light, { sides: 6, rings: 4 }));
          s.turn(a, () =>
            s.at(0, 0.15, 0.36, () =>
              plump(s, xy([0, -0.09, 0.07, 0, 0, 0.09, -0.07, 0]), 0.08, [C.red, C.cyan][i % 2]),
            ),
          );
        }
        s.at(0, 0.04, 0, () => s.dome(0.29, tone(C.red, 0.75), { sides: 10, squash: 0.8 }));
      });
    },
    { y: 0.42, spin: 1 },
  ),
});

export const medal = model('medal', {
  tags: ['prize', 'winner', 'rank', 'first', 'sport', 'gold', 'silver', 'bronze'],
  tint: C.red,
  // first, second, third
  variants: 3,
  free: true,
  build(s, { variant, tint }) {
    const [light, mid, dark] = METALS[variant];
    s.at(0, 0.27, 0, () => {
      s.mirror((k) =>
        s.at(0, 0, k * 0.02, () => {
          s.extrude(
            xy([-0.06, 0.2, 0.1, 0.2, 0.28, 0.6, 0.1, 0.6]),
            0.05,
            tone(tint, k > 0 ? 1 : 0.8),
          );
          s.extrude(xy([-0.005, 0.2, 0.045, 0.2, 0.22, 0.605, 0.16, 0.605]), 0.066, C.white);
        }),
      );
      alongZ(s, () =>
        s.lathe(
          xy([0.23, -0.07, 0.27, -0.03, 0.27, 0.03, 0.23, 0.07, 0.19, 0.07, 0.19, 0.045]),
          [mid, mid, mid, light, dark],
          { sides: 12, cap: mid },
        ),
      );
      s.at(0, -0.125, 0.047, () =>
        s.label(String(variant + 1), 0.05, variant === 1 ? C.navy : C.woodDark, { d: 0.02 }),
      );
    });
  },
});

export const trophyCup = model('trophy-cup', {
  tags: ['prize', 'winner', 'cup', 'champion', 'sport'],
  variants: 3,
  build(s, { variant }) {
    const [light, mid, dark] = METALS[variant];
    s.block(0.4, 0.14, 0.4, C.dark, { top: C.coal });
    s.block(0.22, 0.07, 0.02, light, { y: 0.04, z: 0.205 });
    s.at(0, 0.14, 0, () => {
      s.lathe(
        xy([
          0.15, 0, 0.13, 0.04, 0.05, 0.09, 0.05, 0.16, 0.13, 0.2, 0.23, 0.32, 0.27, 0.56, 0.3, 0.58,
          0.3, 0.63, 0.25, 0.63, 0.22, 0.45,
        ]),
        [dark, mid, dark, mid, mid, mid, light, light, light, dark],
        { sides: 10, cap: dark },
      );
      s.mirror(() =>
        s.pipe(
          [
            [0.26, 0.54, 0],
            [0.4, 0.55, 0],
            [0.42, 0.4, 0],
            [0.32, 0.29, 0],
            [0.2, 0.27, 0],
          ],
          0.035,
          light,
          { sides: 5 },
        ),
      );
      s.put({ y: 0.43, z: 0.25, tilt: 0.12 }, () => s.extrude(star(5, 0.12, 0.057), 0.05, C.white));
    });
  },
});

export const ticket = model('ticket', {
  tags: ['cinema', 'fair', 'entry', 'raffle', 'prize'],
  tint: C.orange,
  free: true,
  build(s, { tint }) {
    s.put({ y: 0.3, tilt: -0.3, roll: 0.22 }, () => {
      s.extrude(
        both([
          0, -0.22, 0.4, -0.22, 0.4, -0.08, 0.33, -0.05, 0.33, 0.05, 0.4, 0.08, 0.4, 0.22, 0, 0.22,
        ]),
        0.05,
        tint,
      );
      for (const turn of [0, Math.PI])
        s.turn(turn, () => {
          s.at(0, 0, 0.032, () => {
            for (const y of [-0.185, 0.155]) s.panel(0.7, 0.03, C.white, { y });
            for (let i = 0; i < 4; i++)
              s.panel(0.035, 0.045, C.white, { x: 0.19, y: -0.13 + i * 0.07 });
          });
          s.at(-0.08, 0, 0.02, () => s.extrude(star(5, 0.15, 0.07), 0.05, C.white));
        });
    });
  },
});

export const dice = model('dice', {
  tags: ['die', 'luck', 'board game', 'random'],
  tint: C.white,
  // the number on top
  variants: 6,
  build(s, { variant, tint }) {
    const top = variant + 1;
    const [front, right] = [1, 2, 3].filter((v) => v !== top && v !== 7 - top);
    const [r, g, b] = tint;
    const pip = r * 0.3 + g * 0.6 + b * 0.1 > 0.55 ? C.dark : C.white;
    const h = 0.25;
    const face = (n: number) => {
      const q = 0.125;
      const at: V2[] = [];
      if (n % 2) at.push([0, 0]);
      if (n > 1) at.push([-q, q], [q, -q]);
      if (n > 3) at.push([q, q], [-q, -q]);
      if (n > 5) at.push([-q, 0], [q, 0]);
      for (const [x, y] of at)
        s.disc(n === 1 ? 0.09 : 0.06, n === 1 && pip === C.dark ? C.red : pip, {
          sides: 8,
          x,
          y,
          z: h + 0.01,
        });
    };
    s.at(0, h, 0, () => {
      // three slabs through each other: a cube without its sharp corners
      const [w, e] = [2 * h, 0.035];
      const n = w - 2 * e;
      s.block(w, n, n, tone(tint, 0.94), { y: -h + e });
      s.block(n, w, n, tone(tint, 0.94), { y: -h, top: tint });
      s.block(n, n, w, tone(tint, 0.98), { y: -h + e });
      face(front);
      s.turn(Math.PI, () => face(7 - front));
      s.turn(Math.PI / 2, () => face(right));
      s.turn(-Math.PI / 2, () => face(7 - right));
      s.tilt(-Math.PI / 2, () => face(top));
      s.tilt(Math.PI / 2, () => face(7 - top));
    });
  },
});

export const camera = model('camera', {
  tags: ['photo', 'picture', 'reporter', 'tourist'],
  tint: C.orange,
  build(s, { tint }) {
    s.block(0.72, 0.42, 0.24, C.dark, { bevel: 0.03 });
    s.block(0.735, 0.2, 0.255, tint, { y: 0.08 });
    s.block(0.26, 0.12, 0.2, C.silver, { y: 0.41, bevel: 0.03 });
    s.at(-0.24, 0.41, 0, () => s.cyl(0.07, 0.06, C.red, { sides: 7 }));
    s.at(0.25, 0.41, 0, () => s.cyl(0.085, 0.05, C.steel, { sides: 8 }));
    s.at(0, 0.19, 0.11, () => {
      alongZ(s, () =>
        s.lathe(
          xy([0.19, 0, 0.19, 0.1, 0.16, 0.1, 0.16, 0.2, 0.12, 0.2, 0.1, 0.15]),
          [C.silver, C.silver, C.coal, C.slate, C.ink],
          { sides: 12, cap: C.blue },
        ),
      );
      s.disc(0.04, C.foam, { x: -0.03, y: 0.035, z: 0.16, sides: 6 });
    });
    s.glow(() => s.panel(0.16, 0.06, 0xfff0b8, { y: 0.43, z: 0.108 }));
  },
});

export const photo = model('photo', {
  tags: ['picture', 'memory', 'camera', 'clue'],
  // a beach, a friend, mountains at night
  variants: 3,
  free: true,
  build(s, { variant }) {
    const art = [
      [
        'oooooooo',
        'oooyyooo',
        'ooyyyyoo',
        'ttyyyytt',
        'bbbbbbbb',
        'bcbbbcbb',
        'ssssbbbb',
        'ssssssss',
      ],
      [
        'cccccccc',
        'cchhhhcc',
        'chhhhhhc',
        'chffffhc',
        'cfeffefc',
        'cffffffc',
        'ccffffcc',
        'tttttttt',
      ],
      [
        'nnnnnnwn',
        'nwnnnnnn',
        'nnnwnnnn',
        'nnwwwnnn',
        'nnlllnwn',
        'nlllllln',
        'llllllll',
        'gggggggg',
      ],
    ][variant];
    const colors = {
      y: C.yellow,
      o: C.orange,
      w: C.white,
      b: C.water,
      c: C.foam,
      s: C.sand,
      h: C.woodDark,
      f: C.skin,
      e: C.ink,
      t: C.pink,
      n: C.navy,
      l: C.lilac,
      g: C.moss,
    };
    s.put({ tilt: -0.3, roll: 0.1 }, () => {
      s.block(0.56, 0.68, 0.045, C.white);
      s.at(0, 0.18, 0, () => s.pixels(art, 0.056, colors, { z: 0.032 }));
    });
  },
});

export const binoculars = model('binoculars', {
  tags: ['look', 'spy', 'explorer', 'view', 'safari'],
  tint: C.olive,
  build(s, { tint }) {
    s.mirror(() =>
      s.at(0.18, 0.18, 0, () => {
        alongZ(s, () => {
          s.lathe(
            xy([
              0.09, -0.36, 0.11, -0.34, 0.11, -0.26, 0.09, -0.24, 0.12, -0.05, 0.17, 0.05, 0.17,
              0.24, 0.13, 0.24, 0.13, 0.2,
            ]),
            [C.dark, C.dark, C.dark, tint, tint, tint, C.slate, C.ink],
            { sides: 10, cap: C.water },
          );
          band(s, 0.17, 0.15, 0.245, C.dark, 10);
        });
        s.panel(0.05, 0.1, C.foam, { x: -0.05, y: 0, z: 0.21 });
      }),
    );
    s.block(0.16, 0.1, 0.24, C.dark, { y: 0.14, z: -0.02 });
    s.at(0, 0.24, -0.1, () => alongZ(s, () => s.cyl(0.055, 0.14, C.yellow, { sides: 7 })));
  },
});

export const flashlight = model('flashlight', {
  tags: ['light', 'torch', 'night', 'dark', 'search'],
  tint: C.yellow,
  free: true,
  build(s, { tint }) {
    alongX(s, () => {
      s.lathe(
        xy([
          0.07, -0.2, 0.09, -0.17, 0.09, 0.26, 0.17, 0.4, 0.18, 0.4, 0.18, 0.5, 0.15, 0.5, 0.13,
          0.46,
        ]),
        [C.dark, tint, tint, C.dark, C.dark, C.slate, C.silver],
        { sides: 9, cap: false },
      );
      s.put({ y: 0.47, tilt: -Math.PI / 2 }, () =>
        s.glow(() => s.disc(0.145, 0xfff0b8, { sides: 9 })),
      );
      for (const y of [-0.12, -0.05]) band(s, 0.09, y, y + 0.035, C.dark, 9);
    });
    s.block(0.12, 0.05, 0.07, C.red, { x: 0.1, y: 0.07 });
  },
});

export const phone = model('phone', {
  tags: ['call', 'screen', 'message', 'modern'],
  tint: C.blue,
  free: true,
  build(s, { tint }) {
    const apps = [C.pink, C.yellow, C.white, C.green, C.orange, C.cyan];
    s.put({ tilt: -0.25, roll: -0.08 }, () => {
      s.block(0.44, 0.78, 0.09, C.dark, { bevel: 0.03 });
      s.glow(() => {
        s.panel(0.37, 0.64, tint, { y: 0.08, z: 0.055 });
        s.panel(0.37, 0.08, C.navy, { y: 0.64, z: 0.06 });
        apps.forEach((c, i) =>
          s.panel(0.11, 0.11, c, {
            x: (i % 2 ? 1 : -1) * 0.085,
            y: 0.13 + Math.floor(i / 2) * 0.165,
            z: 0.06,
          }),
        );
      });
      s.turn(Math.PI, () => s.block(0.13, 0.13, 0.03, C.slate, { x: 0.1, y: 0.57, z: 0.05 }));
    });
  },
});

export const letter = model('letter', {
  tags: ['mail', 'post', 'envelope', 'message', 'love'],
  tint: C.red,
  free: true,
  build(s, { tint }) {
    s.put({ y: 0.02, tilt: -0.3 }, () => {
      s.block(0.76, 0.5, 0.06, C.bone, { top: C.white });
      s.at(0, 0, 0.03, () => {
        s.extrude(xy([-0.37, 0.01, 0.37, 0.01, 0, 0.3]), 0.03, C.white);
        s.extrude(xy([-0.37, 0.49, 0, 0.17, 0.37, 0.49]), 0.07, C.white, { side: C.lilac });
        s.at(0, 0.2, 0.03, () => s.extrude(heartOf(0.36), 0.06, tint));
      });
    });
  },
});

export const scroll = model('scroll', {
  tags: ['paper', 'quest', 'magic', 'old', 'message'],
  tint: C.red,
  free: true,
  build(s, { tint }) {
    s.put({ y: 0.08, tilt: -0.3 }, () => {
      s.block(0.5, 0.56, 0.04, C.sand);
      for (const y of [0, 0.56]) {
        s.at(-0.29, y, 0.03, () =>
          s.cyl(0.085, 0.58, C.straw, { axis: 'x', sides: 8, cap: C.sand }),
        );
        s.at(-0.36, y, 0.03, () => s.cyl(0.045, 0.72, C.woodDark, { axis: 'x', sides: 6 }));
      }
      for (const [y, w] of [
        [0.4, 0.34],
        [0.31, 0.38],
        [0.22, 0.26],
      ])
        s.panel(w, 0.05, C.wood, { y, x: (w - 0.38) / 2, z: 0.03 });
      s.at(0.12, 0.17, 0.03, () => alongZ(s, () => s.cyl(0.08, 0.04, tint, { sides: 7 })));
    });
  },
});

export const book = model('book', {
  tags: ['read', 'magic', 'spell', 'school', 'library'],
  tint: C.violet,
  free: true,
  build(s, { tint }) {
    s.put({ tilt: -0.25, turn: -0.15 }, () => {
      for (const z of [-0.12, 0.12]) s.block(0.56, 0.72, 0.045, tint, { z });
      s.block(0.06, 0.72, 0.2, tone(tint, 0.8), { x: -0.25 });
      s.block(0.47, 0.64, 0.19, C.bone, { x: 0.01, y: 0.04, top: C.white });
      s.at(0, 0, 0.142, () => {
        s.at(0.03, 0.37, 0, () => s.extrude(star(5, 0.18, 0.085), 0.05, C.yellow));
        for (const y of [0, 0.62]) s.block(0.11, 0.1, 0.02, C.gold, { x: 0.225, y });
        s.block(0.05, 0.72, 0.012, tone(tint, 0.75), { x: -0.2 });
      });
      // a ribbon between the pages
      s.block(0.07, 0.12, 0.03, C.red, { x: 0.12, y: -0.07, z: 0.02 });
    });
  },
});

export const crystalBall = model('crystal-ball', {
  tags: ['magic', 'fortune', 'future', 'witch', 'fair'],
  tint: C.violet,
  build(s, { tint }) {
    s.lathe(xy([0.27, 0, 0.27, 0.05, 0.17, 0.11, 0.22, 0.19]), [C.gold, C.yellow, C.gold], {
      sides: 9,
      cap: C.dark,
    });
    s.at(0, 0.43, 0, () => s.ball(0.29, tint, { sides: 11, rings: 7 }));
    s.put({ y: 0.43, turn: -0.4, tilt: -0.35 }, () => s.glow(() => shine(s, 0, 0.02, 0.275)));
  },
  // sparks that go round on the glass
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0.43, 0],
    motion: { kind: 'spin', speed: 0.9 },
    build(s, { tint }) {
      s.put({ turn: 0.5 + i * 2.1, tilt: [0.25, -0.2, 0.05][i] }, () =>
        s.at(0, 0, 0.285, () =>
          s.glow(() =>
            s.extrude(star(4, 0.12 - i * 0.02, 0.035), 0.03, mixColor(tint, C.white, 0.75)),
          ),
        ),
      );
    },
  })),
});

export const magicWand = model('magic-wand', {
  tags: ['magic', 'spell', 'fairy', 'star', 'weapon'],
  tint: C.yellow,
  free: true,
  build: (s, { tint }) =>
    held(s, () => {
      s.at(0, -0.14, 0, () => s.cyl(0.05, 0.16, C.white, { sides: 6 }));
      s.at(0, 0.02, 0, () => s.cyl(0.045, 0.44, C.violet, { sides: 6 }));
      s.at(0, 0.42, 0, () => s.cyl(0.055, 0.06, C.white, { sides: 6 }));
      s.put({ y: 0.62, roll: Math.PI / 4 }, () =>
        s.glow(() => plump(s, star(5, 0.24, 0.115), 0.14, tint)),
      );
    }),
  parts: [
    [0.74, 0.64, 0.09],
    [0.2, 0.66, 0.07],
    [0.62, 0.14, 0.065],
  ].map(([x, y, r], i) => ({
    at: [x, y, 0.05],
    motion: { kind: 'pulse', amount: 0.45, period: 1.3, phase: i * 0.33 },
    build: (s) => s.glow(() => s.extrude(star(4, r, r * 0.35), 0.03, C.white)),
  })),
});

export const letterTile = model('letter-tile', {
  tags: ['word', 'alphabet', 'text', 'spell', 'quiz'],
  tint: C.sand,
  // A … Z
  variants: 26,
  free: true,
  build(s, { variant, tint }) {
    const rows = textRows(String.fromCharCode(65 + variant));
    s.tilt(-0.3, () => {
      s.block(0.56, 0.56, 0.14, tone(tint, 0.86), { top: tone(tint, 1.05) });
      s.panel(0.5, 0.5, tint, { y: 0.03, z: 0.08 });
      s.at(0, 0.09, 0, () => s.pixels(rows, 0.076, { '#': C.purple }, { z: 0.08, d: 0.025 }));
    });
  },
});

/** things side by side from (x0, z) to (x1, z), all looking the same way */
const row = (
  models: Model[],
  x0: number,
  x1: number,
  z: number,
  o: Partial<Placed> = {},
): Placed[] =>
  models.map((m, i) => ({
    model: m,
    x: models.length > 1 ? x0 + ((x1 - x0) * i) / (models.length - 1) : (x0 + x1) / 2,
    z,
    ...o,
  }));

const SCENES: SceneDef[] = [
  {
    id: 'treasure',
    title: 'Schatzkammer',
    size: 3.4,
    ground: 0x4a3a5a,
    sky: 0x1a1230,
    night: true,
    view: { yaw: 0.35, pitch: 0.42, dist: 7 },
    items: [
      { model: chest, x: 0, z: -0.5, variant: 1, scale: 1.5, turn: 0.1 },
      { model: crownItem, x: 0, y: 1.25, z: -0.6, scale: 1.1 },
      { model: coinStack, x: -1.35, z: 0.1, scale: 1.3 },
      { model: coinStack, x: 1.35, z: 0.2, scale: 1.3, turn: 1.9, seed: 3 },
      { model: coinStack, x: 0.55, z: 1.05, turn: 0.8, seed: 5, variant: 1 },
      { model: coinStack, x: -2.2, z: 1.1, turn: 2.6, seed: 7, variant: 2 },
      { model: goldBar, x: -1.6, z: -1.2, variant: 1, scale: 1.4, turn: 0.3 },
      { model: goldBar, x: 1.9, z: -1, variant: 1, scale: 1.4, turn: -0.4 },
      { model: goldBar, x: -0.45, z: 1.35, turn: 0.5 },
      { model: moneyBag, x: 2.45, z: 0.35, scale: 1.2, turn: 0.2 },
      { model: moneyBag, x: -2.5, z: -0.2, scale: 1.2, turn: 0.6 },
      { model: pearl, x: -1.35, z: 1.4, scale: 1.1, turn: 0.4 },
      { model: treasureMap, x: 1.55, z: 1.5, scale: 1.1, turn: 0.2 },
      { model: roundBomb, x: 2.6, z: 1.5 },
      { model: ropeCoil, x: 2.7, z: -0.7 },
      { model: shovel, x: -2.7, y: 0.35, z: -1.2, scale: 1.2, turn: 0.3 },
      { model: compass, x: 0.3, z: 1.9, turn: 0.3 },
      { model: gem, x: -2, y: 0.9, z: -1.2, variant: 0 },
      { model: gem, x: -1, y: 1.05, z: -1.8, variant: 1 },
      { model: gem, x: 0, y: 1.85, z: -1.4, variant: 2 },
      { model: gem, x: 1, y: 1.05, z: -1.8, variant: 3 },
      { model: gem, x: 1.95, y: 0.9, z: -1.2, variant: 4 },
      { model: key, x: -0.35, y: 0.1, z: 2.3, turn: -0.4 },
      { model: coin, x: -0.95, y: 0.1, z: 2.3, turn: -0.6 },
      { model: coin, x: 1, y: 0.1, z: 2.4, turn: -0.4, variant: 1 },
      { model: handLantern, x: -2.75, z: 0.7, scale: 1.2 },
      { model: handLantern, x: 2.2, z: 1.0, scale: 1.1, tint: C.teal },
      { model: lantern, x: -2.9, z: -2.2 },
      { model: lantern, x: 2.9, z: -2.2 },
      { model: barrel, x: -2.1, z: -2.3 },
      { model: barrel, x: 2.1, z: -2.4 },
    ],
  },
  {
    id: 'power-ups',
    title: 'Power-ups',
    size: 3.6,
    ground: 0x3e2d72,
    sky: 0x1f2f6b,
    night: true,
    view: { yaw: 0, pitch: 0.3, dist: 7.9 },
    items: [
      { model: mysteryBox, x: 0, y: 1.75, z: -1.6, scale: 1.3, turn: 0.25 },
      { model: mysteryBox, x: -1.7, y: 1.65, z: -1.6, turn: 0.1, tint: C.pink },
      { model: mysteryBox, x: 1.7, y: 1.65, z: -1.6, turn: -0.9, tint: C.blue },
      ...row([powerSpeed, powerShield, powerMagnet, powerDouble, powerStar], -2.4, 2.4, -0.9, {
        y: 1.15,
        turn: -0.3,
        scale: 1.15,
      }),
      ...row(
        [powerGiant, powerTiny, powerGhost, powerFreeze, powerFire, powerLightning],
        -2.6,
        2.6,
        0.25,
        {
          y: 0.5,
          turn: -0.3,
          scale: 1.1,
        },
      ),
      ...row([powerClock, powerBomb, powerJump, powerSwap, powerLuck], -2.2, 2.2, 1.2, {
        y: -0.1,
        turn: -0.3,
        scale: 1.1,
      }),
      { model: battery, x: -3.1, z: -0.6, scale: 1.3 },
      { model: battery, x: 3.1, z: -0.6, scale: 1.3, variant: 1 },
      { model: heart, x: -2.95, y: 0, z: 0.7, turn: -0.6, scale: 1.1 },
      { model: heart, x: 2.95, y: 0, z: 0.7, turn: -0.6, variant: 2, scale: 1.1 },
    ],
  },
  {
    id: 'picnic',
    title: 'Picknick',
    size: 3.4,
    ground: C.grass,
    sky: 0x8ac8e8,
    view: { yaw: 0.45, pitch: 0.5, dist: 6.6 },
    items: [
      { model: crate, x: -1.1, z: -1, scale: 0.9, turn: 0.1 },
      { model: crate, x: 0, z: -1.15, scale: 0.9, turn: -0.05 },
      { model: crate, x: 1.1, z: -1, scale: 0.9, turn: 0.2 },
      { model: burger, x: 0, y: 0.9, z: -1.1, scale: 1.3 },
      { model: iceCream, x: -1.35, y: 0.9, z: -1.05 },
      { model: iceCream, x: -0.85, y: 0.9, z: -0.95, variant: 1 },
      { model: creamPie, x: 1.1, y: 0.9, z: -1 },
      { model: drinkCan, x: -0.6, z: 0.05, scale: 1.1 },
      { model: drinkCan, x: -0.1, z: 0.2, tint: C.blue, scale: 1.1, turn: 0.6 },
      { model: drinkCan, x: 0.4, z: 0, tint: C.green, scale: 1.1, turn: 0.2 },
      { model: pizzaSlice, x: 1.3, z: 0.3, scale: 1.3, turn: 0.3 },
      { model: donut, x: -1.5, z: 0.4, scale: 1.2, turn: 0.5 },
      { model: donut, x: -2.2, z: 0.1, scale: 1.1, turn: 0.4, tint: 0x8a5230, seed: 4 },
      { model: banana, x: 0.7, z: 1.1, scale: 1.1, turn: 0.4 },
      { model: apple, x: -0.2, z: 1.2, scale: 1.1 },
      { model: apple, x: 2.2, z: 1, variant: 1, turn: 1 },
      { model: tomato, x: 1.6, z: 1.7 },
      { model: drumstick, x: -1.1, z: 1.5, scale: 1.2, turn: 0.3 },
      { model: coffeeMug, x: 2.3, z: -0.3, scale: 1.2, tint: C.pink },
      { model: coffeeMug, x: -2.4, z: 1.3, scale: 1.1, turn: 2.6 },
      { model: potion, x: -2.5, z: -0.9, tint: C.pink },
      { model: potion, x: -2.1, z: -1.5, variant: 1, tint: C.cyan },
      { model: potion, x: -2.8, z: -1.6, variant: 2, tint: C.green },
      { model: balloon, x: -0.55, y: 0.85, z: -1.5, scale: 1.1 },
      { model: balloon, x: 0.6, y: 0.85, z: -1.5, scale: 1.1, variant: 1, tint: C.pink },
      { model: landingNet, x: 2.6, y: 0.25, z: -1.3, scale: 1.2, turn: 0.3 },
      { model: waterGun, x: 0.6, y: 0.22, z: 2.1, turn: 0.4 },
      { model: waterBalloon, x: -0.4, z: 2.2 },
      { model: waterBalloon, x: -0.9, z: 2.4, tint: C.orange, scale: 0.9 },
      { model: bananaPeel, x: 2.6, z: 2.1, turn: 0.4 },
    ],
  },
  {
    id: 'armoury',
    title: 'Waffenkammer',
    size: 3.6,
    ground: 0x6a6480,
    sky: 0x2a2140,
    view: { yaw: 0.25, pitch: 0.42, dist: 7.6 },
    items: [
      { model: crate, x: -2.2, z: -1.7, variant: 2 },
      { model: crate, x: -1.1, z: -1.85, variant: 2, turn: 0.08 },
      { model: crate, x: 0, z: -1.9, variant: 1 },
      { model: crate, x: 1.1, z: -1.85, variant: 2, turn: -0.06 },
      { model: crate, x: 2.2, z: -1.7, variant: 2 },
      ...row([rocketLauncher, blasterRifle, shotgunBlaster], -2, 2, -1.6, {
        y: 1.3,
        scale: 1.25,
        turn: 0.1,
      }),
      ...row([blasterPistol, bubbleGun, waterGun], -2, 1.8, -0.3, {
        y: 0.35,
        scale: 1.25,
        turn: 0.15,
      }),
      ...row([axe, sword, woodenSword, pickaxe], -2.6, 1.2, 0.8, {
        y: 0.3,
        scale: 1.1,
        turn: 0.15,
      }),
      { model: handShield, x: 2.7, y: 0.55, z: -0.4, scale: 1.2, turn: -0.2 },
      {
        model: handShield,
        x: 2.75,
        y: 0.45,
        z: 0.8,
        variant: 1,
        tint: C.red,
        scale: 1.05,
        turn: -0.1,
      },
      { model: bow, x: -2.9, y: 0.65, z: -0.5, variant: 1, turn: 0.2 },
      { model: grenade, x: -1.4, z: 1.9 },
      { model: grenade, x: -0.85, z: 2.1, tint: C.orange, turn: 0.4 },
      { model: roundBomb, x: -2.2, z: 1.9 },
      { model: dynamite, x: -0.2, z: 1.6 },
      { model: toyMine, x: 0.7, z: 1.7 },
      { model: ammoBox, x: 1.5, z: 1.9, turn: 0.1 },
      { model: ammoBox, x: 2.4, z: 1.9, variant: 2, turn: -0.15 },
      { model: boxingGlove, x: -1.7, y: 0.25, z: 2.6, variant: 1, turn: 0.2 },
      { model: boomerang, x: 0.1, z: 2.5, turn: 0.2 },
      { model: slingshot, x: 1, y: 0.24, z: 2.6, turn: 0.2 },
      { model: fuelCan, x: 3.1, z: -2.6 },
      { model: barrel, x: -3.1, z: -2.6, variant: 2 },
    ],
  },
  {
    id: 'party',
    title: 'Gabentisch',
    size: 3.4,
    ground: 0xc8965a,
    sky: 0x8a5cff,
    view: { yaw: 0.35, pitch: 0.4, dist: 7.8 },
    items: [
      { model: trophyCup, x: 0, z: -0.5, scale: 1.9 },
      { model: trophyCup, x: -1.05, z: -0.3, scale: 1.4, variant: 1, turn: 0.2 },
      { model: trophyCup, x: 1.05, z: -0.3, scale: 1.4, variant: 2, turn: -0.1 },
      { model: gift, x: -2, z: -1, scale: 1.4, turn: 0.3 },
      { model: gift, x: -2.6, z: 0.1, variant: 2, tint: C.violet, turn: 0.1 },
      { model: gift, x: 2.1, z: -1, scale: 1.4, variant: 1, tint: C.blue, turn: -0.2 },
      { model: gift, x: 2.1, y: 0.54, z: -1, tint: C.green, turn: 0.4 },
      { model: gift, x: -1.8, z: 0.7, scale: 0.9, variant: 1, tint: C.orange, turn: 0.5 },
      { model: balloon, x: -1.2, y: 0.9, z: -1.8, scale: 1.3 },
      { model: balloon, x: -0.5, y: 1.2, z: -2, scale: 1.3, tint: C.yellow },
      { model: balloon, x: 0.3, y: 1.1, z: -1.9, scale: 1.3, variant: 2, tint: C.cyan },
      { model: balloon, x: 1.1, y: 0.9, z: -1.8, scale: 1.3, variant: 1, tint: C.pink },
      { model: partyHat, x: 2.7, z: 0.2, scale: 1.1 },
      { model: partyHat, x: -2.8, z: 1.2, tint: C.blue },
      { model: medal, x: -0.75, z: 0.75, turn: 0.35 },
      { model: medal, x: -0.1, z: 0.85, variant: 1, tint: C.blue, turn: 0.35 },
      { model: medal, x: 0.55, z: 0.75, variant: 2, tint: C.leaf, turn: 0.35 },
      { model: camera, x: 1.4, z: 0.9, turn: 0.1 },
      { model: photo, x: 2.1, z: 1.1, variant: 1, turn: 0.2 },
      { model: crystalBall, x: 2.8, z: 1.4, scale: 1.1 },
      ...[15, 0, 17, 19, 24].map((variant, i) => ({
        model: letterTile,
        x: -1.3 + i * 0.65,
        z: 1.8,
        variant,
        turn: 0.3,
        tint: [C.pink, C.yellow, C.green, C.cyan, C.orange][i],
      })),
      { model: dice, x: -2.3, z: 1.8, variant: 5, turn: 0.4 },
      { model: dice, x: -1.9, z: 2.4, variant: 4, turn: 0.9, tint: C.red },
      { model: ticket, x: 2.2, z: 2.1, turn: 0.3 },
      { model: magicWand, x: 2.9, y: 0.3, z: -0.7, scale: 1.2, turn: 0.2 },
    ],
  },
];

export const PACK: ModelPack = {
  id: 'pickups',
  title: 'Pickups & Items',
  about: 'What a player collects, holds or throws: loot, food, power-ups, tools, toys, prizes.',
  models: [
    // money and treasure
    ...[coin, coinStack, gem, goldBar, moneyBag, cash, pearl],
    // health and food
    ...[heart, halfHeart, medkit, bandage, pill, potion],
    ...[burger, pizzaSlice, donut, apple, banana, iceCream, drumstick, drinkCan, coffeeMug],
    // power-ups
    ...[powerSpeed, powerShield, powerMagnet, powerDouble, powerGiant, powerTiny, powerGhost],
    ...[powerFreeze, powerFire, powerLightning, powerStar, powerClock, powerBomb, powerJump],
    ...[powerSwap, powerLuck, mysteryBox],
    // finding things, tools
    ...[key, keycard, treasureMap, compass, handTorch, handLantern, ropeCoil, grappleHook],
    ...[shovel, pickaxe, axe, hammer, wrench, fishingRod, landingNet],
    // weapons
    ...[waterGun, blasterPistol, blasterRifle, shotgunBlaster, bubbleGun, rocketLauncher],
    ...[sword, woodenSword, handShield, bow, arrow, boomerang, slingshot, boxingGlove],
    // to throw, to drop
    ...[snowball, tomato, waterBalloon, grenade, roundBomb, dynamite, toyMine, bananaPeel],
    ...[oilCan, creamPie],
    // supplies
    ...[ammoBox, battery, gear, fuelCan],
    // party, prizes, little things
    ...[gift, balloon, partyHat, crownItem, medal, trophyCup, ticket, dice, camera, photo],
    ...[binoculars, flashlight, phone, letter, scroll, book, crystalBall, magicWand, letterTile],
  ],
  scenes: SCENES,
};

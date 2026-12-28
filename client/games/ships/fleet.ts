/**
 * The warships of Schiffe versenken, one per length (2 … 5 cells). Each comes in two halves that
 * meet at z = 0 (the bow looks to +z), so that it can break in two; the break shows its burning
 * insides. Funnels and stripes have the colour of the owner.
 */
import { model, type Model } from '/shared/models/model.js';
import { C } from '/shared/models/palette.js';
import { rgb, tone, type Color, type Sculpt } from '/shared/models/sculpt.js';

/** a cell of the sea (m) */
export const CELL = 2;
/** how far a ship reaches below the water (m) */
const DRAFT = 0.5;

interface Form {
  /** m from the stern to the bow, and across */
  long: number;
  beam: number;
  /** the deck above the water */
  deck: number;
  side: Color;
  top: Color;
  /** 0 … 1: how round the stern is, where the bow begins */
  bow: number;
}

/** half the width of the hull at k = 0 (stern) … 1 (tip of the bow) */
function widthAt(f: Form, k: number): number {
  const w = f.beam / 2;
  if (k < 0.12) return w * (0.72 + (0.28 * k) / 0.12);
  if (k <= f.bow) return w;
  const q = (k - f.bow) / (1 - f.bow);
  return w * Math.max(0.03, 1 - q ** 1.8);
}

function hull(s: Sculpt, f: Form, front: boolean) {
  const N = 7;
  const z = (k: number) => (k - 0.5) * f.long;
  const [side, belly, deck] = [rgb(f.side), rgb(C.rust), rgb(f.top)];
  for (let i = 0; i < N; i++) {
    const k0 = (front ? 0.5 : 0) + (i / N) * 0.5;
    const k1 = k0 + 0.5 / N;
    const [z0, z1, w0, w1] = [z(k0), z(k1), widthAt(f, k0), widthAt(f, k1)];
    // the bow rises a little
    const up = (k: number) => f.deck + Math.max(0, k - f.bow) * 0.7;
    const [d0, d1] = [up(k0), up(k1)];
    s.mirror(() => {
      const wall = (y0: number, a: number, y1: number, y2: number, b: number, c = side) =>
        s.poly(
          [
            [w1 * a, y0, z1],
            [w0 * a, y0, z0],
            [w0 * b, y1, z0],
            [w1 * b, y2, z1],
          ],
          c,
        );
      wall(-DRAFT, 0.62, 0.02, 0.02, 0.9, belly);
      wall(0.02, 0.9, d0, d1, 1);
    });
    s.poly(
      [
        [-w0, d0, z0],
        [-w1, d1, z1],
        [w1, d1, z1],
        [w0, d0, z0],
      ],
      deck,
    );
    s.poly(
      [
        [w0 * 0.62, -DRAFT, z0],
        [w1 * 0.62, -DRAFT, z1],
        [-w1 * 0.62, -DRAFT, z1],
        [-w0 * 0.62, -DRAFT, z0],
      ],
      belly,
    );
  }
  if (!front) {
    const w = widthAt(f, 0);
    s.poly(
      [
        [w * 0.62, -DRAFT, z(0)],
        [-w * 0.62, -DRAFT, z(0)],
        [-w, f.deck, z(0)],
        [w, f.deck, z(0)],
      ],
      side,
    );
  }
  // the break: dark, with fire between the decks
  const w = f.beam / 2;
  s.turn(front ? Math.PI : 0, () => {
    s.poly(
      [
        [-w * 0.62, -DRAFT, 0],
        [w * 0.62, -DRAFT, 0],
        [w, f.deck, 0],
        [-w, f.deck, 0],
      ],
      rgb(C.ink),
    );
    s.glow(() => {
      for (const y of [-0.3, 0.06])
        s.panel(f.beam * 0.62, 0.17, y < 0 ? C.lava : C.yellow, { y, z: 0.01 });
    });
  });
}

/** a gun turret on the deck; `back`: it looks to the stern */
function turret(s: Sculpt, y: number, z: number, k = 1, back = false) {
  s.put({ y, z, scale: k, turn: back ? Math.PI : 0 }, () => {
    s.cyl(0.4, 0.1, C.coal, { sides: 8 });
    s.block(0.62, 0.3, 0.72, C.steel, { y: 0.1, bevel: 0.1, top: C.silver });
    s.mirror(() =>
      s.put({ x: 0.15, y: 0.27, z: 0.3, tilt: -0.14 }, () =>
        s.cyl(0.07, 0.85, C.coal, { axis: 'z', sides: 5 }),
      ),
    );
  });
}

function funnel(s: Sculpt, y: number, z: number, h: number, r: number, tint: Color) {
  s.at(0, y, z, () => {
    s.cyl(r, h * 0.5, C.steel, { sides: 8, top: r * 0.95 });
    s.at(0, h * 0.5, 0, () => s.cyl(r * 0.97, h * 0.3, tint, { sides: 8 }));
    s.at(0, h * 0.8, 0, () => s.cyl(r * 0.95, h * 0.2, C.coal, { sides: 8, cap: C.ink }));
  });
}

/** the bridge with its lit windows */
function bridge(s: Sculpt, y: number, z: number, w: number, h: number, d: number) {
  s.block(w, h, d, C.silver, { y, z, top: C.stone });
  s.block(w * 1.12, h * 0.42, d * 0.8, C.silver, { y: y + h, z, top: C.slate });
  s.glow(() => s.panel(w * 0.95, h * 0.2, 0xffe08a, { y: y + h * 1.2, z: z + d * 0.4 + 0.02 }));
}

const plane = (s: Sculpt, x: number, y: number, z: number, turn: number, tint: Color) =>
  s.put({ x, y, z, turn }, () => {
    s.block(0.13, 0.13, 0.72, C.white, { y: 0.06 });
    s.block(0.74, 0.04, 0.2, tint, { y: 0.12, z: 0.05 });
    s.block(0.3, 0.04, 0.12, tint, { y: 0.12, z: -0.3 });
  });

const long = (cells: number) => cells * CELL - 0.45;
const FORMS: Record<number, Form> = {
  5: { long: long(5), beam: 1.25, deck: 0.62, side: C.steel, top: C.asphalt, bow: 0.74 },
  4: { long: long(4), beam: 1.42, deck: 0.5, side: C.steel, top: C.wood, bow: 0.6 },
  3: { long: long(3), beam: 1.15, deck: 0.45, side: C.steel, top: C.slate, bow: 0.56 },
  2: { long: long(2), beam: 0.95, deck: 0.18, side: C.slate, top: C.coal, bow: 0.5 },
};

type Half = (s: Sculpt, tint: Color) => void;
/** what stands on the deck: [the half with the stern, the half with the bow] */
const DECKS: Record<number, [Half, Half]> = {
  5: [
    (s, tint) => {
      // the flight deck hangs over the sides
      s.block(1.72, 0.14, 4.6, C.asphalt, { y: 0.6, z: -2.3 });
      for (const z of [-4, -3, -2, -1]) s.block(0.09, 0.02, 0.5, C.white, { x: -0.2, y: 0.74, z });
      plane(s, -0.45, 0.74, -3.9, 0.5, tint);
      plane(s, 0.35, 0.74, -3.5, 0.5, tint);
      s.at(0.62, 0, -0.75, () => {
        bridge(s, 0.74, 0, 0.42, 0.62, 1.2);
        funnel(s, 1.55, -0.3, 0.5, 0.17, tint);
        s.beam([0, 1.6, 0.3], [0, 2.4, 0.3], 0.06, C.coal);
      });
    },
    (s, tint) => {
      s.block(1.72, 0.14, 3.3, C.asphalt, { y: 0.6, z: 1.65 });
      s.block(1.2, 0.14, 0.9, C.asphalt, { y: 0.6, z: 3.75 });
      for (const z of [0.4, 1.4, 2.4, 3.4])
        s.block(0.09, 0.02, 0.5, C.white, { x: -0.2, y: 0.74, z });
      plane(s, -0.2, 0.74, 3.2, 0, tint);
      plane(s, 0.5, 0.74, 1.5, 0.4, tint);
    },
  ],
  4: [
    (s, tint) => {
      turret(s, 0.5, -2.45, 0.95, true);
      s.block(0.95, 0.4, 1.8, C.silver, { y: 0.5, z: -0.9, top: C.stone });
      funnel(s, 0.9, -1.15, 1.0, 0.27, tint);
      s.beam([0, 0.9, -0.3], [0, 2.7, -0.3], 0.08, C.coal);
    },
    (s) => {
      bridge(s, 0.5, 0.45, 0.85, 0.85, 0.8);
      turret(s, 0.72, 1.35, 0.9);
      turret(s, 0.5, 2.25, 0.8);
    },
  ],
  3: [
    (s, tint) => {
      turret(s, 0.45, -1.95, 0.75, true);
      s.block(0.7, 0.3, 1.2, C.silver, { y: 0.45, z: -0.65, top: C.stone });
      funnel(s, 0.75, -0.75, 0.75, 0.2, tint);
    },
    (s) => {
      bridge(s, 0.45, 0.4, 0.62, 0.6, 0.6);
      s.beam([0, 1.2, 0.2], [0, 2.1, 0.2], 0.06, C.coal);
      turret(s, 0.48, 1.4, 0.72);
    },
  ],
  2: [
    (s, tint) => {
      s.block(0.42, 0.6, 0.7, C.slate, { y: 0.18, z: -0.35, bevel: 0.08, top: C.coal });
      s.block(0.44, 0.12, 0.72, tint, { y: 0.5, z: -0.35 });
      s.beam([0, 0.75, -0.3], [0, 1.45, -0.3], 0.07, C.coal);
      s.block(0.1, 0.45, 0.4, C.slate, { y: 0.1, z: -1.5 });
    },
    (s) => {
      s.block(0.3, 0.1, 1.1, C.coal, { y: 0.18, z: 0.6 });
      s.beam([0, 0.2, 0.9], [0, 0.45, 0.9], 0.05, C.steel);
      s.beam([0, 0.45, 0.9], [0, 0.25, 1.4], 0.04, C.steel);
    },
  ],
};

/** [stern, bow] of a ship with so many cells */
export const HALVES: Record<number, [Model, Model]> = Object.fromEntries(
  Object.entries(FORMS).map(([len, f]) => [
    len,
    [false, true].map((front) =>
      model(`ships-${len}-${front ? 'bow' : 'stern'}`, {
        tags: ['ship'],
        free: true,
        tint: C.red,
        build(s, { tint }) {
          hull(s, f, front);
          DECKS[Number(len)][front ? 1 : 0](s, tone(tint, 1));
        },
      }),
    ) as [Model, Model],
  ]),
);

/** The outline of a hull from above (x, z), for the mark a sunk ship leaves. */
export function outline(len: number): [number, number][] {
  const f = FORMS[len];
  const right = Array.from({ length: 11 }, (_, i): [number, number] => [
    widthAt(f, i / 10),
    (i / 10 - 0.5) * f.long,
  ]);
  return [...right, ...right.map(([x, z]): [number, number] => [-x, z]).reverse()];
}

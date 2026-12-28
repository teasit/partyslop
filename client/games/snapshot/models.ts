/** What only the hedge maze has: the fountain on its square, the gnome and the clipped ball tree. */
import { model } from '/shared/models/model.js';
import { C } from '/shared/models/palette.js';
import { tone } from '/shared/models/sculpt.js';

const STONE = 0xb9b2a6;

/** a round basin (r 1.3 m, as wide as the rules say) with a bowl on a column */
export const fountain = model('maze-fountain', {
  tags: ['fountain', 'garden', 'water'],
  solid: { r: 1.3, h: 0.7 },
  build(s) {
    s.lathe(
      [
        [1.3, 0],
        [1.3, 0.55],
        [1.22, 0.65],
        [1.06, 0.65],
        [1.06, 0.45],
      ],
      [STONE, tone(STONE, 1.12), tone(STONE, 1.2), tone(STONE, 0.8)],
      { sides: 14, cap: C.water },
    );
    s.cyl(0.2, 1.35, STONE, { top: 0.14, sides: 8 });
    s.at(0, 1.3, 0, () =>
      s.lathe(
        [
          [0.14, 0],
          [0.6, 0.22],
          [0.6, 0.3],
        ],
        STONE,
        { sides: 10, cap: tone(C.water, 1.25) },
      ),
    );
    s.at(0, 1.55, 0, () => s.cyl(0.09, 0.55, C.foam, { top: 0.03, sides: 5 }));
  },
  // water that falls from the bowl
  parts: Array.from({ length: 12 }, (_, i) => ({
    at: [Math.sin((i * Math.PI) / 6) * 0.68, 1.45, Math.cos((i * Math.PI) / 6) * 0.68] as [
      number,
      number,
      number,
    ],
    motion: [
      {
        kind: 'slide' as const,
        to: [0, -0.9, 0] as [number, number, number],
        period: 1.1,
        phase: (i * 0.38) % 1,
      },
      { kind: 'pulse' as const, amount: 0.35, period: 0.6, phase: i * 0.17 },
    ],
    build: (s) => s.block(0.05, 0.16, 0.05, C.foam),
  })),
});

/** a garden gnome with a lantern, looking along +z */
export const gnome = model('maze-gnome', {
  tags: ['gnome', 'garden', 'funny'],
  solid: { r: 0.35, h: 1.3 },
  build(s) {
    s.mirror(() => s.block(0.2, 0.14, 0.32, C.dark, { x: 0.13, z: 0.05 }));
    s.at(0, 0.12, 0, () => s.cyl(0.3, 0.5, C.blue, { top: 0.2, sides: 8 }));
    s.at(0, 0.3, 0, () => s.cyl(0.29, 0.08, C.dark, { sides: 8 }));
    s.at(0, 0.72, 0, () => {
      s.ball(0.2, 0xf0b890, { sides: 8, rings: 5 });
      s.at(0, -0.12, 0.09, () => s.ball(0.19, C.white, { sides: 7, rings: 4, squash: 1.2 }));
      s.at(0, 0.03, 0.2, () => s.ball(0.06, 0xe88a70, { sides: 5, rings: 3 }));
      s.mirror(() => s.block(0.05, 0.06, 0.03, C.ink, { x: 0.08, y: 0.05, z: 0.18 }));
    });
    s.at(0, 0.84, 0, () => s.cyl(0.23, 0.55, C.red, { top: 0, sides: 8 }));
    s.beam([0.2, 0.52, 0], [0.38, 0.4, 0.2], 0.1, C.blue);
    s.glow(() => s.block(0.13, 0.17, 0.13, C.yellow, { x: 0.38, y: 0.2, z: 0.22 }));
    s.beam([-0.2, 0.52, 0], [-0.3, 0.3, 0.12], 0.1, C.blue);
  },
});

/** a clipped tree in a pot: two balls, one above the other */
export const topiary = model('maze-topiary', {
  tags: ['topiary', 'garden', 'plant'],
  solid: { r: 0.4, h: 2 },
  build(s) {
    const pot = 0xb5623c;
    s.cyl(0.26, 0.42, pot, { top: 0.36, sides: 8, cap: 0x4a3020 });
    s.at(0, 0.36, 0, () => s.cyl(0.4, 0.1, tone(pot, 1.15), { sides: 8, cap: 0x4a3020 }));
    s.at(0, 0.4, 0, () => s.cyl(0.05, 1.2, C.woodDark, { sides: 5 }));
    s.ball(0.42, 0x3f9a40, { sides: 9, rings: 6, y: 0.95 });
    s.ball(0.29, 0x55b04a, { sides: 8, rings: 5, y: 1.62 });
  },
});

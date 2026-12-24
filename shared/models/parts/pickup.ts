/**
 * What the things a player collects have in common (packs/pickups.ts), for games and other packs:
 *
 *   kit.add(pickup(sword), { x: 3, z: 2 });   // any still model, floating and turning
 *   const powerRain = powerUp('power-rain', { color: C.blue, symbol: ['..#..', …] });
 *
 * - `hover`: the motion of a thing that waits to be collected.
 * - `pickup`: makes such a thing of any model.
 * - `powerUp`: the token of the power-ups (a coloured disc with a light rim) with a symbol of your own.
 * - `xy`, `both`, `star`, `plump`, `alongX`, `alongZ`: shapes that small things are made of.
 */
import {
  boundsOf,
  model,
  stillOf,
  type BuildContext,
  type Model,
  type ModelPart,
} from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, tone, type Color, type Sculpt, type V2 } from '../sculpt.ts';

/** `[x, y, x, y, …]` as points: outlines and profiles stay readable in the code */
export const xy = (list: readonly number[]): V2[] =>
  Array.from({ length: list.length / 2 }, (_, i) => [list[i * 2], list[i * 2 + 1]]);

/** the right half of an outline, from the bottom to the top, and its mirror image */
export const both = (list: readonly number[]): V2[] => {
  const half = xy(list);
  const left = half.filter((p) => p[0] > 0.001).reverse();
  return [...half, ...left.map(([x, y]): V2 => [-x, y])];
};

/** the outline of a star with `n` points, one of them up */
export const star = (n: number, R: number, r: number): V2[] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i / (n * 2)) * Math.PI * 2;
    const q = i % 2 ? r : R;
    return [-Math.sin(a) * q, Math.cos(a) * q];
  });

/** what stands upright in `fn` (cyl, lathe) lies along +x … */
export const alongX = (s: Sculpt, fn: () => void) => s.roll(-Math.PI / 2, fn);
/** … or looks to +z */
export const alongZ = (s: Sculpt, fn: () => void) => s.tilt(Math.PI / 2, fn);

/**
 * A cushion: an outline `d` thick whose edges are cut off, so that hearts and stars catch the light.
 * `k`: how big the flat middle is. Every corner must be visible from the origin.
 */
export function plump(
  s: Sculpt,
  line: V2[],
  d: number,
  c: Color,
  { k = 0.7, face = tone(c, 1.08) }: { k?: number; face?: Color } = {},
) {
  const area = line.reduce((sum, p, i) => {
    const q = line[(i + 1) % line.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const outer = area < 0 ? [...line].reverse() : line;
  const inner = outer.map(([x, y]): V2 => [x * k, y * k]);
  s.extrude(inner, d, face, { back: face });
  const [h, w] = [d / 2, d * 0.2];
  const [slope, belt] = [tone(c, 1), tone(c, 0.84)];
  outer.forEach((a, i) => {
    const n = (i + 1) % outer.length;
    const [b, p, q] = [outer[n], inner[i], inner[n]];
    const quad = (list: [V2, number][], color: typeof slope) =>
      s.poly(
        list.map(([v, z]) => [...v, z]),
        color,
      );
    quad([[a, w], [b, w], [q, h], [p, h]], slope); // prettier-ignore
    quad([[p, -h], [q, -h], [b, -w], [a, -w]], slope); // prettier-ignore
    quad([[a, w], [a, -w], [b, -w], [b, w]], belt); // prettier-ignore
  });
}

export interface HoverOptions {
  /** where its middle floats (m) */
  y?: number;
  /** leans back (rad), so that a flat thing is also seen from above */
  lean?: number;
  /** turns round and round (rad / s); 0: only swings to and fro, for what is flat or has text */
  spin?: number;
}

/** The parts of a model that floats and turns; `build` draws it around the origin. */
export const hover = (
  build: (s: Sculpt, c: BuildContext) => void,
  { y = 0.5, lean = 0, spin = 1.6 }: HoverOptions = {},
): ModelPart[] => [
  {
    at: [0, y, 0],
    motion: [
      { kind: 'bob', height: 0.05, period: 2 },
      spin ? { kind: 'spin', speed: spin } : { kind: 'sway', axis: 'y', angle: 0.45, period: 3.2 },
    ],
    build: (s, c) => s.tilt(-lean, () => build(s, c)),
  },
];

/**
 * Any model as a thing to collect: it floats and turns around its middle (`spin: 0`: swings), a
 * little leant back. Its own moving parts stand still. Make it once, not in every frame.
 */
export function pickup(
  m: Model,
  { spin = 1.6, lean = 0.3 }: Pick<HoverOptions, 'spin' | 'lean'> = {},
): Model {
  const { solid, glow } = stillOf(m);
  const { min, max } = boundsOf(solid, glow);
  const [x, y, z] = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  return model(`${m.id}-pickup-${spin}-${lean}`, {
    tags: [...m.tags, 'pickup'],
    tint: m.tint,
    variants: m.variants,
    free: true,
    build() {},
    parts: hover(
      (s, c) =>
        s.at(-x, -y, -z, () => {
          m.build(s, c);
          for (const p of m.parts ?? []) s.at(...(p.at ?? [0, 0, 0]), () => p.build(s, c));
        }),
      { y: 0.2 + (max[1] - min[1]) / 2, spin, lean },
    ),
  });
}

export interface PowerUpOptions {
  /** the colour of the disc: another one for each effect */
  color: Color;
  /** up to 9 × 9 pixels: '#' white, 'o' in `accent`, 'e' ink, '.' nothing */
  symbol: string[];
  accent?: Color;
  tags?: string[];
}

/** A power-up: all are the same token, the colour and the symbol tell what it does. */
export const powerUp = (
  id: string,
  { color, symbol, accent = C.yellow, tags = [] }: PowerUpOptions,
): Model =>
  model(id, {
    tags: ['power-up', 'bonus', 'token', ...tags],
    free: true,
    build() {},
    parts: hover(
      (s) => {
        const [rim, dark] = [mixColor(color, C.white, 0.45), tone(color, 0.65)];
        alongZ(s, () =>
          s.lathe(
            xy([
              0.36, -0.05, 0.36, -0.08, 0.38, -0.08, 0.43, -0.04, 0.43, 0.04, 0.38, 0.08, 0.36,
              0.08, 0.36, 0.05,
            ]),
            [dark, rim, rim, tone(color, 0.8), rim, rim, dark],
            { sides: 12, cap: false, base: false },
          ),
        );
        // the same from behind: a game may let it turn round
        const px = 0.056;
        for (const turn of [0, Math.PI])
          s.turn(turn, () => {
            s.glow(() => s.disc(0.375, color, { sides: 12, z: 0.05 }));
            s.at(0, (-symbol.length * px) / 2, 0.052, () =>
              // it shines like the disc behind it: readable at night, too
              s.glow(() =>
                s.pixels(symbol, px, { '#': C.white, o: accent, e: C.ink }, { d: 0.03 }),
              ),
            );
          });
      },
      { y: 0.55, lean: 0.35, spin: 0 },
    ),
  });

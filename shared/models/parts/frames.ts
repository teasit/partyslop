/**
 * Boxes and bars in the space of a thing, drawn into a plain `Mesh` – for scenery that is built as
 * meshes and not with a `Sculpt` (the lands of Kart, ./ferris.ts).
 */
import type { Mesh, RGB } from '../mesh.ts';

export type P = number[];
/** a place in the space of a thing: to its right, up, to its front */
export type At = (u: number, v: number, w: number) => P;

/** The space of a thing that stands at x, y, z, turned round y. */
export const frameAt =
  (x: number, y: number, z: number, turn = 0): At =>
  (u, v, w) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [x + u * c + w * s, y + v, z - u * s + w * c];
  };

/** A box in the space of `at`: u0 … u1, v0 … v1, w0 … w1 (no bottom). */
export function box(
  g: Mesh,
  at: At,
  [u0, u1, v0, v1, w0, w1]: number[],
  c: RGB,
  top: RGB | null = c,
) {
  const p = (i: number, j: number, k: number) => at(i ? u1 : u0, j ? v1 : v0, k ? w1 : w0);
  g.poly([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], c);
  g.poly([p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)], c);
  g.poly([p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], c);
  g.poly([p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], c);
  if (top) g.poly([p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)], top);
}

/** A four-sided bar from a to b. */
export function bar(g: Mesh, a: P, b: P, r: number, c: RGB) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const flat = Math.hypot(d[0], d[2]);
  const side = flat < 1e-3 * l ? [1, 0, 0] : [-d[2] / flat, 0, d[0] / flat];
  const up = [
    (d[1] * side[2] - d[2] * side[1]) / l,
    (d[2] * side[0] - d[0] * side[2]) / l,
    (d[0] * side[1] - d[1] * side[0]) / l,
  ];
  const at = (p: P, k: number) => {
    const [s, u] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][k % 4];
    return p.map((x, i) => x + (side[i] * s + up[i] * u) * r);
  };
  for (let k = 0; k < 4; k++) g.poly([at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)], c);
}

/** Vollgas – plants and beach things as cheap shapes, for the lands that need many of them. */
import { rgbOf, shade, type Geo } from '/js/common/3d/index.js';

/** A palm that leans, `s` times 4.4 m high (about 90 triangles). */
export function palm(g: Geo, x: number, y: number, z: number, s: number, rnd: () => number) {
  const trunk = rgbOf(0xa9743c),
    leaves = [rgbOf(0x3f9e2c), rgbOf(0x58c23c)];
  const lean = rnd() * Math.PI * 2;
  const top = [x + Math.cos(lean) * 1.1 * s, y + 4.4 * s, z + Math.sin(lean) * 1.1 * s];
  const N = 4;
  for (let k = 0; k < N; k++) {
    // the trunk bends: short pieces, each a bit further out
    const at = (u: number) => [x + (top[0] - x) * u * u, y + 4.4 * s * u, z + (top[2] - z) * u * u];
    const p = at(k / N),
      q = at((k + 1) / N);
    const r = 0.24 * s * (1 - k * 0.12);
    for (let i = 0; i < 5; i++) {
      const c = (a: number, o: number[]) => [o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r];
      const a0 = (i / 5) * Math.PI * 2,
        a1 = ((i + 1) / 5) * Math.PI * 2;
      g.poly(
        [c(a0, p), c(a0, q), c(a1, q), c(a1, p)],
        shade(trunk, 0.8 + 0.12 * (k % 2) + 0.05 * i),
      );
    }
  }
  const turn = rnd() * 6;
  for (let i = 0; i < 7; i++) {
    const a = turn + (i / 7) * Math.PI * 2;
    const p = (out: number, up: number, side: number) => [
      top[0] + (Math.cos(a) * out - Math.sin(a) * side) * s,
      top[1] + up * s,
      top[2] + (Math.sin(a) * out + Math.cos(a) * side) * s,
    ];
    g.poly([p(0, 0, 0), p(1.1, 0.35, -0.4), p(1.3, 0.45, 0), p(1.1, 0.35, 0.4)], leaves[i % 2]);
    g.poly([p(1.1, 0.35, -0.4), p(2.5, -0.5, 0), p(1.1, 0.35, 0.4)], shade(leaves[i % 2], 0.85));
  }
  for (let i = 0; i < 3; i++) {
    const a = turn + i * 2.1;
    const [cx, cz] = [top[0] + Math.cos(a) * 0.25 * s, top[2] + Math.sin(a) * 0.25 * s];
    g.box(
      cx - 0.13,
      top[1] - 0.35,
      cz - 0.13,
      cx + 0.13,
      top[1] - 0.08,
      cz + 0.13,
      rgbOf(0x6b4628),
    );
  }
}

/** A striped parasol with a towel beside it. */
export function parasol(g: Geo, x: number, y: number, z: number, rnd: () => number) {
  const c = rgbOf([0xff4057, 0x4a8cff, 0xffd23f, 0xff4f9a][Math.floor(rnd() * 4)]),
    white = rgbOf(0xf4f0ff);
  g.box(x - 0.05, y, z - 0.05, x + 0.05, y + 2.3, z + 0.05, white);
  for (let i = 0; i < 8; i++) {
    const p = (k: number) => [
      x + Math.cos((k / 8) * Math.PI * 2) * 1.6,
      y + 1.9,
      z + Math.sin((k / 8) * Math.PI * 2) * 1.6,
    ];
    g.poly([p(i), [x, y + 2.6, z], p(i + 1)], i % 2 ? white : c);
  }
  g.box(x + 0.6, y, z - 1, x + 1.6, y + 0.12, z + 1.2, c);
}

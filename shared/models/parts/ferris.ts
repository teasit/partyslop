/**
 * The turning parts of a Ferris wheel as meshes (its axle runs along x): the rim with its spokes of
 * light and a cabin that hangs from it. Used by the Skyline track of Kart and the `ferrisWheel` of
 * the fairground pack.
 */
import { Mesh, rgbOf, shade, type RGB } from '../mesh.ts';
import { bar, box, frameAt, type P } from './frames.ts';

const TAU = Math.PI * 2;
const WHITE = rgbOf(0xf4f0ff);

/** Two rims with a cabin's place at every second corner; `lights`: the colours round it. */
export function ferrisRim(r: number, seats: number, lights: RGB[]) {
  const solid = new Mesh(),
    glow = new Mesh();
  const N = seats * 2;
  const p = (i: number, q: number, u: number): P => {
    const a = (i / N) * TAU;
    return [u, Math.cos(a) * q, Math.sin(a) * q];
  };
  for (let i = 0; i < N; i++) {
    const c = lights[(i >> 1) % lights.length];
    for (const u of [-1.5, 1.5]) {
      bar(glow, p(i, r, u), p(i + 1, r, u), 0.17, c);
      bar(solid, p(i, r * 0.72, u), p(i + 1, r * 0.72, u), 0.1, WHITE);
    }
    if (i % 2) continue;
    for (const u of [-1.5, 1.5])
      bar(
        i % 4 ? solid : glow,
        p(i, 0.6, u * 0.8),
        p(i, r, u),
        0.11,
        i % 4 ? WHITE : shade(c, 0.9),
      );
    bar(solid, p(i, r, -1.5), p(i, r, 1.5), 0.1, WHITE);
  }
  return { solid, glow };
}

/** A cabin that hangs from (0, 0, 0); `light`: what shines out of its windows. */
export function ferrisCabin(c: RGB, light: RGB) {
  const solid = new Mesh(),
    glow = new Mesh();
  const at = frameAt(0, 0, 0);
  box(solid, at, [-1, 1, -2.6, -1.7, -1.1, 1.1], c);
  box(glow, at, [-0.9, 0.9, -1.7, -0.9, -1, 1], light, null);
  box(solid, at, [-1.15, 1.15, -0.9, -0.6, -1.25, 1.25], shade(c, 1.2));
  bar(solid, [0, -0.6, 0], [0, 0, 0], 0.12, WHITE);
  return { solid, glow };
}

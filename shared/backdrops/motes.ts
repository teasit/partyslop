/**
 * Small things in the air in front of a backdrop: snow, rain, bubbles, fireflies, embers, leaves …
 * Where each one is follows from the time alone (no state to keep), and the row of them joins at
 * the edges like the layers do.
 */
import { hash2, wrap, type Color } from './paint.ts';

export type MoteKind =
  'snow' | 'rain' | 'bubbles' | 'fireflies' | 'embers' | 'leaves' | 'dust' | 'petals' | 'spores';

export interface Motes {
  kind: MoteKind;
  /** how many on 640 × 360 px */
  n: number;
  colors: readonly Color[];
}

export interface Mote {
  x: number;
  y: number;
  w: number;
  h: number;
  color: Color;
  /** 0 … 1 */
  a: number;
}

/** down (px/s), sideways (px/s), swing (px), swings per second, size, does it glow and fade? */
const WAYS: Record<MoteKind, [number, number, number, number, number, boolean]> = {
  snow: [26, 6, 7, 0.3, 2, false],
  rain: [420, -90, 0, 0, 1, false],
  bubbles: [-24, 0, 4, 0.5, 2, false],
  fireflies: [-3, 4, 14, 0.13, 1, true],
  embers: [-34, 12, 6, 0.5, 1, true],
  leaves: [24, 22, 14, 0.35, 2, false],
  dust: [2, 26, 5, 0.2, 1, true],
  petals: [18, 14, 12, 0.3, 2, false],
  spores: [-6, 5, 9, 0.17, 2, true],
};

/** All motes of a view of w × h at time t (s). `x`: the camera, `wind`: −… 1 as usual … */
export function motesAt(m: Motes, w: number, h: number, t: number, x = 0, wind = 1): Mote[] {
  const [vy, vx, swing, hz, size, glow] = WAYS[m.kind];
  const n = Math.round((m.n * w * h) / (640 * 360));
  const out: Mote[] = [];
  for (let i = 0; i < n; i++) {
    // nearer ones are bigger, faster and move more with the camera
    const near = 0.55 + hash2(i, 1) * 0.9;
    const s = Math.sin((t * hz + hash2(i, 4)) * Math.PI * 2);
    const px =
      wrap(hash2(i, 2) * w + t * vx * near * wind + s * swing * near - x * near, w + 12) - 6;
    const py = wrap(hash2(i, 3) * h + t * vy * near, h + 12) - 6;
    const big = near > 1 ? size : Math.max(1, size - 1);
    const pulse = glow ? 0.5 + 0.5 * Math.sin((t * (0.25 + hz) + hash2(i, 5)) * Math.PI * 2) : 1;
    const a = glow ? (pulse < 0.25 ? 0 : pulse < 0.6 ? 0.5 : 1) : near > 1 ? 0.95 : 0.7;
    if (!a) continue;
    const long = m.kind === 'rain' ? 5 + near * 5 : 0;
    const flip = (m.kind === 'leaves' || m.kind === 'petals') && s > 0;
    if (long) {
      // a slanted streak: two pieces, the upper one further back
      const n = Math.round(long / 2);
      const m1 = { w: 1, h: n, color: m.colors[i % m.colors.length], a: 0.45 };
      out.push({ ...m1, x: Math.floor(px), y: Math.floor(py) });
      out.push({ ...m1, x: Math.floor(px) + (wind < 0 ? -1 : 1), y: Math.floor(py) - n });
      continue;
    }
    out.push({
      x: Math.floor(px),
      y: Math.floor(py),
      w: flip ? big + 1 : big,
      h: flip ? Math.max(1, big - 1) : big,
      color: m.colors[i % m.colors.length],
      a,
    });
  }
  return out;
}

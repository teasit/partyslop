/** Vollgas – the tunnels over the road: a half-round shell with ribs, by its look. */
import { Geo, rgbOf, shade, type RGB } from '/js/common/3d/index.js';
import { newFrame, type Track, type TunnelLook } from '/shared/games/kart/track.js';

interface Look {
  /** the shell: two colours that take turns (none: you look through between the ribs) */
  shell?: [number, number];
  /** the ribs across it, and how far apart (m); `glow`: they shine */
  rib: number;
  every: number;
  glow?: boolean;
  /** strips of light along the roof */
  lamp?: number;
  /** thin bars along it */
  bars?: number;
}

const LOOKS: Record<TunnelLook, Look> = {
  glass: { rib: 0xd8f4ff, every: 8, bars: 0x9ad8e8 },
  ice: { shell: [0x5cc4ff, 0x3f9cf0], rib: 0xc8f4ff, every: 10, lamp: 0x9af4ff },
  stone: { shell: [0x7a7466, 0x6a6458], rib: 0x8e8674, every: 10, lamp: 0xffb020 },
  concrete: { shell: [0x5a5868, 0x524f60], rib: 0x74718a, every: 14, lamp: 0xffe9a0 },
  rings: { rib: 0x3ef2ff, every: 9, glow: true },
};

/** corners round the arch, and its height over the road (m) */
const ARC = 10;
export const TUNNEL_H = 8.5;

/** The shells of all tunnels of a track; what shines goes into `glow`. */
export function tunnelShapes(t: Track, g: Geo, glow: Geo) {
  const f = newFrame();
  for (const { s0, s1, look } of t.tunnels) {
    const L = LOOKS[look];
    const half = t.wall + 0.3;
    /** a point of the arch: k = 0 (left foot) … ARC (right foot), `out` metres further out */
    const at = (s: number, k: number, out = 0) => {
      const a = (k / ARC) * Math.PI;
      const p = t.toWorld(s, Math.cos(a) * (half + out), Math.sin(a) ** 0.8 * (TUNNEL_H + out), f);
      return [p.x, p.y, p.z];
    };
    const band = (a: number, b: number, k: number, k1: number, out: number, c: RGB, to: Geo) =>
      to.poly([at(a, k, out), at(b, k, out), at(b, k1, out), at(a, k1, out)], c);
    const STEP = 4;
    for (let s = s0, i = 0; s < s1 - 0.01; s += STEP, i++) {
      const e = Math.min(s1, s + STEP);
      if (L.shell)
        for (let k = 0; k < ARC; k++)
          band(s, e, k, k + 1, 0, shade(rgbOf(L.shell[(i + k) % 2]), 0.85 + 0.03 * (k % 5)), g);
      if (L.lamp && i % 2)
        for (const k of [3, 6.7]) band(s, e, k, k + 0.3, -0.12, rgbOf(L.lamp), glow);
      if (L.bars) for (const k of [2, 5, 8]) band(s, e, k - 0.05, k + 0.05, 0, rgbOf(L.bars), g);
    }
    // (one at either end, too)
    const n = Math.max(1, Math.round((s1 - s0) / L.every));
    for (let i = 0; i <= n; i++) {
      const s = Math.min(s1 - 0.8, s0 + ((s1 - s0) * i) / n);
      for (let k = 0; k < ARC; k++) {
        const c = rgbOf(L.rib),
          to = L.glow ? glow : g;
        band(s, s + 0.8, k, k + 1, -0.15, c, to);
        for (const x of [s, s + 0.8])
          to.poly([at(x, k, -0.15), at(x, k + 1, -0.15), at(x, k + 1, 0.35), at(x, k, 0.35)], c);
      }
    }
  }
}

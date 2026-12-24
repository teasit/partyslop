/**
 * The waves of the water as plain maths: the picture (client/js/common/3d/water.ts moves its mesh
 * with the same formula on the GPU), a boat that bobs on it and a server that lets things float
 * all get the same height.
 *
 *   const y = waveHeight(WAVES.sea, x, z, seconds);
 */

export interface Wave {
  /** where it runs to (degrees, 0 = +x, 90 = +z) */
  to: number;
  /** from crest to crest (m) */
  length: number;
  /** half the height from trough to crest (m) */
  height: number;
  /** m / s */
  speed: number;
}

/** Up to four waves that overlap. */
export const WAVES = {
  sea: [
    { to: 70, length: 17, height: 0.16, speed: 2.4 },
    { to: 20, length: 9.5, height: 0.11, speed: 1.9 },
    { to: 130, length: 6.3, height: 0.08, speed: 1.5 },
    { to: 255, length: 12, height: 0.07, speed: 1.2 },
  ],
  lake: [
    { to: 60, length: 9, height: 0.035, speed: 0.9 },
    { to: 160, length: 6, height: 0.025, speed: 0.7 },
  ],
  storm: [
    { to: 75, length: 26, height: 0.75, speed: 6 },
    { to: 30, length: 14, height: 0.38, speed: 4.4 },
    { to: 120, length: 8.5, height: 0.2, speed: 3.4 },
    { to: 95, length: 6, height: 0.1, speed: 3 },
  ],
  /** thick stuff: lava, slime, syrup */
  thick: [
    { to: 40, length: 14, height: 0.09, speed: 0.5 },
    { to: 140, length: 8, height: 0.06, speed: 0.35 },
  ],
  still: [],
} satisfies Record<string, Wave[]>;

/** direction × wave number (x, z), rad / s, height: what both the maths here and the shader use */
export function waveTerms(w: Wave): [number, number, number, number] {
  const k = (Math.PI * 2) / w.length,
    a = (w.to * Math.PI) / 180;
  return [Math.cos(a) * k, Math.sin(a) * k, -w.speed * k, w.height];
}

/** Height of the water above its rest level (m) at `t` seconds. */
export function waveHeight(waves: readonly Wave[], x: number, z: number, t: number): number {
  let h = 0;
  for (const w of waves) {
    const [kx, kz, s, a] = waveTerms(w);
    h += a * Math.sin(x * kx + z * kz + s * t);
  }
  return h;
}

/** The highest a sum of waves can get. */
export const waveReach = (waves: readonly Wave[]) => waves.reduce((s, w) => s + w.height, 0);

/** Waves get small in shallow water: a factor for a depth (m, negative: on land). */
export const shoaling = (depth: number) => Math.max(0.12, Math.min(1, 0.12 + depth * 0.45));

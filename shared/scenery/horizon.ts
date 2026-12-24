/**
 * What stands on the horizon of a 3D world: mountains, a skyline, dunes, islands with palms … as
 * low-poly silhouettes on a ball around the eye (see ./sky.ts for the directions). Far away and
 * cheap: the whole ring is part of the sky's one mesh.
 */
import { Mesh, rgbOf, shade, type RGB } from '../models/mesh.ts';
import { C } from '../models/palette.ts';
import { rng } from '../rng.ts';
import { lerp as mix } from '../kit/geom.ts';
import { decal, skyDir } from './sky.ts';
import { lerpColor } from './tiles.ts';

export type HorizonKind =
  | 'mountains'
  | 'hills'
  | 'forest'
  | 'dunes'
  | 'mesas'
  | 'pyramids'
  | 'islands'
  | 'skyline'
  | 'factory'
  | 'ruins'
  | 'volcano'
  | 'reef'
  | 'candy'
  | 'wire';

export interface HorizonLayer {
  kind: HorizonKind;
  color: number;
  /** the second colour: snow, windows, neon lines, icing … (each kind has a default) */
  accent?: number;
  /** degrees above the horizon, about */
  height?: number;
  /** how much it fades into the haze, 0 … 1 */
  haze?: number;
  seed?: number;
  /** only between these azimuths (default: all around) */
  from?: number;
  to?: number;
}

type P = [number, number];
/** below the horizon, so that nothing floats above the land */
const LOW = -4;

export function horizon(
  g: Mesh,
  layers: readonly HorizonLayer[],
  { hazeColor = 0xffffff, sunAz = -60 }: { hazeColor?: number; sunAz?: number } = {},
) {
  layers.forEach((o, i) => {
    const R = 0.87 - i * 0.12;
    const r = rng((o.seed ?? 1) * 613 + i * 37 + 1);
    const range = (a: number, b: number) => mix(a, b, r());
    const col = (c: number, k = 1): RGB => rgbOf(lerpColor(shadeHex(c, k), hazeColor, o.haze ?? 0));
    const from = o.from ?? 0,
      to = o.to ?? 360;
    const span = to - from;
    /** on a cylinder around the eye: what is upright stays flat, and the layers never mix */
    let plane: number | null = null;
    const at = ([a, e]: P, up: number) => {
      // a wide thing stands on a plane of its own, square to the view: its parts stay in order
      const flat = plane === null ? 1 : Math.cos(((a - plane) * Math.PI) / 180);
      const c = skyDir(a, 0),
        r1 = (R - up * 0.0055) / flat;
      return [c[0] * r1, Math.tan((e * Math.PI) / 180) * r1, c[2] * r1];
    };
    /** a flat shape: points in azimuth and elevation; `up`: layers in front of each other */
    const poly = (pts: P[], c: RGB, up = 0) =>
      g.poly(
        pts.map((p) => at(p, up)),
        c,
      );
    const rect = (a: number, e: number, w: number, h: number, c: RGB, up = 0) =>
      poly(
        [
          [a, e],
          [a + w, e],
          [a + w, e + h],
          [a, e + h],
        ],
        c,
        up,
      );
    /** is the left (smaller azimuth) side the lit one? */
    const litLeft = (a: number) => Math.sin(((sunAz - a) * Math.PI) / 180) < 0;
    /** a wavy band that closes around the sky */
    const wave = (a: number, s: number) =>
      0.5 +
      0.27 * Math.sin((a * 3 * Math.PI) / 180 + s) +
      0.16 * Math.sin((a * 7 * Math.PI) / 180 + s * 2.3) +
      0.07 * Math.sin((a * 16 * Math.PI) / 180 + s * 4.1);
    const band = (h: (a: number) => number, c: RGB, up = 0, step = 3, low = LOW) => {
      for (let a = from; a < to - 0.01; a += step)
        poly(
          [
            [a, low],
            [a + step, low],
            [a + step, h(a + step)],
            [a, h(a)],
          ],
          c,
          up,
        );
    };

    const H = o.height ?? 8;
    if (o.kind === 'mountains') {
      const snow = o.accent ?? C.snow;
      for (let row = 0; row < 2; row++) {
        const n = Math.round((span / 360) * (row ? 17 : 13));
        const fade = row ? 0 : 0.3;
        for (let k = 0; k < n; k++) {
          const a = from + ((k + range(0.1, 0.9)) / n) * span;
          plane = a;
          const h = H * (row ? range(0.4, 0.72) : range(0.68, 1.1));
          const w = h * range(1.25, 1.9);
          const top: P = [a, h];
          const foot: P = [a + w * range(-0.15, 0.25), LOW];
          const kneeL: P = [a - w * 0.42, h * range(0.42, 0.56)],
            kneeR: P = [a + w * 0.45, h * range(0.36, 0.52)];
          const mid: P = [mix(a, foot[0], 0.5) + w * 0.06, h * 0.5];
          const [kl, kr] = litLeft(a) ? [1.12, 0.74] : [0.74, 1.12];
          const c = (q: number) => {
            const v = col(o.color, q);
            const hz = rgbOf(hazeColor);
            return v.map((x, m) => mix(x, hz[m], fade)) as RGB;
          };
          poly([[a - w, LOW], foot, mid, kneeL], c(kl * 0.94), k * 0.1 + row * 4);
          poly([kneeL, mid, top], c(kl), k * 0.1 + row * 4);
          poly([foot, [a + w, LOW], kneeR, mid], c(kr * 0.94), k * 0.1 + row * 4);
          poly([mid, kneeR, top], c(kr), k * 0.1 + row * 4);
          if (h < H * 0.55) continue;
          // the snow: down the ridges in a zigzag, on the faces themselves
          const up = k * 0.1 + row * 4;
          type V = number[];
          const on = (p: V, q: V, t: number): V => p.map((v, m) => mix(v, q[m], t));
          const [T, L, M, Q] = [top, kneeL, mid, kneeR].map((p) => at(p, up).map((v) => v * 0.998));
          const [s1, s2, s3] = [on(T, L, 0.64), on(T, M, 0.5), on(T, Q, 0.6)];
          const [z1, z2] = [on(on(s1, s2, 0.55), T, 0.3), on(on(s2, s3, 0.5), T, 0.26)];
          const lit = col(lerpColor(snow, hazeColor, fade)),
            dim = col(lerpColor(lerpColor(snow, 0x6a7ac8, 0.42), hazeColor, fade));
          const [l, d] = litLeft(a) ? [lit, dim] : [dim, lit];
          g.poly([T, s1, z1], l);
          g.poly([T, z1, s2], l);
          g.poly([T, s2, z2], d);
          g.poly([T, z2, s3], d);
        }
      }
      plane = null;
      band((a) => H * 0.2 * wave(a, 2), col(o.color, 0.8), 9);
    } else if (o.kind === 'hills' || o.kind === 'forest') {
      const forest = o.kind === 'forest';
      for (let row = 0; row < 3; row++) {
        const s = row * 1.7 + (o.seed ?? 1);
        const top = (a: number) => H * (0.95 - row * 0.3) * (0.35 + 0.65 * wave(a, s));
        const c = lerpColor(o.color, hazeColor, 0.42 - row * 0.2);
        band(top, col(c), row * 2);
        band((a) => top(a), col(lerpColor(c, o.accent ?? 0xffffff, 0.16)), row * 2 - 0.4, 3, LOW);
        band((a) => top(a) - 0.35, col(c), row * 2 + 0.2);
        const n = Math.round((span / 360) * (forest ? 150 : 34));
        for (let k = 0; k < n; k++) {
          const a = from + ((k + r()) / n) * span;
          const h = range(0.8, 1.7) * (forest ? 1.25 : 0.7) * (0.75 + row * 0.25) * (H / 8);
          const y = top(a) - 0.25;
          const t = shadeRgb(col(c), forest ? range(0.72, 0.9) : 0.82);
          const w = h * 0.36;
          if (forest || k % 3)
            for (let q = 0; q < 3; q++)
              poly(
                [
                  [a - w * (1 - q * 0.24), y + h * q * 0.28],
                  [a + w * (1 - q * 0.24), y + h * q * 0.28],
                  [a, y + h * (0.52 + q * 0.26)],
                ],
                q % 2 ? shadeRgb(t, 1.1) : t,
                row * 2 + 0.5 + q * 0.05,
              );
          else puff(poly, a, y + h * 0.4, h * 0.45, t, row * 2 + 0.5);
        }
      }
    } else if (o.kind === 'dunes') {
      for (let row = 0; row < 3; row++) {
        const s = row * 2.1 + (o.seed ?? 1);
        const top = (a: number) => H * (0.8 - row * 0.24) * (0.3 + 0.7 * wave(a, s));
        const c = lerpColor(o.color, hazeColor, 0.45 - row * 0.22);
        band(top, col(c, 1.06), row * 2);
        // the shaded side falls away from the crest
        band((a) => top(a) - 0.5 - 1.6 * wave(a * 2, s + 1), col(c, 0.88), row * 2 + 0.3);
      }
    } else if (o.kind === 'mesas') {
      for (let row = 0; row < 2; row++) {
        const n = Math.round((span / 360) * (row ? 9 : 13));
        for (let k = 0; k < n; k++) {
          const a = from + ((k + range(0.1, 0.9)) / n) * span;
          const h = H * (row ? range(0.5, 1) : range(0.3, 0.6)),
            w = range(3, 9) * (H / 9);
          const c = lerpColor(o.color, hazeColor, row ? 0 : 0.35);
          const left = litLeft(a);
          const strata = [0, 0.3, 0.5, 0.68, 0.88, 1];
          const wide = (t: number) => w * (t < 0.5 ? mix(1.7, 1.06, t * 2) : 1);
          for (let q = 0; q < 5; q++) {
            const [t0, t1] = [strata[q], strata[q + 1]];
            const y = (t: number) => LOW * (1 - t) + h * t;
            const tone = q % 2 ? 0.86 : 1.02;
            const split = (t: number) => a + wide(t) * (left ? 0.45 : -0.45);
            const b = k * 0.1 + row * 4;
            poly(
              [
                [a - wide(t0), y(t0)],
                [split(t0), y(t0)],
                [split(t1), y(t1)],
                [a - wide(t1), y(t1)],
              ],
              col(c, tone * (left ? 1 : 0.68)),
              b,
            );
            poly(
              [
                [split(t0), y(t0)],
                [a + wide(t0), y(t0)],
                [a + wide(t1), y(t1)],
                [split(t1), y(t1)],
              ],
              col(c, tone * (left ? 0.68 : 1)),
              b,
            );
          }
        }
      }
      band((a) => H * 0.12 * (0.4 + wave(a, 3)), col(o.color, 0.9), 9);
    } else if (o.kind === 'pyramids') {
      for (const [a, h] of [
        [-118, 1],
        [-101, 0.66],
        [-88, 0.42],
        [35, 0.9],
        [52, 0.55],
        [160, 0.7],
      ]) {
        const top = H * h,
          w = top * 1.35;
        const left = litLeft(a);
        const ridge = a + w * (left ? 0.35 : -0.35);
        const N = 7;
        for (let q = 0; q < N; q++) {
          const [t0, t1] = [q / N, (q + 1) / N];
          const x = (p: number, t: number) => mix(p, a, t);
          const side = (p0: number, p1: number, k: number) =>
            poly(
              [
                [x(p0, t0), mix(-1, top, t0)],
                [x(p1, t0), mix(-1, top, t0)],
                [x(p1, t1), mix(-1, top, t1)],
                [x(p0, t1), mix(-1, top, t1)],
              ],
              col(o.color, k * (q % 2 ? 0.95 : 1.02)),
            );
          side(a - w, ridge, left ? 1.05 : 0.66);
          side(ridge, a + w, left ? 0.66 : 1.05);
        }
      }
    } else if (o.kind === 'islands') {
      const n = Math.round((span / 360) * 9);
      const leaf = o.accent ?? 0x2f8a4a;
      for (let k = 0; k < n; k++) {
        const a = from + ((k + range(0.15, 0.85)) / n) * span;
        const w = range(4, 10) * (H / 6),
          h = H * range(0.2, 0.45);
        const hump = (q: number, yy: number, c: RGB, up: number) =>
          poly(
            Array.from({ length: 11 }, (_, m): P => {
              const t = m / 10;
              return [
                a + (t * 2 - 1) * w * q,
                yy + Math.sin(t * Math.PI) ** 0.7 * h * q * (1 + 0.2 * Math.sin(t * 9 + k)),
              ];
            }).reverse(),
            c,
            up,
          );
        hump(1, -0.55, col(lerpColor(C.sand, o.color, 0.35)), k * 0.02);
        hump(0.8, -0.1, col(leaf, 0.85), k * 0.02 + 0.2);
        for (let q = 0; q < 2 + Math.floor(r() * 3); q++) {
          const x = a + range(-0.6, 0.6) * w;
          palmAt(poly, x, h * 0.55, H * range(0.45, 0.75), col(o.color), col(leaf), r, 1 + q * 0.2);
        }
      }
    } else if (o.kind === 'skyline' || o.kind === 'ruins') {
      const ruin = o.kind === 'ruins';
      const lamp = o.accent ?? C.yellow;
      for (let row = 0; row < 2; row++) {
        const c = lerpColor(o.color, hazeColor, row ? 0 : 0.38);
        let a = from;
        while (a < to - 1) {
          const w = Math.min(range(2.2, 5.4), to - a);
          // towers stand together downtown
          const town = 0.5 + 0.5 * Math.cos(((a + 95) * 2 * Math.PI) / 180);
          const h = H * (row ? 0.62 : 1) * (0.3 + 0.7 * r() * (0.45 + 0.55 * town));
          const up = row * 6;
          const front = col(c, range(0.9, 1.12)),
            side = shadeRgb(front, 0.66);
          const s = w * 0.24;
          if (ruin) {
            // broken tops
            const n = 4;
            const pts: P[] = [
              [a, LOW],
              [a + w, LOW],
            ];
            for (let q = n; q >= 0; q--) pts.push([a + (w * q) / n, h * range(0.6, 1)]);
            // (not convex: strips)
            for (let q = 0; q < n; q++)
              poly(
                [
                  [pts[2 + n - q][0], LOW],
                  [pts[1 + n - q][0], LOW],
                  pts[1 + n - q],
                  pts[2 + n - q],
                ],
                front,
                up,
              );
            rect(a + w - s, LOW, s, h * 0.62 - LOW, side, up + 0.3);
          } else {
            rect(a, LOW, w - s, h - LOW, front, up);
            rect(a + w - s, LOW, s, h - LOW, side, up);
            rect(a, h, w - s, 0.22, shadeRgb(front, 1.25), up);
            const kind = r();
            if (h > H * 0.55 && kind < 0.4) {
              rect(a + w * 0.3, h, 0.16, H * 0.22, side, up);
              rect(a + w * 0.3 - 0.08, h + H * 0.22, 0.32, 0.32, rgbOf(C.red), up + 0.2);
            } else if (kind < 0.7) rect(a + w * 0.14, h + 0.2, w * 0.42, 0.75, side, up);
          }
          const cols = Math.max(2, Math.floor((w - s) / 0.85));
          const cw = (w - s) / cols;
          for (let y = 0.5; y < (ruin ? h * 0.52 : h) - 0.8; y += 1.05)
            for (let q = 0; q < cols; q++) {
              const on = r();
              if (on > (ruin ? 0.1 : 0.46)) {
                if (ruin && on > 0.4)
                  rect(a + q * cw + cw * 0.28, y, cw * 0.44, 0.5, shadeRgb(front, 0.6), up + 0.35);
                continue;
              }
              rect(
                a + q * cw + cw * 0.28,
                y,
                cw * 0.44,
                0.5,
                rgbOf(lerpColor(on < 0.07 ? C.cyan : lamp, c, on * (row ? 0.7 : 1.3))),
                up + 0.4,
              );
            }
          a += w + (r() < 0.25 ? range(0.3, 1.6) : 0);
        }
      }
      band(() => 0.5, col(o.color, 0.7), 13);
    } else if (o.kind === 'factory') {
      const lamp = o.accent ?? C.green;
      let a = from;
      while (a < to - 4) {
        const w = range(5, 10);
        const c = lerpColor(o.color, hazeColor, range(0, 0.3));
        const front = col(c),
          side = shadeRgb(front, 0.7);
        const kind = r();
        const h = H * range(0.24, 0.42);
        if (kind < 0.42) {
          // a hall with a saw roof
          rect(a, LOW, w, h - LOW, front);
          for (let q = 0; q < 3; q++) {
            const x = a + (q * w) / 3;
            poly(
              [
                [x, h],
                [x + w / 3, h],
                [x + w / 3, h + 1],
              ],
              side,
            );
            rect(x + w * 0.1, h * 0.5, w * 0.12, 0.7, rgbOf(lerpColor(lamp, c, 0.25)), 0.3);
          }
        } else if (kind < 0.8) {
          // chimneys with stripes
          for (let q = 0; q < 2; q++) {
            const x = a + 1 + q * w * 0.42,
              t = H * range(0.7, 1.1),
              b = 0.8;
            poly(
              [
                [x - b, LOW],
                [x + b, LOW],
                [x + b * 0.62, t],
                [x - b * 0.62, t],
              ],
              front,
            );
            poly(
              [
                [x + b * 0.2, LOW],
                [x + b, LOW],
                [x + b * 0.62, t],
                [x + b * 0.1, t],
              ],
              side,
              0.2,
            );
            rect(x - b * 0.7, t * 0.84, b * 1.4, 0.5, col(C.red), 0.3);
            rect(x - b * 0.66, t * 0.94, b * 1.32, 0.5, col(C.white), 0.3);
            const smoke = col(lerpColor(hazeColor, C.ink, 0.35));
            for (let m = 0; m < 4; m++)
              puff(
                poly,
                x + m * 1.1 + 0.3,
                t + 0.9 + m * 1.05,
                0.75 + m * 0.35,
                shadeRgb(smoke, 1 + m * 0.12),
                -1,
              );
          }
          rect(a, LOW, w, H * 0.16 - LOW, side, 0.25);
        } else {
          // a round tank
          puff(poly, a + w / 2, H * 0.2, w * 0.3, front, 0);
          rect(a + w * 0.2, LOW, w * 0.6, H * 0.2 - LOW, front, 0.1);
          rect(a + w * 0.2, H * 0.2, w * 0.6, 0.35, rgbOf(lerpColor(lamp, c, 0.3)), 0.3);
        }
        a += w * range(0.85, 1.25);
      }
      band(() => 0.7, col(o.color, 0.72), 3);
    } else if (o.kind === 'volcano') {
      const lava = o.accent ?? C.lava;
      const cone = (a: number, h: number, w: number, up: number) => {
        plane = a;
        const N = 8;
        const rim = 0.17;
        const x = (q: number, t: number) =>
          a + (q * 2 - 1) * w * (rim + (1 - rim) * (1 - t) ** 1.7);
        const T = 6;
        for (let q = 0; q < N; q++)
          for (let t = 0; t < T; t++) {
            const left = litLeft(a);
            const lit = left ? 1 - q / N : (q + 1) / N;
            const y = (v: number) => mix(LOW, h, v) + (v === 1 ? 0.35 * Math.sin(q * 2.4) : 0);
            poly(
              [
                [x(q / N, t / T), y(t / T)],
                [x((q + 1) / N, t / T), y(t / T)],
                [x((q + 1) / N, (t + 1) / T), mix(LOW, h, (t + 1) / T)],
                [x(q / N, (t + 1) / T), mix(LOW, h, (t + 1) / T)],
              ],
              col(o.color, 0.6 + 0.55 * lit + ((q + t) % 2 ? 0.06 : 0)),
              up,
            );
          }
        // glowing mouth and streams
        poly(
          [
            [a - w * rim * 0.9, h - 0.1],
            [a - w * rim * 0.6, h - 0.7],
            [a + w * rim * 0.6, h - 0.7],
            [a + w * rim * 0.9, h - 0.1],
          ],
          rgbOf(C.yellow),
          up + 0.4,
        );
        for (const [q0, len] of [
          [0.44, 0.75],
          [0.6, 0.5],
          [0.3, 0.38],
        ])
          for (let t = 0; t < 7; t++) {
            const v0 = 1 - (t / 7) * len,
              v1 = 1 - ((t + 1) / 7) * len;
            const q = (v: number) => q0 + 0.035 * Math.sin(v * 21 + q0 * 9);
            const s = 0.035 + 0.012 * Math.sin(t * 2);
            poly(
              [
                [x(q(v0) - s, v0), mix(LOW, h, v0)],
                [x(q(v0) + s, v0), mix(LOW, h, v0)],
                [x(q(v1) + s, v1), mix(LOW, h, v1)],
                [x(q(v1) - s, v1), mix(LOW, h, v1)],
              ],
              rgbOf(lerpColor(C.yellow, lava, Math.min(1, t / 3))),
              up + 0.5,
            );
          }
        // a plume of smoke
        for (let m = 0; m < 9; m++) {
          const c = lerpColor(
            lerpColor(0x3a2430, hazeColor, 0.25),
            lava,
            Math.max(0, 0.4 - m * 0.14),
          );
          puff(
            poly,
            a + Math.sin(m * 1.7) * 1.2 + m * 0.9,
            h + 1 + m * 1.35,
            1.5 + m * 0.42,
            rgbOf(c),
            up - 1 - m * 0.1,
          );
        }
      };
      cone(-104, H, H * 1.45, 1);
      cone(30, H * 0.7, H, 1);
      cone(150, H * 0.85, H * 1.25, 1);
      plane = null;
      band((a) => H * 0.24 * wave(a, 1.2), col(o.color, 0.62), 3);
    } else if (o.kind === 'reef') {
      for (let row = 0; row < 2; row++) {
        const c = lerpColor(o.color, hazeColor, 0.5 - row * 0.3);
        const s = row * 2 + (o.seed ?? 1);
        band((a) => H * (0.5 - row * 0.16) * wave(a, s), col(c), row * 3, 4);
        const n = Math.round((span / 360) * 42);
        for (let k = 0; k < n; k++) {
          const a = from + ((k + r()) / n) * span;
          const y = H * (0.5 - row * 0.16) * wave(a, s) - 0.6;
          const h = H * range(0.25, 0.8);
          const kind = r();
          if (kind < 0.5) {
            // kelp: a swaying ribbon
            let x = a;
            for (let m = 0; m < 6; m++) {
              const nx = a + Math.sin(m * 1.1 + k) * 0.7,
                w = 0.34 * (1 - m / 8);
              poly(
                [
                  [x - w, y + (h * m) / 6],
                  [x + w, y + (h * m) / 6],
                  [nx + w * 0.8, y + (h * (m + 1)) / 6],
                  [nx - w * 0.8, y + (h * (m + 1)) / 6],
                ],
                shadeRgb(col(lerpColor(c, C.teal, 0.12)), m % 2 ? 0.9 : 1.05),
                row * 3 + 0.4,
              );
              x = nx;
            }
          } else if (kind < 0.78) {
            const cc = col(lerpColor(c, [o.accent ?? C.coral, C.pink, C.violet][k % 3], 0.4));
            for (let m = 0; m < 5; m++) {
              const t = (m / 4 - 0.5) * 1.9;
              const [dx, dy] = [Math.sin(t), Math.cos(t)];
              const l = h * 0.6;
              poly(
                [
                  [a - 0.16, y],
                  [a + 0.16, y],
                  [a + dx * l + 0.24, y + dy * l],
                  [a + dx * l - 0.24, y + dy * l],
                ],
                cc,
                row * 3 + 0.5,
              );
            }
          } else puff(poly, a, y + 0.4, h * 0.4, col(c, 0.88), row * 3 + 0.4);
        }
      }
    } else if (o.kind === 'candy') {
      const tones = [o.color, o.accent ?? 0xa0f0d8, 0xfff0b8, 0xc8a8ff];
      for (let row = 0; row < 2; row++) {
        const n = Math.round((span / 360) * (row ? 24 : 16));
        for (let k = 0; k < n; k++) {
          const a = from + ((k + r() * 0.6) / n) * span;
          plane = a;
          const q = H * (row ? range(0.35, 0.55) : range(0.6, 0.95));
          const c = lerpColor(tones[Math.floor(r() * 4)], hazeColor, row ? 0 : 0.35);
          const up = row * 5 + (k % 7) * 0.5;
          puff(poly, a, -1, q, col(c), up);
          // icing that runs down
          const ice = col(lerpColor(C.white, c, 0.14));
          for (let m = 0; m < 7; m++) {
            const t0 = -1 + (2 * m) / 7,
              t1 = -1 + (2 * (m + 1)) / 7;
            const y = (t: number) => -1 + Math.sqrt(1 - t * t * 0.62) * q;
            const drop = q * (0.24 + 0.2 * Math.abs(Math.sin(m * 2.1 + k)));
            const x = (t: number) => a + t * q * 0.79;
            poly(
              [
                [x(t0), y(t0) - drop],
                [x(t1), y(t1) - drop],
                [x(t1), y(t1) - 0.05],
                [x(t0), y(t0) - 0.05],
              ],
              ice,
              up + 0.2,
            );
          }
          if (row && k % 4 === 0) {
            // a lollipop
            const x = a + q * 0.9,
              h = H * range(0.8, 1.15),
              s = H * 0.19;
            rect(x - 0.14, LOW, 0.28, h - LOW, rgbOf(C.white), up + 3);
            const d = decal(g, x, h);
            const rr = R - 9 * 0.0055;
            const lc = [C.pink, C.teal, C.violet][Math.floor(r() * 3)];
            for (let m = 0; m < 4; m++)
              d.disc(s * (1 - m * 0.25), rgbOf(m % 2 ? C.white : lc), rr - m * 0.002);
          }
        }
      }
    } else if (o.kind === 'wire') {
      const line = rgbOf(o.accent ?? C.pink);
      const step = 5;
      const peak = (k: number, row: number) => {
        const a = from + k * step;
        // low where the sun sets (straight ahead), high at the sides
        const gap = Math.min(1, Math.abs(((a + 90 + 540) % 360) - 180) / 34);
        const h = [0, 0.42, 1][row] * (0.45 + 0.55 * hashOf(k % Math.round(span / step), row));
        return Math.max(row ? 0.3 * row : -1, H * h * (0.12 + 0.88 * gap ** 1.3));
      };
      const pt = (k: number, row: number): P => [
        from + k * step + (row % 2 ? step / 2 : 0),
        peak(k, row),
      ];
      const edge = (p: P, q: P, k: number) => {
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
        const l = Math.hypot(dx, dy) || 1,
          w = 0.075;
        const [nx, ny] = [(-dy / l) * w, (dx / l) * w];
        poly(
          [
            [p[0] - nx, p[1] - ny],
            [q[0] - nx, q[1] - ny],
            [q[0] + nx, q[1] + ny],
            [p[0] + nx, p[1] + ny],
          ],
          shadeRgb(line, k),
          0.5,
        );
      };
      const n = Math.round(span / step);
      for (let k = 0; k < n; k++)
        for (let row = 0; row < 2; row++) {
          const odd = row % 2;
          const [p, q] = [pt(k, row), pt(k + 1, row)];
          const [u, v] = [pt(k + odd, row + 1), pt(k + odd - 1, row + 1)];
          poly([p, q, u], col(o.color, 0.8 + 0.3 * hashOf(k, row + 5)));
          poly([p, u, v], col(o.color, 0.7 + 0.3 * hashOf(k, row + 9)));
          edge(p, u, 1);
          edge(p, v, 0.85);
          edge(v, u, 1);
        }
      band(() => 0, col(o.color, 0.6), 0.2, step);
    }
  });
}

const hashOf = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const shadeHex = (c: number, k: number) =>
  k <= 1 ? lerpColor(0, c, k) : lerpColor(c, 0xffffff, Math.min(1, (k - 1) * 0.9));
const shadeRgb = shade;

type Poly = (pts: P[], c: RGB, up?: number) => void;

/** a round thing: a bush, a dome, a cloud of smoke – two tones */
function puff(poly: Poly, a: number, e: number, q: number, c: RGB, up: number) {
  const ring = (s: number, dx: number, dy: number): P[] =>
    Array.from({ length: 12 }, (_, i) => {
      const t = (i / 12) * 2 * Math.PI;
      return [a + dx + Math.cos(t) * q * s, e + dy + Math.sin(t) * q * s];
    });
  poly(ring(1, 0, 0), shade(c, 0.88), up);
  poly(ring(0.78, -q * 0.14, q * 0.16), c, up + 0.06);
}

function palmAt(
  poly: Poly,
  a: number,
  e: number,
  h: number,
  trunk: RGB,
  leaf: RGB,
  r: () => number,
  up: number,
) {
  const lean = (r() - 0.5) * h * 0.5;
  const N = 4;
  const x = (t: number) => a + lean * t * t;
  for (let i = 0; i < N; i++) {
    const [t0, t1] = [i / N, (i + 1) / N];
    const w = (t: number) => h * (0.05 - 0.022 * t);
    poly(
      [
        [x(t0) - w(t0), e + h * t0],
        [x(t0) + w(t0), e + h * t0],
        [x(t1) + w(t1), e + h * t1],
        [x(t1) - w(t1), e + h * t1],
      ],
      trunk,
      up,
    );
  }
  for (let i = 0; i < 7; i++) {
    const t = -0.35 + (i / 6) * (Math.PI + 0.7);
    const [dx, dy] = [Math.cos(t), Math.sin(t)];
    const l = h * 0.5;
    const [cx, cy] = [x(1), e + h];
    const mid: P = [cx + dx * l * 0.55, cy + dy * l * 0.42 + l * 0.12];
    const tip: P = [cx + dx * l, cy + dy * l * 0.45 - l * 0.22];
    poly([[cx, cy - h * 0.03], mid, tip], shade(leaf, 0.8 + 0.3 * r()), up + 0.1 + i * 0.01);
    poly(
      [[cx, cy + h * 0.05], tip, [mid[0], mid[1] + h * 0.06]],
      shade(leaf, 0.95 + 0.25 * r()),
      up + 0.12 + i * 0.01,
    );
  }
}

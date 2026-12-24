/**
 * Golf – the ball: swing → launch, then the flight (drag, lift from the back spin, side spin, wind),
 * the bounces, the roll over the slopes of the green, trees, water, out of bounds and the cup.
 * The server decides; the TV replays the recorded frames.
 */
import {
  BALL_R,
  CLUBS,
  CAPTURE_R,
  FULL_RATE,
  LIE_POWER,
  PUTT_K,
  SHOT_FPS,
  heightAt,
  pointAt,
  slopeAt,
  surfaceAt,
  toPath,
  type Hole,
  type Lie,
  type ShotEvent,
  type Wind,
} from '../../../shared/games/golf.ts';
import type { GolfSwing } from '../../../shared/golf-swing.ts';

const G = 9.81;
const D2R = Math.PI / 180;
/** drag: ½ ρ Cd A / m */
const K_DRAG = (0.5 * 1.2 * 0.25 * 0.00143) / 0.0459;
/** lift: ½ ρ A / m */
const K_LIFT = (0.5 * 1.2 * 0.00143) / 0.0459;
const DT = 1 / 240;
const MAX_S = 26;

export interface Launch {
  /** m/s */
  speed: number;
  /** degrees above the ground */
  vAngle: number;
  /** degrees, 0 = +y, + = right */
  dir: number;
  /** back spin in rpm */
  spin: number;
  /** tilt of the spin axis in degrees (+ curves to the right) */
  tilt: number;
  putt: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const randn = () => {
  let u = 0;
  while (!u) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
};

/** Launch angle of a club (dynamic loft). */
const launchAngle = (loft: number) => loft * 0.85 + 2.5;

// ------------------------------------------------------------------ flight on flat ground

/** Carry (m) of a ball on flat ground without wind – to find the speed of a full swing per club. */
function carryOf(speed: number, vAngle: number, spin: number): number {
  const a = vAngle * D2R;
  let vx = 0,
    vy = Math.cos(a) * speed,
    vz = Math.sin(a) * speed;
  let y = 0,
    z = 0;
  let w = (spin * 2 * Math.PI) / 60;
  for (let t = 0; t < 20; t += DT) {
    const v = Math.hypot(vx, vy, vz);
    const S = (BALL_R * w) / Math.max(1, v);
    const cl = clamp(1.6 * S, 0, 0.32);
    // lift ⟂ to v in the vertical plane
    const hv = Math.hypot(vx, vy) || 1;
    const lz = hv / v;
    const ly = -vz / v;
    vy += (-K_DRAG * v * vy + K_LIFT * v * v * cl * ly * (vy / hv)) * DT;
    vz += (-G - K_DRAG * v * vz + K_LIFT * v * v * cl * lz) * DT;
    y += vy * DT;
    z += vz * DT;
    w *= 1 - DT / 22;
    if (z < 0 && t > 0.05) return y;
  }
  return y;
}

/** Ball speed (m/s) of a full swing with each club, so that its carry matches the table. */
export const FULL_SPEED: number[] = CLUBS.map((c) => {
  if (c.putter) return 0;
  let lo = 10,
    hi = 110;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (carryOf(mid, launchAngle(c.loft), c.spin) < c.carry) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
});

// ------------------------------------------------------------------ swing → launch

export interface LaunchInfo {
  launch: Launch;
  power: number;
  clubKmh: number;
}

/** Maps a measured swing (clamped by the caller) to the launch of the ball. */
export function launchOf(s: GolfSwing, club: number, lie: Lie, aim: number): LaunchInfo {
  const c = CLUBS[club];
  const face = clamp(s.face, -25, 25);
  const path = clamp(s.path, -20, 20);
  const contact = clamp(s.contact, 0, 1);
  if (c.putter) {
    const rate = clamp(s.rate, 0, 9);
    const lieK = lie === 'green' ? 1 : lie === 'fringe' ? 0.9 : LIE_POWER[lie] * 0.8;
    const speed = rate * PUTT_K * lieK * (0.85 + 0.15 * contact);
    return {
      launch: {
        speed,
        vAngle: 2,
        dir: aim + face * 0.45 + randn() * (0.3 + (1 - contact) * 1.2),
        spin: 0,
        tilt: 0,
        putt: true,
      },
      power: rate / 4,
      clubKmh: Math.round(rate * 0.9 * 3.6),
    };
  }
  // power: the turning speed, capped by the backswing (a flick of the wrist is no full swing)
  const cap = 0.35 + 0.82 * clamp(s.top / 170, 0, 1);
  let power = clamp(s.rate / FULL_RATE, 0, 1.2);
  power = Math.min(power, cap);
  // no follow-through: the swing was slowed down before the ball
  if (s.follow < Math.max(25, 0.25 * s.top)) power *= 0.93;
  let speed = FULL_SPEED[club] * power;
  let vAngle = launchAngle(c.loft);
  let spin = c.spin * (0.55 + 0.45 * power);
  // the contact
  const miss = 1 - contact;
  if (s.strike === 'fat') speed *= 1 - 0.45 * miss;
  else if (s.strike === 'thin') {
    speed *= 1 - 0.18 * miss;
    vAngle *= 1 - 0.55 * miss;
    spin *= 1 - 0.5 * miss;
  }
  // the lie
  const sandWedge = c.id === 'sw';
  speed *= lie === 'bunker' && sandWedge ? 0.9 : LIE_POWER[lie];
  if (lie === 'rough' || lie === 'deep') spin *= 0.55;
  if (lie === 'bunker') vAngle += sandWedge ? 4 : -3;
  // tempo: rushed or very slow swings scatter more
  const tempoErr = s.meter ? 0 : clamp(Math.abs(Math.log(clamp(s.tempo, 0.3, 12) / 3)) * 2.2, 0, 4);
  const dir = aim + 0.75 * face + 0.25 * path + randn() * (0.4 + miss * 2.5 + tempoErr * 0.6);
  const tilt = clamp((face - path) * 1.8, -32, 32);
  return {
    launch: { speed, vAngle, dir, spin, tilt, putt: false },
    power,
    // club head speed: the turn × the radius of the club head about the shoulders
    clubKmh: Math.round(s.rate * 1.65 * 3.6),
  };
}

/** An automatic shot (time is up, a bot): a decent swing with some errors. */
export function autoSwing(club: number, dist: number, quality = 0.6): GolfSwing {
  const c = CLUBS[club];
  const err = 1 - quality;
  let rate: number;
  if (c.putter) {
    // the putt speed that rolls about `dist` on a green (μ g ≈ 0.74 m/s²)
    rate = Math.sqrt(2 * 0.74 * Math.max(0.5, dist)) / PUTT_K;
    rate *= 1 + randn() * 0.12 * err;
  } else {
    const want = clamp(dist / (c.carry * 1.07), 0.3, 1);
    rate = FULL_RATE * want * (1 + randn() * 0.08 * err);
  }
  return {
    rate: Math.max(0.3, rate),
    face: randn() * 6 * err,
    path: randn() * 4 * err,
    contact: clamp(1 - Math.abs(randn()) * 0.35 * err, 0, 1),
    strike: 'pure',
    top: c.putter ? 20 : 180,
    follow: c.putter ? 20 : 200,
    tempo: 3,
    lefty: false,
  };
}

// ------------------------------------------------------------------ the ball on the hole

interface Ground {
  /** restitution of a bounce */
  e: number;
  /** share of the speed along the ground a bounce keeps */
  keep: number;
  /** rolling friction (× g) */
  mu: number;
}
const GROUND: Record<Lie, Ground> = {
  tee: { e: 0.36, keep: 0.78, mu: 0.2 },
  fairway: { e: 0.36, keep: 0.78, mu: 0.2 },
  fringe: { e: 0.3, keep: 0.74, mu: 0.15 },
  green: { e: 0.27, keep: 0.74, mu: 0.075 },
  rough: { e: 0.2, keep: 0.58, mu: 0.45 },
  deep: { e: 0.14, keep: 0.42, mu: 0.85 },
  bunker: { e: 0.03, keep: 0.18, mu: 1.6 },
  water: { e: 0, keep: 0, mu: 9 },
  oob: { e: 0.2, keep: 0.5, mu: 0.6 },
};

export interface SimResult {
  frames: number[];
  events: [number, ShotEvent][];
  landAt: number;
  land: [number, number] | null;
  to: [number, number];
  lie: Lie;
  holed: boolean;
  penalty: 'water' | 'oob' | null;
  /** where the ball went into the water */
  splash: [number, number] | null;
  carry: number;
  total: number;
}

/** Flies, bounces and rolls a ball from `from` with the launch. */
export function simulate(h: Hole, from: [number, number], l: Launch, wind: Wind): SimResult {
  const frames: number[] = [];
  const events: [number, ShotEvent][] = [];
  const d = l.dir * D2R;
  const a = l.vAngle * D2R;
  const fx = Math.sin(d),
    fy = Math.cos(d);
  let x = from[0],
    y = from[1];
  let z = heightAt(h, x, y) + BALL_R;
  let vx = fx * Math.cos(a) * l.speed,
    vy = fy * Math.cos(a) * l.speed,
    vz = Math.sin(a) * l.speed;
  let w = (l.spin * 2 * Math.PI) / 60;
  const tilt = l.tilt * D2R;
  const wx = Math.sin(wind.dir * D2R) * wind.speed,
    wy = Math.cos(wind.dir * D2R) * wind.speed;
  // a putt starts on the ground
  let rolling = l.putt || l.speed < 3;
  let landAt = -1;
  let land: [number, number] | null = null;
  let holed = false;
  let penalty: SimResult['penalty'] = null;
  let splash: [number, number] | null = null;
  const hitTrees = new Set<number>();
  // trees near the line of the shot (the rest can't be hit)
  const near = h.trees
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => {
      const px = t.x - x,
        py = t.y - y;
      const along = px * fx + py * fy;
      return along > -10 && along < 320 && Math.abs(px * fy - py * fx) < 60;
    });
  let nextFrame = 0;
  let t = 0;
  const ev = (e: ShotEvent) => events.push([frames.length / 3, e]);
  const record = () => {
    while (t >= nextFrame) {
      frames.push(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100));
      nextFrame += 1 / SHOT_FPS;
    }
  };
  record();
  let still = 0;
  // the ground under the ball: what one step ends with, the next one starts with
  let gz = heightAt(h, x, y);
  for (; t < MAX_S; t += DT) {
    if (!rolling) {
      // ------------------------------------------------ in the air
      const wk = clamp((z - gz) / 10 + 0.35, 0, 1);
      const rx = vx - wx * wk,
        ry = vy - wy * wk,
        rz = vz;
      const v = Math.hypot(rx, ry, rz) || 1;
      const S = (BALL_R * w) / Math.max(1, v);
      const cl = clamp(1.6 * S, 0, 0.32);
      // lift: up and across the flight; the tilted spin axis turns it sideways
      const hv = Math.hypot(rx, ry) || 1;
      // "up" perpendicular to v in the vertical plane, and "right" of the flight
      const ux = (-rz / v) * (rx / hv),
        uy = (-rz / v) * (ry / hv),
        uz = hv / v;
      const sx = ry / hv,
        sy = -rx / hv;
      const lx = Math.cos(tilt) * ux + Math.sin(tilt) * sx;
      const ly = Math.cos(tilt) * uy + Math.sin(tilt) * sy;
      const lz = Math.cos(tilt) * uz;
      const L = K_LIFT * v * v * cl;
      vx += (-K_DRAG * v * rx + L * lx) * DT;
      vy += (-K_DRAG * v * ry + L * ly) * DT;
      vz += (-G - K_DRAG * v * rz + L * lz) * DT;
      x += vx * DT;
      y += vy * DT;
      z += vz * DT;
      w *= 1 - DT / 22;
      // trees: the crown stops and scatters the ball, the trunk bounces it back
      for (const { t: tr, i } of near) {
        if (hitTrees.has(i)) continue;
        const dx = x - tr.x,
          dy = y - tr.y;
        const reach = tr.r + 0.5;
        if (dx * dx + dy * dy > reach * reach) continue;
        const hd = Math.hypot(dx, dy);
        const tg = heightAt(h, tr.x, tr.y);
        const cz = tg + tr.h * 0.62;
        const crown = Math.hypot(hd, (z - cz) / 1.5) < tr.r;
        const trunk = hd < 0.4 && z < tg + tr.h * 0.45;
        if (!crown && !trunk) continue;
        hitTrees.add(i);
        ev('tree');
        if (trunk) {
          vx = (-vx * 0.45 + dx * 2) * 0.6;
          vy = (-vy * 0.45 + dy * 2) * 0.6;
        } else {
          const sp = Math.hypot(vx, vy, vz) * (0.12 + Math.random() * 0.15);
          const ang = Math.random() * Math.PI * 2;
          vx = Math.cos(ang) * sp + vx * 0.08;
          vy = Math.sin(ang) * sp + vy * 0.08;
          vz = Math.random() * sp * 0.5;
          w *= 0.3;
        }
      }
      gz = heightAt(h, x, y);
      // the flagstick
      if (Math.hypot(x - h.pin[0], y - h.pin[1]) < 0.035 && z - gz < 2.2) {
        ev('pin');
        vx *= -0.15;
        vy *= -0.15;
        vz = Math.min(vz, 0) * 0.2;
      }
      if (x < h.bounds.x0 || x > h.bounds.x1 || y < h.bounds.y0 || y > h.bounds.y1) {
        penalty = 'oob';
        record();
        break;
      }
      const ground = gz + BALL_R;
      if (z <= ground && vz < 0) {
        z = ground;
        const lie = surfaceAt(h, x, y);
        if (landAt < 0) {
          landAt = frames.length / 3;
          land = [x, y];
        }
        if (lie === 'water') {
          ev('splash');
          penalty = 'water';
          splash = [x, y];
          z = h.waterLevel;
          record();
          break;
        }
        // the cup catches a ball that drops right into it
        if (Math.hypot(x - h.pin[0], y - h.pin[1]) < CAPTURE_R && Math.hypot(vx, vy) < 2.5) {
          holed = true;
          ev('cup');
          x = h.pin[0];
          y = h.pin[1];
          z -= 0.08;
          record();
          break;
        }
        const g = GROUND[lie];
        const [sx0, sy0] = slopeAt(h, x, y);
        // normal of the ground
        const nl = Math.hypot(sx0, sy0, 1);
        const nx = -sx0 / nl,
          ny = -sy0 / nl,
          nz = 1 / nl;
        const vn = vx * nx + vy * ny + vz * nz;
        let tx = vx - vn * nx,
          ty = vy - vn * ny,
          tz = vz - vn * nz;
        let keep = g.keep;
        // a wedge with lots of back spin bites on the green
        if (w > 450) keep *= lie === 'green' ? 0.3 : 0.5;
        else if (w > 250) keep *= 0.75;
        tx *= keep;
        ty *= keep;
        tz *= keep;
        w *= 0.45;
        const bounce = -vn * g.e;
        if (bounce > 1) {
          ev('bounce');
          vx = tx + bounce * nx;
          vy = ty + bounce * ny;
          vz = tz + bounce * nz;
        } else {
          vx = tx;
          vy = ty;
          vz = 0;
          rolling = true;
          if (lie === 'bunker') ev('bounce');
        }
      }
    } else {
      // ------------------------------------------------ on the ground
      const lie = surfaceAt(h, x, y);
      if (lie === 'water') {
        ev('splash');
        penalty = 'water';
        splash = [x, y];
        z = h.waterLevel;
        record();
        break;
      }
      if (landAt < 0) {
        landAt = frames.length / 3;
        land = [x, y];
      }
      const g = GROUND[lie];
      const [sx0, sy0] = slopeAt(h, x, y);
      const v = Math.hypot(vx, vy);
      // friction against the motion, gravity down the slope
      const fr = g.mu * G;
      let ax = -G * sx0,
        ay = -G * sy0;
      if (v > 1e-4) {
        ax -= (fr * vx) / v;
        ay -= (fr * vy) / v;
      }
      const nvx = vx + ax * DT,
        nvy = vy + ay * DT;
      // friction can stop the ball, not push it back
      if (v > 1e-4 && nvx * vx + nvy * vy <= 0) {
        vx = 0;
        vy = 0;
      } else {
        vx = nvx;
        vy = nvy;
      }
      const slopeF = G * Math.hypot(sx0, sy0);
      if (Math.hypot(vx, vy) < 0.03 && slopeF < fr * 1.3) {
        vx = 0;
        vy = 0;
        still += DT;
      } else still = 0;
      x += vx * DT;
      y += vy * DT;
      z = heightAt(h, x, y) + BALL_R;
      // the cup
      const cd = Math.hypot(x - h.pin[0], y - h.pin[1]);
      const sp = Math.hypot(vx, vy);
      if (cd < CAPTURE_R) {
        if (sp < 1.35) {
          holed = true;
          ev('cup');
          x = h.pin[0];
          y = h.pin[1];
          z -= 0.08;
          record();
          break;
        }
        if (sp < 2.3) {
          // lipped out: turned away and slowed down
          ev('lip');
          const ang = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.7);
          const c = Math.cos(ang),
            s = Math.sin(ang);
          const nvx2 = (vx * c - vy * s) * 0.45;
          vy = (vx * s + vy * c) * 0.45;
          vx = nvx2;
          x += vx * 0.03;
          y += vy * 0.03;
        }
      }
      if (x < h.bounds.x0 || x > h.bounds.x1 || y < h.bounds.y0 || y > h.bounds.y1) {
        penalty = 'oob';
        record();
        break;
      }
      if (still > 0.15) break;
    }
    record();
  }
  record();
  ev('rest');
  const lie = penalty === 'water' ? 'water' : surfaceAt(h, x, y);
  if (!penalty && lie === 'oob') penalty = 'oob';
  return {
    frames,
    events,
    landAt: Math.max(0, landAt),
    land,
    to: [x, y],
    lie,
    holed,
    penalty,
    splash,
    carry: land ? Math.hypot(land[0] - from[0], land[1] - from[1]) : 0,
    total: Math.hypot(x - from[0], y - from[1]),
  };
}

/** Where to drop after the water: back along the line of the shot, out of the water, 2 m more. */
export function dropFrom(
  h: Hole,
  splash: [number, number],
  from: [number, number],
): [number, number] {
  const dx = from[0] - splash[0],
    dy = from[1] - splash[1];
  const l = Math.hypot(dx, dy) || 1;
  for (let s = 0; s < l; s += 0.5) {
    const x = splash[0] + (dx / l) * s,
      y = splash[1] + (dy / l) * s;
    if (surfaceAt(h, x, y) !== 'water') {
      const k = Math.min(l, s + 2);
      return [splash[0] + (dx / l) * k, splash[1] + (dy / l) * k];
    }
  }
  return from;
}

/**
 * The middle of the fairway level with `ref` (where the ball got lost or lies), never nearer to the
 * hole than `ref`. null: there is no fairway that far back (short of its start).
 */
export function fairwayDrop(h: Hole, ref: [number, number]): [number, number] | null {
  const toPin = (x: number, y: number) => Math.hypot(h.pin[0] - x, h.pin[1] - y);
  const min = toPin(ref[0], ref[1]);
  for (let s = toPath(h.path, ref[0], ref[1]).s; s >= h.fwStart; s -= 0.5) {
    const { x, y } = pointAt(h.path, s);
    if (toPin(x, y) >= min && surfaceAt(h, x, y) === 'fairway') return [x, y];
  }
  return null;
}

/**
 * Vollgas – karts over the network.
 *
 * Every phone sends its own kart ~20 times a second as a row of numbers (`packKart`), stamped
 * with the server clock of the moment it was measured. The server passes the rows on. Whoever
 * draws another kart (phone, TV, bot) does not wait for the next row: it coasts the kart from its
 * stamp to "now" along the track (`coast`) – in track coordinates, so a kart in a curve keeps
 * following the curve instead of flying straight off it. When a new row arrives, the difference
 * between where the kart was drawn and where the row says it is fades out over ~150 ms
 * (`RemoteKart`). With 300 ms of ping the others still drive smoothly; only sudden changes
 * (a crash, a spin) show up late.
 */
import { JET_S, JET_V } from './jet.ts';
import { DT, G, KART_R, Kart, ride } from './physics.ts';
import { newFrame, type Track } from './track.ts';

/** row flags */
export const K_AIR = 1;
export const K_DRIFT_L = 2;
export const K_DRIFT_R = 4;
export const K_BOOST = 8;
export const K_SPIN = 16;
export const K_TUMBLE = 32;
export const K_SHIELD = 64;
export const K_FALL = 128;
export const K_GHOST = 256;
/** drift level: 2 bits from here */
export const K_LVL_SHIFT = 9;
export const K_OFF = 2048;
export const K_TRICK = 4096;
export const K_RAINBOW = 8192;
/** the afterburner: 8 bits from here, what is left of it in 1/20 s (every screen plays it along) */
export const K_JET_SHIFT = 14;
const JET_STEPS = 20;
/** the brake lights */
export const K_BRAKE = 1 << 22;

/**
 * [t, s, d, ψ, vx, vy, r, flags, hop, spin] (+ in the air: p xyz, v xyz, f xyz, u xyz)
 * t: server ms since the start signal; lengths ×100, angles ×1000. On the grid (t < 0) nobody
 * spins: there it is how high the engine revs.
 */
export type KartRow = number[];

const r2 = (v: number) => Math.round(v * 100);
const r3 = (v: number) => Math.round(v * 1000);

export function flagsOf(k: Kart): number {
  let f = 0;
  if (k.air) f |= K_AIR;
  if (k.drift > 0) f |= K_DRIFT_L;
  if (k.drift < 0) f |= K_DRIFT_R;
  if (k.boostT > 0) f |= K_BOOST;
  if (k.spinT > 0) f |= K_SPIN;
  if (k.tumbleT > 0) f |= K_TUMBLE;
  if (k.shieldT > 0) f |= K_SHIELD;
  // (both at once: hit by an orbital strike)
  if (k.fallT > 0) f |= k.zap ? K_FALL | K_GHOST : K_FALL;
  else if (k.ghostT > 0) f |= K_GHOST;
  if (k.offroad) f |= K_OFF;
  if (k.trick) f |= K_TRICK;
  if (k.rainbowT > 0) f |= K_RAINBOW;
  if (k.brake) f |= K_BRAKE;
  f |= (k.driftLvl & 3) << K_LVL_SHIFT;
  f |= Math.ceil(Math.max(0, k.jetT) * JET_STEPS) << K_JET_SHIFT;
  return f;
}

export function packKart(k: Kart, t: number): KartRow {
  const row = [
    Math.round(t),
    r2(k.air ? k.lastS : k.s),
    r2(k.d),
    r3(k.psi),
    r2(k.vx),
    r2(k.vy),
    r3(k.r),
    flagsOf(k),
    r2(k.hop),
    r2(t < 0 ? k.rev : k.spinA % (Math.PI * 2)),
  ];
  if (k.air) row.push(...k.p.map(r2), ...k.v.map(r2), ...k.f.map(r3), ...k.u.map(r3));
  return row;
}

const num = (v: unknown, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0;
};

/**
 * Checks a row from a phone (every field clamped). null: not a row. `jet`: this kart may have the
 * afterburner on right now – else it has none, however fast it says it is.
 */
export function cleanRow(raw: unknown, jet = false): KartRow | null {
  if (!Array.isArray(raw) || (raw.length !== 10 && raw.length !== 22)) return null;
  const B = 1e7;
  const row = raw.map((v) => Math.round(num(v, -B, B)));
  // speeds: 60 m/s is far above anything the physics can reach without the afterburner
  const top = jet ? JET_V * 100 : 6000;
  row[4] = Math.max(-top, Math.min(top, row[4]));
  row[5] = Math.max(-top, Math.min(top, row[5]));
  if (row.length === 22)
    for (let i = 13; i < 16; i++) row[i] = Math.max(-6000, Math.min(6000, row[i]));
  const left = jet ? Math.min(JET_S * JET_STEPS, (row[7] >> K_JET_SHIFT) & 255) : 0;
  row[7] = (row[7] & (((1 << K_JET_SHIFT) - 1) | K_BRAKE)) | (left << K_JET_SHIFT);
  return row;
}

/** A row into a kart (only what drawing and coasting need). */
export function unpackKart(row: KartRow, k: Kart): Kart {
  k.s = row[1] / 100;
  k.d = row[2] / 100;
  k.psi = row[3] / 1000;
  k.vx = row[4] / 100;
  k.vy = row[5] / 100;
  k.r = row[6] / 1000;
  const f = row[7];
  k.air = (f & K_AIR) !== 0 && row.length >= 22;
  k.lastS = k.s;
  k.drift = f & K_DRIFT_L ? 1 : f & K_DRIFT_R ? -1 : 0;
  k.driftLvl = (f >> K_LVL_SHIFT) & 3;
  k.boostT = f & K_BOOST ? 1 : 0;
  k.spinT = f & K_SPIN ? 1 : 0;
  k.tumbleT = f & K_TUMBLE ? 1 : 0;
  k.shieldT = f & K_SHIELD ? 1 : 0;
  k.fallT = f & K_FALL ? 1 : 0;
  k.zap = (f & K_FALL) !== 0 && (f & K_GHOST) !== 0;
  k.ghostT = f & K_GHOST && !k.zap ? 1 : 0;
  k.offroad = (f & K_OFF) !== 0;
  k.trick = (f & K_TRICK) !== 0;
  k.rainbowT = f & K_RAINBOW ? 1 : 0;
  k.brake = (f & K_BRAKE) !== 0;
  k.jetT = ((f >> K_JET_SHIFT) & 255) / JET_STEPS;
  k.hop = row[8] / 100;
  k.rev = row[0] < 0 ? row[9] / 100 : 0;
  k.spinA = k.rev ? 0 : row[9] / 100;
  if (k.air) {
    for (let i = 0; i < 3; i++) {
      k.p[i] = row[10 + i] / 100;
      k.v[i] = row[13 + i] / 100;
      k.f[i] = row[16 + i] / 1000;
      k.u[i] = row[19 + i] / 1000;
    }
  }
  return k;
}

const FR = newFrame();

/**
 * Moves a kart `dt` seconds on with what it is doing now (speeds and turn rate stay), along the
 * ribbon on the road, ballistic in the air. Cheap: a few steps, no tyres.
 */
export function coast(t: Track, k: Kart, dt: number) {
  const n = Math.max(1, Math.ceil(dt / (DT * 8)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    if (k.jetT > 0) {
      ride(t, k, h);
      continue;
    }
    if (k.air) {
      k.v[1] -= G * h;
      k.p[0] += k.v[0] * h;
      k.p[1] += k.v[1] * h;
      k.p[2] += k.v[2] * h;
      continue;
    }
    const f = t.frame(k.s, FR);
    const c = Math.cos(k.psi),
      s = Math.sin(k.psi);
    const us = k.vx * c - k.vy * s,
      ud = k.vx * s + k.vy * c;
    const sdot = us / Math.max(0.2, 1 - f.kg * k.d);
    k.s = t.wrap(k.s + sdot * h);
    const lim = t.wallAt(k.s) - KART_R * 0.7;
    k.d = Math.max(-lim, Math.min(lim, k.d + ud * h));
    k.psi += (k.r - f.kg * sdot) * h;
    if (k.spinT > 0) k.spinA += 13 * h;
  }
}

/** how far ahead of its row a kart is coasted at most (s) */
export const MAX_COAST = 0.6;

/**
 * Another kart as this screen draws it: the latest row, coasted to now, plus a correction that
 * fades out.
 */
export class RemoteKart {
  /** the kart where it should be now */
  k = new Kart();
  /** what to draw (k + fading correction) */
  shown = new Kart();
  /** server ms (since the start) of the last row */
  t = -Infinity;
  has = false;
  offS = 0;
  offD = 0;
  offPsi = 0;
  /** seconds coasted since the last row */
  coasted = 0;
  /** the last row (flags etc.) */
  row: KartRow | null = null;

  track: Track;

  constructor(track: Track) {
    this.track = track;
  }

  /** A new row; `now` is the server time (ms since the start) on this screen. */
  push(row: KartRow, now: number) {
    if (row[0] < this.t) return;
    const t = this.track;
    const prev = this.has ? { s: this.shown.s, d: this.shown.d, psi: this.shown.psi } : null;
    const wasAir = this.k.air;
    this.row = row;
    this.t = row[0];
    unpackKart(row, this.k);
    this.coasted = Math.max(0, Math.min(MAX_COAST, (now - row[0]) / 1000));
    coast(t, this.k, this.coasted);
    if (prev && !this.k.air && !wasAir) {
      const ds = t.delta(this.k.s, prev.s);
      const dd = prev.d - this.k.d;
      // (with the afterburner a few ms are many metres)
      if (Math.abs(ds) < (this.k.jetT > 0 ? 25 : 8) && Math.abs(dd) < 4) {
        this.offS = ds;
        this.offD = dd;
        let dp = prev.psi - this.k.psi;
        dp = Math.atan2(Math.sin(dp), Math.cos(dp));
        this.offPsi = dp;
      } else this.offS = this.offD = this.offPsi = 0;
    } else this.offS = this.offD = this.offPsi = 0;
    this.has = true;
    this.sync();
  }

  /** Every frame: coast on, fade the correction. */
  update(dt: number) {
    if (!this.has) return;
    // a kart whose phone went quiet stops coasting
    if (this.coasted < MAX_COAST) {
      const h = Math.min(dt, MAX_COAST - this.coasted);
      coast(this.track, this.k, h);
      this.coasted += h;
    }
    const fade = Math.exp(-dt / 0.15);
    this.offS *= fade;
    this.offD *= fade;
    this.offPsi *= fade;
    this.sync();
  }

  private sync() {
    const a = this.k,
      b = this.shown;
    const { p, v, f, u } = b;
    Object.assign(b, a);
    for (let i = 0; i < 3; i++) {
      p[i] = a.p[i];
      v[i] = a.v[i];
      f[i] = a.f[i];
      u[i] = a.u[i];
    }
    Object.assign(b, { p, v, f, u });
    b.s = this.track.wrap(a.s + this.offS);
    b.d = a.d + this.offD;
    b.psi = a.psi + this.offPsi;
  }
}

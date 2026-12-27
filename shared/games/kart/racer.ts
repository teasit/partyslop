/**
 * Vollgas – the own kart of a phone (or of a bot, which is a virtual phone): steps the physics at
 * a fixed rate from the frame time, bumps into the other karts, drives through item boxes, gets
 * hit by rockets, oil and karts with a rainbow or an afterburner, gets pulled along in a
 * slipstream, uses items, counts its own laps (for the display – the server counts the ones that
 * matter) and sends its row ~20 times a second.
 *
 * Everything that only concerns the own kart happens here at once; the server is told afterwards.
 */
import { jetBurns, jetStopGap } from './jet.ts';
import { BLAST_MS, STRIKE_MS, type Strike } from './orbital.ts';
import {
  hazardAt,
  hazardHits,
  Laps,
  SEND_MS,
  SHIELD_S,
  SHOCK_R,
  SHOCK_ROCKET_R,
  spendItem,
  BOX_RESPAWN_MS,
  steerRocket,
  type Hazard,
  type Item,
  type KartBack,
  type KartMsg,
  type KartPlayerEvent,
  type Standing,
} from '../kart.ts';
import {
  bump,
  DT,
  hurt,
  ITEM_BOOST,
  Kart,
  placeKart,
  RAINBOW_T,
  shove,
  zap,
  startJet,
  step,
  type Input,
  cutJet,
} from './physics.ts';
import { assist } from './assist.ts';
import { packKart, RemoteKart, unpackKart } from './remote.ts';
import type { Track } from './track.ts';

/**
 * A rocket start: on the grid the gas revs the engine up to 1 in REV_UP seconds, without it the revs
 * fall. Whoever has them in REV_GOOD at the start signal shoots off – the higher, the longer (s) –,
 * whoever overdoes it drowns the engine: for STALL_S nothing comes. REV_GOOD is the gas held
 * since the 2 of the countdown.
 */
const REV_UP = 2.2;
const REV_DOWN = 0.9;
export const REV_GOOD = [0.42, 0.88];
const START_BOOST = [0.6, 1.3];
/** … and the shove (m/s): from a standstill the tyres could not bring the boost to the road */
const START_KICK = [2.5, 6];
const STALL_S = 0.8;
/** slipstream: this close behind a kart (m), this well in its track (m), at this speed (m/s) … */
const TOW_NEAR = 2;
const TOW_FAR = 13;
const TOW_SIDE = 1.5;
const TOW_MIN_V = 15;
/** … for this long (s) gives a boost (s) */
const TOW_S = 1.3;
const TOW_BOOST = 0.8;
/** … behind a teammate it charges this much faster */
const TOW_MATE = 1.6;
/** an afterburner that comes past touches this far along the road and across it (m) */
const JET_NEAR = 2;
const JET_SIDE = 1.9;

export interface RacerOptions {
  track: Track;
  me: string;
  order: string[];
  laps: number;
  /** item boxes on the track */
  items: boolean;
  boxes: Record<number, number>;
  hazards: Hazard[];
  /** a team race: my team – we don't hurt each other */
  mates?: string[];
  /** the race is already running: the clock of the view (it stands still until then) and my kart */
  at?: number;
  mine?: KartBack | null;
  send(msg: KartMsg): void;
  /** an orbital strike that is already on */
  strike?: Strike | null;
  /** who drives the fast class */
  fast?: string[];
  /** the drive assist helps me */
  assist?: boolean;
}

export class Racer {
  track: Track;
  me: string;
  order: string[];
  k = new Kart();
  others = new Map<string, RemoteKart>();
  /** how far the others are, as I see it, and who of them is home */
  private ways = new Map<string, Laps>();
  private home = new Set<string>();
  boxes: Record<number, number>;
  /** (own copies: a rocket is steered in place) */
  hazards = new Map<number, Hazard>();
  mates: Set<string>;
  item: Item | null = null;
  uses = 0;
  /** the item after that one */
  next: Item | null = null;
  /** how often the button was used, and when the uses were that the server has not answered yet */
  used = 0;
  private open: { n: number; at: number }[] = [];
  /** waiting for the dice of a box (ms on the racer's clock) */
  rolling = false;
  laps: Laps;
  totalLaps: number;
  items: boolean;
  finished = false;
  /** the start signal came */
  going = false;
  /** the race goes on after this moment (ms on the racer's clock) */
  from: number;
  acc = 0;
  lastSend = -Infinity;
  /** how the start went: no try, a rocket start, or the engine drowned */
  startTry: 'none' | 'good' | 'early' = 'none';
  /** the engine is drowned (seconds left) */
  stall = 0;
  assist: boolean;
  /** collected events of the own kart (physics EV_*, plus HIT_* below) for sounds and the HUD */
  ev = 0;
  /** what hit us last */
  lastHit: { kind: 'rocket' | 'oil' | 'rainbow' | 'jet' | 'shock' | 'orbital'; by: string } | null =
    null;
  /** karts with an afterburner that are passing right now (each touches once) */
  private passing = new Set<string>();
  /** the orbital strike that is on, and whether it is done with me */
  strike: Strike | null;
  private struck = false;
  send: (msg: KartMsg) => void;

  constructor(o: RacerOptions) {
    this.track = o.track;
    this.me = o.me;
    this.order = o.order;
    this.boxes = { ...o.boxes };
    for (const h of o.hazards) this.hazards.set(h.id, { ...h });
    this.mates = new Set(o.mates?.filter((pid) => pid !== o.me));
    this.totalLaps = o.laps;
    this.items = o.items;
    this.strike = o.strike ?? null;
    this.laps = new Laps(o.track.L);
    this.send = o.send;
    this.assist = !!o.assist;
    this.k.fast = !!o.fast?.includes(o.me);
    const g = o.track.grid(Math.max(0, o.order.indexOf(o.me)));
    placeKart(this.k, g.s, g.d);
    this.from = o.at ?? -Infinity;
    if (o.mine) {
      const { row, lap, sec, item, uses, next, used } = o.mine;
      unpackKart(row, this.k);
      Object.assign(this.laps, { lap, sec });
      this.item = item;
      this.uses = uses;
      this.next = next;
      this.used = used;
      this.finished = lap >= o.laps;
      this.going = row[0] >= 0;
    }
    for (const pid of o.order) {
      if (pid === o.me) continue;
      const r = new RemoteKart(o.track);
      r.k.fast = !!o.fast?.includes(pid);
      this.others.set(pid, r);
      // (in a race that is already running the standings say it, see `count`)
      if (!o.mine) this.ways.set(pid, new Laps(o.track.L));
    }
  }

  /**
   * One frame: `now` is the server time in ms since the start signal (negative before it), `dt`
   * the real seconds since the last frame.
   */
  frame(now: number, dt: number, input: Input) {
    const k = this.k,
      t = this.track;
    // the countdown after a pause: everything stands still
    if (now <= this.from) return;
    for (const r of this.others.values()) r.update(dt);
    if (now < 0) {
      // on the grid: the engine revs
      k.rev = Math.max(0, Math.min(1, k.rev + (input.gas > 0 ? dt / REV_UP : -dt / REV_DOWN)));
      this.maybeSend(now);
      return;
    }
    if (!this.going) {
      this.going = true;
      const [lo, hi] = REV_GOOD;
      if (k.rev >= lo && k.rev <= hi) {
        this.startTry = 'good';
        const x = (k.rev - lo) / (hi - lo);
        k.boostT = START_BOOST[0] + (START_BOOST[1] - START_BOOST[0]) * x;
        k.vx = START_KICK[0] + (START_KICK[1] - START_KICK[0]) * x;
      } else if (k.rev > hi && !this.assist) {
        this.startTry = 'early';
        this.stall = STALL_S;
      }
      k.rev = 0;
      // a button still held from the countdown must not start a hop
      k.btn = input.drift;
    }
    if (this.stall > 0) {
      this.stall -= dt;
      input = { ...input, gas: 0, drift: false };
    }
    if (this.assist && !this.finished) input = assist(t, k, input);
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      step(t, k, input);
    }
    for (const [pid, r] of this.others) {
      if (!r.has) continue;
      this.ways.get(pid)?.see(t.progress(r.shown.s));
      if (r.shown.jetT > 0) this.passed(pid, r.shown, dt);
      else if (k.jetT > 0) continue;
      else if (bump(t, k, r.shown) && r.shown.rainbowT > 0 && !this.mates.has(pid))
        this.rammed(pid, 'rainbow');
    }
    for (const h of this.hazards.values()) steerRocket(t, h, now, dt, this.seen(h.to));
    this.checkStrike(now);
    this.slipstream(Math.min(dt, 0.1));
    if (!k.air && k.fallT <= 0) {
      if (this.items && k.jetT <= 0) this.checkBoxes(now);
      this.checkHazards(now);
    }
    for (const h of this.hazards.values()) if (now - h.t0 > h.life) this.hazards.delete(h.id);
    if (!this.finished && k.fallT <= 0 && this.laps.see(t.progress(k.air ? k.lastS : k.s)))
      if (this.laps.lap >= this.totalLaps) this.finished = true;
    // (once all laps and sectors are up to date)
    if (jetBurns(k.jetT)) this.reachFirst();
    this.ev |= k.ev;
    k.ev = 0;
    this.maybeSend(now);
  }

  /** Where I see a kart (null: nowhere). */
  private seen(pid: string | null | undefined): { s: number; d: number } | null {
    if (!pid) return null;
    if (pid === this.me) return { s: this.k.air ? this.k.lastS : this.k.s, d: this.k.d };
    const r = this.others.get(pid);
    return r?.has ? r.shown : null;
  }

  /** The first of the others still racing: metres in front of me (< 0: behind) and its speed. */
  private first(): { gap: number; v: number } | null {
    const t = this.track,
      k = this.k;
    const mine = this.laps.dist(t.progress(k.air ? k.lastS : k.s));
    let best: { gap: number; v: number } | null = null;
    for (const [pid, r] of this.others) {
      const way = this.ways.get(pid);
      if (!r.has || !way || this.home.has(pid)) continue;
      const gap = way.dist(t.progress(r.shown.s)) - mine;
      if (!best || gap > best.gap) best = { gap, v: r.shown.vx };
    }
    return best;
  }

  /** The afterburner carries me to the first at most: there it goes out. */
  private reachFirst() {
    const f = this.first();
    // (somebody who stands there right now drives on in a moment)
    if (f && f.gap <= jetStopGap(this.k.vx, Math.max(15, f.v))) cutJet(this.k);
  }

  /** The standings of the server: who is home, and the laps of the others where I lost count. */
  private count(st: Standing[]) {
    st.forEach(([lap, , home], i) => {
      const pid = this.order[i];
      const r = this.others.get(pid);
      if (!r?.has) return;
      if (home) this.home.add(pid);
      const known = this.ways.get(pid);
      const way = known ?? new Laps(this.track.L);
      this.ways.set(pid, way);
      // (my picture is a bit ahead of the server's; before the line it says 0, too)
      const sec = way.sectorOf(this.track.progress(r.shown.s));
      const off = (sec - way.sec + way.sectors + 1) % way.sectors;
      if (known && off <= 2 && way.lap >= lap - (lap ? 0 : 1) && way.lap <= lap + 1) return;
      way.lap = lap;
      way.sec = sec;
    });
  }

  /** The rocket that is after me: metres until it is here (null: none). */
  threat(now: number): number | null {
    let near: number | null = null;
    for (const h of this.hazards.values()) {
      if (h.to !== this.me || h.lost) continue;
      const at = hazardAt(this.track, h, now);
      // still in the bazooka: as far as it will be
      const d = this.track.delta(at?.s ?? h.s, this.k.air ? this.k.lastS : this.k.s);
      if (d > 0 && (near === null || d < near)) near = d;
    }
    return near;
  }

  /** Touched a kart with a rainbow or an afterburner. */
  rammed(by: string, kind: 'rainbow' | 'jet') {
    const k = this.k;
    if (k.rainbowT > 0 || k.jetT > 0 || k.spinT > 0 || k.tumbleT > 0) return;
    this.ev |= hurt(k, kind === 'jet' ? 'tumble' : 'spin') ? HIT_HURT : HIT_BLOCKED;
    this.lastHit = { kind, by };
  }

  /**
   * A kart with an afterburner is far too fast for a bounce (it moves metres in one frame): whoever
   * is in its way when it comes past is thrown into the air. Beside the middle of the road is safe.
   */
  private passed(by: string, o: Kart, dt: number) {
    const k = this.k;
    // (rolling out it is harmless: it folds away right beside the first)
    if (!jetBurns(o.jetT)) return;
    const near = JET_NEAR + (Math.max(0, o.vx - k.vx) * dt) / 2;
    if (Math.abs(this.track.apart(o.s, k.s)) > near) {
      this.passing.delete(by);
      return;
    }
    if (this.passing.has(by) || this.mates.has(by) || k.air || k.fallT > 0) return;
    if (Math.abs(o.d - k.d) > JET_SIDE) return;
    this.passing.add(by);
    this.rammed(by, 'jet');
  }

  /** Close behind another kart: the pull charges, then it lets go with a boost. */
  slipstream(dt: number) {
    const k = this.k;
    let on = 0;
    if (!k.air && k.fallT <= 0 && k.vx > TOW_MIN_V && k.boostT <= 0 && k.jetT <= 0)
      for (const [pid, { has, shown: o }] of this.others) {
        if (!has || o.fallT > 0 || o.jetT > 0 || o.vx < TOW_MIN_V) continue;
        const ahead = this.track.apart(k.s, o.s);
        if (ahead > TOW_NEAR && ahead < TOW_FAR && Math.abs(o.d - k.d) < TOW_SIDE)
          on = Math.max(on, this.mates.has(pid) ? TOW_MATE : 1);
      }
    k.tow = Math.max(0, Math.min(1, k.tow + (on ? (dt * on) / TOW_S : -dt * 1.5)));
    if (k.tow < 1) return;
    k.tow = 0;
    k.boostT = TOW_BOOST;
    this.ev |= HIT_TOW;
  }

  maybeSend(now: number) {
    if (now - this.lastSend < SEND_MS) return;
    this.lastSend = now;
    this.send({ a: 'st', k: packKart(this.k, now) });
  }

  checkBoxes(now: number) {
    const k = this.k,
      t = this.track;
    for (const b of t.boxes) {
      if ((this.boxes[b.id] ?? -Infinity) > now) continue;
      if (Math.abs(t.apart(b.s, k.s)) > 1.4 || Math.abs(b.d - k.d) > 1.4) continue;
      // gone here at once; the server says what is in it (or that somebody was faster)
      this.boxes[b.id] = now + BOX_RESPAWN_MS;
      if (!this.next && !this.rolling) this.rolling = true;
      this.ev |= HIT_BOX;
      this.send({ a: 'box', id: b.id });
    }
  }

  checkHazards(now: number) {
    const k = this.k;
    for (const h of this.hazards.values()) {
      if (this.mates.has(h.owner)) continue;
      if (!hazardHits(this.track, h, now, this.me, k.s, k.d)) continue;
      this.hazards.delete(h.id);
      const took = hurt(k, h.kind === 'rocket' ? 'tumble' : 'spin');
      this.ev |= took ? HIT_HURT : HIT_BLOCKED;
      this.lastHit = { kind: h.kind, by: h.owner };
      this.send({ a: 'hit', id: h.id, ok: took });
    }
  }

  /** The beam of an orbital strike on me, wherever I am by then. */
  private checkStrike(now: number) {
    const x = this.strike;
    if (!x) return;
    if (x.to === this.me && !this.struck && now >= x.t0 + BLAST_MS) {
      this.struck = true;
      const ok = !this.finished && zap(this.k);
      this.lastHit = { kind: 'orbital', by: x.by };
      if (ok) this.ev |= HIT_HURT;
      this.send({ a: 'zapped', ok });
    }
    if (now > x.t0 + STRIKE_MS) this.strike = null;
  }

  /** The strike that is after me: seconds until the beam (null: none, or it is over). */
  doom(now: number): number | null {
    const x = this.strike;
    return x?.to === this.me && !this.struck ? Math.max(0, x.t0 + BLAST_MS - now) / 1000 : null;
  }

  /** The item button. */
  useItem(now: number) {
    const k = this.k;
    if (!this.item || now < 0 || now <= this.from || k.fallT > 0) return;
    const it = this.item;
    // it would have nowhere to go: it stays in the kart
    if (it === 'jet' && (this.first()?.gap ?? 1) <= 0) {
      this.ev |= HIT_FIRST;
      return;
    }
    if (it === 'boost' || it === 'boost3') k.boostT = Math.max(k.boostT, ITEM_BOOST);
    if (it === 'shield') k.shieldT = SHIELD_S;
    if (it === 'rainbow') k.rainbowT = RAINBOW_T;
    if (it === 'jet') startJet(this.track, k);
    if (it === 'shock') this.blast(now);
    spendItem(this);
    this.open.push({ n: ++this.used, at: now });
    this.ev |= HIT_USE;
    this.send({
      a: 'use',
      s: Math.round((k.air ? k.lastS : k.s) * 10) / 10,
      d: Math.round(k.d * 10) / 10,
      v: Math.round(Math.max(0, k.vx) * 10) / 10,
      at: Math.round(now),
    });
  }

  /** The own shockwave blows up every rocket around (except those of the team, which are harmless). */
  private blast(now: number) {
    const s = this.k.air ? this.k.lastS : this.k.s;
    for (const h of this.hazards.values()) {
      if (h.kind !== 'rocket' || h.owner === this.me || this.mates.has(h.owner)) continue;
      const at = hazardAt(this.track, h, now);
      if (!at || Math.abs(this.track.apart(at.s, s)) > SHOCK_ROCKET_R) continue;
      this.hazards.delete(h.id);
      this.send({ a: 'hit', id: h.id, ok: false });
      this.ev |= HIT_BLAST;
    }
  }

  /** Somebody's shockwave: does it get me, where I see that kart? */
  private wave(by: string, from: { s: number; d: number }) {
    const { k, track } = this;
    if (by === this.me || this.mates.has(by) || this.finished || k.air || k.fallT > 0) return;
    const at = this.seen(by) ?? from;
    const ds = track.apart(at.s, k.s);
    const dd = k.d - at.d;
    if (Math.hypot(ds, dd) > SHOCK_R) return;
    const ok = shove(k, dd < 0 ? -1 : 1);
    this.ev |= ok ? HIT_HURT : HIT_BLOCKED;
    this.lastHit = { kind: 'shock', by };
    this.send({ a: 'shoved', by, ok });
  }

  /** Events from the server; `now` as in frame(). */
  onEvent(e: KartPlayerEvent, now: number) {
    if (e.e === 'tick') {
      e.k.forEach((row, i) => {
        const pid = this.order[i];
        if (!row || pid === this.me) return;
        this.others.get(pid)?.push(row, now);
      });
      if (e.st) this.count(e.st);
    } else if (e.e === 'box') this.boxes[e.id] = e.at;
    else if (e.e === 'shot') {
      if (now - e.h.t0 < e.h.life) this.hazards.set(e.h.id, { ...e.h });
    } else if (e.e === 'gone') this.hazards.delete(e.id);
    else if (e.e === 'wave') this.wave(e.pid, e);
    else if (e.e === 'strike') {
      this.strike = { ...e.strike };
      this.struck = false;
    } else if (e.e === 'item') {
      if (e.got !== undefined) this.rolling = false;
      this.item = e.item;
      this.uses = e.uses;
      this.next = e.next;
      // presses the server had not seen when it said this: they still count (a quick double tap)
      this.open = this.open.filter((u) => u.n > e.used && now - u.at < USE_MS);
      for (const _ of this.open) spendItem(this);
      this.used = this.open.at(-1)?.n ?? e.used;
    }
  }
}

/** a press of the item button without an answer for this long (ms) never reached the server */
const USE_MS = 2000;

/** Racer.ev bits on top of the physics events */
export const HIT_BOX = 1 << 16;
export const HIT_HURT = 1 << 17;
export const HIT_BLOCKED = 1 << 18;
export const HIT_USE = 1 << 19;
export const HIT_TOW = 1 << 20;
/** the own shockwave blew up a rocket */
export const HIT_BLAST = 1 << 21;
/** the afterburner stays in the kart: nobody is in front */
export const HIT_FIRST = 1 << 22;

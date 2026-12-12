/**
 * Vollgas – the own kart of a phone (or of a bot, which is a virtual phone): steps the physics at
 * a fixed rate from the frame time, bumps into the other karts, drives through item boxes, gets
 * hit by rockets and oil, uses items, counts its own laps (for the display – the server counts
 * the ones that matter) and sends its row ~20 times a second.
 *
 * Everything that only concerns the own kart happens here at once; the server is told afterwards.
 */
import {
  hazardHits,
  ITEM_USES,
  Laps,
  SEND_MS,
  SHIELD_S,
  BOX_RESPAWN_MS,
  type Hazard,
  type Item,
  type KartMsg,
  type KartPlayerEvent,
} from '../kart.ts';
import { bump, DT, hurt, ITEM_BOOST, Kart, placeKart, step, type Input } from './physics.ts';
import { packKart, RemoteKart } from './remote.ts';
import type { Track } from './track.ts';

/** a rocket start: the drift button in the last moment before the start signal */
const ROCKET_START_MS = 450;
const ROCKET_START_BOOST = 1.0;

export interface RacerOptions {
  track: Track;
  me: string;
  order: string[];
  laps: number;
  /** item boxes on the track */
  items: boolean;
  boxes: Record<number, number>;
  hazards: Hazard[];
  send(msg: KartMsg): void;
}

export class Racer {
  track: Track;
  me: string;
  order: string[];
  k = new Kart();
  others = new Map<string, RemoteKart>();
  boxes: Record<number, number>;
  hazards = new Map<number, Hazard>();
  item: Item | null = null;
  uses = 0;
  /** waiting for the dice of a box (ms on the racer's clock) */
  rolling = false;
  laps: Laps;
  totalLaps: number;
  items: boolean;
  finished = false;
  /** the start signal came */
  going = false;
  acc = 0;
  lastSend = -Infinity;
  /** the drift button before the start: armed (rocket start) or too early */
  startTry: 'none' | 'good' | 'early' = 'none';
  prevBtn = false;
  /** collected events of the own kart (physics EV_*, plus HIT_* below) for sounds and the HUD */
  ev = 0;
  /** what hit us last */
  lastHit: { kind: 'rocket' | 'oil'; by: string } | null = null;
  send: (msg: KartMsg) => void;

  constructor(o: RacerOptions) {
    this.track = o.track;
    this.me = o.me;
    this.order = o.order;
    this.boxes = { ...o.boxes };
    for (const h of o.hazards) this.hazards.set(h.id, h);
    this.totalLaps = o.laps;
    this.items = o.items;
    this.laps = new Laps(o.track.L);
    this.send = o.send;
    const g = o.track.grid(Math.max(0, o.order.indexOf(o.me)));
    placeKart(this.k, g.s, g.d);
    for (const pid of o.order) if (pid !== o.me) this.others.set(pid, new RemoteKart(o.track));
  }

  /**
   * One frame: `now` is the server time in ms since the start signal (negative before it), `dt`
   * the real seconds since the last frame.
   */
  frame(now: number, dt: number, input: Input) {
    const k = this.k,
      t = this.track;
    for (const r of this.others.values()) r.update(dt);
    if (now < 0) {
      // on the grid: only the rocket start can be tried
      if (input.drift && !this.prevBtn && this.startTry === 'none')
        this.startTry = now > -ROCKET_START_MS ? 'good' : 'early';
      this.prevBtn = input.drift;
      this.maybeSend(now);
      return;
    }
    if (!this.going) {
      this.going = true;
      if (this.startTry === 'good') k.boostT = ROCKET_START_BOOST;
      // a button still held from the countdown must not start a hop
      k.btn = input.drift;
    }
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      step(t, k, input);
    }
    for (const r of this.others.values()) if (r.has) bump(t, k, r.shown);
    if (!k.air && k.fallT <= 0) {
      if (this.items) this.checkBoxes(now);
      this.checkHazards(now);
    }
    for (const h of this.hazards.values()) if (now - h.t0 > h.life) this.hazards.delete(h.id);
    if (!this.finished && k.fallT <= 0 && this.laps.see(k.air ? k.lastS : k.s))
      if (this.laps.lap >= this.totalLaps) this.finished = true;
    this.ev |= k.ev;
    k.ev = 0;
    this.maybeSend(now);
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
      if (Math.abs(t.delta(b.s, k.s)) > 1.4 || Math.abs(b.d - k.d) > 1.4) continue;
      // gone here at once; the server says what is in it (or that somebody was faster)
      this.boxes[b.id] = now + BOX_RESPAWN_MS;
      if (!this.item && !this.rolling) this.rolling = true;
      this.ev |= HIT_BOX;
      this.send({ a: 'box', id: b.id });
    }
  }

  checkHazards(now: number) {
    const k = this.k;
    for (const h of this.hazards.values()) {
      if (!hazardHits(this.track, h, now, this.me, k.s, k.d)) continue;
      this.hazards.delete(h.id);
      const took = hurt(k, h.kind === 'rocket' ? 'tumble' : 'spin');
      this.ev |= took ? HIT_HURT : HIT_BLOCKED;
      this.lastHit = { kind: h.kind, by: h.owner };
      this.send({ a: 'hit', id: h.id });
    }
  }

  /** The item button. */
  useItem(now: number) {
    const k = this.k;
    if (!this.item || now < 0 || k.fallT > 0) return;
    const it = this.item;
    if (it === 'boost' || it === 'boost3') k.boostT = Math.max(k.boostT, ITEM_BOOST);
    if (it === 'shield') k.shieldT = SHIELD_S;
    this.uses--;
    if (this.uses <= 0) this.item = null;
    this.ev |= HIT_USE;
    this.send({
      a: 'use',
      s: Math.round((k.air ? k.lastS : k.s) * 10) / 10,
      d: Math.round(k.d * 10) / 10,
      v: Math.round(Math.max(0, k.vx) * 10) / 10,
      t: Math.round(now),
    });
  }

  /** Events from the server; `now` as in frame(). */
  onEvent(e: KartPlayerEvent, now: number) {
    if (e.e === 'tick') {
      e.k.forEach((row, i) => {
        const pid = this.order[i];
        if (!row || pid === this.me) return;
        this.others.get(pid)?.push(row, now);
      });
    } else if (e.e === 'box') this.boxes[e.id] = e.at;
    else if (e.e === 'shot') {
      if (now - e.h.t0 < e.h.life) this.hazards.set(e.h.id, e.h);
    } else if (e.e === 'gone') this.hazards.delete(e.id);
    else if (e.e === 'item') {
      this.rolling = false;
      this.item = e.item;
      this.uses = e.item ? Math.min(e.uses, ITEM_USES[e.item]) : 0;
    }
  }
}

/** Racer.ev bits on top of the physics events */
export const HIT_BOX = 1 << 16;
export const HIT_HURT = 1 << 17;
export const HIT_BLOCKED = 1 << 18;
export const HIT_USE = 1 << 19;

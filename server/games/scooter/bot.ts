/**
 * The bot of Autoscooter (demo mode, lobby bots, scripts/bots.ts). It sees what a phone sees and
 * steers ten times a second: first some chips, then somebody to ram – rather one with the edge behind them –,
 * and back to the middle whenever the edge comes close. Its patience and its aim differ from bot
 * to bot, so some of them shoot over the edge themselves.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  BOOST_V,
  BTN_BOOST,
  NO_STICK,
  radiusAt,
  ringWarning,
  RING_W,
  SLIDE,
  unpackCar,
  type Car,
  type ChipRow,
  type ScooterEvent,
  type ScooterPlayerView,
  type Stick,
} from '../../../shared/games/scooter.ts';

export interface BotMind {
  /** so many chips it wants before it rams */
  want: number;
  /** how well it has to aim before it presses (rad) */
  aim: number;
}

/** it stays this far away from the edge (m) */
const EDGE = 2;
/** it looks so far ahead for the edge (s) */
const AHEAD = 0.45;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The stick and button for the next 100 ms; `R` is the radius it may count on. */
export function botStick(
  me: Car,
  others: Car[],
  chips: ChipRow[],
  R: number,
  mind: BotMind,
): Stick {
  const to = (x: number, y: number) => {
    const diff = wrap(Math.atan2(y - me.y, x - me.x) - me.a);
    return { diff, d: Math.hypot(x - me.x, y - me.y) };
  };
  const go = (diff: number, boost = false): Stick => {
    const x = Math.max(-1, Math.min(1, diff * 2.2));
    // tight turns on the spot, then full speed ahead
    const y = Math.abs(diff) > 1.1 ? -0.2 : -1;
    const l = Math.max(1, Math.hypot(x, y));
    return { x: x / l, y: y / l, b: boost ? BTN_BOOST : 0 };
  };
  // the edge first: back to the middle, with a boost if it slides out there and looks inwards
  const out = Math.hypot(me.x + me.vx * AHEAD, me.y + me.vy * AHEAD);
  if (out > R - EDGE) {
    const mid = to(0, 0);
    return go(mid.diff, out > R && me.charge > 0 && Math.abs(mid.diff) < 0.9);
  }
  const foes = others
    .filter((o) => o.alive)
    .map((o) => {
      // where it will be when a boost gets there
      const v = BOOST_V[Math.max(1, me.charge)];
      const t = Math.min(0.6, Math.hypot(o.x - me.x, o.y - me.y) / v);
      const aim = to(o.x + o.vx * t, o.y + o.vy * t);
      return { ...aim, score: aim.d - Math.hypot(o.x, o.y) * 0.5 + Math.abs(aim.diff) };
    })
    .sort((a, b) => a.score - b.score);
  const foe = foes[0];
  const chip = chips
    .filter(([, x, y]) => Math.hypot(x, y) < R - EDGE * 0.6)
    .map(([, x, y]) => to(x, y))
    .sort((a, b) => a.d + Math.abs(a.diff) * 1.5 - b.d - Math.abs(b.diff) * 1.5)[0];
  if (foe && me.charge > 0) {
    const reach = BOOST_V[me.charge] ** 2 / (2 * SLIDE);
    const lined = Math.abs(foe.diff) < mind.aim && foe.d < reach * 0.8;
    if (lined && (me.charge >= mind.want || foe.d < 3)) return go(foe.diff, true);
    if (me.charge >= mind.want) return go(foe.diff);
  }
  if (chip) return go(chip.diff);
  return foe ? go(foe.diff) : NO_STICK;
}

export function scooterBot(kit: BotKit): GameBot {
  let round: Extract<ScooterPlayerView, { screen: 'play' }> | null = null;
  let running = false;
  let mind: BotMind = { want: 2, aim: 0.2 };
  const steer = () => {
    const d = round!;
    const t = (Date.now() - d.goAt) / 1000;
    const i = d.order.indexOf(d.me);
    if (i < 0 || t < 0) return;
    const cars = d.cars.map((r) => unpackCar(r).car);
    if (!cars[i].alive) return;
    // a ring that blinks is as good as gone
    const R = radiusAt(d.r0, t, d.shrink) - (ringWarning(t, d.shrink) !== null ? d.r0 * RING_W : 0);
    const s = botStick(
      cars[i],
      cars.filter((_, k) => k !== i),
      d.chips,
      R,
      mind,
    );
    const r = (v: number) => Math.round(v * 100) / 100;
    kit.send({ a: 'pad', x: r(s.x), y: r(s.y), p: 0, b: s.b });
  };
  return {
    view(d: ScooterPlayerView) {
      if (d.screen !== 'play') {
        round = null;
        return;
      }
      // (a copy: the ticks keep it up to date)
      round = { ...d };
      if (kit.fresh(d.key))
        mind = { want: 1 + Math.floor(Math.random() * 3), aim: 0.1 + Math.random() * 0.25 };
      if (running) return;
      running = true;
      kit.every(
        () => {
          if (!round || kit.stopped()) return (running = false);
          steer();
          return true;
        },
        100,
        { realtime: true },
      );
    },
    event(e: ScooterEvent) {
      if (e.e !== 'tick' || !round) return;
      round.cars = e.p;
      if (e.c) round.chips = e.c;
    },
  };
}

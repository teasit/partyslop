/**
 * The bot of Zivtenalarm (lobby bots, scripts/bots.ts). It only knows what a phone gets: its role,
 * its errands and what its character sees. It walks from errand to errand (a distance field per
 * destination), reports slippers and helps to repair a sabotage now and then; cops bust whoever is
 * in reach while nobody else is around. Votes are a guess – or for whom it saw at a slipper.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  H,
  W,
  dist,
  distanceField,
  fixStops,
  stopAt,
  stopsOf,
  type PhoneTick,
  type Pt,
  type Stop,
  type ZivtenPlayerEvent,
  type ZivtenPlayerView,
} from '../../../shared/games/zivten.ts';

type Play = Extract<ZivtenPlayerView, { screen: 'play' }>;

/** motifs and colours */
const SIX = [0, 1, 2, 3, 4, 5];
/** by tile: the places, and where the customers walk */
const fields = new Map<number, Int16Array>();
const fieldTo = (p: Pt): Int16Array => {
  const tile = Math.floor(p.y) * W + Math.floor(p.x);
  let f = fields.get(tile);
  if (!f) fields.set(tile, (f = distanceField(p)));
  return f;
};

/** The stick for the next step from `me` to `goal` (0/0: there). */
export function steer(me: Pt, goal: Pt): { x: number; y: number } {
  if (dist(me, goal) < 0.9) return { x: 0, y: 0 };
  const f = fieldTo(goal);
  const cx = Math.floor(me.x),
    cy = Math.floor(me.y);
  let best = f[cy * W + cx];
  let aim: Pt = goal;
  for (const [nx, ny] of [
    [cx + 1, cy],
    [cx - 1, cy],
    [cx, cy + 1],
    [cx, cy - 1],
  ]) {
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const d = f[ny * W + nx];
    if (d >= 0 && (best < 0 || d < best)) {
      best = d;
      aim = { x: nx + 0.5, y: ny + 0.5 };
    }
  }
  const l = dist(me, aim) || 1;
  return { x: (aim.x - me.x) / l, y: (aim.y - me.y) / l };
}

export function zivtenBot(kit: BotKit): GameBot {
  let view: Play | null = null;
  let tick: PhoneTick | null = null;
  let running = false;
  let busyUntil = 0;
  let cellUntil = 0;
  let fixer = false;
  /** seen next to a slipper */
  let suspect: string | null = null;

  const act = (v: Play) => {
    const now = Date.now();
    if (v.role === 'cop' && !v.sab && now > v.sabAt && Math.random() < 0.01)
      kit.send({ a: 'sab', k: kit.pick(['dark', 'raid', 'doves']) });
    const i = v.tasks.findIndex((t) => t.step < stopsOf(t.id).length);
    if (v.fate !== 'free') {
      if (v.role === 'cop' || i < 0 || now < v.cellAt + 1500 || now < cellUntil) return;
      cellUntil = now + 5000;
      kit.send({ a: 'done', i });
      return;
    }
    if (!tick) return;
    const me = { x: tick.me[0] / 100, y: tick.me[1] / 100 };
    if (tick.slippers.length && tick.seen.length === 1) suspect = v.order[tick.seen[0][0]];
    if (tick.bust !== null && tick.seen.length <= 1 && Math.random() < 0.15)
      kit.send({ a: 'bust' });
    else if (tick.report && (v.role === 'crook' || Math.random() < 0.02)) kit.send({ a: 'report' });
    if (now < busyUntil) return;
    const fix = fixer ? fixStops(v.sab)[0] : undefined;
    const stop: Stop | undefined =
      fix ?? (i >= 0 ? stopsOf(v.tasks[i].id)[v.tasks[i].step] : undefined);
    const s = stop ? steer(me, stopAt(stop, now)) : { x: 0, y: 0 };
    kit.send({ a: 'pad', ...s, p: 0, b: 0 });
    if (!stop || s.x || s.y) return;
    if (stop.npc) {
      if (now < v.blockAt) return;
      kit.send({ a: 'talk', npc: stop.npc });
    }
    // "plays" the mini game for a while
    busyUntil = now + 5000;
    kit.later(
      () =>
        kit.send(
          fix ? { a: 'fix', at: fix.at } : { a: 'done', i, art: [kit.pick(SIX), kit.pick(SIX)] },
        ),
      3000,
      4500,
    );
  };

  return {
    view(d: ZivtenPlayerView) {
      view = d.screen === 'play' ? d : null;
      if (d.screen === 'play') {
        if (!d.sab) fixer = Math.random() < 0.5;
        if (running) return;
        running = true;
        kit.every(
          () => {
            if (!view || kit.stopped()) return (running = false);
            act(view);
            return true;
          },
          100,
          { realtime: true },
        );
        return;
      }
      tick = null;
      busyUntil = 0;
      if (d.screen !== 'meet' || d.fate !== 'free' || d.vote !== null) return;
      kit.once(
        d.key,
        () => {
          const free = Object.keys(d.fates).filter(
            (p) => d.fates[p] === 'free' && p !== d.me && !d.mates.includes(p),
          );
          const sure = suspect && free.includes(suspect) ? suspect : null;
          suspect = null;
          kit.send({
            a: 'vote',
            pid: sure ?? (Math.random() < 0.5 || !free.length ? '' : kit.pick(free)),
          });
        },
        3000,
        9000,
      );
    },
    event(e: ZivtenPlayerEvent) {
      if (e.e === 'tick') tick = e;
    },
  };
}

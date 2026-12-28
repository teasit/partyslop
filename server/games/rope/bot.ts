/**
 * The bot of Drahtseilakt (demo mode, lobby bots, scripts/bots.ts). It knows what a phone knows: its
 * lean from the phone tick and the announced gusts. It holds the pole against the lean – a little late
 * and a little off, every bot as good as it was born – and mostly stops when something is coming.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  BTN_WALK,
  steady,
  type RopePlayerEvent,
  type RopePlayerView,
} from '../../../shared/games/rope.ts';

/** The pole for a lean `a` changing by `w`; `skill` 0 … 1, `rnd` 0 … 1. */
export function botPole(a: number, w: number, skill: number, rnd: number): number {
  const off = (rnd * 2 - 1) * (0.45 - 0.35 * skill);
  return Math.max(-1, Math.min(1, steady(a, w) * (0.75 + 0.25 * skill) + off));
}

export function ropeBot(kit: BotKit): GameBot {
  const skill = Math.random();
  let lean = { a: 0, w: 0 };
  let playing = false;
  let running = false;
  /** stands still until then (Date.now) */
  let from = 0;
  let until = 0;
  return {
    view(d: RopePlayerView, audience: boolean) {
      playing = !audience && d.screen === 'play';
      lean = { a: 0, w: 0 };
      if (!playing || running) return;
      running = true;
      kit.every(() => {
        if (!playing || kit.stopped()) return (running = false);
        const now = Date.now();
        const wait = (now > from && now < until) || Math.abs(lean.a) > 0.4 + 0.2 * skill;
        const x = Math.round(botPole(lean.a, lean.w, skill, Math.random()) * 100) / 100;
        kit.send({ a: 'pad', x, y: 0, p: 0, b: wait ? 0 : BTN_WALK });
        return true;
      }, 120);
    },
    event(e: RopePlayerEvent) {
      if (e.e === 'tick') lean = { a: e.a, w: e.w };
      else if (e.e === 'trouble' && Math.random() < 0.55 + 0.4 * skill) {
        from = Date.now() + e.in - 600;
        until = Date.now() + e.in + e.x.dur * 1000;
      }
    },
  };
}

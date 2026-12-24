/**
 * The bot of Schlangengrube (demo mode, lobby bots, scripts/bots.ts). It only knows what a phone
 * gets (the phone tick: its head, the bodies and food around it – its own body too when that is
 * deadly – the pit and the boost left) and steers ten times a second: of 24 directions it takes the one
 * with the best food ahead and no body or wall in the way, and boosts now and then when the way is
 * clear.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  BTN_BOOST,
  wallGap,
  type PhoneTick,
  type SnakePlayerEvent,
  type SnakePlayerView,
} from '../../../shared/games/snake.ts';

export interface BotPad {
  x: number;
  y: number;
  b: number;
}

const DIRS = 24;
/** how far ahead it looks (world units) */
const LOOK = [24, 48, 80, 120, 170];

/** The stick and boost for the next ~100 ms, from the latest phone tick. */
export function botSteer(t: PhoneTick, rnd: () => number = Math.random): BotPad {
  if (!t.me) return { x: 0, y: 0, b: 0 };
  const [hx, hy, ang, w] = t.me;
  const a0 = t.arena;
  const wall = (x: number, y: number) => (a0.wrap ? Infinity : wallGap(a0, x, y));
  let best = ang,
    bestScore = -Infinity,
    bestClear = 0;
  for (let k = 0; k < DIRS; k++) {
    const a = ang + ((k - DIRS / 2) / DIRS) * Math.PI * 2;
    const cx = Math.cos(a),
      cy = Math.sin(a);
    let score = 0;
    let clear = LOOK.length;
    for (let j = 0; j < LOOK.length; j++) {
      const px = hx + cx * LOOK[j],
        py = hy + cy * LOOK[j];
      let hit = wall(px, py) < w / 2 + 6;
      for (let i = 0; !hit && i < t.near.length; i += 3) {
        const d = Math.hypot(t.near[i] - px, t.near[i + 1] - py);
        if (d < t.near[i + 2] + w / 2 + 10) hit = true;
      }
      if (hit) {
        clear = j;
        break;
      }
    }
    // a crash close ahead is far worse than one further away
    score -= (LOOK.length - clear) * 40;
    for (let i = 0; i < t.food.length; i += 3) {
      const dx = t.food[i] - hx,
        dy = t.food[i + 1] - hy;
      const d = Math.hypot(dx, dy) || 1;
      const cos = (dx * cx + dy * cy) / d;
      if (cos > 0) score += (cos * cos * t.food[i + 2] * 60) / (d + 30);
    }
    // keep going rather than wiggle; away from the wall
    score += Math.cos(a - ang) * 1.5;
    if (!a0.wrap) score -= (1 - wallGap(a0, hx + cx * 60, hy + cy * 60) / Math.min(a0.w, a0.h)) * 2;
    score += rnd() * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = a;
      bestClear = clear;
    }
  }
  const bigFood = t.food.some((_, i) => i % 3 === 2 && t.food[i] >= 3);
  const boost = bestClear === LOOK.length && t.mass > 30 && !t.cool && (bigFood || rnd() < 0.04);
  return {
    x: Math.round(Math.cos(best) * 100) / 100,
    y: Math.round(Math.sin(best) * 100) / 100,
    b: boost ? BTN_BOOST : 0,
  };
}

export function snakeBot(kit: BotKit): GameBot {
  let tick: PhoneTick | null = null;
  let playing = false;
  let running = false;
  return {
    view(d: SnakePlayerView) {
      playing = d.screen === 'play';
      if (!playing) tick = null;
      if (!playing || running) return;
      running = true;
      kit.send({ a: 'radar' });
      kit.every(() => {
        if (!playing || kit.stopped()) {
          running = false;
          if (!kit.stopped()) kit.send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
          return false;
        }
        if (tick) kit.send({ a: 'pad', p: 0, ...botSteer(tick) });
        return true;
      }, 100);
    },
    event(e: SnakePlayerEvent) {
      if (e.e === 'tick') tick = e;
    },
  };
}

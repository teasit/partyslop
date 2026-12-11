/**
 * The bot of Darts: picks its target like a pub player (the checkout route when it can finish, else
 * treble 20, now and then the bull), moves the crosshair there in a few steps (the TV shows it) and
 * flicks with a slightly shaky hand.
 */
import { fieldCentre, parseHit, type DartsPlayerView } from '../../../shared/games/darts.ts';
import type { BotKit, GameBot } from '../../types.ts';

const gauss = () => {
  const u = Math.random() || 1e-9;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
};

/** Where the bot aims for the view it got (mm). */
export function botTarget(d: Extract<DartsPlayerView, { screen: 'throw' }>): [number, number] {
  if (d.route?.length) {
    const h = parseHit(d.route[0]);
    return fieldCentre(h.n, h.m);
  }
  // x01 near the end without a route (e.g. 169): something safe that leaves a finish
  if (d.mode !== 'score' && d.row.score <= 60)
    return fieldCentre(Math.min(20, Math.max(1, Math.floor(d.row.score / 2))), 1);
  return Math.random() < 0.1 ? [0, 0] : fieldCentre(20, 3);
}

export function dartsBot(kit: BotKit): GameBot {
  return {
    view(d: DartsPlayerView, audience: boolean) {
      if (audience || d.screen !== 'throw' || !d.ready) return;
      kit.once(
        `${d.key}/${d.dart}/${d.startedAt}`,
        () => {
          const target = botTarget(d);
          let [x, y] = d.aim;
          // the crosshair glides to the target, then the flick
          let steps = 5;
          kit.every(() => {
            if (kit.stopped()) return false;
            if (steps-- > 0) {
              x += (target[0] - x) * 0.5;
              y += (target[1] - y) * 0.5;
              kit.send({ a: 'aim', x, y });
              return true;
            }
            kit.send({
              a: 'throw',
              x: target[0],
              y: target[1],
              power: 1 + gauss() * 0.12,
              angle: gauss() * 3.5,
              at: Date.now(),
            });
            return false;
          }, 160);
        },
        900,
        2600,
      );
    },
  };
}

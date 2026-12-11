/**
 * The bot of Darts: picks its target like a pub player (the checkout route when it can finish, else
 * treble 20, now and then the bull), grips the dart, holds still and throws with a pub player's arm.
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
          const [x, y] = botTarget(d);
          // pick the field, grip the dart, hold still – then the throw (a pub player's arm)
          const steps: (() => void)[] = [
            () => kit.send({ a: 'aim', x, y }),
            () => kit.send({ a: 'grip', state: 'hold' }),
            () => kit.send({ a: 'grip', state: 'steady' }),
            () =>
              kit.send({
                a: 'throw',
                x,
                y,
                power: 1 + gauss() * 0.08,
                timing: gauss() * 25,
                side: gauss() * 1.2,
                shake: 0.3,
                swipe: false,
              }),
          ];
          kit.every(() => {
            if (kit.stopped()) return false;
            steps.shift()?.();
            return steps.length > 0;
          }, 450);
        },
        900,
        2600,
      );
    },
  };
}

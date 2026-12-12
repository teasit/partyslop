/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Bowling: hold the ball, swing (the TV shows the arm), let go. Every bot has its own skill.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { BowlingPlayerView } from '../../../shared/games/bowling.ts';
import { randomThrow } from './sim.ts';

export function bowlingBot(kit: BotKit): GameBot {
  const skill = 0.3 + Math.random() * 0.6;
  return {
    view(d: BowlingPlayerView) {
      if (d.screen !== 'aim' || !kit.fresh(d.key)) return;
      // now and then a step to the side (◀ ▶)
      if (Math.random() < 0.4)
        kit.later(
          () =>
            kit.send({
              a: 'pos',
              x:
                d.pos + (Math.random() < 0.5 ? -1 : 1) * 0.05 * (1 + Math.floor(Math.random() * 3)),
            }),
          300,
          900,
        );
      kit.later(
        () => {
          kit.send({ a: 'hold' });
          let ang = 0;
          let step = 0;
          const drift = (Math.random() - 0.5) * 16;
          // a pendulum: back to −80°, then forward through the bottom
          kit.every(() => {
            step++;
            ang = step < 8 ? -step * 10 : -80 + (step - 8) * 16;
            kit.send({ a: 'arm', ang, dir: drift * (step / 12), off: 0 });
            if (ang < 0) return true;
            kit.send({ a: 'release' });
            kit.later(() => kit.send({ a: 'throw', swing: randomThrow(skill) }), 300, 300);
            return false;
          }, 60);
        },
        1200,
        3500,
      );
    },
  };
}

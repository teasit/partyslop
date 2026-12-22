/**
 * The bot of Golf: hits two balls on the range, says it is ready, takes the club the game recommends and swings it with a
 * bit of human error after a short think.
 */
import { CLUBS, type GolfPlayerView } from '../../../shared/games/golf.ts';
import { autoSwing } from './sim.ts';
import type { BotKit, GameBot } from '../../types.ts';

export function golfBot(kit: BotKit): GameBot {
  return {
    view(d: GolfPlayerView, audience: boolean) {
      if (audience) return;
      if (d.screen === 'calib' && !d.done) {
        // two balls on the range, then ready
        const practice = () => {
          const club = Math.random() < 0.5 ? 0 : 3;
          kit.send({ a: 'pose', th: 60, st: 'swing' });
          kit.later(
            () =>
              kit.send({
                a: 'practice',
                club,
                swing: autoSwing(club, CLUBS[club].carry, 0.5 + Math.random() * 0.4),
              }),
            300,
            600,
          );
        };
        kit.once('p1', practice, 1500, 4000);
        kit.once('p2', practice, 6000, 9000);
        kit.once(
          'calib',
          () => kit.send({ a: 'calib', lefty: false, sensors: true }),
          10000,
          14000,
        );
      }
      if (d.screen === 'turn') {
        const t = d.turn;
        kit.once(
          d.key,
          () => {
            // the fairway for free: a new turn starts there
            if (t.relief?.cost === 0) return kit.send({ a: 'drop' });
            const swing = autoSwing(t.club, t.dist, 0.55 + Math.random() * 0.35);
            const putt = CLUBS[t.club].putter;
            // a little practice waggle on the TV first
            kit.send({ a: 'pose', th: putt ? 8 : 40, st: 'swing' });
            kit.later(() => kit.send({ a: 'swing', swing }), 300, 600);
          },
          2500,
          6000,
        );
      }
    },
  };
}

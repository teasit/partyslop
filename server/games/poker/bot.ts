/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Poker: guesses at random, calls mostly, folds and raises now and then.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { PokerPlayerView } from '../../../shared/games/poker.ts';

export function pokerBot(kit: BotKit): GameBot {
  return {
    view(d: PokerPlayerView) {
      if (d.screen === 'guess' && d.guess == null)
        kit.once(d.key, () =>
          kit.send({ a: 'guess', value: Math.round(10 ** (Math.random() * 4)) }),
        );
      if (d.screen === 'bet' && d.myTurn && d.options && kit.fresh(d.seq)) {
        const o = d.options;
        const r = Math.random();
        kit.later(() => {
          if (r < 0.12 && !o.canCheck) kit.send({ a: 'act', action: 'fold' });
          else if (r < 0.25 && o.canRaise)
            kit.send({ a: 'act', action: 'raise', amount: o.minTarget });
          else if (r < 0.28) kit.send({ a: 'act', action: 'allin' });
          else kit.send({ a: 'act', action: o.canCheck ? 'check' : 'call' });
        });
      }
    },
  };
}

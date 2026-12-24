/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Dummkopf: plays the lowest legal card; the defender pushes on (Schieben) or takes when it can't beat.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { DurakPlayerView } from '../../../shared/games/durak.ts';

const beats = (a: string, c: string, trump: string) =>
  c.slice(-1) === a.slice(-1) ? parseInt(c, 10) > parseInt(a, 10) : c.slice(-1) === trump;

export function durakBot(kit: BotKit): GameBot {
  /** the situation it last acted on (it acts once per situation) */
  let lastKey = '';
  return {
    view(d: DurakPlayerView) {
      if (d.screen !== 'table') return;
      const sig = `${d.bout}|${d.table.map((t) => `${t.a}${t.d || ''}`).join()}|${d.taking}|${d.hand.length}`;
      if (sig === lastKey) return;
      // the defender takes: only a few seconds are left to throw in
      const pace = (min: number, max: number): [number, number] =>
        d.taking && d.table.length ? [600, 2000] : [min, max];
      const open = d.table.map((t, i) => (!t.d ? i : -1)).filter((i) => i >= 0);
      // canTake is only offered to the defender
      if (d.canTake && open.length) {
        lastKey = sig;
        kit.later(
          () => {
            if (!d.legal.length) return kit.send({ a: 'take' });
            const i = open[0];
            const card = d.legal.find((c) => beats(d.table[i].a, c, d.trump));
            // "Schieben": push the attack on rather than taking (and sometimes even when it could beat)
            const push = d.transfer?.find((c) => c.slice(-1) !== d.trump) || d.transfer?.[0];
            if (push && (!card || Math.random() < 0.4))
              return kit.send({ a: 'transfer', card: push });
            return card ? kit.send({ a: 'defend', i, card }) : kit.send({ a: 'take' });
          },
          1200,
          3500,
        );
        // canPass is gone once it is done: then it doesn't throw in any more
      } else if (
        d.canAttack &&
        d.legal.length &&
        (!d.table.length || (d.canPass && Math.random() < 0.5))
      ) {
        lastKey = sig;
        kit.later(() => kit.send({ a: 'attack', cards: [d.legal[0]] }), ...pace(1200, 3500));
      } else if (d.canPass) {
        lastKey = sig;
        kit.later(() => kit.send({ a: 'pass' }), ...pace(1500, 4000));
      }
    },
  };
}

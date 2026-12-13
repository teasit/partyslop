/**
 * The bot of Tretstart. It gets only what a phone gets: as presenter it clicks through its slides
 * in the time it has, as investor it puts a random share of what it may into the product – a
 * bot doesn't know the outcome either.
 */
import type { BotKit, GameBot } from '../../types.ts';
import { STEP, type TsPlayerView } from '../../../shared/games/tretstart.ts';

export function tsBot(kit: BotKit): GameBot {
  return {
    view(d: TsPlayerView) {
      if (d.screen === 'prep' && !d.ready)
        kit.once(d.key, () => kit.send({ a: 'ready' }), 2000, 6000);
      if (d.screen === 'present') {
        const left = d.endsAt - Date.now();
        const per = Math.max(1200, left / Math.max(1, d.deck.slides.length - d.index));
        kit.once(
          `${d.key}-${d.index}`,
          () =>
            kit.send(
              d.index < d.deck.slides.length - 1 ? { a: 'slide', i: d.index + 1 } : { a: 'end' },
            ),
          per * 0.8,
          per,
        );
      }
      if (d.screen === 'invest' && d.amount == null) {
        const share = kit.pick([0, 0, 0.1, 0.25, 0.25, 0.5, 1]);
        const amount = Math.floor((d.max * share) / STEP) * STEP;
        kit.once(
          d.key,
          () => kit.send({ a: 'invest', amount }),
          2000,
          Math.max(2500, d.endsAt - Date.now() - 1500),
        );
      }
    },
  };
}

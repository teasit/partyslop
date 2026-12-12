/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Bluff: a made-up lie, a random vote (not for the own lie).
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { BluffAudienceView, BluffPlayerView } from '../../../shared/games/bluff.ts';

const LIES = [
  'Ein rostiger Löffel',
  'Linkshänder',
  'Gummistiefel',
  'Im Jahr 1873',
  'Ein Hamster namens Kurt',
  'Sauerkraut',
  'Grönland',
  'Mit Zahnseide',
];

export function bluffBot(kit: BotKit): GameBot {
  return {
    view(d: BluffPlayerView | BluffAudienceView, audience: boolean) {
      if (!audience && d.screen === 'write' && 'lie' in d && !d.lie)
        kit.once(
          `w${d.round}`,
          () =>
            kit.send({
              a: 'lie',
              text: `${kit.pick(kit.list('LIES', LIES))} ${Math.floor(Math.random() * 99)}`,
            }),
          2000,
          12000,
        );
      if (d.screen === 'vote' && d.vote == null) {
        const opts = d.options.filter((o) => !('mine' in o && o.mine));
        if (opts.length)
          kit.once(
            `v${d.round}`,
            () => kit.send({ a: 'vote', id: kit.pick(opts).id }),
            2000,
            10000,
          );
      }
    },
  };
}

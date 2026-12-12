/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Wortverbot: the explainer gets most cards, watchers buzz now and then.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { TabooPlayerView } from '../../../shared/games/taboo.ts';

export function tabooBot(kit: BotKit): GameBot {
  return {
    view(d: TabooPlayerView) {
      if (d.screen !== 'turn') return;
      const card = d.card;
      if (d.role === 'explainer' && d.phase === 'ready')
        kit.once(`r${d.key}`, () => kit.send({ a: 'go' }), 1500, 3000);
      if (d.role === 'explainer' && d.phase === 'play' && card)
        kit.once(
          `p${card.key}`,
          () => kit.send({ a: Math.random() < 0.75 ? 'ok' : 'skip', key: card.key }),
          3000,
          8000,
        );
      if (d.role === 'watcher' && d.phase === 'play' && card && Math.random() < 0.1)
        kit.once(`b${card.key}`, () => kit.send({ a: 'buzz', key: card.key }), 1000, 4000);
    },
  };
}

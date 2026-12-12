/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Pointen Duell: random punchlines, random votes.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { QuipAudienceView, QuipPlayerView } from '../../../shared/games/quip.ts';

const PUNCHLINES = [
  'Ein nasser Socken',
  'Mein Steuerberater',
  'Zu viel Senf',
  'Ein Hamster mit Krawatte',
  'Omas Geheimrezept',
  'Ein singender Kühlschrank',
  'Dreißig Gartenzwerge',
  'Linkshändige Pinguine',
];

export function quipBot(kit: BotKit): GameBot {
  return {
    view(d: QuipPlayerView | QuipAudienceView, audience: boolean) {
      if (d.screen === 'write' && !audience && 'current' in d && d.current) {
        const i = d.current.i;
        kit.once(
          `q${d.round}-${i}`,
          () => kit.send({ a: 'answer', i, text: kit.pick(kit.list('PUNCHLINES', PUNCHLINES)) }),
          2000,
          8000,
        );
      }
      if (d.screen === 'vote' && d.canVote && d.vote == null) {
        const opts = d.options.filter((o, i) => o.text && !o.censored && i !== d.mine);
        if (opts.length)
          kit.once(d.key, () => kit.send({ a: 'vote', id: kit.pick(opts).id }), 1500, 6000);
      }
    },
  };
}

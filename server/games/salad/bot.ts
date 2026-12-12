/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Wortsalat: canned sentences; answers of 3–8 random tiles, preferably from different authors.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { SaladAudienceView, SaladPlayerView } from '../../../shared/games/salad.ts';

const SENTENCES = [
  'Ich esse gerne Pizza mit Ananas und Senf.',
  'Mein Hamster heißt Kurt und hasst Montage!',
  'Ich habe einmal im Zoo einen Pinguin umarmt.',
  'Am liebsten tanze ich nachts heimlich im Keller.',
  'Meine Oma fährt schneller Auto als ich, ehrlich!',
  'Ich sammle Gartenzwerge, weil sie nie widersprechen.',
  'Im Urlaub habe ich mich dreimal im Hotel verlaufen.',
  'Mein Kühlschrank singt manchmal leise Schlager.',
];

export function saladBot(kit: BotKit): GameBot {
  return {
    view(d: SaladPlayerView | SaladAudienceView, audience: boolean) {
      if (d.screen === 'write' && !audience && 'current' in d && d.current) {
        const i = d.current.i;
        kit.once(
          `sw${d.round}-${i}`,
          () => kit.send({ a: 'write', i, text: kit.pick(kit.list('SENTENCES', SENTENCES)) }),
          2000,
          8000,
        );
      }
      if (d.screen === 'build' && !audience && 'current' in d && d.current) {
        const { i, qTiles } = d.current;
        const n = 3 + Math.floor(Math.random() * 6);
        const byAuthor = [...new Set(d.hand.map((t) => t.by))];
        const tiles = [
          ...byAuthor.map((b) => kit.pick(d.hand.filter((t) => t.by === b))),
          ...[...d.hand].sort(() => Math.random() - 0.5),
        ];
        const ids = [...new Set(tiles.map((t) => t.id))].slice(0, n);
        if (Math.random() < 0.4 && qTiles.length) ids.unshift(kit.pick(qTiles).id);
        kit.once(`sb${d.round}-${i}`, () => kit.send({ a: 'answer', i, tiles: ids }), 3000, 10000);
      }
      if (d.screen === 'vote' && d.canVote && d.vote == null) {
        const opts = d.options.filter((o, i) => o.text && !o.censored && i !== d.mine);
        if (opts.length)
          kit.once(d.key, () => kit.send({ a: 'vote', id: kit.pick(opts).id }), 1500, 6000);
      }
    },
  };
}

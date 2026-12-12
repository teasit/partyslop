/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Reimschlacht: words from the examples (or something hard to rhyme), canned bars, a few 🔥/🍅.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { RapAudienceView, RapPlayerView } from '../../../shared/games/rap.ts';

const RAP_WORDS = [
  'Orange',
  'Pinguin',
  'Kartoffel',
  'Mensch',
  'Socke',
  'Fenster',
  'Hamster',
  'Milch',
];

const RAP_BARS = [
  'Ich bin der Boss, das weiß hier jeder',
  'Du rappst so schlecht, ich hör dich nicht mal',
  'Mein Flow ist heiß, dein Flow ist kalt',
  'Ich komm aus dem Block hinter der Bäckerei',
  'Nimm das Mikro, aber gib es mir zurück',
  'Bei mir sitzt jede Zeile – fast immer',
  'Mama sagt, ich bin der Beste',
  'Das war ein Diss, du hast es nur nicht gemerkt',
];

export function rapBot(kit: BotKit): GameBot {
  const reacted = new Set<string>();
  return {
    view(d: RapPlayerView | RapAudienceView, audience: boolean) {
      if (d.screen === 'words' && !audience && 'current' in d && d.current) {
        const { i, examples } = d.current;
        kit.once(
          `rw${d.round}-${i}`,
          () =>
            kit.send({
              a: 'word',
              i,
              text:
                Math.random() < 0.6
                  ? kit.pick(examples)
                  : kit.pick(kit.list('RAP_WORDS', RAP_WORDS)),
            }),
          1500,
          6000,
        );
      }
      if (d.screen === 'write' && !audience && 'current' in d && d.current) {
        const i = d.current.i;
        kit.once(
          `rb${d.round}-${i}`,
          () => kit.send({ a: 'bar', i, text: kit.pick(kit.list('RAP_BARS', RAP_BARS)) }),
          3000,
          10000,
        );
      }
      if (d.screen === 'battle' && d.canReact && d.active && !reacted.has(`${d.key}-${d.active}`)) {
        reacted.add(`${d.key}-${d.active}`);
        const kind = Math.random() < 0.75 ? 'fire' : 'boo';
        for (let n = Math.floor(Math.random() * 5); n > 0; n--)
          kit.later(() => kit.send({ a: 'react', kind }), 800, 9000);
      }
      if (d.screen === 'vote' && d.canVote && d.vote == null) {
        const opts = d.options.filter(
          (o) => !o.censored && o.id !== d.mine && o.bars.some((b) => b.punch),
        );
        if (opts.length)
          kit.once(d.key, () => kit.send({ a: 'vote', id: kit.pick(opts).id }), 1500, 6000);
      }
    },
  };
}

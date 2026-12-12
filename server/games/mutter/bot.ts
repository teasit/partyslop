/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Deine Mutter Battle: a few canned jokes, a random one per turn, some fire for the others.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { MutterAudienceView, MutterPlayerView } from '../../../shared/games/mutter.ts';

const MOM_JOKES = [
  'Deine Mutter ist so langsam, sogar das Navi sagt „Bitte wenden“ zu ihr.',
  'Deine Mutter ist so alt, ihr Ausweis ist auf Steintafeln.',
  'Deine Mutter sucht das WLAN mit dem Bügeleisen.',
  'Deine Mutter ist so geizig, sie fragt beim Zahnarzt nach Rabatt.',
  'Deine Mutter ist so laut, der Toaster flieht vor ihr.',
  'Deine Mutter hält Pinguine für Kellner.',
];

export function mutterBot(kit: BotKit): GameBot {
  const reacted = new Set<string>();
  return {
    view(d: MutterPlayerView | MutterAudienceView, audience: boolean) {
      if (d.screen === 'write' && !audience && d.jokes.length < 4)
        kit.once(
          `mw${d.key}-${d.jokes.length}`,
          () => kit.send({ a: 'write', text: kit.pick(kit.list('MOM_JOKES', MOM_JOKES)) }),
          1500,
          6000,
        );
      if (d.screen !== 'battle') return;
      if (d.role === 'fighter' && d.myTurn && d.state === 'pick' && d.jokes.length)
        kit.once(
          `mp${d.turnN}`,
          () => kit.send({ a: 'pick', id: kit.pick(d.jokes).id }),
          1500,
          5000,
        );
      const vote = d.role === 'voter' ? d.voteOpen : d.canVote;
      if (vote && !reacted.has(`m${d.turnN}`)) {
        reacted.add(`m${d.turnN}`);
        const boo = Math.random() < 0.2;
        for (let n = boo ? 1 : 1 + Math.floor(Math.random() * 3); n > 0; n--)
          kit.later(() => kit.send({ a: 'react', kind: boo ? 'boo' : 'fire' }), 300, 2500);
      }
    },
  };
}

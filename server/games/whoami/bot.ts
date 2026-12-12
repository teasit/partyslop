/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Wer bin ich?: bots don't know the answer, they just throw in a famous name now and then.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { WhoAmIPlayerView } from '../../../shared/games/whoami.ts';

const FAMOUS = [
  'Helene Fischer',
  'Albert Einstein',
  'Homer Simpson',
  'Angela Merkel',
  'Elvis',
  'Napoleon',
  'Pippi Langstrumpf',
  'Bud Spencer',
  'Heidi Klum',
  'Michael Jordan',
  'Kleopatra',
  'Mario',
];

export function whoamiBot(kit: BotKit): GameBot {
  return {
    view(d: WhoAmIPlayerView) {
      if (d.screen === 'play' && !d.tried && kit.fresh(`${d.key}-${d.step}`)) {
        if (Math.random() < 0.45)
          kit.later(
            () => kit.send({ a: 'guess', text: kit.pick(kit.list('FAMOUS', FAMOUS)) }),
            1500,
            9000,
          );
      }
    },
  };
}

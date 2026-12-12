/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Song quiz: a random slot, a random year.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { SongPlayerView } from '../../../shared/games/songs.ts';

export function songsBot(kit: BotKit): GameBot {
  return {
    view(d: SongPlayerView) {
      if (d.screen === 'place' && !d.placed)
        kit.once(
          d.key,
          () =>
            kit.send({
              a: 'place',
              slot: Math.floor(Math.random() * ((d.timeline?.length || 0) + 1)),
            }),
          2000,
          9000,
        );
      if (d.screen === 'year' && d.guess == null)
        kit.once(
          d.key,
          () => kit.send({ a: 'year', value: 1960 + Math.floor(Math.random() * 64) }),
          2000,
          9000,
        );
    },
  };
}

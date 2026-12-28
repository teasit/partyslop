import type { BotKit, GameBot } from '../../types.ts';
import { autoAim, type ShipsPlayerView } from '../../../shared/games/ships.ts';

/** Bot of Schiffe versenken: takes the fleet it was dealt and mostly goes on where a ship burns. */
export function shipsBot({ send, once }: BotKit): GameBot {
  const skill = 0.6 + Math.random() * 0.4;
  return {
    view(d: ShipsPlayerView) {
      if (d.screen === 'place') {
        if (!d.ready)
          once('place', () => send({ a: 'fleet', ships: d.ships, ready: true }), 1500, 5000);
      } else if (d.screen === 'battle' && d.shots)
        once(
          `aim${d.round}`,
          () => send({ a: 'fire', aims: autoAim(d.seas, d.me, d.size, d.shots, skill) }),
          1500,
          5000,
        );
    },
  };
}

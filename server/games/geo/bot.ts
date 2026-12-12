/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Kartenraten: a pin somewhere in the middle of the map.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { GeoPlayerView } from '../../../shared/games/geo.ts';

export function geoBot(kit: BotKit): GameBot {
  return {
    view(d: GeoPlayerView) {
      if (d.screen === 'guess' && !d.pin)
        kit.once(
          `g${d.key}`,
          () => kit.send({ a: 'pin', x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.6 }),
          2000,
          12000,
        );
    },
  };
}

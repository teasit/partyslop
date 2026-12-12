/**
 * The bot of Kanu-Cup (lobby bots, scripts/bots.ts). It knows what a phone knows: the race view and
 * the boat ticks with `aim` (where to steer). It paddles about twice a second on the side that turns
 * the bow towards the aim – alternating when the boat is on course – and holds the paddle over to
 * that side for a moment, so its avatar on the TV paddles too.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { KanuPlayerEvent, KanuPlayerView } from '../../../shared/games/kanu.ts';

/** The side of the next stroke: -1 left (turns right), 1 right (turns left). */
export function botSide(aim: number, last: number, rnd: () => number = Math.random): -1 | 1 {
  if (aim > 0.09) return -1;
  if (aim < -0.09) return 1;
  // on course: alternate (now and then a beat off, like a human)
  if (rnd() < 0.08) return last < 0 ? -1 : 1;
  return last < 0 ? 1 : -1;
}

export function kanuBot(kit: BotKit): GameBot {
  let aim = 0;
  let last = 1;
  let racing = '';
  let goAt = 0;
  let done = false;
  return {
    view(d: KanuPlayerView, audience: boolean) {
      if (audience) return;
      if (d.screen === 'calib' && !d.ready)
        kit.once('ready', () => kit.send({ a: 'ready' }), 1500, 5000);
      if (d.screen !== 'race') {
        racing = '';
        return;
      }
      done = d.finished !== null;
      goAt = d.goAt;
      if (racing === d.key) return;
      racing = d.key;
      const key = d.key;
      aim = 0;
      kit.every(() => {
        if (kit.stopped() || racing !== key || done) return false;
        if (Date.now() < goAt) return true;
        // a human-ish rhythm: not every beat
        if (Math.random() < 0.15) return true;
        const side = botSide(aim, last);
        last = side;
        kit.send({ a: 'lean', v: side });
        kit.send({ a: 'stroke', side, p: 0.8 + Math.random() * 0.3 });
        kit.later(() => kit.send({ a: 'lean', v: 0 }), 150, 250);
        return true;
      }, 480);
    },
    event(e: KanuPlayerEvent) {
      if (e.e === 'boat') aim = e.aim;
    },
  };
}

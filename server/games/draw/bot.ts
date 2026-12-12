/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Kritzeln: draws a few random scribbles, guesses random words, sometimes wants to paint on.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { DrawPlayerView } from '../../../shared/games/draw.ts';

const WORDS = [
  'Haus',
  'Katze',
  'Auto',
  'Baum',
  'Pizza',
  'Sonne',
  'Hund',
  'Rakete',
  'Giraffe',
  'Banane',
];

export function drawBot(kit: BotKit): GameBot {
  return {
    view(d: DrawPlayerView) {
      if (d.screen !== 'turn') return;
      if (d.role === 'drawer' && d.phase === 'choose' && d.choices) {
        const choices = d.choices;
        kit.once(
          `c${d.key}`,
          () => kit.send({ a: 'choose', key: kit.pick(choices).key }),
          1500,
          4000,
        );
      }
      // one key per drawing state (kit.fresh remembers only the last one): scribbling, then maybe
      // "Let me Paint!" once everybody guessed (half the time) and a few more scribbles
      if (d.role === 'drawer' && d.phase === 'draw' && kit.fresh(`d${d.key}:${d.extra || ''}`)) {
        if (d.extra === 'offer') {
          if (Math.random() < 0.5) kit.later(() => kit.send({ a: 'paintOn' }), 800, 2500);
          return;
        }
        let g = d.extra === 'paint' ? 100 : 0;
        const last = g + 12;
        kit.every(() => {
          if (g++ > last) return false;
          const p: number[] = [];
          let x = 20 + Math.floor(Math.random() * 150);
          let y = 20 + Math.floor(Math.random() * 100);
          for (let i = 0; i < 8; i++) {
            x = Math.max(0, Math.min(191, x + Math.floor(Math.random() * 21) - 10));
            y = Math.max(0, Math.min(143, y + Math.floor(Math.random() * 21) - 10));
            p.push(x, y);
          }
          kit.send({
            a: 'draw',
            ops: [{ t: 'l', c: 1 + Math.floor(Math.random() * 15), s: kit.pick([1, 2, 4]), g, p }],
          });
          return true;
        }, 900);
      }
      if (d.role !== 'drawer' && d.phase === 'draw' && !d.solved && Math.random() < 0.5) {
        kit.once(
          `g${d.key}-${d.feed.length}`,
          () => kit.send({ a: 'guess', text: kit.pick(kit.list('WORDS', WORDS)) }),
          3000,
          9000,
        );
      }
    },
  };
}

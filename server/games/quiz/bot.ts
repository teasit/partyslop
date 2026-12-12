/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Schätzomat and Preisfieber: a random number, mostly between 1 and 10 000.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { QuizPlayerView } from '../../../shared/games/quiz.ts';

export function quizBot(kit: BotKit): GameBot {
  return {
    view(d: QuizPlayerView) {
      // Schätzomat and Preisfieber
      if (d.screen === 'question' && !d.submitted) {
        const guess = Math.round(10 ** (Math.random() * 4)) * (Math.random() < 0.1 ? 10 : 1);
        kit.once(`${d.key}${d.endsAt}`, () => kit.send({ a: 'answer', value: guess }), 1000, 7000);
      }
    },
  };
}

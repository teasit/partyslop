/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts). It reads the
 * sign like everybody else: slower the more there is on it, and now and then it falls for the word.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { StroopPlayerView } from '../../../shared/games/stroop.ts';
import { answerOf } from './signs.ts';

/** How often a bot is right, by stage. */
const SURE = [0.95, 0.85, 0.72];

export function stroopBot(kit: BotKit): GameBot {
  return {
    view(d: StroopPlayerView) {
      if (d.screen !== 'sign' || d.mine || d.answer) return;
      const { sign, ask, keys, no, stage } = d;
      const wrong = [sign.word, sign.ink, sign.paper].filter((c) => c && c !== answerOf(sign, ask));
      const right = Math.random() < SURE[stage - 1] || !wrong.length;
      const color = right ? answerOf(sign, ask) : kit.pick(wrong)!;
      if (!keys.some((k) => k.color === color)) return;
      kit.once(
        d.key,
        () => kit.send({ a: 'pick', no, color }),
        500 + stage * 150,
        1700 + stage * 300,
      );
    },
  };
}

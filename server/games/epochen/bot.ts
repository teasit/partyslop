/**
 * The bot of Epochenschlacht: picks a free role on the roles screen, then plays like the AIs the game
 * adds to even out the teams (ai.ts) – from the phone view it gets. Like them it never asks for
 * an age-up and always votes yes.
 */
import { ROLES, type EpochenPlayerView, type Me } from '../../../shared/games/epochen.ts';
import type { BotKit, GameBot } from '../../types.ts';
import { aiPlan } from './ai.ts';

export function epochenBot(kit: BotKit): GameBot {
  let me: Me | null = null;
  let running = false;
  return {
    view(d: EpochenPlayerView) {
      if (d.screen === 'intro') {
        me = null;
        return;
      }
      if (d.screen === 'roles') {
        me = null;
        if (!d.role) {
          const free = ROLES.filter((r) => !d.taken.some((x) => x.role === r));
          if (free.length) kit.once('role', () => kit.send({ a: 'role', role: kit.pick(free) }));
        }
        return;
      }
      me = d.winner === null ? d.me : null;
      if (running || !me) return;
      running = true;
      kit.every(
        () => {
          if (kit.stopped() || !me) {
            running = false;
            return false;
          }
          const plan = aiPlan({
            me,
            now: Date.now(),
            saving: false,
            own: null,
            voted: !!me.vote && me.id in me.vote.votes,
          });
          if (plan) kit.send(plan);
          return true;
        },
        1000,
        { realtime: true },
      );
    },
  };
}

/**
 * What an AI commander of Epochenschlacht does next – one decision for the AIs the game adds to
 * even out the teams and for the bot players (bot.ts), so both play alike.
 *
 * It sends troops (a mix of melee and some ranged behind them), buys a turret, special troops,
 * troop and turret upgrades, keeps gold when a human teammate asked to save for the next age,
 * never asks for an age-up itself and always votes yes.
 */
import type { EpochenMsg, Me } from '../../../shared/games/epochen.ts';

export interface AiInput {
  me: Me;
  now: number;
  /** a human teammate pinged "save for the age" a moment ago */
  saving: boolean;
  /** own troops on the lane (unknown to a bot: null) */
  own: { melee: number; ranged: number } | null;
  /** the vote of this AI is in */
  voted: boolean;
}

export function aiPlan(x: AiInput, rnd: () => number = Math.random): EpochenMsg | null {
  const { me } = x;
  if (me.vote && !x.voted) return { a: 'vote', yes: true };
  // troops: they are free – keep the stacks moving, a burst now and then
  if (me.stacks >= me.maxStacks - 1 || (me.stacks > 0 && rnd() < 0.35)) {
    const ranged = x.own ? x.own.ranged < x.own.melee * 0.7 : rnd() < 0.4;
    return { a: 'send', kind: ranged ? 'ranged' : 'melee' };
  }
  // gold: keep the own share of the age-up when the team saves for it
  const reserve = x.saving ? me.ageUpPrice / Math.max(1, me.maxStacks) : 0;
  const free = me.gold - reserve;
  if (!me.turret && me.turretCost !== null && free >= me.turretCost && rnd() < 0.5)
    return { a: 'turret', op: 'buy' };
  if (x.now >= me.specialAt && free >= me.specialPrice + 30 && rnd() < 0.5) return { a: 'special' };
  if (me.upgradeCost !== null && free >= me.upgradeCost * 1.3 && rnd() < 0.3)
    return { a: 'upgrade' };
  if (me.turret && me.turretCost !== null && free >= me.turretCost * 1.5 && rnd() < 0.2)
    return { a: 'turret', op: 'upgrade' };
  return null;
}

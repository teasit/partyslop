/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Pärchenjagd: remembers most of the cards it has seen.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { MemoryPlayerView } from '../../../shared/games/memory.ts';

export function memoryBot(kit: BotKit): GameBot {
  const seenCards = new Map<number, string>();
  return {
    view(d: MemoryPlayerView) {
      if (d.screen === 'intro') seenCards.clear();
      if (d.screen !== 'board') return;
      d.cards.forEach((c, i) => {
        if (c.state === 'gone') seenCards.delete(i);
        else if (c.sym && Math.random() < 0.7) seenCards.set(i, c.sym);
      });
      const up = d.cards.map((c, i) => (c.state === 'up' ? i : -1)).filter((i) => i >= 0);
      if (!d.myTurn || up.length >= 2) return;
      const down = d.cards.map((c, i) => (c.state === 'down' ? i : -1)).filter((i) => i >= 0);
      if (!down.length) return;
      const known = (sym: string, not: number) =>
        down.find((i) => i !== not && seenCards.get(i) === sym);
      let target: number | undefined;
      if (up.length === 1) target = known(d.cards[up[0]].sym!, up[0]);
      // a pair it remembers: flip its first card
      else target = down.find((i) => seenCards.has(i) && known(seenCards.get(i)!, i) !== undefined);
      if (target === undefined) {
        const unknown = down.filter((i) => !seenCards.has(i));
        target = kit.pick(unknown.length ? unknown : down);
      }
      const i = target;
      kit.once(
        `m${d.cards.map((c) => c.state[0]).join('')}`,
        () => kit.send({ a: 'flip', i }),
        900,
        2200,
      );
    },
  };
}

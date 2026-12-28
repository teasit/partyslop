/**
 * A team buys something together: who pays how much, and the vote before it.
 *
 *   const shares = poolShares([100, 400, 700], 900);           // [100, 300, 500]; null: too poor
 *   const v = tally(['a', 'b', 'c'], { a: true, b: false }, now >= endsAt);
 *   if (v === 'yes') …                                         // 'open' until all voted or time is up
 *
 * Used by Epochenschlacht (the next age) and Turmsturm (whatever is too dear for one player).
 */

/**
 * Who pays how much of a common price: equal shares; whoever can't pay their share pays all they
 * have, and the rest comes from the others in proportion to what they have left.
 * Returns null when the team can't afford it.
 */
export function poolShares(gold: number[], price: number): number[] | null {
  const total = gold.reduce((a, b) => a + b, 0);
  if (price <= 0 || total + 1e-6 < price) return null;
  const share = price / gold.length;
  const pay = gold.map((g) => Math.min(g, share));
  let missing = price - pay.reduce((a, b) => a + b, 0);
  // a few rounds: the richest left cover the rest in proportion
  for (let round = 0; round < 8 && missing > 1e-6; round++) {
    const left = gold.map((g, i) => g - pay[i]);
    const sum = left.reduce((a, b) => a + b, 0);
    if (sum <= 1e-9) break;
    const add = left.map((l) => Math.min(l, (missing * l) / sum));
    add.forEach((a, i) => (pay[i] += a));
    missing -= add.reduce((a, b) => a + b, 0);
  }
  return pay.map((p) => Math.round(p * 100) / 100);
}

/**
 * How a yes-or-no vote of a team stands: open until everybody voted or the time is up. Silence
 * counts as yes, a tie is a no.
 */
export function tally(
  members: readonly string[],
  votes: Readonly<Record<string, boolean>>,
  timeUp: boolean,
): 'open' | 'yes' | 'no' {
  if (!timeUp && !members.every((m) => m in votes)) return 'open';
  const no = members.filter((m) => votes[m] === false).length;
  return members.length - no > no ? 'yes' : 'no';
}

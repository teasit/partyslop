/**
 * Loaded dice for the server of ludo.test.ts (`node --import`): every board gets the same game each
 * time, with hardly a roll that moves nothing – those wait on the screens and make a game with real
 * dice last a minute or more. Only the numbers are fixed, everything else is the real server.
 */
import { LudoEngine } from '../server/games/ludo/engine.ts';

/** the first player gets nothing out with three tries: the turn passes */
const START = [1, 2, 3];

const { roll } = LudoEngine.prototype;
LudoEngine.prototype.roll = function (this: LudoEngine, seat) {
  const n = this.rolls;
  // 1 … 6 in turn, without those that move nothing
  const next = [0, 1, 2, 3, 4, 5].map((i) => 1 + ((n + i) % 6));
  const value = START[n] ?? next.find((d) => this.legalMoves(seat, d).length) ?? next[0];
  return roll.call(this, seat, value);
};

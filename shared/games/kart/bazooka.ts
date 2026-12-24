/**
 * Vollgas – the bazooka that unfolds from a kart, as numbers over time (the model moves by them:
 * client/games/kart/model.ts). It fires at ROCKET_LOAD_MS, exactly when the rocket's flight starts.
 */
import { ROCKET_LOAD_MS } from '../kart.ts';

const FIRE = ROCKET_LOAD_MS / 1000;
/** unfolded after … s, stays up until, folded away after … s */
const UP = 0.3;
const DOWN = FIRE + 0.5;
export const BAZOOKA_S = DOWN + 0.3;

export interface Bazooka {
  /** 0 folded away … 1 up (a bit over 1 while it snaps into place) */
  up: number;
  /** the rocket still sits in it */
  loaded: boolean;
  /** pushed back by the shot, 0 … 1 */
  kick: number;
  /** the flash at the muzzle, 0 … 1 */
  flash: number;
}

const FOLDED: Bazooka = { up: 0, loaded: false, kick: 0, flash: 0 };

/** The bazooka `t` seconds after the button. */
export function bazookaAt(t: number): Bazooka {
  if (t < 0 || t >= BAZOOKA_S) return FOLDED;
  let up = 1;
  if (t < UP) {
    // springs up and a little too far
    const x = t / UP - 1;
    up = 1 + 2.7 * x ** 3 + 1.7 * x ** 2;
  } else if (t > DOWN) up = 1 - ((t - DOWN) / (BAZOOKA_S - DOWN)) ** 2;
  const shot = t - FIRE;
  return {
    up,
    loaded: shot < 0,
    kick: shot < 0 ? 0 : Math.exp(-shot * 7),
    flash: shot < 0 ? 0 : Math.max(0, 1 - shot / 0.12),
  };
}

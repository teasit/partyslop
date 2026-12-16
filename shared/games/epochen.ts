/**
 * Epochenschlacht (game id `epochen`): a team tower defense on one lane. Two teams of up to four,
 * each with a base on its end of the lane; whoever destroys the other base wins. Every player
 * sends troops from their phone (melee and ranged share a stack that refills; full stacks march
 * by themselves), buys special troops for gold, owns one turret slot on the base's tower and
 * upgrades their troops. Gold flows in over time, faster while the own front line stands on the
 * enemy's half, and from kills. The team pools gold for the next age (stone age … future), by a
 * majority vote. A clock escalates the game and ends it with a last stand.
 *
 * This file is the rules and the contract – shared by the server, the TV, the phones and the bots.
 *
 * The lane is measured in art pixels: x in [0, LANE_W], the blue base (team 0) on the left.
 */

// ------------------------------------------------------------------ ages and the lane

export const AGES = ['stone', 'medieval', 'gunpowder', 'modern', 'future'] as const;
export type AgeId = (typeof AGES)[number];
export const LAST_AGE = AGES.length - 1;

/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the TV gets every n-th step */
export const HOST_EVERY = 2;
/** the phones are refreshed at most this often (ms) */
export const PHONE_MS = 250;

export const LANE_W = 640;
/** the front of each base (the tower's lane side): troops spawn here and attack it */
export const BASE_FRONT: readonly [number, number] = [124, LANE_W - 124];
/** team 0 walks right, team 1 left */
export const DIR: readonly [1, -1] = [1, -1];
/** most players per team (one turret slot each) */
export const MAX_TEAM = 4;

// ------------------------------------------------------------------ troops

export const KINDS = ['melee', 'ranged', 'special'] as const;
export type Kind = (typeof KINDS)[number];

export interface UnitDef {
  hp: number;
  /** damage per hit */
  dmg: number;
  /** ms between two hits */
  cd: number;
  /** reach (px between the fronts of the two bodies) */
  range: number;
  /** px per second */
  speed: number;
  /** the bounty when it falls (stone age; × BOUNTY_AGE per age) */
  value: number;
  /** body width (spacing in the queue) */
  w: number;
  /** damage multiplier against bases and turrets */
  siege: number;
  /** damage multiplier against troops */
  vsTroops: number;
}

export const UNIT: Record<Kind, UnitDef> = {
  melee: {
    hp: 100,
    dmg: 26,
    cd: 900,
    range: 3,
    speed: 18,
    value: 15,
    w: 14,
    siege: 0.5,
    vsTroops: 1,
  },
  ranged: {
    hp: 60,
    dmg: 15,
    cd: 1100,
    range: 70,
    speed: 18,
    value: 20,
    w: 14,
    siege: 0.5,
    vsTroops: 1,
  },
  special: {
    hp: 340,
    dmg: 40,
    cd: 1500,
    range: 4,
    speed: 11,
    value: 60,
    w: 30,
    siege: 3,
    vsTroops: 0.6,
  },
};
/** the specials of the gunpowder age and later shoot from afar */
export const SPECIAL_RANGE: readonly number[] = [4, 4, 80, 60, 60];
/** health and damage of troops and turrets per age */
export const AGE_POWER = 1.6;
/** bounties, special and turret prices per age */
export const PRICE_AGE = 1.8;

export const unitHp = (k: Kind, age: number) => UNIT[k].hp * AGE_POWER ** age;
export const unitDmg = (k: Kind, age: number) => UNIT[k].dmg * AGE_POWER ** age;
export const unitRange = (k: Kind, age: number) =>
  k === 'special' ? SPECIAL_RANGE[age] : UNIT[k].range;
export const bounty = (k: Kind, age: number) => Math.round(UNIT[k].value * PRICE_AGE ** age);

/** at most this many troops of a team on the lane: full stacks wait */
export const UNIT_CAP = 24;

/** stacks and their refill (regular troops cost no gold) */
export const STACKS = 3;
export const REFILL_MS = 4000;
/** the special troop: gold and a personal cooldown */
export const SPECIAL_PRICE = 150;
export const SPECIAL_CD = 30_000;
export const specialPrice = (age: number) => Math.round(SPECIAL_PRICE * PRICE_AGE ** age);

/** troop upgrades: levels 1–3 within an age (they reset at an age-up) */
export const UPGRADE_PRICES = [60, 120, 200];
export const UPGRADE_BONUS = 0.15;
export const MAX_UPGRADE = UPGRADE_PRICES.length;
export const upgradePrice = (level: number, age: number) =>
  level >= MAX_UPGRADE ? 0 : Math.round(UPGRADE_PRICES[level] * PRICE_AGE ** age);

/** sent by two players within this time, troops march as a squad (+15 %, three or more: +25 %) */
export const SQUAD_MS = 1500;
export const squadBonus = (commanders: number) =>
  commanders >= 3 ? 0.25 : commanders >= 2 ? 0.15 : 0;

// ------------------------------------------------------------------ turrets

export const TURRET_LEVELS = [
  { dmg: 30, cd: 1000, price: 100 },
  { dmg: 42, cd: 900, price: 180 },
  { dmg: 58, cd: 800, price: 300 },
];
export const TURRET_MAX = TURRET_LEVELS.length;
/** reach of every turret, from the base front (the home quarter of the lane) */
export const TURRET_RANGE = 110;
/** less damage per age the target is ahead of the turret */
export const TURRET_AGE_GAP = 0.4;
/** selling refunds this share of the turret's price */
export const SELL_SHARE = 0.5;

export interface Turret {
  age: number;
  /** 0-based level */
  level: number;
}

export const turretPrice = (t: Turret, discount = 0) =>
  Math.round(TURRET_LEVELS[t.level].price * PRICE_AGE ** t.age * (1 - discount));
export const turretDmg = (t: Turret, targetAge: number) =>
  TURRET_LEVELS[t.level].dmg *
  AGE_POWER ** t.age *
  Math.max(0.1, 1 - TURRET_AGE_GAP * Math.max(0, targetAge - t.age));

/**
 * What "upgrade" turns a turret into: an older turret moves up to the team's age (keeping its
 * level), a turret of the team's age gets the next level; null: nothing left to upgrade.
 */
export function turretNext(t: Turret, teamAge: number): Turret | null {
  if (t.age < teamAge) return { age: teamAge, level: t.level };
  if (t.level + 1 < TURRET_MAX) return { age: t.age, level: t.level + 1 };
  return null;
}
/** upgrading costs the new price minus what selling would give: exactly sell and rebuild */
export const turretUpgradeCost = (t: Turret, next: Turret, discount = 0) =>
  turretPrice(next, discount) - turretSellValue(t, discount);
export const turretSellValue = (t: Turret, discount = 0) =>
  Math.round(turretPrice(t, discount) * SELL_SHARE);

// ------------------------------------------------------------------ bases, gold, ages

export const BASE_HP = 3000;
export const BASE_HP_AGE = 1000;
export const baseMaxHp = (age: number) => BASE_HP + BASE_HP_AGE * age;
/** an age-up heals the base by this share of its (new) maximum */
export const AGEUP_HEAL = 0.25;

/** gold per second per player (stone age; × INCOME_AGE per age) */
export const INCOME = 4;
export const INCOME_AGE = 1.5;
/** income bonus by where the own front line stands: own home, own half, enemy half, enemy home */
export const FRONT_BONUS = [0, 0, 0.3, 0.6];
/** turret kills pay this share of the bounty */
export const TURRET_BOUNTY = 0.5;

/** the age-up: this much per team member, × AGEUP_AGE per age */
export const AGEUP_PRICE = 300;
export const AGEUP_AGE = 2;
export const ageUpPrice = (age: number, members: number) =>
  age >= LAST_AGE ? 0 : Math.round(AGEUP_PRICE * members * AGEUP_AGE ** age);
/** a player holds at most this many shares of the next age-up */
export const WALLET_CAP = 1.5;
export const walletCap = (age: number) =>
  Math.round(
    WALLET_CAP * AGEUP_PRICE * AGEUP_AGE ** Math.min(age, LAST_AGE - 1) * (age >= LAST_AGE ? 2 : 1),
  );
export const START_GOLD = 100;
/** the vote on an age-up */
export const VOTE_MS = 10_000;
/** a rejected request: the same player can ask again after this */
export const REJECT_CD = 20_000;

/**
 * Who pays how much of an age-up: equal shares; whoever can't pay their share pays all they
 * have, and the rest comes from the others in proportion to what they have left.
 * Returns null when the team can't afford it.
 */
export function ageUpShares(gold: number[], price: number): number[] | null {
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

// ------------------------------------------------------------------ roles

export const ROLES = ['vanguard', 'marksman', 'engineer', 'quartermaster'] as const;
export type Role = (typeof ROLES)[number];
/** vanguard: melee health; marksman: ranged reach; engineer: turret prices; quartermaster: income */
export const VANGUARD_HP = 0.2;
export const MARKSMAN_RANGE = 0.25;
export const ENGINEER_DISCOUNT = 0.25;
export const QUARTERMASTER_INCOME = 0.15;

// ------------------------------------------------------------------ the clock

export const LENGTHS = ['short', 'normal', 'long'] as const;
export type Length = (typeof LENGTHS)[number];
export const LENGTH_FACTOR: Record<Length, number> = { short: 0.6, normal: 1, long: 1.4 };
/** escalation steps (minutes into the battle, × the length factor) */
export const ESCALATION_MIN = [4, 8, 12];
/** per escalation level 0–3: stacks, refill factor, income factor */
export const ESCALATION = [
  { stacks: 3, refill: 1, income: 1 },
  { stacks: 4, refill: 0.9, income: 1 },
  { stacks: 5, refill: 0.8, income: 1.25 },
  { stacks: 5, refill: 0.8, income: 1.25 },
];
/** level 3, the last stand: turrets fall silent, troops hit bases this much harder */
export const LAST_STAND_SIEGE = 2;
/** the last stand lasts at most this long: then the base with more health (share) wins, on a
 * tie the team whose front line stands further forward */
export const LAST_STAND_MS = 180_000;

export const PINGS = ['push', 'hold', 'save'] as const;
export type Ping = (typeof PINGS)[number];
export const PING_CD = 3000;

// ------------------------------------------------------------------ the wire

/** [id, team, kind index, age, x×10, health 0…100, flags] */
export type UnitRow = [number, number, number, number, number, number, number];
export const U_FIGHT = 1;
export const U_SQUAD = 2;
export const U_HURT = 4;

/** a shot or swing since the last tick: [team, from x, to x, what (kind index, 3 = turret), age] */
export type ShotRow = [number, number, number, number, number];
export const SHOT_TURRET = 3;

export interface EpochenTick {
  u: UnitRow[];
  /** health of the two bases */
  b: [number, number];
  s: ShotRow[];
}

/** a player (human or AI) on a team: one turret slot each, top to bottom */
export interface Commander {
  /** a pid, or `ai:<team>:<slot>` for a bot the game added */
  id: string;
  ai: boolean;
  name: string;
  slot: number;
  role: Role | null;
  turret: Turret | null;
  upgrade: number;
  score: number;
}

export interface TeamInfo {
  id: number;
  name: string;
  /** the lobby's team colour */
  color: string;
  age: number;
  hp: number;
  maxHp: number;
  commanders: Commander[];
  /** gold of the whole team (for the age-up bar) */
  gold: number;
  ageUpPrice: number;
}

export interface Vote {
  team: number;
  by: string;
  /** the name of who asked */
  byName: string;
  endsAt: number;
  /** commander id → yes / no (missing: not yet, counts as yes) */
  votes: Record<string, boolean>;
}

export interface EpochenSettings {
  length: Length;
  roles: boolean;
}

/** how long the players have to pick a role (the phase ends early once every human has one) */
export const ROLES_MS = 15_000;

export type EpochenHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      length: Length;
      roles: boolean;
      teams: TeamInfo[];
    }
  /** the roles are picked: the teams with their roles filling in, the countdown */
  | { screen: 'roles'; key: string; endsAt: number; teams: TeamInfo[] }
  | {
      screen: 'play';
      key: string;
      teams: TeamInfo[];
      /** escalation level 0–3 */
      level: number;
      /** when the battle started and when the next escalation comes (null: none) */
      startedAt: number;
      nextAt: number | null;
      votes: Vote[];
      winner: number | null;
    };

export interface Me {
  id: string;
  team: number;
  slot: number;
  role: Role | null;
  gold: number;
  cap: number;
  stacks: number;
  maxStacks: number;
  /** the next stack (or auto-sent troop) is due */
  refillAt: number;
  refillMs: number;
  last: 'melee' | 'ranged';
  specialAt: number;
  specialPrice: number;
  turret: Turret | null;
  /** price to buy (no turret) or upgrade; null: nothing to do */
  turretCost: number | null;
  turretSell: number;
  upgrade: number;
  upgradeCost: number | null;
  age: number;
  teamGold: number;
  ageUpPrice: number;
  /** may ask for an age-up now */
  canAsk: boolean;
  askAgainAt: number;
  vote: Vote | null;
}

/** A role taken on my team, and by whom. */
export interface TakenRole {
  role: Role;
  pid: string;
}

export type EpochenPlayerView =
  /** the rules (key 'watch': a player beyond four per team, who only watches) */
  | { screen: 'intro'; key: string; team: number }
  /** pick a role: tap a free one (another free one switches); my own is `role` */
  | {
      screen: 'roles';
      key: string;
      endsAt: number;
      team: number;
      color: string;
      teamName: string;
      role: Role | null;
      taken: TakenRole[];
    }
  | { screen: 'play'; key: string; me: Me; color: string; winner: number | null; level: number };

export type EpochenMsg =
  | { a: 'send'; kind: 'melee' | 'ranged' }
  | { a: 'special' }
  | { a: 'turret'; op: 'buy' | 'upgrade' | 'sell' }
  | { a: 'upgrade' }
  | { a: 'ageup' }
  | { a: 'vote'; yes: boolean }
  | { a: 'ping'; p: Ping }
  | { a: 'role'; role: Role };

export type EpochenHostEvent =
  | ({ e: 'tick' } & EpochenTick)
  | { e: 'ping'; id: string; team: number; p: Ping }
  | { e: 'ageup'; team: number; age: number }
  | { e: 'rejected'; team: number }
  | { e: 'squad'; team: number; n: number }
  | { e: 'kill'; team: number; x: number; gold: number }
  | { e: 'escalate'; level: number };

export type EpochenPlayerEvent =
  { e: 'ping'; id: string; p: Ping } | { e: 'ageup'; age: number } | { e: 'denied' };

export type EpochenTypes = {
  host: EpochenHostView;
  player: EpochenPlayerView;
  hostEvent: EpochenHostEvent;
  playerEvent: EpochenPlayerEvent;
  playerMsg: EpochenMsg;
};

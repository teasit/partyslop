/**
 * Panzerschlacht (game id `tanks`): artillery on a destructible battlefield. Every turn all tanks
 * aim at the same time on the phones (angle, power, weapon – or a target for the strikes from
 * above – and a little driving); then every shot flies at once on the TV, through wind, and blows
 * craters into the ground – or, in the `turns` mode, one tank after the other aims and fires while
 * the others watch. Last tank (or team) standing wins the round. This file is the contract –
 * shared by the server, the TV, the phones and the bots; the ground, the maps and how tanks stand
 * on it are in tanks-world.ts.
 *
 * Coordinates are pixels of the battlefield: x to the right (0 … w), y DOWN (0 … h).
 */
import type { TeamRef } from '../protocol.ts';
import {
  rotUp,
  solidAt,
  cellAt,
  FLUID,
  TANK_CY,
  type Size,
  type Theme,
  type World,
  type WorldView,
} from './tanks-world.ts';

export * from './tanks-world.ts';

// ------------------------------------------------------------------ constants

/** gravity in px/s² */
export const GRAVITY = 200;
/** launch speed at power 100, px/s */
export const MAX_SPEED = 420;
/** horizontal acceleration per point of wind (wind is −10 … 10) */
export const WIND_ACC = 4.5;
/** simulation step */
export const SIM_DT = 1 / 60;
/** the wire carries every n-th simulation step of a shot (30 frames per second) */
export const FRAME_EVERY = 2;
export const FRAME_MS = 1000 * SIM_DT * FRAME_EVERY;
/** a volley never lasts longer than this */
export const MAX_VOLLEY_MS = 14_000;

/**
 * where the barrel turns: on the front of the hull (the side the barrel points to, see gunSide),
 * PIVOT_X beside and PIVOT_Y above the tank's foot point (turned with the tank); the player sits
 * behind it
 */
export const PIVOT_X = 7;
export const PIVOT_Y = 12;
export const BARREL = 12;
/** the default armour (the setting "Panzerung") */
export const MAX_HP = 100;
/** px the plain tank may drive per turn, and how fast (px/s) */
export const FUEL = 60;
export const DRIVE_SPEED = 32;

/** what a player drives, chosen on the phone before every round */
export const VEHICLES = ['tank', 'jeep', 'halftrack', 'heavy'] as const;
export type Vehicle = (typeof VEHICLES)[number];
export interface VehicleDef {
  /** armour, as a share of the setting "Panzerung" */
  hp: number;
  /** px it may drive per turn, px/s */
  fuel: number;
  speed: number;
  /** so many more of every special it starts with */
  ammo: number;
}
/** All of them are hit, drive and shoot alike (one hit box, one gun): only these numbers differ. */
export const VEHICLE: Record<Vehicle, VehicleDef> = {
  tank: { hp: 1, fuel: FUEL, speed: DRIVE_SPEED, ammo: 0 },
  jeep: { hp: 0.9, fuel: 150, speed: 60, ammo: 0 },
  halftrack: { hp: 0.9, fuel: 60, speed: DRIVE_SPEED, ammo: 1 },
  heavy: { hp: 1.15, fuel: 24, speed: 20, ammo: 0 },
};

/** points: per damage point dealt, per kill, for the round winners */
export const PTS_KILL = 50;
export const PTS_WIN = 100;

// ------------------------------------------------------------------ weapons

export const SPECIALS = [
  'triple',
  'bouncer',
  'cluster',
  'roller',
  'dirt',
  'hook',
  'teleport',
  'airstrike',
  'sunEye',
  'fatman',
] as const;
export const WEAPONS = ['shell', ...SPECIALS] as const;
export type WeaponId = (typeof WEAPONS)[number];
export type Special = (typeof SPECIALS)[number];
/**
 * what flies or goes off: the weapons, the bomblets of the cluster, the bunker buster of the air strike,
 * a thing on the battlefield that goes off (`blast`, its size: BOOMS)
 */
export type ProjKind = WeaponId | 'bomblet' | 'bunker' | 'blast';

/** aimed at a spot on the map (no angle, no power) */
export const TARGETED: readonly WeaponId[] = ['teleport', 'airstrike', 'sunEye', 'fatman'];
/** dropped by a plane that flies in from the left or the right */
export const BOMBERS: readonly WeaponId[] = ['airstrike', 'fatman'];
export const isTargeted = (w: WeaponId) => TARGETED.includes(w);

/**
 * The aids: they hurt nobody. With the setting `aids` a tank may use one per turn while it aims:
 * it works at once, before the shots fly, and the tank still has its shot.
 */
export const AIDS: readonly WeaponId[] = ['dirt', 'hook', 'teleport'];
export const isAid = (w: WeaponId) => AIDS.includes(w);
/** a tank's aid in this turn: still there, on its way (the tank waits for it), used */
export type AidState = 'ready' | 'flying' | 'used';

/** what everybody starts with, and what crates hold (the settings' defaults) */
export const START_WEAPONS: readonly Special[] = [
  'triple',
  'bouncer',
  'cluster',
  'roller',
  'dirt',
  'hook',
  'teleport',
  'airstrike',
];
export const CRATE_WEAPONS: readonly Special[] = [...SPECIALS];

export interface WeaponDef {
  /** blast radius (dirt: the size of the clod) */
  r: number;
  /** damage at the centre (falls off to ~40 % at the edge) */
  dmg: number;
  /** how many each tank gets per round (−1: endless) */
  count: number;
}

export const WEAPON: Record<ProjKind, WeaponDef> = {
  shell: { r: 20, dmg: 34, count: -1 },
  /** three shells fanned out by TRIPLE_SPREAD degrees */
  triple: { r: 15, dmg: 18, count: 2 },
  /** bounces BOUNCES times before it goes off */
  bouncer: { r: 20, dmg: 30, count: 2 },
  /** splits into CLUSTER bomblets at the top of its arc */
  cluster: { r: 10, dmg: 0, count: 1 },
  bomblet: { r: 13, dmg: 15, count: 0 },
  /** rolls along the ground until it hits a slope, a tank or runs out of time */
  roller: { r: 20, dmg: 32, count: 2 },
  /** a clod of earth: builds a hill, no damage */
  dirt: { r: 30, dmg: 0, count: 2 },
  /** a rope with a hook: pulls the own tank to where it sticks */
  hook: { r: 0, dmg: 0, count: 2 },
  /** the own tank to the marked spot (instead of a shot) */
  teleport: { r: 0, dmg: 0, count: 1 },
  /** a flying-wing bomber drops a bunker buster on the marked spot */
  airstrike: { r: 22, dmg: 40, count: 1 },
  bunker: { r: 22, dmg: 30, count: 0 },
  /** Sonnenauge: a laser from the sky, exactly on the mark (not through the ground) */
  sunEye: { r: 14, dmg: 45, count: 1 },
  /** the heavy bomber's huge bomb */
  fatman: { r: 60, dmg: 75, count: 1 },
  blast: { r: 30, dmg: 34, count: 0 },
};

export const TRIPLE_SPREAD = 5;
export const BOUNCES = 3;
export const CLUSTER = 5;
export const ROLL_SPEED = 90;
export const ROLL_MS = 3000;
/** the bunker buster drills this deep before it goes off; its crater is tall */
export const BUNKER_PEN = 36;
export const BUNKER_RX = 10;
/** the bombers: height and speed */
export const PLANE_Y = 16;
export const PLANE_V = 150;
/** the air strike drops this many bunker busters, BOMB_GAP px apart (the middle one on the mark) */
export const BOMBS = 3;
export const BOMB_GAP = 26;
/** Sonnenauge: the three thin lasers close in for this long, then it strikes */
export const BEAM_MS = 1500;
/** teleport: gone at the start, there again after this */
export const TELE_MS = 800;
/** the hook pulls this fast (px/s) */
export const PULL_SPEED = 200;

/** gifts in a supply crate */
export type Gift = Special | 'repair';
export const REPAIR_HP = 30;
/** a crate is picked up by an explosion this close */
export const CRATE_R = 8;

export type Drops = 'none' | 'rare' | 'normal' | 'lots';
export const DROPS: readonly Drops[] = ['none', 'rare', 'normal', 'lots'];
/** a crate every `every` turns, at most `max` lying around */
export const DROP_RATE: Record<Drops, { every: number; max: number }> = {
  none: { every: 0, max: 0 },
  rare: { every: 4, max: 1 },
  normal: { every: 2, max: 2 },
  lots: { every: 1, max: 4 },
};

/** The ammo of a fresh tank: endless shells and the specials it starts with (`more` of each). */
export function startAmmo(specials: readonly Special[], more = 0): Record<WeaponId, number> {
  const a = { shell: -1 } as Record<WeaponId, number>;
  for (const k of SPECIALS) a[k] = specials.includes(k) ? WEAPON[k].count + more : 0;
  return a;
}

/** Damage of an explosion at distance d from a tank's centre (0 outside). */
export function damageAt(def: WeaponDef, d: number): number {
  const reach = def.r + TANK_R_HALF;
  if (d >= reach || def.dmg <= 0) return 0;
  return Math.max(1, Math.round(def.dmg * (1 - 0.6 * (d / reach))));
}
const TANK_R_HALF = 6.5;

// ------------------------------------------------------------------ aiming

/** angle in degrees: 0 = right, 90 = up, 180 = left (in space: relative to the tank's planet) */
export const MIN_ANGLE = 0;
export const MAX_ANGLE = 180;

/** Which way the tank faces for an angle: the gun is on the front (1 = right, −1 = left). */
export const gunSide = (angle: number) => (angle > 90 ? -1 : 1);

/** in space the angle is measured from the tank's own "up" (it may stand on any side of a planet) */
export const worldAngle = (angle: number, rot: number, radial: boolean) =>
  radial ? angle - rot : angle;

/** Where the barrel of a tank (foot point, rotation) turns (`side`: gunSide of the aimed angle). */
export function pivot(x: number, y: number, rot: number, side: number): [number, number] {
  const [ux, uy] = rotUp(rot);
  return [x + ux * PIVOT_Y - uy * side * PIVOT_X, y + uy * PIVOT_Y + ux * side * PIVOT_X];
}

/** the middle of a tank's hit box */
export function tankCenter(x: number, y: number, rot: number): [number, number] {
  const [ux, uy] = rotUp(rot);
  return [x + ux * TANK_CY, y + uy * TANK_CY];
}

/** a crate (its foot point) this close to a tank's middle is driven over: the tank picks it up */
export const PICKUP_R = 16;

/** Does the tank (foot point, rotation) stand on – or drive over – the crate at (cx, cy)? */
export function touchesCrate(
  t: { x: number; y: number; rot: number },
  cx: number,
  cy: number,
): boolean {
  const [x, y] = tankCenter(t.x, t.y, t.rot);
  return Math.hypot(cx - x, cy - 4 - y) <= PICKUP_R;
}

/** The tip of the barrel. */
export function muzzle(
  x: number,
  y: number,
  rot: number,
  angle: number,
  radial: boolean,
  side = gunSide(angle),
): [number, number] {
  const a = (worldAngle(angle, rot, radial) * Math.PI) / 180;
  const [px, py] = pivot(x, y, rot, side);
  return [px + Math.cos(a) * BARREL, py - Math.sin(a) * BARREL];
}

/** Launch velocity for a world angle (degrees) and power (0 … 100). */
export function launch(angle: number, power: number): [number, number] {
  const a = (angle * Math.PI) / 180;
  const v = (Math.max(0, Math.min(100, power)) / 100) * MAX_SPEED;
  return [Math.cos(a) * v, -Math.sin(a) * v];
}

/** A shot from a tank: where it leaves the barrel and how fast. */
export function shotFrom(
  t: { x: number; y: number; rot: number },
  angle: number,
  power: number,
  radial: boolean,
  side = gunSide(angle),
): { x: number; y: number; vx: number; vy: number } {
  const [x, y] = muzzle(t.x, t.y, t.rot, angle, radial, side);
  const [vx, vy] = launch(worldAngle(angle, t.rot, radial), power);
  return { x, y, vx, vy };
}

/** the aiming arrow of the phone at full power, as a share of the field's width */
export const ARROW = 0.26;

/** Where the aiming arrow starts: over the middle of the tank (it doesn't jump with the gun's side). */
export function arrowFrom(t: { x: number; y: number; rot: number }): [number, number] {
  const [ux, uy] = rotUp(t.rot);
  return [t.x + ux * PIVOT_Y, t.y + uy * PIVOT_Y];
}

/** The tip of the aiming arrow from its start: its direction is the shot's, length 1 = power 100. */
export function arrowTip(
  angle: number,
  power: number,
  rot: number,
  radial: boolean,
): [number, number] {
  const a = (worldAngle(angle, rot, radial) * Math.PI) / 180;
  return [(Math.cos(a) * power) / 100, (-Math.sin(a) * power) / 100];
}

/**
 * The aim for an arrow pulled to (x, y) (as in arrowTip), and where its tip ends up: never below the
 * tank's horizon (in space: its own, on whatever side of the planet) and never longer than full power.
 */
export function arrowAim(x: number, y: number, rot: number, radial: boolean) {
  const [ux, uy] = radial ? rotUp(rot) : [0, -1];
  let along = -x * uy + y * ux,
    up = Math.max(0, x * ux + y * uy);
  const d = Math.hypot(along, up);
  if (d > 1) {
    along /= d;
    up /= d;
  }
  return {
    angle: d ? clampAngle((Math.atan2(up, along) * 180) / Math.PI) : 90,
    power: clampPower(Math.hypot(along, up) * 100),
    tip: [-along * uy + up * ux, along * ux + up * uy] as [number, number],
  };
}

/**
 * The flight of a plain shell: points every FRAME_MS until it hits the ground (or a fluid),
 * leaves the field or `maxMs` is over. `world` null: no ground (the phone's aiming guide). Tanks
 * are ignored.
 */
export function flight(
  world: World | null,
  w: number,
  h: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  wind: number,
  maxMs = MAX_VOLLEY_MS,
): { pts: [number, number][]; end: [number, number]; hit: boolean } {
  const pts: [number, number][] = [[x, y]];
  const steps = Math.ceil(maxMs / 1000 / SIM_DT);
  for (let i = 1; i <= steps; i++) {
    vx += wind * WIND_ACC * SIM_DT;
    vy += GRAVITY * SIM_DT;
    // in small steps: thin walls stop it too
    const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) * SIM_DT));
    for (let j = 0; j < n; j++) {
      x += (vx * SIM_DT) / n;
      y += (vy * SIM_DT) / n;
      if ((x < 0 && vx <= 0) || (x >= w && vx >= 0) || y >= h)
        return { pts, end: [x, y], hit: false };
      if (world && (solidAt(world, x, y) || cellAt(world, x, y) === FLUID)) {
        pts.push([x, y]);
        return { pts, end: [x, y], hit: true };
      }
    }
    if (i % FRAME_EVERY === 0) pts.push([x, y]);
  }
  return { pts, end: [x, y], hit: false };
}

/**
 * A bomber's run: it flies in at PLANE_Y from the left (dir 1) or the right (−1) and lets the
 * bomb go so that it falls (with the plane's speed, without wind) exactly onto (tx, ty).
 */
export function bomberRun(
  tx: number,
  ty: number,
  dir: number,
  w: number,
): { x0: number; x1: number; drop: number; dropX: number; dur: number } {
  // the fall, step by step like the simulation (the bomb leaves the plane at PLANE_Y + 3)
  let y = PLANE_Y + 3,
    vy = 0,
    t = 0;
  while (y < ty && t < 20) {
    vy += GRAVITY * SIM_DT;
    const ny = y + vy * SIM_DT;
    if (ny >= ty) {
      t += (SIM_DT * (ty - y)) / (ny - y);
      break;
    }
    y = ny;
    t += SIM_DT;
  }
  const dropX = tx - dir * PLANE_V * t;
  const x0 =
    dir > 0 ? Math.min(-30, dropX - PLANE_V * 0.4) : Math.max(w + 30, dropX + PLANE_V * 0.4);
  const x1 = dir > 0 ? Math.max(w + 40, dropX + 40) : Math.min(-40, dropX - 40);
  return {
    x0,
    x1,
    drop: (Math.abs(dropX - x0) / PLANE_V) * 1000,
    dropX,
    dur: (Math.abs(x1 - x0) / PLANE_V) * 1000,
  };
}

export const clampAngle = (a: number) => Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, Math.round(a)));
export const clampPower = (p: number) => Math.max(5, Math.min(100, Math.round(p)));

// ------------------------------------------------------------------ the wire

/** One shot of a volley: a projectile's path, x×10 and y×10 pairs, one pair per FRAME_MS from t0. */
export interface Shot {
  id: number;
  pid: string;
  w: ProjKind;
  /** ms after the start of the volley */
  t0: number;
  pts: number[];
}

export type VolleyEvent =
  | {
      t: number;
      e: 'boom';
      shot: number;
      pid: string;
      w: ProjKind;
      x: number;
      y: number;
      r: number;
      /** a tall crater (the bunker buster): its half height */
      ry?: number;
      dirt?: boolean;
      /** a thing went off (its index): nothing is left of it */
      thing?: number;
    }
  | { t: number; e: 'bounce'; x: number; y: number }
  | { t: number; e: 'hit'; pid: string; by: string; dmg: number; hp: number; direct: boolean }
  /** destroyed – by a hit, sunk in the fluid or fallen out of the field */
  | { t: number; e: 'die'; pid: string; by: string; how?: 'sink' | 'fall' }
  | { t: number; e: 'crate'; id: number; pid: string; gift: Gift }
  | { t: number; e: 'split'; x: number; y: number }
  /** a tank settles somewhere else (fell into a crater, was pulled, teleported) */
  | { t: number; e: 'move'; pid: string; x: number; y: number; rot: number }
  /** a bomber flies over (x0 → x1 at PLANE_Y) and drops its bomb at `drop` ms */
  | {
      t: number;
      e: 'plane';
      pid: string;
      kind: 'airstrike' | 'fatman';
      x0: number;
      x1: number;
      drop: number;
      dur: number;
    }
  /** Sonnenauge: three lasers close in on (x, y), the beam strikes after BEAM_MS */
  | { t: number; e: 'beam'; pid: string; x: number; y: number }
  /** teleport: gone from (x0, y0), there again after TELE_MS (then a 'move') */
  | { t: number; e: 'tele'; pid: string; x0: number; y0: number; x: number; y: number }
  /** the hook sticks at (hx, hy) and pulls the tank along `pts` (x×10, y×10 per FRAME_MS) */
  | { t: number; e: 'pull'; pid: string; hx: number; hy: number; pts: number[] };

export interface Volley {
  /** changes with every volley */
  id: number;
  /** ms until the last shot is done */
  dur: number;
  shots: Shot[];
  events: VolleyEvent[];
}

export interface TankInfo {
  pid: string;
  x: number;
  y: number;
  /** the sprite's rotation (degrees, clockwise) */
  rot: number;
  v: Vehicle;
  hp: number;
  /** its armour at the start of the round */
  maxHp: number;
  alive: boolean;
  angle: number;
  power: number;
  weapon: WeaponId;
  /** locked in for this turn */
  ready: boolean;
  /** team id (null: free for all) */
  team: number | null;
}

export interface CrateInfo {
  id: number;
  x: number;
  y: number;
}

/** during aiming, ~10 per second: [x×10, y×10, rot, angle, flags] per tank in the view's order */
export type AimRow = [number, number, number, number, number];
export const A_READY = 1;
export const A_DRIVING = 2;
/** moved by an aid that is in the air: the replay says where it is, not this row */
export const A_HELD = 4;

export type Wind = 'off' | 'calm' | 'normal' | 'storm';
/** together: everybody aims at once, all shots fly together; turns: one tank after the other */
export type Mode = 'together' | 'turns';
export const MODES: readonly Mode[] = ['together', 'turns'];
export const WIND_MAX: Record<Wind, number> = { off: 0, calm: 4, normal: 8, storm: 10 };

/** how much stands around on the battlefield (furnish in tanks-things.ts) */
export type Cover = 'none' | 'few' | 'normal' | 'lots';
export const COVERS: readonly Cover[] = ['none', 'few', 'normal', 'lots'];

export type MapChoice = Theme | 'random';
export type SizeChoice = Size | 'auto';

export interface TanksSettings {
  rounds: number;
  mode: Mode;
  /** seconds to aim per turn (turns: per shot) */
  aimTime: number;
  /** turns per round (turns: every tank had its shot); then the healthiest wins */
  maxTurns: number;
  wind: Wind;
  /** the map: a theme, or a different one every round */
  map: MapChoice;
  size: SizeChoice;
  /** armour of a tank at the start of a round (the other vehicles: VEHICLE) */
  hp: number;
  /** everybody chooses a vehicle; off: tanks for all */
  vehicles: boolean;
  /** off: tanks (and shots) can fall out of the bottom of the field */
  bedrock: boolean;
  /** how much stands around: sandbags, vehicles, ruins … */
  cover: Cover;
  drops: Drops;
  /** teleporter, hook and dirt work at once while aiming, one per turn (AIDS); off: with the shots */
  aids: boolean;
  /** what everybody starts with, and what the crates can hold */
  weapons: Special[];
  crateWeapons: Special[];
}

export interface TeamInfo extends TeamRef {
  members: string[];
  score: number;
}

export interface RoundResult {
  pid: string;
  /** 1 = won the round */
  place: number;
  dmg: number;
  kills: number;
  pts: number;
  alive: boolean;
}

export type Phase = 'aim' | 'fire' | 'over';

export type TanksHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      rounds: number;
      weapons: Special[];
      crates: boolean;
      /** things stand around: cover, and fuel that blows up */
      cover: boolean;
      /** everybody chooses a vehicle on the phone */
      vehicles: boolean;
      /** the aids work at once (setting) */
      aids: boolean;
      teams: boolean;
      wind: Wind;
      mode: Mode;
      map: MapChoice;
    }
  | {
      screen: 'play';
      key: string;
      round: number;
      rounds: number;
      turn: number;
      maxTurns: number;
      phase: Phase;
      /** aim: the end of the aiming time */
      endsAt: number;
      /** turns mode: the tank whose shot it is (null: everybody aims at once) */
      active: string | null;
      wind: number;
      /** the battlefield at the start of this phase */
      world: WorldView;
      tanks: TankInfo[];
      crates: CrateInfo[];
      /** fire: the shots, started at fireAt (server time); aim: aids in the air (AIDS) */
      volley: Volley | null;
      fireAt: number;
      /** over: who won the round (several: a team or a draw; empty: nobody) */
      winners: string[];
      scores: Record<string, number>;
      teams: TeamInfo[];
    }
  | {
      screen: 'break';
      key: string;
      round: number;
      rounds: number;
      endsAt: number;
      results: RoundResult[];
      totals: Record<string, number>;
      next: 'round' | 'end';
      teams: TeamInfo[];
    };

export type TanksPlayerView =
  /** `vehicle`: mine for the next round, to be changed here (null: nothing to choose) */
  | { screen: 'intro'; key: string; mode: Mode; vehicle: Vehicle | null }
  | {
      screen: 'play';
      key: string;
      me: string;
      round: number;
      rounds: number;
      turn: number;
      maxTurns: number;
      phase: Phase;
      endsAt: number;
      /** turns mode: the tank whose shot it is (null: everybody aims at once) */
      active: string | null;
      wind: number;
      world: WorldView;
      tanks: TankInfo[];
      crates: CrateInfo[];
      ammo: Record<WeaponId, number>;
      fuel: number;
      team: TeamRef | null;
      winners: string[];
      /** my aid in this turn (null: the setting is off, they go with the shots) */
      aid: AidState | null;
      /** fire: the shots, aim: aids in the air, started at fireAt (server time) – replayed as on the TV */
      volley: Volley | null;
      fireAt: number;
    }
  | {
      screen: 'break';
      key: string;
      place: number;
      pts: number;
      dmg: number;
      kills: number;
      total: number;
      rank: number;
      next: 'round' | 'end';
      vehicle: Vehicle | null;
    };

export type TanksMsg =
  /** in the intro and between the rounds: what I drive next */
  | { a: 'vehicle'; v: Vehicle }
  | { a: 'aim'; angle: number; power: number }
  | { a: 'drive'; dir: number }
  | { a: 'weapon'; w: WeaponId }
  /** the spot for a strike from above (and the bomber's direction: 1 from the left) */
  | { a: 'target'; x: number; y: number; dir: number }
  | { a: 'fire' };

export type TanksHostEvent =
  | { e: 'aim'; t: AimRow[] }
  /** a tank locked in its shot */
  | { e: 'ready'; pid: string }
  /** a tank drove over a crate while aiming: it's open, the gift is theirs */
  | { e: 'crate'; id: number; pid: string; gift: Gift };

export type TanksPlayerEvent =
  | { e: 'aim'; t: AimRow[] }
  /** somebody drove over a crate while aiming (the gift is the driver's) */
  | { e: 'crate'; id: number; pid: string; gift: Gift }
  /** after the volley: what my shot did and what I got */
  | {
      e: 'result';
      dealt: number;
      taken: number;
      kills: string[];
      died: boolean;
      by: string | null;
      gifts: Gift[];
    };

export type TanksTypes = {
  host: TanksHostView;
  player: TanksPlayerView;
  hostEvent: TanksHostEvent;
  playerEvent: TanksPlayerEvent;
  playerMsg: TanksMsg;
};

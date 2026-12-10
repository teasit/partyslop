/**
 * The world of Zombie Überleben: the whole simulation – survivors (movement, hunger, thirst,
 * health, inventory, weapons, building, crafting, going down and being revived), zombies (a flow
 * field towards the survivors, smashing barricades, biting), loot and the tiles. Plain state +
 * `step(dt, now) → WorldEvent[]`: no timers, no I/O (the game in index.ts runs the clock).
 */
import {
  buildWorld, buildable, itemIndex, lootCount, packAngle, pickWeighted, rng, solid, stopsShots,
  ALERT_MS, BARRICADE, BARRICADE_HP, BTN_ATTACK, BTN_USE, DEADZONE, DIFFICULTY, DOWN_MS, DROP_LOCK_MS, FLOOR, GRASS, INV_SLOTS, ITEM_DEFS, LOOT,
  MAX_STAT, MAX_ZOMBIES, P_ALIVE, P_DEAD, P_DOWN, P_HURT, P_MOVING, P_REVIVING, P_SWING, PICKUP_RANGE, PLAYER_R, PLAYER_SPEED, RECIPES, REVIVE_MS,
  REVIVE_RANGE, SHOT_NOISE, STUMP, TREE, TREE_HITS, WATER, WEAPONS, Z_ATTACK, Z_CHASE, Z_HURT, Z_MOVING, ZOMBIE_DEFS, ZOMBIES,
  type Difficulty, type InvSlot, type ItemKind, type LootRow, type LootTable, type PlayerRow, type RecipeId, type SurvivorStats, type WeaponKind,
  type WorldMap, type WorldTick, type ZombieKind, type ZombieRow,
} from '../../../shared/games/zombie.ts';

export type WorldEvent =
  | { e: 'shot'; pid: string; x: number; y: number; to: [number, number][] }
  | { e: 'swing'; pid: string }
  | { e: 'hit'; x: number; y: number; kind: ZombieKind }
  | { e: 'zdie'; x: number; y: number; kind: ZombieKind; by: string | null }
  | { e: 'hurt'; pid: string; dmg: number }
  | { e: 'down'; pid: string }
  | { e: 'revived'; pid: string; by: string }
  | { e: 'dead'; pid: string }
  | { e: 'respawn'; pid: string }
  | { e: 'pickup'; pid: string; kind: ItemKind; n: number; x: number; y: number }
  | { e: 'full'; pid: string }
  | { e: 'noAmmo'; pid: string }
  | { e: 'chop'; pid: string; x: number; y: number; felled: boolean }
  | { e: 'build'; pid: string; x: number; y: number }
  | { e: 'smash'; x: number; y: number; broken: boolean }
  | { e: 'eat'; pid: string; kind: ItemKind }
  | { e: 'craft'; pid: string; kind: ItemKind }
  | { e: 'cant'; pid: string }
  | { e: 'low'; pid: string; what: 'food' | 'water' | 'hp' }
  /** the inventory, the hand or what "use" does changed: the phone needs a new view */
  | { e: 'inv'; pid: string };

export interface Survivor {
  pid: string;
  x: number;
  y: number;
  /** facing (radians, 0 = right, π/2 = down) */
  ang: number;
  sx: number;
  sy: number;
  btn: number;
  /** a button press since the last step (shorter than a tick still counts) */
  pressA: boolean;
  pressB: boolean;
  hp: number;
  food: number;
  water: number;
  inv: InvSlot[];
  hand: number;
  state: 'alive' | 'down' | 'dead';
  downUntil: number;
  readyAt: number;
  hurtUntil: number;
  swingUntil: number;
  /** the downed teammate this survivor is reviving, and for how long already */
  reviving: string | null;
  reviveMs: number;
  moving: boolean;
  use: 'revive' | 'drink' | null;
  low: { food: boolean; water: boolean; hp: boolean };
  /** rate limits of the "no ammo" and "inventory full" messages */
  noAmmoAt: number;
  fullAt: number;
  stats: SurvivorStats;
}

export interface Zombie {
  id: number;
  kind: ZombieKind;
  x: number;
  y: number;
  hp: number;
  ang: number;
  readyAt: number;
  hurtUntil: number;
  attackUntil: number;
  /** heard a shot: chases from much further away until then */
  alertUntil: number;
  chasing: boolean;
  /** wandering: a direction and until when */
  wx: number;
  wy: number;
  wanderUntil: number;
  moving: boolean;
}

export interface Loot {
  id: number;
  x: number;
  y: number;
  kind: ItemKind;
  n: number;
  /** the loot spot it came from (−1: dropped) */
  spot: number;
  lockPid: string | null;
  lockUntil: number;
}

/** path costs of the flow field: a tile step, and a barricade (zombies rather go around) */
const STEP = 2;
const BARRICADE_COST = 14;
/** the flow field reaches this far (path cost) – further away zombies only wander */
const FIELD_MAX = 2 * 60;
const FIELD_EVERY = 0.35;
const FOOD_SECONDS = 240;
const WATER_SECONDS = 180;
const STARVE_HP = 1.2;
const REGEN_HP = 0.6;
const DRINK = 20;
const REVIVE_HP = 35;
const RESPAWN_STAT = 70;
const ZOMBIE_DROP = 0.12;
const DIRS8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export interface WorldOpts {
  seed: number;
  pids: string[];
  difficulty: Difficulty;
}

export class World {
  seed: number;
  map: WorldMap;
  w: number;
  h: number;
  tiles: Uint8Array;
  /** hits left on trees and barricades (tile index → hp) */
  tileHp = new Map<number, number>();
  /** what lies under a barricade (it comes back when the barricade breaks) */
  under = new Map<number, number>();
  players: Survivor[] = [];
  byPid = new Map<string, Survivor>();
  zombies: Zombie[] = [];
  loot: Loot[] = [];
  nextId = 1;
  r: () => number;
  difficulty: Difficulty;
  night = false;
  /** how many zombies the world should have right now (set by the game) */
  target = 0;
  spawnAcc = 0;
  fieldAcc = FIELD_EVERY;
  field: Int32Array;
  diffHost: [number, number][] = [];
  diffPhone: [number, number][] = [];
  lootVer = 1;
  lootSent = { host: 0, phone: 0 };

  constructor({ seed, pids, difficulty }: WorldOpts) {
    this.seed = seed;
    this.map = buildWorld(seed);
    this.w = this.map.w;
    this.h = this.map.h;
    this.tiles = this.map.tiles.slice();
    this.field = new Int32Array(this.w * this.h).fill(1 << 30);
    this.r = rng(seed ^ 0x5eed);
    this.difficulty = difficulty;
    pids.forEach((pid) => this.addSurvivor(pid));
    this.map.lootSpots.forEach((_, i) => {
      if (this.r() < 0.85) this.rollSpot(i);
    });
  }

  // ------------------------------------------------------------------ setup

  addSurvivor(pid: string): Survivor {
    const [sx, sy] = this.freeSpawn();
    const p: Survivor = {
      pid, x: sx + 0.5, y: sy + 0.5, ang: Math.PI / 2, sx: 0, sy: 0, btn: 0, pressA: false, pressB: false,
      hp: MAX_STAT, food: 85, water: 85, inv: Array(INV_SLOTS).fill(null), hand: -1, state: 'alive', downUntil: 0,
      readyAt: 0, hurtUntil: 0, swingUntil: 0, reviving: null, reviveMs: 0, moving: false, use: null,
      low: { food: false, water: false, hp: false }, noAmmoAt: -Infinity, fullAt: -Infinity,
      stats: { kills: 0, revives: 0, downs: 0, crafted: 0, chopped: 0, nights: 0 },
    };
    p.inv[0] = { kind: 'water', n: 1 };
    p.inv[1] = { kind: 'apple', n: 1 };
    this.players.push(p);
    this.byPid.set(pid, p);
    return p;
  }

  /** A spawn tile nobody stands on (the camp at the crossroads). */
  freeSpawn(): [number, number] {
    for (const s of this.map.spawns) {
      if (solid(this.tile(s[0], s[1]))) continue;
      if (!this.players.some((p) => Math.floor(p.x) === s[0] && Math.floor(p.y) === s[1])) return s;
    }
    return this.map.spawns[0];
  }

  rollSpot(i: number) {
    const s = this.map.lootSpots[i];
    const kind = pickWeighted(LOOT[s.table], this.r);
    this.dropLoot(s.x + 0.5, s.y + 0.5, kind, lootCount(kind, this.r), i);
  }

  dropLoot(x: number, y: number, kind: ItemKind, n: number, spot = -1, lockPid: string | null = null, now = 0): Loot {
    const l: Loot = { id: this.nextId++, x, y, kind, n, spot, lockPid, lockUntil: lockPid ? now + DROP_LOCK_MS : 0 };
    this.loot.push(l);
    this.lootVer++;
    return l;
  }

  /** At dawn: empty loot spots fill up again (some of them). */
  restock(chance = 0.4) {
    const taken = new Set(this.loot.map((l) => l.spot));
    this.map.lootSpots.forEach((_, i) => {
      if (!taken.has(i) && this.r() < chance) this.rollSpot(i);
    });
  }

  // ------------------------------------------------------------------ tiles

  tile(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? TREE : this.tiles[y * this.w + x];
  }

  setTile(i: number, code: number) {
    if (this.tiles[i] === code) return;
    this.tiles[i] = code;
    this.diffHost.push([i, code]);
    this.diffPhone.push([i, code]);
  }

  /** Does a box of half size `r` at (x, y) overlap a solid tile? */
  blocked(x: number, y: number, r: number): boolean {
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), y0 = Math.floor(y - r), y1 = Math.floor(y + r);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid(this.tile(tx, ty))) return true;
    return false;
  }

  /** Moves a box by (dx, dy), axis by axis, stopping at solid tiles. Returns whether it moved at all. */
  move(o: { x: number; y: number }, dx: number, dy: number, r: number): boolean {
    const x0 = o.x, y0 = o.y;
    if (dx) {
      const nx = o.x + dx;
      if (!this.blocked(nx, o.y, r)) o.x = nx;
      else o.x = dx > 0 ? Math.floor(nx + r) - r - 1e-3 : Math.floor(nx - r) + 1 + r + 1e-3;
      if (this.blocked(o.x, o.y, r)) o.x = x0;
    }
    if (dy) {
      const ny = o.y + dy;
      if (!this.blocked(o.x, ny, r)) o.y = ny;
      else o.y = dy > 0 ? Math.floor(ny + r) - r - 1e-3 : Math.floor(ny - r) + 1 + r + 1e-3;
      if (this.blocked(o.x, o.y, r)) o.y = y0;
    }
    return o.x !== x0 || o.y !== y0;
  }

  /** Nothing that stops a bullet between the two points? */
  clearLine(x0: number, y0: number, x1: number, y1: number): boolean {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.ceil(d / 0.2);
    for (let k = 1; k < n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
      if (stopsShots(this.tile(Math.floor(x), Math.floor(y)))) return false;
    }
    return true;
  }

  nearWater(p: Survivor): boolean {
    const x0 = Math.floor(p.x - 0.9), x1 = Math.floor(p.x + 0.9), y0 = Math.floor(p.y - 0.9), y1 = Math.floor(p.y + 0.9);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.tile(x, y) === WATER) return true;
    return false;
  }

  // ------------------------------------------------------------------ input

  pad(pid: string, x: number, y: number, b: number) {
    const p = this.byPid.get(pid);
    if (!p) return;
    p.sx = x;
    p.sy = y;
    if (b & BTN_ATTACK && !(p.btn & BTN_ATTACK)) p.pressA = true;
    if (b & BTN_USE && !(p.btn & BTN_USE)) p.pressB = true;
    p.btn = b;
  }

  /** The phone is gone: stand still. */
  release(pid: string) {
    const p = this.byPid.get(pid);
    if (!p) return;
    p.sx = p.sy = 0;
    p.btn = 0;
  }

  // ------------------------------------------------------------------ inventory

  weaponOf(p: Survivor): WeaponKind {
    const it = p.inv[p.hand];
    return it && ITEM_DEFS[it.kind].cat === 'weapon' ? (it.kind as WeaponKind) : 'fists';
  }

  count(p: Survivor, kind: ItemKind): number {
    return p.inv.reduce((a, s) => a + (s && s.kind === kind ? s.n : 0), 0);
  }

  /** Puts n of a kind into the inventory; returns what didn't fit. */
  give(p: Survivor, kind: ItemKind, n: number): number {
    const max = ITEM_DEFS[kind].stack;
    for (const s of p.inv) {
      if (n <= 0) break;
      if (s && s.kind === kind && s.n < max) {
        const k = Math.min(n, max - s.n);
        s.n += k;
        n -= k;
      }
    }
    for (let i = 0; i < p.inv.length && n > 0; i++) {
      if (p.inv[i]) continue;
      const k = Math.min(n, max);
      p.inv[i] = { kind, n: k };
      n -= k;
    }
    return n;
  }

  /** Takes n of a kind out of the inventory (from the last slots first). False: not enough. */
  take(p: Survivor, kind: ItemKind, n: number): boolean {
    if (this.count(p, kind) < n) return false;
    for (let i = p.inv.length - 1; i >= 0 && n > 0; i--) {
      const s = p.inv[i];
      if (!s || s.kind !== kind) continue;
      const k = Math.min(n, s.n);
      s.n -= k;
      n -= k;
      if (s.n <= 0) this.clearSlot(p, i);
    }
    return true;
  }

  clearSlot(p: Survivor, i: number) {
    p.inv[i] = null;
    if (p.hand === i) p.hand = -1;
  }

  /** A tap on an inventory slot: take a weapon in hand (or put it away), eat, drink, heal, build. */
  useSlot(pid: string, slot: number, now: number): WorldEvent[] {
    const ev: WorldEvent[] = [];
    const p = this.byPid.get(pid);
    const it = p?.inv[slot];
    if (!p || !it || p.state !== 'alive') return ev;
    const def = ITEM_DEFS[it.kind];
    if (def.cat === 'weapon') {
      p.hand = p.hand === slot ? -1 : slot;
      p.readyAt = Math.max(p.readyAt, now + 150);
    } else if (def.cat === 'food' || def.cat === 'med') {
      if (def.hp && p.hp >= MAX_STAT) {
        ev.push({ e: 'cant', pid });
        return ev;
      }
      p.food = Math.min(MAX_STAT, p.food + (def.food || 0));
      p.water = Math.min(MAX_STAT, p.water + (def.water || 0));
      p.hp = Math.min(MAX_STAT, p.hp + (def.hp || 0));
      it.n--;
      if (it.n <= 0) this.clearSlot(p, slot);
      ev.push({ e: 'eat', pid, kind: it.kind });
    } else if (def.cat === 'build') {
      const tx = Math.floor(p.x + Math.cos(p.ang) * 1.0), ty = Math.floor(p.y + Math.sin(p.ang) * 1.0);
      const i = ty * this.w + tx;
      const occupied = (o: { x: number; y: number }, r: number) => o.x + r > tx && o.x - r < tx + 1 && o.y + r > ty && o.y - r < ty + 1;
      if (
        tx < 0 || ty < 0 || tx >= this.w || ty >= this.h || !buildable(this.tiles[i])
        || (tx === Math.floor(p.x) && ty === Math.floor(p.y))
        || this.players.some((q) => q.state !== 'dead' && occupied(q, PLAYER_R))
        || this.zombies.some((z) => occupied(z, ZOMBIE_DEFS[z.kind].r))
      ) {
        ev.push({ e: 'cant', pid });
        return ev;
      }
      this.under.set(i, this.tiles[i]);
      this.tileHp.set(i, BARRICADE_HP);
      this.setTile(i, BARRICADE);
      it.n--;
      if (it.n <= 0) this.clearSlot(p, slot);
      ev.push({ e: 'build', pid, x: tx, y: ty });
    } else {
      ev.push({ e: 'cant', pid });
      return ev;
    }
    ev.push({ e: 'inv', pid });
    return ev;
  }

  /** Drops a whole slot on the ground (for a teammate). */
  drop(pid: string, slot: number, now: number): WorldEvent[] {
    const p = this.byPid.get(pid);
    const it = p?.inv[slot];
    if (!p || !it || p.state !== 'alive') return [];
    this.clearSlot(p, slot);
    this.dropLoot(p.x, p.y, it.kind, it.n, -1, pid, now);
    return [{ e: 'inv', pid }];
  }

  craft(pid: string, recipe: RecipeId): WorldEvent[] {
    const p = this.byPid.get(pid);
    const rc = RECIPES[recipe];
    if (!p || !rc || p.state !== 'alive') return [];
    const needs = Object.entries(rc.needs) as [ItemKind, number][];
    if (!needs.every(([k, n]) => this.count(p, k) >= n)) return [{ e: 'cant', pid }];
    for (const [k, n] of needs) this.take(p, k, n);
    const left = this.give(p, rc.makes, rc.n);
    if (left) {
      // no room: everything back (what was taken always fits again)
      this.take(p, rc.makes, rc.n - left);
      for (const [k, n] of needs) this.give(p, k, n);
      return [{ e: 'full', pid }];
    }
    p.stats.crafted++;
    return [{ e: 'craft', pid, kind: rc.makes }, { e: 'inv', pid }];
  }

  /** Everything a survivor carries falls to the ground around them. */
  spill(p: Survivor) {
    p.inv.forEach((it, i) => {
      if (!it) return;
      const a = (i / p.inv.length) * Math.PI * 2;
      let x = p.x + Math.cos(a) * 0.45, y = p.y + Math.sin(a) * 0.45;
      if (solid(this.tile(Math.floor(x), Math.floor(y)))) {
        x = p.x;
        y = p.y;
      }
      this.dropLoot(x, y, it.kind, it.n);
    });
    p.inv = Array(INV_SLOTS).fill(null);
    p.hand = -1;
  }

  // ------------------------------------------------------------------ the world turns

  /** One step of the simulation. */
  step(dt: number, now: number): WorldEvent[] {
    const ev: WorldEvent[] = [];
    for (const p of this.players) this.stepSurvivor(p, dt, now, ev);
    this.fieldAcc += dt;
    if (this.fieldAcc >= FIELD_EVERY) {
      this.fieldAcc = 0;
      this.buildField();
    }
    for (const z of [...this.zombies]) this.stepZombie(z, dt, now, ev);
    this.separate();
    this.populate(dt);
    return ev;
  }

  stepSurvivor(p: Survivor, dt: number, now: number, ev: WorldEvent[]) {
    const pressA = p.pressA, pressB = p.pressB;
    p.pressA = p.pressB = false;
    if (p.state === 'dead') return;
    if (p.state === 'down') {
      p.moving = false;
      if (now >= p.downUntil) {
        p.state = 'dead';
        this.spill(p);
        ev.push({ e: 'dead', pid: p.pid }, { e: 'inv', pid: p.pid });
      }
      return;
    }
    // hunger, thirst, health
    const drain = DIFFICULTY[this.difficulty].drain;
    p.food = Math.max(0, p.food - (MAX_STAT / FOOD_SECONDS) * drain * dt);
    p.water = Math.max(0, p.water - (MAX_STAT / WATER_SECONDS) * drain * dt);
    if (p.food <= 0) p.hp -= STARVE_HP * dt;
    if (p.water <= 0) p.hp -= STARVE_HP * dt;
    if (p.food > 60 && p.water > 60 && p.hp < MAX_STAT) p.hp = Math.min(MAX_STAT, p.hp + REGEN_HP * dt);
    for (const what of ['food', 'water', 'hp'] as const) {
      if (!p.low[what] && p[what] < 20) {
        p.low[what] = true;
        ev.push({ e: 'low', pid: p.pid, what });
      } else if (p.low[what] && p[what] > 30) p.low[what] = false;
    }
    if (p.hp <= 0) {
      this.knockDown(p, now, ev);
      return;
    }
    // walking
    const m = Math.hypot(p.sx, p.sy);
    p.moving = false;
    if (m > DEADZONE) {
      p.ang = Math.atan2(p.sy, p.sx);
      const slow = p.food <= 0 || p.water <= 0 ? 0.75 : 1;
      const v = PLAYER_SPEED * Math.min(1, m) * slow * dt;
      p.moving = this.move(p, (p.sx / m) * v, (p.sy / m) * v, PLAYER_R);
    }
    // picking things up
    for (const l of [...this.loot]) {
      if (Math.hypot(l.x - p.x, l.y - p.y) > PICKUP_RANGE) continue;
      if (l.lockPid === p.pid && now < l.lockUntil) continue;
      const left = this.give(p, l.kind, l.n);
      if (left < l.n) {
        ev.push({ e: 'pickup', pid: p.pid, kind: l.kind, n: l.n - left, x: l.x, y: l.y }, { e: 'inv', pid: p.pid });
        if (left) l.n = left;
        else this.loot.splice(this.loot.indexOf(l), 1);
        this.lootVer++;
      }
      if (left && now - p.fullAt > 3000) {
        p.fullAt = now;
        ev.push({ e: 'full', pid: p.pid });
      }
    }
    // "use": revive a teammate who is down, or drink from the lake
    const downed = this.players.find((q) => q.state === 'down' && q !== p && Math.hypot(q.x - p.x, q.y - p.y) <= REVIVE_RANGE);
    const use = downed ? 'revive' : this.nearWater(p) ? 'drink' : null;
    if (use !== p.use) {
      p.use = use;
      ev.push({ e: 'inv', pid: p.pid });
    }
    if (downed && p.btn & BTN_USE) {
      if (p.reviving !== downed.pid) p.reviveMs = 0;
      p.reviving = downed.pid;
      p.reviveMs += dt * 1000;
      if (p.reviveMs >= REVIVE_MS) {
        downed.state = 'alive';
        downed.hp = REVIVE_HP;
        downed.hurtUntil = now + 500;
        p.reviving = null;
        p.reviveMs = 0;
        p.stats.revives++;
        ev.push({ e: 'revived', pid: downed.pid, by: p.pid }, { e: 'inv', pid: downed.pid });
      }
    } else {
      p.reviving = null;
      p.reviveMs = 0;
      if (use === 'drink' && pressB && p.water < MAX_STAT) {
        p.water = Math.min(MAX_STAT, p.water + DRINK);
        ev.push({ e: 'eat', pid: p.pid, kind: 'water' });
      }
    }
    // attacking: hold the button to keep swinging / shooting
    if ((p.btn & BTN_ATTACK || pressA) && now >= p.readyAt && !p.reviving) this.attack(p, now, ev);
  }

  knockDown(p: Survivor, now: number, ev: WorldEvent[]) {
    p.hp = 0;
    p.state = 'down';
    p.downUntil = now + DOWN_MS;
    p.moving = false;
    p.reviving = null;
    p.stats.downs++;
    ev.push({ e: 'down', pid: p.pid }, { e: 'inv', pid: p.pid });
  }

  attack(p: Survivor, now: number, ev: WorldEvent[]) {
    const wk = this.weaponOf(p);
    const W = WEAPONS[wk];
    if (W.pellets) {
      if (!this.take(p, 'ammo', 1)) {
        p.readyAt = now + 400;
        if (now - p.noAmmoAt > 1500) {
          p.noAmmoAt = now;
          ev.push({ e: 'noAmmo', pid: p.pid });
        }
        return;
      }
      // auto aim: the nearest zombie roughly in front, in range and in sight
      let best: Zombie | null = null, bd = Infinity;
      for (const z of this.zombies) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d > W.range || d >= bd || angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.ang) > 0.6) continue;
        if (!this.clearLine(p.x, p.y, z.x, z.y)) continue;
        best = z;
        bd = d;
      }
      if (best) p.ang = Math.atan2(best.y - p.y, best.x - p.x);
      const to: [number, number][] = [];
      for (let k = 0; k < W.pellets; k++) {
        const a = p.ang + (this.r() - 0.5) * 2 * (W.spread || 0);
        const cx = Math.cos(a), cy = Math.sin(a);
        let ex = p.x, ey = p.y;
        for (let d = 0.35; d <= W.range; d += 0.1) {
          const x = p.x + cx * d, y = p.y + cy * d;
          ex = x;
          ey = y;
          if (stopsShots(this.tile(Math.floor(x), Math.floor(y)))) break;
          const z = this.zombies.find((q) => Math.hypot(q.x - x, q.y - y) < ZOMBIE_DEFS[q.kind].r + 0.1);
          if (z) {
            this.damage(z, W.dmg, p.pid, now, ev, a, 0.15);
            break;
          }
        }
        to.push([Math.round(ex * 100) / 100, Math.round(ey * 100) / 100]);
      }
      for (const z of this.zombies) if (Math.hypot(z.x - p.x, z.y - p.y) <= SHOT_NOISE) z.alertUntil = now + ALERT_MS;
      ev.push({ e: 'shot', pid: p.pid, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, to }, { e: 'inv', pid: p.pid });
    } else {
      let best: Zombie | null = null, bd = Infinity;
      for (const z of this.zombies) {
        const d = Math.hypot(z.x - p.x, z.y - p.y);
        if (d > W.range + ZOMBIE_DEFS[z.kind].r || d >= bd) continue;
        if (d > 0.4 && angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.ang) > 1.0) continue;
        best = z;
        bd = d;
      }
      if (best) {
        p.ang = Math.atan2(best.y - p.y, best.x - p.x);
        this.damage(best, W.dmg, p.pid, now, ev, p.ang, W.push || 0);
      } else if (W.chop) {
        // the axe fells trees: a few hits, then planks
        for (const reach of [0.6, 1.1]) {
          const tx = Math.floor(p.x + Math.cos(p.ang) * reach), ty = Math.floor(p.y + Math.sin(p.ang) * reach);
          if (this.tile(tx, ty) !== TREE) continue;
          const i = ty * this.w + tx;
          const hp = (this.tileHp.get(i) ?? TREE_HITS) - 1;
          if (hp > 0) {
            this.tileHp.set(i, hp);
            ev.push({ e: 'chop', pid: p.pid, x: tx, y: ty, felled: false });
          } else {
            this.tileHp.delete(i);
            this.setTile(i, STUMP);
            p.stats.chopped++;
            const left = this.give(p, 'planks', 2);
            if (left) this.dropLoot(tx + 0.5, ty + 0.5, 'planks', left);
            ev.push({ e: 'chop', pid: p.pid, x: tx, y: ty, felled: true }, { e: 'pickup', pid: p.pid, kind: 'planks', n: 2 - left, x: tx + 0.5, y: ty + 0.5 }, { e: 'inv', pid: p.pid });
          }
          break;
        }
      }
      ev.push({ e: 'swing', pid: p.pid });
    }
    p.readyAt = now + W.cd;
    p.swingUntil = now + 180;
  }

  damage(z: Zombie, dmg: number, by: string | null, now: number, ev: WorldEvent[], ang: number, push: number) {
    z.hp -= dmg;
    z.hurtUntil = now + 220;
    z.chasing = true;
    z.alertUntil = Math.max(z.alertUntil, now + ALERT_MS);
    if (push) this.move(z, Math.cos(ang) * push, Math.sin(ang) * push, ZOMBIE_DEFS[z.kind].r);
    ev.push({ e: 'hit', x: Math.round(z.x * 100) / 100, y: Math.round(z.y * 100) / 100, kind: z.kind });
    if (z.hp > 0) return;
    this.zombies.splice(this.zombies.indexOf(z), 1);
    const killer = by ? this.byPid.get(by) : undefined;
    if (killer) killer.stats.kills++;
    ev.push({ e: 'zdie', x: Math.round(z.x * 100) / 100, y: Math.round(z.y * 100) / 100, kind: z.kind, by });
    if (this.r() < ZOMBIE_DROP || z.kind === 'brute') {
      const kind = pickWeighted(LOOT.zombie, this.r);
      this.dropLoot(z.x, z.y, kind, lootCount(kind, this.r));
    }
  }

  // ------------------------------------------------------------------ zombies

  /**
   * The flow field: the path cost from every tile to the nearest survivor who is standing
   * (Dial's algorithm: steps cost 2, barricades 14, so zombies go around them if they can).
   */
  buildField() {
    const { w, h, field } = this;
    field.fill(1 << 30);
    const buckets: number[][] = [[]];
    for (const p of this.players) {
      if (p.state !== 'alive') continue;
      const i = Math.floor(p.y) * w + Math.floor(p.x);
      if (field[i] === 0) continue;
      field[i] = 0;
      buckets[0].push(i);
    }
    for (let d = 0; d < buckets.length && d <= FIELD_MAX; d++) {
      const b = buckets[d];
      if (!b) continue;
      for (let k = 0; k < b.length; k++) {
        const i = b[k];
        if (field[i] !== d) continue;
        const x = i % w, y = (i - x) / w;
        for (let n = 0; n < 4; n++) {
          const nx = x + DIRS8[n][0], ny = y + DIRS8[n][1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          const t = this.tiles[j];
          const cost = t === BARRICADE ? BARRICADE_COST : solid(t) ? 0 : STEP;
          if (!cost) continue;
          const nd = d + cost;
          if (nd >= field[j] || nd > FIELD_MAX) continue;
          field[j] = nd;
          (buckets[nd] ||= []).push(j);
        }
      }
    }
  }

  /** Where the flow field leads from (x, y): a direction, or null (no better tile around). */
  flowDir(x: number, y: number): [number, number] | null {
    const tx = Math.floor(x), ty = Math.floor(y);
    const here = this.field[ty * this.w + tx];
    let best = here, bx = 0, by = 0;
    for (const [dx, dy] of DIRS8) {
      const nx = tx + dx, ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      // no cutting corners
      if (dx && dy && (solid(this.tile(tx + dx, ty)) || solid(this.tile(tx, ty + dy)))) continue;
      const v = this.field[ny * this.w + nx];
      if (v < best) {
        best = v;
        bx = nx + 0.5 - x;
        by = ny + 0.5 - y;
      }
    }
    if (best >= here) return null;
    const m = Math.hypot(bx, by) || 1;
    return [bx / m, by / m];
  }

  stepZombie(z: Zombie, dt: number, now: number, ev: WorldEvent[]) {
    const def = ZOMBIE_DEFS[z.kind];
    // the nearest survivor standing
    let tp: Survivor | null = null, td = Infinity;
    for (const p of this.players) {
      if (p.state !== 'alive') continue;
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < td) {
        td = d;
        tp = p;
      }
    }
    const fd = this.field[Math.floor(z.y) * this.w + Math.floor(z.x)];
    const sense = (this.night ? 22 : 9) * STEP;
    z.chasing = !!tp && (fd <= sense || (now < z.alertUntil && fd <= FIELD_MAX) || (z.chasing && fd <= sense * 1.8));
    let dx = 0, dy = 0, speed = def.speed * (this.night && z.kind === 'walker' ? 1.25 : 1);
    if (now < z.hurtUntil) speed *= 0.4;
    if (z.chasing && tp) {
      const f = td < 1.5 ? null : this.flowDir(z.x, z.y);
      if (f) [dx, dy] = f;
      else if (td > 0.05) {
        dx = (tp.x - z.x) / td;
        dy = (tp.y - z.y) / td;
      }
    } else {
      if (now >= z.wanderUntil) {
        // at night the horde drifts towards the survivors
        const a = this.night && tp ? Math.atan2(tp.y - z.y, tp.x - z.x) + (this.r() - 0.5) * 1.6 : this.r() * Math.PI * 2;
        const go = this.night || this.r() < 0.6;
        z.wx = go ? Math.cos(a) : 0;
        z.wy = go ? Math.sin(a) : 0;
        z.wanderUntil = now + 1500 + this.r() * 3000;
      }
      dx = z.wx;
      dy = z.wy;
      speed *= 0.35;
    }
    z.moving = false;
    if (dx || dy) {
      z.ang = Math.atan2(dy, dx);
      // a barricade in the way: smash it
      const ax = Math.floor(z.x + dx * (def.r + 0.25)), ay = Math.floor(z.y + dy * (def.r + 0.25));
      if (z.chasing && this.tile(ax, ay) === BARRICADE) {
        if (now >= z.readyAt) {
          const i = ay * this.w + ax;
          const hp = (this.tileHp.get(i) ?? BARRICADE_HP) - def.dmg * 1.5;
          z.readyAt = now + 1000;
          z.attackUntil = now + 300;
          if (hp <= 0) {
            this.tileHp.delete(i);
            this.setTile(i, this.under.get(i) ?? GRASS);
            this.under.delete(i);
            ev.push({ e: 'smash', x: ax, y: ay, broken: true });
          } else {
            this.tileHp.set(i, hp);
            ev.push({ e: 'smash', x: ax, y: ay, broken: false });
          }
        }
      } else {
        z.moving = this.move(z, dx * speed * dt, dy * speed * dt, def.r);
        // stuck while wandering: turn around
        if (!z.moving && !z.chasing) z.wanderUntil = 0;
      }
    }
    // biting
    if (tp && td < def.r + PLAYER_R + 0.3 && now >= z.readyAt) {
      const dmg = Math.round(def.dmg * DIFFICULTY[this.difficulty].zdmg);
      tp.hp -= dmg;
      tp.hurtUntil = now + 300;
      z.readyAt = now + 1000;
      z.attackUntil = now + 300;
      z.ang = Math.atan2(tp.y - z.y, tp.x - z.x);
      ev.push({ e: 'hurt', pid: tp.pid, dmg });
      if (tp.hp <= 0) this.knockDown(tp, now, ev);
    }
  }

  /** Zombies don't stand inside each other. */
  separate() {
    const zs = this.zombies;
    for (let i = 0; i < zs.length; i++) {
      const a = zs[i], ra = ZOMBIE_DEFS[a.kind].r;
      for (let j = i + 1; j < zs.length; j++) {
        const b = zs[j], rb = ZOMBIE_DEFS[b.kind].r;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (Math.abs(dx) > ra + rb || Math.abs(dy) > ra + rb) continue;
        const d = Math.hypot(dx, dy);
        const over = ra + rb - d;
        if (over <= 0) continue;
        const nx = d > 1e-4 ? dx / d : 1, ny = d > 1e-4 ? dy / d : 0;
        this.move(a, (-nx * over) / 2, (-ny * over) / 2, ra);
        this.move(b, (nx * over) / 2, (ny * over) / 2, rb);
      }
    }
  }

  /** New zombies out of sight of everybody (up to the target), the far away ones disappear. */
  populate(dt: number) {
    const anchors = this.players.filter((p) => p.state !== 'dead');
    if (!anchors.length) return;
    const nearest = (x: number, y: number) => anchors.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)), Infinity);
    const target = Math.min(MAX_ZOMBIES, this.target);
    // despawn: one far away zombie per step (when there are too many, or it is really far)
    const far = this.zombies.find((z) => {
      const d = nearest(z.x, z.y);
      return d > 55 || (d > 40 && this.zombies.length > target);
    });
    if (far) this.zombies.splice(this.zombies.indexOf(far), 1);
    this.spawnAcc += dt;
    const every = this.night ? 0.3 : 0.7;
    if (this.zombies.length >= target || this.spawnAcc < every) return;
    this.spawnAcc = 0;
    for (let tries = 0; tries < 25; tries++) {
      const a = anchors[Math.floor(this.r() * anchors.length)];
      const ang = this.r() * Math.PI * 2, d = 15 + this.r() * 12;
      const tx = Math.floor(a.x + Math.cos(ang) * d), ty = Math.floor(a.y + Math.sin(ang) * d);
      const t = this.tile(tx, ty);
      if (solid(t) || t === FLOOR || tx < 2 || ty < 2 || tx >= this.w - 2 || ty >= this.h - 2) continue;
      if (nearest(tx + 0.5, ty + 0.5) < 14) continue;
      this.spawnZombie(tx + 0.5, ty + 0.5, this.rollKind());
      return;
    }
  }

  rollKind(): ZombieKind {
    const x = this.r();
    if (this.night) return x < 0.1 ? 'brute' : x < 0.45 ? 'runner' : 'walker';
    return x < 0.04 ? 'brute' : x < 0.12 ? 'runner' : 'walker';
  }

  spawnZombie(x: number, y: number, kind: ZombieKind): Zombie {
    const z: Zombie = {
      id: this.nextId++, kind, x, y, hp: ZOMBIE_DEFS[kind].hp, ang: this.r() * Math.PI * 2, readyAt: 0, hurtUntil: 0, attackUntil: 0,
      alertUntil: 0, chasing: false, wx: 0, wy: 0, wanderUntil: 0, moving: false,
    };
    this.zombies.push(z);
    return z;
  }

  // ------------------------------------------------------------------ dawn, wipes

  /** At dawn: everybody who died comes back, next to a teammate (or at the camp). */
  respawnDead(): WorldEvent[] {
    const ev: WorldEvent[] = [];
    const standing = this.players.filter((p) => p.state === 'alive');
    for (const p of this.players) {
      if (p.state !== 'dead') continue;
      const mate = standing[Math.floor(this.r() * standing.length)];
      const [x, y] = mate ? this.freeNear(mate.x, mate.y) : this.freeSpawn().map((v) => v + 0.5);
      this.revive(p, x, y);
      ev.push({ e: 'respawn', pid: p.pid }, { e: 'inv', pid: p.pid });
    }
    return ev;
  }

  /** Everybody went down: they wake up at the camp with nothing, the zombies around it are gone. */
  wipe(): WorldEvent[] {
    const ev: WorldEvent[] = [];
    for (const p of this.players) {
      if (p.state !== 'dead') this.spill(p);
      const [sx, sy] = this.map.spawns[this.players.indexOf(p) % this.map.spawns.length];
      this.revive(p, sx + 0.5, sy + 0.5);
      ev.push({ e: 'respawn', pid: p.pid }, { e: 'inv', pid: p.pid });
    }
    const [cx, cy] = this.map.spawns[0];
    this.zombies = this.zombies.filter((z) => Math.hypot(z.x - cx, z.y - cy) > 20);
    return ev;
  }

  revive(p: Survivor, x: number, y: number) {
    p.x = x;
    p.y = y;
    p.state = 'alive';
    p.hp = RESPAWN_STAT;
    p.food = Math.max(p.food, RESPAWN_STAT);
    p.water = Math.max(p.water, RESPAWN_STAT);
    p.hurtUntil = 0;
    p.reviving = null;
    p.reviveMs = 0;
    p.low = { food: false, water: false, hp: false };
  }

  /** A free spot next to (x, y). */
  freeNear(x: number, y: number): [number, number] {
    for (const [dx, dy] of [[0, 0], ...DIRS8]) {
      const nx = Math.floor(x) + dx + 0.5, ny = Math.floor(y) + dy + 0.5;
      if (!this.blocked(nx, ny, PLAYER_R)) return [nx, ny];
    }
    return [x, y];
  }

  // ------------------------------------------------------------------ the wire

  standing(): number {
    return this.players.filter((p) => p.state === 'alive').length;
  }

  /** The state for the TV (every tick) or the phones (`phone`: their own buffer of tile changes). */
  tick(now: number, phone: boolean, full: boolean): WorldTick {
    const p: PlayerRow[] = this.players.map((s) => {
      let flags = s.state === 'alive' ? P_ALIVE : s.state === 'down' ? P_DOWN : P_DEAD;
      if (s.moving) flags |= P_MOVING;
      if (now < s.hurtUntil) flags |= P_HURT;
      if (now < s.swingUntil) flags |= P_SWING;
      if (s.state === 'down' && this.players.some((q) => q.reviving === s.pid)) flags |= P_REVIVING;
      const it = s.inv[s.hand];
      return [Math.round(s.x * 100), Math.round(s.y * 100), packAngle(s.ang), flags, Math.ceil(s.hp), Math.ceil(s.food), Math.ceil(s.water), it ? itemIndex(it.kind) : -1, this.count(s, 'ammo')];
    });
    const z: ZombieRow[] = this.zombies.map((q) => {
      let flags = 0;
      if (q.moving) flags |= Z_MOVING;
      if (now < q.attackUntil) flags |= Z_ATTACK;
      if (now < q.hurtUntil) flags |= Z_HURT;
      if (q.chasing) flags |= Z_CHASE;
      return [q.id, Math.round(q.x * 100), Math.round(q.y * 100), ZOMBIES.indexOf(q.kind), flags, packAngle(q.ang)];
    });
    const buf = phone ? this.diffPhone : this.diffHost;
    const d = buf.splice(0);
    const t: WorldTick = { p, z, d };
    const key = phone ? 'phone' : 'host';
    if (full || this.lootSent[key] !== this.lootVer) {
      this.lootSent[key] = this.lootVer;
      t.l = this.loot.map((l): LootRow => [l.id, Math.round(l.x * 100), Math.round(l.y * 100), itemIndex(l.kind)]);
    }
    if (full) t.full = this.encoded();
    return t;
  }

  encoded(): string {
    let s = '';
    for (let i = 0; i < this.tiles.length; i++) s += String.fromCharCode(48 + this.tiles[i]);
    return s;
  }
}


/**
 * One half of Turmsturm: the castle, the towers, the monsters, the purses – plain state and
 * `step(dt, now) → WorldEvent[]`, no timers and no I/O. `index.ts` runs it in real time, the tests
 * play it in milliseconds.
 */
import {
  along,
  ASK_AGAIN_MS,
  ASK_MS,
  attackGold,
  BIG_UNITS,
  BOUNTY,
  crowd,
  defendGold,
  F_FIGHT,
  freeWave,
  fury,
  HEARTS,
  LEVEL_HP,
  LEVEL_PRICES,
  LEVEL_SPEED,
  MAPS,
  MAX_LEVEL,
  OPENINGS,
  px,
  rangeOf,
  sellValue,
  SOLDIER,
  SOLDIER_BACK_MS,
  SOLDIER_HEAL,
  SOLDIER_HP,
  SOLDIERS,
  SPAWN_GAP_MS,
  START_GOLD,
  TOWER,
  UNIT,
  UNIT_CAP,
  UNITS,
  WAVE_MS,
  wayOf,
  type Act,
  type Ask,
  type Best,
  type Length,
  type MapId,
  type Me,
  type Row,
  type Shot,
  type Side,
  type SiegeMap,
  type TowerId,
  type UnitId,
  type Way,
} from '../../../shared/games/siege.ts';
import { poolShares, tally } from '../../../shared/kit/pool.ts';

export interface Player {
  id: string;
  side: Side;
  gold: number;
  /** nobody is there: their share of the income goes to the others */
  away: boolean;
  askAt: number;
  /** damage of the own towers / hearts taken by the own monsters */
  score: number;
}

interface Soldier {
  id: number;
  hp: number;
  max: number;
  x: number;
  y: number;
  /** where it stands when nothing is to do */
  post: [number, number];
  backAt: number;
  foe: Unit | null;
}

export interface Tower {
  site: number;
  tower: TowerId;
  level: number;
  by: string;
  x: number;
  y: number;
  readyAt: number;
  soldiers: Soldier[];
}

export interface Unit {
  id: number;
  kind: UnitId;
  /** who sent it (null: it came with the wave) */
  by: string | null;
  route: number;
  /** how far along the path, and how far off its middle */
  s: number;
  side: number;
  x: number;
  y: number;
  hp: number;
  max: number;
  speed: number;
  foe: Soldier | null;
}

export type WorldEvent =
  | { e: 'wave'; wave: number }
  | { e: 'open'; route: number; by: string | null }
  | { e: 'hit'; hearts: number; by: string | null; unit: UnitId }
  | { e: 'built'; site: number; tower: TowerId; level: number; by: string }
  | { e: 'level'; unit: UnitId; level: number }
  | { e: 'asked'; side: Side }
  /** the vote is over: paid (what everybody paid) or not */
  | { e: 'paid'; side: Side; shares: Record<string, number> }
  | { e: 'refused'; side: Side; by: string }
  | { e: 'over'; held: number };

export interface WorldOptions {
  map: MapId;
  length: Length;
  attack: string[];
  defend: string[];
  /** when the first wave comes */
  startAt: number;
  now: number;
  /** the time to beat: held that long, the half is over (null: until the castle falls) */
  target: number | null;
  random?: () => number;
}

/** how far a soldier goes after a monster */
const GUARD = 30;
const SOLDIER_SPEED = 46;

export class World {
  map: SiegeMap;
  length: Length;
  ways: Way[];
  players = new Map<string, Player>();
  now: number;
  startAt: number;
  nextAt: number;
  target: number | null;
  wave = 0;
  hearts = HEARTS;
  open = 1;
  /** how long the castle held, once the half is over */
  held: number | null = null;
  towers = new Map<number, Tower>();
  units: Unit[] = [];
  shots: Shot[] = [];
  levels = Object.fromEntries(UNITS.map((u) => [u, 0])) as Record<UnitId, number>;
  asks = new Map<Side, Ask>();
  /** monsters waiting at the start of each path */
  queue: { kind: UnitId; by: string | null }[][];
  gapAt: number[];
  /** more gold for bigger teams */
  crowd: number;
  random: () => number;
  #id = 0;
  #events: WorldEvent[] = [];

  constructor(o: WorldOptions) {
    this.map = MAPS[o.map];
    this.length = o.length;
    this.ways = this.map.routes.map(wayOf);
    this.queue = this.ways.map(() => []);
    this.gapAt = this.ways.map(() => 0);
    this.now = o.now;
    this.startAt = o.startAt;
    this.nextAt = o.startAt;
    this.target = o.target;
    this.random = o.random ?? Math.random;
    this.crowd = crowd(Math.max(o.attack.length, o.defend.length));
    for (const side of ['attack', 'defend'] as const) {
      for (const id of o[side])
        this.players.set(id, { id, side, gold: 0, away: false, askAt: 0, score: 0 });
      this.pay(side, START_GOLD[side] * this.crowd);
    }
  }

  team(side: Side): Player[] {
    return [...this.players.values()].filter((p) => p.side === side);
  }

  /** Gold for a team: an equal share for everybody who is there. */
  pay(side: Side, gold: number) {
    const team = this.team(side);
    const here = team.filter((p) => !p.away);
    const to = here.length ? here : team;
    for (const p of to) p.gold += gold / to.length;
  }

  teamGold(side: Side): number {
    return this.team(side).reduce((a, p) => a + p.gold, 0);
  }

  // ------------------------------------------------------------------ buying

  /** The price of something the side can do now; null: it can't. */
  price(side: Side, act: Act): number | null {
    if (this.held !== null) return null;
    if (side === 'defend') {
      if (act.k === 'build') {
        if (!this.map.sites[act.site] || this.towers.has(act.site)) return null;
        return TOWER[act.tower].prices[0];
      }
      if (act.k === 'up') {
        const t = this.towers.get(act.site);
        return t && t.level < 3 ? TOWER[t.tower].prices[t.level] : null;
      }
      return null;
    }
    if (act.k === 'send')
      return this.wave >= UNIT[act.unit].from && act.route >= 0 && act.route < this.open
        ? UNIT[act.unit].price
        : null;
    if (act.k === 'level') {
      const level = this.levels[act.unit];
      return level < MAX_LEVEL ? LEVEL_PRICES[act.unit][level] : null;
    }
    if (act.k === 'route') {
      const next = OPENINGS[this.open - 1];
      return next && this.open < this.ways.length && this.wave >= next.from ? next.price : null;
    }
    return null;
  }

  /** Buys it from the own purse. */
  buy(id: string, act: Act): 'ok' | 'gold' | 'no' {
    const p = this.players.get(id);
    const price = p ? this.price(p.side, act) : null;
    if (!p || price === null) return 'no';
    if (p.gold < price) return 'gold';
    p.gold -= price;
    this.run(p, act);
    return 'ok';
  }

  /** Asks the team to pay it together. */
  ask(id: string, act: Act): 'ok' | 'gold' | 'no' {
    const p = this.players.get(id);
    const price = p ? this.price(p.side, act) : null;
    if (!p || price === null || this.asks.has(p.side) || this.now < p.askAt) return 'no';
    if (act.k === 'send' && !BIG_UNITS.includes(act.unit)) return 'no';
    if (this.team(p.side).length < 2) return 'gold';
    if (this.teamGold(p.side) < price) return 'gold';
    this.asks.set(p.side, {
      by: id,
      act,
      price,
      endsAt: this.now + ASK_MS,
      votes: { [id]: true },
    });
    this.#events.push({ e: 'asked', side: p.side });
    return 'ok';
  }

  vote(id: string, yes: boolean): boolean {
    const p = this.players.get(id);
    const ask = p && this.asks.get(p.side);
    if (!ask || id in ask.votes) return false;
    ask.votes[id] = yes;
    return true;
  }

  settle(side: Side) {
    const ask = this.asks.get(side);
    if (!ask) return;
    const team = this.team(side);
    // who is away is not waited for
    const ids = team.filter((p) => !p.away || p.id === ask.by).map((p) => p.id);
    const result = tally(ids, ask.votes, this.now >= ask.endsAt);
    // somebody else built there meanwhile
    const gone = this.price(side, ask.act) === null;
    if (result === 'open' && !gone) return;
    this.asks.delete(side);
    const by = this.players.get(ask.by)!;
    const shares =
      result === 'yes' && !gone
        ? poolShares(
            team.map((p) => p.gold),
            ask.price,
          )
        : null;
    if (!shares) {
      by.askAt = this.now + ASK_AGAIN_MS;
      this.#events.push({ e: 'refused', side, by: ask.by });
      return;
    }
    team.forEach((p, i) => (p.gold = Math.max(0, p.gold - shares[i])));
    this.#events.push({
      e: 'paid',
      side,
      shares: Object.fromEntries(team.map((p, i) => [p.id, shares[i]])),
    });
    this.run(by, ask.act);
  }

  /** Does what is paid for. */
  run(p: Player, act: Act) {
    switch (act.k) {
      case 'build': {
        const [x, y] = px(this.map.sites[act.site]);
        const t: Tower = {
          site: act.site,
          tower: act.tower,
          level: 1,
          by: p.id,
          x,
          y,
          readyAt: this.now + 400,
          soldiers: [],
        };
        this.towers.set(act.site, t);
        if (t.tower === 'barracks') this.muster(t);
        this.#events.push({ e: 'built', site: t.site, tower: t.tower, level: 1, by: p.id });
        break;
      }
      case 'up': {
        const t = this.towers.get(act.site)!;
        t.level++;
        for (const s of t.soldiers) {
          s.max = SOLDIER_HP[t.level - 1];
          if (s.hp > 0) s.hp = s.max;
        }
        this.#events.push({ e: 'built', site: t.site, tower: t.tower, level: t.level, by: p.id });
        break;
      }
      case 'send':
        for (let i = 0; i < UNIT[act.unit].n; i++)
          this.queue[act.route].push({ kind: act.unit, by: p.id });
        break;
      case 'level':
        this.levels[act.unit]++;
        this.#events.push({ e: 'level', unit: act.unit, level: this.levels[act.unit] });
        break;
      case 'route':
        this.openNext(p.id);
        break;
    }
  }

  openNext(by: string | null) {
    this.#events.push({ e: 'open', route: this.open, by });
    this.open++;
    // a barracks may now stand closer to the new path
    for (const t of this.towers.values()) if (t.tower === 'barracks') this.muster(t);
  }

  sell(id: string, site: number): boolean {
    const p = this.players.get(id);
    const t = this.towers.get(site);
    if (!p || p.side !== 'defend' || !t || this.held !== null) return false;
    for (const s of t.soldiers) if (s.foe) s.foe.foe = null;
    this.towers.delete(site);
    this.pay('defend', sellValue(t.tower, t.level));
    return true;
  }

  // ------------------------------------------------------------------ soldiers

  /** The soldiers' posts: around the nearest place on an open path. */
  muster(t: Tower) {
    let best: [number, number] = [t.x, t.y];
    let d = Infinity;
    for (const way of this.ways.slice(0, this.open))
      for (let s = 0; s < way.length; s += 8) {
        const [x, y] = along(way, s);
        const q = Math.hypot(x - t.x, y - t.y);
        if (q < d - 0.01) [best, d] = [[x, y], q];
      }
    for (let i = 0; i < SOLDIERS; i++) {
      const a = (i / SOLDIERS) * Math.PI * 2 + 0.5;
      const post: [number, number] = [best[0] + Math.cos(a) * 9, best[1] + Math.sin(a) * 8];
      const old = t.soldiers[i];
      if (old) old.post = post;
      else
        t.soldiers.push({
          id: ++this.#id,
          hp: SOLDIER_HP[t.level - 1],
          max: SOLDIER_HP[t.level - 1],
          x: t.x,
          y: t.y,
          post,
          backAt: 0,
          foe: null,
        });
    }
  }

  guard(t: Tower, dt: number) {
    for (const s of t.soldiers) {
      if (s.hp <= 0) {
        if (this.now < s.backAt) continue;
        Object.assign(s, { hp: s.max, x: t.x, y: t.y, foe: null });
      }
      if (s.foe && s.foe.hp <= 0) s.foe = null;
      if (!s.foe) {
        let near = GUARD;
        for (const u of this.units) {
          if (u.foe || u.hp <= 0 || UNIT[u.kind].fly || UNIT[u.kind].slips) continue;
          const d = Math.hypot(u.x - s.post[0], u.y - s.post[1]);
          if (d < near) [near, s.foe] = [d, u];
        }
        if (s.foe) s.foe.foe = s;
      }
      const [gx, gy] = s.foe ? [s.foe.x + 9, s.foe.y + 1] : s.post;
      const d = Math.hypot(gx - s.x, gy - s.y);
      const step = Math.min(d, SOLDIER_SPEED * dt);
      if (d > 0.5) {
        s.x += ((gx - s.x) / d) * step;
        s.y += ((gy - s.y) / d) * step;
      }
      if (!s.foe) s.hp = Math.min(s.max, s.hp + s.max * SOLDIER_HEAL * dt);
      else if (d < 6) {
        const foe = s.foe;
        this.hurt(foe, TOWER.barracks.dmg[t.level - 1] * dt, false, t.by);
        s.hp -= UNIT[foe.kind].dmg * this.fury() * dt;
        if (s.hp <= 0) {
          foe.foe = null;
          s.foe = null;
          s.backAt = this.now + SOLDIER_BACK_MS;
        }
      }
    }
  }

  // ------------------------------------------------------------------ the fight

  fury(): number {
    return fury(this.length, Math.max(1, this.wave));
  }

  spawn(kind: UnitId, by: string | null, route: number) {
    const d = UNIT[kind];
    const level = this.levels[kind];
    const hp = d.hp * (1 + LEVEL_HP * level) * this.fury();
    const side = (this.random() - 0.5) * 14;
    const [x, y] = along(this.ways[route], 0, side);
    this.units.push({
      id: ++this.#id,
      kind,
      by,
      route,
      s: 0,
      side,
      x,
      y,
      hp,
      max: hp,
      speed: d.speed * (1 + LEVEL_SPEED * level) * (0.95 + this.random() * 0.1),
      foe: null,
    });
  }

  hurt(u: Unit, dmg: number, magic: boolean, by: string) {
    if (u.hp <= 0) return;
    const d = UNIT[u.kind];
    const real = Math.min(u.hp, dmg * (1 - (magic ? d.resist : d.armor)));
    u.hp -= real;
    const p = this.players.get(by);
    if (p) p.score += real;
    if (u.hp <= 0.01) {
      u.hp = 0;
      if (u.foe) u.foe.foe = null;
      this.pay('defend', (d.price / d.n) * BOUNTY * this.crowd);
    }
  }

  fire(t: Tower) {
    const d = TOWER[t.tower];
    if (!d.cd || this.now < t.readyAt) return;
    const range = rangeOf(t.tower, t.level);
    // whoever is closest to the castle
    let aim: Unit | null = null;
    let left = Infinity;
    for (const u of this.units) {
      if (u.hp <= 0 || (d.ground && UNIT[u.kind].fly)) continue;
      if (Math.hypot(u.x - t.x, u.y - t.y) > range) continue;
      const rest = this.ways[u.route].length - u.s;
      if (rest < left) [aim, left] = [u, rest];
    }
    if (!aim) return;
    t.readyAt = this.now + d.cd;
    const { x, y } = aim;
    this.shots.push([t.site, Math.round(x), Math.round(y)]);
    const dmg = d.dmg[t.level - 1];
    if (!d.blast) this.hurt(aim, dmg, !!d.magic, t.by);
    else
      for (const u of this.units) {
        const q = Math.hypot(u.x - x, u.y - y) / d.blast;
        if (q <= 1 && !UNIT[u.kind].fly) this.hurt(u, dmg * (1 - q * 0.5), false, t.by);
      }
  }

  nextWave() {
    this.wave++;
    this.nextAt += WAVE_MS;
    this.#events.push({ e: 'wave', wave: this.wave });
    const next = OPENINGS[this.open - 1];
    if (next && this.open < this.ways.length && this.wave >= next.auto) this.openNext(null);
    this.pay('attack', attackGold(this.length, this.wave) * this.crowd);
    this.pay('defend', defendGold(this.wave) * this.crowd);
    let i = 0;
    for (const [kind, n] of freeWave(this.wave))
      for (let k = 0; k < n; k++) this.queue[i++ % this.open].push({ kind, by: null });
  }

  step(dt: number, now: number): WorldEvent[] {
    this.now = now;
    if (this.held !== null || dt <= 0) return this.#events.splice(0);
    this.settle('attack');
    this.settle('defend');
    while (now >= this.nextAt) this.nextWave();
    this.queue.forEach((q, route) => {
      if (!q.length || now < this.gapAt[route] || this.units.length >= UNIT_CAP) return;
      const { kind, by } = q.shift()!;
      this.spawn(kind, by, route);
      this.gapAt[route] = now + SPAWN_GAP_MS;
    });
    for (const u of this.units) {
      // held by a soldier that is there
      if (u.foe && Math.hypot(u.foe.x - u.x, u.foe.y - u.y) < 16) continue;
      const way = this.ways[u.route];
      u.s += u.speed * dt;
      [u.x, u.y] = along(way, u.s, u.side);
      if (u.s < way.length - 14) continue;
      const hearts = Math.min(this.hearts, UNIT[u.kind].hearts);
      this.hearts -= hearts;
      u.hp = 0;
      if (u.foe) u.foe.foe = null;
      const p = u.by && this.players.get(u.by);
      if (p) p.score += hearts;
      if (hearts) this.#events.push({ e: 'hit', hearts, by: u.by, unit: u.kind });
    }
    for (const t of this.towers.values()) {
      if (t.tower === 'barracks') this.guard(t, dt);
      else this.fire(t);
    }
    this.units = this.units.filter((u) => u.hp > 0);
    const time = now - this.startAt;
    if (this.hearts <= 0 || (this.target !== null && time > this.target)) {
      this.held = Math.max(0, time);
      this.asks.clear();
      this.#events.push({ e: 'over', held: this.held });
    }
    return this.#events.splice(0);
  }

  // ------------------------------------------------------------------ what is sent

  rows(): Row[] {
    const rows: Row[] = this.units.map((u) => [
      u.id,
      UNITS.indexOf(u.kind),
      Math.round(u.x),
      Math.round(u.y),
      Math.ceil((u.hp / u.max) * 100),
      u.foe ? F_FIGHT : 0,
    ]);
    for (const t of this.towers.values())
      for (const s of t.soldiers)
        if (s.hp > 0)
          rows.push([
            s.id,
            SOLDIER,
            Math.round(s.x),
            Math.round(s.y),
            Math.ceil((s.hp / s.max) * 100),
            s.foe ? F_FIGHT : 0,
          ]);
    return rows;
  }

  me(id: string): Me | null {
    const p = this.players.get(id);
    if (!p) return null;
    return {
      id,
      side: p.side,
      gold: Math.floor(p.gold),
      teamGold: Math.floor(this.teamGold(p.side)),
      mates: this.team(p.side).length,
      ask: this.asks.get(p.side) ?? null,
      askAt: p.askAt,
    };
  }

  best(side: Side): Best | null {
    const top = this.team(side).sort((a, b) => b.score - a.score)[0];
    return top && top.score > 0 ? { pid: top.id, n: Math.round(top.score) } : null;
  }
}

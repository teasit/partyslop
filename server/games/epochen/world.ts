/**
 * The battle of Epochenschlacht: one lane, two bases, the troops in between, the turrets on the
 * towers, the gold, the stacks, the age-ups and the escalation clock. No network here – the game
 * (index.ts) feeds it the phones' messages, steps it and sends what comes out.
 *
 * Every commander (a phone or an AI the game added to even out the teams) has their own gold,
 * stacks, special cooldown, troop upgrades and turret slot.
 */
import {
  ageUpPrice,
  ageUpShares,
  baseMaxHp,
  bounty,
  squadBonus,
  specialPrice,
  turretDmg,
  turretNext,
  turretPrice,
  turretSellValue,
  turretUpgradeCost,
  unitDmg,
  unitHp,
  unitRange,
  upgradePrice,
  walletCap,
  AGEUP_HEAL,
  BASE_FRONT,
  DIR,
  ENGINEER_DISCOUNT,
  ESCALATION,
  FRONT_BONUS,
  INCOME,
  INCOME_AGE,
  KINDS,
  LAST_AGE,
  LAST_STAND_SIEGE,
  MARKSMAN_RANGE,
  MAX_UPGRADE,
  PING_CD,
  QUARTERMASTER_INCOME,
  REFILL_MS,
  REJECT_CD,
  ROLES,
  SHOT_TURRET,
  SPECIAL_CD,
  SQUAD_MS,
  START_GOLD,
  TURRET_BOUNTY,
  TURRET_LEVELS,
  TURRET_RANGE,
  LAST_STAND_MS,
  U_FIGHT,
  U_HURT,
  U_SQUAD,
  UNIT,
  UNIT_CAP,
  UPGRADE_BONUS,
  VANGUARD_HP,
  VOTE_MS,
  type Commander,
  type EpochenTick,
  type Kind,
  type Me,
  type Ping,
  type Role,
  type ShotRow,
  type Turret,
  type Vote,
} from '../../../shared/games/epochen.ts';

export interface Cmd {
  id: string;
  ai: boolean;
  name: string;
  team: number;
  slot: number;
  role: Role | null;
  gold: number;
  stacks: number;
  refillAt: number;
  last: 'melee' | 'ranged';
  specialAt: number;
  upgrade: number;
  turret: Turret | null;
  /** the turret may fire again at */
  turretShotAt: number;
  score: number;
  pingAt: number;
  askAgainAt: number;
  /** the AI decides again at */
  thinkAt: number;
}

export interface Unit {
  id: number;
  team: number;
  kind: Kind;
  age: number;
  x: number;
  hp: number;
  maxHp: number;
  dmg: number;
  range: number;
  owner: string;
  readyAt: number;
  sentAt: number;
  squad: number;
  fighting: boolean;
  hurtAt: number;
}

export interface Side {
  id: number;
  age: number;
  hp: number;
  cmds: Cmd[];
  /** the last ping "save" of a human (the AI keeps its gold for the age-up then) */
  saveAt: number;
}

export type WorldEvent =
  | { e: 'ping'; id: string; team: number; p: Ping }
  | { e: 'ageup'; team: number; age: number }
  | { e: 'rejected'; team: number; by: string }
  | { e: 'squad'; team: number; n: number }
  | { e: 'kill'; team: number; x: number; gold: number; by: string | null; kind: Kind }
  | { e: 'escalate'; level: number }
  | { e: 'over'; winner: number }
  | { e: 'vote'; team: number }
  | { e: 'denied'; id: string };

export interface WorldOptions {
  /** the commanders of each team: [id, name, ai] – the teams are already even */
  teams: [string, string, boolean][][];
  /** ms per escalation step: [first, second, last stand] since the start */
  escalateAt: number[];
  roles: boolean;
  start: number;
  random?: () => number;
}

const LAST_STAND_LEVEL = 3;

export class World {
  sides: Side[];
  units: Unit[] = [];
  byId = new Map<string, Cmd>();
  nextId = 1;
  level = 0;
  start: number;
  escalateAt: number[];
  roles: boolean;
  votes = new Map<number, Vote>();
  winner: number | null = null;
  shots: ShotRow[] = [];
  random: () => number;
  /** the time of the last step */
  now: number;
  lastStandAt = 0;

  constructor(o: WorldOptions) {
    this.start = o.start;
    this.now = o.start;
    this.escalateAt = o.escalateAt;
    this.roles = o.roles;
    this.random = o.random ?? Math.random;
    this.sides = o.teams.map((members, t) => ({
      id: t,
      age: 0,
      hp: baseMaxHp(0),
      saveAt: 0,
      cmds: members.map(([id, name, ai], slot) => {
        const c: Cmd = {
          id,
          ai,
          name,
          team: t,
          slot,
          role: null,
          gold: START_GOLD,
          stacks: 3,
          refillAt: o.start + REFILL_MS,
          last: 'melee',
          specialAt: 0,
          upgrade: 0,
          turret: null,
          turretShotAt: 0,
          score: 0,
          pingAt: 0,
          askAgainAt: 0,
          thinkAt: o.start + 500 + slot * 250,
        };
        this.byId.set(id, c);
        return c;
      }),
    }));
  }

  // ------------------------------------------------------------------ roles

  /** A player picks a role in the intro: false when a teammate has it already. */
  pickRole(id: string, role: Role): boolean {
    const c = this.byId.get(id);
    if (!c || !this.roles || !ROLES.includes(role)) return false;
    if (this.sides[c.team].cmds.some((o) => o !== c && o.role === role)) return false;
    c.role = role;
    return true;
  }

  /** Everybody without a role gets one that is still free on their team. */
  assignRoles() {
    if (!this.roles) return;
    for (const s of this.sides)
      for (const c of s.cmds) {
        if (c.role) continue;
        c.role = ROLES.find((r) => !s.cmds.some((o) => o.role === r)) ?? null;
      }
  }

  takenRoles(team: number): Role[] {
    return this.sides[team].cmds.map((c) => c.role).filter((r): r is Role => !!r);
  }

  // ------------------------------------------------------------------ numbers

  get esc() {
    return ESCALATION[this.level];
  }

  maxStacks() {
    return this.esc.stacks;
  }

  refillMs() {
    return Math.round(REFILL_MS * this.esc.refill);
  }

  discount(c: Cmd) {
    return c.role === 'engineer' ? ENGINEER_DISCOUNT : 0;
  }

  cap(c: Cmd) {
    return walletCap(this.sides[c.team].age);
  }

  /** where a team's front line stands: 0 own home, 1 own half, 2 enemy half, 3 enemy home */
  frontZone(team: number): number {
    const d = DIR[team];
    let front = BASE_FRONT[team];
    for (const u of this.units) if (u.team === team && d * (u.x - front) > 0) front = u.x;
    const own = BASE_FRONT[team];
    const enemy = BASE_FRONT[1 - team];
    const mid = (own + enemy) / 2;
    if (d * (front - own) <= TURRET_RANGE) return 0;
    if (d * (front - mid) <= 0) return 1;
    if (d * (enemy - front) <= TURRET_RANGE) return 3;
    return 2;
  }

  income(c: Cmd) {
    const s = this.sides[c.team];
    return (
      INCOME *
      INCOME_AGE ** s.age *
      this.esc.income *
      (1 + FRONT_BONUS[this.frontZone(c.team)]) *
      (c.role === 'quartermaster' ? 1 + QUARTERMASTER_INCOME : 1)
    );
  }

  teamGold(team: number) {
    return this.sides[team].cmds.reduce((a, c) => a + c.gold, 0);
  }

  ageUpPrice(team: number) {
    const s = this.sides[team];
    return ageUpPrice(s.age, s.cmds.length);
  }

  /** gold for a commander: above the cap it flows to the poorest teammate below it */
  earn(c: Cmd, gold: number) {
    if (gold <= 0) return;
    const cap = this.cap(c);
    const room = Math.max(0, cap - c.gold);
    const keep = Math.min(room, gold);
    c.gold += keep;
    let rest = gold - keep;
    if (rest <= 0) return;
    const mates = this.sides[c.team].cmds
      .filter((o) => o !== c && o.gold < cap)
      .sort((a, b) => a.gold - b.gold);
    for (const o of mates) {
      const add = Math.min(rest, cap - o.gold);
      o.gold += add;
      rest -= add;
      if (rest <= 0) break;
    }
  }

  // ------------------------------------------------------------------ actions

  /** Sends a regular troop (a stack); `auto`: the refill of full stacks, no stack used. */
  send(id: string, kind: 'melee' | 'ranged', auto = false): boolean {
    const c = this.byId.get(id);
    if (!c || this.winner !== null) return false;
    if (this.onLane(c.team) >= UNIT_CAP) return false;
    if (!auto) {
      if (c.stacks <= 0) return false;
      c.stacks--;
    }
    c.last = kind;
    this.spawn(c, kind);
    return true;
  }

  onLane(team: number) {
    let n = 0;
    for (const u of this.units) if (u.team === team) n++;
    return n;
  }

  special(id: string): boolean {
    const c = this.byId.get(id);
    if (!c || this.winner !== null) return false;
    const price = specialPrice(this.sides[c.team].age);
    if (this.onLane(c.team) >= UNIT_CAP + 2) return false;
    if (c.gold < price || this.now < c.specialAt) return false;
    c.gold -= price;
    c.specialAt = this.now + SPECIAL_CD;
    this.spawn(c, 'special');
    return true;
  }

  upgrade(id: string): boolean {
    const c = this.byId.get(id);
    if (!c || c.upgrade >= MAX_UPGRADE) return false;
    const price = upgradePrice(c.upgrade, this.sides[c.team].age);
    if (c.gold < price) return false;
    c.gold -= price;
    c.upgrade++;
    return true;
  }

  turretCost(c: Cmd): number | null {
    const age = this.sides[c.team].age;
    if (!c.turret) return turretPrice({ age, level: 0 }, this.discount(c));
    const next = turretNext(c.turret, age);
    return next ? turretUpgradeCost(c.turret, next, this.discount(c)) : null;
  }

  turret(id: string, op: 'buy' | 'upgrade' | 'sell'): boolean {
    const c = this.byId.get(id);
    if (!c || this.winner !== null) return false;
    const age = this.sides[c.team].age;
    if (op === 'sell') {
      if (!c.turret) return false;
      this.earn(c, turretSellValue(c.turret, this.discount(c)));
      c.turret = null;
      return true;
    }
    if (op === 'buy' && c.turret) return false;
    if (op === 'upgrade' && !c.turret) return false;
    const cost = this.turretCost(c);
    if (cost === null || c.gold < cost) return false;
    c.gold -= cost;
    c.turret = c.turret ? turretNext(c.turret, age) : { age, level: 0 };
    return true;
  }

  ping(id: string, p: Ping): boolean {
    const c = this.byId.get(id);
    if (!c || this.now < c.pingAt) return false;
    c.pingAt = this.now + PING_CD;
    if (p === 'save' && !c.ai) this.sides[c.team].saveAt = this.now;
    return true;
  }

  /** A player asks the team for the next age: a vote starts (AIs never ask). */
  askAgeUp(id: string): boolean {
    const c = this.byId.get(id);
    if (!c || c.ai || this.winner !== null) return false;
    const s = this.sides[c.team];
    const price = this.ageUpPrice(c.team);
    if (s.age >= LAST_AGE || this.votes.has(c.team) || this.now < c.askAgainAt) return false;
    if (this.teamGold(c.team) < price) return false;
    const v: Vote = {
      team: c.team,
      by: id,
      byName: c.name,
      endsAt: this.now + VOTE_MS,
      votes: { [id]: true },
    };
    // the AIs always agree
    for (const o of s.cmds) if (o.ai) v.votes[o.id] = true;
    this.votes.set(c.team, v);
    return true;
  }

  vote(id: string, yes: boolean): boolean {
    const c = this.byId.get(id);
    const v = c && this.votes.get(c.team);
    if (!c || !v || c.id in v.votes) return false;
    v.votes[c.id] = !!yes;
    return true;
  }

  /** Decides a vote once everybody voted or the time is up (silence counts as yes). */
  settleVote(team: number, ev: WorldEvent[], force = false) {
    const v = this.votes.get(team);
    if (!v) return;
    const s = this.sides[team];
    const all = s.cmds.every((c) => c.id in v.votes);
    if (!all && !force && this.now < v.endsAt) return;
    let yes = 0,
      no = 0;
    for (const c of s.cmds) {
      if (v.votes[c.id] === false) no++;
      else yes++;
    }
    this.votes.delete(team);
    const price = this.ageUpPrice(team);
    const shares =
      yes > no
        ? ageUpShares(
            s.cmds.map((c) => c.gold),
            price,
          )
        : null;
    if (!shares) {
      const by = this.byId.get(v.by);
      if (by) by.askAgainAt = this.now + REJECT_CD;
      ev.push({ e: 'rejected', team, by: v.by });
      return;
    }
    s.cmds.forEach((c, i) => (c.gold = Math.max(0, c.gold - shares[i])));
    s.age++;
    const max = baseMaxHp(s.age);
    s.hp = Math.min(max, s.hp + BASE_HP_GAIN(s.age) + max * AGEUP_HEAL);
    for (const c of s.cmds) c.upgrade = 0;
    ev.push({ e: 'ageup', team, age: s.age });
  }

  // ------------------------------------------------------------------ troops

  spawn(c: Cmd, kind: Kind) {
    const s = this.sides[c.team];
    const d = DIR[c.team];
    // out of the base gate; the march keeps the spacing
    const x = BASE_FRONT[c.team] - d * 6;
    const up = 1 + UPGRADE_BONUS * c.upgrade;
    let hp = unitHp(kind, s.age) * up;
    if (kind === 'melee' && c.role === 'vanguard') hp *= 1 + VANGUARD_HP;
    let range = unitRange(kind, s.age);
    if (kind === 'ranged' && c.role === 'marksman') range *= 1 + MARKSMAN_RANGE;
    const u: Unit = {
      id: this.nextId++,
      team: c.team,
      kind,
      age: s.age,
      x,
      hp,
      maxHp: hp,
      dmg: unitDmg(kind, s.age) * up,
      range,
      owner: c.id,
      readyAt: this.now,
      sentAt: this.now,
      squad: 0,
      fighting: false,
      hurtAt: 0,
    };
    this.units.push(u);
    this.squad(u);
  }

  /** Troops of two or more players sent within SQUAD_MS march as a squad. */
  squad(u: Unit) {
    const recent = this.units.filter(
      (o) => o.team === u.team && this.now - o.sentAt <= SQUAD_MS && o.hp > 0,
    );
    const owners = new Set(recent.map((o) => o.owner));
    const bonus = squadBonus(owners.size);
    if (bonus <= 0) return;
    let raised = false;
    for (const o of recent) {
      if (o.squad >= bonus) continue;
      const base = o.maxHp / (1 + o.squad);
      const extra = base * (bonus - o.squad);
      o.maxHp += extra;
      o.hp += extra;
      o.squad = bonus;
      raised = true;
    }
    if (raised) this.squadEvents.push({ e: 'squad', team: u.team, n: owners.size });
  }
  squadEvents: WorldEvent[] = [];

  // ------------------------------------------------------------------ the step

  /** one step: `dt` in seconds, `now` in ms */
  step(dt: number, now: number): WorldEvent[] {
    this.now = now;
    const ev: WorldEvent[] = this.squadEvents;
    this.squadEvents = [];
    if (this.winner !== null) return ev;
    // the clock
    while (this.level < LAST_STAND_LEVEL && now >= this.start + this.escalateAt[this.level]) {
      this.level++;
      if (this.level === LAST_STAND_LEVEL) this.lastStandAt = now;
      ev.push({ e: 'escalate', level: this.level });
    }
    // gold and stacks
    for (const s of this.sides)
      for (const c of s.cmds) {
        this.earn(c, this.income(c) * dt);
        if (now >= c.refillAt) {
          if (c.stacks < this.maxStacks()) c.stacks++;
          else this.send(c.id, c.last, true);
          c.refillAt = now + this.refillMs();
        }
      }
    // votes
    for (const t of [...this.votes.keys()]) this.settleVote(t, ev);
    this.fight(dt, now, ev);
    ev.push(...this.squadEvents);
    this.squadEvents = [];
    // the end
    for (const s of this.sides)
      if (s.hp <= 0) {
        this.winner = 1 - s.id;
        ev.push({ e: 'over', winner: this.winner });
        return ev;
      }
    if (this.lastStandAt && now - this.lastStandAt >= this.lastStandMs()) {
      const share = this.sides.map((s) => Math.round((s.hp / baseMaxHp(s.age)) * 100));
      if (share[0] !== share[1]) this.winner = share[0] > share[1] ? 0 : 1;
      else {
        // the front line: how far each team pushed from its own base
        const push = [0, 1].map((t) =>
          Math.max(
            0,
            ...this.units.filter((u) => u.team === t).map((u) => DIR[t] * (u.x - BASE_FRONT[t])),
          ),
        );
        this.winner =
          push[0] === push[1] ? (this.random() < 0.5 ? 0 : 1) : push[0] > push[1] ? 0 : 1;
      }
      ev.push({ e: 'over', winner: this.winner });
    }
    return ev;
  }

  /** the last stand lasts a quarter of the time before it (one to three minutes) */
  lastStandMs() {
    return Math.min(LAST_STAND_MS, Math.max(60_000, this.escalateAt[2] / 4));
  }

  fight(dt: number, now: number, ev: WorldEvent[]) {
    const order = (team: number) =>
      this.units.filter((u) => u.team === team).sort((a, b) => DIR[team] * (b.x - a.x));
    const lines = [order(0), order(1)];
    const lastStand = this.level >= LAST_STAND_LEVEL;
    for (const team of [0, 1]) {
      const d = DIR[team];
      const foes = lines[1 - team];
      const enemyFront = BASE_FRONT[1 - team];
      let ahead: Unit | null = null;
      for (const u of lines[team]) {
        if (u.hp <= 0) continue;
        const half = UNIT[u.kind].w / 2;
        // the nearest foe in front of it
        let target: Unit | null = null;
        let gap = Infinity;
        for (const f of foes) {
          if (f.hp <= 0) continue;
          const g = d * (f.x - u.x) - half - UNIT[f.kind].w / 2;
          if (g < -UNIT[f.kind].w) continue;
          if (g < gap) {
            gap = g;
            target = f;
          }
        }
        const baseGap = d * (enemyFront - u.x) - half;
        const reach = u.range;
        const hitUnit = target && gap <= reach;
        const hitBase = !hitUnit && baseGap <= reach;
        u.fighting = !!(hitUnit || hitBase);
        if (u.fighting && now >= u.readyAt) {
          u.readyAt = now + UNIT[u.kind].cd;
          if (hitUnit) {
            const dmg = u.dmg * UNIT[u.kind].vsTroops;
            this.hurt(target!, dmg, u.owner, false, ev);
            this.shots.push([
              team,
              Math.round(u.x),
              Math.round(target!.x),
              KINDS.indexOf(u.kind),
              u.age,
            ]);
          } else {
            const dmg = u.dmg * UNIT[u.kind].siege * (lastStand ? LAST_STAND_SIEGE : 1);
            const foe = this.sides[1 - team];
            foe.hp = Math.max(0, foe.hp - dmg);
            const c = this.byId.get(u.owner);
            if (c) c.score += Math.round(dmg / 10);
            this.shots.push([
              team,
              Math.round(u.x),
              Math.round(enemyFront),
              KINDS.indexOf(u.kind),
              u.age,
            ]);
          }
        }
        // walk: not into the foe, not into the own troop ahead
        if (!u.fighting) {
          let x = u.x + d * UNIT[u.kind].speed * dt;
          if (ahead && (u.kind === 'ranged' || ahead.kind !== 'ranged')) {
            // ranged troops stack: one behind a ranged troop may stand on its spot (never past
            // it), so a pile of them shoots at once instead of only the front one
            const minGap =
              u.kind === 'ranged' && ahead.kind === 'ranged'
                ? 0
                : (UNIT[u.kind].w + UNIT[ahead.kind].w) / 2 + 2;
            if (d * (ahead.x - x) < minGap) x = ahead.x - d * minGap;
          }
          if (target) {
            const stop = target.x - d * ((UNIT[u.kind].w + UNIT[target.kind].w) / 2);
            if (d * (stop - x) < 0) x = stop;
          }
          const stopBase = enemyFront - d * half;
          if (d * (stopBase - x) < 0) x = stopBase;
          // never backwards
          if (d * (x - u.x) > 0) u.x = x;
        }
        // a ranged troop lets melee and specials pass to the front
        if (u.kind !== 'ranged' || !ahead) ahead = u;
      }
    }
    // turrets
    if (!lastStand)
      for (const s of this.sides)
        for (const c of s.cmds) {
          if (!c.turret || now < c.turretShotAt) continue;
          const d = DIR[s.id];
          const front = BASE_FRONT[s.id];
          let best: Unit | null = null;
          for (const u of this.units) {
            if (u.team === s.id || u.hp <= 0) continue;
            const dist = d * (u.x - front);
            if (dist > TURRET_RANGE + UNIT[u.kind].w / 2) continue;
            if (!best || d * (u.x - best.x) < 0) best = u;
          }
          if (!best) continue;
          c.turretShotAt = now + TURRET_LEVELS[c.turret.level].cd;
          this.hurt(best, turretDmg(c.turret, best.age), c.id, true, ev);
          this.shots.push([s.id, Math.round(front), Math.round(best.x), SHOT_TURRET, c.turret.age]);
        }
    // the fallen
    const alive: Unit[] = [];
    for (const u of this.units) if (u.hp > 0) alive.push(u);
    this.units = alive;
  }

  hurt(u: Unit, dmg: number, by: string, turret: boolean, ev: WorldEvent[]) {
    if (u.hp <= 0) return;
    u.hp -= dmg;
    u.hurtAt = this.now;
    if (u.hp > 0) return;
    const gold = Math.round(bounty(u.kind, u.age) * (turret ? TURRET_BOUNTY : 1));
    const c = this.byId.get(by);
    if (c) {
      this.earn(c, gold);
      c.score += Math.round(bounty(u.kind, u.age) / 5);
    }
    ev.push({
      e: 'kill',
      team: 1 - u.team,
      x: Math.round(u.x),
      gold,
      by: c?.id ?? null,
      kind: u.kind,
    });
  }

  // ------------------------------------------------------------------ views

  tick(): EpochenTick {
    const t: EpochenTick = {
      u: this.units.map((u) => [
        u.id,
        u.team,
        KINDS.indexOf(u.kind),
        u.age,
        Math.round(u.x * 10),
        Math.max(1, Math.round((u.hp / u.maxHp) * 100)),
        (u.fighting ? U_FIGHT : 0) |
          (u.squad > 0 ? U_SQUAD : 0) |
          (this.now - u.hurtAt < 200 ? U_HURT : 0),
      ]),
      b: [Math.round(this.sides[0].hp), Math.round(this.sides[1].hp)],
      s: this.shots,
    };
    this.shots = [];
    return t;
  }

  commander(c: Cmd): Commander {
    return {
      id: c.id,
      ai: c.ai,
      name: c.name,
      slot: c.slot,
      role: c.role,
      turret: c.turret,
      upgrade: c.upgrade,
      score: c.score,
    };
  }

  me(id: string): Me | null {
    const c = this.byId.get(id);
    if (!c) return null;
    const s = this.sides[c.team];
    const v = this.votes.get(c.team) ?? null;
    const price = this.ageUpPrice(c.team);
    return {
      id: c.id,
      team: c.team,
      slot: c.slot,
      role: c.role,
      gold: Math.floor(c.gold),
      cap: this.cap(c),
      stacks: c.stacks,
      maxStacks: this.maxStacks(),
      refillAt: c.refillAt,
      refillMs: this.refillMs(),
      last: c.last,
      specialAt: c.specialAt,
      specialPrice: specialPrice(s.age),
      turret: c.turret,
      turretCost: this.turretCost(c),
      turretSell: c.turret ? turretSellValue(c.turret, this.discount(c)) : 0,
      upgrade: c.upgrade,
      upgradeCost: c.upgrade >= MAX_UPGRADE ? null : upgradePrice(c.upgrade, s.age),
      age: s.age,
      teamGold: Math.floor(this.teamGold(c.team)),
      ageUpPrice: price,
      canAsk:
        !c.ai &&
        s.age < LAST_AGE &&
        !v &&
        this.now >= c.askAgainAt &&
        this.teamGold(c.team) >= price,
      askAgainAt: c.askAgainAt,
      vote: v,
    };
  }

  /** the highest age any team has reached (the music follows it) */
  topAge() {
    return Math.max(...this.sides.map((s) => s.age));
  }
}

/** the base gains the health difference of the new age on top of the heal */
const BASE_HP_GAIN = (age: number) => baseMaxHp(age) - baseMaxHp(age - 1);

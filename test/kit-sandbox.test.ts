// The kit at work: a little survival round without a screen – four bots, a generated arena, waves of
// monsters, item boxes and effects. Not a game, but everything a game's `step` needs, in one place:
// a starting point to copy the structure from (server/games/horde/world.ts is the grown-up one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import { Combo, comeback } from '../shared/kit/combo.ts';
import { EFFECTS, Effects, type EffectKind } from '../shared/kit/effects.ts';
import { inShape, nearest, type Body, type Pt } from '../shared/kit/geom.ts';
import {
  blockedAt,
  centreOf,
  distances,
  findPath,
  flowStep,
  freeTiles,
  lineFree,
  tileOf,
  type Grid,
} from '../shared/kit/grid.ts';
import { Loot, ShuffleBag, behindOf, pickSpawn } from '../shared/kit/loot.ts';
import { arena, lowCover, type GenMap } from '../shared/kit/mapgen.ts';
import {
  addKnock,
  bodyBlocked,
  flee,
  freeHeading,
  noKnock,
  seek,
  separate,
  slideMove,
  stepKnock,
  type Knock,
} from '../shared/kit/move.ts';
import { assistAim, flyShot, shot, splash, volley, type Shot } from '../shared/kit/projectiles.ts';
import { SpatialHash } from '../shared/kit/spatial.ts';
import { WaveDirector, type WaveRules } from '../shared/kit/waves.ts';
import { Machine, Stuck, shakyAim } from '../shared/kit/brain.ts';
import { dangerAt, strikes, type Danger } from '../shared/kit/zones.ts';

const DT = 1 / 30;
const PLAYER_R = 0.3;

type FoeKind = 'rat' | 'wasp' | 'troll' | 'dragon';
const FOE: Record<FoeKind, { hp: number; speed: number; r: number; dmg: number }> = {
  rat: { hp: 26, speed: 3, r: 0.25, dmg: 6 },
  wasp: { hp: 18, speed: 4.6, r: 0.22, dmg: 5 },
  troll: { hp: 150, speed: 1.8, r: 0.45, dmg: 16 },
  dragon: { hp: 700, speed: 2.4, r: 0.7, dmg: 20 },
};
const RULES: WaveRules<FoeKind> = {
  foes: {
    rat: { cost: 1 },
    wasp: { cost: 2, from: 2 },
    troll: { cost: 6, from: 3, max: 3 },
    dragon: { cost: 30, boss: true },
  },
  bossEvery: 4,
  budget: (n, players) => (8 + 7 * n) * (0.7 + 0.3 * players),
  every: (n) => 420 - 40 * n,
};

type Gun = 'pistol' | 'shotgun' | 'rocket' | 'ice';
const GUN = {
  pistol: { cd: 320, dmg: 9, pellets: 1, spread: 0.06, speed: 18, range: 10, splash: 0 },
  shotgun: { cd: 650, dmg: 9, pellets: 6, spread: 0.5, speed: 16, range: 6, splash: 0 },
  rocket: { cd: 900, dmg: 50, pellets: 1, spread: 0, speed: 11, range: 9, splash: 1.8 },
  ice: { cd: 200, dmg: 7, pellets: 1, spread: 0.2, speed: 15, range: 8, splash: 0 },
};
type Item = Exclude<Gun, 'pistol'> | 'heal' | 'haste' | 'shield' | 'double';

interface Player extends Body {
  id: string;
  hp: number;
  score: number;
  gun: Gun;
  ammo: number;
  nextShot: number;
  knock: Knock;
  fx: Effects<EffectKind>;
  combo: Combo;
  items: number;
}

interface Monster extends Body {
  id: number;
  kind: FoeKind;
  hp: number;
  nextBite: number;
  knock: Knock;
  fx: Effects<EffectKind>;
  mind: Machine<'hunt' | 'windup', Monster> | null;
  stuck: Stuck;
  /** jammed in a door: it slips through the others for a moment */
  slips: boolean;
}

/** The round. `step` in the order of every arena game: spawn, players, shots, monsters, items. */
class Round {
  now = 0;
  rnd: () => number;
  map: GenMap;
  /** what shots and eyes go over */
  open: Grid;
  field: Int16Array;
  players: Player[];
  foes: Monster[] = [];
  shots: (Shot & { by: Player; gun: Gun })[] = [];
  boxes: (Pt & { id: number })[] = [];
  dangers: (Danger & { done: boolean })[] = [];
  waves: WaveDirector<FoeKind>;
  loot = new Loot<Item>({
    heal: { w: 20, behind: 1.5 },
    haste: { w: 15 },
    shield: { w: 15 },
    double: { w: 8, behind: 2 },
    shotgun: { w: 15 },
    ice: { w: 12, behind: 2 },
    rocket: { w: 5, behind: 3, pity: 8 },
  });
  places: ShuffleBag<Pt>;
  near = new SpatialHash<Pt & { id: number }>(2);
  nextId = 1;
  nextBox = 0;
  log: Record<string, number> = {};

  constructor(seed: number) {
    this.rnd = rng(seed);
    this.map = arena(seed, { w: 36, h: 22, cover: 0.12 });
    this.open = lowCover(this.map);
    this.field = new Int16Array(this.map.w * this.map.h);
    const free = freeTiles(this.map).map((i) => centreOf(this.map, i));
    this.places = new ShuffleBag(free, this.rnd);
    const mid = [...free].sort(
      (a, b) => Math.hypot(a.x - 18, a.y - 11) - Math.hypot(b.x - 18, b.y - 11),
    );
    this.players = ['ann', 'bob', 'cem', 'dua'].map((id, i) => ({
      id,
      x: mid[i * 3].x,
      y: mid[i * 3].y,
      r: PLAYER_R,
      hp: 100,
      score: 0,
      gun: 'pistol',
      ammo: 0,
      nextShot: 0,
      knock: noKnock(),
      fx: new Effects(EFFECTS),
      combo: new Combo(),
      items: 0,
    }));
    this.waves = new WaveDirector(RULES, {
      players: this.players.length,
      rnd: this.rnd,
      waves: 5,
      breakMs: 2000,
      maxAlive: 30,
    });
  }

  get alive(): Player[] {
    return this.players.filter((p) => p.hp > 0);
  }

  count(what: string, n = 1) {
    this.log[what] = (this.log[what] ?? 0) + n;
  }

  step() {
    this.now += DT * 1000;
    const { now } = this;
    for (const e of this.waves.step(now, this.foes.length)) {
      this.count(e.e);
      if (e.e === 'spawn') this.spawn(e.kind);
      if (e.e === 'clear')
        this.waves.report({
          health: this.players.reduce((a, p) => a + Math.max(0, p.hp), 0) / 400,
          downs: 4 - this.alive.length,
        });
      // the break: everybody is back
      if (e.e === 'clear') for (const p of this.players) p.hp = Math.max(p.hp, 60);
    }
    for (const p of this.alive) this.stepPlayer(p);
    this.stepShots();
    distances(
      this.map,
      this.alive.map((p) => tileOf(this.map, p.x, p.y)),
      this.field,
    );
    for (const f of this.foes) this.stepFoe(f);
    this.stepDangers();
    separate(
      this.foes.filter((f) => !f.slips),
      {
        fixed: this.alive,
        shift: (f, dx, dy) => slideMove(this.map, f, dx, dy, Math.min(f.r, 0.45)),
      },
    );
    this.foes = this.foes.filter((f) => f.hp > 0);
    this.stepBoxes();
  }

  spawn(kind: FoeKind) {
    const at = pickSpawn(this.map.spawns, this.alive, this.rnd, { min: 5, max: 16 });
    this.foes.push({
      id: this.nextId++,
      kind,
      x: at.x,
      y: at.y,
      r: FOE[kind].r,
      hp: FOE[kind].hp,
      nextBite: 0,
      knock: noKnock(),
      fx: new Effects(EFFECTS),
      stuck: new Stuck(),
      slips: false,
      mind:
        kind !== 'dragon'
          ? null
          : new Machine<'hunt' | 'windup', Monster>(
              {
                hunt: { step: (_, ms) => (ms > 3000 ? 'windup' : null) },
                // it stamps: everybody sees where, and has a second to get away
                windup: {
                  enter: (f) => {
                    const shape = { kind: 'circle', x: f.x, y: f.y, r: 3 } as const;
                    this.dangers.push({ shape, at: this.now, warn: 1000, live: 200, done: false });
                    this.count('stamp');
                  },
                  step: (_, ms) => (ms > 1300 ? 'hunt' : null),
                },
              },
              'hunt',
            ),
    });
  }

  /** What a phone would send: where to walk, where to shoot. */
  think(p: Player): { walk: [number, number]; aim: number | null } {
    const seen = this.foes.filter((f) => lineFree(this.open, p.x, p.y, f.x, f.y));
    const target = nearest(seen, p.x, p.y, 8);
    const aim = target ? Math.atan2(target.y - p.y, target.x - p.x) : null;
    const run = flee(p, [...this.foes, ...this.dangers.map((d) => d.shape as Pt & Body)], 2);
    if (run[0] || run[1]) {
      const a = freeHeading(this.map, p.x, p.y, Math.atan2(run[1], run[0]));
      return { walk: a === null ? [0, 0] : [Math.cos(a), Math.sin(a)], aim };
    }
    const box = nearest(this.boxes, p.x, p.y, 12);
    const way = box && findPath(this.map, p, box, { maxTiles: 300 });
    return { walk: way ? seek(p, way[0]) : [0, 0], aim };
  }

  stepPlayer(p: Player) {
    const { now } = this;
    for (const e of p.fx.step(now)) {
      this.count(`${e.e} ${e.kind}`);
      if (e.e === 'pulse' && e.kind === 'heal') p.hp = Math.min(100, p.hp + 5);
      if (e.e === 'pulse' && e.kind === 'burn') p.hp -= 2 * e.stacks;
    }
    const { walk, aim } = this.think(p);
    const v = 4 * p.fx.mod('speed', now) * DT;
    const [kx, ky] = stepKnock(p.knock, DT);
    slideMove(this.map, p, walk[0] * v + kx, walk[1] * v + ky, p.r);
    if (aim === null || now < p.nextShot) return;
    const g = GUN[p.gun];
    p.nextShot = now + g.cd / p.fx.mod('rate', now);
    const line = assistAim(p.x, p.y, shakyAim(aim, 0.5, this.rnd), this.foes, {
      range: g.range,
      cone: 0.15,
    });
    for (const s of volley(line, g, this.rnd))
      this.shots.push({
        ...shot({ id: this.nextId++, x: p.x, y: p.y, vx: s.vx, vy: s.vy, range: g.range }),
        by: p,
        gun: p.gun,
      });
    if (p.gun !== 'pistol' && --p.ammo <= 0) p.gun = 'pistol';
  }

  stepShots() {
    this.shots = this.shots.filter((s) => {
      const g = GUN[s.gun];
      const end = flyShot(s, DT, {
        wall: (x, y) => blockedAt(this.open, Math.floor(x), Math.floor(y)),
        targets: this.foes,
        skip: (f) => f.hp <= 0,
        onHit: (f) => {
          if (g.splash) return false;
          this.hurt(f, g.dmg, s.by, s);
          if (s.gun === 'ice') f.fx.add('slow', this.now, { by: s.by.id });
        },
      });
      if (end && g.splash) {
        this.count('boom');
        splash(this.foes, s.x, s.y, g.splash, (f, k) => {
          this.hurt(f, g.dmg * k, s.by, s);
          f.fx.add('burn', this.now, { by: s.by.id });
        });
      }
      return !end;
    });
  }

  hurt(f: Monster, dmg: number, by: Player | null, from: Pt) {
    if (f.hp <= 0) return;
    f.hp -= dmg;
    addKnock(f.knock, f, from, 2 / f.r / 4);
    if (f.hp > 0 || !by) return;
    this.count('kill');
    const best = Math.max(...this.players.map((p) => p.score));
    const pts = by.combo.hit(this.now, 10) * by.fx.mod('points', this.now);
    by.score += Math.round(pts * comeback(by.score, best));
  }

  stepFoe(f: Monster) {
    const { now } = this;
    for (const e of f.fx.step(now))
      if (e.e === 'pulse' && e.kind === 'burn') {
        this.count('burnt');
        this.hurt(f, 4 * e.stacks, this.players.find((p) => p.id === e.by) ?? null, f);
      }
    const victim = nearest(this.alive, f.x, f.y);
    if (!victim || f.hp <= 0) return;
    const still = f.mind?.step(f, now) === 'windup';
    const next = flowStep(this.map, this.field, f.x, f.y);
    const goal = next ? { x: next[0] + 0.5, y: next[1] + 0.5 } : victim;
    const [vx, vy] = still ? [0, 0] : seek(f, goal);
    const v = FOE[f.kind].speed * f.fx.mod('speed', now) * DT;
    const [kx, ky] = stepKnock(f.knock, DT);
    slideMove(this.map, f, vx * v + kx, vy * v + ky, Math.min(f.r, 0.45));
    const reaches = Math.hypot(victim.x - f.x, victim.y - f.y) <= f.r + PLAYER_R + 0.15;
    f.slips = f.stuck.see(f, now, !still && !reaches);
    if (!reaches || now < f.nextBite) return;
    f.nextBite = now + 900;
    this.bite(victim, FOE[f.kind].dmg, f);
  }

  bite(p: Player, dmg: number, from: Pt) {
    if (p.fx.absorb(this.now)) return;
    this.count('bite');
    p.hp -= dmg * p.fx.mod('taken', this.now);
    p.combo.break();
    addKnock(p.knock, p, from, 5);
    if (p.hp <= 0) this.count('down');
  }

  stepDangers() {
    for (const d of this.dangers)
      if (strikes(d, this.now - DT * 1000, this.now))
        for (const p of this.alive)
          if (inShape(d.shape, p.x, p.y, p.r)) {
            this.bite(p, 25, d.shape as Pt & Body);
            p.fx.add('dizzy', this.now);
          }
    this.dangers = this.dangers.filter((d) => dangerAt(d, this.now).state !== 'gone');
  }

  stepBoxes() {
    if (this.now >= this.nextBox && this.boxes.length < 6) {
      this.nextBox = this.now + 1500;
      this.boxes.push({ ...this.places.next(), id: this.nextId++ });
    }
    this.near.fill(this.boxes);
    const order = [...this.players].sort((a, b) => b.score - a.score);
    for (const p of this.alive)
      for (const b of this.near.near(p.x, p.y, 0.7)) {
        if (!this.near.remove(b)) continue;
        this.boxes.splice(this.boxes.indexOf(b), 1);
        p.items++;
        const item = this.loot.roll(this.rnd, {
          who: p.id,
          behind: behindOf(order.indexOf(p) + 1, order.length),
          not: p.gun === 'pistol' ? [] : [p.gun],
        })!;
        this.count(`item ${item}`);
        if (item === 'shotgun' || item === 'rocket' || item === 'ice') {
          p.gun = item;
          p.ammo = 8;
        } else p.fx.add(item, this.now);
      }
  }
}

/** Plays until the waves are over (or everybody is down, or it takes far too long). */
function play(seed: number, check?: (r: Round) => void): Round {
  const r = new Round(seed);
  while (r.waves.phase !== 'over' && r.alive.length && r.now < 600_000) {
    r.step();
    check?.(r);
  }
  return r;
}

test('sandbox: five waves on a generated arena, played to the end by four bots', () => {
  const sum: Record<string, number> = {};
  let won = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = play(seed, (q) => {
      for (const b of [...q.alive, ...q.foes])
        assert.equal(bodyBlocked(q.map, b.x, b.y, Math.min(b.r, 0.45)), false, 'in a wall');
      assert.ok(q.foes.length <= 30);
    });
    assert.ok(r.now < 600_000, `seed ${seed}: nobody got stuck`);
    if (r.waves.phase === 'over') {
      won++;
      assert.equal(r.log.clear, 5);
      assert.equal(r.log.wave, 5);
      assert.equal(r.log.kill, r.log.spawn);
    }
    assert.ok(
      r.players.some((p) => p.score > 0),
      `seed ${seed}: points`,
    );
    for (const [k, n] of Object.entries(r.log)) sum[k] = (sum[k] ?? 0) + n;
  }
  assert.ok(won >= 2 && won <= 11, `a fair fight: ${won} of 12 won`);
  // every part took part
  for (const k of [
    'kill',
    'bite',
    'boom',
    'burnt',
    'stamp',
    'item rocket',
    'item ice',
    'item heal',
  ])
    assert.ok(sum[k] > 0, `${k}: ${JSON.stringify(sum)}`);
  for (const k of ['pulse heal', 'end haste', 'guard shield'])
    assert.ok(sum[k] > 0, `${k}: ${JSON.stringify(sum)}`);
});

test('sandbox: the same seed plays the same round, to the last digit', () => {
  const end = (seed: number) => {
    const r = play(seed);
    return { now: r.now, log: r.log, at: r.players.map((p) => [p.x, p.y, p.hp, p.score]) };
  };
  assert.deepEqual(end(3), end(3));
  assert.notDeepEqual(end(3), end(4));
});

test('sandbox: far faster than real time', () => {
  const t0 = performance.now();
  const r = play(5);
  // some hundred times faster; a server runs several rooms beside each other
  assert.ok(performance.now() - t0 < r.now / 5, `${performance.now() - t0} ms for ${r.now} ms`);
});

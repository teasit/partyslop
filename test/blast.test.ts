// Bombenstimmung: the arena (map, movement, bombs, flames, items, ghosts, sudden death), the
// game around it (one or two arenas, ladder) and a game over the network with bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  F_BUBBLE,
  blastArea,
  buildArena,
  buildFeats,
  cross,
  nukeArea,
  decodeTiles,
  encodeTiles,
  isPillarSpot,
  itemCode,
  rng,
  spawns,
  spiral,
  BASIC_KIT,
  BELT0,
  BTN_A,
  BTN_B,
  CRATE,
  DEFAULT_ITEMS,
  DIRS,
  FLAME_MS,
  FLOOR,
  FUSE_MS,
  LAVA,
  LAYOUTS,
  MAPS,
  PILLAR,
  PORTAL0,
  SUDDEN_FILL_MS,
  TICK_MS,
  type Kit,
  type Layout,
  type MapKind,
} from '../shared/games/blast.ts';
import blastDef from '../server/games/blast/index.ts';
import { Arena, type ArenaEvent } from '../server/games/blast/arena.ts';
import { botPad, type BotState } from '../server/games/blast/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;

/** An arena without crates (only pillars), players on the given tiles. */
function arena(
  at: [number, number][],
  {
    layout = 'small' as Layout,
    kit = {} as Partial<Kit>,
    items = [] as string[],
    ghosts = true,
    teams = null as (number | null)[] | null,
    endsAt = 1e15,
    suddenAt = 1e15,
  } = {},
) {
  const pids = at.map((_, i) => `p${i}`);
  const a = new Arena({
    id: 0,
    layout,
    seed: 1,
    pids,
    kit: { ...BASIC_KIT, ...kit },
    items: items as never,
    ghosts,
    endsAt,
    suddenAt,
    teamOf: teams ? (pid) => teams[pids.indexOf(pid)] : undefined,
  });
  for (let i = 0; i < a.tiles.length; i++) if (a.tiles[i] === CRATE) a.tiles[i] = FLOOR;
  at.forEach(([x, y], i) => {
    a.players[i].x = x;
    a.players[i].y = y;
  });
  return a;
}

/** Runs the arena for `ms` (from `t0`), collecting the events. */
function run(a: Arena, t0: number, ms: number): { now: number; ev: ArenaEvent[] } {
  const ev: ArenaEvent[] = [];
  let now = t0;
  for (let t = 0; t < ms; t += TICK_MS) {
    now += TICK_MS;
    ev.push(...a.step(DT, now));
  }
  return { now, ev };
}

// ------------------------------------------------------------------ the map

test('blast: arenas are the same for the same seed, pillars where they belong, spawns free', () => {
  for (const layout of Object.keys(LAYOUTS) as Layout[]) {
    const m1 = buildArena(42, layout);
    const m2 = buildArena(42, layout);
    assert.deepEqual(m1.tiles, m2.tiles, `${layout} deterministic`);
    assert.notDeepEqual(buildArena(43, layout).tiles, m1.tiles);
    const { w, h } = LAYOUTS[layout];
    assert.equal(m1.tiles.length, w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        assert.equal(
          m1.tiles[y * w + x] === PILLAR,
          isPillarSpot(x, y, w, h),
          `${layout} ${x},${y}`,
        );
    const crates = m1.tiles.filter((t) => t === CRATE).length;
    assert.ok(crates > w * h * 0.25, `${layout}: plenty of crates (${crates})`);
    for (const [x, y] of spawns(layout)) {
      assert.equal(m1.tiles[y * w + x], FLOOR, `${layout}: spawn ${x},${y} free`);
      // at least one free neighbour to get away from the first bomb
      const free = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].filter(([dx, dy]) => m1.tiles[(y + dy) * w + x + dx] === FLOOR);
      assert.ok(free.length >= 1, `${layout}: room next to ${x},${y}`);
    }
    assert.equal(
      new Set(spawns(layout).map(([x, y]) => `${x},${y}`)).size,
      8,
      'eight different spawns',
    );
  }
  const t = buildArena(7, 'wide').tiles;
  assert.deepEqual(decodeTiles(encodeTiles(t)), t);
});

test('blast: the walls of sudden death cover every free tile once, from the outside in', () => {
  for (const layout of Object.keys(LAYOUTS) as Layout[]) {
    const { w, h } = LAYOUTS[layout];
    const s = spiral(w, h);
    assert.equal(new Set(s).size, s.length, 'no tile twice');
    let free = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!isPillarSpot(x, y, w, h)) free++;
    assert.equal(s.length, free);
    // the first wall is in the corner, the last one in the middle
    assert.equal(s[0], w + 1);
    const last = s[s.length - 1];
    const lx = last % w,
      ly = Math.floor(last / w);
    assert.ok(
      Math.abs(ly - (h - 1) / 2) < 1.5 && lx > 2 && lx < w - 3,
      `${layout}: ends on the middle row (${lx},${ly})`,
    );
  }
});

test('blast: a flame cross stops at pillars, burns the first crate (or all with the drill)', () => {
  const w = 7,
    h = 7;
  const tiles = new Uint8Array(w * h);
  tiles[3 * w + 5] = CRATE;
  tiles[3 * w + 6] = CRATE;
  tiles[1 * w + 3] = PILLAR;
  const stop = (pierce: boolean) => (i: number) =>
    (tiles[i] === PILLAR ? 'stop' : tiles[i] === CRATE ? (pierce ? 'pass' : 'hit') : 'pass') as
      'stop' | 'hit' | 'pass';
  const set = (pierce: boolean) => new Set(cross(w, h, 3, 3, 3, stop(pierce)).map(([i]) => i));
  const c = set(false);
  assert.ok(c.has(3 * w + 3) && c.has(3 * w + 4) && c.has(3 * w + 5));
  assert.ok(!c.has(3 * w + 6), 'stopped by the first crate');
  assert.ok(
    c.has(2 * w + 3) && !c.has(1 * w + 3) && !c.has(0 * w + 3),
    'stopped before the pillar',
  );
  assert.ok(c.has(6 * w + 3), 'down to range 3');
  assert.ok(set(true).has(3 * w + 6), 'the drill goes on');
});

// ------------------------------------------------------------------ moving

test('blast: tile by tile – a nudge walks one tile, turning back, holding goes on, walls stop', () => {
  const a = arena([[1, 1]]);
  const p = a.players[0];
  // a flick shorter than a tick: still one whole tile
  a.pad('p0', 1, 0, 0);
  a.pad('p0', 0, 0, 0);
  run(a, 0, 1000);
  assert.equal(p.x, 2, `one tile (${p.x})`);
  assert.equal(p.y, 1);
  // a nudge right, then left while still more on the old tile: back to x = 2
  a.pad('p0', 1, 0, 0);
  let { now } = run(a, 0, TICK_MS);
  assert.ok(p.x > 2 && p.x < 2.5, `on the way (${p.x})`);
  a.pad('p0', -1, 0, 0);
  a.pad('p0', 0, 0, 0);
  ({ now } = run(a, now, 1000));
  assert.equal(p.x, 2, 'turned back');
  // past the middle, the other way is ignored: it arrives at x = 3 first
  a.pad('p0', 1, 0, 0);
  ({ now } = run(a, now, 200));
  assert.ok(p.x > 2.5 && p.x < 3, `past the middle (${p.x})`);
  a.pad('p0', -1, 0, 0);
  a.pad('p0', 0, 0, 0);
  ({ now } = run(a, now, 1000));
  assert.equal(p.x, 3, 'went on to the next tile');
  // holding: several tiles, always ending in a middle; up is the border
  a.pad('p0', 1, 0, 0);
  ({ now } = run(a, now, 700));
  a.pad('p0', 0, 0, 0);
  ({ now } = run(a, now, 1000));
  assert.ok(p.x >= 5 && Number.isInteger(p.x), `walked on (${p.x})`);
  a.pad('p0', 0, -1, 0);
  ({ now } = run(a, now, 400));
  assert.equal(p.y, 1, 'the border');
  // a diagonal stick in a corridor: right is a pillar, so it goes down the column
  p.x = 1;
  p.y = 2;
  a.pad('p0', 0.8, 0.6, 0);
  ({ now } = run(a, now, 200));
  assert.equal(p.x, 1, 'right is a pillar');
  assert.ok(p.y > 2.3, `went down the column instead (${p.y})`);
});

test('blast: a late stick counts from when it was turned – the corner, the stop, the bomb', () => {
  // walking right along the top corridor; `ago` ms before the message arrives the player …
  const walkTo = (x: number) => {
    const a = arena([[1, 1]]);
    const p = a.players[0];
    let now = 1e6;
    a.pad('p0', 1, 0, 0);
    while (p.x < x) a.step(DT, (now += TICK_MS));
    return { a, p, now };
  };
  // … pushed the stick down, just before the middle of tile 3 (a free column): with the way the
  // message took, the figure is past it by now – and would only turn at tile 5
  {
    const { a, p, now } = walkTo(3.15);
    a.pad('p0', 0, 1, 0, now - 100);
    const { now: t } = run(a, now, 400);
    assert.equal(p.x, 3, 'took the corner it was steered into');
    assert.ok(p.y > 1.5, `and walked on down (${p.y})`);
    // the same message without its time: past the corner
    const late = walkTo(3.15);
    late.a.pad('p0', 0, 1, 0);
    run(late.a, late.now, 400);
    assert.ok(late.p.x > 3, 'without the time of the turn the corner is missed');
    assert.ok(t > now);
  }
  // … let go: the figure stops on the tile it was on, not one further
  {
    const { a, p, now } = walkTo(3.15);
    a.pad('p0', 0, 0, 0, now - 100);
    run(a, now, 400);
    assert.equal(p.x, 3, 'stopped where the stick was let go');
  }
  // … an input far in the past is only made up for as far as MAX_CREDIT goes
  {
    const { a, p, now } = walkTo(4.9);
    a.pad('p0', 0, 1, 0, now - 5000);
    run(a, now, 600);
    assert.equal(p.x, 5, 'no way back over a whole tile');
  }
  // … pressed A on tile 3 and walked on: the bomb lies where the button was pressed
  {
    const { a, now } = walkTo(3.55);
    a.pad('p0', 1, 0, BTN_A, now - 100);
    a.step(DT, now + TICK_MS);
    assert.deepEqual([a.bombs[0]?.x, a.bombs[0]?.y], [3, 1], 'where the player stood');
    assert.ok(a.bombs[0].inside.has('p0'), 'and they may walk off it');
  }
});

test('blast: bombs – walk off the own bomb, never back on, it goes off in a cross', () => {
  // r stands two tiles below the bomb, q four tiles to the right
  const a = arena(
    [
      [1, 1],
      [5, 1],
      [1, 3],
    ],
    { kit: { range: 2 } },
  );
  const [p, q, r] = a.players;
  const all: ArenaEvent[] = [];
  let now = 0;
  const go = (ms: number) => {
    const res = run(a, now, ms);
    now = res.now;
    all.push(...res.ev);
  };
  a.pad('p0', 0, 0, BTN_A);
  go(TICK_MS);
  assert.equal(a.bombs.length, 1);
  // a second press with one bomb only: nothing
  a.pad('p0', 0, 0, 0);
  a.pad('p0', 0, 0, BTN_A);
  go(TICK_MS);
  assert.equal(a.bombs.length, 1);
  a.pad('p0', 1, 0, 0);
  go(600);
  assert.ok(p.x > 2.5, 'walked off the bomb');
  a.pad('p0', -1, 0, 0);
  go(600);
  assert.ok(p.x >= 2 && p.x < 2.2, `can't walk back onto it (${p.x})`);
  // out of range: right to x = 5, then down the column
  a.pad('p0', 1, 0, 0);
  go(800);
  a.pad('p0', 0, 1, 0);
  go(600);
  a.pad('p0', 0, 0, 0);
  go(FUSE_MS);
  assert.ok(all.some((e) => e.e === 'boom'));
  assert.ok(p.alive, `p is safe (${p.x},${p.y})`);
  assert.ok(q.alive, 'q at distance 4 is safe');
  assert.ok(!r.alive && r.by === 'p0' && r.how === 'flame', 'r was in the cross');
  assert.equal(p.kills, 1);
  assert.equal(a.flames.size, 0, 'the flames are out again');
});

test('blast: crates burn, leave floor or an item; chains set off each other at once', () => {
  const a = arena(
    [
      [1, 1],
      [9, 9],
    ],
    { kit: { range: 3, bombs: 3 }, items: ['bomb'] },
  );
  a.rnd = () => 0; // every crate drops (the first item)
  const w = a.w;
  a.tiles[1 * w + 4] = CRATE;
  a.bombs.push(
    {
      id: 1,
      owner: 'p1',
      x: 5,
      y: 3,
      range: 2,
      pierce: false,
      nuke: false,
      explodeAt: 1e12,
      inside: new Set(),
      slide: -1,
      belt: -1,
    },
    {
      id: 2,
      owner: 'p1',
      x: 5,
      y: 5,
      range: 2,
      pierce: false,
      nuke: false,
      explodeAt: 1e12,
      inside: new Set(),
      slide: -1,
      belt: -1,
    },
    {
      id: 3,
      owner: 'p0',
      x: 3,
      y: 3,
      range: 3,
      pierce: false,
      nuke: false,
      explodeAt: 100,
      inside: new Set(),
      slide: -1,
      belt: -1,
    },
  );
  const { ev } = run(a, 0, 200);
  assert.equal(a.bombs.length, 0, 'all three went off');
  const chain = ev.find((e) => e.e === 'chain');
  assert.ok(chain && chain.e === 'chain' && chain.pid === 'p0' && chain.n === 3);
  // the crate at (4,1) is not in the cross of (3,3) – it stands
  assert.equal(a.tiles[1 * w + 4], CRATE);
  a.tiles[3 * w + 1] = CRATE;
  a.bombs.push({
    id: 4,
    owner: 'p0',
    x: 3,
    y: 3,
    range: 3,
    pierce: false,
    nuke: false,
    explodeAt: 300,
    inside: new Set(),
    slide: -1,
    belt: -1,
  });
  run(a, 200, 150);
  assert.equal(a.tiles[3 * w + 1], CRATE, 'still a crate while it burns');
  run(a, 350, FLAME_MS + 100);
  assert.equal(a.tiles[3 * w + 1], itemCode('bomb'), 'an item where the crate was');
});

test('blast: items – pick up, bubble saves once, boots kick bombs, detonator', () => {
  const a = arena(
    [
      [1, 1],
      [9, 1],
    ],
    { kit: { bombs: 2 } },
  );
  const [p, q] = a.players;
  const w = a.w;
  a.tiles[1 * w + 2] = itemCode('range');
  a.tiles[1 * w + 3] = itemCode('bubble');
  a.tiles[1 * w + 4] = itemCode('boots');
  a.tiles[1 * w + 5] = itemCode('fuse');
  a.pad('p0', 1, 0, 0);
  let { now, ev } = run(a, 0, 1500);
  assert.equal(p.kit.range, 3);
  assert.ok(p.kit.bubble && p.kit.boots && p.kit.fuse);
  assert.equal(ev.filter((e) => e.e === 'pickup').length, 4);
  // the bubble: a bomb next to p pops it, p lives
  a.pad('p0', 0, 0, 0);
  const tx = Math.round(p.x);
  p.x = tx;
  a.bombs.push({
    id: 9,
    owner: 'p1',
    x: tx + 1,
    y: 1,
    range: 1,
    pierce: false,
    nuke: false,
    explodeAt: now + 10,
    inside: new Set(),
    slide: -1,
    belt: -1,
  });
  ({ now, ev } = run(a, now, 100));
  assert.ok(p.alive && !p.kit.bubble && p.popped);
  assert.ok(ev.some((e) => e.e === 'pop'));
  ({ now } = run(a, now, FLAME_MS + 100));
  // boots: walk against a bomb → it slides until the next obstacle (q at x = 9)
  q.x = 11;
  a.bombs.push({
    id: 10,
    owner: 'p1',
    x: tx + 1,
    y: 1,
    range: 1,
    pierce: false,
    nuke: false,
    explodeAt: now + 5000,
    inside: new Set(),
    slide: -1,
    belt: -1,
  });
  a.pad('p0', 1, 0, 0);
  ({ now } = run(a, now, 800));
  const b = a.bombs.find((x) => x.id === 10)!;
  assert.equal(b.slide, -1);
  assert.equal(b.x, 10, `stopped in front of q (${b.x})`);
  // the detonator: B sets off the own bomb at once
  a.pad('p0', 0, 0, 0);
  p.x = 1;
  p.y = 3;
  a.pad('p0', 0, 0, BTN_A);
  ({ now } = run(a, now, TICK_MS));
  a.pad('p0', 0, 0, 0);
  ({ now } = run(a, now, TICK_MS));
  assert.equal(a.bombs.filter((x) => x.owner === 'p0').length, 1);
  a.pad('p0', 0, 0, BTN_B);
  ({ now, ev } = run(a, now, TICK_MS * 2));
  assert.equal(a.bombs.filter((x) => x.owner === 'p0').length, 0, 'detonated');
  assert.ok(!p.alive, '… on the own head');
  assert.equal(p.by, null);
});

test('blast: ghosts float over everything and drop one gift; the last one standing wins', () => {
  const a = arena(
    [
      [1, 1],
      [9, 1],
      [1, 9],
    ],
    { items: ['range'] },
  );
  const [p, q, r] = a.players;
  const ev: ArenaEvent[] = [];
  a.out(q, 'p0', 'flame', ev);
  assert.ok(q.ghost && !q.alive);
  q.x = 9;
  q.y = 1;
  a.pad('p1', 0, 1, 0);
  run(a, 0, 500);
  assert.ok(q.y > 2.5, 'floats through the pillars');
  a.pad('p1', 0, 0, 0);
  q.x = 9;
  q.y = 3;
  a.pad('p1', 0, 0, BTN_A);
  let { now, ev: ev2 } = run(a, 1000, TICK_MS);
  assert.ok(ev2.some((e) => e.e === 'gift'));
  assert.equal(a.tiles[3 * a.w + 9], itemCode('range'));
  assert.equal(q.gift, false);
  a.out(r, null, 'wall', ev);
  ({ now, ev: ev2 } = run(a, now, TICK_MS));
  assert.ok(a.over);
  assert.deepEqual(a.winners, ['p0']);
  assert.equal(a.places.get('p0'), 1);
  assert.equal(a.places.get('p2'), 2, 'out later → better place');
  assert.equal(a.places.get('p1'), 3);
  assert.ok(p.alive);
});

test('blast: teams win together; time up → the survivors share the win', () => {
  const a = arena(
    [
      [1, 1],
      [9, 1],
      [1, 9],
      [9, 9],
    ],
    { teams: [0, 1, 0, 1] },
  );
  const ev: ArenaEvent[] = [];
  a.out(a.players[1], 'p0', 'flame', ev);
  a.out(a.players[2], 'p0', 'flame', ev);
  assert.equal(a.players[0].kills, 1, 'no point for a teammate');
  run(a, 0, TICK_MS);
  assert.ok(!a.over, 'both teams still in');
  a.out(a.players[3], 'p0', 'flame', ev);
  run(a, 0, TICK_MS);
  assert.ok(a.over);
  assert.deepEqual([...a.winners].sort(), ['p0', 'p2'], 'the whole team wins');

  const b = arena(
    [
      [1, 1],
      [9, 1],
      [1, 9],
    ],
    { endsAt: 1000 },
  );
  b.out(b.players[2], null, 'sleep', []);
  run(b, 900, 200);
  assert.ok(b.over);
  assert.deepEqual(b.winners, ['p0', 'p1']);
  assert.equal(b.places.get('p2'), 3);
});

test('blast: sudden death walls close in and crush whoever stands there', () => {
  const a = arena(
    [
      [1, 1],
      [9, 5],
    ],
    { suddenAt: 0 },
  );
  const { ev } = run(a, 0, 400);
  assert.ok(ev.some((e) => e.e === 'sudden'));
  assert.equal(a.tiles[a.w + 1], PILLAR, 'the first wall is in the corner');
  assert.ok(!a.players[0].alive && a.players[0].how === 'wall');
  assert.ok(a.over && a.winners[0] === 'p1');
  // the whole arena fills in time
  const b = arena([[1, 1]], { suddenAt: 0 });
  b.sudden(SUDDEN_FILL_MS - 1000, []);
  assert.ok(b.wallIdx < b.wall.length);
  b.sudden(SUDDEN_FILL_MS + 1, []);
  assert.equal(b.wallIdx, b.wall.length);
});

// ------------------------------------------------------------------ maps, features, the nuke

/** Can every tile that is neither a pillar nor lava be reached? */
function allReachable(w: number, h: number, tiles: Uint8Array, feats: Uint8Array): boolean {
  const open = (i: number) => tiles[i] !== PILLAR && feats[i] !== LAVA;
  const all = [...tiles.keys()].filter(open);
  const seen = new Set([all[0]]);
  const queue = [all[0]];
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w;
    for (const [dx, dy] of DIRS) {
      const n = i + dy * w + dx;
      if (x + dx < 0 || x + dx >= w || n < 0 || n >= w * h) continue;
      if (!seen.has(n) && open(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === all.length;
}

test('blast: maps – features are fair, off the spawns, never under crates, lava never cuts the arena', () => {
  for (const layout of Object.keys(LAYOUTS) as Layout[]) {
    const { w, h } = LAYOUTS[layout];
    const mirror = (i: number) => w * h - 1 - i;
    for (let seed = 1; seed <= 25; seed++) {
      // classic: no features, the same arena as always
      const c = buildArena(seed, layout, undefined, 'classic');
      assert.ok(c.feats.every((f) => f === 0));
      assert.deepEqual(c.tiles, buildArena(seed, layout).tiles);
      for (const map of MAPS.filter((m) => m !== 'classic')) {
        const m = buildArena(seed, layout, undefined, map);
        assert.deepEqual(m.feats, buildFeats(seed, layout, map), 'deterministic');
        const at = [...m.feats.keys()].filter((i) => m.feats[i]);
        assert.ok(at.length >= 4, `${map} ${layout} #${seed}: features (${at.length})`);
        for (const i of at) {
          const x = i % w,
            y = Math.floor(i / w);
          assert.notEqual(m.tiles[i], PILLAR, `${map}: not on a pillar`);
          assert.notEqual(m.tiles[i], CRATE, `${map}: no crate on a feature`);
          for (const [sx, sy] of spawns(layout))
            assert.ok(
              Math.abs(sx - x) + Math.abs(sy - y) >= 3,
              `${map}: off the spawn ${sx},${sy}`,
            );
          const f = m.feats[i];
          if (map === 'industry') {
            // a belt has a twin mirrored through the centre, running the other way
            assert.ok(f >= BELT0 && f < BELT0 + 4);
            assert.equal(m.feats[mirror(i)], BELT0 + ((f - BELT0 + 2) % 4));
          } else if (map === 'volcano') {
            assert.equal(f, LAVA);
            assert.equal(m.feats[mirror(i)], LAVA);
          } else {
            // every teleporter has exactly one other end
            assert.ok(f >= PORTAL0 && f < PORTAL0 + 4);
            assert.equal(at.filter((j) => m.feats[j] === f).length, 2);
          }
        }
        if (map === 'volcano')
          assert.ok(allReachable(w, h, m.tiles, m.feats), `volcano ${layout} #${seed} connected`);
      }
    }
  }
});

test('blast: belts carry players, bombs and items; walking along is faster, against slower', () => {
  const belt = (a: Arena, x0: number, x1: number, y: number, dir: number) => {
    for (let x = x0; x <= x1; x++) a.feats[y * a.w + x] = BELT0 + dir;
    a.belts = true;
  };
  // standing still: carried to the end of the belt (3 tiles at BELT_SPEED), facing unchanged
  let a = arena([[3, 1]]);
  belt(a, 3, 5, 1, 3);
  let r = run(a, 0, 2000);
  assert.deepEqual([a.players[0].x, a.players[0].y], [6, 1]);
  assert.equal(a.players[0].dir, 0, 'a rider keeps facing where they looked');
  assert.equal(a.players[0].moving, false);
  // walking along a belt is faster than walking, against it slower
  const walked = (dir: number | null, stick: number) => {
    const b = arena([[3, 1]]);
    if (dir !== null) belt(b, 3, 9, 1, dir);
    b.pad('p0', stick, 0, 0);
    run(b, 0, 500);
    return b.players[0].x - 3;
  };
  const plain = walked(null, 1);
  assert.ok(walked(3, 1) > plain * 1.4, `along: ${walked(3, 1)} vs ${plain}`);
  assert.ok(walked(1, 1) < plain * 0.7, `against: ${walked(1, 1)} vs ${plain}`);
  // a bomb rides along and stops before a crate
  a = arena([[15, 9]]);
  belt(a, 3, 6, 1, 3);
  a.tiles[1 * a.w + 9] = CRATE;
  a.bombs.push({
    id: 1,
    owner: 'p0',
    x: 3,
    y: 1,
    range: 1,
    pierce: false,
    nuke: false,
    explodeAt: 1e15,
    inside: new Set(),
    slide: -1,
    belt: -1,
  });
  run(a, 0, 1000);
  assert.ok(a.bombs[0].x > 4 && a.bombs[0].x < 7, `riding: ${a.bombs[0].x}`);
  run(a, 1000, 1500);
  assert.deepEqual([a.bombs[0].x, a.bombs[0].y], [7, 1], 'off the end of the belt');
  // an item (a ghost's gift) moves one tile every BELT_ITEM_MS until the belt ends
  a = arena([[15, 9]]);
  belt(a, 3, 5, 1, 3);
  a.tiles[1 * a.w + 3] = itemCode('bomb');
  r = run(a, 0, 2000);
  assert.equal(a.tiles[1 * a.w + 3], FLOOR);
  assert.equal(a.tiles[1 * a.w + 6], itemCode('bomb'), 'the item ends up after the belt');
  assert.ok(r.now > 0);
});

test('blast: teleporters – arrive on one, come out of the other; not straight back', () => {
  const a = arena([[4, 1]]);
  const i = 1 * a.w + 5,
    j = 7 * a.w + 13;
  a.feats[i] = a.feats[j] = PORTAL0;
  a.portals.set(i, j).set(j, i);
  // a nudge to the right: onto the teleporter, out at (13, 7)
  a.pad('p0', 1, 0, 0);
  a.pad('p0', 0, 0, 0);
  let r = run(a, 0, 600);
  assert.deepEqual([a.players[0].x, a.players[0].y], [13, 7]);
  const warp = r.ev.find((e) => e.e === 'warp');
  assert.deepEqual(warp, { e: 'warp', pid: 'p0', from: [5, 1], to: [13, 7] });
  r = run(a, r.now, 600);
  assert.deepEqual([a.players[0].x, a.players[0].y], [13, 7], 'stays: no ping-pong');
  // step off and back on: back to (5, 1)
  a.pad('p0', 1, 0, 0);
  a.pad('p0', 0, 0, 0);
  r = run(a, r.now, 600);
  assert.deepEqual([a.players[0].x, a.players[0].y], [14, 7]);
  a.pad('p0', -1, 0, 0);
  a.pad('p0', 0, 0, 0);
  r = run(a, r.now, 600);
  assert.deepEqual([a.players[0].x, a.players[0].y], [5, 1]);
  // a bomb on the other end: no way through
  a.players[0].x = 4;
  a.players[0].warpLock = -1;
  a.bombs.push({
    id: 9,
    owner: 'p0',
    x: 13,
    y: 7,
    range: 1,
    pierce: false,
    nuke: false,
    explodeAt: 1e15,
    inside: new Set(),
    slide: -1,
    belt: -1,
  });
  a.pad('p0', 1, 0, 0);
  a.pad('p0', 0, 0, 0);
  run(a, r.now, 600);
  assert.deepEqual([a.players[0].x, a.players[0].y], [5, 1]);
});

test('blast: lava – walk in and you are out (nobody gets the kill); turn back in time and live', () => {
  let a = arena([
    [4, 1],
    [15, 9],
  ]);
  a.feats[1 * a.w + 5] = LAVA;
  a.pad('p0', 1, 0, 0);
  let r = run(a, 0, 600);
  const out = r.ev.find((e) => e.e === 'out');
  assert.deepEqual(out, { e: 'out', pid: 'p0', by: null, how: 'lava' });
  assert.deepEqual([a.players[0].x, a.players[0].y], [5, 1], 'in the middle of the pit');
  assert.equal(a.players[1].kills, 0);
  // a quick touch and back: still alive
  a = arena([[4, 1]]);
  a.feats[1 * a.w + 5] = LAVA;
  a.pad('p0', 1, 0, 0);
  r = run(a, 0, TICK_MS * 2);
  a.pad('p0', -1, 0, 0);
  run(a, r.now, 300);
  assert.ok(a.players[0].alive);
  assert.ok(a.players[0].x <= 4);
  // ghosts float over lava, and their gift never lands in it
  a = arena([[5, 1]], { items: ['bomb'] });
  a.feats[1 * a.w + 5] = LAVA;
  a.out(a.players[0], null, 'flame', []);
  a.pad('p0', 0, 0, BTN_A);
  r = run(a, 0, 100);
  assert.ok(!r.ev.some((e) => e.e === 'gift'));
  assert.ok(a.players[0].gift);
});

test('blast: the nuke – a plain cross at range 2, a round blast through crates and behind pillars', async () => {
  const none = () => 'pass' as const;
  const set = (t: [number, number][]) => new Set(t.map(([i]) => i));
  const w = 31,
    h = 19;
  assert.deepEqual(set(nukeArea(w, h, 15, 9, 2, () => false)), set(cross(w, h, 15, 9, 2, none)));
  // range 3: the cross with a filled diamond – 1 + 1 + 3 + 7 + 3 + 1 + 1 tiles
  const n3 = nukeArea(w, h, 15, 9, 3, () => false);
  assert.equal(n3.length, 17);
  assert.deepEqual(
    [...set(n3)]
      .map((i) => [(i % w) - 15, Math.floor(i / w) - 9])
      .sort((p, q) => p[1] - q[1] || p[0] - q[0]),
    [
      [0, -3],
      [0, -2],
      [-1, -1],
      [0, -1],
      [1, -1],
      [-3, 0],
      [-2, 0],
      [-1, 0],
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
      [0, 2],
      [0, 3],
    ],
  );
  assert.equal(blastArea(w, h, 15, 9, 3, true, none).length, 17);
  // in the arena: the nuke at (4, 5) with range 3
  const a = arena(
    [
      [15, 9],
      [4, 3],
      [5, 7],
    ],
    { kit: { range: 3, nuke: true } },
  );
  a.rnd = () => 0.99; // crates leave floor
  a.tiles[5 * a.w + 5] = CRATE;
  a.tiles[5 * a.w + 6] = CRATE;
  a.players[0].x = 4;
  a.players[0].y = 5;
  a.pad('p0', 0, 0, BTN_A);
  let r = run(a, 0, TICK_MS);
  assert.equal(a.bombs.length, 1);
  assert.equal(a.bombs[0].nuke, true);
  assert.equal(a.bombRows(0)[0][5], 1, 'the tick says it is a nuke');
  // walk away (far enough: up the open column 3 and along row 1)
  a.players[0].x = 15;
  a.players[0].y = 9;
  r = run(a, r.now, FUSE_MS + 100);
  const boom = r.ev.find((e) => e.e === 'boom');
  assert.ok(boom && boom.e === 'boom' && boom.nuke && boom.range === 3);
  // behind the pillar (4, 4): out; (5, 7) is outside the blast: alive
  assert.deepEqual(
    r.ev.filter((e) => e.e === 'out'),
    [{ e: 'out', pid: 'p1', by: 'p0', how: 'flame' }],
  );
  assert.ok(a.players[2].alive);
  // both crates in the row burned (a plain bomb burns only the first)
  run(a, r.now, FLAME_MS + 100);
  assert.equal(a.tiles[5 * a.w + 5], FLOOR);
  assert.equal(a.tiles[5 * a.w + 6], FLOOR);
  assert.equal(a.players[0].crates, 2);
  // rare, but in the crates by default (the lobby can turn it off)
  assert.ok(DEFAULT_ITEMS.includes('nuke'));
  const schema = await blastDef.settingsSchema!({ i18n: { t: (k: string) => k } } as never);
  const items = schema.find((f) => f.key === 'items') as { default: string[] };
  assert.ok(items.default.includes('nuke'));
  // the start kits are shown as their items: a bomb per bomb, a flame per range step
  const kit = schema.find((f) => f.key === 'startKit') as {
    iconOnly?: boolean;
    options: { value: string; icon?: string }[];
  };
  assert.equal(kit.iconOnly, true);
  assert.deepEqual(
    kit.options.map((o) => [o.value, o.icon]),
    [
      ['basic', '💣🔥🔥'],
      ['loaded', '💣💣💣🔥🔥🔥⚡👢'],
    ],
  );
  // starting with a bubble is for beginners: off by default
  const bubble = schema.find((f) => f.key === 'startBubble') as { default: boolean };
  assert.equal(bubble.default, false);
  const map = schema.find((f) => f.key === 'map') as { default: string };
  assert.equal(map.default, 'classic');
});

test('blast: bots play every map – never into lava', () => {
  for (const map of MAPS as readonly MapKind[]) {
    for (const seed of [3, 4]) {
      const pids = ['b0', 'b1', 'b2', 'b3'];
      const a = new Arena({
        id: 0,
        layout: 'small',
        map,
        seed,
        pids,
        kit: { ...BASIC_KIT },
        items: [...DEFAULT_ITEMS],
        ghosts: true,
        endsAt: 60_000,
        suddenAt: 30_000,
      });
      const rnd = rng(seed);
      const held = pids.map(() => 0);
      const ev: ArenaEvent[] = [];
      for (let now = TICK_MS, n = 0; now < 61_000 && !a.over; now += TICK_MS, n++) {
        if (n % 3 === 0) {
          const state: BotState = {
            w: a.w,
            h: a.h,
            tiles: a.tiles,
            feats: a.feats,
            order: a.order,
            rows: a.rows(now),
            bombs: a.bombRows(now),
            flames: a.flameRows(),
          };
          pids.forEach((pid, j) => {
            const pad = botPad({ ...state, nuke: a.players[j].kit.nuke }, j, rnd);
            held[j] = held[j] ? 0 : pad.b;
            a.pad(pid, pad.x, pad.y, held[j]);
          });
        }
        ev.push(...a.step(DT, now));
      }
      assert.ok(a.over, `${map} #${seed}: the round ends`);
      const lava = ev.filter((e) => e.e === 'out' && e.how === 'lava');
      assert.equal(lava.length, 0, `${map} #${seed}: nobody walked into lava`);
    }
  }
});

test('blast: the bot runs from its own bomb', () => {
  const a = arena([
    [1, 1],
    [9, 9],
  ]);
  const w = a.w;
  a.tiles[1 * w + 4] = CRATE;
  const state = (): BotState => ({
    w: a.w,
    h: a.h,
    tiles: a.tiles,
    order: a.order,
    rows: a.rows(0),
    bombs: a.bombRows(0),
    flames: a.flameRows(),
  });
  let now = 0;
  let bombs = 0;
  const rnd = rng(5);
  for (let i = 0; i < 200 && a.players[0].alive; i++) {
    const pad = botPad(state(), 0, rnd);
    a.pad('p0', pad.x, pad.y, pad.b);
    const r = run(a, now, 99);
    now = r.now;
    bombs += r.ev.filter((e) => e.e === 'boom' && e.owner === 'p0').length;
  }
  assert.ok(bombs >= 2, `the bot laid bombs (${bombs})`);
  assert.ok(a.players[0].alive, 'and survived them');
});

// ------------------------------------------------------------------ over the network

describe('blast over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('blast: one arena – views, ticks, pads, a bomb', { timeout: 30_000 }, async () => {
    const { host, room, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({
      t: 'start',
      gameId: 'blast',
      settings: {
        rounds: 1,
        roundTime: 90,
        arenas: 'auto',
        mix: 'ladder',
        final: false,
        items: ['bomb'],
        startKit: 'basic',
        startBubble: true,
        ghosts: true,
      },
    });
    const intro = await host.game('intro');
    assert.equal(intro.arenas, 1);
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.arenas.length, 1);
    assert.equal(play.arenas[0].layout, 'small');
    assert.equal(play.arenas[0].tiles.length, play.arenas[0].w * play.arenas[0].h);
    const me = phones[0];
    const pv = await me.ws.game('play');
    assert.equal(pv.me, me.pid);
    assert.equal(pv.arenaName, 'A');
    const tick = await host.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the TV');
    assert.equal(tick.t[0].p.length, 2);
    // startBubble: everybody starts with a bubble
    for (const row of tick.t[0].p) assert.ok(row[3] & F_BUBBLE, 'starts with a bubble');
    await me.ws.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the phone');
    // after the countdown: drop a bomb
    await sleep(Math.max(0, pv.goAt - Date.now()) + 100);
    me.ws.send({ t: 'game', a: 'pad', x: 'nonsense', b: 1 });
    me.ws.send({ t: 'game', a: 'pad', x: 0, y: 0, p: 0, b: 0 });
    const withBomb = await host.event(
      (e: Msg) => e.e === 'tick' && e.t[0].b.length === 1,
      3000,
      'a bomb',
    );
    assert.equal(withBomb.t[0].b[0][3], 2, 'range 2');
    // the picture on the phones: everybody in the arena sees the bomb go off
    for (const p of phones) {
      const boom = await p.ws.event(
        (e: Msg) => e.e === 'arena' && e.fx.e === 'boom',
        4000,
        'the explosion on every phone',
      );
      assert.equal(boom.fx.a, 0);
    }
    // the ping meter: every ping is answered at once
    me.ws.send({ t: 'ping', n: 7 });
    const pong = await me.ws.wait((m: Msg) => m.t === 'pong', 2000, 'pong');
    assert.equal(pong.n, 7);
    // emotes over the heads: one every 5 s per player – the second one right after is dropped
    const emote = room.emotes[0];
    assert.ok(emote, 'the test server has emotes');
    me.ws.send({ t: 'emote', id: emote.id });
    me.ws.send({ t: 'emote', id: emote.id });
    let emotes = 0;
    const count = (raw: Buffer) => {
      if (JSON.parse(String(raw)).t === 'emote') emotes++;
    };
    host.ws.on('message', count);
    await sleep(600);
    host.ws.off('message', count);
    assert.ok(emotes <= 1, `at most one emote got through (${emotes})`);
    host.close();
    for (const p of phones) p.ws.close();
  });

  test(
    'blast: 10 bots play a round in two arenas, the ladder moves them',
    { timeout: 150_000 },
    async () => {
      const names = Array.from({ length: 10 }, (_, i) => `Bot${i}`);
      const { host, phones } = await setupTable(srv, names);
      const brains = phones.map((p) =>
        createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.3 }),
      );
      phones.forEach((p, i) =>
        p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
      );
      // what happens on the TV (counted on the side: `wait` consumes messages)
      const seen = { boom: 0, out: 0, pickup: 0 };
      host.ws.on('message', (d) => {
        const m = JSON.parse(String(d));
        if (m.t === 'gameEvent' && m.data.e in seen) seen[m.data.e as keyof typeof seen]++;
      });
      host.send({
        t: 'start',
        gameId: 'blast',
        settings: {
          rounds: 2,
          roundTime: 90,
          arenas: 'auto',
          mix: 'ladder',
          final: false,
          items: ['bomb', 'range', 'mystery'],
          startKit: 'loaded',
          ghosts: true,
        },
      });
      const intro = await host.game('intro');
      assert.equal(intro.arenas, 2);
      host.send({ t: 'next' });
      const play = await host.game('play');
      assert.equal(play.arenas.length, 2);
      assert.deepEqual(
        play.arenas.map((a: Msg) => a.order.length),
        [5, 5],
      );
      assert.ok(play.arenas.every((a: Msg) => a.layout === 'square'));
      const brk = await host.game('break', () => true, 110_000);
      assert.equal(brk.results.length, 10);
      assert.ok(seen.boom >= 10, `the bots dropped bombs (${seen.boom} explosions)`);
      assert.ok(seen.out >= 2, `and blew each other up (${seen.out} out)`);
      // every arena has its winner(s) on place 1
      for (const a of [0, 1])
        assert.ok(brk.results.some((r: Msg) => r.arena === a && r.place === 1));
      assert.equal(brk.up.length, 2);
      assert.equal(brk.down.length, 2);
      host.send({ t: 'next' });
      const play2 = await host.game('play', () => true, 10_000);
      assert.equal(play2.round, 2);
      for (const pid of brk.up) assert.ok(play2.arenas[0].order.includes(pid), 'moved up to A');
      for (const pid of brk.down) assert.ok(play2.arenas[1].order.includes(pid), 'moved down to B');
      host.send({ t: 'abort' });
      await sleep(300);
      for (const b of brains) b.stop();
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});

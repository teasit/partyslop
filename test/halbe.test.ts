// Halbe-Halbe: the shapes, the knife, the points, the bot, and games over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, startServer, type Phone, type TestServer } from './helpers.ts';
import { FOODS, REACH, foodShape, inside, type Food } from '../shared/games/halbe-foods.ts';
import {
  BOARD,
  MIN_GAP,
  START,
  areaOf,
  bladeOf,
  clip,
  cutFood,
  moveEnds,
  offBy,
  percentOf,
  placeEnd,
  pointsOf,
  shareOf,
  type EndMove,
  type Ends,
  type Pt,
} from '../shared/games/halbe.ts';
import { cleanMoves } from '../server/games/halbe/index.ts';
import { fitting, halving } from '../server/games/halbe/bot.ts';

const near = (a: number, b: number, by: number, what = '') =>
  assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b} ± ${by}`);
const gap = ([a, b]: Ends) => Math.hypot(a.x - b.x, a.y - b.y);
const seeds = Array.from({ length: 40 }, (_, i) => 1 + i * 7919);
const everyFood = (fn: (f: Food) => void) => {
  for (const kind of FOODS) for (const seed of seeds) fn({ kind, seed });
};

/** Do two sides of the outline cross? */
function crosses(p: readonly Pt[]): boolean {
  const side = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < p.length; i++)
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % p.length]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  return false;
}

test('halbe: every piece of food lies on the board, in one piece, clear of the start', () => {
  everyFood((f) => {
    const { outline, holes } = foodShape(f);
    const what = `${f.kind} ${f.seed}`;
    const far = Math.max(
      ...outline.map(({ x, y }) => Math.max(Math.abs(x - 50), Math.abs(y - 50))),
    );
    near(far, REACH, 0.01, `${what}: as big as every other`);
    assert.ok(!crosses(outline), `${what}: the outline crosses itself`);
    const area = areaOf(outline);
    assert.ok(area > 350 && area < (2 * REACH) ** 2, `${what}: ${area}`);
    for (const h of holes)
      for (const { x, y } of h) assert.ok(inside(outline, x, y), `${what}: a hole outside`);
    const start = cutFood(f, START);
    assert.ok(start === 0 || start === 100, `${what}: nobody gets a cut for doing nothing`);
  });
});

test('halbe: the same seed is the same food, another one is not', () => {
  for (const kind of FOODS) {
    assert.deepEqual(foodShape({ kind, seed: 5 }).outline, foodShape({ kind, seed: 5 }).outline);
    const areas = new Set(
      seeds.map((seed) => areaOf(foodShape({ kind, seed }).outline).toFixed(2)),
    );
    assert.ok(areas.size > seeds.length / 2, `${kind}: ${areas.size} different ones`);
  }
});

const square = [
  { x: 20, y: 20 },
  { x: 80, y: 20 },
  { x: 80, y: 80 },
  { x: 20, y: 80 },
];
const hole = [
  { x: 30, y: 40 },
  { x: 40, y: 40 },
  { x: 40, y: 60 },
  { x: 30, y: 60 },
];

test('halbe: the cut is the whole line, and holes weigh nothing', () => {
  const plain = { outline: square, holes: [] };
  const down = (x: number): Ends => [
    { x, y: 45 },
    { x, y: 55 },
  ];
  near(shareOf(plain, bladeOf(down(50))), 0.5, 1e-9);
  near(shareOf(plain, bladeOf(down(35))), 0.25, 1e-9, 'the left piece');
  assert.equal(shareOf(plain, bladeOf(down(5))), 0);
  assert.equal(shareOf(plain, bladeOf(down(95))), 1);
  // (30 · 60 − 200) of (60 · 60 − 200)
  near(shareOf({ outline: square, holes: [hole] }, bladeOf(down(50))), 1600 / 3400, 1e-9);
  // which end is which doesn't matter
  const [a, b] = down(35);
  assert.equal(shareOf(plain, bladeOf([a, b])), shareOf(plain, bladeOf([b, a])));
  // lying flat: the upper piece comes first
  const flat: Ends = [
    { x: 80, y: 35 },
    { x: 10, y: 35 },
  ];
  near(shareOf(plain, bladeOf(flat)), 0.25, 1e-9, 'the upper piece');
});

test('halbe: both pieces together are the whole food, whatever the cut', () => {
  everyFood((f) => {
    const { outline } = foodShape(f);
    const w = f.seed;
    const blade = bladeOf([
      { x: 50 + Math.cos(w) * 20, y: 50 + Math.sin(w) * 20 },
      { x: 48 - Math.cos(w * 3) * 30, y: 53 - Math.sin(w * 3) * 30 },
    ]);
    const parts = areaOf(clip(outline, blade, -1)) + areaOf(clip(outline, blade, 1));
    near(parts, areaOf(outline), 1e-6, `${f.kind} ${f.seed}`);
  });
});

test('halbe: percent and points – what everybody sees is what counts', () => {
  assert.equal(percentOf(0.48349), 48.3);
  assert.equal(offBy(48.3), 1.7);
  assert.equal(offBy(51.7), 1.7);
  assert.equal(offBy(50), 0);
  assert.deepEqual([0, 0.1, 1.7, 9.9, 10, 40].map(pointsOf), [100, 99, 83, 1, 0, 0]);
});

test('halbe: the ends stay on the board and apart', () => {
  const other = { x: 50, y: 50 };
  assert.deepEqual(placeEnd(-20, 130, other), { x: 0, y: BOARD });
  assert.deepEqual(placeEnd(20, 30, other), { x: 20, y: 30 });
  for (const o of [other, { x: 0, y: 0 }, { x: 100, y: 50 }, { x: 3, y: 99 }])
    for (let k = 0; k < 24; k++) {
      const p = placeEnd(o.x + Math.cos(k) * (k % 5), o.y + Math.sin(k) * (k % 5), o);
      assert.ok(gap([p, o]) >= MIN_GAP - 1e-9, `${JSON.stringify([p, o])}`);
      assert.ok(p.x >= 0 && p.x <= BOARD && p.y >= 0 && p.y <= BOARD, JSON.stringify(p));
    }
  // both at once may cross where the other one was
  const both = moveEnds(START, [
    [0, 90, 93],
    [1, 10, 93],
  ]);
  assert.deepEqual(both, [START[1], START[0]]);
  assert.ok(
    gap(
      moveEnds(START, [
        [0, 40, 40],
        [1, 40, 40],
      ]),
    ) >=
      MIN_GAP - 1e-9,
  );
});

test('halbe: moves from a phone are checked', () => {
  assert.deepEqual(cleanMoves([[0, 5, 6]]), [[0, 5, 6]]);
  assert.deepEqual(cleanMoves([[1, -5, 600]]), [[1, 0, 100]]);
  for (const bad of [
    null,
    'x',
    {},
    [null],
    [[2, 1, 1]],
    [['0', 1, 1]],
    [[0, '1', 1]],
    [[0, NaN, 1]],
    [[0, 1]],
    [[0, 1, Infinity]],
  ])
    assert.deepEqual(cleanMoves(bad), [], JSON.stringify(bad));
  assert.deepEqual(
    cleanMoves([
      [0, 1, 1],
      [0, 9, 9],
      [1, 2, 2],
    ]),
    [[0, 1, 1]],
    'one move per end, two at most',
  );
});

test('halbe: every food can be halved from anywhere, and the bot knows how', () => {
  everyFood((f) => {
    const shape = foodShape(f);
    const p = { x: 50 + 50 * Math.cos(f.seed), y: 50 + 50 * Math.sin(f.seed) };
    const w = halving(shape, p);
    const q = { x: p.x + Math.cos(w) * 30, y: p.y + Math.sin(w) * 30 };
    near(shareOf(shape, bladeOf([p, q])), 0.5, 1e-4, `${f.kind} ${f.seed}`);
    const r = fitting(shape, p, 0);
    assert.ok(gap([p, r]) >= MIN_GAP, 'far enough apart');
    assert.ok(offBy(cutFood(f, [p, r])) <= 0.1, `${f.kind} ${f.seed}`);
  });
});

// ------------------------------------------------------------ over the network

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

/** Phones that aim at the first food; `teams`: who is in which one. */
async function table(names: string[], settings: object = {}, teams?: number[]) {
  const { host, phones } = await setupTable(srv, names);
  host.send({ t: 'select', gameId: 'halbe' });
  await host.wait((m) => m.t === 'room' && m.selectedGame === 'halbe');
  if (teams) {
    host.send({ t: 'teamMode', on: true });
    await host.wait((m) => m.t === 'room' && m.teams.enabled, 3000, 'teams on');
    host.send({ t: 'teamCount', n: Math.max(...teams) + 1 });
    phones.forEach((p, i) => p.ws.send({ t: 'team', team: teams[i] }));
    const all = (m: any) => phones.every((p, i) => m.teams.of[p.pid] === teams[i]);
    await host.wait((m) => m.t === 'room' && all(m), 3000, 'teams');
  }
  host.send({ t: 'start', gameId: 'halbe', settings: { rounds: 3, cutTime: 45, ...settings } });
  const intro = await host.game('intro');
  host.send({ t: 'next' });
  const aim = await host.game('aim');
  const close = () => {
    host.send({ t: 'lobby' });
    for (const p of phones) p.ws.close();
    host.close();
  };
  return { host, phones, intro, aim, close };
}
const send = (p: Phone, a: string, round: number, moves: unknown) =>
  p.ws.send({ t: 'game', a, round, moves });
const myAim = (p: Phone, pred: (d: any) => boolean = () => true) =>
  p.ws.game('aim', (d: any) => !!d.my && pred(d));

/** Two ends whose cut is `wobble` (rad) off the middle. */
const cutOf = (food: Food, wobble = 0): Ends => {
  const p = { x: 0, y: 40 };
  return [p, fitting(foodShape(food), p, wobble)];
};
const movesOf = (ends: Ends): EndMove[] => ends.map(({ x, y }, i): EndMove => [i, x, y]);

test('halbe: alone – both ends, three rounds, a record', { timeout: 30_000 }, async () => {
  const { host, phones, intro, aim, close } = await table(['Solo']);
  assert.deepEqual([intro.pairs, intro.singles, intro.alone], [false, true, true]);
  const [p] = phones;
  let { food } = aim;
  let score = 0;
  for (let round = 1; round <= 3; round++) {
    const mine = await myAim(p, (d) => d.round === round);
    assert.deepEqual(mine.my.mine, [0, 1]);
    assert.deepEqual(mine.my.ends, START);
    const ends = cutOf(food);
    send(p, 'aim', round, movesOf(cutOf(food, 0.2)));
    send(p, 'lock', round, movesOf(ends));
    const r = await host.game('result', (d: any) => d.round === round);
    assert.ok(offBy(r.crews[0].percent) <= 0.1, `${r.crews[0].percent}`);
    assert.equal(r.crews[0].percent, cutFood(food, r.crews[0].ends));
    assert.equal(r.crews[0].best, false, 'nobody to be better than');
    score += r.crews[0].points;
    assert.equal(r.crews[0].score, score);
    assert.deepEqual([r.record, r.last], [0, round === 3]);
    host.send({ t: 'next' });
    if (round < 3) ({ food } = await host.game('aim', (d: any) => d.round === round + 1));
  }
  const end = await host.wait((m) => m.t === 'view' && m.view?.screen === 'podium', 8000, 'podium');
  assert.ok(end);
  close();
});

test(
  'halbe: everybody alone – the same food, the nearest one wins, the best comes last',
  { timeout: 30_000 },
  async () => {
    const { host, phones, aim, close } = await table(['A1', 'A2', 'A3']);
    const [a, b, c] = phones;
    assert.equal(aim.crews.length, 3);
    for (const p of phones) assert.deepEqual((await myAim(p)).food, aim.food);
    send(a, 'lock', 1, movesOf(cutOf(aim.food, 0.12)));
    // not for this round, and nothing at all
    send(b, 'lock', 7, movesOf(cutOf(aim.food)));
    send(b, 'nope', 1, movesOf(cutOf(aim.food)));
    b.ws.send({ t: 'game', a: 'lock' });
    const one = await host.game('aim', (d: any) => d.crews.some((x: any) => x.done.length));
    assert.deepEqual(
      one.crews.map((x: any) => x.done),
      [[a.pid], [], []],
    );
    // locked is locked
    send(a, 'aim', 1, movesOf(cutOf(aim.food)));
    send(b, 'lock', 1, movesOf(cutOf(aim.food)));
    // c cuts through thin air
    send(c, 'lock', 1, [
      [0, 2, 2],
      [1, 90, 2],
    ]);
    const { crews } = await host.game('result');
    const [ra, rb, rc] = crews;
    assert.ok(offBy(ra.percent) > 0.5, 'the first cut counts');
    assert.deepEqual([rc.percent, rc.points], [null, 0]);
    assert.deepEqual(
      crews.map((x: any) => x.best),
      [false, true, false],
    );
    assert.equal(rb.points, pointsOf(offBy(rb.percent)) + 50);
    assert.deepEqual(
      crews.map((x: any) => x.turn),
      [1, 2, 0],
    );
    close();
  },
);

test('halbe: a pair – one end each, and they swap', { timeout: 30_000 }, async () => {
  const { host, phones, intro, aim, close } = await table(['T1', 'T2', 'T3'], {}, [0, 0, 1]);
  assert.deepEqual([intro.pairs, intro.singles, intro.alone], [true, true, false]);
  assert.deepEqual(
    aim.crews.map((c: any) => c.members.length),
    [2, 1],
  );
  const [a, b, c] = phones;
  const mine = (await myAim(a)).my;
  assert.deepEqual([mine.held, mine.mine], [[a.pid, b.pid], [0]]);
  assert.deepEqual((await myAim(b)).my.mine, [1]);
  assert.deepEqual((await myAim(c)).my.mine, [0, 1]);
  const [p, q] = cutOf(aim.food);
  // a moves both, but only the own end obeys; the partner sees it at once
  send(a, 'aim', 1, [
    [0, p.x, p.y],
    [1, 5, 5],
  ]);
  const e = await b.ws.event((x: any) => x.e === 'ends');
  assert.deepEqual(e.moves, [[0, p.x, p.y]]);
  send(a, 'lock', 1, [[0, p.x, p.y]]);
  const seen = await myAim(b, (d) => d.my.locked[0]);
  assert.deepEqual([seen.my.locked, seen.my.ends[1]], [[true, false], START[1]]);
  send(c, 'lock', 1, movesOf(cutOf(aim.food, 0.15)));
  send(b, 'lock', 1, [[1, q.x, q.y]]);
  const r = await host.game('result');
  assert.ok(offBy(r.crews[0].percent) <= 0.1, 'the cut runs through both ends');
  assert.ok(r.crews[0].best);
  host.send({ t: 'next' });
  assert.deepEqual((await myAim(a, (d) => d.round === 2)).my.mine, [1], 'the other end now');
  close();
});

test('halbe: a partner who leaves hands over their end', { timeout: 30_000 }, async () => {
  const { host, phones, close } = await table(['L1', 'L2'], {}, [0, 0]);
  const [a, b] = phones;
  await myAim(a);
  host.send({ t: 'kick', id: b.pid });
  const alone = await myAim(a, (d) => d.my.mine.length === 2);
  assert.deepEqual(alone.my.held, [a.pid, a.pid]);
  const ends = cutOf(alone.food);
  send(a, 'lock', 1, movesOf(ends));
  const r = await host.game('result');
  assert.ok(offBy(r.crews[0].percent) <= 0.1);
  close();
});

test('halbe: never more than two in a team', { timeout: 30_000 }, async () => {
  const { phones, aim, close } = await table(['M1', 'M2', 'M3', 'M4'], {}, [0, 0, 0, 1]);
  assert.deepEqual(
    aim.crews.map((c: any) => c.members.length),
    [2, 2],
  );
  for (const p of phones) assert.equal((await myAim(p)).my.mine.length, 1, 'one end each');
  close();
});

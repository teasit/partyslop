// Rauswurf!: board geometry, rules engine and one/two boards over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable } from './helpers.ts';
import { LudoEngine } from '../server/games/ludo/engine.ts';
import {
  GOAL_XY,
  HOME,
  HOUSE_XY,
  LAST,
  SEATS,
  SIZE,
  TRACK,
  TRACK_XY,
  absField,
  pickMove,
  seatsFor,
  tableSizes,
  type Seat,
} from '../shared/games/ludo.ts';

test('ludo: board geometry', () => {
  assert.equal(TRACK_XY.length, TRACK);
  const key = ([x, y]: [number, number]) => `${x},${y}`;
  const all = [...TRACK_XY, ...GOAL_XY.flat(), ...HOUSE_XY.flat()].map(key);
  assert.equal(new Set(all).size, all.length, 'no two fields share a cell');
  for (const [x, y] of TRACK_XY) assert.ok(x >= 0 && y >= 0 && x < SIZE && y < SIZE);
  // the track is a closed path of neighbouring cells
  for (let i = 0; i < TRACK; i++) {
    const [a, b] = [TRACK_XY[i], TRACK_XY[(i + 1) % TRACK]];
    assert.equal(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 1, `field ${i} → ${i + 1}`);
  }
  // every goal starts next to the field before the start field
  for (const s of SEATS) {
    const before = TRACK_XY[absField(s, TRACK - 1)];
    const g = GOAL_XY[s][0];
    assert.equal(Math.abs(before[0] - g[0]) + Math.abs(before[1] - g[1]), 1, `goal of seat ${s}`);
  }
  assert.deepEqual(TRACK_XY[0], [0, 4]);
  assert.deepEqual(TRACK_XY[10], [6, 0]);
});

test('ludo: tables and seats', () => {
  assert.deepEqual(tableSizes(2), [2]);
  assert.deepEqual(tableSizes(4), [4]);
  assert.deepEqual(tableSizes(5), [3, 2]);
  assert.deepEqual(tableSizes(7), [4, 3]);
  assert.deepEqual(tableSizes(8), [4, 4]);
  assert.deepEqual(seatsFor(2), [0, 2], 'two players sit opposite');
  assert.deepEqual(seatsFor(3), [0, 1, 2]);
});

/** A board where seat 0 is to move with the given pieces. */
function setup(pieces: Partial<Record<Seat, number[]>>, seats: Seat[] = [0, 2], rules = {}) {
  const g = new LudoEngine(seats, rules);
  for (const [s, ps] of Object.entries(pieces))
    g.pieces[Number(s)] = [...ps!, HOME, HOME, HOME, HOME].slice(0, 4);
  g.startTurn(0);
  return g;
}

test('ludo: a six brings a piece out, and rolls again', () => {
  const g = setup({});
  assert.equal(g.tries, 3, 'nobody on the track: three tries');
  let r = g.roll(0, 3);
  assert.ok(r.ok && r.next === 'again');
  assert.equal(g.tries, 2);
  r = g.roll(0, 6);
  assert.ok(r.ok && r.next === 'move');
  assert.deepEqual(
    r.moves.map((m) => [m.from, m.to]),
    [[HOME, 0]],
    'one move out of the house',
  );
  const m = g.move(0, r.moves[0].piece);
  assert.ok(m.ok && m.again, 'a six rolls again');
  assert.equal(g.turn, 0);
  // the start field has to be cleared while pieces wait in the house
  r = g.roll(0, 6);
  assert.ok(r.ok);
  assert.deepEqual(
    r.moves.map((x) => [x.from, x.to]),
    [[0, 6]],
    'start field blocked by own piece: move it',
  );
  assert.equal(g.roll(2, 1).ok, false, 'not your turn');
});

test('ludo: three tries, then the turn passes', () => {
  const g = setup({});
  g.roll(0, 1);
  g.roll(0, 2);
  const r = g.roll(0, 5);
  assert.ok(r.ok && r.next === 'pass');
  g.next();
  assert.equal(g.turn, 2);
  assert.equal(g.tries, 3);
});

test('ludo: one roll when a piece is on the track', () => {
  const g = setup({ 0: [5] });
  assert.equal(g.tries, 1);
  const r = g.roll(0, 2);
  assert.ok(r.ok && r.next === 'move');
  const m = g.move(0, 0);
  assert.ok(m.ok && !m.again);
  assert.equal(g.pieces[0][0], 7);
});

test('ludo: landing on an opponent throws it out, own pieces block', () => {
  // seat 2's relative 15 is absolute 35 = seat 0's relative 35
  const g = setup({ 0: [30, 33], 2: [15] });
  assert.equal(absField(2, 15), 35);
  const r = g.roll(0, 5);
  assert.ok(r.ok);
  const cap = r.moves.find((m) => m.piece === 0)!;
  assert.deepEqual(cap.captures, { seat: 2, piece: 0 });
  assert.ok(
    !r.moves.some((m) => m.piece === 1 && m.to === 38 && m.captures),
    'the other piece just moves',
  );
  const own = setup({ 0: [30, 33] });
  const r2 = own.roll(0, 3);
  assert.ok(r2.ok);
  assert.ok(!r2.moves.some((m) => m.piece === 0), 'blocked by an own piece');
  assert.ok(g.move(0, 0).ok);
  assert.equal(g.pieces[2][0], HOME);
  assert.deepEqual(g.last?.captured, { seat: 2, piece: 0, at: 15 });
});

test('ludo: an opponent on the start field is thrown out by a piece coming out', () => {
  // seat 2 at relative 20 = absolute 0 = seat 0's start field
  const g = setup({ 2: [20] });
  const r = g.roll(0, 6);
  assert.ok(r.ok);
  assert.deepEqual(r.moves[0].captures, { seat: 2, piece: 0 });
});

test('ludo: into the goal only with the exact count and without jumping', () => {
  const g = setup({ 0: [38, 42] });
  const r = g.roll(0, 4);
  assert.ok(r.ok);
  // 38 + 4 = 42 is taken by an own piece; 42 + 4 is past the end
  assert.deepEqual(r.moves, []);
  const j = setup({ 0: [37, 41] });
  const r2 = j.roll(0, 5);
  assert.ok(r2.ok);
  assert.ok(!r2.moves.some((m) => m.piece === 0), 'no jumping over 41');
  const ok = setup({ 0: [39, 41] });
  const r3 = ok.roll(0, 1);
  assert.ok(r3.ok);
  assert.deepEqual(r3.moves.map((m) => [m.piece, m.to]).sort(), [
    [0, 40],
    [1, 42],
  ]);
});

test('ludo: mandatory capture when switched on', () => {
  const free = setup({ 0: [5, 20], 2: [5] });
  // seat 2's relative 5 = absolute 25 = seat 0's relative 25
  let r = free.roll(0, 5);
  assert.ok(r.ok);
  assert.equal(r.moves.length, 2);
  const must = setup({ 0: [5, 20], 2: [5] }, [0, 2], { mustCapture: true });
  r = must.roll(0, 5);
  assert.ok(r.ok);
  assert.deepEqual(
    r.moves.map((m) => m.piece),
    [1],
  );
});

test('ludo: all pieces home wins; "all" plays on until the last place', () => {
  const g = setup({ 0: [39, 41, 42, LAST] });
  g.roll(0, 1);
  const m = g.move(0, 0);
  assert.ok(m.ok && m.home);
  assert.ok(g.over);
  assert.deepEqual(g.places, [0]);

  const all = setup({ 0: [39, 41, 42, LAST] }, [0, 1, 2], { until: 'all' });
  all.roll(0, 1);
  all.move(0, 0);
  assert.equal(all.over, false, 'two still play');
  all.next();
  assert.equal(all.turn, 1);
});

test('ludo: random games always end', () => {
  for (let n = 0; n < 200; n++) {
    const seats = seatsFor(2 + (n % 3));
    const g = new LudoEngine(seats, {
      mustCapture: n % 2 === 0,
      until: n % 4 < 2 ? 'first' : 'all',
    });
    let steps = 0;
    while (!g.over && steps++ < 20_000) {
      if (g.phase === 'roll') {
        const r = g.roll(g.turn);
        assert.ok(r.ok);
        if (r.next === 'pass') g.next();
      } else if (g.phase === 'move') {
        const pick =
          n % 2 ? pickMove(g.moves)! : g.moves[Math.floor(Math.random() * g.moves.length)];
        const r = g.move(g.turn, pick.piece);
        assert.ok(r.ok);
        if (!r.again) g.next();
      } else g.next();
      // never two pieces on one track field
      const fields = seats.flatMap((s) =>
        g.pieces[s].filter((p) => p >= 0 && p < TRACK).map((p) => absField(s, p)),
      );
      assert.equal(new Set(fields).size, fields.length);
    }
    assert.ok(g.over, `game ${n} ended`);
  }
});

// -------------------------------------------------------------------- e2e

let srv;
before(async () => {
  // the server rolls loaded dice (./ludo-dice.ts): the same short game every time
  const dice = new URL('./ludo-dice.ts', import.meta.url);
  srv = await startServer({ env: { NODE_OPTIONS: `--import ${dice}` } });
});
after(() => srv?.stop());

/** Phones that roll at once and move a sensible piece. */
function autoplay(phones) {
  for (const ph of phones) {
    ph.ws.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t !== 'view' || m.view?.screen !== 'game' || m.view.data?.screen !== 'play') return;
      const act = m.view.data.act;
      if (!act) return;
      if (act.kind === 'roll') ph.ws.send({ t: 'game', a: 'roll' });
      else ph.ws.send({ t: 'game', a: 'move', piece: pickMove(act.moves)!.piece });
    });
  }
}

test(
  'ludo: seven players on two boards, podium after the last board',
  { timeout: 40_000 },
  async () => {
    const { host, phones, by } = await setupTable(srv, [
      'Ada',
      'Ben',
      'Cem',
      'Dua',
      'Eli',
      'Fay',
      'Gus',
    ]);
    host.send({
      t: 'start',
      gameId: 'ludo',
      settings: { turnTime: 15, mustCapture: false, until: 'first' },
    });
    const intro = await host.game('intro');
    assert.equal(intro.tables.length, 2, 'seven players: two boards');
    assert.deepEqual(
      intro.tables.map((t) => t.filter(Boolean).length),
      [4, 3],
    );
    const all = new Set(intro.tables.flat().filter(Boolean));
    assert.equal(all.size, 7);
    const first = intro.tables[0][0];
    const pi = await by(first).ws.game('intro');
    assert.equal(pi.seat, 0);
    assert.equal(pi.boards, 2);

    host.send({ t: 'next' });
    const v = await host.game('play', (d) => d.boards.length === 2);
    assert.deepEqual(
      v.boards.map((x) => x.turn),
      [0, 0],
      'red starts everywhere',
    );
    assert.deepEqual(
      v.boards.map((x) => x.tries),
      [3, 3],
    );
    // rolling out of turn is refused
    const other = intro.tables[0][1];
    by(other).ws.send({ t: 'game', a: 'roll' });
    const err = await by(other).ws.event((e) => e.e === 'error');
    assert.equal(err.error, 'not_your_turn');
    // the first player rolls; only their board changes
    by(first).ws.send({ t: 'game', a: 'roll' });
    const v2 = await host.game('play', (d) => d.boards[0].rolls === 1);
    assert.equal(v2.boards[1].rolls, 0);

    autoplay(phones);
    const done = await host.game('play', (d) => d.done, 20_000, 'all boards decided');
    assert.ok(done.boards.every((x) => x.over && x.places.length === 1));
    host.send({ t: 'next' });
    const podium = await host.view('podium', 5000);
    assert.equal(podium.view.ranking.length, 7);
    assert.ok(podium.view.ranking.every((r) => /am Tisch|im Ziel/.test(r.label)));

    host.send({ t: 'lobby' });
    for (const ph of phones) ph.ws.close();
    host.close();
  },
);

test('ludo: two players sit opposite each other on one board', { timeout: 30_000 }, async () => {
  const { host, phones } = await setupTable(srv, ['Hal', 'Ivo']);
  host.send({
    t: 'start',
    gameId: 'ludo',
    settings: { turnTime: 15, mustCapture: false, until: 'first' },
  });
  const intro = await host.game('intro');
  assert.equal(intro.tables.length, 1);
  assert.ok(intro.tables[0][0] && intro.tables[0][2] && !intro.tables[0][1] && !intro.tables[0][3]);
  host.send({ t: 'lobby' });
  for (const ph of phones) ph.ws.close();
  host.close();
});

// Übergepäck: pieces, the loading bay, the pace, the bots, and games over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, startServer, type Phone, type TestServer } from './helpers.ts';
import { Bay } from '../server/games/koffer/bay.ts';
import { bestSpot } from '../server/games/koffer/bot.ts';
import { cruise } from '../server/games/koffer/pace.ts';
import {
  BULKY,
  fits,
  HANDBAG,
  Hold,
  KINDS,
  landing,
  N,
  pieceCells,
  rowAt,
  ROWS,
  S,
  sizeOf,
  TAG,
  turned,
  widthFor,
} from '../shared/games/koffer.ts';

const kind = (id: string) => KINDS.findIndex((k) => k.id === id);
/** always the same luck */
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const sorted = (c: readonly (readonly number[])[]) => c.map(String).sort();

test('koffer: every piece is whole, and four turns bring it back', () => {
  for (let k = 0; k < KINDS.length; k++) {
    assert.deepEqual(sorted(turned(k, 4)), sorted(turned(k, 0)), KINDS[k].id);
    for (let rot = 0; rot < 4; rot++) {
      const cells = pieceCells(k, rot);
      assert.equal(cells.length, KINDS[k].cells.length);
      assert.equal(cells.filter(([, , c]) => c & TAG).length, 1, 'one label');
      assert.equal(Math.min(...cells.map(([x]) => x)), 0);
      assert.equal(Math.min(...cells.map(([, y]) => y)), 0);
    }
  }
});

test('koffer: a piece turns in place, and away from a wall', () => {
  const b = new Bay(['a'], 9, seeded(1));
  b.next.a = kind('duffel');
  const p = b.spawn('a');
  p.y = 5;
  const start = { ...p };
  for (let i = 0; i < 4; i++) b.turnPiece(p, 1);
  assert.deepEqual([p.rot, p.x, p.y], [0, start.x, start.y], 'four turns to the right');
  b.turnPiece(p, 1);
  b.turnPiece(p, -1);
  assert.deepEqual([p.rot, p.x, p.y], [0, start.x, start.y], 'there and back');
  b.turnPiece(p, 1);
  b.move(p, 20);
  assert.equal(p.x, 8, 'upright at the wall');
  b.turnPiece(p, 1);
  assert.equal(p.rot, 2);
  assert.ok(fits(b.grid, b.w, p));
});

test('koffer: a full row rolls off, what is above sinks and closes up', () => {
  const b = new Bay(['a'], 9, seeded(1));
  const put = (id: string, x: number, rot = 0) => {
    b.next.a = kind(id);
    const p = b.spawn('a');
    p.rot = rot;
    p.x = x;
    return b.drop(p);
  };
  put('duffel', 0);
  put('duffel', 3);
  assert.equal(b.loaded, 0);
  // a square on the last three columns' first two, and the handbag in the gap
  put('suitcase', 6);
  const [rest, load] = put('handbag', 8);
  assert.equal(rest.e, 'rest');
  assert.ok(load.e === 'load' && load.handbag);
  assert.deepEqual(load.rows, [ROWS - 1]);
  assert.ok(load.cells[0].every(Boolean));
  assert.equal(b.loaded, 1);
  const bottom = b.grid.slice(-9);
  assert.deepEqual(bottom.map(Boolean), [
    false,
    false,
    false,
    false,
    false,
    false,
    true,
    true,
    false,
  ]);
  assert.ok(
    bottom.every((c) => !(c & (N | S))),
    'the cut is closed',
  );
  assert.equal(b.grid.length, 9 * ROWS);
});

test('koffer: pieces in the air pass through each other, but never lie on the same spot', () => {
  const b = new Bay(['a', 'b'], 11, seeded(3));
  b.next = { a: kind('suitcase'), b: kind('suitcase') };
  const p = b.spawn('a');
  const q = b.spawn('b');
  assert.notEqual(p.x, q.x, 'everybody starts over their own part');
  p.x = q.x = 4;
  q.y = ROWS - 2;
  b.drop(p);
  assert.ok(fits(b.grid, b.w, q), 'lifted off the one that lies');
  b.drop(q);
  assert.equal(b.grid.filter(Boolean).length, 8);
});

test('koffer: too much luggage closes the bay', () => {
  const b = new Bay(['a'], 9, seeded(1));
  let last: string | undefined;
  for (let i = 0; i < 40 && !b.over; i++) {
    b.next.a = kind('suitcase');
    last = b.drop(b.spawn('a')).at(-1)?.e;
  }
  assert.equal(last, 'over');
  assert.equal(b.air.size, 0);
  assert.equal(b.grid.filter(Boolean).length, ROWS * 2, 'the pile reached the top');
});

test('koffer: a piece falls on its own, and can be pushed for a moment on the ground', () => {
  const b = new Bay(['a'], 9, seeded(1));
  const p = b.spawn('a');
  let t = 0;
  while (fits(b.grid, b.w, { ...p, y: p.y + 1 })) {
    b.step(0.05, 0.2);
    t += 0.05;
    assert.ok(t < 10, 'it comes down');
  }
  assert.equal(b.air.size, 1, 'not fixed at once');
  // pushing it around doesn't keep it in the air forever
  let n = 0;
  while (b.air.size && n < 400) {
    b.move(p, n % 2 ? 1 : -1);
    b.step(0.05, 0.2);
    n++;
  }
  assert.ok(n < 400, 'it rests in the end');
});

test('koffer: every kind but the bulky ones comes from the sack; bulky ones are sent', () => {
  const b = new Bay(['a'], 9, seeded(5));
  const seen = new Set(Array.from({ length: 60 }, () => b.draw()));
  assert.equal(seen.size, KINDS.length - BULKY.length);
  assert.ok(BULKY.every((k) => !seen.has(k)));
  b.sendBulky(1);
  b.spawn('a');
  assert.ok(BULKY.includes(b.next.a), 'it is the next one');
});

test('koffer: relay speeds up, together keeps its beat and lands before the next wave', () => {
  for (const pace of ['easy', 'normal', 'fast'] as const) {
    let before = cruise('relay', pace, 0, false);
    for (const t of [30, 60, 120, 300]) {
      const now = cruise('relay', pace, t, false);
      assert.ok(now.gap < before.gap && now.fall < before.fall, `${pace} ${t}`);
      before = now;
    }
    // sooner or later the next piece comes before the last one can be down
    assert.ok(before.gap < before.fall * ROWS, `${pace}: they overlap`);
    const a = cruise('together', pace, 0, true);
    assert.deepEqual(cruise('together', pace, 500, true), a);
    assert.ok(a.fall * (ROWS + 3) < a.gap);
    assert.ok(cruise('together', pace, 0, true, 3).gap < a.gap, 'the next planes are quicker');
  }
});

test('koffer: the bot fills gaps and keeps a bay going', () => {
  const w = 9;
  const grid = Array<number>(w * ROWS).fill(0);
  for (let x = 0; x < w - 1; x++) grid[(ROWS - 1) * w + x] = 33;
  assert.equal(bestSpot(grid, w, HANDBAG)?.x, w - 1);
  for (const crew of [1, 3]) {
    const b = new Bay(['a'], widthFor(crew), seeded(9));
    for (let i = 0; i < 150 && !b.over; i++) {
      const p = b.spawn('a');
      const spot = bestSpot(b.grid, b.w, p.kind)!;
      Object.assign(p, spot, { y: -sizeOf(p.kind, spot.rot)[1] });
      b.drop(p);
    }
    assert.ok(!b.over, `crew of ${crew}: 150 pieces without spilling over`);
    assert.ok(b.loaded > 25, `${b.loaded} rows`);
  }
});

test('koffer: a screen that only hears the news sees the same bay', () => {
  const crew = ['a', 'b', 'c'];
  const w = widthFor(crew.length);
  const rnd = seeded(11);
  let b!: Bay;
  let screen!: Hold;
  let info: any;
  let now = 1000;
  let ms = 300;
  let told = 0;
  let steps = 0;
  let drops = 0;
  let loaded = 0;
  /** a new flight: everything */
  const start = () => {
    b = new Bay(crew, w, rnd);
    const view = b.state(null, now, ms);
    screen = new Hold(w, view);
    info = { ...view };
  };
  start();
  /** the events of a step, then the news – as Koffer sends them */
  const send = (events: ReturnType<Bay['step']>) => {
    for (const e of events) {
      if (e.e === 'rest') screen.rest({ ...e, bay: 0 });
      else if (e.e === 'load') assert.deepEqual(screen.load(e.rows), e.cells, 'the same rows');
      else screen.air.clear();
    }
    const news = b.news(null, now, ms);
    if (news) {
      told++;
      screen.fly(news.air ?? []);
      Object.assign(info, news, { next: { ...info.next, ...news.next } });
    }
    assert.deepEqual(screen.grid, b.grid);
    assert.deepEqual([...screen.air.keys()].sort(), [...b.air.keys()].sort());
    for (const p of b.air.values()) {
      const f = screen.air.get(p.pid)!;
      assert.deepEqual(f.p.slice(0, 5), [p.pid, p.id, p.kind, p.rot, p.x]);
      const row = rowAt(f.p, f.land, now);
      assert.ok(Math.abs(row - p.y) <= 1, `row ${row}, really ${p.y}`);
      // on the ground it is exactly where it is
      if (p.ground > 0.2) assert.equal(row, p.y);
    }
    const { grid: _, air: __, ...rest } = b.state(null, now, ms);
    const { grid: ___, air: ____, bay: _____, ...known } = info;
    assert.deepEqual(known, rest);
  };
  while (steps < 6000) {
    steps++;
    if (b.over) {
      loaded += b.loaded;
      start();
    }
    // a stalled server, now and then: the pieces wait, the clock doesn't
    now += steps % 500 ? 50 : 700;
    ms = Math.max(110, ms * 0.9995);
    for (const pid of crew) if (!b.air.has(pid) && rnd() < 0.05) b.spawn(pid);
    if (steps % 900 === 0) b.sendBulky(1);
    send(b.step(0.05, ms / 1000));
    for (const p of [...b.air.values()]) {
      if (rnd() > 0.1 || !b.air.has(p.pid)) continue;
      const spot = bestSpot(b.grid, w, p.kind);
      if (rnd() < 0.1) b.down(p);
      else if (spot && p.rot !== spot.rot) b.turnPiece(p, 1);
      else if (spot && p.x !== spot.x) b.move(p, spot.x - p.x);
      else if (rnd() < 0.3) {
        drops++;
        send(b.drop(p));
        continue;
      }
      send([]);
    }
  }
  assert.ok(loaded > 10 && drops > 20, `${loaded} rows, ${drops} dropped`);
  assert.ok(told < steps, `${told} news in ${steps} steps`);
});

test('koffer: a piece that just falls is no news', () => {
  const b = new Bay(['a'], 9, seeded(1));
  assert.ok(b.news(null, 0, 500)?.next, 'at first everything');
  assert.equal(b.news(null, 50, 500), null);
  const p = b.spawn('a');
  assert.equal(b.news(null, 50, 500)?.air?.length, 1);
  let now = 50;
  for (let i = 0; i < 60; i++) {
    b.step(0.05, 0.5);
    now += 50;
    assert.equal(b.news(null, now, 500), null);
  }
  assert.ok(p.y > 1, 'it did fall');
  b.move(p, 1);
  const news = b.news(null, now, 500);
  assert.deepEqual(Object.keys(news!), ['air'], 'only what changed');
  assert.equal(news!.air![0][4], p.x);
});

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

const SETTINGS = { flow: 'relay', pace: 'normal', goal: 4, flights: 1, bulky: true, coop: false };

/** Phones at the first flight; `teams`: the first half against the second. */
async function table(names: string[], settings: object, teams = false) {
  const { host, phones } = await setupTable(srv, names);
  host.send({ t: 'select', gameId: 'koffer' });
  await host.wait((m) => m.t === 'room' && m.selectedGame === 'koffer');
  if (teams) {
    host.send({ t: 'teamMode', on: true });
    await host.wait((m) => m.t === 'room' && m.teams.enabled, 3000, 'teams on');
    phones.forEach((p, i) => p.ws.send({ t: 'team', team: i < names.length / 2 ? 0 : 1 }));
    await host.wait((m) => m.t === 'room' && m.teams.of[phones.at(-1)!.pid] === 1, 3000, 'teams');
  }
  host.send({ t: 'start', gameId: 'koffer', settings: { ...SETTINGS, ...settings } });
  await host.game('intro');
  host.send({ t: 'next' });
  const play = await host.game('play');
  const close = () => {
    host.send({ t: 'lobby' });
    for (const p of phones) p.ws.close();
    host.close();
  };
  return { host, phones, play, close };
}
const game = (p: Phone, msg: object) => p.ws.send({ t: 'game', ...msg });
/** This player's piece as soon as it is in the air. */
const pieceOf = async (p: Phone, not = 0) => {
  const has = (b: any) => b.air?.some((a: any) => a[0] === p.pid && a[1] !== not);
  const e = await p.ws.event((x: any) => x.e === 'tick' && x.bays.some(has), 9000);
  return e.bays.flatMap((b: any) => b.air ?? []).find((a: any) => a[0] === p.pid);
};

test(
  'koffer: relay – one after the other; only the own piece obeys',
  { timeout: 30_000 },
  async () => {
    const { host, phones, play, close } = await table(['K1', 'K2', 'K3', 'K4'], {}, true);
    assert.equal(play.bays.length, 2);
    assert.deepEqual(
      play.bays.map((b: any) => b.crew.length),
      [2, 2],
    );
    assert.equal(play.w, widthFor(2));
    const [a, b] = phones;
    assert.equal((await a.ws.game('play')).me, a.pid);
    const [, id, k, , x] = await pieceOf(a);
    // somebody else, a wrong piece, rubbish: nothing happens
    game(b, { a: 'drop', id });
    for (const m of [
      { a: 'move', id: id + 999, d: 1 },
      { a: 'move', id, d: 1.5 },
      { a: 'move', id, d: 1e9 },
      { a: 'turn', id, d: 7 },
      { a: 'nope', id },
      { a: 'move', id, d: null },
    ])
      game(a, m);
    const to = x > 0 ? -1 : 1;
    game(a, { a: 'move', id, d: to });
    await a.ws.event(
      (e: any) =>
        e.e === 'tick' &&
        e.bays.some(
          (s: any) => s.bay === 0 && s.air?.some((q: any) => q[1] === id && q[4] === x + to),
        ),
    );
    game(a, { a: 'drop', id });
    const rest = await host.event((e: any) => e.e === 'rest' && e.pid === a.pid);
    assert.deepEqual([rest.bay, rest.kind], [0, k]);
    // the crew mate goes on right away
    await pieceOf(b);
    close();
  },
);

test('koffer: who comes back gets the bays as they are now', { timeout: 30_000 }, async () => {
  const { host, phones, play, close } = await table(['B1', 'B2'], {});
  assert.ok(play.bays[0].state.grid.every((c: number) => !c));
  const [a] = phones;
  const [, id, k] = await pieceOf(a);
  game(a, { a: 'drop', id });
  await host.event((e: any) => e.e === 'rest' && e.pid === a.pid);
  // the next one is in the air
  const [, next] = await pieceOf(a, id);
  // the same view again: the game goes on after a pause
  const again = () => (m: any) => m.t === 'view' && m.view.data?.bays[0].state.grid.some(Boolean);
  const seen = [host.wait(again(), 5000, 'TV'), a.ws.wait(again(), 5000, 'phone')];
  host.send({ t: 'pause' });
  await host.wait((m: any) => m.t === 'room' && m.paused, 3000, 'paused');
  host.send({ t: 'resume' });
  for (const m of await Promise.all(seen)) {
    const { grid, air } = m.view.data.bays[0].state;
    assert.equal(grid.filter(Boolean).length, KINDS[k].cells.length);
    assert.equal(air[0][1], next);
    assert.ok(m.now - air[0][6] < 2000, 'it did not fall during the pause');
  }
  close();
});

test('koffer: a phone hears of its own bay, a PC of all', { timeout: 30_000 }, async () => {
  const { host, phones, close } = await table(['P1', 'P2', 'P3'], {});
  const [a, b, pc] = phones;
  const heard = new Map<Phone, any[]>();
  for (const p of phones) {
    heard.set(p, []);
    p.ws.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t === 'gameEvent') heard.get(p)!.push(m.data);
    });
  }
  const again = pc.ws.wait((m: any) => m.t === 'view' && m.view.data?.screen === 'play', 5000);
  game(pc, { a: 'watch' });
  await again;
  const [, id] = await pieceOf(a);
  const [, theirs] = await pieceOf(b);
  const rest = (p: Phone) => (e: any) => e.e === 'rest' && e.pid === p.pid;
  const all = [host.event(rest(a)), a.ws.event(rest(a)), pc.ws.event(rest(a))];
  game(a, { a: 'drop', id });
  await Promise.all(all);
  game(b, { a: 'drop', id: theirs });
  await b.ws.event(rest(b));
  assert.ok(!heard.get(b)!.some(rest(a)), "not of somebody else's luggage");
  assert.ok(!heard.get(a)!.some(rest(b)));
  close();
});

test('koffer: together – everybody gets a piece at once', { timeout: 30_000 }, async () => {
  const { host, phones, play, close } = await table(['T1', 'T2', 'T3'], {
    flow: 'together',
    coop: true,
  });
  assert.equal(play.bays.length, 1);
  assert.equal(play.flights, 0, 'it goes on until the bay overflows');
  const e = await host.event((x: any) => x.e === 'tick' && x.bays[0].air?.length > 0, 9000);
  assert.deepEqual(e.bays[0].air.map((a: any) => a[0]).sort(), phones.map((p) => p.pid).sort());
  close();
});

test('koffer: alone until the bay spills over, then a record', { timeout: 60_000 }, async () => {
  const { host, phones, play, close } = await table(['S1'], {});
  assert.equal(play.bays.length, 1);
  assert.equal(play.w, widthFor(1));
  const [me] = phones;
  let id = 0;
  let over = false;
  const done = host.event((e: any) => e.e === 'over', 50_000).then(() => (over = true));
  // everything on one pile
  while (!over) {
    const p = await Promise.race([pieceOf(me, id), done]);
    if (p === true || over) break;
    id = p[1];
    game(me, { a: 'drop', id });
  }
  const r = await host.game('result', () => true, 9000);
  assert.equal(r.last, true);
  assert.equal(r.bays[0].over, true);
  host.send({ t: 'next' });
  await host.wait((m: any) => m.t === 'view' && m.view?.screen === 'podium', 5000, 'podium');
  close();
});

test('koffer: the first full plane wins the flight', { timeout: 90_000 }, async () => {
  const { host, phones, close } = await table(['W1', 'W2'], { goal: 4 });
  const [me] = phones;
  let id = 0;
  let over = false;
  // the pile is never sent: a phone stows by itself
  const hold = new Hold(9, { grid: Array(9 * ROWS).fill(0), air: [] });
  me.ws.ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    if (m.t !== 'gameEvent' || m.data.bay !== 0) return;
    if (m.data.e === 'rest') hold.rest(m.data);
    else if (m.data.e === 'load') hold.load(m.data.rows);
  });
  const done = host.game('result', () => true, 80_000).then((r: any) => ((over = true), r));
  while (!over) {
    const p = await Promise.race([pieceOf(me, id), done]);
    if (over || !Array.isArray(p)) break;
    id = p[1];
    const spot = bestSpot(hold.grid, 9, p[2])!;
    for (let i = 0; i < spot.rot; i++) game(me, { a: 'turn', id, d: 1 });
    // all the way to the left, then to the column
    game(me, { a: 'move', id, d: -9 });
    if (spot.x) game(me, { a: 'move', id, d: spot.x });
    game(me, { a: 'drop', id });
  }
  const r = await done;
  const won = r.bays.find((b: any) => b.won);
  assert.deepEqual(won.crew, [me.pid]);
  assert.equal(won.points, won.loaded + 10);
  close();
});

// Zivtenalarm: the map, the rules, the 18+ lock and bots over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Zivten } from '../server/games/zivten/index.ts';
import {
  AMT_FINE,
  BUTTON,
  FREE,
  GRID,
  GULLIES,
  NPCS,
  NPC_IDS,
  STATIONS,
  W,
  copCount,
  dist,
  distanceField,
  drawTasks,
  npcAt,
  spawnAt,
  stopsOf,
  walk,
  type Pt,
  type ZivtenSettings,
} from '../shared/games/zivten.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, type Msg, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

test('zivten: every free tile, station, manhole and spawn can be reached', () => {
  const f = distanceField(BUTTON);
  const at = (p: Pt) => f[Math.floor(p.y) * W + Math.floor(p.x)];
  GRID.forEach((v, i) => v === FREE && assert.ok(f[i] >= 0, `tile ${i % W}/${Math.floor(i / W)}`));
  for (const [id, s] of Object.entries(STATIONS)) assert.ok(at(s) >= 0, id);
  for (const g of GULLIES) assert.ok(at(g) >= 0);
  for (let i = 0; i < 16; i++) {
    const p = spawnAt(i, 16);
    assert.ok(at(p) >= 0);
    const q = walk(p, 0.1, 0);
    assert.ok(q.x !== p.x || walk(p, -0.1, 0).x !== p.x, `spawn ${i} is not stuck`);
  }
});

test('zivten: the crooks start as the majority', () => {
  assert.equal(copCount(4), 1);
  assert.equal(copCount(4, 3), 1);
  assert.equal(copCount(7), 2);
  assert.equal(copCount(16, 4), 4);
});

test('zivten: only in 18+ lobbies', { timeout: 20_000 }, async () => {
  const { host, phones } = await setupTable(srv, ['Ka', 'Kb', 'Kc', 'Kd']);
  for (const rating of ['kids', 'sfw']) {
    host.send({ t: 'rating', rating });
    const room = await host.wait((m: Msg) => m.t === 'room' && m.rating === rating, 3000, rating);
    assert.equal(room.games.find((g: Msg) => g.id === 'zivten').adultLocked, true);
    assert.equal(room.games.find((g: Msg) => g.id === 'quiz').adultLocked, false);
    host.msgs.length = 0;
    host.send({ t: 'start', gameId: 'zivten', settings: {} });
    const err = await host.wait((m: Msg) => m.t === 'error', 3000, 'refused');
    assert.equal(err.key, 'errors.adultOnly');
  }
  host.close();
  for (const p of phones) p.ws.close();
});

/** The game without a room: what it sends is kept, its timers never fire (the tests step it). */
function table(n: number, settings: Partial<ZivtenSettings> = {}) {
  const pids = Array.from({ length: n }, (_, i) => `p${i}`);
  const views = new Map<string, Msg>();
  const events: Msg[] = [];
  const ctx: Record<string, unknown> = {
    participants: () => pids,
    isOnline: () => true,
    everyOnline: (f: (p: string) => boolean) => pids.every(f),
    host: (v: Msg) => views.set('tv', v),
    player: (pid: string, v: Msg) => views.set(pid, v),
    allPlayers: (f: (p: string) => Msg) => pids.forEach((p) => views.set(p, f(p))),
    hostEvent: (e: Msg) => events.push({ to: 'tv', ...e }),
    playerEvent: (to: string, e: Msg) => events.push({ to, ...e }),
    grace: () => 0,
    t: (k: string) => k,
  };
  const stub = new Proxy(ctx, { get: (o, k: string) => o[k] ?? (() => () => {}) });
  const g = new Zivten(stub as never, {
    rounds: 1,
    roundTime: 8,
    cops: '1',
    tasks: 5,
    bustCd: 25,
    meetTime: 60,
    reveal: true,
    oma: false,
    ...settings,
  });
  g.startRound();
  g.play(480_000, 0);
  const cop = g.chars.find((c) => c.role === 'cop')!;
  const crooks = g.chars.filter((c) => c.role === 'crook');
  const put = (c: Pt, p: Pt) => Object.assign(c, { x: p.x, y: p.y });
  return { g, cop, crooks, views, events, put };
}
const HOTEL = { x: 27, y: 4 };
const GYM = { x: 42, y: 3 };

test('zivten: every route of the people of the quarter is free to walk', () => {
  for (const id of NPC_IDS)
    for (let t = 0; t < 200_000; t += 100) {
      const p = npcAt(id, t);
      assert.equal(GRID[Math.floor(p.y) * W + Math.floor(p.x)], FREE, `${id} at ${p.x}/${p.y}`);
    }
});

test('zivten: everybody has one wall to spray and one customer on the street', () => {
  for (const n of [3, 5, 8])
    for (let i = 0; i < 50; i++) {
      const tasks = drawTasks(n);
      assert.equal(new Set(tasks).size, n);
      const stops = tasks.map((id) => stopsOf(id));
      assert.equal(stops.filter((s) => s[0].game === 'spray').length, 1);
      assert.equal(stops.filter((s) => s.some((x) => x.npc)).length, 1);
    }
});

test('zivten: a bust leaves a slipper, the TV and the others only hear of it in the meeting', () => {
  const { g, cop, crooks, views, events, put } = table(6);
  const [a, b, ...rest] = crooks;
  for (const c of [b, ...rest]) put(c, GYM);
  put(a, HOTEL);
  put(cop, { x: HOTEL.x + 1, y: HOTEL.y });
  g.onPlayer(b.pid, { a: 'bust' });
  assert.equal(a.fate, 'free', 'only cops bust');
  g.onPlayer(cop.pid, { a: 'bust' });
  assert.equal(a.fate, 'jail');
  assert.equal(views.get('tv')!.fates[a.pid], 'free');
  assert.deepEqual(
    events.filter((e) => e.e === 'busted').map((e) => e.to),
    [a.pid],
  );
  g.ticks(Date.now());
  const seen = events.filter((e) => e.e === 'tick' && e.to === b.pid).at(-1)!;
  assert.equal(seen.slippers.length, 0, 'behind a wall');
  g.onPlayer(b.pid, { a: 'report' });
  assert.equal(g.phase, 'play', 'too far away');
  put(b, HOTEL);
  g.onPlayer(b.pid, { a: 'report' });
  assert.equal(g.phase, 'meet');
  assert.equal(views.get('tv')!.fates[a.pid], 'jail');
  // the vote: jail has no say, one vote each, most votes go
  g.onPlayer(a.pid, { a: 'vote', pid: b.pid });
  g.onPlayer(b.pid, { a: 'vote', pid: cop.pid });
  g.onPlayer(b.pid, { a: 'vote', pid: '' });
  assert.deepEqual([...g.votes], [[b.pid, cop.pid]]);
  g.verdict(60_000);
  assert.equal(cop.fate, 'out');
  assert.equal(g.checkEnd(), true);
  assert.equal(views.get('tv')!.winner, 'crook');
});

test('zivten: a tie sends nobody away', () => {
  const { g, crooks } = table(4);
  g.meet({ by: crooks[0].pid, slipper: null, room: null });
  g.onPlayer(crooks[0].pid, { a: 'vote', pid: crooks[1].pid });
  g.onPlayer(crooks[1].pid, { a: 'vote', pid: crooks[0].pid });
  g.verdict(60_000);
  assert.ok(g.chars.every((c) => c.fate === 'free'));
});

test('zivten: as many cops as crooks, a raid or no time left: the cops win', () => {
  const few = table(4);
  few.crooks[0].fate = few.crooks[1].fate = 'jail';
  assert.equal(few.g.checkEnd(), true);
  assert.equal(few.views.get('tv')!.why, 'busts');
  const raid = table(4);
  raid.g.sabAt = 0;
  raid.g.onPlayer(raid.crooks[0].pid, { a: 'sab', k: 'raid' });
  assert.equal(raid.g.sab, null, 'crooks have no radio');
  raid.g.onPlayer(raid.cop.pid, { a: 'sab', k: 'raid' });
  raid.g.step(0.05, raid.g.sab!.endsAt);
  assert.equal(raid.views.get('tv')!.why, 'raid');
  const late = table(4);
  late.g.step(0.05, late.g.endsAt);
  assert.equal(late.views.get('tv')!.why, 'time');
});

test('zivten: errands are done at their place, graffiti stay on the wall for everybody', () => {
  const { g, crooks, views, put } = table(4);
  const c = crooks[0];
  c.tasks = [{ id: 'tag3', step: 0 }];
  put(c, GYM);
  g.onPlayer(c.pid, { a: 'done', i: 0, art: [4, 2] });
  assert.equal(c.tasks[0].step, 0, 'too far away');
  put(c, STATIONS.wall3);
  g.onPlayer(c.pid, { a: 'done', i: 0, art: [4, 2] });
  assert.equal(c.tasks[0].step, 1);
  for (const who of ['tv', ...crooks.map((x) => x.pid)])
    assert.deepEqual(views.get(who)!.walls[2], [4, 2]);
  // anything unknown is a pink banana
  c.tasks = [{ id: 'tag1', step: 0 }];
  c.taskAt = 0;
  put(c, STATIONS.wall1);
  g.onPlayer(c.pid, { a: 'done', i: 0, art: [99, 'x'] as never });
  assert.deepEqual(g.walls[0], [0, 0]);
  // every errand of every crook: they win
  for (const x of crooks) x.tasks = x.tasks.map((k) => ({ ...k, step: stopsOf(k.id).length }));
  assert.equal(g.checkEnd(), true);
  assert.equal(views.get('tv')!.why, 'tasks');
});

test('zivten: selling on the street takes time, and the order office must not see it', () => {
  const { g, crooks, put, events } = table(4);
  const c = crooks[0];
  // a moment with the office far away from the banker, and one with it next to the seller
  const far = (t: number) => dist(npcAt('banker', t), npcAt('amt', t)) > 15;
  let now = 1_000_000;
  while (!far(now) || !far(now + 3000)) now += 500;
  g.talk(c, 'banker', now);
  assert.equal(c.talk, null, 'not next to him');
  put(c, npcAt('banker', now));
  g.talk(c, 'nobody', now);
  g.talk(c, 'banker', now);
  g.sell(c, 'banker', now + 200);
  assert.equal(c.cash, 0, 'too fast');
  g.sell(c, 'banker', now + 3000);
  assert.equal(c.cash, NPCS.banker.pays);
  g.talk(c, 'banker', now + 3100);
  g.sell(c, 'banker', now + 6000);
  assert.equal(c.cash, NPCS.banker.pays, 'he has enough for now');
  // the errand works the same way
  c.tasks = [{ id: 'coke', step: 1 }];
  put(c, npcAt('banker', now));
  g.talk(c, 'banker', now);
  g.taskDone(c, 0, now + 3000);
  assert.equal(c.tasks[0].step, 2);
  // caught
  put(c, npcAt('amt', now));
  assert.equal(g.caught(c, now), true);
  assert.equal(c.cash, NPCS.banker.pays - AMT_FINE);
  assert.ok(events.some((e) => e.e === 'amt' && e.to === c.pid));
  put(c, npcAt('banker', now));
  g.talk(c, 'banker', now + 100);
  assert.equal(c.talk, null, 'lying low');
});

test('zivten: only cops use the manholes, and nobody sees them there', () => {
  const { g, cop, crooks, events, put } = table(4);
  for (const c of [cop, crooks[0]]) {
    put(c, GULLIES[0]);
    g.onPlayer(c.pid, { a: 'gully', to: 'in' });
  }
  assert.equal(cop.gully, 0);
  assert.equal(crooks[0].gully, null);
  g.ticks(Date.now());
  const tick = events.filter((e) => e.e === 'tick' && e.to === crooks[0].pid).at(-1)!;
  assert.ok(!tick.seen.some((r: number[]) => r[0] === g.chars.indexOf(cop)));
});

test('zivten: bots walk the quarter and get something done', { timeout: 60_000 }, async (t) => {
  const { host, phones } = await setupTable(srv, ['Za', 'Zb', 'Zc', 'Zd', 'Ze', 'Zf']);
  const brains = phones.map((p) => {
    const b = createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.3 });
    p.ws.ws.on('message', (d) => b.onMessage(JSON.parse(String(d))));
    return b;
  });
  t.after(() => {
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
  host.send({ t: 'start', gameId: 'zivten', settings: { rounds: 1, roundTime: 4, tasks: 3 } });
  await host.game('intro');
  host.send({ t: 'next' });
  await host.game('roles');
  host.send({ t: 'next' });
  const play = await host.game('play');
  assert.equal(play.total, 15, '5 crooks with 3 errands');
  assert.ok(!JSON.stringify(play).includes('"cop"'), 'the TV does not know the roles');
  await host.game('play', (d: Msg) => d.done > 0, 50_000);
});

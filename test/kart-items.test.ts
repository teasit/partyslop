// Vollgas: the shortcuts, the homing rocket and its bazooka, oil, and team races.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getTrack, TRACK_IDS } from '../shared/games/kart/tracks.ts';
import { CUT, DS, F_GAP, type Track } from '../shared/games/kart/track.ts';
import {
  DT,
  EV_FALL,
  EV_LAND,
  EV_TAKEOFF,
  EV_WALL,
  Kart,
  NO_INPUT,
  placeKart,
  step,
} from '../shared/games/kart/physics.ts';
import { Driver } from '../shared/games/kart/driver.ts';
import { HIT_BLOCKED, HIT_HURT, Racer } from '../shared/games/kart/racer.ts';
import { packKart } from '../shared/games/kart/remote.ts';
import { BAZOOKA_S, bazookaAt } from '../shared/games/kart/bazooka.ts';
import { mixGrid, teamPlacePts, teamRace } from '../shared/games/kart/teams.ts';
import {
  hazardAt,
  Laps,
  pickTarget,
  ROCKET_LIFE,
  ROCKET_LOAD_MS,
  ROCKET_V,
  steerRocket,
  type Hazard,
  type Item,
  type KartMsg,
} from '../shared/games/kart.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

// ------------------------------------------------------------------ shortcuts

const withCuts = TRACK_IDS.map(getTrack).filter((t) => t.cuts.length);

test('kart shortcuts: they leave and join the track smoothly, and are shorter', () => {
  assert.deepEqual(
    withCuts.map((t) => t.id),
    ['palmen', 'vulkan'],
  );
  for (const t of withCuts)
    for (const c of t.cuts) {
      const s0 = CUT * (c.i + 1);
      assert.ok(c.len < c.span - 30, `${t.id}: ${c.len} m instead of ${c.span} m`);
      // both ends lie on the track's centre line, in its direction
      for (const at of [s0, s0 + c.len]) {
        const on = t.across(at, 0, 'road');
        assert.ok(on, `${t.id}: the end is on the road`);
        assert.ok(Math.abs(on.d) < 0.1 && Math.abs(on.turn) < 0.05, `${t.id}: ${on.d} ${on.turn}`);
        assert.ok(Math.abs(t.delta(on.s, t.progress(at))) < 1, 'where it counts as');
      }
      for (let i = c.base; i + 1 < c.base + c.n; i++) {
        const step = Math.hypot(t.px[i + 1] - t.px[i], t.pz[i + 1] - t.pz[i]);
        assert.ok(step < DS * 1.3, `${t.id}: no jump at ${i} (${step})`);
      }
      // the progress goes on from the fork to the merge, never faster than rate() says
      let last = t.progress(s0);
      for (let x = 1; x <= c.len; x++) {
        const p = t.progress(s0 + x);
        const d = t.delta(last, p);
        assert.ok(d > 0 && d <= t.rate(s0 + x) + 1e-6, `${t.id}: +${d} m at ${x}`);
        last = p;
      }
      assert.ok(t.valid(s0) && t.valid(s0 + c.len));
      assert.ok(!t.valid(s0 + c.len + 1) && !t.valid(s0 - 1), 'nothing beside it');
    }
  const t = withCuts[0];
  for (const s of [-1, t.L, NaN, 5 * CUT, Infinity]) assert.ok(!t.valid(s), `no place: ${s}`);
});

/** A lap with the driver; `boost`: in the shortcut it always has one. */
function lap(t: Track, cut: number | null, boost = false) {
  const k = new Kart();
  const g = t.grid(0);
  placeKart(k, g.s, g.d);
  const d = new Driver({ skill: 1, line: 0, drifts: false });
  const laps = new Laps(t.L);
  const out = { time: 0, ev: 0, onCut: 0, falls: 0 };
  while (laps.lap < 1 && out.time < 60) {
    // (from the start line on)
    d.cut = laps.lap >= 0 ? cut : null;
    if (boost && t.cutOf(k.s)) k.boostT = Math.max(k.boostT, 0.1);
    step(t, k, d.drive(t, k, DT));
    out.ev |= k.ev;
    if (k.ev & EV_FALL) out.falls++;
    k.ev = 0;
    if (!k.air && t.cutOf(k.s)) out.onCut += DT;
    laps.see(t.progress(k.air ? k.lastS : k.s));
    out.time += DT;
  }
  assert.equal(laps.lap, 1, `${t.id}: the lap counts`);
  return out;
}

test('kart shortcuts: driving them counts as a lap and pays off with a boost or a jump', () => {
  for (const t of withCuts) {
    const round = lap(t, null);
    assert.equal(round.onCut, 0, `${t.id}: the way round`);
    const { mud } = t.cuts[0];
    const short = lap(t, 0, mud);
    assert.ok(short.onCut > 1, `${t.id}: through the shortcut`);
    assert.equal(short.ev & EV_WALL, 0, `${t.id}: no wall at the forks`);
    assert.equal(short.falls, 0);
    assert.ok(short.time < round.time - 1, `${t.id}: ${short.time} s instead of ${round.time} s`);
    if (mud)
      assert.ok(lap(t, 0).time > short.time + 0.5, 'without a boost the mud costs most of it');
    else assert.ok(short.ev & EV_TAKEOFF && short.ev & EV_LAND, 'over the hole');
  }
});

test('kart shortcuts: too slow for the jump, and the lava has you', () => {
  const t = getTrack('vulkan');
  const c = t.cuts[0];
  const s0 = CUT * (c.i + 1);
  assert.ok(t.flagsAt(s0 + (c.gap[0] + c.gap[1]) / 2) & F_GAP, 'a hole');
  const k = new Kart();
  placeKart(k, s0 + c.gap[0] - 4, 0);
  k.vx = 7;
  let fell = false;
  for (let i = 0; i < 5 / DT; i++) {
    step(t, k, NO_INPUT);
    fell ||= (k.ev & EV_FALL) !== 0;
    k.ev = 0;
  }
  assert.ok(fell, 'it falls');
  assert.equal(t.cutOf(k.s), null, 'and is put back before the fork');
  const back = t.delta(k.s, c.s0);
  assert.ok(back > -40 && back < 60, `${back} m before it`);
});

// ------------------------------------------------------------------ the rocket

const rocket = (o: Partial<Hazard> = {}): Hazard => ({
  id: 1,
  kind: 'rocket',
  owner: 'a',
  s: 10,
  d: 3,
  v: ROCKET_V,
  t0: 0,
  life: ROCKET_LIFE,
  ...o,
});

test('kart rocket: it goes after the next kart ahead', () => {
  const t = getTrack('palmen');
  const karts = [
    { pid: 'near', s: 60 },
    { pid: 'far', s: 90 },
    { pid: 'behind', s: 10 },
  ];
  assert.equal(pickTarget(t, 20, karts), 'near');
  assert.equal(pickTarget(t, 70, karts), 'far');
  assert.equal(pickTarget(t, 300, karts), null, 'nobody in sight');
  assert.equal(pickTarget(t, t.L - 20, karts), 'behind', 'over the start line');
  const c = t.cuts[0];
  assert.equal(
    pickTarget(t, c.s0 - 10, [{ pid: 'short', s: CUT + c.len / 2 }]),
    'short',
    'also in a shortcut',
  );
});

/** Flies a rocket after a kart that drives on at 22 m/s; returns how close it came. */
function chase(t: Track, h: Hazard, s: number, dOf: (left: number) => number) {
  let near = Infinity;
  for (let now = 0; now < h.life; now += 16) {
    const at = hazardAt(t, h, now)!;
    s = t.wrap(s + 22 * 0.016);
    const left = t.delta(at.s, s);
    const d = dOf(left);
    steerRocket(t, h, now, 0.016, { s, d });
    if (Math.abs(t.apart(at.s, s)) < 1.2) near = Math.min(near, Math.abs(h.d - d));
  }
  return near;
}

test('kart rocket: it steers to its target, and a late swerve gets away', () => {
  const t = getTrack('sonnenring');
  assert.ok(chase(t, rocket({ to: 'b' }), 60, () => -4) < 0.5, 'right across the road');
  let d = 0;
  const miss = chase(t, rocket({ d: 0, to: 'b' }), 60, (left) => {
    // 12 m/s to the side when it is 8 m away
    if (left < 8) d = Math.min(5, d + 12 * 0.016);
    return d;
  });
  assert.ok(miss > 1.5, `dodged by ${miss.toFixed(1)} m`);
  // into the shortcut behind the target
  const p = getTrack('palmen');
  const c = p.cuts[0];
  const h = rocket({ s: c.s0 - 25, d: 0, to: 'b' });
  assert.ok(chase(p, h, CUT + 20, () => 1) < 0.6, 'through the shortcut');
  assert.equal(h.cut, 0);
});

test('kart rocket: the bazooka is up, fires with the rocket and folds away', () => {
  const fire = ROCKET_LOAD_MS / 1000;
  assert.ok(Math.abs(bazookaAt(0).up) < 1e-9);
  assert.ok(Math.abs(bazookaAt(fire - 0.05).up - 1) < 0.01);
  assert.ok(bazookaAt(fire - 0.01).loaded && !bazookaAt(fire + 0.01).loaded);
  assert.ok(bazookaAt(fire + 0.01).flash > 0.8 && bazookaAt(fire + 0.01).kick > 0.8);
  assert.equal(bazookaAt(BAZOOKA_S).up, 0);
  // nothing flies (and nothing hits) before that
  assert.equal(hazardAt(getTrack('neon'), rocket({ t0: 550 }), 549), null);
});

/** `a` stands at 60 m; the hazards come from `b` */
function victim(h: Hazard, mates: string[] = []) {
  const sent: KartMsg[] = [];
  const r = new Racer({
    track: getTrack('sonnenring'),
    me: 'a',
    order: ['a', 'b'],
    laps: 1,
    items: true,
    boxes: {},
    hazards: [],
    mates,
    send: (m) => sent.push(m),
  });
  placeKart(r.k, 60, 2);
  r.onEvent({ e: 'shot', h }, 0);
  let ev = 0;
  const go = (from: number, to: number) => {
    for (let now = from; now < to; now += 20) {
      r.frame(now, 0.02, NO_INPUT);
      ev |= r.ev;
      r.ev = 0;
    }
    return ev;
  };
  return { r, go, hits: () => sent.filter((m) => m.a === 'hit') };
}

test('kart items: a hit is felt and reported, a shield takes it, teammates are safe', () => {
  const shot = rocket({ owner: 'b', to: 'a', s: 5, d: -4, t0: 100 });
  const hit = victim(shot);
  hit.go(0, 300);
  const far = hit.r.threat(300);
  assert.ok(far !== null && far > 30 && far < 60, `the warning: ${far} m`);
  assert.ok(hit.go(300, 2500) & HIT_HURT);
  assert.ok(hit.r.lastHit?.kind === 'rocket' && hit.r.lastHit.by === 'b');
  assert.deepEqual(hit.hits(), [{ a: 'hit', id: 1, ok: true }]);
  assert.equal(hit.r.threat(2500), null, 'no more warning');

  const safe = victim(shot);
  safe.r.k.shieldT = 8;
  assert.ok(safe.go(0, 2500) & HIT_BLOCKED);
  assert.deepEqual(safe.hits(), [{ a: 'hit', id: 1, ok: false }]);

  const oil = rocket({ kind: 'oil', owner: 'b', s: 60, d: 2, v: 0, life: 40_000 });
  assert.ok(victim(oil).go(0, 200) & HIT_HURT, 'oil under the wheels');
  assert.equal(victim(oil, ['a', 'b']).go(0, 200) & HIT_HURT, 0, "a teammate's oil");
  assert.equal(victim(shot, ['a', 'b']).go(0, 2500) & HIT_HURT, 0, "a teammate's rocket");
  // the own fresh oil is harmless, later it isn't
  const own = victim({ ...oil, owner: 'a' }, ['a', 'b']);
  assert.equal(own.go(0, 1400) & HIT_HURT, 0);
  assert.ok(own.go(1400, 1700) & HIT_HURT, 'the own old oil, also in a team');
});

// ------------------------------------------------------------------ team races

test('kart teams: 1st + 4th draw with 2nd + 3rd, and the time decides', () => {
  const A = { id: 0, name: 'A', color: '#f00', members: ['a1', 'a4'] };
  const B = { id: 1, name: 'B', color: '#00f', members: ['b2', 'b3'] };
  const race = (...times: (number | null)[]) =>
    teamRace(
      ['a1', 'b2', 'b3', 'a4'].map((pid, i) => ({ pid, place: i + 1, time: times[i] })),
      [A, B],
    );
  assert.deepEqual(
    [1, 2, 3, 4].map((p) => teamPlacePts(p, 4)),
    [4, 3, 2, 1],
  );
  // the first was far ahead, the last just behind
  let [w, l] = race(80_000, 90_000, 91_000, 92_000);
  assert.deepEqual([w.name, w.places, w.bonus, w.pts], ['A', 5, 1, 6]);
  assert.deepEqual([l.name, l.places, l.bonus, l.pts], ['B', 5, 0, 5]);
  // the other way round
  [w, l] = race(80_000, 81_000, 82_000, 120_000);
  assert.deepEqual([w.name, w.pts, l.pts], ['B', 6, 5]);
  // the same time: a draw; an unknown time: no bonus for that team
  assert.deepEqual(
    race(80_000, 85_000, 85_000, 90_000).map((x) => x.pts),
    [5, 5],
  );
  assert.equal(race(80_000, 85_000, 85_000, null)[0].name, 'B');
  // better places beat the faster time
  const [x] = teamRace(
    ['b2', 'b3', 'a1', 'a4'].map((pid, i) => ({ pid, place: i + 1, time: 1000 + i })),
    [A, B],
  );
  assert.deepEqual([x.name, x.pts], ['B', 8]);
});

test('kart teams: a smaller team has the same chance, and the grid is mixed', () => {
  const one = { id: 0, name: 'A', color: '#f00', members: ['a'] };
  const two = { id: 1, name: 'B', color: '#00f', members: ['b', 'c'] };
  const order = (...pids: string[]) =>
    teamRace(
      pids.map((pid, i) => ({ pid, place: i + 1, time: null })),
      [one, two],
    );
  assert.deepEqual(
    order('b', 'a', 'c').map((t) => t.pts),
    [4, 4],
    'the middle is the average',
  );
  assert.equal(order('a', 'b', 'c')[0].name, 'A');
  assert.equal(order('b', 'c', 'a')[0].name, 'B');
  const grid = mixGrid(
    ['a1', 'a2', 'a3', 'b1', 'b2'],
    [{ members: ['a1', 'a2', 'a3'] }, { members: ['b1', 'b2'] }],
  );
  assert.deepEqual(grid, ['a1', 'b1', 'b2', 'a2', 'a3']);
});

describe('kart items and teams over the network', { concurrency: true }, () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'kart: a rocket from the box to the hit, and an emote on the phones',
    { timeout: 90_000 },
    async () => {
      const { host, phones, room } = await setupTable(srv, ['Ada', 'Ben']);
      host.send({
        t: 'start',
        gameId: 'kart',
        settings: { races: 1, laps: 5, track: 'sonnenring', steer: 'touch', items: true },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      const race = await host.game('race');
      assert.deepEqual(race.teams, []);
      const [ada, ben] = phones;
      // emotes reach the phones during the race
      const { emotes } = room;
      ada.ws.send({ t: 'emote', id: emotes[0].id });
      const seen = await ben.ws.wait((m) => m.t === 'emote', 3000, "Ada's emote");
      assert.deepEqual([seen.pid, seen.id], [ada.pid, emotes[0].id]);

      // Ada drives to the item boxes and waits there; Ben stands 25 m ahead
      const t = getTrack('sonnenring');
      const boxes = t.boxes.slice(0, 4);
      const now = () => Date.now() - race.goAt;
      const k = new Kart();
      const row = (p: typeof ada, s: number) => {
        placeKart(k, t.wrap(s), 0);
        p.ws.send({ t: 'game', a: 'st', k: packKart(k, now()) });
      };
      await sleep(Math.max(0, -now()) + 100);
      for (let s = 0; s < boxes[0].s + 25; s += 6) {
        row(ada, Math.min(s, boxes[0].s));
        row(ben, s);
        await sleep(200);
      }
      // Ada's phone: its messages are the real ones (a field of theirs once hid their type: no rocket
      // and no oil ever reached the server)
      const pad = new Racer({
        track: t,
        me: ada.pid,
        order: race.order,
        laps: 5,
        items: true,
        boxes: {},
        hazards: [],
        send: (m) => ada.ws.send({ t: 'game', ...m }),
      });
      placeKart(pad.k, boxes[0].s, 0);
      const use = (item: Item) => {
        pad.item = item;
        pad.uses = 1;
        pad.useItem(now());
      };
      // the dice until there is a rocket
      type Ev = Msg['data'];
      const next = (p: typeof ada, ok: (e: Ev) => boolean, what: string) =>
        p.ws.wait((m) => m.t === 'gameEvent' && ok(m.data), 5000, what).then((m) => m.data);
      let item = '';
      for (let i = 0; item !== 'rocket'; i++) {
        assert.ok(i < 60, 'a rocket at last');
        row(ada, boxes[0].s);
        row(ben, boxes[0].s + 25);
        const got = next(ada, (e) => e.e === 'item', 'the item');
        ada.ws.send({ t: 'game', a: 'box', id: boxes[i % 4].id });
        const e = await got;
        item = e.item;
        for (let u = 0; item && item !== 'rocket' && u < e.uses; u++) {
          // (the server answers every use, too: not to be taken for the next box)
          const used = next(ada, (x) => x.e === 'item', 'the item is used');
          use(item as Item);
          await used;
        }
        await sleep(item === 'rocket' ? 0 : i % 4 === 3 ? 1000 : 50);
      }
      const shot = next(ben, (e) => e.e === 'shot' && e.h.kind === 'rocket', 'the shot');
      const used = now();
      use('rocket');
      const { h } = await shot;
      assert.equal(h.to, ben.pid, 'after Ben');
      assert.ok(Math.abs(h.t0 - used - ROCKET_LOAD_MS) < 150, 'it fires when the bazooka is up');
      const gone = next(ada, (e) => e.e === 'gone', 'the hit');
      await sleep(700);
      ben.ws.send({ t: 'game', a: 'hit', id: h.id, ok: true });
      assert.deepEqual(await gone, {
        e: 'gone',
        id: h.id,
        victim: ben.pid,
        by: ada.pid,
        kind: 'rocket',
        ok: true,
      });
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test('kart: a team race of 4 bots on a track with a shortcut', { timeout: 120_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['T0', 'T1', 'T2', 'T3']);
    host.send({ t: 'select', gameId: 'kart' });
    await host.wait((m) => m.t === 'room' && m.selectedGame === 'kart');
    host.send({ t: 'teamMode', on: true });
    await host.wait((m) => m.t === 'room' && m.teams.enabled, 3000, 'teams on');
    phones.forEach((p, i) => p.ws.send({ t: 'team', team: i % 2 }));
    await host.wait(
      (m) => m.t === 'room' && phones.every((p, i) => m.teams.of[p.pid] === i % 2),
      3000,
      'the teams',
    );
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 1 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    host.send({
      t: 'start',
      gameId: 'kart',
      settings: { races: 1, laps: 1, track: 'palmen', steer: 'touch', items: true },
    });
    const intro = await host.game('intro');
    assert.equal(intro.teams.length, 2);
    host.send({ t: 'next' });
    const race = await host.game('race');
    const team = (pid: string) => race.teams.findIndex((x: Msg) => x.members.includes(pid));
    assert.notEqual(team(race.order[0]), team(race.order[1]), 'a mixed grid');
    const res = await host.game('results', () => true, 100_000);
    const [w, l] = res.teams;
    assert.equal(w.places + l.places, 10, '4 + 3 + 2 + 1');
    assert.equal(w.pts + l.pts, 11, 'and one for the faster team');
    assert.ok(w.pts >= l.pts && w.total === w.pts);
    const mine = await phones[0].ws.game('results');
    assert.equal(mine.team.id, 0);
    assert.equal(mine.total, mine.team.total);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});

// Kart: the shortcuts, the homing rocket and its bazooka, oil, and team races.
import { AIM_R, AIM_S, BLAST_MS, orbitalAt, STRIKE_MS } from '../shared/games/kart/orbital.ts';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getTrack, TRACK_IDS } from '../shared/games/kart/tracks.ts';
import { CUT, DS, F_GAP, newFrame, type Track } from '../shared/games/kart/track.ts';
import {
  DT,
  EV_FALL,
  EV_LAND,
  EV_TAKEOFF,
  EV_WALL,
  Kart,
  NO_INPUT,
  placeKart,
  startJet,
  step,
  ZAP_T,
} from '../shared/games/kart/physics.ts';
import { Driver } from '../shared/games/kart/driver.ts';
import { HIT_BLOCKED, HIT_HURT, Racer } from '../shared/games/kart/racer.ts';
import { cleanRow, packKart, RemoteKart, unpackKart } from '../shared/games/kart/remote.ts';
import { JET_FIRE, JET_LIFT, JET_OUT, JET_S, JET_V, jetAt } from '../shared/games/kart/jet.ts';
import { happened, marksOf } from '../shared/games/kart/noise.ts';
import { BAZOOKA_S, bazookaAt } from '../shared/games/kart/bazooka.ts';
import { mixGrid, teamPlacePts, teamRace } from '../shared/games/kart/teams.ts';
import {
  BOX_AGAIN_MS,
  COUNTDOWN_MS,
  hazardAt,
  itemOdds,
  Laps,
  pickTarget,
  rollItem,
  ROCKET_LIFE,
  ROCKET_LOAD_MS,
  ROCKET_V,
  SHOCK_R,
  steerRocket,
  type Hazard,
  type Item,
  type KartMsg,
  type KartPlayerEvent,
  type KartRow,
  type RollFor,
} from '../shared/games/kart.ts';
import { KartGame } from '../server/games/kart/index.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

// ------------------------------------------------------------------ shortcuts

const withCuts = TRACK_IDS.map(getTrack).filter((t) => t.cuts.length);

test('kart shortcuts: they leave and join the track smoothly, and are shorter', () => {
  for (const id of ['palmen', 'vulkan'])
    assert.ok(getTrack(id).cuts.length, `${id} has a shortcut`);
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
    for (const { i, mud, secret, gap } of t.cuts) {
      const id = `${t.id}, shortcut ${i}`;
      const short = lap(t, i, mud);
      assert.ok(short.onCut > 1, `${id}: through the shortcut`);
      assert.equal(short.ev & EV_WALL, 0, `${id}: no wall at the forks`);
      assert.equal(short.falls, 0);
      assert.ok(short.time < round.time - 1, `${id}: ${short.time} s instead of ${round.time} s`);
      if (mud)
        assert.ok(lap(t, i).time > short.time + 0.5, `${id}: without a boost the mud costs most`);
      // (whoever finds a secret one needs nothing else)
      else if (!secret) assert.ok(gap[1] > 0, `${id}: it needs a boost or a jump`);
      if (gap[1]) assert.ok(short.ev & EV_TAKEOFF && short.ev & EV_LAND, `${id}: over the hole`);
    }
  }
});

test('kart shortcuts: the flawless bonus lasts from the fork to the merge', () => {
  for (const t of withCuts)
    for (const c of t.cuts) {
      const k = new Kart();
      placeKart(k, t.wrap(c.s0 - 90), 0);
      k.vx = 18;
      k.clean = 1;
      const d = new Driver({ skill: 1, line: 0, drifts: false });
      d.cut = c.i;
      let on = false;
      let out = false;
      for (let time = 0; time < 30 && !out; time += DT) {
        if (c.mud && t.cutOf(k.s)) k.boostT = Math.max(k.boostT, 0.1);
        step(t, k, d.drive(t, k, DT));
        on ||= t.cutOf(k.s) === c;
        out = on && !k.air && !t.cutOf(k.s) && t.delta(c.s0 + c.span, k.s) > 20;
      }
      assert.ok(out, `${t.id}, shortcut ${c.i}: through it`);
      assert.equal(k.clean, 1, `${t.id}, shortcut ${c.i}: nothing lost`);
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

test('kart shockwave: throws rivals nearby aside, not the team, and a shield takes it', () => {
  // `a` is at 60 m, 2 m left of the middle; the wave comes from `b`
  const hitBy = (s: number, d: number, o: { mates?: string[]; shield?: boolean } = {}) => {
    const { r, go } = victim(rocket({ owner: 'x', s: 400, t0: 1e6 }), o.mates);
    const sent: KartMsg[] = [];
    r.send = (m) => sent.push(m);
    go(0, 40);
    r.k.vx = 20;
    if (o.shield) r.k.shieldT = 5;
    r.onEvent({ e: 'wave', pid: 'b', s, d }, 40);
    return { r, msg: sent.filter((m) => m.a === 'shoved') };
  };
  const left = hitBy(55, 0);
  assert.deepEqual(left.msg, [{ a: 'shoved', by: 'b', ok: true }]);
  assert.ok(left.r.k.vy > 5 && left.r.k.vx < 15, 'away from the wave, and slower');
  assert.ok(left.r.ev & HIT_HURT && left.r.lastHit?.kind === 'shock');
  assert.ok(hitBy(55, 4).r.k.vy < -5, 'to the other side');
  assert.equal(hitBy(60 - SHOCK_R - 2, 2).msg.length, 0, 'too far away');
  assert.equal(hitBy(55, 0, { mates: ['a', 'b'] }).msg.length, 0, "a teammate's");
  const safe = hitBy(55, 0, { shield: true });
  assert.deepEqual(safe.msg, [{ a: 'shoved', by: 'b', ok: false }]);
  assert.ok(safe.r.k.shieldT === 0 && safe.r.k.vx === 20, 'the shield is used up');
});

test('kart shockwave: it blows up the rocket behind the kart that uses it', () => {
  const { r, go, hits } = victim(rocket({ owner: 'b', to: 'a', s: 5, d: 2, t0: 0 }));
  go(0, 200);
  const blast = (now: number) => {
    r.item = 'shock';
    r.uses = 1;
    r.useItem(now);
  };
  blast(200);
  assert.equal(r.hazards.size, 1, 'still too far away');
  go(200, 800);
  blast(800);
  assert.equal(r.hazards.size, 0);
  assert.deepEqual(hits(), [{ a: 'hit', id: 1, ok: false }]);
  assert.equal(go(800, 2500) & HIT_HURT, 0, 'nothing comes any more');
});

/** The referee without a room: karts at these places (m), and what it tells everybody. */
function referee(places: Record<string, number>) {
  const events: Record<string, unknown>[] = [];
  const racers = new Map(
    Object.entries(places).map(([pid, s]) => [
      pid,
      {
        pid,
        s,
        laps: { lap: 0, dist: () => s },
        time: null,
        row: null,
        item: null,
        uses: 0,
        next: null,
        used: 0,
        hits: 0,
        waveAt: -Infinity,
        waveGot: new Set(),
        boxAt: new Map(),
      },
    ]),
  );
  const at = { now: 5000 };
  const stats: string[] = [];
  const g: KartGame = Object.assign(Object.create(KartGame.prototype), {
    track: getTrack('sonnenring'),
    phase: 'race',
    racers,
    teams: [],
    boxes: {},
    hazards: [],
    nextId: 1,
    s: { items: true, laps: 5 },
    now: () => at.now,
    ctx: {
      hostEvent: () => {},
      broadcastEvent: (e: Record<string, unknown>) => events.push(e),
      playerEvent: (_: string, e: Record<string, unknown>) => events.push(e),
      stat: (pid: string) => stats.push(pid),
      unlock: () => {},
      moderate: () => {},
      profile: () => null,
      isOnline: () => true,
      isBot: () => false,
    },
  });
  type R = Parameters<KartGame['onRow']>[0];
  const racer = (pid: string) => racers.get(pid) as unknown as R;
  const say = (pid: string, m: unknown) => g.onPlayer(pid, m as KartMsg);
  return { g, at, events, stats, racer, say };
}

/** The race of the host's view once the flight over the track is skipped ("Weiter"). */
async function landed(host: Awaited<ReturnType<typeof setupTable>>['host']) {
  const r = await host.game('race');
  if (r.goAt - Date.now() > COUNTDOWN_MS + 100) host.send({ t: 'next' });
  return host.game('race', (g: Msg) => g.goAt - Date.now() <= COUNTDOWN_MS + 100);
}

test('kart shockwave: the server believes a victim once, near the wave and right after it', () => {
  const { g, at, events, stats, racer, say } = referee({ a: 60, b: 66, c: 200, d: 62 });
  g.teams = [{ id: 0, name: 'A', color: '#f00', members: ['a', 'd'] }];
  const shoved = () => events.filter((e) => e.e === 'shoved');
  say('b', { a: 'shoved', by: 'a', ok: true });
  assert.equal(shoved().length, 0, 'there was no wave');
  Object.assign(racer('a'), { item: 'shock', uses: 1 });
  say('a', { a: 'use', s: 60, d: 0, v: 20, at: at.now });
  assert.ok(events.some((e) => e.e === 'wave' && e.pid === 'a'));
  at.now += 200;
  for (const by of ['a', 'zz', 7, null]) say('a', { a: 'shoved', by, ok: true });
  say('c', { a: 'shoved', by: 'a', ok: true });
  say('d', { a: 'shoved', by: 'a', ok: true });
  assert.equal(shoved().length, 0, 'oneself, nobody, too far away, a teammate');
  say('b', { a: 'shoved', by: 'a', ok: true });
  say('b', { a: 'shoved', by: 'a', ok: true });
  assert.deepEqual(shoved(), [{ e: 'shoved', victim: 'b', by: 'a', ok: true }]);
  assert.deepEqual(stats, ['a'], 'counts as a hit');
  racer('a').waveGot.clear();
  at.now += 5000;
  say('b', { a: 'shoved', by: 'a', ok: true });
  assert.equal(shoved().length, 1, 'long over');
});

test('kart: an item box is back for whoever drives 10 m behind, not for the one who took it', () => {
  const { g, at, events, say } = referee({ a: 0, b: 0 });
  const box = g.track.boxes[0];
  for (const r of g.racers.values()) r.s = box.s;
  const take = (pid: string) => {
    events.length = 0;
    say(pid, { a: 'box', id: box.id });
    return events.some((e) => e.e === 'box');
  };
  assert.ok(take('a'), 'the first');
  assert.ok(!take('b'), 'at the same moment: gone');
  // 10 m at 100 km/h
  at.now += 360;
  assert.ok(!take('a'), 'a cannot stand there and collect');
  assert.ok(take('b'), 'b gets one, too');
  assert.ok(g.racers.get('b')!.item, 'and an item');
  at.now += 4000;
  assert.ok(take('a'), 'on the next lap a may again');
});

test('kart: a phone standing in an item box asks for it once', () => {
  const t = getTrack('sonnenring');
  let asked = 0;
  const r = new Racer({
    track: t,
    me: 'a',
    order: ['a'],
    laps: 1,
    items: true,
    boxes: {},
    hazards: [],
    send: (m) => {
      if (m.a === 'box') asked++;
    },
  });
  placeKart(r.k, t.boxes[0].s, t.boxes[0].d);
  for (let now = 1; now < 3000; now += 50) r.frame(now, 0.05, NO_INPUT);
  assert.equal(asked, 1);
});

test('kart: two items, one button: the first is used up, then the second moves up', () => {
  const { g, at, events, racer, say } = referee({ a: 0, b: 300 });
  const box = g.track.boxes[0];
  const a = racer('a');
  a.s = box.s;
  const open = () => {
    at.now += 10_000;
    say('a', { a: 'box', id: box.id });
    return events.filter((e) => e.e === 'item').at(-1)!;
  };
  const one = open();
  assert.ok(one.got && one.got === one.item && one.next === null);
  const two = open();
  assert.ok(two.got && two.got === two.next && two.item === one.item);
  const three = open();
  assert.ok(three.got === null && three.next === two.next, 'no room for a third');
  Object.assign(a, { item: 'boost3', uses: 3, next: 'shield' });
  const seen: unknown[] = [];
  for (let i = 0; i < 5; i++) {
    say('a', { a: 'use', s: a.s, d: 0, v: 20, at: at.now });
    const e = events.filter((x) => x.e === 'item').at(-1)!;
    assert.ok(!('got' in e), 'nothing new');
    seen.push([e.item, e.uses, e.next, e.used]);
  }
  assert.deepEqual(seen, [
    ['boost3', 2, 'shield', 1],
    ['boost3', 1, 'shield', 2],
    ['shield', 1, null, 3],
    [null, 0, null, 4],
    [null, 0, null, 5],
  ]);
});

test('kart afterburner: whoever leads may light it, too, and is carried just as far', () => {
  const v = victim(rocket({ t0: 1e6 }));
  const { r } = v;
  placeKart(r.k, 60, 0);
  r.k.vx = 25;
  Object.assign(r, { item: 'jet', uses: 1 });
  const b = new Kart();
  placeKart(b, 40, 0);
  r.onEvent({ e: 'tick', t: 0, k: [null, packKart(b, 0)] }, 0);
  r.useItem(1);
  assert.ok(r.item === null && r.k.jetT === JET_S);
  for (let now = 16; r.k.jetT > 0; now += 16) r.frame(now, 0.016, NO_INPUT);
  assert.ok(r.track.delta(60, r.k.s) > 250);
  assert.ok(r.k.boostT > 0, 'and rolls out with a push');
});

test('kart: only the ticked items come out of the boxes', () => {
  const roll = (o: Parameters<typeof itemOdds>[0]) =>
    new Set(Array.from({ length: 200 }, (_, i) => rollItem(o, i / 200)));
  const behind = { gap: 80, aim: true, strike: true, last: 80 };
  assert.deepEqual(roll({ ...behind, only: ['rocket', 'oil'] }), new Set(['rocket', 'oil']));
  // the odds among the ticked ones stay as they were
  const odds = (only?: Item[]) => new Map(itemOdds({ gap: 80, aim: true, only }));
  assert.equal(odds(['rocket', 'boost']).get('rocket'), odds().get('rocket'));
  // left out: no guaranteed afterburner for the last one, nothing more of it in wild races
  assert.ok(!roll({ ...behind, only: ['boost', 'oil'] }).has('jet'));
  assert.deepEqual(roll({ ...behind, wild: true, only: ['shield'] }), new Set(['shield']));
  // nothing that suits its place is left: any of the others that is of use
  assert.deepEqual(roll({ gap: 400, aim: false, only: ['oil'] }), new Set(['oil']));
  assert.deepEqual(roll({ gap: 0, aim: false, only: ['rainbow'] }), new Set(['rainbow']));
  assert.deepEqual(roll({ gap: 40, aim: false, last: 40, only: ['jet'] }), new Set(['jet']));
  // … and if there is none, the box is empty
  for (const only of [['rocket'], ['orbital'], ['jet']] as Item[][])
    assert.deepEqual(roll({ gap: 0, aim: true, strike: true, only }), new Set([null]));
  // the referee rolls with the lobby's choice
  const { g, racer, say } = referee({ a: 0, b: 300 });
  g.s.kinds = ['shield'];
  const box = g.track.boxes[0];
  Object.assign(racer('a'), { s: box.s });
  say('a', { a: 'box', id: box.id });
  assert.equal(racer('a').item, 'shield');
  // the leader and a box of rockets: it stays without
  g.s.kinds = ['rocket'];
  Object.assign(racer('b'), { s: g.track.wrap(box.s) });
  racer('a').s = g.track.wrap(box.s - 60);
  g.boxes = {};
  say('b', { a: 'box', id: box.id });
  assert.equal(racer('b').item, null);
});

test('kart: one afterburner at a time, and the server knows who is last', () => {
  const { g, racer } = referee({ a: 0, b: 300, c: 700 });
  const jet = (pid: string) => {
    const odds = itemOdds(g.rollFor(racer(pid)));
    return odds.find(([it]) => it === 'jet')![1] / odds.reduce((n, [, w]) => n + w, 0);
  };
  assert.ok(Math.abs(jet('a') - 0.5) < 1e-9, 'last, 700 m behind');
  assert.ok(jet('b') > 0 && jet('b') < 0.1, 'not the last one');
  assert.equal(jet('c'), 0, 'the leader');
  // it holds one already, in either slot
  Object.assign(racer('a'), { item: 'jet', uses: 1 });
  assert.equal(jet('a'), 0);
  Object.assign(racer('a'), { item: 'oil', next: 'jet' });
  assert.equal(jet('a'), 0);
  // the others are home: still the last one
  Object.assign(racer('a'), { item: null, next: null });
  for (const pid of 'bc') racer(pid).time = 1;
  assert.ok(Math.abs(jet('a') - 0.5) < 1e-9);
});

test('kart: a quick double tap uses two items, also before the server has answered', () => {
  const { r } = victim(rocket({ s: 400, t0: 1e6 }));
  const has = () => [r.item, r.uses, r.next];
  const say = (e: Partial<KartPlayerEvent>, now: number) =>
    r.onEvent({ e: 'item', uses: 1, next: null, ...e } as KartPlayerEvent, now);
  say({ item: 'shield', next: 'shock', used: 0, got: 'shock' }, 0);
  r.useItem(100);
  assert.deepEqual(has(), ['shock', 1, null]);
  r.useItem(150);
  assert.deepEqual(has(), [null, 0, null]);
  // the answer to the first tap: the second item does not come back
  say({ item: 'shock', used: 1 }, 180);
  assert.deepEqual(has(), [null, 0, null]);
  // a box that was opened before the second tap arrived
  say({ item: 'shock', next: 'oil', used: 1, got: 'oil' }, 190);
  assert.deepEqual(has(), ['oil', 1, null]);
  say({ item: 'oil', used: 2 }, 230);
  assert.deepEqual(has(), ['oil', 1, null]);
  // a tap that never arrived: after a while the server is right
  r.useItem(300);
  say({ item: 'oil', used: 2 }, 5000);
  assert.deepEqual([...has(), r.used], ['oil', 1, null, 2]);
});

// ------------------------------------------------------------------ the orbital strike

test('kart orbital strike: it burns its target after 6 s, then the kart is back on the road', () => {
  const run = (set: (r: Racer) => void = () => {}, to = 'a') => {
    const { r, go } = victim(rocket({ owner: 'x', s: 400, t0: 1e6 }));
    const sent: KartMsg[] = [];
    r.send = (m) => sent.push(m);
    go(0, 40);
    r.onEvent({ e: 'strike', strike: { by: 'b', to, t0: 40 } }, 40);
    set(r);
    const early = go(40, 40 + BLAST_MS - 60);
    assert.ok(!(early & HIT_HURT), 'not before the beam');
    const ev = go(40 + BLAST_MS - 60, 40 + BLAST_MS + 60);
    return { r, go, ev, msg: sent.filter((m) => m.a === 'zapped') };
  };
  const { r, go, ev, msg } = run((x) => (x.k.shieldT = 60));
  assert.deepEqual(msg, [{ a: 'zapped', ok: true }], 'said once, and no shield helps');
  assert.ok(ev & HIT_HURT && r.lastHit?.kind === 'orbital');
  assert.ok(r.k.zap && r.k.vx === 0, 'bones in a kart that stands still');
  // the others see it, too – and neither a fallen nor a blinking kart is taken for it
  const seen = (k: Kart) => unpackKart(cleanRow(packKart(k, 0))!, new Kart());
  assert.ok(seen(r.k).zap && seen(r.k).fallT > 0 && seen(r.k).ghostT === 0);
  const fallen = Object.assign(new Kart(), { fallT: 1, ghostT: 1 });
  assert.ok(!seen(fallen).zap && seen(fallen).fallT > 0);
  assert.ok(!seen(Object.assign(new Kart(), { ghostT: 1 })).zap);
  go(40 + BLAST_MS + 60, 40 + BLAST_MS + 60 + ZAP_T * 1000);
  assert.ok(!r.k.zap && r.k.fallT <= 0 && r.k.ghostT > 0, 'respawned');
  assert.equal(r.strike, null, 'over');
  // a rainbow takes it
  const safe = run((x) => (x.k.rainbowT = 60));
  assert.deepEqual(safe.msg, [{ a: 'zapped', ok: false }]);
  assert.ok(!safe.r.k.zap);
  // somebody else's
  const other = run(undefined, 'c');
  assert.ok(!other.msg.length && !other.r.k.zap);
});

test('kart orbital strike: the lasers end on the kart, and everything has its time', () => {
  assert.equal(orbitalAt(-0.1), null);
  assert.ok(Math.abs(orbitalAt(0)!.r - AIM_R) < 1e-9);
  assert.ok(orbitalAt(2)!.r > orbitalAt(4)!.r);
  const locked = orbitalAt(AIM_S)!;
  assert.ok(locked.r < 1e-9 && locked.charge === 0 && locked.beam === null);
  assert.equal(orbitalAt(BLAST_MS / 1000)!.beam, 0);
  assert.equal(orbitalAt(STRIKE_MS / 1000), null);
});

test('kart orbital strike: the server aims at the first rival and believes only its target', () => {
  const { g, at, events, stats, racer, say } = referee({ a: 0, b: 100, c: 300, d: 200 });
  for (const pid of 'abcd') racer(pid).row = packKart(new Kart(), 0);
  const of = (e: string) => events.filter((x) => x.e === e);
  const odds = (pid: string) =>
    itemOdds(g.rollFor(racer(pid))).find(([it]) => it === 'orbital')![1];
  assert.ok(odds('a') > 0 && odds('c') === 0, 'for those behind, not for the first');
  const use = (pid: string) => say(pid, { a: 'use', s: 0, d: 0, v: 20, at: at.now });
  Object.assign(racer('a'), { item: 'orbital', uses: 1 });
  assert.equal(odds('b'), 0, 'somebody has one already');
  use('a');
  assert.deepEqual(of('strike'), [{ e: 'strike', strike: { by: 'a', to: 'c', t0: at.now } }]);
  assert.equal(odds('b'), 0, 'one is on');
  at.now += 2000;
  say('c', { a: 'zapped', ok: true });
  assert.equal(of('zapped').length, 0, 'too early');
  at.now += BLAST_MS - 2000 + 50;
  say('b', { a: 'zapped', ok: true });
  assert.equal(of('zapped').length, 0, 'not the target');
  say('c', { a: 'zapped', ok: true });
  say('c', { a: 'zapped', ok: true });
  assert.deepEqual(of('zapped'), [{ e: 'zapped', victim: 'c', by: 'a', ok: true }]);
  assert.deepEqual(stats, ['a']);
  // the teammate in front is spared
  g.teams = [{ id: 0, name: 'A', color: '#f00', members: ['a', 'c'] }];
  Object.assign(racer('a'), { item: 'orbital', uses: 1 });
  use('a');
  assert.equal(g.strike?.to, 'd');
  // nobody left: it stays in the kart
  g.strike = null;
  for (const pid of 'bcd') racer(pid).time = 1;
  Object.assign(racer('a'), { item: 'orbital', uses: 1 });
  use('a');
  assert.ok(g.strike === null && racer('a').item === 'orbital');
});

// ------------------------------------------------------------------ the afterburner

test('kart afterburner: at least every fourth box of the last one, more with the distance', () => {
  const share = (o: Partial<RollFor>) => {
    const odds = itemOdds({ gap: 0, aim: true, strike: true, ...o });
    return odds.find(([it]) => it === 'jet')![1] / odds.reduce((n, [, w]) => n + w, 0);
  };
  for (const wild of [false, true]) {
    let before = 0.25;
    for (const m of [1, 50, 150, 300, 600]) {
      const p = share({ gap: m, last: m, wild });
      assert.ok(p > before && p <= 0.5 + 1e-9, `${m} m: ${p}`);
      before = p;
    }
    assert.ok(Math.abs(share({ gap: 2000, last: 2000, wild }) - 0.5) < 1e-9, 'and no more');
    // everybody else: a rare item for those far behind, none for the first
    assert.equal(share({ gap: 0, wild }), 0);
    assert.ok(share({ gap: 50, wild }) < share({ gap: 150, wild }));
    assert.ok(share({ gap: 150, wild }) < 0.05);
  }
  assert.equal(share({ gap: 300, last: 300, jet: false }), 0);
});

test('kart afterburner: it unfolds part by part, burns, and folds away', () => {
  assert.equal(jetAt(0).drum, 0);
  assert.ok(jetAt(0.25).drum > 0.9 && jetAt(0.25).bell < 0.01, 'first the drum');
  const ready = jetAt(JET_FIRE - 0.01);
  for (const part of ['drum', 'pipes', 'bell', 'zoom'] as const)
    assert.ok(Math.abs(ready[part] - 1) < 0.01, `${part} is out before it fires`);
  assert.equal(ready.burn, 0);
  assert.ok(jetAt(JET_FIRE + 0.2).burn === 1 && jetAt(JET_OUT - 0.2).burn === 1);
  const folding = jetAt(JET_OUT + 0.7);
  assert.ok(folding.burn === 0 && folding.bell === 0 && folding.drum === 1, 'back in');
  assert.deepEqual([jetAt(JET_S).drum, jetAt(JET_S).zoom], [0, 0]);
  // no jump anywhere (apart from the flash when it fires)
  for (let t = 0; t < JET_S; t += 0.01)
    for (const part of ['drum', 'pipes', 'bell', 'burn', 'zoom', 'gear', 'wings', 'lift'] as const)
      assert.ok(Math.abs(jetAt(t + 0.01)[part] - jetAt(t)[part]) < 0.2, `${part} at ${t}`);
  // like a plane: the wheels only move in the air, and are gone while it burns
  for (let t = 0; t < JET_S; t += 0.01) {
    const { gear, wings, lift } = jetAt(t);
    if (gear > 0) assert.ok(lift > 0.15, `wheels ${gear} at ${t}, only ${lift} m up`);
    if (t > JET_FIRE + 0.2 && t < JET_OUT) assert.ok(gear === 1 && Math.abs(wings - 1) < 0.01);
  }
});

/** Rides the afterburner from `s`; `each`: after every step. */
function burn(t: Track, k: Kart, each: () => void = () => {}) {
  startJet(t, k);
  let way = 0,
    top = 0,
    secs = 0;
  while (k.jetT > 0) {
    const from = k.s;
    // (a thumb that pulls, brakes and drifts changes nothing)
    step(t, k, { steer: 1, gas: 0, brake: true, drift: true });
    way += t.delta(from, k.s);
    top = Math.max(top, k.vx);
    secs += DT;
    each();
  }
  return { way, top, secs };
}

test('kart afterburner: on rails round every track, fast, and not too far', () => {
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    for (let s = 0; s < t.L; s += 75) {
      const k = new Kart();
      placeKart(k, s, 3);
      k.vx = 26;
      const laps = new Laps(t.L);
      laps.sec = laps.sectorOf(s);
      laps.lap = 0;
      const d0 = laps.dist(s);
      let since = 0;
      const { way, top, secs } = burn(t, k, () => {
        assert.equal(t.cutOf(k.s), null, `${id}: no shortcut`);
        assert.ok(!k.air && k.fallT === 0);
        if ((since += DT) < 0.05) return;
        since = 0;
        laps.see(k.s);
      });
      assert.ok(Math.abs(secs - JET_S) < 0.02);
      assert.ok(top > JET_V - 1 && top <= JET_V, `${top} m/s`);
      assert.ok(Math.abs(k.d) < 0.01 && Math.abs(k.psi) < 0.01, 'in the middle of the road');
      // the leader drives on at 27 m/s: a good part of the way made up, not half a lap
      const gain = way - 27 * JET_S;
      assert.ok(gain > 160 && gain < 200, `${id}: made up ${gain.toFixed(0)} m`);
      laps.see(k.s);
      assert.ok(Math.abs(laps.dist(k.s) - d0 - way) < 1, `${id}: every metre counts`);
      // and drives on from there
      let ev = 0;
      const driver = new Driver({ skill: 1, line: 0, drifts: false });
      for (let i = 0; i < 2 / DT; i++) {
        step(t, k, driver.drive(t, k, DT));
        ev |= k.ev;
      }
      assert.equal(ev & EV_FALL, 0, `${id}: no fall after it (from ${s})`);
      assert.ok(k.vx > 18, `${id}: rolls on at ${k.vx.toFixed(0)} m/s`);
    }
  }
});

test('kart afterburner: out of a shortcut it finds back, out of the air it flies on', () => {
  for (const t of withCuts) {
    const k = new Kart();
    placeKart(k, CUT + 20, 1);
    k.vx = 15;
    burn(t, k);
    assert.equal(t.cutOf(k.s), null, `${t.id}: back on the track`);
  }
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 100, 0);
  const up = t.toWorld(110, 2, 3, newFrame());
  Object.assign(k, { air: true, lastS: 100, p: [up.x, up.y, up.z], v: [20, 0, 0] });
  startJet(t, k);
  assert.ok(!k.air && Math.abs(t.delta(110, k.s)) < 1, `under it: ${k.s}`);
  assert.ok(Math.abs(k.d - 2) < 0.2 && Math.abs(k.hop - 3) < 0.3, 'where it was in the picture');
  for (let i = 0; i < 1 / DT; i++) step(t, k, NO_INPUT);
  assert.ok(Math.abs(k.hop - JET_LIFT) < 0.1, 'at its own height from there');
  while (k.jetT > 0) step(t, k, NO_INPUT);
  assert.equal(k.hop, 0, 'and down on its wheels at the end');
});

test('kart afterburner: other screens play it along, and the wire only lets a real one through', () => {
  const t = getTrack('neon');
  const k = new Kart();
  placeKart(k, 50, 2);
  k.vx = 25;
  startJet(t, k);
  const r = new RemoteKart(t);
  let worst = 0;
  let high = 0;
  // a row every 50 ms, 200 ms late, and a while without any
  const rows: KartRow[] = [];
  for (let ms = 0; ms < JET_S * 1000; ms += 50) {
    rows.push(cleanRow(packKart(k, ms), true)!);
    const late = ms / 50 - 4;
    if (late >= 0 && !(ms > 2000 && ms < 2400)) r.push(rows[late], ms);
    if (r.has && ms > 400) {
      worst = Math.max(worst, Math.abs(t.delta(r.shown.s, k.s)));
      high = Math.max(high, Math.abs(r.shown.hop - k.hop));
    }
    for (let i = 0; i < 12; i++) step(t, k, NO_INPUT);
    r.update(0.05);
  }
  assert.ok(worst < 6, `never further off than ${worst.toFixed(1)} m at 400 km/h`);
  // (a row says how much of it is left in steps of 50 ms)
  assert.ok(high < 0.5, `… or ${high.toFixed(2)} m in height`);

  startJet(t, k);
  k.vx = JET_V;
  k.rainbowT = 1;
  const row = packKart(k, 0);
  assert.deepEqual(cleanRow(row, true), row);
  assert.ok(Math.abs(unpackKart(row, new Kart()).jetT - JET_S) < 0.06);
  const fake = unpackKart(cleanRow(row)!, new Kart());
  assert.ok(fake.jetT === 0 && fake.vx <= 60, 'without the item: no engine, no speed');
  assert.ok(fake.rainbowT > 0, 'the rest of the row stays');
});

/** `a` stands at 60 m with `d`, `b` comes past with the afterburner. */
function overtaken(d: number, o: { set?: (k: Kart) => void; dt?: number } = {}) {
  const v = victim(rocket({ t0: 1e6 }));
  const t = v.r.track;
  placeKart(v.r.k, 60, d);
  o.set?.(v.r.k);
  const b = new Kart();
  placeKart(b, 20, 0);
  startJet(t, b);
  b.jetT = JET_S - JET_FIRE - 0.5;
  b.vx = JET_V;
  let hits = 0;
  const dt = o.dt ?? 0.016;
  for (let now = 0; now < 900; now += dt * 1000) {
    v.r.onEvent({ e: 'tick', t: now, k: [null, packKart(b, now)] }, now);
    v.r.frame(now, dt, NO_INPUT);
    if (v.r.ev & (HIT_HURT | HIT_BLOCKED)) hits++;
    v.r.ev = 0;
    for (let i = 0; i < Math.round(dt / DT); i++) step(t, b, NO_INPUT);
  }
  return { ...v, b, hits };
}

test('kart afterburner: it flies over everybody and touches nobody', () => {
  // up before it is fast, up as long as it burns
  for (let t = JET_FIRE; t <= JET_OUT; t += 0.05) assert.equal(jetAt(t).lift, JET_LIFT);
  assert.deepEqual(
    [jetAt(0.3).lift, jetAt(JET_S - 0.2).lift],
    [0, 0],
    'on the road before and after',
  );
  // (a bot looks only every 50 ms: five metres)
  for (const dt of [0.016, 0.05])
    for (const d of [0, 0.5, 1.5]) {
      const { r, b, hits } = overtaken(d, { dt });
      assert.ok(r.track.delta(r.k.s, b.s) > 30, 'it is past');
      assert.equal(hits, 0);
      assert.ok(r.k.tumbleT === 0 && r.k.spinT === 0);
      assert.ok(Math.abs(r.k.vx) < 0.5 && Math.abs(r.k.d - d) < 0.1, 'not even a nudge');
    }
  // not even a rainbow gets at it
  assert.equal(overtaken(0, { set: (k) => (k.rainbowT = 6) }).hits, 0);
});

test('kart afterburner: with it nothing hurts, no box is taken, and the sound follows', () => {
  const v = victim(rocket({ kind: 'oil', owner: 'b', s: 100, d: 0, v: 0, life: 40_000 }));
  const { r } = v;
  const box = r.track.boxes[0].s;
  placeKart(r.k, 80, 0);
  r.k.vx = 25;
  r.item = 'jet';
  r.uses = 1;
  r.useItem(0);
  assert.ok(r.item === null && r.k.jetT === JET_S);
  const heard: string[] = [];
  let was = marksOf(r.k);
  let ev = 0;
  for (let now = 0; now < JET_S * 1000 + 100; now += 16) {
    r.frame(now, 0.016, NO_INPUT);
    ev |= r.ev;
    r.ev = 0;
    const is = marksOf(r.k);
    heard.push(...happened(was, is));
    was = is;
  }
  assert.ok(r.track.delta(box, r.k.s) !== 0 && !r.rolling, `past the box at ${box} m`);
  assert.equal(ev & HIT_HURT, 0);
  assert.deepEqual(v.hits(), [], 'it flew over the oil, which stays');
  assert.deepEqual(heard, ['jetfire', 'jetin', 'boost']);
});

test('kart: the others also see the lap of honour (every row after the finish counts)', () => {
  const t = getTrack('sonnenring');
  let now = 60_000;
  const g: KartGame = Object.assign(Object.create(KartGame.prototype), {
    track: t,
    now: () => now,
  });
  const home = { row: null, rowT: -Infinity, jetUntil: -Infinity, s: 2, time: 59_000, place: 1 };
  const r = home as unknown as Parameters<KartGame['onRow']>[0];
  const k = new Kart();
  for (let s = 2; s < 300; s += 1.2, now += 50) {
    placeKart(k, s, 0);
    k.vx = 24;
    g.onRow(r, packKart(k, now));
    assert.equal(r.rowT, now, `the row at ${s.toFixed(0)} m`);
  }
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
        settings: { races: 1, laps: 5, track: 'sonnenring', items: true },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      await host.game('garage');
      host.send({ t: 'next' });
      const race = await landed(host);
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
        // (a box has nothing for the kart that just took it: all four, then wait until they do again)
        await sleep(item === 'rocket' ? 0 : i % 4 === 3 ? BOX_AGAIN_MS : 50);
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

  test('kart: "Weiter" ends a running race with the places as they are', async () => {
    const { host, phones } = await setupTable(srv, ['Emil', 'Fina']);
    host.send({
      t: 'start',
      gameId: 'kart',
      settings: { races: 1, laps: 3, track: 'sonnenring', items: false },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    await host.game('garage');
    host.send({ t: 'next' });
    // pressed twice in the garage: the race still starts, without the flight over the track
    const race = await landed(host);
    const now = () => Date.now() - race.goAt;
    // … and in the countdown nothing happens
    host.send({ t: 'next' });
    await sleep(Math.max(0, -now()) + 100);
    // whoever starts further back drives ahead
    const [slow, quick] = race.order.map((pid: string) => phones.find((p) => p.pid === pid)!);
    const k = new Kart();
    for (let s = 0; s <= 110; s += 11) {
      for (const [p, at] of [
        [quick, s],
        [slow, s / 2],
      ] as const) {
        placeKart(k, at, 0);
        p.ws.send({ t: 'game', a: 'st', k: packKart(k, now()) });
      }
      await sleep(50);
    }
    assert.ok(now() > 0, 'the race is on');
    host.send({ t: 'next' });
    const res = await host.game('results');
    assert.deepEqual(
      res.results.map((r: Msg) => [r.pid, r.place, r.time]),
      [
        [quick.pid, 1, null],
        [slow.pid, 2, null],
      ],
    );
    assert.ok(res.results[0].pts > res.results[1].pts, 'and points for them');
    host.close();
    for (const p of phones) p.ws.close();
  });

  test(
    'kart: the last one gets the afterburner from a box and drives it',
    { timeout: 60_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Cleo', 'Dana']);
      host.send({
        t: 'start',
        gameId: 'kart',
        settings: { races: 1, laps: 5, track: 'sonnenring', items: true },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      await host.game('garage');
      host.send({ t: 'next' });
      const race = await landed(host);
      const [cleo, dana] = phones;
      const t = getTrack('sonnenring');
      const box = t.boxes[0];
      const now = () => Date.now() - race.goAt;
      const k = new Kart();
      const row = (p: typeof cleo, s: number, set?: (k: Kart) => void) => {
        placeKart(k, t.wrap(s), box.d);
        set?.(k);
        p.ws.send({ t: 'game', a: 'st', k: packKart(k, now()) });
      };
      type Ev = Msg['data'];
      /** what the TV gets of a kart from now on */
      const seen = (p: typeof cleo, ok: (k: Kart) => boolean, what: string) => {
        const i = race.order.indexOf(p.pid);
        return host.wait(
          (m) => {
            const r = m.t === 'gameEvent' && m.data.e === 'tick' && m.data.k[i];
            return !!r && ok(unpackKart(r, new Kart()));
          },
          5000,
          what,
        );
      };
      await sleep(Math.max(0, -now()) + 100);
      // Dana is a lap and a bit ahead of the box, Cleo comes to it
      const ahead = box.s + t.L + 40;
      for (let s = 0; s < ahead; s += 11) {
        row(dana, s);
        row(cleo, Math.min(s, box.s));
        await sleep(50);
      }
      // the dice until there is one (every second box); everything else is used up
      const say = async (m: Msg) => {
        const answer = cleo.ws.wait(
          (x) => x.t === 'gameEvent' && x.data.e === 'item',
          5000,
          'the item',
        );
        cleo.ws.send({ t: 'game', ...m });
        return (await answer).data as Ev;
      };
      let held: Ev = { item: null };
      for (let i = 0; held.item !== 'jet'; i++) {
        assert.ok(i < 40, 'an afterburner at last');
        row(cleo, box.s);
        row(dana, ahead);
        held = await say({ a: 'box', id: t.boxes[i % 4].id });
        while (held.item && held.item !== 'jet')
          held = await say({ a: 'use', s: box.s, d: box.d, v: 0, at: now() });
        if (held.item !== 'jet' && i % 4 === 3) await sleep(1000);
      }
      // (a row with the stamp of the last one does not count)
      await sleep(20);
      // Dana has none: whatever his phone says
      const plain = seen(dana, (x) => x.vx > 30, "Dana's row");
      row(dana, ahead, (x) => {
        x.jetT = 5;
        x.vx = JET_V;
      });
      const i = race.order.indexOf(dana.pid);
      const fake = unpackKart((await plain).data.k[i], new Kart());
      assert.ok(fake.jetT === 0 && fake.vx <= 60, 'no engine without the item');
      // Cleo's phone drives it for real
      const pad = new Racer({
        track: t,
        me: cleo.pid,
        order: race.order,
        laps: 5,
        items: true,
        boxes: {},
        hazards: [],
        send: (m) => cleo.ws.send({ t: 'game', ...m }),
      });
      placeKart(pad.k, box.s, box.d);
      pad.item = 'jet';
      pad.uses = 1;
      const fast = seen(cleo, (x) => x.jetT > 0 && x.vx > 100, 'the TV sees it at full speed');
      pad.useItem(now());
      let last = Date.now();
      const timer = setInterval(() => {
        const at = Date.now();
        pad.frame(now(), (at - last) / 1000, NO_INPUT);
        last = at;
      }, 25);
      await fast;
      // every row is believed: the server's place is the phone's
      await seen(cleo, (x) => t.delta(box.s, x.s) > 200, 'far down the road');
      clearInterval(timer);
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
      settings: { races: 1, laps: 1, track: 'palmen', items: true },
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

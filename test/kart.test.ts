// Kart: the track model, the driving physics, laps, the network rows and a race with bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getTrack, TRACK_IDS } from '../shared/games/kart/tracks.ts';
import {
  CUT,
  DS,
  F_LOOP,
  GROUND_UNDER,
  newFrame,
  type Track,
  WALL_H,
} from '../shared/games/kart/track.ts';
import {
  bump,
  DT,
  EV_FALL,
  EV_HOP,
  EV_LAND,
  EV_MT,
  EV_RESPAWN,
  EV_TAKEOFF,
  EV_TRICK,
  EV_WALL,
  hurt,
  ITEM_BOOST,
  Kart,
  NO_INPUT,
  placeKart,
  pushKart,
  shove,
  speedOf,
  step,
  topSpeed,
  TUMBLE_T,
  zap,
  type Input,
} from '../shared/games/kart/physics.ts';
import { assist } from '../shared/games/kart/assist.ts';
import { burnoutAt } from '../shared/games/kart/burnout.ts';
import { Driver } from '../shared/games/kart/driver.ts';
import { HIT_HURT, HIT_TOW, Racer } from '../shared/games/kart/racer.ts';
import { cleanRow, coast, packKart, unpackKart } from '../shared/games/kart/remote.ts';
import {
  cleanCar,
  DEFAULT_CAR,
  COUNTDOWN_MS,
  FINISH_SHOW_MS,
  FLY_MS,
  finishMood,
  hazardHits,
  Laps,
  pedals,
  itemOdds,
  MAX_PLAYERS,
  rollItem,
  SECTORS,
  type Hazard,
} from '../shared/games/kart.ts';
import {
  bite,
  engineHz,
  happened,
  loudness,
  marksOf,
  revHz,
  rush,
  screech,
} from '../shared/games/kart/noise.ts';
import { decorOf } from '../shared/games/kart/decor.ts';
import { MOUND_SLOPE } from '../shared/games/kart/planner.ts';
import { buildModel, mergePlaced } from '../shared/models/model.ts';
import kart from '../server/games/kart/index.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

/** Runs the physics for `s` seconds; returns the collected events. */
function run(t: Track, k: Kart, s: number, input: Input | ((k: Kart) => Input)) {
  let ev = 0;
  for (let i = 0; i < s / DT; i++) {
    step(t, k, typeof input === 'function' ? input(k) : input);
    ev |= k.ev;
    k.ev = 0;
  }
  return ev;
}

const GAS: Input = { steer: 0, gas: 1, brake: false, drift: false };

/** the first sample of a looping */
const loopStart = (t: Track) => {
  for (let i = 0; i < t.n; i++) if (t.flags[i] & F_LOOP) return i * DS;
  return -1;
};

test('kart: every track is a closed, smooth ribbon with orthonormal frames', () => {
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    assert.ok(t.L > 400, `${id} is a real lap (${t.L} m)`);
    for (const l of t.lens) assert.ok(l > 5, `${id}: no segment shrank to nothing (${l})`);
    for (let i = 0; i < t.n; i++) {
      const j = (i + 1) % t.n;
      const gap = Math.hypot(t.px[j] - t.px[i], t.py[j] - t.py[i], t.pz[j] - t.pz[i]);
      assert.ok(gap < DS * 1.3, `${id}: no jump at sample ${i} (${gap})`);
      const tu = t.tx[i] * t.ux[i] + t.ty[i] * t.uy[i] + t.tz[i] * t.uz[i];
      assert.ok(Math.abs(tu) < 1e-6, `${id}: T ⟂ U`);
    }
    assert.ok(t.boxes.length >= 4 && t.pads.length >= 1, `${id}: boxes and boost pads`);
  }
  assert.ok(loopStart(getTrack('looping')) > 0, 'the Looping-Allee has its loop');
  assert.ok(getTrack('looping').maxY > 18, 'the loop goes up high');
});

test('kart: the engine pulls to ~100 km/h on the flat, brakes stop it', () => {
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 1, 0);
  run(t, k, 3, GAS);
  assert.ok(k.vx > 14, `fast after 3 s (${k.vx.toFixed(1)} m/s)`);
  assert.ok(Math.abs(k.d) < 0.2 && Math.abs(k.psi) < 0.02, 'straight on');
  // the theoretical top speed with this power and drag
  const k2 = new Kart();
  placeKart(k2, 1, 0);
  k2.vx = 26;
  run(t, k2, 0.8, GAS);
  assert.ok(k2.vx > 25 && k2.vx < 29.5, `top speed ~27 m/s (${k2.vx.toFixed(1)})`);
  run(t, k2, 0.2, NO_INPUT);
  const v0 = k2.vx;
  run(t, k2, 1, { ...NO_INPUT, brake: true });
  assert.ok(k2.vx < v0 - 9, 'brakes bite');
});

test('kart: the pedals: gas only when asked for, or by itself; the brake wins', () => {
  const none = { pull: 0, gas: false, brake: false };
  assert.deepEqual(pedals(none, false), { gas: 0, brake: false }, 'the kart rolls');
  assert.deepEqual(pedals(none, true), { gas: 1, brake: false }, 'automatic');
  assert.equal(pedals({ ...none, gas: true }, false).gas, 1, 'the button');
  // the stick nearly all the way to the side, a little up: steering and gas with one thumb
  assert.equal(pedals({ ...none, pull: -0.3 }, false).gas, 1);
  assert.equal(pedals({ ...none, pull: 0.3 }, false).gas, 0);
  for (const auto of [true, false]) {
    assert.deepEqual(pedals({ ...none, pull: 0.8 }, auto), { gas: 0, brake: true });
    assert.deepEqual(pedals({ ...none, gas: true, brake: true }, auto), { gas: 0, brake: true });
  }
  // with the brake button the stick only accelerates, up and down alike
  const button = { ...none, stickGas: true };
  for (const pull of [-0.8, 0.8])
    assert.deepEqual(pedals({ ...button, pull }, false), { gas: 1, brake: false });
  assert.deepEqual(pedals(button, false), { gas: 0, brake: false }, 'the stick in the middle');
  assert.deepEqual(pedals({ ...button, pull: 0.8, brake: true }, false), { gas: 0, brake: true });
});

/** what the lobby starts with */
async function defaults() {
  const schema = await kart.settingsSchema!({ i18n: { t: (k: string) => k } } as never);
  return Object.fromEntries(schema.map((f) => [f.key, 'default' in f ? f.default : undefined]));
}

test('kart: everybody picks their own class; a car from a phone is checked field by field', async () => {
  const d = await defaults();
  assert.equal(d.chaos, 'normal');
  assert.equal(d.classes, 'free');
  assert.ok(!('steer' in d) && !('autoGas' in d), 'not the host: the garage');
  // who never set anything up: the touch stick, the own foot on the gas, no help, the easy kart
  for (const junk of [
    undefined,
    null,
    7,
    'x',
    [],
    { steer: 1, autoGas: 'yes', assist: 1, cls: {} },
  ])
    assert.deepEqual(cleanCar(junk, 'free'), DEFAULT_CAR);
  const mine = { steer: 'tilt', autoGas: true, assist: true, cls: 'fast', wings: 9 };
  const { wings: _w, ...clean } = mine;
  assert.deepEqual(cleanCar(mine, 'free'), clean);
  assert.equal(cleanCar(mine, 'easy').cls, 'easy', 'the lobby decides');
  assert.equal(cleanCar(null, 'fast').cls, 'fast');
});

test('kart: the brake lights are on while it slows down, off in reverse and with a boost', () => {
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 30, 0);
  run(t, k, 2, GAS);
  assert.equal(k.brake, false, 'full gas');
  const BRAKE = { ...NO_INPUT, brake: true };
  run(t, k, 0.1, BRAKE);
  assert.equal(k.brake, true, 'braking');
  run(t, k, 0.1, NO_INPUT);
  assert.equal(k.brake, false, 'let go');
  run(t, k, 4, BRAKE);
  assert.ok(k.vx < -0.3, 'it reverses');
  assert.equal(k.brake, false, 'reversing');
  k.vx = 10;
  k.boostT = 1;
  run(t, k, 0.1, BRAKE);
  assert.equal(k.brake, false, 'a boost is stronger than the brake');
});

test('kart: a drift beside the road brakes harder than driving there, and charges nothing', () => {
  // a wide field without barriers, all road or all grass; the kart is held where the ribbon is
  // straight, so only the ground differs
  const field = (grass: boolean): Track =>
    Object.assign(Object.create(getTrack('sonnenring')) as Track, {
      roadAt: () => (grass ? -1 : 1e6),
      wallAt: () => 1e6,
      padAt: () => false,
      cutOf: () => null,
    });
  const drive = (t: Track, k: Kart, s: number, input: Input) =>
    run(t, k, s, (kk) => {
      kk.s = kk.lastS = 5;
      return input;
    });
  const start = (t: Track) => {
    const k = new Kart();
    placeKart(k, 1, 0);
    k.vx = 25;
    return k;
  };
  const speed = (k: Kart) => Math.hypot(k.vx, k.vy);
  /** hop, steer into the slide, hold it for `s` seconds */
  const slide = (t: Track, k: Kart, s: number) => {
    drive(t, k, 0.3, { ...GAS, steer: 0.9, drift: true });
    assert.notEqual(k.drift, 0, 'it slides');
    drive(t, k, s - 0.3, { ...GAS, drift: true });
  };

  // on the road: the slide charges, letting go fires the mini turbo
  const road = field(false);
  const a = start(road);
  slide(road, a, 2.5);
  assert.ok(a.driftLvl >= 2 && speed(a) > 25, `charged and fast (${speed(a).toFixed(1)} m/s)`);
  drive(road, a, 0.2, GAS);
  assert.ok(a.boostT > 0, 'the mini turbo');

  // beside it: slower than a kart that just drives there, nothing charged, no boost
  const grass = field(true);
  const rolls = start(grass);
  drive(grass, rolls, 2.5, GAS);
  const b = start(grass);
  slide(grass, b, 2.5);
  assert.equal(b.offroad, true);
  assert.ok(
    speed(b) < speed(rolls) - 1 && speed(b) < 20,
    `sliding digs in (${speed(b).toFixed(1)} vs ${speed(rolls).toFixed(1)} m/s rolling)`,
  );
  assert.equal(b.driftLvl, 0, 'no charge in the sand');
  drive(grass, b, 0.2, GAS);
  assert.equal(b.boostT, 0, 'and no mini turbo out of it');
  assert.ok(speed(b) < 20, `still slow (${speed(b).toFixed(1)} m/s)`);

  // what was charged on the road is kept, it only stops growing
  const c = start(road);
  slide(road, c, 1.2);
  assert.equal(c.driftLvl, 1);
  drive(grass, c, 1.5, { ...GAS, drift: true });
  assert.equal(c.driftLvl, 1, 'not more');
  assert.notEqual(c.drift, 0, 'still sliding');
});

test('kart: grass is slow, barriers hold the kart on the track', () => {
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 1, t.road + 1);
  k.vx = 25;
  run(t, k, 1.5, GAS);
  const onGrass = k.vx;
  const k2 = new Kart();
  placeKart(k2, 1, 0);
  k2.vx = 25;
  run(t, k2, 1.5, GAS);
  assert.ok(onGrass < k2.vx - 0.8, `grass slows (${onGrass.toFixed(1)} vs ${k2.vx.toFixed(1)})`);
  // full lock into the barrier
  const k3 = new Kart();
  placeKart(k3, 1, 0);
  k3.vx = 20;
  const ev = run(t, k3, 3, { steer: -1, gas: 1, brake: false, drift: false });
  assert.ok(Math.abs(k3.d) <= t.wall, 'still inside');
  assert.ok(ev, 'something happened');
});

test('kart: fast enough through the loop – too slow and it drops out', () => {
  const t = getTrack('looping');
  const s0 = loopStart(t);
  /** runs on full gas, returns the events and the highest load on the road (g) */
  const drive = (k: Kart, secs: number) => {
    let ev = 0,
      load = 0;
    for (let i = 0; i < secs / DT; i++) {
      step(t, k, GAS);
      ev |= k.ev;
      k.ev = 0;
      if (!k.air) load = Math.max(load, k.load);
    }
    return { ev, load };
  };
  const fast = new Kart();
  placeKart(fast, t.wrap(s0 - 3), 0);
  fast.vx = 27;
  const { ev, load } = drive(fast, 5);
  assert.equal(ev & (EV_FALL | EV_TAKEOFF), 0, 'a fast kart sticks to the loop');
  assert.ok(t.delta(s0, fast.s) > 75, 'and comes out at the end');
  assert.ok(load > 3, `pressed down hard at the bottom (${load.toFixed(1)} g)`);

  const slow = new Kart();
  placeKart(slow, t.wrap(s0 - 3), 0);
  slow.vx = 14;
  const ev2 = drive(slow, 6).ev;
  assert.ok(ev2 & EV_TAKEOFF, 'too slow: it lets go');
  assert.ok(ev2 & (EV_FALL | EV_LAND), 'and falls down');
  if (ev2 & EV_RESPAWN) assert.ok(t.delta(slow.s, s0) > 0, 'put back before the loop');
});

test('kart: whoever stops right before the loop is not stuck in it for ever, with either class', () => {
  const t = getTrack('looping');
  const s0 = loopStart(t);
  for (const fast of [false, true])
    for (const back of [10, 20, 40]) {
      const k = new Kart();
      k.fast = fast;
      placeKart(k, t.wrap(s0 - back), 0);
      run(t, k, 24, GAS);
      const at = t.delta(s0, k.air ? k.lastS : k.s);
      assert.ok(at > 75, `${fast ? 'fast' : 'easy'} from ${back} m before it: ${at.toFixed(0)} m`);
    }
});

test('kart: a fast kart flies over the crest and lands', () => {
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 1, 0);
  const d = new Driver({ skill: 1, line: 0, drifts: false });
  const ev = run(t, k, 30, (kk) => d.drive(t, kk, DT));
  assert.ok(ev & EV_TAKEOFF, 'airborne at some point');
  assert.ok(ev & EV_LAND, 'and back down');
  assert.equal(ev & EV_FALL, 0, 'never off the track');
});

test('kart: after a jump it lands on the road, bounces off the barrier or flies over it', () => {
  const f = newFrame();
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    // every crest that can throw a kart into the air
    const crests: number[] = [];
    for (let i = 0; i < t.n; i++)
      if (t.kn[i] < -0.008 && !(t.flags[i] & F_LOOP) && !(i * DS - crests.at(-1)! < 40))
        crests.push(i * DS);
    assert.ok(crests.length, `${id}: a crest`);
    let flights = 0,
      walls = 0,
      falls = 0;
    for (const s of crests)
      for (const v of [25, 35, 45])
        for (const d of [-7, 0, 7])
          for (const psi of [-0.4, -0.2, 0, 0.2, 0.4])
            for (const steer of [-1, 0, 1]) {
              const k = new Kart();
              k.fast = true;
              placeKart(k, t.wrap(s - 8), d);
              k.vx = v;
              k.psi = psi;
              // (with a turbo)
              k.boostT = 3;
              const what = `${id}: ${v} m/s, d ${d}, ψ ${psi}, steering ${steer}`;
              /** how high over the road it left the track */
              let over = NaN;
              for (let i = 0; i < 4 / DT; i++) {
                const air = k.air;
                step(t, k, { ...GAS, steer });
                if (k.ev & EV_TAKEOFF) flights++;
                if (air && k.ev & EV_WALL) walls++;
                if (k.air && Number.isNaN(over) && Math.abs(k.d) > t.wallAt(k.lastS)) {
                  t.frame(k.lastS, f);
                  over = (k.p[0] - f.x) * f.ux + (k.p[1] - f.y) * f.uy + (k.p[2] - f.z) * f.uz;
                }
                if (k.ev & EV_FALL) {
                  falls++;
                  assert.ok(over > WALL_H, `${what}: fell, but left the track at ${over} m`);
                  // on the ground beside the track, not through it
                  assert.ok(
                    k.p[1] > t.lostBelow(k.lastS, false) - 0.5,
                    `${what}: sank to ${k.p[1]}`,
                  );
                  break;
                }
                k.ev = 0;
              }
            }
    assert.ok(flights > 20 && walls > 5, `${id}: ${flights} flights, ${walls} into a barrier`);
    assert.ok(falls > 0, `${id}: some fly over the barrier`);
  }
});

test('kart: in the air the barrier is as high as it looks, from both sides', () => {
  const t = getTrack('sonnenring');
  /** flies sideways at the barrier, its wheels `h` m over the road */
  const fly = (h: number, d: number, side: number) => {
    const k = new Kart();
    placeKart(k, 10, d);
    const f = t.frame(10, newFrame());
    k.air = true;
    k.p = [f.x + f.bx * d, f.y + h, f.z + f.bz * d];
    k.v = [f.bx * side, 2, f.bz * side];
    k.f = [f.tx, f.ty, f.tz];
    const ev = run(t, k, 0.25, GAS);
    return { k, ev };
  };
  const low = fly(0.3, 7, 8);
  assert.ok(low.ev & EV_WALL && Math.abs(low.k.d) < t.wall, 'low: it bounces off');
  const high = fly(1.2, 7, 8);
  assert.ok(!(high.ev & EV_WALL) && high.k.d > t.wall + 0.5, 'high: it flies over');
  const back = fly(0.3, t.wall + 1.2, -8);
  assert.ok(back.ev & EV_WALL && back.k.d > t.wall, 'from outside it does not come through');
});

test('kart: a turbo or a pad gets a kart going again after a hit', () => {
  const t = getTrack('sonnenring');
  for (const fast of [false, true]) {
    const after = (secs: number, how: (k: Kart) => void) => {
      const k = new Kart();
      k.fast = fast;
      placeKart(k, 1, 0);
      how(k);
      run(t, k, secs, GAS);
      return k.vx;
    };
    const top = topSpeed(fast);
    const plain = after(1, () => {});
    const turbo = after(1, (k) => pushKart(k, ITEM_BOOST));
    assert.ok(plain < 0.35 * top, `without: ${plain.toFixed(1)} m/s after a second`);
    assert.ok(turbo > 0.75 * top, `with: ${turbo.toFixed(1)} of ${top.toFixed(1)} m/s`);
    // pressed while it still tumbles: it is not wasted
    const hit = after(TUMBLE_T + 1, (k) => {
      hurt(k, 'tumble');
      pushKart(k, ITEM_BOOST);
    });
    assert.ok(hit > 0.75 * top, `out of a tumble: ${hit.toFixed(1)} m/s`);
    // at speed it is the boost it always was
    const quick = (push: boolean) =>
      after(0.5, (k) => {
        k.vx = top * 0.9;
        k.boostT = ITEM_BOOST;
        k.push = push;
      });
    assert.equal(quick(true), quick(false), 'no more than before for a fast kart');
  }
});

test('kart: over a gentle crest a fast kart floats once, it does not rattle (#352)', () => {
  // the bridge of Neon-Acht: a crest just round enough to lift a kart at top speed or faster
  const t = getTrack('neon');
  let top = 0;
  for (let i = 1; i < t.n; i++) if (t.py[i] > 3 && !(t.py[i - 1] > 3)) top = i * DS;
  assert.ok(top > 0, 'the bridge');
  for (const v of [27.5, 28, 28.5, 29, 30, 33, 36]) {
    const k = new Kart();
    placeKart(k, top - 40, 0);
    let ups = 0;
    for (let i = 0; i < 4 / DT; i++) {
      // held at that speed (a boost, a slipstream)
      if (!k.air) k.vx = Math.max(k.vx, v);
      step(t, k, GAS);
      if (k.ev & EV_TAKEOFF) ups++;
      k.ev = 0;
    }
    assert.ok(ups <= 2, `${v} m/s: up and down at most once per crest (${ups} take-offs)`);
    assert.equal(k.air || k.fallT > 0, false, `${v} m/s: on the road again`);
  }
});

test('kart: a long drift charges a mini turbo; letting go boosts', () => {
  const t = getTrack('sonnenring');
  // the long left hairpin: find a sample with a steady left curve
  let s0 = 0;
  const steady = (i: number) => {
    for (let j = 0; j < 140; j++) if (t.kg[(i + j) % t.n] < 0.02) return false;
    return true;
  };
  for (let i = 0; i < t.n && !s0; i++) if (steady(i)) s0 = i * DS;
  assert.ok(s0 > 0, 'the hairpin');
  const k = new Kart();
  // (on the inside: a slide opens wide)
  placeKart(k, s0, 3);
  k.vx = 22;
  // press drift and steer left (into the curve) …
  let ev = run(t, k, 0.1, { steer: -0.8, gas: 1, brake: false, drift: true });
  assert.equal(k.drift, 1, 'sliding left');
  // … then a thumb that keeps it on the road: into the arc when it drifts wide, out of it else
  ev |= run(t, k, 2.4, (kk) => ({ ...GAS, steer: kk.d > 0 ? 0.4 : -0.4, drift: true }));
  assert.ok(k.driftLvl >= 2, `charged (level ${k.driftLvl})`);
  assert.equal(k.offroad, false, 'on the road all the way');
  assert.ok(k.vx > 20, `a drift keeps the speed (${k.vx.toFixed(1)} m/s)`);
  ev |= run(t, k, 0.05, GAS);
  assert.ok(ev & EV_MT, 'mini turbo');
  assert.ok(k.boostT > 0.5, 'boosting');
});

/** an endless flat plane: only the kart and its tyres */
const plane = (): Track =>
  Object.assign(Object.create(getTrack('sonnenring')) as Track, {
    road: 1e6,
    wall: 1e6,
    wrap: (s: number) => s,
    padAt: () => false,
    frame: (s: number, f = newFrame()) =>
      Object.assign(f, {
        ...{ x: s, y: 0, z: 0, kg: 0, kn: 0 },
        ...{ tx: 1, ty: 0, tz: 0, ux: 0, uy: 1, uz: 0, bx: 0, by: 0, bz: 1 },
      }),
  });

/** Full right on the plane: how far (m) it runs on until its way has turned by `deg`, how long that takes (s), and its speed. */
const turn = (deg: number, v: number, how: (time: number) => Partial<Input>) => {
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = v;
  let time = 0,
    far = 0;
  while (time < 8 && Math.abs(k.psi + Math.atan2(k.vy, k.vx)) < (deg * Math.PI) / 180) {
    step(t, k, { ...GAS, steer: 1, ...how(time) });
    time += DT;
    far = Math.max(far, k.s);
  }
  return { far, time, v: speedOf(k) };
};
const brakeFor =
  (s: number) =>
  (time: number): Partial<Input> =>
    time < s ? { steer: 0.3, gas: 0, brake: true } : { gas: 0.6 };

test('kart: short corners belong to the brakes, long ones to the drift', () => {
  for (const v of [27, 33]) {
    const [grip, brake, drift, tapped] = [
      () => ({}),
      brakeFor(v / 50),
      () => ({ drift: true }),
      (time: number) => ({ drift: time % 0.5 < 0.4 }),
    ].map((how) => ({ short: turn(45, v, how), long: turn(170, v, how) }));
    const at = `at ${v} m/s`;
    assert.ok(brake.short.far < drift.short.far, `${at} the brake gets round a tighter corner`);
    assert.ok(brake.short.far < grip.short.far - 5, `${at} … than without it`);
    assert.ok(drift.long.time < brake.long.time, `${at} a long one is quicker sideways`);
    assert.ok(drift.long.v > brake.long.v + 5, `${at} … and faster out of it`);
    // tapping DRIFT again and again used to beat all of them
    assert.ok(tapped.short.far > grip.short.far, `${at} tapping DRIFT turns nothing`);
    assert.ok(tapped.long.v < grip.long.v, `${at} … and costs speed`);
  }
});

test('kart: a drift costs speed until it is charged, and none starts while a boost is on', () => {
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 26;
  const SLIDE = { ...GAS, steer: 1, drift: true };
  run(t, k, 0.55, SLIDE);
  assert.equal(k.driftLvl, 0);
  const low = speedOf(k);
  assert.ok(low < 25, `slower (${low.toFixed(1)} m/s)`);
  run(t, k, 1.2, SLIDE);
  assert.ok(k.driftLvl >= 1 && speedOf(k) > low, 'charged: it picks up again');
  run(t, k, 0.05, GAS);
  assert.ok(k.boostT > 0.4, 'boosting');
  // the next drift, right away: not even a hop
  const ev = run(t, k, k.boostT - 0.1, SLIDE);
  assert.equal(k.drift, 0);
  assert.equal(ev & EV_HOP, 0);
  // the button was only a bit early: held, it counts when the boost is over
  run(t, k, 0.4, SLIDE);
  assert.equal(k.drift, -1);
  // an item and the rainbow are boosts, too
  for (const boost of ['boostT', 'rainbowT'] as const) {
    const o = new Kart();
    placeKart(o, 0, 0);
    o.vx = 26;
    o[boost] = 1.5;
    run(t, o, 1, SLIDE);
    assert.equal(o.drift, 0, boost);
  }
});

/** slip angle in degrees: where the kart moves against where it points */
const slipOf = (k: Kart) => Math.abs((Math.atan2(k.vy, k.vx) * 180) / Math.PI);

test('kart: without drift it pushes wide and never spins, however you steer', () => {
  const t = plane();
  const patterns: [string, (time: number) => number][] = [
    ['half lock', () => 0.5],
    ['full lock', () => 1],
    ['left-right', (s) => (Math.floor(s / 0.6) % 2 ? 1 : -1)],
    ['quick left-right', (s) => (Math.floor(s / 0.25) % 2 ? 1 : -1)],
  ];
  for (const boost of [false, true])
    for (const v of [10, 15, 20, 26])
      for (const [name, steer] of patterns) {
        const k = new Kart();
        placeKart(k, 0, 0);
        k.vx = v;
        let time = 0,
          slip = 0;
        run(t, k, 4, () => {
          if (boost) k.boostT = 1;
          slip = Math.max(slip, slipOf(k));
          return { ...GAS, steer: steer((time += DT)) };
        });
        const what = `${name} at ${v} m/s${boost ? ' with boost' : ''}`;
        assert.ok(slip < 10, `${what}: the rear stays behind (${slip.toFixed(0)}°)`);
        assert.ok(k.vx > 15, `${what}: still fast (${k.vx.toFixed(1)} m/s)`);
        run(t, k, 0.6, GAS);
        assert.ok(Math.abs(k.r) < 0.05, `${what}: let go and it runs straight (${k.r.toFixed(2)})`);
      }
});

test('kart: full lock still turns as tight as the tyres allow', () => {
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 15;
  run(plane(), k, 2, { ...GAS, steer: 1 });
  const g = (Math.abs(k.r) * k.vx) / 9.81;
  assert.ok(g > 1.15, `cornering at ${g.toFixed(2)} g`);
});

test('kart: a drift on full lock is a deep slide, not a spin', () => {
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 20;
  let slip = 0;
  run(t, k, 3, () => {
    slip = Math.max(slip, slipOf(k));
    return { ...GAS, steer: 1, drift: true };
  });
  assert.ok(slip > 20 && slip < 50, `sliding (${slip.toFixed(0)}°)`);
  assert.ok(k.vx > 14, `still fast (${k.vx.toFixed(1)} m/s)`);
  assert.equal(k.driftLvl, 3, 'fully charged');
  run(t, k, 0.8, GAS);
  assert.ok(slipOf(k) < 3, 'let go: it catches itself');
});

test('kart: the AI driver laps both tracks cleanly', () => {
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    const k = new Kart();
    const g = t.grid(0);
    placeKart(k, g.s, g.d);
    const d = new Driver({ skill: 1, line: 0, drifts: true });
    const laps = new Laps(t.L);
    let time = 0;
    let falls = 0;
    while (laps.lap < 1 && time < 90) {
      step(t, k, d.drive(t, k, DT));
      if (k.ev & EV_FALL) falls++;
      k.ev = 0;
      laps.see(k.air ? k.lastS : k.s);
      time += DT;
    }
    assert.equal(laps.lap, 1, `${id}: a lap done`);
    assert.ok(time < 60, `${id}: in reasonable time (${time.toFixed(1)} s)`);
    assert.equal(falls, 0, `${id}: no falls`);
  }
});

test('kart: nobody has to brake: a lap on full gas without a drift, off every wall', () => {
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    const k = new Kart();
    const g = t.grid(0);
    placeKart(k, g.s, g.d);
    const d = new Driver({ skill: 1, line: 0, drifts: false });
    const laps = new Laps(t.L);
    let time = 0,
      walls = 0,
      grass = 0;
    while (laps.lap < 1 && time < 60) {
      step(t, k, { ...d.drive(t, k, DT), gas: 1, brake: false });
      if (k.ev & (EV_WALL | EV_FALL)) walls++;
      if (k.offroad) grass += DT;
      k.ev = 0;
      laps.see(k.air ? k.lastS : k.s);
      time += DT;
    }
    assert.equal(laps.lap, 1, `${id}: a lap done`);
    assert.equal(walls, 0, `${id}: no wall, no fall`);
    assert.ok(grass < 0.5, `${id}: on the road (${grass.toFixed(1)} s of grass)`);
  }
});

test('kart: out of a drift it goes where the nose points', () => {
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 22;
  run(t, k, 1.5, { ...GAS, steer: 1, drift: true });
  assert.ok(slipOf(k) > 15, `sliding (${slipOf(k).toFixed(0)}°)`);
  const nose = k.psi;
  const v = speedOf(k);
  run(t, k, 0.45, GAS);
  assert.ok(slipOf(k) < 4, `the way follows (${slipOf(k).toFixed(1)}°)`);
  // full right: the nose is right of the way and must not swing back to it
  const back = Math.atan2(Math.sin(k.psi - nose), Math.cos(k.psi - nose));
  assert.ok(back < 0.1, `the nose stays (${back.toFixed(2)} rad to the left)`);
  assert.ok(speedOf(k) > v, `and it speeds up (${v.toFixed(1)} → ${speedOf(k).toFixed(1)} m/s)`);
});

test('kart: DRIFT in the air is a trick: a boost on landing', () => {
  const t = getTrack('sonnenring');
  const jump = (trick: boolean) => {
    const k = new Kart();
    placeKart(k, 1, 0);
    const d = new Driver({ skill: 1, line: 0, drifts: false });
    let ev = 0,
      air = 0;
    // until the first real jump is over (the crest makes the kart skip before)
    for (let i = 0; i < 40 / DT && !(ev & EV_LAND && air > 0.25); i++) {
      if (k.air) air = k.airT;
      step(t, k, { ...d.drive(t, k, DT), drift: trick && k.air && k.airT > 0.1 });
      ev = k.ev;
      k.ev = 0;
    }
    assert.ok(ev & EV_LAND, 'jumped and landed');
    return { ev, boost: k.boostT };
  };
  const plain = jump(false),
    trick = jump(true);
  assert.equal(plain.ev & EV_TRICK, 0);
  assert.ok(trick.ev & EV_TRICK, 'a trick');
  assert.ok(trick.boost > plain.boost + 0.5, `boosts (${trick.boost.toFixed(2)} s)`);
  // a skip over a bump is no jump
  const k = new Kart();
  placeKart(k, 1, 0);
  k.vx = 20;
  Object.assign(k, { air: true, airT: 0.05, trick: true });
  const f = t.frame(k.s, newFrame());
  k.p = [f.x, f.y + 0.02, f.z];
  k.v = [f.tx * 20, -1, f.tz * 20];
  k.f = [f.tx, f.ty, f.tz];
  const ev = run(t, k, 0.1, GAS);
  assert.ok(ev & EV_LAND && !(ev & EV_TRICK), 'no trick without a jump');
});

test('kart: laps count only with all checkpoints in order', () => {
  const L = 800;
  const l = new Laps(L);
  // from the grid over the line: lap 0
  assert.equal(l.see(L - 5), false);
  assert.equal(l.see(3), true);
  assert.equal(l.lap, 0);
  for (let s = 0; s <= L; s += L / SECTORS / 2) l.see(s % L);
  assert.equal(l.lap, 1, 'one honest lap');
  // a shortcut from the start to 3/4 of the lap: not believed
  const c = new Laps(L);
  c.see(L - 5);
  c.see(3);
  c.see(L * 0.75);
  c.see(L - 2);
  c.see(4);
  assert.equal(c.lap, 0, 'cutting earns nothing');
  // backwards over the line and forwards again: no lap
  const b = new Laps(L);
  b.see(L - 5);
  b.see(3);
  b.see(L - 4);
  assert.equal(b.lap, -1, 'back over the line');
  b.see(2);
  assert.equal(b.lap, 0);
  assert.ok(b.dist(2) < 10, 'distance from the line');
});

test('kart: rows survive the wire; coasting follows the curve', () => {
  const t = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 80, 1.5);
  k.vx = 20;
  k.psi = 0.1;
  k.drift = -1;
  k.driftLvl = 2;
  k.trick = true;
  k.rainbowT = 3;
  k.brake = true;
  const row = packKart(k, 1234);
  assert.deepEqual(cleanRow(row), row);
  assert.equal(cleanRow([1, 2, 3]), null);
  assert.equal(cleanRow('x'), null);
  const bad = cleanRow([0, 0, 0, 0, 999999, 0, 0, 0, 0, 0])!;
  assert.ok(bad[4] <= 6000, 'speed clamped');
  const u = unpackKart(row, new Kart());
  assert.equal(u.s, 80);
  assert.equal(u.d, 1.5);
  assert.equal(u.drift, -1);
  assert.equal(u.driftLvl, 2);
  assert.ok(u.trick && u.rainbowT > 0, 'the trick and the rainbow');
  assert.ok(u.brake, 'the brake lights');
  assert.equal(unpackKart(packKart(new Kart(), 0), new Kart()).brake, false);
  // a kart in a curve coasted for half a second stays on the road
  let s0 = 0;
  for (let i = 0; i < t.n; i++)
    if (Math.abs(t.kg[i]) > 0.025) {
      s0 = i * DS;
      break;
    }
  const c = new Kart();
  placeKart(c, s0, 0);
  c.vx = 18;
  c.r = 18 * t.frame(s0, newFrame()).kg;
  coast(t, c, 0.5);
  assert.ok(Math.abs(c.d) < 1.5, `still in the lane (${c.d.toFixed(2)})`);
  assert.ok(t.delta(s0, c.s) > 8, 'moved on');
});

test('kart: no item box near the grid, on any track', () => {
  for (const t of TRACK_IDS.map(getTrack))
    for (let i = 0; i < MAX_PLAYERS; i++)
      for (const b of t.boxes) {
        const d = Math.abs(t.delta(t.grid(i).s, b.s));
        assert.ok(d > 40, `${t.id}: a box ${d.toFixed(0)} m from place ${i + 1} on the grid`);
      }
});

test('kart: items and hazards', () => {
  const counts: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) {
    const it = rollItem({ gap: 400, aim: true }, i / 1000)!;
    counts[it] = (counts[it] || 0) + 1;
  }
  assert.ok(!counts.oil, 'far behind there is no oil');
  assert.ok(counts.boost3 > 200, 'but speed');
  assert.ok(counts.rainbow > 100, 'and rainbows');
  // the leader gets defence, and never a rocket (even with somebody to lap in sight)
  for (let i = 0; i < 100; i++)
    for (const aim of [true, false])
      assert.ok(['oil', 'shield', 'boost', 'shock'].includes(rollItem({ gap: 0, aim }, i / 100)!));
  // metres count, not the place: the further behind, the more speed
  const share = (gap: number, items: string[], aim = true) => {
    const odds = itemOdds({ gap, aim });
    const sum = (l: typeof odds) => l.reduce((a, [, w]) => a + w, 0);
    return sum(odds.filter(([it]) => items.includes(it))) / sum(odds);
  };
  let last = 0;
  for (const gap of [5, 40, 80, 120, 150]) {
    const speed = share(gap, ['boost3', 'rainbow']);
    assert.ok(speed > last, `${gap} m behind: ${speed.toFixed(2)}`);
    last = speed;
  }
  assert.equal(share(150, ['boost3']), share(500, ['boost3']), 'and no more than that');
  assert.equal(share(80, ['rocket'], false), 0, 'no rocket without a target');
  for (let i = 0; i < 100; i++)
    assert.ok(
      !['oil', 'rocket', 'shock'].includes(rollItem({ gap: 0, aim: false, alone: true }, i / 100)!),
    );
  // wild: more of the strong ones everywhere, and still no useless rocket
  for (const gap of [0, 20, 150]) {
    const strong = (wild: boolean) => {
      const odds = itemOdds({ gap, aim: false, wild });
      assert.equal(odds.find(([it]) => it === 'rocket')![1], 0);
      const sum = (l: typeof odds) => l.reduce((a, [, w]) => a + w, 0);
      return sum(odds.filter(([it]) => ['boost3', 'shock', 'rainbow'].includes(it))) / sum(odds);
    };
    assert.ok(strong(true) > strong(false) + 0.1, `wild at ${gap} m`);
  }
  const t = getTrack('sonnenring');
  const rocket: Hazard = {
    id: 1,
    kind: 'rocket',
    owner: 'a',
    s: 10,
    d: 0,
    v: 40,
    t0: 0,
    life: 4000,
  };
  assert.ok(hazardHits(t, rocket, 500, 'b', 30, 0.5), 'the rocket is at 30 m after 0.5 s');
  assert.ok(!hazardHits(t, rocket, 500, 'a', 30, 0.5), 'never the own rocket');
  assert.ok(!hazardHits(t, rocket, 500, 'b', 30, 3), 'missed sideways');
  assert.ok(!hazardHits(t, rocket, 5000, 'b', t.wrap(210), 0), 'gone after its life');
});

describe('kart over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('kart: views, a cheat row, 4 bots race a lap', { timeout: 120_000 }, async () => {
    const names = ['Bot0', 'Bot1', 'Bot2', 'Bot3'];
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 1 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    const seen = { ticks: 0, bytes: 0, laps: 0, fin: 0, boxes: 0, lastFin: 0 };
    host.ws.on('message', (d) => {
      const s = String(d);
      const m = JSON.parse(s);
      if (m.t !== 'gameEvent') return;
      if (m.data.e === 'tick') {
        seen.ticks++;
        seen.bytes += s.length;
      } else if (m.data.e === 'fin') {
        seen.fin++;
        seen.lastFin = Date.now();
      } else if (m.data.e === 'box') seen.boxes++;
    });
    host.send({
      t: 'start',
      gameId: 'kart',
      settings: { races: 1, laps: 1, track: 'looping', classes: 'fast', items: true },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const race = await host.game('race');
    assert.equal(race.order.length, 4);
    assert.equal(race.track, 'looping');
    const pv = await phones[0].ws.game('race');
    assert.equal(pv.me, phones[0].pid);
    assert.equal(pv.car.cls, 'fast', 'the class of the lobby');
    assert.deepEqual([...race.fast].sort(), [...race.order].sort());
    // a teleport row from a phone is not believed (the bot overwrites its own row soon anyway)
    await sleep(Math.max(0, race.goAt - Date.now()) + 600);
    phones[0].ws.send({ t: 'game', a: 'st', k: [999, 50000, 0, 0, 0, 0, 0, 0, 0, 0] });
    const res = await host.game('results', () => true, 100_000);
    assert.equal(res.results.length, 4);
    assert.equal(res.next, 'end');
    const home = res.results.filter((r: Msg) => r.time != null);
    assert.ok(home.length >= 1, 'somebody finished');
    assert.ok(home[0].time > 20_000 && home[0].time < 90_000, `a lap in time (${home[0].time})`);
    // everybody home: the race stays on for a moment, so that the last one is seen crying
    if (home.length === 4) {
      const shown = Date.now() - seen.lastFin;
      assert.ok(shown > FINISH_SHOW_MS - 600, `the last one home is seen (${shown} ms)`);
    }
    assert.deepEqual(
      res.results.map((r: Msg) => r.place),
      [1, 2, 3, 4],
    );
    assert.equal(res.results[0].pts, 15);
    assert.ok(seen.fin >= 1);
    assert.ok(seen.ticks > 100, `ticks on the TV (${seen.ticks})`);
    const avg = seen.bytes / seen.ticks;
    assert.ok(avg < 3000, `small ticks (${Math.round(avg)} bytes)`);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });

  test(
    'kart: the garage before a race waits until everybody is ready',
    { timeout: 30_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Ben']);
      host.send({ t: 'start', gameId: 'kart', settings: { races: 1, laps: 1, track: 'neon' } });
      await host.game('intro');
      host.send({ t: 'next' });
      const [ada, ben] = phones;
      const v = await ada.ws.game('garage');
      assert.equal(v.track, 'neon');
      assert.deepEqual(v.car, DEFAULT_CAR);
      assert.ok(v.endsAt - Date.now() < 31_000);
      const say = (p: typeof ada, m: object) => p.ws.send({ t: 'game', ...m });
      say(ada, {
        a: 'car',
        car: { steer: 'tilt', autoGas: true, assist: true, cls: 'fast', x: 1 },
      });
      say(ben, { a: 'car', car: 'nonsense' });
      await host.game('garage', (g: Msg) => g.fast.length === 1 && g.fast[0] === ada.pid);
      // ready, and not yet after all
      say(ada, { a: 'ready', on: true });
      await host.game('garage', (g: Msg) => g.ready.includes(ada.pid));
      say(ada, { a: 'ready', on: false });
      await host.game('garage', (g: Msg) => !g.ready.length);
      say(ada, { a: 'ready', on: true });
      say(ben, { a: 'ready', on: true });
      const race = await host.game('race', () => true, 5000);
      assert.deepEqual(race.fast, [ada.pid]);
      // the flight over the track, until more than half have skipped it
      const left = () => race.goAt - Date.now() - COUNTDOWN_MS;
      assert.ok(left() > FLY_MS - 1500 && left() <= FLY_MS, `${left()} ms`);
      assert.deepEqual([race.skips, race.skipsNeeded], [[], 2]);
      say(ada, { a: 'skip' });
      say(ada, { a: 'skip' });
      const one = await ben.ws.game('race', (g: Msg) => g.skips.length > 0);
      assert.deepEqual([one.skips, one.goAt], [[ada.pid], race.goAt], 'one of two: it goes on');
      say(ben, { a: 'skip' });
      const down = await host.game('race', (g: Msg) => g.goAt < race.goAt);
      assert.ok(Math.abs(down.goAt - Date.now() - COUNTDOWN_MS) < 500, 'the countdown');
      const mine = await ada.ws.game('race');
      assert.deepEqual(mine.car, { steer: 'tilt', autoGas: true, assist: true, cls: 'fast' });
      assert.deepEqual((await ben.ws.game('race')).car, DEFAULT_CAR);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});

/** Full gas on the grid from `hold` ms before the start; how the start went. */
const startWith = (hold: number, o: { assist?: boolean } = {}) => {
  const track = getTrack('sonnenring');
  const r = new Racer({
    ...{ track, me: 'a', order: ['a'], laps: 1, items: false, boxes: {}, hazards: [] },
    ...o,
    send: () => {},
  });
  let revs = 0;
  for (let t = -3500; t < 0; t += 16) {
    r.frame(t, 0.016, { ...GAS, gas: t >= -hold ? 1 : 0 });
    revs = Math.max(revs, r.k.rev);
    assert.equal(r.k.vx, 0, 'nobody rolls before the signal');
  }
  r.frame(1, 0.016, GAS);
  const boost = r.k.boostT;
  for (let t = 17; t < 1000; t += 16) r.frame(t, 0.016, GAS);
  return { r, revs, boost, v: r.k.vx };
};

test('kart: gas at the 2 of the countdown is a rocket start, too early drowns the engine', () => {
  const [late, good, best, early] = [300, 1200, 1850, 3000].map((ms) => startWith(ms));
  assert.ok(late.revs > 0 && late.revs < 0.2, 'the engine runs before the start');
  assert.equal(late.r.startTry, 'none');
  assert.equal(good.r.startTry, 'good');
  assert.ok(good.boost > 0.5 && best.boost > good.boost + 0.2, 'closer to the limit: longer');
  assert.ok(
    best.v > late.v + 1,
    `${best.v.toFixed(1)} and ${late.v.toFixed(1)} m/s after a second`,
  );
  assert.equal(early.r.startTry, 'early');
  assert.ok(early.v < late.v / 2, 'nothing comes at first');
  // the drive assist does not let the engine drown
  const helped = startWith(3000, { assist: true });
  assert.equal(helped.r.startTry, 'none');
  assert.equal(helped.v, late.v);
  // the others hear it: the revs are in the row, and no kart spins on the grid
  const k = new Kart();
  k.rev = 0.7;
  const o = unpackKart(packKart(k, -500), new Kart());
  assert.equal(o.rev, 0.7);
  assert.equal(o.spinA, 0);
  assert.ok(revHz(0.7) > revHz(0.1) && revHz(0) < 70);
});

test('kart: revving on the grid spins the rear wheels and sways the kart, only a little', () => {
  assert.deepEqual(burnoutAt(0, 1.3), { spin: 0, yaw: 0, lean: 0 });
  assert.ok(burnoutAt(0.9, 0).spin > burnoutAt(0.2, 0).spin && burnoutAt(0.2, 0).spin > 0);
  const yaws: number[] = [];
  for (let t = 0; t < 4; t += 1 / 60) {
    const b = burnoutAt(1, t, 2);
    assert.ok(Math.abs(b.yaw) < 0.05 && Math.abs(b.lean) < 0.05, 'never more than 3°');
    yaws.push(b.yaw);
  }
  assert.ok(Math.max(...yaws) > 0.02 && Math.min(...yaws) < -0.02, 'to both sides');
});

test('kart: driving without a mistake raises the top speed by up to 10 %, a mistake ends it', () => {
  assert.ok(Math.abs(topSpeed(false, 1) / topSpeed(false) - 1.1) < 0.005);
  assert.ok(Math.abs(topSpeed(true, 1) / topSpeed(true) - 1.1) < 0.005);
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 25;
  run(t, k, 8, GAS);
  assert.ok(k.clean > 0.2 && k.clean < 0.5, `it grows (${k.clean.toFixed(2)})`);
  run(t, k, 40, GAS);
  assert.equal(k.clean, 1);
  assert.ok(Math.abs(k.vx - topSpeed(false, 1)) < 0.5, `${k.vx.toFixed(1)} m/s`);
  const flawless = () => {
    const o = new Kart();
    placeKart(o, 100, 0);
    o.vx = 20;
    o.clean = 1;
    return o;
  };
  // hit, thrown aside, bumped, beside the road
  for (const hit of [(o: Kart) => hurt(o, 'spin'), (o: Kart) => shove(o, 1), zap]) {
    const o = flawless();
    hit(o);
    assert.equal(o.clean, 0);
  }
  const saved = flawless();
  saved.shieldT = 1;
  hurt(saved, 'tumble');
  assert.equal(saved.clean, 1, 'a shield took it');
  const other = flawless();
  other.s += 1.5;
  other.vx = 5;
  const o = flawless();
  assert.ok(bump(t, o, other));
  assert.equal(o.clean, 0);
  const ring = getTrack('sonnenring');
  const grass = flawless();
  grass.d = ring.road + 1;
  step(ring, grass, GAS);
  assert.equal(grass.clean, 0);
  const bay = getTrack('palmen');
  const cut = flawless();
  cut.s = 10_100;
  step(bay, cut, GAS);
  assert.equal(cut.clean, 1, 'a shortcut is a road, too');
  cut.d = bay.roadAt(cut.s) + 0.5;
  step(bay, cut, GAS);
  assert.equal(cut.clean, 0, 'but not beside it');
  // jumping is fine
  const fly = flawless();
  Object.assign(fly, { air: true, p: [0, 30, 0], v: [10, 5, 0] });
  step(ring, fly, GAS);
  assert.equal(fly.clean, 1);
});

test('kart: the fast class is quicker – for those who brake', () => {
  /** the second lap (s), and how often it hit a barrier */
  const lap = (id: string, fast: boolean, flat: boolean) => {
    const t = getTrack(id);
    const k = new Kart();
    k.fast = fast;
    placeKart(k, t.grid(0).s, 0);
    const d = new Driver({ skill: 1, line: 0, drifts: false });
    const laps = new Laps(t.L);
    let walls = 0,
      time = 0,
      first = 0;
    while (laps.lap < 2 && time < 120) {
      const i = d.drive(t, k, DT);
      step(t, k, flat ? { ...i, gas: 1, brake: false } : i);
      if (k.ev & EV_WALL) walls++;
      k.ev = 0;
      time += DT;
      if (laps.see(t.progress(k.air ? k.lastS : k.s)) && laps.lap === 1) first = time;
    }
    return { time: time - first, walls };
  };
  for (const id of ['sonnenring', 'looping', 'neon']) {
    const easy = lap(id, false, true),
      brave = lap(id, true, true),
      good = lap(id, true, false);
    assert.equal(easy.walls, 0, `${id}: the easy one needs no brake`);
    assert.ok(brave.walls > 0, `${id}: the fast one does`);
    assert.ok(good.time < brave.time, `${id}: braking pays off`);
    assert.ok(
      good.time < easy.time - 1,
      `${id}: ${good.time.toFixed(1)} < ${easy.time.toFixed(1)}`,
    );
  }
});

test('kart: the drive assist brakes for corners and keeps the kart on the road – no more', () => {
  /** no hands on the wheel, full gas: seconds beside the road in 25 s */
  const lost = (id: string, helped: boolean) => {
    const t = getTrack(id);
    const k = new Kart();
    k.fast = true;
    placeKart(k, t.grid(0).s, 0);
    let off = 0,
      braked = false;
    for (let i = 0; i < 25 / DT; i++) {
      const inp = helped ? assist(t, k, GAS) : GAS;
      braked ||= inp.brake;
      step(t, k, inp);
      if (k.offroad) off += DT;
    }
    return { off, braked };
  };
  let brakes = false;
  for (const id of TRACK_IDS) {
    const alone = lost(id, false),
      helped = lost(id, true);
    assert.ok(
      helped.off < alone.off / 2,
      `${id}: ${helped.off.toFixed(1)} of ${alone.off.toFixed(1)} s`,
    );
    assert.equal(alone.braked, false);
    brakes ||= helped.braked;
  }
  assert.ok(brakes, 'it brakes');
  // in the middle of a straight it leaves the wheel alone
  const t = plane();
  const k = new Kart();
  placeKart(k, 0, 0);
  k.vx = 25;
  const inp = { ...GAS, steer: 0.4 };
  assert.deepEqual(assist(t, k, inp), inp);
  // over to a shortcut: the player means it
  const bay = getTrack('palmen');
  const cut = bay.cuts[0];
  const side = Math.sign(bay.across(CUT + 8, 0, 'wall')!.d);
  placeKart(k, bay.wrap(cut.s0 + 2), side * 5);
  k.vx = 20;
  k.psi = side * 0.2;
  const to = { ...GAS, steer: -side * 0.5 };
  assert.deepEqual(assist(bay, k, to), to);
});

test('kart: with items off a phone never claims a box', () => {
  const t = getTrack('sonnenring');
  const sent: string[] = [];
  const order = ['a'];
  const mk = (items: boolean) =>
    new Racer({
      track: t,
      me: 'a',
      order,
      laps: 1,
      items,
      boxes: {},
      hazards: [],
      send: (m) => sent.push(m.a),
    });
  for (const items of [false, true]) {
    sent.length = 0;
    const r = mk(items);
    const box = t.boxes[0];
    placeKart(r.k, box.s - 0.5, box.d);
    r.k.vx = 10;
    r.frame(0, 0.2, NO_INPUT);
    assert.equal(sent.includes('box'), items, `items ${items ? 'on' : 'off'}`);
    assert.equal(r.rolling, items);
  }
});

/** two karts on the straight: `a` is driven here, `b` comes over the network */
function duel(gap: number, setB: (k: Kart) => void = () => {}) {
  const t = getTrack('sonnenring');
  const r = new Racer({
    track: t,
    me: 'a',
    order: ['a', 'b'],
    laps: 1,
    items: false,
    boxes: {},
    hazards: [],
    send: () => {},
  });
  placeKart(r.k, 5, 0);
  r.k.vx = 24;
  let ev = 0;
  const b = new Kart();
  /** b keeps the gap; returns the events so far */
  const go = (secs: number) => {
    for (let time = 0; time < secs; time += 0.05) {
      placeKart(b, t.wrap(r.k.s + gap), r.k.d);
      b.vx = r.k.vx;
      setB(b);
      const now = time * 1000 + 1;
      r.onEvent({ e: 'tick', t: now, k: [null, packKart(b, now)] }, now);
      r.frame(now, 0.05, GAS);
      ev |= r.ev;
      r.ev = 0;
    }
    return ev;
  };
  return { r, go };
}

test('kart: the slipstream of a kart ahead charges a boost', () => {
  const { r, go } = duel(6);
  assert.equal(go(0.7) & HIT_TOW, 0, 'not at once');
  assert.ok(r.k.tow > 0.3, `charging (${r.k.tow.toFixed(2)})`);
  assert.ok(go(1) & HIT_TOW, 'then it pulls past');
  assert.equal(duel(25).go(1.7) & HIT_TOW, 0, 'not from far behind');
});

test('kart: a rainbow spins out whoever touches it and shrugs off every hit', () => {
  const hit = duel(1, (b) => (b.rainbowT = 1));
  assert.ok(hit.go(0.3) & HIT_HURT, 'rammed');
  assert.deepEqual(hit.r.lastHit, { kind: 'rainbow', by: 'b' });
  const both = duel(1, (b) => (b.rainbowT = 1));
  both.r.k.rainbowT = 3;
  assert.equal(both.go(0.3) & HIT_HURT, 0, 'rainbow against rainbow: nothing');
  assert.equal(hurt(both.r.k, 'tumble'), false, 'no rocket hurts it');
});

test('kart: the sound follows the driving', () => {
  // the revs climb in a gear, drop at the shift, and every gear ends higher than the last begins
  let shifts = 0;
  for (let v = 0.5; v < 30; v += 0.5) {
    const hz = engineHz(v);
    assert.ok(hz > 50 && hz < 260, `${v} m/s: ${hz.toFixed(0)} Hz`);
    if (hz < engineHz(v - 0.5)) shifts++;
  }
  assert.equal(shifts, 3, 'four gears');
  assert.ok(engineHz(20, true) > engineHz(20), 'a boost howls');
  assert.ok(loudness(6) > loudness(15) && loudness(15) > loudness(40), 'further is quieter');
  assert.equal(loudness(80), 0);
  // what happens is read off two states of a kart
  const k = new Kart();
  const a = marksOf(k);
  k.drift = 1;
  k.driftLvl = 1;
  k.boostT = 1;
  assert.deepEqual(happened(a, marksOf(k)), ['slide', 'level', 'boost']);
  assert.deepEqual(happened(marksOf(k), marksOf(k)), [], 'nothing twice');
  k.air = true;
  const up = marksOf(k);
  k.air = false;
  assert.deepEqual(happened(up, marksOf(k)), ['land']);
  k.fallT = 1;
  assert.deepEqual(happened(up, marksOf(k)), ['fall'], 'only the fall');
});

test('kart: sliding tyres screech, they neither hiss nor whine', () => {
  const k = new Kart();
  k.vx = 22;
  assert.equal(screech(k).vol, 0, 'tyres that hold are quiet');
  const wind = rush(k).vol;
  k.drift = 1;
  const slide = screech(k);
  assert.ok(slide.vol > 0.5, 'a drift screeches');
  assert.ok(slide.hz > 600 && slide.hz < 1000, `where rubber rings (${slide.hz.toFixed(0)} Hz)`);
  assert.ok(rush(k).vol < 0.12, 'and the scrubbing under it is only a whisper');
  assert.ok(rush(k).vol < slide.vol / 4 && wind < slide.vol, 'the screech leads');
  // faster is higher; the charge of the mini turbo is not: a pitch that climbs step by step whines
  k.vx = 27;
  assert.ok(screech(k).hz > slide.hz, 'faster is higher');
  const fast = screech(k).hz;
  k.driftLvl = 2;
  assert.equal(screech(k).hz, fast, 'a charged mini turbo sounds the same');
  // a slide bites when it starts, then it settles: nobody listens to seconds of the same screech
  assert.equal(bite(0), 1);
  assert.ok(bite(0.1) < 1 && bite(0.1) > bite(0.3), 'it settles');
  assert.ok(bite(1) < 0.6 && bite(10) >= 0.5, 'to about half, and stays there');
  // spun out by oil: all four tyres, lower
  k.drift = 0;
  k.driftLvl = 0;
  k.spinT = 1;
  assert.equal(screech(k).vol, 1);
  assert.ok(screech(k).hz < slide.hz);
  // in the air and falling nothing touches the road
  k.spinT = 0;
  k.drift = 1;
  k.air = true;
  assert.equal(screech(k).vol, 0, 'no screech in the air');
  k.air = false;
  k.fallT = 1;
  assert.equal(screech(k).vol, 0, 'no screech while falling');
});

test('kart: a boost hisses like nitrous, it does not rumble', () => {
  const k = new Kart();
  k.vx = 25;
  k.boostT = 1;
  const on = marksOf(k);
  assert.ok(rush(k).hz > 5000, `up where gas hisses (${rush(k).hz} Hz)`);
  assert.ok(engineHz(20, true) > engineHz(20) * 1.25, 'and the engine screams');
  k.boostT = 0;
  assert.deepEqual(happened(on, marksOf(k)), ['boostend'], 'the valve shuts');
  k.spinT = 1;
  assert.deepEqual(happened(on, marksOf(k)), ['spin'], '… but not for a kart that was hit');
});

test('kart: home – the first cheers, the last one cries, those between look cool', () => {
  assert.equal(finishMood(1, 4), 'happy');
  assert.equal(finishMood(2, 4), 'proud');
  assert.equal(finishMood(3, 4), 'proud');
  assert.equal(finishMood(4, 4), 'sad');
  assert.equal(finishMood(2, 2), 'sad', 'of two the second is the last');
  assert.equal(finishMood(1, 1), 'happy', 'alone on the track: first, not last');
  assert.ok(FINISH_SHOW_MS >= 2000, 'long enough to see the last one');
});

test('kart: what stands around a track is off the road, and not too much of it', () => {
  for (const id of TRACK_IDS) {
    const t = getTrack(id);
    const d = decorOf(t);
    assert.equal(decorOf(getTrack(id)), d, 'made once');
    /** metres from a place to the middle of the nearest road (the lap and its shortcuts) */
    const toRoad = (x: number, z: number, lower = Infinity) => {
      let q = Infinity;
      const roads = [[0, t.n], ...t.cuts.map((c) => [c.base, c.base + c.n])];
      for (const [i0, i1] of roads)
        for (let i = i0; i < i1; i++)
          if (t.py[i] < lower) q = Math.min(q, (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2);
      return Math.sqrt(q);
    };
    const standing = [...d.still, ...d.extras, ...d.moving.filter((m) => !m.orbit)];
    for (const p of standing)
      assert.ok(
        toRoad(p.x, p.z) > t.wall + 0.3,
        `${id}: ${p.model.id} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} is behind the barrier`,
      );
    // a hill under a model never lies on a road that runs lower (1 m: the planner's steps)
    const ground = t.minY - GROUND_UNDER;
    for (const m of d.mounds) {
      const foot = m.r + (m.y - ground) * MOUND_SLOPE;
      assert.ok(m.y > ground, `${id}: a hill is higher than the ground`);
      assert.ok(
        toRoad(m.x, m.z, m.y) > t.wall + foot - 1,
        `${id}: the hill at ${m.x.toFixed(0)}, ${m.z.toFixed(0)} keeps off the road below`,
      );
    }
    // every track has its race day: stands at the start, arrows round the bends
    const count = (model: string) =>
      [...d.still, ...d.moving].filter((p) => p.model.id === model).length;
    assert.ok(count('grandstand') >= 2, `${id}: grandstands (${count('grandstand')})`);
    assert.ok(count('corner-sign') >= 8, `${id}: arrows (${count('corner-sign')})`);
    assert.ok(
      d.moving.some((m) => m.orbit),
      `${id}: something flies over it`,
    );
    // triangles: what a Raspberry Pi 4 still draws (the extras are left out there)
    const tris = (m: { idx: ArrayLike<number> }) => m.idx.length / 3;
    const all = mergePlaced([...d.still, ...d.extras]);
    const lean = mergePlaced(d.still);
    const moving = d.moving.reduce((n, p) => {
      const b = buildModel(p.model, p);
      return n + [b, ...b.parts].reduce((k, q) => k + tris(q.solid) + tris(q.glow), 0);
    }, 0);
    const [a, l] = [tris(all.solid) + tris(all.glow), tris(lean.solid) + tris(lean.glow)];
    assert.ok(a + moving < 60_000, `${id}: ${a} + ${moving} triangles`);
    assert.ok(l + moving < 48_000, `${id}: ${l} + ${moving} triangles on a slow device`);
    assert.ok(d.moving.length <= 24, `${id}: ${d.moving.length} models move`);
  }
});

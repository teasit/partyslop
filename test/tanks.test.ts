// Panzerschlacht: the world (maps, craters, dirt, fluids), how tanks crawl over it, the
// flight of a shell, the volley simulation (hits, kills, every weapon, crates, sinking), the bot's
// aim and games over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDirt,
  arrowAim,
  arrowTip,
  boomOf,
  bomberRun,
  buildWorld,
  carve,
  cellAt,
  decodeCells,
  driveTank,
  emptyWorld,
  encodeCells,
  flight,
  inFluid,
  removeThing,
  settleFluids,
  settleTank,
  settleWorld,
  shotFrom,
  stand,
  topAt,
  toView,
  fromView,
  startAmmo,
  AIR,
  DIMS,
  DIRT,
  FLUID,
  GRAVITY,
  MAX_HP,
  REPAIR_HP,
  MIN_GAP,
  ROCK,
  ROT_STEP,
  SIZES,
  SPECIALS,
  STONE,
  THEMES,
  THING,
  WEAPON,
  VEHICLE,
  VEHICLES,
  WEAPONS,
  type TankInfo,
  type WeaponId,
  type World,
} from '../shared/games/tanks.ts';
import {
  furnish,
  inPicture,
  MIXES,
  placeThing,
  thingPicture,
  THING_KINDS,
  vehiclePicture,
} from '../shared/games/tanks-things.ts';
import {
  crateGift,
  openCrate,
  pickUp,
  simulate,
  type Fire,
  type SimCrate,
  type SimTank,
} from '../server/games/tanks/sim.ts';
import { botAim } from '../server/games/tanks/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const GROUND = 300;
/** a flat field: dirt from GROUND down, bedrock at the bottom */
function flat(w = 640, h = 360, ground = GROUND): World {
  const wd = emptyWorld(w, h);
  for (let y = ground; y < h; y++)
    for (let x = 0; x < w; x++) wd.cells[y * w + x] = y >= h - 8 ? ROCK : DIRT;
  return wd;
}
const count = (wd: World, k: number) => wd.cells.reduce((a, c) => a + (c === k ? 1 : 0), 0);

function tank(wd: World, pid: string, x: number, extra: Partial<SimTank> = {}): SimTank {
  const s = settleTank(wd, { x, y: 10, rot: 0 });
  return {
    pid,
    x: s.x,
    y: s.y,
    rot: s.rot,
    hp: MAX_HP,
    maxHp: MAX_HP,
    alive: true,
    team: null,
    ammo: startAmmo(SPECIALS),
    ...extra,
  };
}

const info = (t: SimTank): TankInfo => ({
  pid: t.pid,
  x: t.x,
  y: t.y,
  rot: t.rot,
  v: 'tank',
  hp: t.hp,
  maxHp: t.maxHp,
  alive: t.alive,
  angle: 45,
  power: 50,
  weapon: 'shell',
  ready: false,
  team: t.team,
});

/** angle and power that land a plain shell from tank a on tank b */
function aimAt(wd: World, a: SimTank, b: SimTank, wind = 0) {
  const r = botAim({
    me: a.pid,
    world: wd,
    tanks: [info(a), info(b)],
    wind,
    ammo: { shell: -1 } as Record<WeaponId, number>,
    error: 0,
  });
  return { angle: r.angle, power: r.power };
}

const fire = (pid: string, w: WeaponId, extra: Partial<Fire> = {}): Fire => ({
  pid,
  w,
  angle: 60,
  power: 62,
  ...extra,
});

// ------------------------------------------------------------------ the world

test('tanks: every map is the same for the same seed; everybody starts on solid ground', () => {
  for (const theme of THEMES)
    for (const n of [2, 8]) {
      const size = n > 5 ? 'xl' : 's';
      const a = buildWorld(theme, size, n, 7);
      const b = buildWorld(theme, size, n, 7);
      assert.deepEqual(a.spawns, b.spawns, theme);
      assert.equal(encodeCells(a.world), encodeCells(b.world), theme);
      const [w, h] = DIMS[size];
      assert.equal(a.world.w, w);
      assert.equal(a.world.h, h);
      assert.equal(a.spawns.length, n, `${theme}: a place for everybody`);
      for (const p of a.spawns) {
        assert.ok(stand(a.world, p.x, p.y, p.rot).ok, `${theme} ${n}: standing at ${p.x}`);
        assert.ok(!inFluid(a.world, p.x, p.y), `${theme} ${n}: not in the ${a.world.fluid}`);
        assert.equal(Math.abs(p.rot % ROT_STEP), 0, 'turned in steps');
      }
      if (theme !== 'space') {
        const xs = a.spawns.map((p) => p.x).sort((p, q) => p - q);
        for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= MIN_GAP * 0.6, theme);
      }
    }
  assert.equal(buildWorld('lava', 'm', 4, 1).world.fluid, 'lava');
  assert.equal(buildWorld('island', 'm', 4, 1).world.fluid, 'water');
  assert.ok(buildWorld('space', 'm', 4, 1).world.planets.length >= 5);
  // the cells travel as a short string
  const { world } = buildWorld('city', 'l', 6, 3);
  const enc = encodeCells(world);
  assert.deepEqual(decodeCells(enc, world.w, world.h), world.cells);
  assert.ok(enc.length < world.cells.length / 20, `short: ${enc.length}`);
  for (const sz of SIZES) assert.ok(DIMS[sz][0] > 0);
});

test('tanks: craters leave the bedrock, dirt piles up, a thin wall stops a shell', () => {
  const wd = flat();
  carve(wd, 100, 350, 30);
  assert.equal(cellAt(wd, 100, 340), AIR, 'dirt blown away');
  assert.equal(cellAt(wd, 100, 355), ROCK, 'bedrock stays');
  const dirt = count(wd, DIRT);
  addDirt(wd, 300, 280, 16);
  assert.ok(count(wd, DIRT) > dirt + 300, 'a pile');
  assert.equal(cellAt(wd, 300, 290), DIRT);
  // a wall 3 px thin
  const d = flat();
  for (let y = 100; y < 300; y++) for (let x = 240; x < 243; x++) d.cells[y * d.w + x] = STONE;
  const s = shotFrom({ x: 100, y: 300, rot: 0 }, 50, 60, false);
  const f = flight(d, d.w, d.h, s.x, s.y, s.vx, s.vy, 0);
  assert.ok(f.hit && Math.abs(f.end[0] - 241) < 3 && f.end[1] < 299, 'stopped by the wall');
});

// ------------------------------------------------------------------ cover

test('tanks: cover stands on every map but space, the same for a seed, away from the tanks', () => {
  for (const theme of THEMES)
    for (const n of [2, 8]) {
      const size = n > 5 ? 'xl' : 's';
      let things = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const make = (cover: 'none' | 'normal') => {
          const b = buildWorld(theme, size, n, seed);
          furnish(b.world, b.spawns, cover, seed);
          return b;
        };
        const { world, spawns } = make('normal');
        assert.equal(encodeCells(world), encodeCells(make('normal').world), 'the same again');
        assert.deepEqual(make('none').world.things, [], 'none is none');
        things += world.things.length;
        for (const s of spawns) {
          assert.ok(stand(world, s.x, s.y, s.rot).ok);
          for (const t of world.things) {
            const { w } = thingPicture(t.k, t.f);
            const gap = Math.max(t.x - s.x, s.x - (t.x + w));
            assert.ok(gap >= 24, `${theme} ${seed}: ${t.k} is ${gap} px from a tank`);
          }
        }
        // nothing hangs in the air at the start
        const before = encodeCells(world);
        settleWorld(world);
        assert.equal(encodeCells(world), before, `${theme} ${seed}: everything stands`);
        // what the screens get
        const seen = fromView(JSON.parse(JSON.stringify(toView(world))));
        assert.deepEqual(seen.cells, world.cells);
        assert.deepEqual(seen.things, world.things);
      }
      if (theme === 'space') assert.equal(things, 0);
      // little dry and level ground on the lava and the island
      else
        assert.ok(
          things / 6 >= (theme === 'lava' || theme === 'island' ? 1.5 : n / 2 + 1),
          `${theme} ${n}: ${things} things on 6 maps`,
        );
    }
});

test('tanks: every thing has a model, is used, fits on flat ground and covers its picture', () => {
  const used = new Set(Object.values(MIXES).flatMap((m) => Object.keys(m)));
  for (const k of THING_KINDS) {
    assert.ok(used.has(k), `${k} stands on some map`);
    for (const f of [1, -1]) {
      const wd = flat();
      assert.ok(placeThing(wd, k, 300, f), k);
      const pic = thingPicture(k, f);
      assert.ok(pic.w <= 75 && pic.h <= 75 && pic.h >= 8, `${k}: ${pic.w} × ${pic.h}`);
      const t = wd.things[0];
      let cells = 0;
      for (let y = 0; y < wd.h; y++)
        for (let x = 0; x < wd.w; x++) {
          if (cellAt(wd, x, y) !== THING) continue;
          cells++;
          assert.ok(inPicture(pic, x - t.x, y - t.y), `${k}: a pixel outside of the picture`);
        }
      assert.ok(cells > 50, `${k}: ${cells} cells`);
    }
  }
});

test('tanks: a shell stops at a thing, shoots pieces off it, and it falls into the hole below', () => {
  const wd = flat();
  assert.ok(placeThing(wd, 'house', 320));
  const all = count(wd, THING);
  const a = tank(wd, 'a', 200);
  const f = flight(wd, wd.w, wd.h, a.x + 14, 275, 300, -20, 0);
  assert.ok(f.hit && f.end[0] < 330 && f.end[1] < GROUND, 'stopped by the wall');
  carve(wd, 320, 270, 12);
  const left = wd.cells.filter((c) => c >= THING).length;
  assert.ok(left < all && left > 0, 'a hole in it');
  // the ground under it goes: it falls as deep as it can, nothing is lost but crumbs
  carve(wd, 320, 300, 45, 25);
  const before = wd.cells.filter((c) => c >= THING).length;
  settleWorld(wd);
  const after = wd.cells.filter((c) => c >= THING).length;
  assert.ok(after <= before && after >= before - 60, `${before} → ${after}`);
  const calm = encodeCells(wd);
  settleWorld(wd);
  assert.equal(encodeCells(wd), calm, 'settled');
  for (const t of wd.things) assert.equal(t.k, 'house');
  // out of a field without a floor
  const open = flat();
  open.cells.fill(AIR, 300 * open.w);
  for (let x = 280; x < 360; x++) open.cells[300 * open.w + x] = DIRT;
  assert.ok(placeThing(open, 'jeep', 320));
  carve(open, 320, 300, 60, 3);
  settleWorld(open);
  assert.equal(open.cells.filter((c) => c >= THING).length, 0, 'gone');
});

test('tanks: a thing that falls into water does not change how much there is', () => {
  const wd = flat();
  wd.fluid = 'water';
  for (let y = 300; y < 340; y++)
    for (let x = 100; x < 300; x++) wd.cells[y * wd.w + x] = y < 310 ? AIR : FLUID;
  for (let x = 100; x < 300; x++) wd.cells[300 * wd.w + x] = DIRT;
  assert.ok(placeThing(wd, 'truck', 200));
  const water = count(wd, FLUID);
  for (let x = 100; x < 300; x++) wd.cells[300 * wd.w + x] = AIR;
  settleWorld(wd);
  assert.equal(count(wd, FLUID), water);
  assert.ok(wd.things[0].y > 290, 'it sank');
});

test('tanks: fuel and ammunition go off when they are hit, one after another', () => {
  const wd = flat();
  assert.ok(placeThing(wd, 'fueltank', 320));
  assert.ok(placeThing(wd, 'bomb', 352));
  const a = tank(wd, 'a', 150);
  const b = tank(wd, 'b', 385);
  const c = tank(wd, 'c', 560);
  const screen = fromView(toView(wd));
  // onto the fuel tank, well away from b
  const { volley, booms } = simulate(wd, [a, b, c], [], 0, [
    fire('a', 'sunEye', { tx: 306, ty: 280 }),
  ]);
  const blasts = volley.events.filter((e) => e.e === 'boom' && e.w === 'blast');
  assert.equal(blasts.length, 2, 'both went off, each once');
  assert.ok(blasts[1].t > blasts[0].t && blasts[0].t > booms[0].hits.size, 'a chain');
  assert.equal(wd.cells.filter((k) => k >= THING).length, 0, 'nothing is left');
  assert.ok(b.hp < MAX_HP, 'whoever stands beside it is hurt');
  assert.equal(c.hp, MAX_HP);
  for (const i of booms) assert.equal(i.pid, 'a', 'by the one who shot at it');
  assert.ok(volley.dur >= blasts[1].t);
  // the screen does the same from the events
  for (const e of volley.events) {
    if (e.e !== 'boom') continue;
    if (e.thing !== undefined) removeThing(screen, e.thing);
    carve(screen, e.x, e.y, e.r, e.ry ?? e.r);
    settleWorld(screen);
  }
  assert.equal(encodeCells(screen), encodeCells(wd), 'the same battlefield');
  // a sandbag wall does not
  const calm = flat();
  assert.ok(placeThing(calm, 'sandwall', 320) && !boomOf('sandwall'));
  const r = simulate(calm, [tank(calm, 'a', 150)], [], 0, [
    fire('a', 'sunEye', { tx: 320, ty: 290 }),
  ]);
  assert.equal(r.booms.length, 1);
});

test('tanks: fluids keep their volume when they flow into a crater or merge', () => {
  const { world } = buildWorld('island', 'm', 2, 5);
  const v0 = count(world, FLUID);
  assert.ok(v0 > 1000);
  // cut a channel from the sea into the island
  let x = 0;
  while (cellAt(world, x, world.h * 0.64 + 2) === FLUID) x++;
  const sea = world.h * 0.64;
  for (let i = 0; i < 8; i++) carve(world, x + 10 + i * 14, sea + 12, 14);
  assert.ok(settleFluids(world), 'the sea flows in');
  assert.equal(count(world, FLUID), v0, 'the same amount of water');
  assert.equal(settleFluids(world), false, 'settled');
  // two pools merge, nothing flows out of the field
  const wd = flat(200, 120, 60);
  wd.fluid = 'lava';
  carve(wd, 50, 70, 20);
  carve(wd, 150, 90, 20);
  for (let y = 70; y < 90; y++)
    for (let x = 40; x < 60; x++) if (!cellAt(wd, x, y)) wd.cells[y * 200 + x] = FLUID;
  settleFluids(wd);
  const v = count(wd, FLUID);
  carve(wd, 100, 72, 8, 6);
  for (let x = 60; x < 140; x += 6) carve(wd, x, 80, 6);
  settleFluids(wd);
  assert.equal(count(wd, FLUID), v, 'merged, same volume');
});

test('tanks: a crater the water does not reach leaves it as it is', () => {
  const { world } = buildWorld('island', 'm', 2, 5);
  settleFluids(world);
  carve(world, world.w / 2, topAt(world, world.w / 2) + 4, 14);
  const cells = world.cells.slice();
  assert.equal(settleFluids(world), false);
  assert.deepEqual(world.cells, cells);
  // the water is poured again as soon as there is air under it, or beside it below its surface
  const wd = flat(200, 120, 60);
  wd.fluid = 'water';
  carve(wd, 50, 60, 12);
  for (let y = 66; y < 72; y++)
    for (let x = 0; x < 200; x++) if (!cellAt(wd, x, y)) wd.cells[y * 200 + x] = FLUID;
  assert.equal(settleFluids(wd), false, 'a pool');
  const v = count(wd, FLUID);
  // a hollow next to it, opened by a slit at the pool's bottom
  carve(wd, 80, 80, 10);
  assert.equal(settleFluids(wd), false, 'still closed');
  for (let x = 50; x < 80; x++) if (cellAt(wd, x, 70) !== FLUID) wd.cells[70 * 200 + x] = AIR;
  assert.ok(settleFluids(wd), 'it runs out');
  assert.equal(count(wd, FLUID), v);
  assert.equal(cellAt(wd, 80, 88), FLUID, 'down into the hollow');
});

test('tanks: tanks turn with the ground in 15° steps, roll over spikes and around planets', () => {
  // a slope with thin spikes on it
  const wd = emptyWorld(400, 200);
  for (let x = 0; x < 400; x++)
    for (let y = 150 - Math.floor(x * 0.4); y < 200; y++) wd.cells[y * 400 + x] = DIRT;
  for (const sx of [100, 140, 180])
    for (let y = 0; y < 6; y++)
      for (let k = 0; k < 2; k++)
        wd.cells[(150 - Math.floor(sx * 0.4) - 1 - y) * 400 + sx + k] = DIRT;
  let p = settleTank(wd, { x: 40, y: 100, rot: 0 });
  const rots = new Set<number>();
  for (let i = 0; i < 100; i++) {
    const d = driveTank(wd, p, 1, 3);
    p = { ...d, dead: null };
    rots.add(d.rot);
    if (!d.moved) break;
  }
  assert.ok(p.x > 300, `up the hill, over the spikes (${p.x})`);
  for (const r of rots) assert.equal(Math.abs(r % ROT_STEP), 0);
  assert.ok(rots.has(-15) || rots.has(-30), 'leaning back uphill');
  // too steep: a wall stops it
  const wall = flat(200, 120, 100);
  for (let y = 40; y < 100; y++) for (let x = 120; x < 140; x++) wall.cells[y * 200 + x] = DIRT;
  const w0 = settleTank(wall, { x: 60, y: 90, rot: 0 });
  const w1 = driveTank(wall, w0, 1, 200);
  assert.ok(w1.x < 120, 'stopped at the wall');
  // a planet: all the way around
  const sp = emptyWorld(400, 300, 'space');
  sp.planets = [{ x: 200, y: 150, r: 50 }];
  for (let y = 0; y < 300; y++)
    for (let x = 0; x < 400; x++)
      if (Math.hypot(x + 0.5 - 200, y + 0.5 - 150) <= 50) sp.cells[y * 400 + x] = DIRT;
  let q = settleTank(sp, { x: 200, y: 90, rot: 0 });
  const seen = new Set<number>();
  let total = 0;
  for (let i = 0; i < 200; i++) {
    const d = driveTank(sp, q, 1, 3);
    total += d.moved;
    q = { ...d, dead: null };
    seen.add(d.rot);
  }
  assert.ok(total > 2 * Math.PI * 50, `around the planet (${total})`);
  assert.ok(seen.size >= 20, 'every way up');
});

test('tanks: a tank in the water sinks, without bedrock it falls out of the field', () => {
  const wd = flat(200, 120, 80);
  wd.fluid = 'water';
  carve(wd, 100, 100, 30);
  for (let y = 95; y < 120; y++)
    for (let x = 0; x < 200; x++) if (!cellAt(wd, x, y)) wd.cells[y * 200 + x] = FLUID;
  settleFluids(wd);
  assert.equal(settleTank(wd, { x: 100, y: 40, rot: 0 }).dead, 'sink');
  const open = emptyWorld(200, 120);
  for (let y = 80; y < 120; y++) for (let x = 0; x < 80; x++) open.cells[y * 200 + x] = DIRT;
  assert.equal(settleTank(open, { x: 150, y: 40, rot: 0 }).dead, 'fall');
  assert.equal(settleTank(open, { x: 40, y: 40, rot: 0 }).dead, null);
});

// ------------------------------------------------------------------ shots

test('tanks: a shell flies a parabola; wind pushes it', () => {
  const s = shotFrom({ x: 100, y: GROUND, rot: 0 }, 45, 60, false);
  const calm = flight(null, 640, 360, s.x, s.y, s.vx, s.vy, 0);
  const windy = flight(null, 640, 360, s.x, s.y, s.vx, s.vy, 8);
  const top = Math.min(...calm.pts.map(([, y]) => y));
  const expected = s.y - (s.vy * s.vy) / (2 * GRAVITY);
  assert.ok(Math.abs(top - expected) < 4, `apex ${top} ≈ ${expected}`);
  assert.ok(windy.pts.at(-1)![0] > calm.pts.at(-1)![0] + 20, 'blown along');
});

test('tanks: the aiming arrow – angle and power from its tip and back, on every side of a planet', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1, `${a}, not ${b}`);
  for (const [rot, radial] of [
    [0, false],
    [45, false],
    [0, true],
    [90, true],
    [180, true],
    [-120, true],
  ] as const)
    for (const angle of [5, 60, 90, 150])
      for (const power of [20, 70, 100]) {
        const got = arrowAim(...arrowTip(angle, power, rot, radial), rot, radial);
        near(got.angle, angle);
        near(got.power, power);
      }
  // it points where the shell flies
  const s = shotFrom({ x: 200, y: 100, rot: 180 }, 60, 80, true);
  const [x, y] = arrowTip(60, 80, 180, true);
  assert.ok(Math.abs(Math.atan2(s.vy, s.vx) - Math.atan2(y, x)) < 1e-6);
  // pulled too far: full power, the same direction; the tip comes along
  const far = arrowAim(-3, -3, 0, false);
  assert.equal(far.power, 100);
  near(far.angle, 135);
  near(Math.hypot(...far.tip) * 100, 100);
  // pulled below the horizon: flat, the tip stays on it
  const low = arrowAim(0.5, 0.4, 0, false);
  near(low.angle, 0);
  assert.ok(Math.abs(low.tip[1]) < 1e-9);
});

test('tanks: a direct hit hurts, a kill is credited; shots fly at once', () => {
  const wd = flat();
  const a = tank(wd, 'a', 100),
    b = tank(wd, 'b', 400, { hp: 20 });
  const { volley, booms } = simulate(wd, [a, b], [], 0, [fire('a', 'shell', aimAt(wd, a, b))]);
  assert.ok(volley.events.some((e) => e.e === 'hit' && e.pid === 'b'));
  assert.ok(volley.events.some((e) => e.e === 'die' && e.pid === 'b' && e.by === 'a'));
  assert.equal(b.alive, false);
  assert.deepEqual(booms[0].kills, ['b']);
  assert.equal(a.hp, MAX_HP, 'the shooter is safe');
  // both at once
  const w2 = flat();
  const c = tank(w2, 'c', 100),
    d = tank(w2, 'd', 500);
  const r = simulate(w2, [c, d], [], 0, [
    fire('c', 'shell', aimAt(w2, c, d)),
    fire('d', 'shell', aimAt(w2, d, c)),
  ]);
  assert.equal(r.volley.shots.length, 2);
  assert.ok(c.hp < MAX_HP && d.hp < MAX_HP, 'both hit');
});

test('tanks: every weapon does its thing', () => {
  const run = (w: WeaponId, extra: Partial<Fire> = {}) => {
    const wd = flat();
    const a = tank(wd, 'a', 100),
      b = tank(wd, 'b', 400);
    const r = simulate(wd, [a, b], [], 0, [
      fire('a', w, { tx: 400, ty: GROUND - 1, dir: 1, ...extra }),
    ]);
    return { wd, a, b, r, ev: r.volley.events.map((e) => e.e) };
  };
  const shell = run('shell');
  assert.ok(shell.b.hp < MAX_HP, 'shell');
  assert.equal(run('triple').r.volley.shots.length, 3);
  const cl = run('cluster');
  assert.ok(cl.ev.includes('split') && cl.r.volley.shots.length === 6, 'cluster');
  assert.ok(run('bouncer').b.hp < MAX_HP, 'bouncer');
  assert.ok(run('roller').b.hp < MAX_HP, 'roller');
  const dirt = run('dirt');
  assert.ok(count(dirt.wd, DIRT) > count(flat(), DIRT), 'dirt builds');
  // the hook pulls me over to the other side
  const hook = run('hook');
  assert.ok(hook.ev.includes('pull'));
  assert.ok(hook.a.x > 300, `pulled to ${hook.a.x}`);
  // teleport: to the mark, no shot
  const tele = run('teleport');
  assert.ok(tele.ev.includes('tele'));
  assert.ok(Math.abs(tele.a.x - 400) < 20);
  assert.equal(tele.r.volley.shots.length, 0);
  // from above
  for (const w of ['airstrike', 'fatman', 'sunEye'] as const) {
    const s = run(w);
    assert.ok(s.b.hp < MAX_HP, `${w} hits the tank on the mark`);
    assert.equal(s.a.hp, MAX_HP, `${w} spares me`);
  }
  assert.ok(run('fatman').b.hp < run('airstrike').b.hp, 'Fat Man is the bigger one');
  assert.ok(run('airstrike').ev.includes('plane'));
  assert.ok(run('sunEye').ev.includes('beam'));
  // the bunker buster digs a tall crater
  const bunker = run('airstrike', { tx: 250 });
  let depth = 0;
  while (cellAt(bunker.wd, 250, GROUND + depth) === AIR) depth++;
  assert.ok(depth > WEAPON.bunker.r, `deeper than wide (${depth})`);
  for (const w of WEAPONS) assert.ok(WEAPON[w], w);
});

test('tanks: the bombs land on the mark (no wind), from either side; the laser stops at the ground', () => {
  for (const dir of [1, -1])
    for (const tx of [60, 250, 600]) {
      const wd = flat();
      const a = tank(wd, 'a', 400);
      const r = simulate(wd, [a], [], 0, [fire('a', 'fatman', { tx, ty: GROUND - 1, dir })]);
      const boom = r.volley.events.find((e) => e.e === 'boom');
      assert.ok(boom && boom.e === 'boom');
      assert.ok(Math.abs(boom.x - tx) < 2.5, `dir ${dir} mark ${tx}: ${boom.x}`);
      const run = bomberRun(tx, GROUND - 1, dir, wd.w);
      assert.ok(run.drop > 0 && run.dur > run.drop);
    }
  // the air strike: three bunker busters in a row, the middle one on the mark
  for (const dir of [1, -1]) {
    const wd = flat();
    const a = tank(wd, 'a', 100);
    const r = simulate(wd, [a], [], 0, [fire('a', 'airstrike', { tx: 400, ty: GROUND - 1, dir })]);
    const xs = r.volley.events
      .filter((e) => e.e === 'boom' && e.w === 'bunker')
      .map((e) => (e.e === 'boom' ? e.x : 0))
      .sort((p, q) => p - q);
    assert.equal(xs.length, 3, `dir ${dir}: three bombs`);
    assert.ok(Math.abs(xs[1] - 400) < 2.5, `dir ${dir}: the middle one on the mark (${xs[1]})`);
    assert.ok(Math.abs(xs[2] - xs[0] - 52) < 4, `dir ${dir}: spread ${xs}`);
  }
  // a roof over the tank: the laser burns the roof, not the tank
  const wd = flat();
  const a = tank(wd, 'a', 100),
    b = tank(wd, 'b', 400);
  for (let y = 240; y < 250; y++) for (let x = 380; x < 420; x++) wd.cells[y * wd.w + x] = ROCK;
  simulate(wd, [a, b], [], 0, [fire('a', 'sunEye', { tx: 400, ty: GROUND - 1 })]);
  assert.equal(b.hp, MAX_HP, 'not through the ground');
});

test('tanks: blown into the lava, the tank sinks and the shooter gets the kill', () => {
  // a dirt bridge over a lava lake
  const wd = flat(400, 200, 150);
  wd.fluid = 'lava';
  for (let y = 150; y < 192; y++)
    for (let x = 120; x < 400; x++) wd.cells[y * 400 + x] = y >= 170 ? FLUID : AIR;
  for (let y = 120; y < 128; y++) for (let x = 120; x < 400; x++) wd.cells[y * 400 + x] = DIRT;
  settleFluids(wd);
  const a = tank(wd, 'a', 60),
    b = tank(wd, 'b', 260, { hp: 500, maxHp: 500 });
  assert.ok(b.y < 125, 'on the bridge');
  const r = simulate(wd, [a, b], [], 0, [fire('a', 'fatman', { tx: 260, ty: b.y, dir: 1 })]);
  assert.equal(b.alive, false);
  assert.ok(r.volley.events.some((e) => e.e === 'die' && e.pid === 'b' && e.how === 'sink'));
  assert.equal(r.lost.get('b'), 'a', 'the kill counts for the bomber');
});

test('tanks: crates hold what is enabled', () => {
  const r = (() => {
    let s = 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) seen.add(crateGift(['triple', 'fatman'], r));
  assert.deepEqual([...seen].sort(), ['fatman', 'repair', 'triple']);
});

test('tanks: driving over a crate picks it up, a teleport onto one too', () => {
  const wd = flat();
  // driving (as the server's drive loop does): nothing until the tank reaches the crate
  const a = tank(wd, 'a', 100);
  const crates: SimCrate[] = [{ id: 1, x: 160, y: GROUND }];
  assert.deepEqual(pickUp(a, crates), [], 'too far away');
  let got: SimCrate[] = [];
  for (let i = 0; i < 40 && !got.length; i++) {
    const d = driveTank(wd, a, 1, 2);
    Object.assign(a, { x: d.x, y: d.y, rot: d.rot });
    got = pickUp(a, crates);
  }
  assert.deepEqual(
    got.map((c) => c.id),
    [1],
  );
  assert.equal(crates.length, 0, 'the crate is gone');
  assert.ok(a.x < 160, 'picked up on the way, not only on top of it');

  // a volley: teleported onto a crate – the tank gets the gift
  const b = tank(wd, 'b', 100, { hp: 50 });
  const r = simulate(
    wd,
    [b],
    [{ id: 2, x: 400, y: GROUND }],
    0,
    [fire('b', 'teleport', { tx: 400, ty: GROUND - 1 })],
    { gift: () => 'repair' },
  );
  const ev = r.volley.events.find((e) => e.e === 'crate');
  assert.ok(ev && ev.e === 'crate' && ev.pid === 'b' && ev.id === 2);
  assert.equal(b.hp, 50 + REPAIR_HP);
});

test('tanks: the bot aims well with and without wind and never at a teammate', () => {
  for (const wind of [0, 6, -6]) {
    const { world, spawns } = buildWorld('meadow', 's', 2, 3);
    const a = tank(world, 'a', spawns[0].x),
      b = tank(world, 'b', spawns[1].x);
    const { volley } = simulate(world, [a, b], [], wind, [
      fire('a', 'shell', aimAt(world, a, b, wind)),
    ]);
    assert.ok(
      volley.events.some((e) => e.e === 'hit' && e.pid === 'b'),
      `wind ${wind}: hit`,
    );
  }
  const wd = flat();
  const t = (pid: string, x: number, team: number) => info(tank(wd, pid, x, { team }));
  const r = botAim({
    me: 'a',
    world: wd,
    tanks: [t('a', 100, 1), t('b', 160, 1), t('c', 500, 2)],
    wind: 0,
    ammo: { shell: -1 } as Record<WeaponId, number>,
    error: 0,
  });
  assert.equal(r.target, 'c');
});

test('tanks: vehicles – a picture of each, about as wide as the tank, more ammo in the half-track', () => {
  for (const v of VEHICLES) {
    if (v === 'tank') continue;
    const [a, b] = [vehiclePicture(v, 0xff0000), vehiclePicture(v, 0x0000ff)];
    assert.ok(a.w >= 24 && a.w <= 36 && a.h >= 10 && a.h <= 24, `${v}: ${a.w} × ${a.h}`);
    assert.notDeepEqual(a.data, b.data, `${v}: in the player's colour`);
    assert.ok(
      Array.from({ length: a.w }, (_, x) => inPicture(a, x, a.h - 1)).some(Boolean),
      `${v} stands on its last row`,
    );
  }
  const plain = startAmmo(['triple', 'hook']);
  const more = startAmmo(['triple', 'hook'], VEHICLE.halftrack.ammo);
  assert.equal(more.triple, plain.triple + 1);
  assert.equal(more.hook, plain.hook + 1);
  assert.equal(more.shell, -1, 'still endless');
  assert.equal(more.fatman, 0, 'nothing it does not start with');
});

test('tanks: a repair fills up to the own armour, not to that of a tank', () => {
  const wd = flat();
  const jeep = tank(wd, 'a', 100, { hp: 80, maxHp: 90 });
  const heavy = tank(wd, 'b', 300, { hp: 100, maxHp: 115 });
  for (const t of [jeep, heavy]) openCrate(t, 'repair');
  assert.equal(jeep.hp, 90);
  assert.equal(heavy.hp, 115);
});

// ------------------------------------------------------------------ over the network

const SETTINGS = {
  rounds: 1,
  aimTime: 20,
  maxTurns: 3,
  wind: 'off',
  weapons: ['triple'],
  drops: 'none',
};

describe('tanks over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('tanks: aim, drive, lock in, the volley, the next turn', { timeout: 40_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({ t: 'start', gameId: 'tanks', settings: SETTINGS });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.phase, 'aim');
    assert.equal(play.turn, 1);
    assert.equal(play.tanks.length, 2);
    assert.equal(
      decodeCells(play.world.cells, play.world.w, play.world.h).length,
      play.world.w * play.world.h,
    );
    assert.ok(play.tanks.every((t: Msg) => t.v === 'tank' && t.hp === 100 && t.maxHp === 100));
    const [ada, bo] = phones;
    const pv = await ada.ws.game('play');
    assert.equal(pv.me, ada.pid);
    assert.equal(pv.ammo.triple, 2);
    assert.equal(pv.ammo.fatman, 0, 'not enabled');
    // nonsense is ignored
    ada.ws.send({ t: 'game', a: 'aim', angle: 'x', power: null });
    ada.ws.send({ t: 'game', a: 'weapon', w: 'fatman' });
    ada.ws.send({ t: 'game', a: 'target', x: 'x', y: null, dir: 7 });
    // aim and drive: the TV sees the barrel and the tank move
    const me = play.tanks.findIndex((t: Msg) => t.pid === ada.pid);
    const x0 = play.tanks[me].x;
    // towards the middle (there is room)
    const dir = x0 < play.world.w / 2 ? 1 : -1;
    ada.ws.send({ t: 'game', a: 'aim', angle: 77, power: 64 });
    ada.ws.send({ t: 'game', a: 'drive', dir });
    const moved = await host.event(
      (e: Msg) => e.e === 'aim' && e.t[me][3] === 77 && Math.abs(e.t[me][0] / 10 - x0) >= 5,
      5000,
      'aim + drive on the TV',
    );
    assert.ok(moved);
    ada.ws.send({ t: 'game', a: 'drive', dir: 0 });
    ada.ws.send({ t: 'game', a: 'weapon', w: 'triple' });
    await sleep(150);
    ada.ws.send({ t: 'game', a: 'fire' });
    await host.event((e: Msg) => e.e === 'ready' && e.pid === ada.pid, 3000, 'ready');
    bo.ws.send({ t: 'game', a: 'fire' });
    const fire = await host.game('play', (d: Msg) => d.phase === 'fire', 5000);
    assert.ok(fire.volley, 'the volley');
    assert.equal(fire.volley.shots.filter((s: Msg) => s.pid === ada.pid).length, 3, 'a triple');
    assert.equal(fire.tanks[me].angle, 77);
    // the phones replay the same volley (the TV's battlefield on the phone – no TV needed)
    const pf = await bo.ws.game('play', (d: Msg) => d.phase === 'fire', 3000);
    assert.deepEqual(pf.volley, fire.volley);
    assert.equal(pf.fireAt, fire.fireAt);
    // after the volley: the result on the phone, then turn 2 (or the round is over)
    const res = await ada.ws.event((e: Msg) => e.e === 'result', 20_000, 'result');
    assert.equal(typeof res.dealt, 'number');
    const next = await host.game('play', (d: Msg) => d.phase !== 'fire', 5000);
    if (next.phase === 'aim') {
      assert.equal(next.turn, 2);
      const pv2 = await ada.ws.game('play', (d: Msg) => d.turn === 2, 3000);
      assert.equal(pv2.ammo.triple, 1, 'one triple used');
      assert.equal(pv2.fuel, 60, 'fuel refilled');
    }
    host.send({ t: 'abort' });
    await sleep(200);
    host.close();
    for (const p of phones) p.ws.close();
  });

  test(
    'tanks: one after another – only the active tank aims and fires alone',
    {
      timeout: 40_000,
    },
    async () => {
      const { host, phones } = await setupTable(srv, ['Cleo', 'Dan']);
      host.send({ t: 'start', gameId: 'tanks', settings: { ...SETTINGS, mode: 'turns' } });
      const intro = await host.game('intro');
      assert.equal(intro.mode, 'turns');
      host.send({ t: 'next' });
      const play = await host.game('play');
      assert.equal(play.phase, 'aim');
      // the first in the line-up shoots first
      const first = play.tanks[0].pid;
      assert.equal(play.active, first);
      const a = phones.find((p) => p.pid === first)!;
      const b = phones.find((p) => p.pid !== first)!;
      const pv = await b.ws.game('play');
      assert.equal(pv.active, first, 'the phones know whose shot it is');
      // the other one can't lock in or aim
      b.ws.send({ t: 'game', a: 'aim', angle: 33, power: 40 });
      b.ws.send({ t: 'game', a: 'fire' });
      await sleep(300);
      a.ws.send({ t: 'game', a: 'fire' });
      const fire = await host.game('play', (d: Msg) => d.phase === 'fire', 5000);
      assert.deepEqual(
        [...new Set(fire.volley.shots.map((s: Msg) => s.pid))],
        [first],
        'only the active tank fires',
      );
      assert.notEqual(fire.tanks[1].angle, 33, "the other one's aim was ignored");
      // then the other one's shot – still turn 1
      const next = await host.game('play', (d: Msg) => d.phase !== 'fire', 20_000);
      if (next.phase === 'aim') {
        assert.equal(next.active, b.pid);
        assert.equal(next.turn, 1);
      }
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test(
    'tanks: aids at once (setting) – the teleport while aiming, then the shot of the same turn',
    { timeout: 40_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Gus', 'Hal']);
      const [gus, hal] = phones;
      const settings = {
        ...SETTINGS,
        map: 'meadow',
        cover: 'none',
        weapons: ['teleport', 'hook', 'dirt', 'dome'],
      };
      const of = (d: Msg, pid: string) => d.tanks.find((t: Msg) => t.pid === pid);
      host.send({ t: 'start', gameId: 'tanks', settings: { ...settings, aids: true } });
      const intro = await host.game('intro');
      assert.equal(intro.aids, true);
      assert.ok(!intro.weapons.includes('dome'), 'old settings with the dome still work');
      host.send({ t: 'next' });
      const play = await host.game('play');
      const [x0, other] = [of(play, gus.pid).x, of(play, hal.pid).x];
      const tx = Math.round((x0 + other) / 2);
      assert.equal((await gus.ws.game('play')).aid, 'ready');
      gus.ws.send({ t: 'game', a: 'weapon', w: 'teleport' });
      gus.ws.send({ t: 'game', a: 'target', x: tx, y: 20, dir: 1 });
      gus.ws.send({ t: 'game', a: 'fire' });
      // the teleport flies while everybody still aims; the screens start from the tank's old place
      const fly = await host.game('play', (d: Msg) => !!d.volley, 3000);
      assert.equal(fly.phase, 'aim');
      assert.equal(of(fly, gus.pid).x, x0);
      assert.equal(of(fly, gus.pid).ready, false);
      assert.ok(fly.volley.events.some((e: Msg) => e.e === 'tele' && e.pid === gus.pid));
      // the other one uses a hook meanwhile: it waits, then flies on its own
      hal.ws.send({ t: 'game', a: 'weapon', w: 'hook' });
      hal.ws.send({ t: 'game', a: 'fire' });
      const second = await host.game('play', (d: Msg) => d.volley && d.volley.id > fly.volley.id);
      assert.equal(second.phase, 'aim');
      assert.deepEqual(
        second.volley.shots.map((s: Msg) => s.pid),
        [hal.pid],
      );
      assert.ok(Math.abs(of(second, gus.pid).x - tx) < 20, 'teleported');
      const pad = await gus.ws.game('play', (d: Msg) => d.aid === 'used', 5000);
      assert.equal(pad.ammo.teleport, 0);
      assert.equal(of(pad, gus.pid).weapon, 'shell');
      await hal.ws.game('play', (d: Msg) => d.aid === 'used' && !d.volley, 10_000);
      // both still have their shot; a second aid in this turn goes with the shots
      gus.ws.send({ t: 'game', a: 'weapon', w: 'dirt' });
      gus.ws.send({ t: 'game', a: 'fire' });
      hal.ws.send({ t: 'game', a: 'fire' });
      const fire = await host.game('play', (d: Msg) => d.phase === 'fire', 5000);
      assert.equal(fire.turn, 1);
      const shot = (pid: string) => fire.volley.shots.find((s: Msg) => s.pid === pid)?.w;
      assert.deepEqual([shot(gus.pid), shot(hal.pid)], ['dirt', 'shell']);
      host.send({ t: 'abort' });
      await sleep(200);

      // off (the default): an aid is the shot, as before
      host.send({ t: 'start', gameId: 'tanks', settings });
      await host.game('intro', (d: Msg) => d.aids === false, 3000);
      host.send({ t: 'next' });
      const off = await gus.ws.game('play', (d: Msg) => d.aid === null, 5000);
      assert.equal(of(off, gus.pid).ready, false);
      gus.ws.send({ t: 'game', a: 'weapon', w: 'teleport' });
      gus.ws.send({ t: 'game', a: 'fire' });
      const locked = await host.game('play', (d: Msg) => of(d, gus.pid).ready, 3000);
      assert.equal(locked.volley, null);
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test(
    'tanks: vehicles are chosen in the intro, not in the battle',
    { timeout: 40_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Eve', 'Finn']);
      const [eve, finn] = phones;
      host.send({ t: 'start', gameId: 'tanks', settings: SETTINGS });
      const intro = await eve.ws.game('intro');
      assert.equal(intro.vehicle, 'tank', 'a tank until something else is chosen');
      eve.ws.send({ t: 'game', a: 'vehicle', v: 'jeep' });
      await eve.ws.game('intro', (d: Msg) => d.vehicle === 'jeep', 3000);
      // nonsense is ignored
      finn.ws.send({ t: 'game', a: 'vehicle', v: 'spaceship' });
      finn.ws.send({ t: 'game', a: 'vehicle', v: ['heavy'] });
      await sleep(100);
      host.send({ t: 'next' });
      const play = await eve.ws.game('play');
      const of = (d: Msg, pid: string) => d.tanks.find((t: Msg) => t.pid === pid);
      const jeep = of(play, eve.pid);
      assert.deepEqual([jeep.v, jeep.hp, jeep.maxHp], ['jeep', 90, 90]);
      assert.equal(play.fuel, VEHICLE.jeep.fuel);
      assert.equal(of(play, finn.pid).v, 'tank');
      // too late: this round is driven as chosen
      eve.ws.send({ t: 'game', a: 'vehicle', v: 'heavy' });
      await sleep(100);
      eve.ws.send({ t: 'game', a: 'fire' });
      const ready = await host.game('play', (d: Msg) => of(d, eve.pid).ready, 3000);
      assert.equal(of(ready, eve.pid).v, 'jeep');
      host.send({ t: 'abort' });
      await sleep(200);

      // switched off: tanks only
      host.send({ t: 'start', gameId: 'tanks', settings: { ...SETTINGS, vehicles: false } });
      const plain = await eve.ws.game('intro', (d: Msg) => d.vehicle === null, 3000);
      assert.equal(plain.vehicle, null);
      eve.ws.send({ t: 'game', a: 'vehicle', v: 'heavy' });
      await sleep(100);
      host.send({ t: 'next' });
      const all = await host.game('play', (d: Msg) => d.tanks.every((t: Msg) => !t.ready), 5000);
      assert.ok(all.tanks.every((t: Msg) => t.v === 'tank' && t.maxHp === 100));
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test('tanks: four bots play a whole game', { timeout: 120_000 }, async () => {
    const names = ['Bot0', 'Bot1', 'Bot2', 'Bot3'];
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.2 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    let hits = 0;
    host.ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      const v = m.t === 'view' && m.view?.screen === 'game' ? m.view.data : null;
      if (v?.screen === 'play' && v.volley)
        hits += v.volley.events.filter((e: Msg) => e.e === 'hit').length;
    });
    host.send({
      t: 'start',
      gameId: 'tanks',
      settings: {
        ...SETTINGS,
        maxTurns: 4,
        wind: 'normal',
        weapons: [...SPECIALS],
        drops: 'lots',
        map: 'random',
      },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const brk = await host.game('break', () => true, 100_000);
    assert.equal(brk.results.length, 4);
    assert.ok(
      brk.results.some((r: Msg) => r.place === 1),
      'somebody won',
    );
    assert.ok(hits >= 2, `the bots hit something (${hits} hits)`);
    assert.ok(brk.results.every((r: Msg) => r.pts >= 0));
    host.send({ t: 'next' });
    assert.ok(await host.view('podium', 10_000));
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});

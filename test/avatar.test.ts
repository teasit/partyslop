// 🧍 The avatar rig (shared/avatar/rig.ts), the item format (shared/itemfiles.ts: format 2 and the
// translation of format 1) and – with Chromium – the painted avatars against their golden hashes
// (test/fixtures/avatar-goldens.json; after an intended change: node scripts/avatar-goldens.ts,
// and look at the pictures with --out before committing the new hashes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  bodyAt,
  CLIPS,
  project,
  reach,
  REST,
  unproject,
  eyeAngle,
  turnAt,
  turnRound,
  viewFor,
  type V3,
} from '../shared/avatar/rig.ts';
import { itemFileMeta, withDefaults } from '../shared/itemfiles.ts';
import { VIEWS } from '../shared/items.ts';

const near = (a: number, b: number, eps = 0.6) => Math.abs(a - b) <= eps;

test('rig: idle without breathing is the rest pose; every clip has a body at any time', () => {
  assert.deepEqual(bodyAt({ clip: 'idle', breathe: false }), REST);
  for (const clip of CLIPS)
    for (const t of [0, 0.3, 1.7, 12, -90, 200]) {
      const b = bodyAt({ clip, t });
      const all = [b.head, b.torso, ...Object.values(b.arms), ...Object.values(b.legs)].flatMap(
        (x) => (Array.isArray(x) ? [x] : Object.values(x).filter(Array.isArray)),
      ) as number[][];
      for (const p of all) assert.ok(p.every(Number.isFinite), `${clip} @ ${t}`);
    }
});

test('rig: projections of the four views, and back again', () => {
  const p: V3 = [20, 50, 6];
  assert.deepEqual(project('front', p).p, [20, 50]);
  assert.deepEqual(project('back', p).p, [36, 50]);
  assert.deepEqual(project('side', p).p, [34, 50]);
  // nearer to the viewer = bigger depth: the front sees +z, the back −z
  assert.ok(project('front', p).d > project('front', [20, 50, 0]).d);
  assert.ok(project('back', p).d < project('back', [20, 50, 0]).d);
  for (const view of VIEWS) {
    const q = unproject(view, project(view, p).p, p);
    assert.deepEqual(q, p, view);
  }
});

test('rig: the arm reaches a target in reach exactly, and towards one out of reach', () => {
  for (const view of ['front', 'side', 'back'] as const) {
    const arm = REST.arms.R;
    const s = project(view, arm.shoulder).p;
    const target: [number, number] = [s[0] + 6, s[1] + 10];
    const a = reach(view, arm, target, 'R');
    const h = project(view, a.hand).p;
    assert.ok(near(h[0], target[0]) && near(h[1], target[1]), `${view}: hand at the target`);
    // the bones keep their lengths
    const e = project(view, a.elbow).p;
    assert.ok(near(Math.hypot(e[0] - s[0], e[1] - s[1]), 9, 0.8), `${view}: upper arm`);
    const far = reach(view, arm, [s[0], s[1] + 100], 'R');
    const fh = project(view, far.hand).p;
    assert.ok(fh[1] > s[1] + 15 && fh[1] < s[1] + 21, `${view}: stretched towards it`);
  }
});

test('rig: the view of a figure by angle, with hysteresis at the borders', () => {
  const deg = (d: number) => (d * Math.PI) / 180;
  assert.deepEqual(viewFor(0), { view: 'front', mirror: false });
  assert.deepEqual(viewFor(deg(90)), { view: 'side', mirror: false });
  assert.deepEqual(viewFor(deg(-90)), { view: 'side', mirror: true });
  assert.deepEqual(viewFor(deg(180)), { view: 'back', mirror: false });
  const front = { view: 'front' as const, mirror: false };
  assert.deepEqual(viewFor(deg(50), front), front, 'just past the border: stays');
  assert.equal(viewFor(deg(60), front).view, 'side', 'clearly past: turns');
});

test('rig: the angle to the eye is measured in the seat, also upside down (kart in a loop)', () => {
  const v = (x: number, y: number, z: number) => ({ x, y, z });
  const same = (a: number, b: number, what: string) =>
    assert.ok(
      Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9,
      `${what}: ${a} ≠ ${b}`,
    );
  // upright: facing `yaw`, the camera at the compass angle `at`
  for (const yaw of [0, 0.7, 2.5, -2])
    for (const at of [0, 1.2, 3, -1.5])
      same(
        eyeAngle(v(Math.cos(yaw), 0, Math.sin(yaw)), v(0, 1, 0), v(Math.cos(at), 3, Math.sin(at))),
        at - yaw,
        `yaw ${yaw}, eye ${at}`,
      );
  // through a loop in the x-y plane the camera behind stays behind, the one on the right on the right
  for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
    const fwd = v(Math.cos(a), Math.sin(a), 0);
    const up = v(-Math.sin(a), Math.cos(a), 0);
    const behind = v(-5 * fwd.x + 2 * up.x, -5 * fwd.y + 2 * up.y, 0);
    assert.equal(viewFor(eyeAngle(fwd, up, behind)).view, 'back', `behind at ${a}`);
    same(eyeAngle(fwd, up, v(0, 0, 4)), Math.PI / 2, `right at ${a}`);
  }
});

test('rig: sitting at a wheel, the hands go up and down with it', () => {
  const y = (t: number) => {
    const { arms } = bodyAt({ clip: 'sit', t });
    return { R: arms.R.hand[1], L: arms.L.hand[1] };
  };
  assert.equal(y(0).R, y(0).L, 'straight on: both at the same height');
  // (y + = down) turning left: the right hand up, the left one down – and the other way round
  assert.ok(y(1).R < y(0).R && y(1).L > y(0).L);
  assert.ok(y(-1).R > y(0).R && y(-1).L < y(0).L);
  assert.deepEqual(y(5), y(1), 'no further than the stop');
  // the legs point forward
  const { legs } = bodyAt({ clip: 'sit' });
  assert.ok(legs.R.foot[2] > REST.legs.R.foot[2] + 10);
});

test('rig: turning round to the camera goes over one shoulder and back', () => {
  // seen from behind (rel = π), also when the sign of the angle flips on the way
  for (const side of [1, -1] as const)
    for (const rel of [Math.PI - 0.05, -Math.PI + 0.05]) {
      assert.deepEqual(turnRound(rel, 0, side), { rel, width: 1 }, 'not turning: as it was');
      let last = Infinity;
      for (let look = 0.1; look < 1; look += 0.1) {
        const { rel: a, width } = turnRound(rel, look, side);
        assert.equal(Math.sign(a), side, 'always over the same shoulder');
        assert.ok(Math.abs(a) < last, 'further round with every step');
        assert.ok(width >= 0.69 && width <= 1);
        last = Math.abs(a);
      }
      const end = turnRound(rel, 1, side);
      assert.ok(near(end.rel, 0, 1e-9) && near(end.width, 1, 1e-9), 'looks into the camera');
    }
  // round, hold, back
  assert.equal(turnAt(0, 2), 0);
  assert.equal(turnAt(1, 2), 1);
  assert.equal(turnAt(2, 2), 0);
  assert.ok(near(turnAt(0.15, 2), 0.5, 1e-9) && near(turnAt(1.85, 2), 0.5, 1e-9));
  assert.equal(turnAt(5, 2), 0, 'over is over');
});

test('item format 1 is translated to format 2', () => {
  const hatMeta = itemFileMeta({ name: 'Hut', sink: 3, back: false }, 'hat', 'de').meta;
  assert.deepEqual(hatMeta.anchors.offset, [0, 3]);
  assert.equal(hatMeta.hidden?.back, true);
  const boot = itemFileMeta({ name: 'Stiefel', dx: 2 }, 'boots', 'de').meta.anchors;
  assert.deepEqual(boot.pivot, [-2, null]);
  const outfit = itemFileMeta(
    { name: 'Hemd', arms: '#ff0000', legs: '#00ff00', noArms: true },
    'outfit',
    'de',
  ).meta.anchors;
  assert.equal(outfit.limb?.sleeve, '#ff0000');
  assert.equal(outfit.limb?.legs, '#00ff00');
  assert.equal(outfit.hidesArms, true);
  const beer = itemFileMeta(
    { name: 'Bier', arm: { place: 'gadget', grip: [3, 12], hold: 'high', over: true } },
    'arms',
    'de',
  ).meta.anchors;
  assert.equal(beer.attach, 'grip');
  assert.deepEqual(beer.pivot, [3, 12]);
  assert.equal(beer.rest, 'high');
  assert.equal(beer.depth, 'front');
  // format 2 stays as it is, slot defaults fill the gaps
  const v2 = itemFileMeta({ version: 2, name: 'Hut', offset: [1, 5] }, 'hat', 'de').meta.anchors;
  assert.deepEqual(v2.offset, [1, 5]);
  assert.equal(withDefaults('hat', v2).attach, 'head');
  assert.deepEqual(withDefaults('pants', {}).offset, [0, 20]);
});

test('item settings: who it is made for, and skirts', () => {
  const ok = itemFileMeta({ version: 2, gender: 'female', skirt: 18, wrap: 6 }, 'outfit', 'de');
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.meta.gender, 'female');
  assert.deepEqual(ok.meta.anchors, { skirt: 18, wrap: 6 });
  const bad = itemFileMeta({ version: 2, gender: 'both', skirt: 40 }, 'pants', 'de');
  assert.deepEqual(bad.meta, { anchors: {} });
  assert.equal(bad.problems.length, 2);
});

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean) as string[];
const chromium = CANDIDATES.find((p) => fs.existsSync(p));

test(
  'the painted avatars match their golden hashes',
  { skip: chromium ? false : 'no Chromium found (set CHROMIUM_PATH)', timeout: 240_000 },
  async () => {
    const { renderGoldens, builtinItems, pixelHash, MANIFEST } =
      await import('../scripts/avatar-goldens.ts');
    const { goldenCases } = await import('./avatar-cases.ts');
    const want = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as Record<string, string>;
    const shots = await renderGoldens(goldenCases(builtinItems()));
    const differ: string[] = [];
    for (const [f, png] of shots) if (want[f] !== (await pixelHash(png))) differ.push(f);
    assert.equal(shots.size, Object.keys(want).length, 'as many pictures as hashes');
    assert.deepEqual(differ.slice(0, 20), [], `${differ.length} pictures changed`);
  },
);

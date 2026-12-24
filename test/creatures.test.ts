// The creatures' common time (shared/models/packs/creatures.ts): what a game relies on when it bakes
// a sprite sheet or stops an animal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundsOf, poseAt, stillOf, type Model, type PartPose } from '../shared/models/index.ts';
import {
  cow,
  jellyfish,
  loopOf,
  PACK,
  SLOW_PERIOD,
  WALK_PERIOD,
} from '../shared/models/packs/creatures.ts';

/** where all parts of a creature are; turns count modulo a whole one */
const poses = (m: Model, t: number) =>
  (m.parts ?? []).map((p) => {
    const q = { ...poseAt([p.motion].flat(), t) } as PartPose;
    return [
      ...[q.x, q.y, q.z, q.scale, q.visible ? 1 : 0],
      ...[q.rx, q.ry, q.rz].flatMap((a) => [Math.sin(a), Math.cos(a)]),
    ];
  });

test('creatures: every one moves, and its loop closes after loopOf seconds', () => {
  assert.equal(loopOf(cow), WALK_PERIOD);
  assert.equal(loopOf(jellyfish), SLOW_PERIOD);
  for (const m of PACK.models) {
    assert.ok(m.parts?.length, `${m.id} does not move`);
    const loop = loopOf(m);
    for (const t of [0, 0.13, 0.5]) {
      const [a, b] = [poses(m, t).flat(), poses(m, t + loop).flat()];
      a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${m.id}: jumps at ${t} s`));
    }
  }
});

test('creatures: no sprite sheet of one loop catches a closed eye, but in 3D they blink', () => {
  const shut = (m: Model) =>
    (m.parts ?? []).filter((p) =>
      [p.motion].flat().some((q) => q.kind === 'blink' && q.period > SLOW_PERIOD),
    );
  assert.ok(shut(cow).length);
  for (const m of PACK.models)
    for (const p of shut(m)) {
      const seen = (t: number) => poseAt([p.motion].flat(), t).visible;
      for (let t = 0; t < loopOf(m); t += 0.01) assert.ok(!seen(t), `${m.id}: shut at ${t} s`);
      const all = Array.from({ length: 400 }, (_, i) => seen((i / 100) * WALK_PERIOD));
      assert.ok(all.includes(true), `${m.id}: never blinks`);
    }
});

test('creatures: what walks neither sinks into the ground nor leaves it for good', () => {
  // wings and fins may beat below the belly, and the parrot's tail hangs below its perch
  const up = (m: Model) => m.id === 'parrot' || m.tags.some((g) => g === 'flies' || g === 'swims');
  for (const m of PACK.models.filter((q) => !up(q))) {
    const low = Array.from({ length: 8 }, (_, i) => {
      const { solid, glow } = stillOf(m, {}, (i / 8) * loopOf(m));
      return boundsOf(solid, glow).min[1];
    });
    assert.ok(Math.min(...low) > -0.15, `${m.id}: ${Math.min(...low)} m`);
    assert.ok(Math.min(...low) < 0.3, `${m.id}: ${Math.min(...low)} m`);
  }
});

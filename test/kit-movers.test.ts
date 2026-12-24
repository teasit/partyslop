// The kit's moving level parts (shared/kit/movers.ts): the same place as the models are drawn at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh } from '../shared/models/mesh.ts';
import { addMesh, poseAt, type Motion } from '../shared/models/model.ts';
import type { V3 } from '../shared/models/sculpt.ts';
import { rng } from '../shared/rng.ts';
import { lobAt } from '../shared/kit/projectiles.ts';
import {
  Portals,
  awayFrom,
  beltPush,
  carried,
  launch,
  moverAt,
  onMover,
  pointOn,
  struck,
  type Mover,
} from '../shared/kit/movers.ts';

const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/** A mesh of one point, to ask the models' own code where it lands. */
function drawn(m: Mover, local: V3, t: number): V3 {
  const one = new Mesh();
  one.pos.push(...local);
  one.nor.push(0, 1, 0);
  one.col.push(1, 1, 1, 1);
  one.uv.push(0, 0);
  one.idx.push(0);
  // the part in its model, then the model in the scene
  const model = new Mesh();
  addMesh(model, one, poseAt([m.motion].flat(), t));
  const scene = new Mesh();
  addMesh(scene, model, { x: m.x, y: m.z ?? 0, z: m.y, ry: m.turn ?? 0 });
  return [scene.pos[0], scene.pos[1], scene.pos[2]];
}

test('movers: a point is where the model is drawn, for every motion, turned or not', () => {
  const motions: (Motion | Motion[])[] = [
    { kind: 'spin', speed: 2 },
    { kind: 'spin', axis: 'x', speed: 1.3 },
    { kind: 'sway', angle: 1.1, period: 2.5 },
    { kind: 'sway', axis: 'x', angle: 0.8, period: 2, phase: 0.2 },
    { kind: 'bob', height: 0.7, period: 3 },
    { kind: 'slide', to: [3, 1, -2], period: 4 },
    { kind: 'pulse', amount: 0.3, period: 1 },
    [
      { kind: 'slide', to: [3, 0, 0], period: 4 },
      { kind: 'spin', speed: 1 },
    ],
  ];
  const r = rng(1);
  for (const motion of motions)
    for (let k = 0; k < 30; k++) {
      const m: Mover = { x: r() * 9, y: r() * 9, z: r() * 3, turn: r() * 6, motion };
      const local: V3 = [r() * 4 - 2, r() * 4 - 2, r() * 4 - 2];
      const t = r() * 20;
      const p = pointOn(m, local, t);
      const [x, up, z] = drawn(m, local, t);
      near(p.x, x);
      near(p.y, z);
      near(p.z, up);
    }
});

test('movers: a platform takes along whoever stands on it, and brings them back', () => {
  const lift: Mover = {
    x: 4,
    y: 7,
    turn: 0.4,
    motion: [
      { kind: 'slide', to: [6, 0, 0], period: 5 },
      { kind: 'spin', speed: 0.5 },
    ],
  };
  const top = { w: 2, d: 2 };
  let me = { x: 4.5, y: 7.2 };
  assert.ok(onMover(lift, top, me, 0));
  for (let k = 0; k < 300; k++) {
    me = carried(lift, me, k / 30, (k + 1) / 30);
    assert.ok(onMover(lift, top, me, (k + 1) / 30));
  }
  // 10 s: two periods of the slide, 5 rad of the spin
  const p = moverAt(lift, 10);
  near(p.x, 4, 1e-6);
  near(Math.hypot(me.x - 4, me.y - 7), Math.hypot(0.5, 0.2));
  assert.equal(onMover(lift, top, { x: 7, y: 7 }, 0), false);
});

test('movers: a blinking platform carries nobody while it is gone', () => {
  const m: Mover = { x: 0, y: 0, motion: { kind: 'blink', period: 2, on: 0.5 } };
  assert.equal(onMover(m, { r: 1 }, { x: 0.5, y: 0 }, 0.5), true);
  assert.equal(onMover(m, { r: 1 }, { x: 0.5, y: 0 }, 1.5), false);
});

test('movers: a hammer hits at the bottom, throws along its swing, misses beside it', () => {
  const hammer: Mover = { x: 9, y: 5, z: 4, motion: { kind: 'sway', angle: 1.2, period: 2.4 } };
  const head = { a: [0, -3.4, 0] as V3, r: 0.6 };
  const body = { x: 9, y: 5, r: 0.3 };
  // at t = 0 it goes through the middle, towards + x
  const v = struck(hammer, head, -0.05, 0.05, body)!;
  assert.ok(v[0] > 5 && Math.abs(v[1]) < 0.1, `${v}`);
  // half a period later it comes back
  assert.ok(struck(hammer, head, 1.15, 1.25, body)![0] < -5);
  // at the turning point it is far away
  assert.equal(struck(hammer, head, 0.55, 0.65, body), null);
  assert.equal(struck(hammer, head, -0.05, 0.05, { ...body, y: 6.5 }), null);
  // in one long step it is not jumped over
  assert.ok(struck(hammer, head, 0.7, 1.7, body));
});

test('movers: a turning bar sweeps the floor, one can jump over it', () => {
  const bar: Mover = { x: 0, y: 0, z: 0.4, motion: { kind: 'spin', speed: 1.5 } };
  const hard = { a: [0, 0, 0] as V3, b: [4, 0, 0] as V3, r: 0.2 };
  const body = { x: 0, y: 3, r: 0.3 };
  let hits = 0;
  let over = 0;
  const dt = 1 / 30;
  for (let t = 0; t < (Math.PI * 2) / 1.5; t += dt) {
    if (struck(bar, hard, t, t + dt, body)) hits++;
    if (struck(bar, hard, t, t + dt, { ...body, z: 0.8 })) over++;
  }
  assert.ok(hits > 0 && hits < 12, `${hits}`);
  assert.equal(over, 0);
  const v = struck(bar, hard, 0, 5, body)!;
  near(Math.hypot(...v), 1.5 * 3, 0.5);
});

test('movers: belts add up', () => {
  const belts = [
    { area: { kind: 'box', x0: 0, y0: 0, x1: 4, y1: 4 }, angle: 0, speed: 2 },
    { area: { kind: 'circle', x: 0, y: 0, r: 2 }, angle: Math.PI / 2, speed: 1 },
  ] as const;
  const [x, y] = beltPush(belts, { x: 1, y: 1 });
  near(x, 2);
  near(y, 1);
  assert.deepEqual(beltPush(belts, { x: 9, y: 9 }), [0, 0]);
});

test('movers: a launch pad throws to its goal', () => {
  const pads = [{ x: 2, y: 2, r: 0.5, to: { x: 9, y: 3 }, h: 3, ms: 900 }];
  assert.equal(launch(pads, { x: 3, y: 2 }, 0), null);
  const l = launch(pads, { x: 2.2, y: 2 }, 100)!;
  assert.deepEqual(lobAt(l, 1000), { x: 9, y: 3, z: 0, landed: true });
  near(lobAt(l, 550).z, 3);
});

test('movers: portals – there, not back at once, back after a step aside', () => {
  const p = new Portals([
    [
      { x: 1, y: 1, r: 0.5, angle: 0 },
      { x: 9, y: 5, r: 0.5, angle: Math.PI / 2 },
    ],
  ]);
  assert.equal(p.through('a', { x: 3, y: 3 }), null);
  // walks to the left into a door that looks to the right; comes out of one that looks down
  const out = p.through('a', { x: 1.2, y: 1 }, Math.PI)!;
  assert.deepEqual([out.x, out.y], [9, 5]);
  near(out.heading, Math.PI / 2);
  assert.equal(p.through('a', { x: 9.1, y: 5 }), null, 'still stands in it');
  assert.equal(p.through('b', { x: 9.1, y: 5 })!.x, 1, 'somebody else may');
  assert.equal(p.through('a', { x: 9, y: 6 }), null);
  assert.equal(p.through('a', { x: 9, y: 5 })!.x, 1);
  assert.deepEqual(awayFrom({ x: 0, y: 0, motion: [] }, { x: 0, y: 2 }, 0), [0, 1]);
});

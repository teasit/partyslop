// The generic game pad (shared/controller.ts): pad messages, the tilt maths, the filter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPad,
  packPad,
  padChanged,
  leanOf,
  tiltPitch,
  wrapDeg,
  OneEuro,
  TILT_MAX,
} from '../shared/controller.ts';

test('controller: pad messages are clamped, rounded and compared', () => {
  assert.equal(cleanPad(null), null);
  assert.equal(cleanPad('x'), null);
  assert.deepEqual(cleanPad({ x: 'a', y: undefined, p: 'z', b: -3 }), { x: 0, y: 0, p: 0, b: 0 });
  // a stick longer than 1 is shortened, the tilt clamped
  const p = cleanPad({ x: 1, y: 1, p: 500, b: 1 })!;
  assert.ok(Math.abs(Math.hypot(p.x, p.y) - 1) < 1e-9);
  assert.equal(p.p, TILT_MAX);
  assert.equal(p.b, 1);
  assert.deepEqual(packPad({ x: 0.12345, y: -0.5555, p: 10.3, b: 2 }), {
    x: 0.12,
    y: -0.56,
    p: 10.5,
    b: 2,
  });
  const a = { x: 0, y: 0, p: 0, b: 0 };
  assert.ok(!padChanged(a, { ...a, x: 0.02, p: 0.5 }), 'jitter is not worth a message');
  assert.ok(padChanged(a, { ...a, x: 0.1 }));
  assert.ok(padChanged(a, { ...a, p: 2 }));
  assert.ok(padChanged(a, { ...a, b: 1 }));
  // the One Euro filter: a trembling hand is smoothed hard, a real turn comes through fast
  const f = new OneEuro({ minCutoff: 0.35, beta: 0.025, dCutoff: 1.2, angle: true });
  let out = 0;
  for (let i = 0; i < 120; i++) out = f.filter(30 + (i % 2 ? 0.6 : -0.6), i * 16);
  assert.ok(Math.abs(out - 30) < 0.15, `tremble of ±0.6° left ${out - 30}`);
  for (let i = 120; i < 150; i++) out = f.filter(60, i * 16);
  assert.ok(out > 55, `half a second after a 30° turn: ${out}`);
  // angles wrap around ±180 without a jump through 0
  const w = new OneEuro({ minCutoff: 1, angle: true });
  w.filter(179, 0);
  const across = w.filter(-179, 16);
  assert.ok(Math.abs(Math.abs(across) - 179.5) < 1.5, `across ±180: ${across}`);
  // the heading (3D games): wrapped, rounded to half degrees, compared across ±180
  assert.equal(cleanPad({ x: 0, y: 0, p: 0, b: 0, h: 370 })!.h, 10);
  assert.equal(cleanPad({ x: 0, y: 0, p: 0, b: 0, h: 'north' })!.h, undefined);
  assert.equal(packPad({ ...a, h: 12.34 }).h, 12.5);
  assert.ok(!('h' in packPad(a)), 'no heading, none on the wire');
  assert.ok(!padChanged({ ...a, h: 179.9 }, { ...a, h: -179.9 }), 'across ±180 is close');
  assert.ok(padChanged({ ...a, h: 10 }, { ...a, h: 12 }));
  assert.ok(padChanged(a, { ...a, h: 0 }), 'a heading appears');
});

test('controller: the lean of the phone from gravity, in portrait and landscape', () => {
  const g = 9.81;
  // portrait, upright (gravity along +y), lying flat (along +z)
  assert.ok(Math.abs(leanOf(0, g, 0, 0)) < 1e-9);
  assert.ok(Math.abs(leanOf(0, 0, g, 0) - 90) < 1e-9);
  // landscape (turned left: the right edge of the phone points up)
  assert.ok(Math.abs(leanOf(g, 0, 0, 90)) < 1e-9);
  assert.ok(Math.abs(leanOf(-g, 0, 0, 270)) < 1e-9);
  // leaning back by 30° in landscape
  const r = (30 * Math.PI) / 180;
  assert.ok(Math.abs(leanOf(g * Math.cos(r), 0, g * Math.sin(r), 90) - 30) < 1e-9);
});

test('controller: the pitch is relative to the neutral lean, also with flipped gravity (old iOS)', () => {
  // held at 40°, leaning the top away by 15° → the camera points 15° down
  assert.equal(tiltPitch(55, 40), -15);
  assert.equal(tiltPitch(25, 40), 15);
  assert.equal(tiltPitch(130, 40), -TILT_MAX);
  // the same movement with the sign of gravity flipped: the lean is off by 180°, the pitch is not
  const g = 9.81;
  const lean = (deg: number, s: number) =>
    leanOf(0, s * g * Math.cos((deg * Math.PI) / 180), s * g * Math.sin((deg * Math.PI) / 180), 0);
  for (const s of [1, -1]) {
    const p = tiltPitch(lean(20, s), lean(40, s));
    assert.ok(Math.abs(p - 20) < 1e-9, `sign ${s}: ${p}`);
  }
  assert.equal(wrapDeg(190), -170);
  assert.equal(wrapDeg(-190), 170);
});

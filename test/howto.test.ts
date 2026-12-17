// 📱 How-to animations: the timeline of the phone, the hands and the captions
// (client/js/common/howto/script.ts – the 3D picture of it is checked in the browser previews).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  duration,
  howto,
  padHowto,
  PAD,
  poseAt,
  sideways,
  START,
  strokes,
  type Pose,
  type Script,
} from '../client/js/common/howto/script.ts';

const numbers = (p: Pose) => [
  p.x,
  p.y,
  p.z,
  p.turn,
  p.tilt,
  p.pitch,
  p.yaw,
  p.grip,
  p.left.x,
  p.left.y,
  p.left.press,
  p.right.x,
  p.right.y,
  p.right.press,
];

/**
 * The biggest change of any pose value in 1/600 s, over two loops: a quick movement changes little
 * in so short a time, a jump all of it.
 */
function biggestJump(s: Script) {
  const dt = 1 / 600;
  let max = 0;
  let prev = numbers(poseAt(s, 0).pose);
  for (let t = dt; t < duration(s) * 2.5; t += dt) {
    const cur = numbers(poseAt(s, t).pose);
    // tilt and pitch are degrees: count them in tens
    cur.forEach((v, i) => {
      const scale = i === 4 || i === 5 ? 10 : 1;
      max = Math.max(max, Math.abs(v - prev[i]) / scale);
    });
    prev = cur;
  }
  return max;
}

const snake = () =>
  padHowto({ right: 'button', steer: 'snake.howto.steer', press: 'snake.howto.boost' });

test('howto: starts upright without hands, turns sideways, then the hands take it', () => {
  const s = howto({}, [sideways('a', 'b')]);
  const first = poseAt(s, 0);
  assert.equal(first.pose.turn, 0);
  assert.equal(first.pose.grip, 0);
  assert.equal(first.say, 'a');
  const end = poseAt(s, duration(s) - 0.001).pose;
  assert.ok(end.turn > 0.999 && end.grip > 0.999);
  // the hands only come once it is sideways
  const turned = s.steps[0].dur + s.steps[1].dur;
  assert.equal(poseAt(s, turned - 0.01).pose.grip, 0);
  assert.equal(poseAt(s, turned + 0.1).say, 'b');
});

test('howto: a caption stays until a step brings another one', () => {
  const s = howto({}, [
    { dur: 1, say: 'one' },
    { dur: 1, to: { tilt: 10 } },
    { dur: 1, say: 'two' },
  ]);
  assert.deepEqual(
    [0.5, 1.5, 2.5].map((t) => poseAt(s, t).say),
    ['one', 'one', 'two'],
  );
});

test('howto: after the end it goes on from the loop step, for ever', () => {
  const s = snake();
  const total = duration(s);
  const from = s.steps.slice(0, s.loop).reduce((sum, st) => sum + st.dur, 0);
  const same = (a: number, b: number) => {
    const pa = poseAt(s, a);
    const pb = poseAt(s, b);
    assert.equal(pa.step, pb.step);
    assert.equal(pa.say, pb.say);
    numbers(pa.pose).forEach((v, i) => assert.ok(Math.abs(v - numbers(pb.pose)[i]) < 1e-6));
  };
  for (const x of [0.1, 1.3, 4.2]) {
    same(total + x, from + x);
    same(total + (total - from) * 3 + x, from + x);
  }
  // the intro part never comes back: the phone stays sideways and held
  for (let t = total; t < total * 3; t += 0.25) {
    const p = poseAt(s, t).pose;
    assert.ok(p.turn > 0.999 && p.grip > 0.999, `t=${t}`);
  }
});

test('howto: no jumps – also not where it loops', () => {
  for (const s of [snake(), padHowto({ right: 'stick', steer: 'x', press: 'y' })]) {
    const jump = biggestJump(s);
    assert.ok(jump < 0.03, String(jump));
  }
});

test('padHowto: the left thumb circles on the stick, then the right one presses the button', () => {
  const s = snake();
  assert.deepEqual(s.screen.sticks, [PAD.stick]);
  assert.equal(s.screen.buttons?.length, 1);
  const says = [...new Set(s.steps.map((st) => st.say).filter(Boolean))];
  assert.deepEqual(says, [
    'common.howto.sideways',
    'common.howto.grip',
    'snake.howto.steer',
    'snake.howto.boost',
    'common.howto.both',
  ]);
  const during = (say: string) => {
    const i = s.steps.findIndex((st) => st.say === say);
    const t0 = s.steps.slice(0, i).reduce((sum, st) => sum + st.dur, 0);
    const span = s.steps[i].dur + s.steps[i + 1].dur;
    return Array.from({ length: 40 }, (_, k) => poseAt(s, t0 + (span * k) / 40).pose);
  };
  // steering: the left thumb is down on the stick and goes round it
  const steer = during('snake.howto.steer').slice(10);
  const xs = steer.map((p) => p.left.x);
  const ys = steer.map((p) => p.left.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.1);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.2);
  assert.ok(steer.every((p) => p.left.press === 1));
  assert.ok(steer.every((p) => Math.hypot(p.left.x - PAD.stick.x, p.left.y - PAD.stick.y) < 0.4));
  // pressing: the right thumb goes down and up again on the button
  const press = during('snake.howto.boost').slice(10);
  assert.ok(press.some((p) => p.right.press > 0.95));
  assert.ok(press.some((p) => p.right.press < 0.25));
  assert.ok(
    press.every((p) => Math.hypot(p.right.x - PAD.button.x, p.right.y - PAD.button.y) < 0.1),
  );
});

test('padHowto: two sticks and a second button', () => {
  assert.equal(padHowto({ right: 'stick', steer: 'a', press: 'b' }).screen.sticks?.length, 2);
  assert.equal(
    padHowto({ right: 'button', steer: 'a', press: 'b', second: true }).screen.buttons?.length,
    2,
  );
});

test('strokes: the phone reaches forward and is pulled back, n times, ending where it started', () => {
  const s = howto({}, [{ dur: 3, moves: [strokes(3, 1)] }], { start: { turn: 1, grip: 1 } });
  const zs = Array.from({ length: 301 }, (_, i) => poseAt(s, (i / 300) * 3 - 1e-9).pose.z);
  assert.ok(Math.min(...zs) < -0.9);
  assert.ok(Math.max(...zs) <= 1e-9);
  // three times forward: count where it turns from going forward to coming back
  let turns = 0;
  for (let i = 2; i < zs.length; i++) if (zs[i - 1] < zs[i - 2] && zs[i] > zs[i - 1]) turns++;
  assert.equal(turns, 3);
  assert.ok(Math.abs(zs[0]) < 1e-6 && Math.abs(zs[zs.length - 1]) < 0.05);
  assert.equal(START.z, 0);
});

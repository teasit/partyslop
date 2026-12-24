// The host screen in a hidden frame (client/js/host/rest.ts): fewer frames, no drawing to the canvas.
import assert from 'node:assert/strict';
import test from 'node:test';
import { REST_FPS, restFrames, restWebGL } from '../client/js/host/rest.ts';

/** A window whose frames and timers run by hand. */
function fakeWindow() {
  const frames = new Map<number, (t: number) => void>();
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let n = 0;
  const errors: unknown[] = [];
  const win = {
    requestAnimationFrame: (cb: (t: number) => void) => (frames.set(++n, cb), n),
    cancelAnimationFrame: (id: number) => void frames.delete(id),
    setTimeout: (fn: () => void, ms: number) => (timers.set(++n, { fn, ms }), n),
    clearTimeout: (id: number) => void timers.delete(id),
    performance: { now: () => 42 },
    reportError: (e: unknown) => void errors.push(e),
  };
  const runAll = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const f of due) f(16);
    const late = [...timers.values()];
    timers.clear();
    for (const x of late) x.fn();
  };
  return { win, frames, timers, errors, runAll };
}

test('a hidden host screen gets its frames from a slow timer, a shown one from the browser', () => {
  const { win, frames, timers, runAll } = fakeWindow();
  let hidden = false;
  const changed = restFrames(win as never, () => hidden);
  const seen: number[] = [];
  const loop = (t: number) => {
    seen.push(t);
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);
  runAll();
  assert.deepEqual(seen, [16]);
  assert.equal(frames.size, 1);
  // hidden between two frames: the one that waits comes from the timer
  hidden = true;
  changed();
  assert.equal(frames.size, 0);
  assert.deepEqual(
    [...timers.values()].map((x) => x.ms),
    [1000 / REST_FPS],
  );
  runAll();
  assert.deepEqual(seen, [16, 42]);
  // shown again
  hidden = false;
  changed();
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 1);
  runAll();
  assert.deepEqual(seen, [16, 42, 16]);
});

test('frames can be cancelled, also by another one of the same frame; an error stops nobody', () => {
  const { win, errors, runAll } = fakeWindow();
  restFrames(win as never, () => true);
  const seen: string[] = [];
  const a = win.requestAnimationFrame(() => seen.push('a'));
  win.requestAnimationFrame(() => {
    seen.push('b');
    win.cancelAnimationFrame(c);
    throw new Error('b');
  });
  const c = win.requestAnimationFrame(() => seen.push('c'));
  win.requestAnimationFrame(() => seen.push('d'));
  win.cancelAnimationFrame(a);
  runAll();
  assert.deepEqual(seen, ['b', 'd']);
  assert.equal(errors.length, 1);
});

test('hidden, WebGL draws into textures but not onto the canvas', () => {
  const calls: string[] = [];
  class GL {
    bindFramebuffer(_target: number, _fb: object | null) {}
    drawElements(what: string) {
      calls.push(what);
    }
    clear(what: string) {
      calls.push(`clear ${what}`);
    }
  }
  let hidden = false;
  restWebGL(GL.prototype, () => hidden);
  const FRAMEBUFFER = 0x8d40;
  const READ_FRAMEBUFFER = 0x8ca8;
  const gl = new GL();
  gl.drawElements('shown');
  hidden = true;
  gl.clear('canvas');
  gl.drawElements('canvas');
  gl.bindFramebuffer(FRAMEBUFFER, {});
  gl.bindFramebuffer(READ_FRAMEBUFFER, null);
  gl.drawElements('texture');
  new GL().drawElements('another canvas');
  gl.bindFramebuffer(FRAMEBUFFER, null);
  gl.drawElements('canvas');
  hidden = false;
  gl.drawElements('shown again');
  assert.deepEqual(calls, ['shown', 'texture', 'shown again']);
});

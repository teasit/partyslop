// 👆 A tap that also counts while another finger is on the screen (client/js/common/tap.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onTap } from '../client/js/common/tap.ts';

/** a button of 40 × 40 at (100, 100) */
function button(disabled = false) {
  const el = Object.assign(new EventTarget(), {
    disabled,
    getBoundingClientRect: () => ({ left: 100, top: 100, right: 140, bottom: 140 }),
  });
  return el as unknown as HTMLElement;
}
const pointer = (
  type: string,
  id: number,
  x: number,
  y: number,
  o: { primary?: boolean; kind?: string } = {},
) =>
  Object.assign(new Event(type), {
    pointerId: id,
    clientX: x,
    clientY: y,
    isPrimary: o.primary ?? false,
    pointerType: o.kind ?? 'touch',
  });

test('tap: a click is a tap', () => {
  const el = button();
  let taps = 0;
  const off = onTap(el, () => taps++);
  el.dispatchEvent(new Event('click'));
  assert.equal(taps, 1);
  off();
  el.dispatchEvent(new Event('click'));
  assert.equal(taps, 1, 'taken off');
});

test('tap: the first finger and a mouse tap with their click, never twice', () => {
  const el = button();
  let taps = 0;
  onTap(el, () => taps++);
  for (const kind of ['touch', 'mouse']) {
    el.dispatchEvent(pointer('pointerdown', 1, 120, 120, { primary: true, kind }));
    el.dispatchEvent(pointer('pointerup', 1, 120, 120, { primary: true, kind }));
  }
  assert.equal(taps, 0, 'their pointers alone are nothing');
  el.dispatchEvent(new Event('click'));
  assert.equal(taps, 1);
});

test('tap: a second finger taps without a click – the first one holds the stick', () => {
  const el = button();
  let taps = 0;
  onTap(el, () => taps++);
  el.dispatchEvent(pointer('pointerdown', 2, 120, 120));
  el.dispatchEvent(pointer('pointerup', 2, 123, 118));
  assert.equal(taps, 1);
  // a finger that only came up here did not go down here
  el.dispatchEvent(pointer('pointerup', 3, 120, 120));
  assert.equal(taps, 1);
});

test('tap: a swipe, a finger that left the button and a cancelled one are no taps', () => {
  const el = button();
  let taps = 0;
  onTap(el, () => taps++);
  el.dispatchEvent(pointer('pointerdown', 2, 105, 120));
  el.dispatchEvent(pointer('pointerup', 2, 135, 120));
  assert.equal(taps, 0, 'moved along the strip');
  el.dispatchEvent(pointer('pointerdown', 2, 138, 120));
  el.dispatchEvent(pointer('pointerup', 2, 145, 120));
  assert.equal(taps, 0, 'came up beside the button');
  el.dispatchEvent(pointer('pointerdown', 2, 120, 120));
  el.dispatchEvent(pointer('pointercancel', 2, 120, 120));
  el.dispatchEvent(pointer('pointerup', 2, 120, 120));
  assert.equal(taps, 0, 'the browser took it for scrolling');
});

test('tap: a disabled button stays dead for every finger', () => {
  const el = button(true);
  let taps = 0;
  onTap(el, () => taps++);
  el.dispatchEvent(pointer('pointerdown', 2, 120, 120));
  el.dispatchEvent(pointer('pointerup', 2, 120, 120));
  assert.equal(taps, 0);
});

// ⌨️ The one key map of the PC layout (client/js/ui/keys.ts): Enter/Space, 1–9, arrows/WASD, Esc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyAction, type KeyMap } from '../client/js/ui/keys.ts';

/** A key press as the browser gives it (only what keyAction reads). */
function press(key: string, more: Partial<KeyboardEvent> & { tag?: string } = {}): KeyboardEvent {
  const { tag = 'BODY', ...rest } = more;
  const target = { tagName: tag, isContentEditable: false, closest: () => null };
  return {
    key,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target,
    ...rest,
  } as never;
}

function recorder() {
  const log: string[] = [];
  const map: KeyMap = {
    main: () => log.push('main'),
    choice: (i) => log.push(`choice ${i}`),
    move: (dx, dy) => log.push(`move ${dx},${dy}`),
    back: () => log.push('back'),
    more: { backspace: () => log.push('backspace') },
  };
  const run = (e: KeyboardEvent) => {
    const act = keyAction(map, e);
    if (act) act();
    return !!act;
  };
  return { log, run };
}

test('keys: the shared map – Enter/Space, 1–9, arrows and WASD, Esc, a game key', () => {
  const { log, run } = recorder();
  for (const k of [
    'Enter',
    ' ',
    '1',
    '9',
    'ArrowLeft',
    'd',
    'W',
    'ArrowDown',
    'Escape',
    'Backspace',
  ])
    assert.ok(run(press(k)), k);
  assert.deepEqual(log, [
    'main',
    'main',
    'choice 0',
    'choice 8',
    'move -1,0',
    'move 1,0',
    'move 0,-1',
    'move 0,1',
    'back',
    'backspace',
  ]);
});

test('keys: typing, shortcuts, held Enter and unused keys are not taken', () => {
  const { log, run } = recorder();
  assert.equal(run(press('d', { tag: 'INPUT' })), false, 'a text field');
  assert.equal(run(press('Enter', { tag: 'TEXTAREA' })), false);
  assert.equal(run(press('1', { ctrlKey: true })), false, 'Ctrl+1 is the browser tab');
  assert.equal(run(press('Enter', { repeat: true })), false, 'a held Enter sends once');
  assert.equal(run(press('1', { repeat: true })), false, 'a held number chooses once');
  assert.equal(run(press('0')), false);
  assert.equal(run(press('q')), false);
  // a map without moves leaves WASD alone
  assert.equal(keyAction({ main: () => {} }, press('a')), null);
  assert.deepEqual(log, []);
});

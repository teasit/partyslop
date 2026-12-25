// ⌨️ The one key map of the PC layout (client/js/ui/keys.ts): Enter/Space, 1–9, arrows/WASD, Esc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyAction, numpadDigit, type KeyMap } from '../client/js/ui/keys.ts';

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

test('keys: the digits of the number pad are the emotes’, not the game’s', () => {
  const { log, run } = recorder();
  // Num Lock on: the same key text as the digits above the letters; off: arrows, Home, End …
  assert.equal(run(press('1', { code: 'Numpad1' })), false, 'no choice');
  assert.equal(run(press('ArrowLeft', { code: 'Numpad4' })), false, 'no move');
  assert.equal(run(press('Enter', { code: 'NumpadEnter' })), true, 'its Enter stays the main key');
  assert.equal(run(press('1', { code: 'Digit1' })), true);
  assert.deepEqual(log, ['main', 'choice 0']);

  const digit = (code: string, more = {}) =>
    numpadDigit({ code, ctrlKey: false, metaKey: false, altKey: false, ...more });
  assert.deepEqual(
    ['Numpad1', 'Numpad2', 'Numpad9', 'Numpad0'].map((c) => digit(c)),
    [1, 2, 9, 0],
  );
  for (const code of ['Digit1', 'Numpad', 'NumpadEnter', 'NumpadAdd', 'KeyA', ''])
    assert.equal(digit(code), null, code);
  assert.equal(digit('Numpad1', { ctrlKey: true }), null, 'a shortcut');
});

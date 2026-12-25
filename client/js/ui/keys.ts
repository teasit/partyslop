// One key map for every game played with a keyboard (a PC): Enter/Space = the main action,
// 1–9 = the choices, arrows/WASD = move or aim, Esc = back. A game passes what it does with them;
// keys it doesn't use do nothing. Typing in a text field is never taken, and neither are the digits
// of the number pad: they send the player's emotes (numpadDigit, /js/common/emote-buttons.js).
import { useEffect, useRef } from 'preact/hooks';

export interface KeyMap {
  /** Enter or Space: the main action (play, lock in, send) */
  main?: () => void;
  /** 1–9: the choice with this index (0 for key 1); once per press, like `main` */
  choice?: (i: number) => void;
  /** arrows or WASD: −1/0/1 on each axis */
  move?: (dx: number, dy: number) => void;
  /** Esc: back, undo */
  back?: () => void;
  /** more keys of the game by `KeyboardEvent.key` (lower case for letters), e.g. `{ backspace }` */
  more?: Record<string, () => void>;
}

const MOVES: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
  a: [-1, 0],
  d: [1, 0],
  w: [0, -1],
  s: [0, 1],
};

/** Whether a key press is for a text field (or the like) rather than the game. */
export function typing(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return (
    !!el &&
    (el.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) ||
      !!el.closest?.('dialog'))
  );
}

/**
 * The digit of a key of the number pad, or null for any other key (and for a shortcut). By the key's
 * place (`code`), so it is the same with Num Lock on and off; never the digits above the letters.
 */
export function numpadDigit(
  e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>,
): number | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const m = /^Numpad(\d)$/.exec(e.code ?? '');
  return m ? Number(m[1]) : null;
}

/** What a key press does with a map: the action to run, or null. */
export function keyAction(map: KeyMap, e: KeyboardEvent): (() => void) | null {
  if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return null;
  // (with Num Lock off they are arrows, Home, End …: not the game's either)
  if (numpadDigit(e) !== null) return null;
  const k = e.key.toLowerCase();
  const more = map.more?.[k];
  if (more) return more;
  if ((k === 'enter' || k === ' ') && map.main) return e.repeat ? null : map.main;
  if (k === 'escape' && map.back) return map.back;
  if (/^[1-9]$/.test(k) && map.choice) {
    const choice = map.choice;
    return e.repeat ? null : () => choice(Number(k) - 1);
  }
  const mv = MOVES[k];
  if (mv && map.move) {
    const move = map.move;
    return () => move(mv[0], mv[1]);
  }
  return null;
}

/**
 * The keys of a screen while it shows (`on` false: none). The map may change every render – the
 * latest one is used.
 */
export function useKeys(map: KeyMap, on = true): void {
  const cur = useRef(map);
  cur.current = map;
  useEffect(() => {
    if (!on) return;
    const k = (e: KeyboardEvent) => {
      const act = keyAction(cur.current, e);
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [on]);
}

import { h } from '/js/common/dom.js';
import { GOAL_XY, HOUSE_XY, SEATS, SIZE, TRACK_XY, SEAT_GAP, cellOf } from '/shared/games/ludo.js';
import type { LudoBoard, LudoMove } from '/shared/games/ludo.js';

/** cell centre in percent of the board */
const pos = (v: number) => ((v + 0.5) * 100) / SIZE;
const at = ([x, y]: [number, number]) => ({ left: `${pos(x)}%`, top: `${pos(y)}%` });

export interface BoardOptions {
  /** the moves the viewer may make now: their pieces glow and the targets are marked */
  moves?: LudoMove[];
  /** the seat of the viewer (phone) */
  me?: number | null;
  onTap?: ((piece: number) => void) | null;
  clock?: MoveClock | null;
}

/** How long ago (ms) a board's last move was first drawn (0 = now). */
export type MoveClock = (b: LudoBoard) => number;

/**
 * The board is rebuilt on every update (also when only the other board or a timer changed). The
 * clock remembers when each board's last move was first drawn, so a redraw continues the drop
 * animation (negative delay) instead of replaying it.
 */
export function moveClock(): MoveClock {
  const seen = new Map<number, { key: string; at: number }>();
  return (b) => {
    const l = b.last;
    const key = l ? `${b.seats}|${l.seat}:${l.piece}:${l.from}>${l.to}|${b.rolls}` : '';
    const now = performance.now();
    const s = seen.get(b.id);
    if (s?.key === key) return now - s.at;
    seen.set(b.id, { key, at: now });
    return 0;
  };
}

/** The static fields: track, start fields, houses and goals; unused seats are dimmed. */
function fieldsEl(b: LudoBoard): HTMLElement[] {
  const out: HTMLElement[] = [];
  TRACK_XY.forEach((c, i) => {
    const start = i % SEAT_GAP === 0 ? i / SEAT_GAP : null;
    out.push(h(`div.ld-f${start !== null ? `.start.c${start}${b.seats[start] ? '' : '.off'}` : ''}`, { style: at(c) }));
  });
  for (const s of SEATS) {
    const off = b.seats[s] ? '' : '.off';
    for (const c of HOUSE_XY[s]) out.push(h(`div.ld-f.house.c${s}${off}`, { style: at(c) }));
    for (const c of GOAL_XY[s]) out.push(h(`div.ld-f.goal.c${s}${off}`, { style: at(c) }));
  }
  return out;
}

/**
 * A board: 40 track fields in a cross, a house and four goal fields per colour, the pieces, the
 * last move (and the piece it knocked out) and – on the phone – the pieces that can move with
 * their targets. Square; sized by the parent (--ld).
 */
export function boardEl(b: LudoBoard, { moves = [], me = null, onTap = null, clock = null }: BoardOptions = {}): HTMLElement {
  const el = h(`div.ld-board${b.over ? '.over' : ''}`, h('div.ld-cross'), fieldsEl(b));
  const ago = clock ? clock(b) : 0;
  const l = b.last;
  if (l) {
    if (l.from >= 0) el.append(h(`div.ld-from.c${l.seat}`, { style: at(cellOf(l.seat, l.piece, l.from)) }));
    if (l.captured) {
      const c = l.captured;
      const st: Record<string, string> = at(cellOf(c.seat, c.piece, c.at));
      if (ago) st['--ld-fade-at'] = `${-ago}ms`;
      el.append(h('div.ld-hit', { style: st }));
    }
  }
  const movable = new Map(moves.map((m) => [m.piece, m]));
  for (const m of moves) if (me !== null) el.append(h(`div.ld-target.c${me}`, { style: at(cellOf(me, m.piece, m.to)) }));
  b.pieces.forEach((ps, s) => ps.forEach((p, i) => {
    const can = s === me && movable.has(i);
    const isLast = l && l.seat === s && l.piece === i;
    const st: Record<string, string> = at(cellOf(s, i, p));
    if (isLast && ago) st['--ld-drop-at'] = `${-ago}ms`;
    const tap = can && onTap ? () => onTap(i) : null;
    el.append(h(`div.ld-piece.c${s}${can ? '.can' : ''}${isLast ? '.last' : ''}${!b.over && b.turn === s ? '.turn' : ''}`, { style: st, onclick: tap }, h('div.ld-pawn')));
  }));
  return el;
}

/** Pip layout of a die face on a 3×3 grid. */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export function dieFace(el: HTMLElement, n: number | null) {
  el.replaceChildren(...Array.from({ length: 9 }, (_, i) => h(`div.ld-pip${n && PIPS[n].includes(i) ? '.on' : ''}`)));
  el.classList.toggle('blank', !n);
}

/**
 * A die in the colour of a seat. `set(value, rolls)` shows the value; when `rolls` changed, it
 * tumbles through random faces first.
 */
export function dieEl(): { el: HTMLElement; set(value: number | null, rolls: number, seat: number): void; stop(): void } {
  const el = h('div.ld-die');
  let lastRolls = -1;
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
    el.classList.remove('rolling');
  };
  return {
    el,
    set(value, rolls, seat) {
      el.className = `ld-die c${seat}${timer ? ' rolling' : ''}`;
      if (rolls === lastRolls || lastRolls < 0 || value === null) {
        lastRolls = rolls;
        if (!timer) dieFace(el, value);
        return;
      }
      lastRolls = rolls;
      stop();
      el.classList.add('rolling');
      let n = 0;
      timer = setInterval(() => {
        if (++n >= 6) {
          stop();
          dieFace(el, value);
          return;
        }
        dieFace(el, 1 + Math.floor(Math.random() * 6));
      }, 80);
    },
    stop,
  };
}

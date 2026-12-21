import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  GOAL_XY,
  HOUSE_XY,
  SEATS,
  SIZE,
  TRACK_XY,
  SEAT_GAP,
  cellOf,
  inGoal,
} from '/shared/games/ludo.js';
import type { BaseApi } from '/js/common/api.js';
import type { LudoBoard, LudoMove } from '/shared/games/ludo.js';

/** cell centre in percent of the board */
const pos = (v: number) => ((v + 0.5) * 100) / SIZE;
const at = ([x, y]: [number, number]) => ({ left: `${pos(x)}%`, top: `${pos(y)}%` });

/** The static fields: track, start fields, houses and goals; unused seats are dimmed. */
function Fields({ seats }: { seats: LudoBoard['seats'] }) {
  const off = (s: number) => (seats[s] ? '' : ' off');
  return (
    <>
      {TRACK_XY.map((c, i) => {
        const start = i % SEAT_GAP === 0 ? i / SEAT_GAP : null;
        return (
          <div
            class={start === null ? 'ld-f' : `ld-f start c${start}${off(start)}`}
            style={at(c)}
          />
        );
      })}
      {SEATS.map((s) => [
        ...HOUSE_XY[s].map((c) => <div class={`ld-f house c${s}${off(s)}`} style={at(c)} />),
        ...GOAL_XY[s].map((c) => <div class={`ld-f goal c${s}${off(s)}`} style={at(c)} />),
      ])}
    </>
  );
}

/**
 * A board: 40 track fields in a cross, a house and four goal fields per colour, the pieces, the
 * last move (and the piece it knocked out) and – on the phone – the pieces that can move with
 * their targets. Square; sized by the parent (--ld). The elements stay the same between updates –
 * a piece is new (its drop plays) only when a new move lands it.
 */
export function Board({
  b,
  moves = [],
  me = null,
  onTap = null,
}: {
  b: LudoBoard;
  /** the moves the viewer may make now: their pieces glow and the targets are marked */
  moves?: LudoMove[];
  /** the seat of the viewer (phone) */
  me?: number | null;
  onTap?: ((piece: number) => void) | null;
}) {
  const l = b.last;
  const move = l ? `${l.seat}:${l.piece}:${l.from}>${l.to}` : '';
  const hit = l?.captured;
  const movable = new Set(moves.map((m) => m.piece));
  return (
    <div class={b.over ? 'ld-board over' : 'ld-board'}>
      <div class="ld-cross" />
      <Fields seats={b.seats} />
      {l && l.from >= 0 && (
        <div class={`ld-from c${l.seat}`} style={at(cellOf(l.seat, l.piece, l.from))} />
      )}
      {hit && (
        <div key={`hit:${move}`} class="ld-hit" style={at(cellOf(hit.seat, hit.piece, hit.at))} />
      )}
      {me !== null &&
        moves.map((m) => (
          <div
            key={`target:${m.piece}`}
            class={`ld-target c${me}`}
            style={at(cellOf(me, m.piece, m.to))}
          />
        ))}
      {b.pieces.flatMap((ps, s) =>
        ps.map((p, i) => {
          const can = s === me && movable.has(i);
          const last = l?.seat === s && l.piece === i;
          const cls = ['ld-piece', `c${s}`];
          if (can) cls.push('can');
          if (last) cls.push('last');
          if (!b.over && b.turn === s) cls.push('turn');
          return (
            <div
              key={`piece:${s}:${i}${last ? `:${move}` : ''}`}
              class={cls.join(' ')}
              style={at(cellOf(s, i, p))}
              onClick={can && onTap ? () => onTap(i) : undefined}
            >
              <div class="ld-pawn" />
            </div>
          );
        }),
      )}
    </div>
  );
}

/** Pip layout of a die face on a 3×3 grid. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
const randomFace = () => 1 + Math.floor(Math.random() * 6);

/**
 * The die in the colour of the player to move. When `rolls` changed, it tumbles through random
 * faces before it shows the value.
 */
export function Die({ b }: { b: LudoBoard }) {
  const { die, rolls } = b;
  const seen = useRef(rolls);
  const [tumble, setTumble] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (rolls === seen.current) return;
    seen.current = rolls;
    if (die === null) return;
    let n = 0;
    setTumble(randomFace());
    const timer = setInterval(() => {
      if (++n < 6) return setTumble(randomFace());
      clearInterval(timer);
      setTumble(null);
    }, 80);
    return () => {
      clearInterval(timer);
      setTumble(null);
    };
  }, [rolls]);
  const face = tumble ?? die;
  const cls = ['ld-die', `c${b.turn}`];
  if (tumble !== null) cls.push('rolling');
  if (!face) cls.push('blank');
  if (b.over) cls.push('idle');
  return (
    <div class={cls.join(' ')}>
      {Array.from({ length: 9 }, (_, i) => (
        <div class={face && PIPS[face].includes(i) ? 'ld-pip on' : 'ld-pip'} />
      ))}
    </div>
  );
}

/** "würfelt", "zieht" … for the player to move. */
export function phaseText(api: BaseApi, b: LudoBoard): string {
  if (b.phase === 'roll')
    return `${api.t('ludo.phase.roll')}${b.tries > 1 ? ` ${api.t('ludo.phase.tries', { n: b.tries })}` : ''}`;
  if (b.phase === 'move') return api.t('ludo.phase.move');
  return b.die !== null && !b.over ? api.t('ludo.pass') : api.t('ludo.phase.wait');
}

/** Pieces of a seat in the goal. */
export const homeCount = (b: LudoBoard, s: number) => (b.pieces[s] || []).filter(inGoal).length;

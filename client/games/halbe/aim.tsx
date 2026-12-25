/** Aiming in Halbe-Halbe: the board with the two ends of the cut, for fingers, mouse and keys. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useGameEvent } from '/js/ui/screen.js';
import { useKeys } from '/js/ui/keys.js';
import { Face } from '/js/ui/components.js';
import type { PlayerApi } from '/js/common/api.js';
import type { Food } from '/shared/games/halbe-foods.js';
import {
  START,
  moveEnds,
  type EndMove,
  type Ends,
  type HalbeTypes,
  type MyKnife,
} from '/shared/games/halbe.js';
import { Board, type Fingers } from './board.js';

type Api = PlayerApi<HalbeTypes>;

/** how often the partner and the server hear of a moving end (ms) */
const SEND_EVERY = 80;
/** a finger this near takes hold of an end where it is (px); farther away the end jumps to it */
const GRIP = 34;
/** one press of an arrow key (board units) */
const NUDGE = 0.7;

const exact = (v: number) => Math.round(v * 100) / 100;

export interface Knife {
  ends: Ends;
  /** the ends I can still move */
  open: number[];
  /** the one the arrow keys move */
  chosen: number;
  choose(i: number): void;
  move(moves: EndMove[]): void;
  /** I moved something: before that there is nothing to lock in */
  ready: boolean;
  lock(): void;
}

/** My end(s) of the cut: moved here at once, told to the others now and then. */
export function useKnife(my: MyKnife | null, round: number, api: Api): Knife {
  const [ends, setEnds] = useState<Ends>(my?.ends ?? START);
  const now = useRef(ends);
  const [sent, setSent] = useState<number[]>([]);
  const [chosen, choose] = useState(0);
  const timer = useRef(0);
  const mine = my?.mine ?? [];
  const open = mine.filter((i) => !my!.locked[i] && !sent.includes(i));

  const show = (e: Ends) => {
    now.current = e;
    setEnds(e);
  };
  // what the server says about the ends that aren't in my hand
  useLayoutEffect(() => {
    if (my) show([0, 1].map((i) => (open.includes(i) ? now.current[i] : my.ends[i])) as Ends);
  }, [my]);
  useGameEvent<HalbeTypes['playerEvent']>((e) => {
    const moves = e.moves.filter(([i]) => !open.includes(i));
    const next: Ends = [...now.current];
    for (const [i, x, y] of moves) next[i] = { x, y };
    show(next);
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const tell = (a: 'aim' | 'lock') => {
    clearTimeout(timer.current);
    timer.current = 0;
    const moves = open.map((i): EndMove => [i, exact(now.current[i].x), exact(now.current[i].y)]);
    api.send({ a, round, moves });
  };
  const ready = open.some((i) => ends[i].x !== START[i].x || ends[i].y !== START[i].y);
  return {
    ends,
    open,
    ready,
    chosen: open.includes(chosen) ? chosen : (open[0] ?? -1),
    choose,
    move(moves) {
      show(moveEnds(now.current, moves));
      timer.current ||= window.setTimeout(() => tell('aim'), SEND_EVERY);
    },
    lock() {
      if (!ready) return;
      api.vibrate(30);
      tell('lock');
      setSent([...sent, ...open]);
    },
  };
}

/** Every finger takes the nearest free end: one after the other, or both at once. */
function useFingers(k: Knife): Fingers {
  const held = useRef(new Map<number, { i: number; dx: number; dy: number }>());
  const at = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const unit = 100 / box.width;
    return { x: (e.clientX - box.left) * unit, y: (e.clientY - box.top) * unit, unit };
  };
  const drop = (e: PointerEvent) => held.current.delete(e.pointerId);
  return {
    onPointerDown(e: PointerEvent) {
      const taken = [...held.current.values()].map((h) => h.i);
      const { x, y, unit } = at(e);
      const far = (i: number) => Math.hypot(k.ends[i].x - x, k.ends[i].y - y);
      const [i] = k.open.filter((n) => !taken.includes(n)).sort((a, b) => far(a) - far(b));
      if (i === undefined) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const near = far(i) < GRIP * unit;
      held.current.set(e.pointerId, {
        i,
        dx: near ? k.ends[i].x - x : 0,
        dy: near ? k.ends[i].y - y : 0,
      });
      k.choose(i);
      if (!near) k.move([[i, x, y]]);
    },
    onPointerMove(e: PointerEvent) {
      const h = held.current.get(e.pointerId);
      if (!h || !k.open.includes(h.i)) return;
      const { x, y } = at(e);
      k.move([[h.i, x + h.dx, y + h.dy]]);
    },
    onPointerUp: drop,
    onPointerCancel: drop,
    onContextMenu: (e: Event) => e.preventDefault(),
  };
}

export function AimBoard({
  food,
  my,
  knife: k,
  api,
}: {
  food: Food;
  my: MyKnife | null;
  knife: Knife;
  api: Api;
}) {
  const fingers = useFingers(k);
  useKeys(
    {
      main: k.lock,
      choice: (i) => k.open.includes(i) && k.choose(i),
      move: (dx, dy) => {
        const p = k.ends[k.chosen];
        k.move([[k.chosen, p.x + dx * NUDGE, p.y + dy * NUDGE]]);
      },
    },
    k.open.length > 0,
  );
  if (!my) return <Board food={food} />;
  const [a, b] = k.ends;
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [((b.x - a.x) / l) * 150, ((b.y - a.y) / l) * 150];
  const pair = my.held[0] !== my.held[1];
  return (
    <Board food={food} cls={k.open.length ? 'hh-aim' : ''} {...fingers}>
      <svg class="hh-line" viewBox="0 0 100 100">
        <line class="under" x1={a.x - ux} y1={a.y - uy} x2={b.x + ux} y2={b.y + uy} />
        <line class="over" x1={a.x - ux} y1={a.y - uy} x2={b.x + ux} y2={b.y + uy} />
      </svg>
      {k.ends.map((p, i) => {
        const pid = my.held[i];
        const open = k.open.includes(i);
        const locked = my.locked[i] || (my.mine.includes(i) && !open);
        const cls = [
          'hh-end',
          open ? 'mine' : '',
          locked ? 'locked' : '',
          open && i === k.chosen ? 'chosen' : '',
          // the label below the ring, where there is no room above it
          p.y < 16 ? 'low' : '',
        ];
        const color = pid ? api.player(pid).color : '#a99cd6';
        return (
          <div
            key={i}
            class={cls.filter(Boolean).join(' ')}
            style={{ left: `${p.x}%`, top: `${p.y}%`, '--c': color }}
          >
            <i />
            <span>{pair ? pid && <Face p={api.player(pid)} size={24} /> : i + 1}</span>
          </div>
        );
      })}
    </Board>
  );
}

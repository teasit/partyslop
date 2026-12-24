import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, PlayerIntro } from '/js/ui/components.js';
import { PictureColumns } from '/js/ui/columns.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  introRules,
  type KofferEvent,
  type KofferMsg,
  type KofferPlayerView,
  type KofferTypes,
  type PieceRow,
} from '/shared/games/koffer.js';
import {
  BayCanvas,
  bayName,
  Bays,
  Fill,
  Luggage,
  ResultList,
  resultTitle,
  useBays,
} from './field.js';
import { Countdown } from './countdown.js';

type Api = PlayerApi<KofferTypes>;
type View = KofferPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/koffer/koffer.css');

/** a button held down goes on after this long, then this often (ms) */
const HOLD = 220;
const REPEAT = 55;
/** a finger that moved less is a tap (px) */
const TAP = 10;
/** a flick down this fast drops the piece (px/ms) */
const FLICK = 0.9;
/** a held turn key turns no faster than this (ms) */
const TURN_EVERY = 160;

/**
 * Phone and PC of "Übergepäck". A phone shows its own bay: swipe to push, tap to turn, flick down to
 * drop – or the buttons below. A PC shows all bays like the TV and is played with the keys.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KofferEvent>(root, api, {
    intro: screen(Intro),
    play: screen(PlayScreen),
    result: screen(Result),
  });
}

function Intro({ data: d, api }: Props<'intro'>) {
  return (
    <PlayerIntro
      game="koffer"
      // how to play it and what matters most; the TV has them all
      rules={['controls', ...introRules(d).slice(0, 3)].map((k) =>
        api.t(`koffer.intro.${k}`, { n: d.goal }),
      )}
    />
  );
}

/** What moves my piece; does nothing while I have none. */
interface Moves {
  move(d: number): void;
  turn(d?: 1 | -1): void;
  down(): void;
  drop(): void;
}

/** My piece in the air (null: none), and what moves it. */
function useMyPiece(d: V<'play'>, api: Api): [boolean, Moves] {
  const bay = d.bays.findIndex((b) => b.crew.includes(d.me));
  /** the number of my piece */
  const piece = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const take = (id: number | null) => {
    if (id !== null && id !== piece.current) api.vibrate(25);
    piece.current = id;
    setBusy(id !== null);
  };
  const mineOf = (air: PieceRow[] | undefined) => air?.find((a) => a[0] === d.me)?.[1] ?? null;
  // before the first event: one may already tell of a new piece
  useLayoutEffect(() => take(mineOf(d.bays[bay]?.state.air)), [d]);
  useGameEvent<KofferEvent>((e) => {
    if (e.e === 'tick') {
      const id = mineOf(e.bays.find((b) => b.bay === bay)?.air);
      if (id !== null) take(id);
      return;
    }
    if ((e.e === 'rest' && e.pid === d.me) || (e.e === 'over' && e.bay === bay)) take(null);
    if (e.e === 'load' && e.bay === bay) api.vibrate(e.pid === d.me ? [30, 30, 60] : 15);
    else if (e.e === 'bulky' && e.to === bay) api.vibrate([80, 40, 80]);
    else if (e.e === 'over' && e.bay === bay) api.vibrate(300);
  });
  const turnedAt = useRef(0);
  const send = (msg: (id: number) => KofferMsg) => {
    if (piece.current !== null) api.send(msg(piece.current));
  };
  return [
    busy,
    {
      move: (n) => send((id) => ({ a: 'move', id, d: n })),
      turn: (n = 1) => {
        const now = performance.now();
        if (now - turnedAt.current < TURN_EVERY) return;
        turnedAt.current = now;
        send((id) => ({ a: 'turn', id, d: n }));
      },
      down: () => send((id) => ({ a: 'down', id })),
      drop: () => send((id) => ({ a: 'drop', id })),
    },
  ];
}

/** A button that acts when pressed and, with `repeat`, goes on while held. */
function Press({
  label,
  text,
  cls = '',
  repeat = false,
  act,
}: {
  label: string;
  text: string;
  cls?: string;
  repeat?: boolean;
  act: () => void;
}) {
  const timer = useRef(0);
  const latest = useRef(act);
  latest.current = act;
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      class={`btn kf-btn ${cls}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        stop();
        latest.current();
        if (!repeat) return;
        const again = () => {
          latest.current();
          timer.current = window.setTimeout(again, REPEAT);
        };
        timer.current = window.setTimeout(again, HOLD);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      // pressed with a key or a screen reader: no pointer
      onClick={(e) => e.detail === 0 && latest.current()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {text}
    </button>
  );
}

/** Swipes on the picture: sideways pushes column by column, down lowers, a flick drops, a tap turns. */
function useSwipes(w: number, m: Moves) {
  const at = useRef<{
    id: number;
    x: number;
    y: number;
    x0: number;
    y0: number;
    t0: number;
    /** width of a column on the screen (px), measured once per swipe */
    col: number;
    moved: boolean;
  } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (at.current) return;
      const box = e.currentTarget as HTMLElement;
      box.setPointerCapture(e.pointerId);
      const canvas = box.querySelector('canvas');
      // the canvas has the hatch beside the bay (two columns)
      const col = Math.max(12, (canvas?.getBoundingClientRect().width ?? 300) / (w + 2));
      const { clientX: x, clientY: y } = e;
      at.current = { id: e.pointerId, x, y, x0: x, y0: y, t0: e.timeStamp, col, moved: false };
    },
    onPointerMove: (e: PointerEvent) => {
      const s = at.current;
      if (!s || s.id !== e.pointerId) return;
      const { col } = s;
      const n = Math.trunc((e.clientX - s.x) / col);
      if (n) {
        s.x += n * col;
        s.y = e.clientY;
        s.moved = true;
        m.move(n);
      }
      // slowly down: row by row (a flick is told apart when the finger leaves)
      const dy = e.clientY - s.y;
      const fast = (e.clientY - s.y0) / Math.max(1, e.timeStamp - s.t0) > FLICK;
      if (dy > col && !fast) {
        s.y += col;
        s.moved = true;
        m.down();
      }
      if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) > TAP) s.moved = true;
    },
    onPointerUp: (e: PointerEvent) => {
      const s = at.current;
      if (!s || s.id !== e.pointerId) return;
      at.current = null;
      const dx = Math.abs(e.clientX - s.x0);
      const dy = e.clientY - s.y0;
      if (!s.moved) m.turn();
      else if (dy > 40 && dy > dx * 1.5 && dy / Math.max(1, e.timeStamp - s.t0) > FLICK) m.drop();
    },
    onPointerCancel: () => {
      at.current = null;
    },
  };
}

function PlayScreen({ data: d, api }: Props<'play'>) {
  const { t } = api;
  const wide = useWide();
  const bays = useBays(d);
  useEffect(() => {
    if (wide && d.bays.length > 1) api.send({ a: 'watch' });
  }, [wide]);
  const [busy, moves] = useMyPiece(d, api);
  const mine = d.bays.findIndex((b) => b.crew.includes(d.me));
  // the audience looks at the first bay
  const i = Math.max(0, mine);
  const swipes = useSwipes(d.w, moves);
  useKeys(
    {
      main: moves.drop,
      move: (dx, dy) => (dx ? moves.move(dx) : dy > 0 ? moves.down() : moves.turn()),
      more: { q: () => moves.turn(-1), e: () => moves.turn() },
    },
    mine >= 0,
  );
  const count = <Countdown goAt={d.goAt} api={api} />;
  const s = bays[i];
  const status =
    mine < 0
      ? t('koffer.player.watch')
      : s.over
        ? t('koffer.over')
        : busy
          ? t('koffer.player.yours')
          : s.up === d.me
            ? t('koffer.player.next')
            : s.up
              ? t('koffer.player.up', { name: api.player(s.up).name })
              : t('koffer.player.wait');

  if (wide)
    return (
      <WideFrame
        cls="kf-wide"
        fill
        corner
        stage={
          <div class="kf-pc">
            <div class="kf-line">
              <b class={busy ? 'kf-status on' : 'kf-status'}>{status}</b>
              {mine >= 0 && <span class="muted">{t('koffer.player.keys')}</span>}
            </div>
            <Bays d={d} bays={bays} api={api} me={d.me} />
            {count}
          </div>
        }
      />
    );

  return (
    <PictureColumns
      cls="g-col kf-phone"
      head={
        <div class="kf-strip">
          {d.bays.map((b, k) => (
            <div
              key={k}
              class={`kf-lane${k === i ? ' mine' : ''}${bays[k].over ? ' over' : ''}`}
              style={{ '--c': b.color }}
            >
              <span class="kf-lane-name">{bayName(api, b)}</span>
              <Fill loaded={bays[k].loaded} goal={d.goal} />
              <b>{bays[k].points}</b>
            </div>
          ))}
        </div>
      }
      picture={
        <div class="kf-touch" {...swipes}>
          <BayCanvas d={d} i={i} api={api} side="hatch" me={d.me} />
          {s.over && <div class="kf-stamp">{t('koffer.over')}</div>}
          {count}
        </div>
      }
      controls={
        mine >= 0 && (
          <>
            <div class={busy ? 'kf-btns' : 'kf-btns idle'}>
              <Press label={t('koffer.player.left')} text="◀" repeat act={() => moves.move(-1)} />
              <Press label={t('koffer.player.right')} text="▶" repeat act={() => moves.move(1)} />
              <Press
                label={t('koffer.player.turn')}
                text="↻"
                cls="yellow"
                act={() => moves.turn()}
              />
              <Press
                label={t('koffer.player.drop')}
                text="⤓"
                cls="green"
                act={() => moves.drop()}
              />
            </div>
            {/* below the buttons: nothing to hit by mistake between them and the picture */}
            <div class="kf-info">
              <b class={busy ? 'kf-status on' : 'kf-status'}>{status}</b>
              <span class="kf-next">
                {t('koffer.player.then')} <Luggage kind={s.next[d.me]} cell={9} />
              </span>
            </div>
          </>
        )
      }
    />
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t } = api;
  const mine = d.bays.find((b) => b.crew.includes(api.me()?.id ?? ''));
  return (
    <div class="p-center kf-presult">
      <Emoji e={mine?.won || (!d.flights && d.planes) ? '🏆' : '🧳'} size={56} />
      <div class="big">{resultTitle(api, d)}</div>
      {!d.flights && d.bays[0].points > d.record && (
        <div class="chip info">{t('koffer.result.newRecord', { n: d.bays[0].points })}</div>
      )}
      <ResultList api={api} bays={d.bays} />
    </div>
  );
}

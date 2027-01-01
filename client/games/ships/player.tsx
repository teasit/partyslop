import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useAttention, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { PictureColumns } from '/js/ui/columns.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  cellsOf,
  openCells,
  randomFleet,
  type Aim,
  type SeaView,
  type Ship,
  type ShipsPlayerView,
  type ShipsTypes,
} from '/shared/games/ships.js';
import { dropShip, turnShip } from './placing.js';
import { Pips, SeaStage, calm } from './stage.js';
import type { SeaScene } from './scene.js';

type Api = PlayerApi<ShipsTypes>;
type Ev = GamePart<ShipsTypes, 'playerEvent'>;
type V<S extends ShipsPlayerView['screen']> = Extract<ShipsPlayerView, { screen: S }>;
type Props<S extends ShipsPlayerView['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/ships/ships.css');

const INSET = { left: 0.02, right: 0.02, top: 0.02, bottom: 0.02 };
/** a finger that moves less than this taps (px) */
const TAP = 10;
/** what is aimed at is fired by itself this long before the time is up (ms) */
const LAST_CALL = 350;

/**
 * Phone of Schiffe versenken: hide the fleet (drag, tap to turn), then aim at the seas of the
 * others. It shows the same 3D sea as the TV, so nobody needs one.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<ShipsPlayerView, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), place: screen(Place), battle: screen(Battle) },
    { cls: 'ships-p' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="ships"
      rules={[
        t('ships.intro.hide'),
        !d.salvo
          ? t('ships.intro.turns')
          : d.shots === 1
            ? t('ships.intro.salvo1')
            : t('ships.intro.salvo', { n: d.shots }),
        t('ships.intro.points'),
      ]}
    />
  );
}

/** The same parts on every screen: a phone upright or sideways, a PC. */
function Layout({
  head,
  sea,
  controls,
  table,
}: {
  head: ComponentChildren;
  sea: ComponentChildren;
  controls: ComponentChildren;
  table?: ComponentChildren;
}) {
  if (useWide())
    return (
      <WideFrame
        cls="svw"
        fill
        stage={<div class="svp-box">{sea}</div>}
        mine={
          <div class="svp-mine">
            {head}
            {controls}
          </div>
        }
        table={table}
      />
    );
  return (
    <PictureColumns
      cls="g-col svp"
      head={head}
      picture={<div class="svp-box">{sea}</div>}
      controls={<div class="svp-controls">{controls}</div>}
    />
  );
}

/** The sounds come from the TV; without one the phone plays them (if its player wants that). */
const alone = (api: Api) => !api.room()?.tv;

/** Says for a moment what the server didn't like. */
function useRefusal(api: Api): string | null {
  const [text, setText] = useState<string | null>(null);
  useGameEvent<Ev>((e) => {
    if (e.e !== 'error') return;
    api.vibrate([40, 30, 40]);
    setText(api.t(`ships.player.error.${e.error}`));
  });
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(() => setText(null), 2500);
    return () => clearTimeout(id);
  }, [text]);
  return text;
}

// ------------------------------------------------------------------ hiding the fleet

function Place({ data: d, api }: Props<'place'>) {
  const { t, vibrate } = api;
  const me = api.me()!.id;
  const scene = useRef<SeaScene>(null);
  const [ships, setShips] = useState(d.ships);
  const [ready, setReady] = useState(d.ready);
  const drag = useRef<{
    i: number;
    from: Ship;
    /** where the finger took hold, in cells from the ship's own */
    dx: number;
    dy: number;
    px: number;
    py: number;
    moved: boolean;
  } | null>(null);
  const error = useRefusal(api);
  const seas = useMemo(
    () =>
      calm(
        [me],
        d.ships.map((s) => s.len),
      ),
    [],
  );
  useEffect(() => setReady(d.ready), [d.ready]);
  useLayoutEffect(() => scene.current?.look(me), []);
  useLayoutEffect(() => scene.current?.fleet(me, ships), [ships]);
  useAttention(api, ready ? null : { key: 'place', endsAt: d.endsAt, turn: true });

  const put = (next: Ship[], done = false) => {
    setShips(next);
    setReady(done);
    api.send({ a: 'fleet', ships: next, ready: done });
  };
  const down = (e: PointerEvent) => {
    if (ready || drag.current) return;
    const at = scene.current?.pick(e.clientX, e.clientY);
    if (!at) return;
    // the ship under the finger, or the nearest one within a cell
    let best = { i: -1, far: 1.1 };
    ships.forEach((s, i) => {
      for (const c of cellsOf(s, d.size)) {
        const far = Math.hypot((c % d.size) + 0.5 - at.x, Math.floor(c / d.size) + 0.5 - at.y);
        if (far < best.far) best = { i, far };
      }
    });
    if (best.i < 0) return;
    const from = ships[best.i];
    drag.current = {
      i: best.i,
      from,
      dx: at.x - from.x,
      dy: at.y - from.y,
      px: e.clientX,
      py: e.clientY,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    vibrate(8);
  };
  const move = (e: PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.px, e.clientY - g.py) < TAP) return;
    g.moved = true;
    const at = scene.current?.pick(e.clientX, e.clientY);
    if (!at) return;
    const s = ships[g.i];
    const to = {
      ...s,
      x: Math.max(0, Math.min(d.size - (s.dir ? 1 : s.len), Math.round(at.x - g.dx))),
      y: Math.max(0, Math.min(d.size - (s.dir ? s.len : 1), Math.round(at.y - g.dy))),
    };
    if (to.x === s.x && to.y === s.y) return;
    vibrate(4);
    setShips(ships.map((o, i) => (i === g.i ? to : o)));
  };
  const up = () => {
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    const next = g.moved
      ? dropShip(ships, g.i, d.size)
      : turnShip(ships, g.i, d.size, Math.floor(g.from.dir ? g.dy : g.dx));
    // (no room for it anywhere: back to where it was)
    put(next ?? ships.map((s, i) => (i === g.i ? g.from : s)));
    vibrate(15);
  };
  const cancel = () => {
    const g = drag.current;
    drag.current = null;
    if (g) setShips(ships.map((s, i) => (i === g.i ? g.from : s)));
  };
  const shuffle = () => {
    vibrate(20);
    put(
      randomFleet(
        d.size,
        ships.map((s) => s.len),
      ),
    );
  };
  useKeys({ main: () => put(ships, !ready) });

  return (
    <Layout
      head={
        <>
          <div class="svp-status">
            {error ??
              (ready
                ? t('ships.player.waitReady', { n: d.done, total: d.players })
                : t('ships.player.place'))}
          </div>
          <TimerBar endsAt={d.endsAt} />
        </>
      }
      sea={
        <div
          class={ready ? 'svp-touch' : 'svp-touch drag'}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
        >
          <SeaStage
            api={api}
            name="ships"
            size={d.size}
            seas={seas}
            inset={INSET}
            scene={scene}
            sound={false}
          />
        </div>
      }
      controls={
        ready ? (
          <button class="btn ghost" onClick={() => put(ships)}>
            {t('ships.player.change')}
          </button>
        ) : (
          <div class="svp-row">
            <button class="btn ghost" onClick={shuffle}>
              <Emoji e="🔀" size={22} cls="inline" /> {t('ships.player.shuffle')}
            </button>
            <button class="btn green" onClick={() => put(ships, true)}>
              {t('ships.player.ready')}
            </button>
          </div>
        )
      }
    />
  );
}

// ------------------------------------------------------------------ the battle

const afloat = (s: SeaView) => s.left.length > 0;

function Battle({ data: d, api }: Props<'battle'>) {
  const { t, vibrate, audio } = api;
  const { me } = d;
  const scene = useRef<SeaScene>(null);
  const others = d.seas.filter((s) => s.pid !== me);
  const targets = others.filter(afloat);
  const mine = d.seas.find((s) => s.pid === me)!;
  const [target, setTarget] = useState<string | null>(null);
  const [aims, setAims] = useState<Aim[]>([]);
  const [cursor, setCursor] = useState<Aim | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const error = useRefusal(api);
  const aiming = d.shots > 0;
  const over = d.phase === 'end';

  // every round starts at the sea of the last one, if it still has ships
  useLayoutEffect(() => {
    setAims([]);
    setCursor(null);
    if (!aiming) return;
    setTarget((was) => (targets.some((s) => s.pid === was) ? was : (targets[0]?.pid ?? null)));
  }, [d.round, aiming]);
  // while the shells fly there is everything to see
  const [peek, setPeek] = useState<string | null>(null);
  useEffect(() => setPeek(null), [d.phase, d.round]);
  const view = d.phase === 'aim' ? (aiming ? target : peek) : null;
  useLayoutEffect(() => scene.current?.look(view), [view]);
  useLayoutEffect(() => scene.current?.aims(aims), [aims]);
  useLayoutEffect(() => scene.current?.point(cursor), [cursor]);
  useLayoutEffect(() => {
    const down = new Set(mine.sunk.map((s) => `${s.x},${s.y}`));
    scene.current?.fleet(
      me,
      d.ships.filter((s) => !down.has(`${s.x},${s.y}`)),
    );
  }, []);
  useEffect(() => {
    if (!over) return;
    scene.current?.reveal(d.found, d.winner);
    if (d.winner === me) vibrate([60, 40, 60, 40, 200]);
    if (!alone(api)) return;
    if (d.winner) audio.win();
    else audio.roundOver();
  }, [over]);
  useAttention(
    api,
    aiming ? { key: `aim${d.round}`, endsAt: d.endsAt, turn: d.turn !== null } : null,
  );

  const free = new Map(targets.map((s) => [s.pid, new Set(openCells(s, d.size))]));
  // (a cell next to a sunk ship can be shot at, too: it only makes no sense)
  const shot = (a: Aim) => {
    const s = targets.find((q) => q.pid === a.sea);
    if (!s) return true;
    return (
      s.misses.includes(a.cell) ||
      s.hits.includes(a.cell) ||
      s.sunk.some((x) => cellsOf(x, d.size).includes(a.cell))
    );
  };
  const room = [...free.values()].reduce((n, c) => n + c.size, 0);
  const need = Math.min(d.shots, Math.max(1, room));
  const full = aims.length >= need;
  const mark = (a: Aim) => {
    if (!aiming || shot(a)) return vibrate([20, 30, 20]);
    vibrate(12);
    const rest = aims.filter((o) => o.sea !== a.sea || o.cell !== a.cell);
    // again: take it back; one too many: the oldest goes
    setAims(rest.length < aims.length ? rest : [...rest, a].slice(-need));
  };
  const fire = () => {
    if (!aiming || !aims.length) return;
    vibrate([30, 30, 80]);
    api.send({ a: 'fire', aims });
  };
  // time is nearly up: what is aimed at flies
  const last = useRef(fire);
  last.current = fire;
  useEffect(() => {
    if (!aiming) return;
    const id = setTimeout(() => last.current(), d.endsAt - api.serverNow() - LAST_CALL);
    return () => clearTimeout(id);
  }, [aiming, d.round, d.endsAt]);

  const tap = (e: PointerEvent) => {
    const from = press.current;
    press.current = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > TAP * 1.6) return;
    const at = scene.current?.pick(e.clientX, e.clientY);
    if (!at || d.phase !== 'aim') return;
    if (view === null) return aiming ? free.has(at.sea) && setTarget(at.sea) : setPeek(at.sea);
    if (at.sea !== view || at.sea === me) return;
    mark({ sea: at.sea, cell: Math.floor(at.y) * d.size + Math.floor(at.x) });
  };
  useKeys(
    {
      main: () => {
        if (cursor && !full) mark(cursor);
        else if (full) fire();
      },
      move: (dx, dy) => {
        const sea = target && target !== me ? target : targets[0]?.pid;
        if (!sea) return;
        setTarget(sea);
        const c = cursor?.sea === sea ? cursor.cell : Math.floor((d.size * d.size) / 2);
        const x = Math.max(0, Math.min(d.size - 1, (c % d.size) + dx));
        const y = Math.max(0, Math.min(d.size - 1, Math.floor(c / d.size) + dy));
        setCursor({ sea, cell: y * d.size + x });
      },
      choice: (i) => targets[i] && setTarget(targets[i].pid),
      back: () => setAims([]),
    },
    aiming,
  );

  const status = () => {
    if (error) return error;
    if (over)
      return d.winner
        ? t('ships.board.wins', { name: api.player(d.winner).name })
        : t('ships.board.draw');
    if (d.phase === 'fire') return t('ships.board.fire');
    if (!aiming) {
      if (d.fired.includes(me)) return t('ships.player.fired');
      if (d.turn && d.turn !== me) return t('ships.player.wait', { name: api.player(d.turn).name });
      return t('ships.player.watch');
    }
    if (full) return t('ships.player.go');
    if (!afloat(mine)) return t('ships.player.lifeboat');
    const left = need - aims.length;
    if (d.shots === 1) return t('ships.player.aimOne');
    return left === 1 ? t('ships.player.aimLast') : t('ships.player.aim', { n: left });
  };
  const show = (pid: string | null) => (aiming ? setTarget(pid) : setPeek(pid));
  const tab = (pid: string | null, content: ComponentChildren, label: string, out = false) => (
    <button
      key={pid ?? 'all'}
      type="button"
      class={['btn tile svp-tab', view === pid ? 'on' : '', out ? 'out' : '']
        .filter(Boolean)
        .join(' ')}
      style={pid ? { '--c': api.player(pid).color } : {}}
      aria-label={label}
      aria-pressed={view === pid}
      onClick={() => {
        vibrate(8);
        show(pid);
      }}
    >
      {content}
      {pid && aims.some((a) => a.sea === pid) && (
        <i class="svp-count">{aims.filter((a) => a.sea === pid).length}</i>
      )}
    </button>
  );
  return (
    <Layout
      head={
        <>
          <div class={aiming ? 'svp-status mine' : 'svp-status'}>{status()}</div>
          <TimerBar endsAt={d.phase === 'aim' ? d.endsAt : null} />
        </>
      }
      sea={
        <div
          class="svp-touch"
          onPointerDown={(e) => (press.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={tap}
        >
          <SeaStage
            api={api}
            name="ships"
            size={d.size}
            seas={d.seas}
            volley={d.volley}
            inset={INSET}
            scene={scene}
            sound={alone(api)}
            active={d.phase === 'aim' ? d.turn : null}
            note={(pid) => d.points[pid] ?? 0}
            onBeat={(b) => {
              if (b.kind === 'hit' && b.sea === me) vibrate([120, 40, 60]);
              else if (b.kind === 'hit' && b.by === me) vibrate(60);
              else if (b.kind === 'down' && (b.sea === me || b.by === me)) vibrate([200, 80, 300]);
            }}
          />
        </div>
      }
      controls={
        !over && (
          <>
            <div class="svp-tabs">
              {tab(null, <Emoji e="🌊" size={26} />, t('ships.player.all'))}
              {others.map((s) =>
                tab(
                  s.pid,
                  <Face p={api.player(s.pid)} size={30} />,
                  t('ships.player.sea', { name: api.player(s.pid).name }),
                  !afloat(s),
                ),
              )}
              {tab(me, <Emoji e="⚓" size={26} />, t('ships.player.mine'), !afloat(mine))}
            </div>
            <button class="btn big svp-fire" disabled={!aiming || !full} onClick={fire}>
              {t('ships.player.fire')}
            </button>
          </>
        )
      }
      table={
        <WideTable
          api={api}
          rows={d.seas.map((s) => ({
            pid: s.pid,
            score: d.points[s.pid] ?? 0,
            active: d.phase === 'aim' && (d.turn ? d.turn === s.pid : !d.fired.includes(s.pid)),
            note: <Pips sea={s} />,
          }))}
        />
      }
    />
  );
}

import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { landscapeOnly } from '/js/common/landscape.js';
import { ZoomView } from '/js/common/zoom.js';
import {
  screen,
  type ScreenProps,
  useAttention,
  useGameEvent,
  useScreenRoot,
} from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage } from '/js/ui/components.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { Board } from './board.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { MemoryPlayerView, MemoryTypes } from '/shared/games/memory.js';

type Api = PlayerApi<MemoryTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<MemoryTypes, 'playerEvent'>;
type View = MemoryPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/memory/memory.css');

/** Phone of "Pärchenjagd": the same card grid as the TV (sideways only) – tap a card to flip it when it's your turn. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), board: screen(BoardScreen) },
    { fallback: screen(Wait), landscape: true },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.getReady')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules =
    d.mode === 'teams'
      ? [t('memory.intro.rule1'), t('memory.intro.rule3teams'), t('memory.intro.rule4teams')]
      : [t('memory.intro.rule1'), t('memory.intro.rule2'), t('memory.intro.rule3ffa')];
  const tm = d.teams.find((x) => x.id === d.myTeam);
  return (
    <PlayerIntro
      game="memory"
      rules={rules}
      landscape
      before={
        tm && (
          <span class="team-chip" style={{ '--team': tm.color }}>
            {tm.name}
          </span>
        )
      }
    />
  );
}

function BoardScreen({ data: x, api }: Props<'board'>) {
  const { t, vibrate } = api;
  // the same grid as on the TV – played sideways, there is no portrait layout
  const root = useScreenRoot();
  const wide = useWide();
  useEffect(() => landscapeOnly(root), [root]);
  // a phone: pinch, drag and + − ⟲ (beside the grid) zoom into the cards, at most 3×; the zoom
  // stays while the cards change
  const zoomWrap = useRef<HTMLDivElement>(null);
  const zoomEl = useRef<HTMLDivElement>(null);
  const zoomCtl = useRef<HTMLDivElement>(null);
  const zoom = useRef<ZoomView | null>(null);
  useLayoutEffect(() => {
    if (wide || !zoomWrap.current || !zoomEl.current || !zoomCtl.current) return;
    const z = new ZoomView(zoomEl.current, {
      max: 3,
      wrap: zoomWrap.current,
      controls: zoomCtl.current,
    });
    zoom.current = z;
    return () => {
      zoom.current = null;
      zoomCtl.current?.replaceChildren();
    };
  }, [wide]);
  useGameEvent<Ev>((e) => {
    if (e.e === 'yourTurn') vibrate([60, 40, 60]);
  });
  // 📳 the turn passes on at endsAt (a new one after every flip): buzz shortly before
  useAttention(
    api,
    x.myTurn && !!x.endsAt && !x.done ? { key: `${x.key}:${x.endsAt}`, endsAt: x.endsAt } : null,
  );
  const me = api.me();
  const mine = x.players.find((p) => p.pid === me?.id)?.score || 0;
  const myTeam = x.teams.find((tm) => tm.id === x.myTeam);
  const turnTeam = x.teams.find((tm) => tm.id === x.turnTeam);
  const status = x.done
    ? t('memory.allFound')
    : x.myTurn
      ? x.mode === 'teams'
        ? t('memory.player.teamTurn')
        : t('memory.player.yourTurn')
      : x.mode === 'teams'
        ? t('memory.player.waitTeam', { team: turnTeam?.name || '' })
        : x.turnPid
          ? t('memory.player.wait', { name: api.player(x.turnPid).name })
          : '';
  const board = (
    <div class="mm-board-wrap">
      <Board
        api={api}
        cards={x.cards}
        teams={x.teams}
        size={wide ? 48 : 32}
        active={x.myTurn}
        onFlip={(i) => {
          // a pinch or a pan is no tap
          if (zoom.current?.dragged) return;
          vibrate(15);
          api.send({ a: 'flip', i });
        }}
      />
    </div>
  );
  // a PC: the board big (clicked right there), my turn and the table next to it
  if (wide)
    return (
      <WideFrame
        cls="mmp"
        fill
        stage={board}
        mine={
          <>
            <div class={x.myTurn ? 'mmp-status on' : 'mmp-status'}>{status}</div>
            <div class="mmp-pairs">{t('memory.player.pairs', { n: mine })}</div>
          </>
        }
        table={
          <WideTable
            api={api}
            rows={
              x.mode === 'teams'
                ? x.teams.map((tm) => ({
                    name: tm.name,
                    color: tm.color,
                    score: tm.score,
                    active: tm.id === x.turnTeam,
                  }))
                : x.players.map((p) => ({
                    pid: p.pid,
                    score: p.score,
                    active: p.pid === x.turnPid,
                  }))
            }
          />
        }
      />
    );
  return (
    <div class="g-col mmp">
      <div class="g-top mmp-top">
        <span class="mmp-team">
          {myTeam && (
            <span class="team-chip" style={{ '--team': myTeam.color }}>
              {`${myTeam.name}: ${myTeam.score}`}
            </span>
          )}
        </span>
        <div
          class={x.myTurn ? 'mmp-status on' : 'mmp-status'}
          style={{ color: x.mode === 'teams' ? turnTeam?.color || '' : '' }}
        >
          {status}
        </div>
        <span class="mmp-pairs">{t('memory.player.pairs', { n: mine })}</span>
      </div>
      <div class="mmp-zoombox">
        <div class="mmp-zoom" ref={zoomWrap}>
          <div class="mmp-zoom-el" ref={zoomEl}>
            {board}
          </div>
        </div>
        <div class="mmp-zoomctl" ref={zoomCtl} />
      </div>
    </div>
  );
}

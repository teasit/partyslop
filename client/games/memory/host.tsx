import { useRef } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, TeamsBar, TimerBar } from '/js/ui/components.js';
import { Board } from './board.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { MemoryHostView, MemoryTypes, PlayerScore } from '/shared/games/memory.js';

type Api = HostApi<MemoryTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<MemoryTypes, 'hostEvent'>;
type View = MemoryHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/memory/memory.css');

/** TV of "Pärchenjagd": the card grid, whose turn it is and the scores. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), board: screen(BoardScreen) },
    { cls: 'memory', keepOut: '.mm-board' },
  );
}

function rules(api: Api, mode: V<'intro'>['mode']) {
  const { t } = api;
  return mode === 'teams'
    ? [
        t('memory.intro.rule1'),
        t('memory.intro.rule2'),
        t('memory.intro.rule3teams'),
        t('memory.intro.rule4teams'),
      ]
    : [t('memory.intro.rule1'), t('memory.intro.rule2'), t('memory.intro.rule3ffa')];
}

function Intro({ data: d, api }: Props<'intro'>) {
  return (
    <HostIntro
      game="memory"
      music="puzzle"
      endsAt={d.endsAt}
      rules={rules(api, d.mode)}
      info={api.t('memory.intro.info', { pairs: d.pairs, time: d.turnTime })}
    >
      {d.mode === 'teams' && <TeamsBar api={api} teams={d.teams} />}
    </HostIntro>
  );
}

/** Free-for-all scoreboard: every player's face with their pairs. */
function PlayersBar({
  api,
  players,
  active,
}: {
  api: Api;
  players: PlayerScore[];
  active: string | null;
}) {
  return (
    <div class="g-teams mm-players">
      {players.map((p) => {
        const pl = api.player(p.pid);
        return (
          <div
            key={p.pid}
            class={p.pid === active ? 'g-team active' : 'g-team'}
            style={{ '--team': pl.color }}
          >
            <Face p={pl} size={26} />
            <div class="tname">{pl.name}</div>
            <div class="tscore">{p.score}</div>
          </div>
        );
      })}
    </div>
  );
}

function BoardScreen({ data: x, api }: Props<'board'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('puzzle');
  });
  // the miss banner stays until the cards are turned back (= the next turn starts)
  const missing = useRef(false);
  const lastTurn = useRef('');
  useGameEvent<Ev>((e) => {
    if (e.e === 'flip') audio.flip();
    else if (e.e === 'match') audio.coin();
    // a wrong pair is part of the game: no sound – only letting the time run out is sad
    else if (e.e === 'miss') missing.current = true;
    else if (e.e === 'timeout') audio.sad();
    else if (e.e === 'turn') audio.blip();
    else if (e.e === 'done') audio.fanfare();
  });
  const turn = `${x.turnPid}|${x.turnTeam}`;
  if (missing.current && (turn !== lastTurn.current || x.cards.every((c) => c.state !== 'up')))
    missing.current = false;
  lastTurn.current = turn;
  const team = x.teams.find((tm) => tm.id === x.turnTeam);
  const who =
    x.mode === 'teams'
      ? t('memory.turnTeam', { team: team?.name || '' })
      : x.turnPid
        ? t('memory.turn', { name: api.player(x.turnPid).name })
        : '';
  const color =
    (x.mode === 'teams' ? team?.color : x.turnPid ? api.player(x.turnPid).color : '') || '';
  return (
    <>
      <div class="mm-top">
        {x.mode === 'teams' ? (
          <TeamsBar api={api} teams={x.teams} active={x.turnTeam} />
        ) : (
          <PlayersBar api={api} players={x.players} active={x.turnPid} />
        )}
      </div>
      <div class="mm-banner" style={{ color }}>
        {x.done ? (
          <span class="mm-done">{t('memory.allFound')}</span>
        ) : missing.current ? (
          <span class="mm-miss">{t('memory.miss')}</span>
        ) : (
          <>
            {x.mode === 'ffa' && x.turnPid && <Face p={api.player(x.turnPid)} size={36} />}
            {/* a new element per turn: it pops in */}
            <span key={turn} class="pop-in">
              {who}
            </span>
            {x.streak >= 2 && <span class="mm-streak">{t('memory.streak', { n: x.streak })}</span>}
          </>
        )}
      </div>
      <TimerBar
        endsAt={x.endsAt || null}
        onSecond={(s) => {
          if (s <= 5 && s > 0) audio.tick(s <= 2);
        }}
      />
      <div class="mm-board-wrap">
        <Board api={api} cards={x.cards} teams={x.teams} size={64} />
      </div>
    </>
  );
}

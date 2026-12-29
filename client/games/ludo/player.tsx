import { useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useAttention, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Face, PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { Board, Die, homeCount, phaseText } from './board.js';
import { PIECES } from '/shared/games/ludo.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { LudoMsg, LudoPlayerView, LudoTypes } from '/shared/games/ludo.js';

type Api = PlayerApi<LudoTypes>;
type Ev = GamePart<LudoTypes, 'playerEvent'>;
type View = LudoPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/ludo/ludo.css');

/** Phone of Rauswurf!: your board, a big roll button, tap a piece to move it. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="ludo"
      rules={[1, 2, 3].map((n) => t(`ludo.intro.rule${n}`))}
      title={t('ludo.player.you', { color: t(`ludo.color.${d.seat}`) })}
      before={
        <div class="ldp-intro">
          <div class={`ld-piece big c${d.seat}`}>
            <div class="ld-pawn" />
          </div>
          {d.boards > 1 && (
            <div class="muted">{t('ludo.player.table', { n: d.board + 1, total: d.boards })}</div>
          )}
          <div class="ldp-mates">
            {d.mates.map((pid) => (
              <Face p={api.player(pid)} size={32} />
            ))}
          </div>
        </div>
      }
    />
  );
}

/** What to do now, or who the table waits for. */
function Status({ data: x, api }: Props<'play'>) {
  const { t } = api;
  const { board: b, act: a, me } = x;
  const place = b.places.indexOf(b.seats[me]!);
  if (b.over || place >= 0)
    return (
      <div class="ldp-status">
        {place >= 0 && <div class="qp-big">{t('ludo.player.done', { place: place + 1 })}</div>}
        {b.over && place < 0 && <div>{t('ludo.player.over')}</div>}
        {b.over && <div class="muted blink">{t('ludo.player.waitOthers')}</div>}
      </div>
    );
  if (a?.kind === 'roll')
    return (
      <div class="ldp-status mine">{a.tries > 1 ? t('ludo.player.tries', { n: a.tries }) : ''}</div>
    );
  if (a?.kind === 'move')
    return (
      <div class="ldp-status mine">
        {a.moves.length === 1 ? t('ludo.player.auto') : t('ludo.player.choose', { n: a.die })}
      </div>
    );
  if (b.turn === me)
    return <div class="ldp-status">{b.die !== null ? t('ludo.player.pass') : ''}</div>;
  return (
    <div class="ldp-status">
      {`${t('ludo.player.wait', { name: api.player(b.seats[b.turn]!).name })} (${phaseText(api, b)})`}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const { board: b, act: a, me } = x;
  // an error of the server shows until the next update
  const [error, setError] = useState<{ text: string; on: V<'play'> } | null>(null);
  useGameEvent<Ev>((e) => {
    const meId = api.me()?.id;
    if (e.e === 'error') {
      vibrate([40, 30, 40]);
      const key = `ludo.player.errors.${e.error}`;
      setError({ text: t(key) === key ? e.error : t(key), on: x });
    } else if (e.e === 'capture' && e.victim === meId) vibrate([200, 80, 200]);
    else if (e.e === 'capture' && e.pid === meId) vibrate([40, 30, 40, 30, 120]);
    else if (e.e === 'roll' && e.pid === meId && e.value === 6) vibrate([30, 30, 30]);
    else if (e.e === 'home' && e.pid === meId) vibrate([60, 40, 60, 40, 200]);
  });
  const send = (msg: LudoMsg) => {
    vibrate(15);
    api.send(msg);
  };
  useAttention(
    api,
    a && !b.over
      ? { key: `${x.key}:${b.rolls}:${a.kind}`, endsAt: b.endsAt, turn: a.kind === 'roll' }
      : null,
  );
  const moves = a?.kind === 'move' ? a.moves : [];
  const myTurn = !b.over && b.turn === me;
  return (
    <div class="g-col ldp">
      <div class="ldp-top">
        <div class={`ld-turn c${me}`}>
          <div class="ld-dot" />
          {t('ludo.player.you', { color: t(`ludo.color.${me}`) })}
        </div>
        <span class="ldp-home">{t('ludo.home', { n: homeCount(b, me), max: PIECES })}</span>
      </div>
      <TimerBar endsAt={myTurn && b.endsAt ? b.endsAt : null} />
      <div class="ldp-board">
        <Board
          b={b}
          moves={moves}
          me={me}
          onTap={moves.length ? (piece) => send({ a: 'move', piece }) : null}
        />
      </div>
      <div class="ldp-act">
        <Die b={b} />
        {a?.kind === 'roll' && (
          <button class="btn yellow big ldp-roll" onClick={() => send({ a: 'roll' })}>
            {t('ludo.player.roll')}
          </button>
        )}
      </div>
      {error?.on === x ? (
        <div class="ldp-status err">{error.text}</div>
      ) : (
        <Status data={x} api={api} />
      )}
    </div>
  );
}

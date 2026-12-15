import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Face, IconText, PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { Board, Hand, lost, phaseText, resultText } from './board.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { MuehleMsg, MuehlePlayerView, MuehleTypes, Side } from '/shared/games/muehle.js';

type Api = PlayerApi<MuehleTypes>;
type Ev = GamePart<MuehleTypes, 'playerEvent'>;
type View = MuehlePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/muehle/muehle.css');

/** Phone of Mühle: your board, tap to place, move and take. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), bench: screen(Bench) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3].map((n) => t(`muehle.intro.rule${n}`));
  if (d.flying) rules.push(t('muehle.intro.flying'));
  const opp = api.player(d.opponent);
  return (
    <PlayerIntro
      game="muehle"
      rules={rules}
      title={t('muehle.player.you', { side: t(`muehle.side.${d.side}`), name: opp.name })}
      before={
        <div class="mhp-vs">
          <div class={`mh-mini big ${d.side ? 'black' : 'white'}`} />
          <span class="mh-vs">vs</span>
          <Face p={opp} size={48} />
        </div>
      }
    />
  );
}

function Bench({ api }: Props<'bench'>) {
  return <PlayerMessage text={api.t('muehle.player.bench')} icon="🍿" blink={false} />;
}

function PlayerChip({ api, x, s }: { api: Api; x: V<'play'>; s: Side }) {
  const b = x.board;
  const p = api.player(b.pids[s]);
  const turn = !b.result && b.turn === s;
  return (
    <div class={`mhp-p${turn ? ' turn' : ''}${s === x.me ? ' me' : ''}`}>
      <div class={`mh-mini ${s ? 'black' : 'white'}`} />
      <Face p={p} size={22} />
      <span class="mhp-name">{p.name}</span>
      {b.hand[s] ? <span class="mhp-n">{`${b.hand[s]}`}</span> : null}
      {lost(b, s) ? <span class="mhp-lost">{`−${lost(b, s)}`}</span> : null}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const b = x.board;
  const a = x.act;
  const [picked, setPicked] = useState<number | null>(null);
  // an error of the server shows until the next update
  const [error, setError] = useState<{ text: string; on: V<'play'> } | null>(null);
  useGameEvent<Ev>((e) => {
    if (e.e === 'error') {
      vibrate([40, 30, 40]);
      const key = `muehle.player.errors.${e.error}`;
      setError({ text: t(key) === key ? e.error : t(key), on: x });
    } else if (e.e === 'mill' && e.pid !== api.me()?.id) vibrate([120, 60, 120]);
    else if (e.e === 'over') vibrate(e.winner === api.me()?.id ? [60, 40, 60, 40, 200] : 300);
  });
  const selected = a?.kind === 'move' && picked !== null && a.moves[picked] ? picked : null;
  let can = new Set<number>();
  if (a?.kind === 'place') can = new Set(a.to);
  else if (a?.kind === 'remove') can = new Set(a.from);
  else if (a?.kind === 'move') {
    can = new Set(Object.keys(a.moves).map(Number));
    if (selected !== null) for (const p of a.moves[selected]) can.add(p);
  }
  const send = (msg: MuehleMsg) => {
    vibrate(15);
    setPicked(null);
    api.send(msg);
  };
  const tap = (p: number) => {
    if (!a) return;
    if (a.kind === 'place') return send({ a: 'place', p });
    if (a.kind === 'remove') return send({ a: 'remove', p });
    if (selected !== null && a.moves[selected]?.includes(p))
      return send({ a: 'move', from: selected, to: p });
    vibrate(6);
    setPicked(selected === p ? null : p);
  };
  // 📳 your move (every move has its own deadline): buzz now and shortly before the time is up;
  // taking a stone right after your own mill needs no extra buzz
  const owes = !!a && !b.result;
  useEffect(() => {
    api.attention(
      owes ? { key: `${x.key}:${b.endsAt}`, endsAt: b.endsAt, turn: a!.kind !== 'remove' } : null,
    );
  }, [owes, x.key, b.endsAt, a?.kind]);
  const res = resultText(api, b);
  const w = b.result?.winner;
  const wide = useWide();
  const board = (
    <div class="mhp-board">
      <Board b={b} can={can} selected={selected} onTap={a ? tap : null} />
      {b.hand[x.me] ? <Hand n={b.hand[x.me]} side={x.me} /> : null}
    </div>
  );
  const chips = (
    <>
      <PlayerChip api={api} x={x} s={x.me} />
      <span class="mh-vs">vs</span>
      <PlayerChip api={api} x={x} s={x.me === 0 ? 1 : 0} />
    </>
  );
  const status =
    error?.on === x ? (
      <div class="mhp-status err">{error.text}</div>
    ) : a ? (
      <div class="mhp-status mine">
        {a.kind === 'remove'
          ? t('muehle.player.remove')
          : a.kind === 'place'
            ? t('muehle.player.place')
            : a.fly
              ? t('muehle.player.fly')
              : t('muehle.player.move')}
      </div>
    ) : (
      <div class="mhp-status">
        {`${t('muehle.player.wait', { name: api.player(b.pids[b.turn]).name })} (${phaseText(api, b)})`}
      </div>
    );
  // a PC: my match big, clicked right there – once it is over the page goes back to the phone
  // layout, and the TV picture next to it shows the matches still running
  if (wide && !res)
    return (
      <WideFrame
        cls="mhp"
        stage={board}
        mine={
          <>
            <TimerBar endsAt={b.endsAt} />
            {status}
          </>
        }
        table={<div class="mhp-top">{chips}</div>}
      />
    );
  return (
    <div class="g-col mhp">
      <div class="mhp-top">{chips}</div>
      <TimerBar endsAt={b.result ? null : b.endsAt} />
      {board}
      {error?.on === x ? (
        <div class="mhp-status err">{error.text}</div>
      ) : res ? (
        <div class="mhp-status">
          <div class="qp-big">
            <IconText
              text={
                w === null
                  ? t('muehle.player.draw')
                  : w === x.me
                    ? t('muehle.player.won')
                    : t('muehle.player.lost')
              }
            />
          </div>
          <div class="muted">{res.reason}</div>
          <div class="muted blink">{t('muehle.player.waitOthers')}</div>
        </div>
      ) : a ? (
        <div class="mhp-status mine">
          {a.kind === 'remove'
            ? t('muehle.player.remove')
            : a.kind === 'place'
              ? t('muehle.player.place')
              : a.fly
                ? t('muehle.player.fly')
                : t('muehle.player.move')}
        </div>
      ) : (
        <div class="mhp-status">
          {`${t('muehle.player.wait', { name: api.player(b.pids[b.turn]).name })} (${phaseText(api, b)})`}
        </div>
      )}
    </div>
  );
}

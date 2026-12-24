import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { PlayerScores } from '/js/ui/scores.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { usePageLayout } from '/js/ui/layout.js';
import { useKeys } from '/js/ui/keys.js';
import { AskSign, Keys, Progress, SignBoard, secs } from './sign.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { ColorId, StroopPlayerView, StroopTypes } from '/shared/games/stroop.js';

type Api = PlayerApi<StroopTypes>;
type Ev = GamePart<StroopTypes, 'playerEvent'>;
type View = StroopPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/stroop/stroop.css');

/** Phone and PC of "Blaumacher": the sign and the buttons – no look at the TV needed. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      stage: screen(Stage),
      ready: screen(Ready),
      sign: screen(Show),
      scores: screen(PlayerScores),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  return <PlayerIntro game="stroop" rules={[1, 2, 3].map((n) => api.t(`stroop.intro.rule${n}`))} />;
}

function Stage({ data: d, api }: Props<'stage'>) {
  const { t } = api;
  // nothing to press: a PC shows the TV picture, which has the same rule
  usePageLayout('watch');
  return (
    <div class="str-stage strp">
      <Progress stage={d.stage} />
      <h1>{t(`stroop.stages.${d.stage}.name`)}</h1>
      <p>{t(`stroop.stages.${d.stage}.rule`)}</p>
      <div class="str-example">
        <SignBoard sign={d.example} cls="small" />
        <div class="muted">{t('stroop.example')}</div>
        <Keys keys={d.keys} answer={d.example[d.ask]} />
      </div>
    </div>
  );
}

function Ready({ data: d, api }: Props<'ready'>) {
  return <Board d={d} api={api} />;
}

function Show({ data: d, api }: Props<'sign'>) {
  // locked in at once, not only when the server says so
  const [picked, setPicked] = useState<ColorId | null>(null);
  const mine = d.mine ?? picked;
  const pick = (color: ColorId) => {
    if (mine || d.answer) return;
    api.vibrate(15);
    setPicked(color);
    api.send({ a: 'pick', no: d.no, color });
  };
  useEffect(() => {
    if (d.answer && !api.audience) api.vibrate(d.mine === d.answer ? [30, 30, 40] : 220);
  }, [d.answer]);
  return <Board d={d} api={api} mine={mine} pick={mine || d.answer ? null : pick} />;
}

function Board({
  d,
  api,
  mine = null,
  pick = null,
}: {
  d: V<'ready'> | V<'sign'>;
  api: Api;
  mine?: ColorId | null;
  pick?: ((c: ColorId) => void) | null;
}) {
  const wide = useWide();
  const show = d.screen === 'sign' ? d : null;
  useKeys(
    {
      choice: (i) => {
        const k = show?.keys[i];
        if (k) pick?.(k.color);
      },
    },
    !!pick,
  );
  const board = (
    <div class={wide ? 'str-board strp wide' : 'str-board strp'}>
      <Progress stage={d.stage} n={d.n} total={d.total} />
      <AskSign ask={d.ask} />
      <SignBoard sign={show?.sign ?? null} />
      <div class="str-foot">
        {show?.answer ? (
          <Result d={show} api={api} />
        ) : mine ? (
          <div class="str-result">{api.t('stroop.player.locked')}</div>
        ) : show ? (
          <TimerBar endsAt={show.endsAt} />
        ) : null}
      </div>
      <Keys
        keys={show?.keys ?? null}
        blanks={d.screen === 'ready' ? d.buttons : 0}
        mine={mine}
        answer={show?.answer}
        numbers={wide}
        onPick={pick}
      />
    </div>
  );
  if (!wide) return board;
  return (
    <WideFrame
      cls="str-wide"
      fill
      stage={board}
      table={
        <WideTable
          api={api}
          title={api.t('common.standings')}
          rows={[...d.rows]
            .sort((a, b) => b.score - a.score)
            .map((r) => ({
              pid: r.pid,
              score: api.fmt(r.score),
              note: r.right ? `+${r.points}` : undefined,
            }))}
        />
      }
    />
  );
}

/** How it went: the time and points, or what went wrong. */
function Result({ d, api }: { d: V<'sign'>; api: Api }) {
  const { t } = api;
  const me = d.rows.find((r) => r.pid === api.me()?.id);
  if (!me?.right)
    return (
      <div class="str-result bad">{t(me?.done ? 'stroop.player.wrong' : 'stroop.player.late')}</div>
    );
  return (
    <div class="str-result good">
      {t('stroop.player.right', { s: secs(me.ms ?? 0) })} <b>+{me.points}</b>
      {d.streak > 1 && <small>{t('stroop.player.streak', { n: d.streak })}</small>}
    </div>
  );
}

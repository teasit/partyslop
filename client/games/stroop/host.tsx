import { useEffect } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, IntroBar, TimerBar } from '/js/ui/components.js';
import { Scores } from '/js/ui/scores.js';
import { STAGES } from '/shared/games/stroop.js';
import { AskSign, Keys, Progress, SignBoard, secs } from './sign.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { Row, StroopHostView, StroopTypes } from '/shared/games/stroop.js';

type Api = HostApi<StroopTypes>;
type Ev = GamePart<StroopTypes, 'hostEvent'>;
type View = StroopHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/stroop/stroop.css');

/** TV of "Blaumacher": the sign, big, and who already pressed. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      stage: screen(Stage),
      ready: screen(Ready),
      sign: screen(Show),
      scores: screen(Scores),
    },
    { cls: 'str-tv', keepOut: '.str-sign, .str-ask, .str-players' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="stroop"
      endsAt={d.endsAt}
      rules={[1, 2, 3].map((n) => t(`stroop.intro.rule${n}`))}
      info={t('stroop.intro.info', { signs: d.signs })}
    />
  );
}

function Stage({ data: d, api }: Props<'stage'>) {
  const { t, audio } = api;
  useMusic('tension', { intensity: 0.1 });
  useEffect(() => audio.whoosh(), []);
  return (
    <div class="str-stage">
      <Progress stage={d.stage} />
      <h1>{t(`stroop.stages.${d.stage}.name`)}</h1>
      <p>{t(`stroop.stages.${d.stage}.rule`)}</p>
      <div class="str-example">
        <SignBoard sign={d.example} cls="small" />
        <div>
          <div class="muted">
            {t(`stroop.question.${d.ask}`)} {t('stroop.example')}
          </div>
          <Keys keys={d.keys} answer={d.example[d.ask]} />
        </div>
      </div>
      <IntroBar endsAt={d.endsAt} />
    </div>
  );
}

function Ready({ data: d, api }: Props<'ready'>) {
  return <Board d={d} api={api} />;
}

function Show({ data: d, api }: Props<'sign'>) {
  const { audio } = api;
  useEffect(() => {
    // later stages and signs sound more urgent
    audio.setIntensity(Math.min(1, ((d.stage - 1) * d.total + d.n) / (STAGES * d.total)));
    audio.flip();
  }, []);
  useGameEvent<Ev>(() => audio.pop());
  useEffect(() => {
    if (d.answer) (d.fastest ? audio.ding : audio.buzzer).call(audio);
  }, [d.answer]);
  return <Board d={d} api={api} />;
}

/** The board stays the same from "get ready" to the solution, so nothing jumps. */
function Board({ d, api }: { d: V<'ready'> | V<'sign'>; api: Api }) {
  const show = d.screen === 'sign' ? d : null;
  const over = !!show?.answer;
  const fast = show?.fastest ? d.rows.find((r) => r.pid === show.fastest) : null;
  return (
    <div class="str-board">
      <div class="str-head">
        <Progress stage={d.stage} n={d.n} total={d.total} />
      </div>
      <AskSign ask={d.ask} />
      <SignBoard sign={show?.sign ?? null} />
      <div class="str-foot">
        {over ? (
          <div class={`str-result ${fast ? 'good' : 'bad'}`}>
            {fast ? <Fastest row={fast} api={api} /> : api.t('stroop.nobody')}
          </div>
        ) : show ? (
          <TimerBar endsAt={show.endsAt} />
        ) : null}
      </div>
      <Players rows={d.rows} over={over} api={api} />
    </div>
  );
}

function Fastest({ row, api }: { row: Row; api: Api }) {
  return <>{api.t('stroop.fastest', { name: api.player(row.pid).name, s: secs(row.ms ?? 0) })}</>;
}

/** Everybody's face and score: ✔ once they pressed, then how it went. */
function Players({ rows, over, api }: { rows: Row[]; over: boolean; api: Api }) {
  return (
    <div class={`str-players${rows.length > 8 ? ' many' : ''}`}>
      {rows.map((r) => {
        const cls = over ? (r.right ? 'right' : 'wrong') : r.done ? 'done' : '';
        return (
          <div key={r.pid} class={`str-player ${cls}`}>
            <div class="str-face">
              <Face
                p={api.player(r.pid)}
                size={rows.length > 8 ? 32 : 44}
                pose={over ? (r.right ? 'happy' : 'sad') : 'idle'}
              />
            </div>
            <div class="str-name">{api.player(r.pid).name}</div>
            <div class="str-note">
              {!over
                ? r.done
                  ? '✔'
                  : api.fmt(r.score)
                : r.right
                  ? `+${r.points}`
                  : r.done
                    ? '✘'
                    : '–'}
            </div>
          </div>
        );
      })}
    </div>
  );
}

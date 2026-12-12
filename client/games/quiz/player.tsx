import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { GameIcon } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtAnswer } from '/js/common/i18n.js';
import type { QuizPlayerView, QuizTypes } from '/shared/games/quiz.js';

type Api = PlayerApi<QuizTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<QuizTypes, 'playerEvent'>;
type View = QuizPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/quiz/quiz.css');

/** Phone controller for the Schätzomat (and Preisfieber). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      question: screen(Question),
      reveal: screen(Reveal),
      scores: screen(Scores),
      wait: screen(Wait),
    },
    { fallback: screen(Wait) },
  );
}

function Intro({ data, api }: Props<'intro'>) {
  const { t } = api;
  const ns = data.ns || 'quiz';
  return (
    <div class="p-center qp">
      <GameIcon id={ns} size={80} icon={data.icon} />
      <div class="qp-big">{t('quiz.player.getReady')}</div>
      <div class="panel">
        <ol class="qp-rules">
          <li>{t(`${ns}.intro.rule1`)}</li>
          <li>
            {t(`${ns}.intro.rule3`, { closest: data.points.closest, second: data.points.second })}
          </li>
          <li>{t(`${ns}.intro.rule4`, { exact: data.points.exactBonus })}</li>
        </ol>
      </div>
      <div class="muted">{t('quiz.player.watchScreen')}</div>
    </div>
  );
}

const MAX_LEN = 14;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '±', '0', ','];

function Question({ data, api }: Props<'question'>) {
  const { t, fmt, vibrate } = api;
  const [entry, setEntry] = useState({ input: '', negative: false });
  const [sent, setSent] = useState(data.submitted);
  const [tooLate, setTooLate] = useState(false);
  const submitted = sent || data.submitted;
  const left = useTimeLeft(data.endsAt);

  const value = () => {
    if (!entry.input) return null;
    const n = Number((entry.negative ? '-' : '') + entry.input.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const pretty = () => {
    const { input, negative } = entry;
    if (!input) return '';
    const [int, dec] = input.split(',');
    const intFmt = data.year ? int || '0' : fmt(Number(int || '0'));
    return `${negative ? '−' : ''}${intFmt}${dec !== undefined ? `,${dec}` : ''}`;
  };
  const press = (k: string) => {
    if (submitted) return;
    vibrate(6);
    setEntry(({ input, negative }) => {
      if (k === '⌫') input = input.slice(0, -1);
      else if (k === '±') negative = !negative;
      else if (k === ',') {
        if (!input.includes(',')) input = `${input || '0'},`;
      } else if (input.length < MAX_LEN) input = input === '0' ? k : input + k;
      return { input, negative };
    });
  };
  const send = () => {
    const v = value();
    if (v === null || submitted) return;
    setSent(true);
    vibrate([30, 30, 60]);
    api.send({ a: 'answer', value: v });
  };
  // time is almost up: send the number that is typed in but not sent yet
  const latest = useRef({ send, submitted, value });
  latest.current = { send, submitted, value };
  useSignalEffect(() => {
    const ms = left.ms.value;
    const x = latest.current;
    if (ms > 0 && ms < 700 && !x.submitted && x.value() !== null) x.send();
    else if (ms <= 0 && !x.submitted) setTooLate(true);
  });
  // 📳 buzz shortly before the end if there is no answer yet
  useEffect(() => {
    api.attention(submitted ? null : { key: data.key, endsAt: data.endsAt });
  }, [submitted, data.key, data.endsAt]);

  if (tooLate && !submitted)
    return (
      <div class="qp">
        <div class="p-center">
          <div class="qp-big">{t('quiz.player.tooLate')}</div>
        </div>
      </div>
    );
  const shown = data.submitted && data.value != null ? fmtAnswer(data.value, data.year) : pretty();
  return (
    <div class="qp">
      <div class="qp-round">
        <span>{t('quiz.round', { n: data.round, total: data.rounds })}</span>
      </div>
      <div class="qp-timer">
        <div style={left.bar} />
      </div>
      <div class="qp-question">{data.text}</div>
      {submitted ? (
        <div class="p-center qp-sent">
          <div class="qp-big pop-in">{t('quiz.player.sent')}</div>
          <div class="panel center">
            <div class="muted">{t('quiz.player.yourGuess')}</div>
            <div class="title">{`${shown}${data.unit ? ` ${data.unit}` : ''}`}</div>
          </div>
          <div class="muted blink">{t('quiz.player.waitOthers')}</div>
        </div>
      ) : (
        <>
          <div class="qp-display">
            <span class="val">{pretty()}</span>
            <span class="cursor" />
            {data.unit && <span class="unit">{data.unit}</span>}
          </div>
          <div class="keypad">
            {KEYS.map((k) => (
              <button class={k === '±' || k === ',' ? 'btn fn' : 'btn'} onClick={() => press(k)}>
                {k}
              </button>
            ))}
            <button class="btn fn" onClick={() => press('⌫')} style={{ gridColumn: '1 / 2' }}>
              ⌫
            </button>
            <button
              class="btn send"
              onClick={send}
              disabled={value() === null}
              style={{ gridColumn: '2 / 4' }}
            >
              {t('quiz.player.send')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Reveal({ data, api }: Props<'reveal'>) {
  const { t, fmt, points, vibrate } = api;
  const unit = data.unit ? ` ${data.unit}` : '';
  const m = data.mine;
  useOnce(() => {
    if (m?.exact) vibrate([80, 40, 80, 40, 200]);
    if (m && m.points > 0 && !m.exact) vibrate([50, 30, 50]);
  });
  if (!m)
    return (
      <div class="p-center qp">
        <div class="qp-big">{t('quiz.player.noAnswer')}</div>
        <div class="panel qp-result">
          <div>{t('quiz.player.correct')}</div>
          <div class="v">{`${fmtAnswer(data.correct, data.year)}${unit}`}</div>
        </div>
      </div>
    );
  return (
    <div class="p-center qp">
      {m.exact && <div class="qp-big pop-in">{t('quiz.exact')}</div>}
      <div class={m.points ? 'qp-points pop-in' : 'qp-points pop-in zero'}>{`+${m.points}`}</div>
      <div class="muted">{points(m.points)}</div>
      <div class="panel qp-result">
        <div>{t('quiz.player.correct')}</div>
        <div class="v">{`${fmtAnswer(data.correct, data.year)}${unit}`}</div>
        <div>{t('quiz.player.yourAnswer')}</div>
        <div class="v">{`${fmtAnswer(m.value, data.year)}${unit}`}</div>
        <div>{''}</div>
        <div class="muted" style={{ textAlign: 'right' }}>
          {m.exact ? '' : t(m.over ? 'quiz.over' : 'quiz.off', { n: fmt(m.diff) })}
        </div>
      </div>
      <div class="chip">
        {m.over ? t('quiz.player.tooHigh') : t('quiz.player.placeRound', { n: m.place })}
      </div>
    </div>
  );
}

function Scores({ data, api }: Props<'scores'>) {
  const { t } = api;
  return (
    <div class="p-center qp">
      {data.rank ? (
        <div class="qp-big">{t('quiz.player.rank', { rank: data.rank, total: data.players })}</div>
      ) : null}
      <div class="title">{t('quiz.player.total', { n: data.score })}</div>
      {data.delta ? <div class="qp-points pop-in">{`+${data.delta}`}</div> : null}
      <div class="muted blink">{t('quiz.player.wait')}</div>
    </div>
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return (
    <div class="p-center">
      <div class="muted blink">{api.t('quiz.player.wait')}</div>
    </div>
  );
}

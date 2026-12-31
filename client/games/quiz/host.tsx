import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useComputed, useSignal, useSignalEffect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { sleep } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Emoji, Face, GameIcon } from '/js/ui/components.js';
import { IntroTeams } from '/js/ui/teams.js';
import { useEverySecond, useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import { fmtAnswer } from '/js/common/i18n.js';
import type { QuizGuess, QuizHostView, QuizTypes } from '/shared/games/quiz.js';

type Api = HostApi<QuizTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<QuizTypes, 'hostEvent'>;
type View = QuizHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/quiz/quiz.css');

/**
 * Host screen of the "Schätzomat" (and of "Preisfieber": ns 'price'). Receives views from
 * server/games/quiz and renders intro / question / reveal / scores.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      question: screen(Question),
      reveal: screen(Reveal),
      scores: screen(Scores),
    },
    {
      cls: 'quiz',
      onDestroy: () => api.audio.fadeOutMusic(0.3),
    },
  );
}

// ------------------------------------------------------------------ helpers

function Header({
  api,
  data,
  children,
}: {
  api: Api;
  data: { round: number; rounds: number; set?: { icon: string; title: string } };
  children?: ComponentChildren;
}) {
  const { t } = api;
  return (
    <div class="q-header">
      <div class="chip round">{t('quiz.round', { n: data.round, total: data.rounds })}</div>
      {data.set && (
        <div class="chip set">
          <Emoji e={data.set.icon} size={26} />
          {data.set.title}
        </div>
      )}
      <div class="grow" />
      {children}
    </div>
  );
}

function questionSize(text: string) {
  const n = text.length;
  if (n < 50) return '2.4rem';
  if (n < 90) return '2rem';
  if (n < 140) return '1.7rem';
  return '1.4rem';
}

/** Counts `set` up from 0 to `to` (eased), then resolves. */
function animateNumber(
  set: (text: string) => void,
  to: number,
  fmt: (n: number) => string,
  ms = 900,
): Promise<void> {
  const start = performance.now();
  const decimals = Math.min(3, (String(to).split('.')[1] || '').length);
  return new Promise((resolve) => {
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - p) ** 3;
      const v = to * eased;
      set(fmt(p < 1 ? Number(v.toFixed(decimals)) : to));
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

// -------------------------------------------------------------------- intro

function Intro({ data, api }: Props<'intro'>) {
  const { t } = api;
  useMusic('thinking');
  const p = data.points;
  const ns = data.ns || 'quiz';
  const left = useTimeLeft(data.endsAt);
  return (
    <div class="intro center-screen">
      <div class="q-logo">
        <GameIcon id={ns} size={72} icon={data.icon} />
        <h1>{t(`${ns}.name`)}</h1>
      </div>
      <div class="muted tagline">{t(`${ns}.tagline`)}</div>
      <div class="panel rules">
        <h2>{t('quiz.intro.title')}</h2>
        <ol>
          <li class="slide-up">{t(`${ns}.intro.rule1`)}</li>
          <li class="slide-up" style={{ animationDelay: '.6s' }}>
            {t(`${ns}.intro.rule2`)}
          </li>
          <li class="slide-up" style={{ animationDelay: '1.2s' }}>
            {t(`${ns}.intro.rule3`, { closest: p.closest, second: p.second })}
          </li>
          <li class="slide-up" style={{ animationDelay: '1.8s' }}>
            {t(`${ns}.intro.rule4`, { exact: p.exactBonus })}
          </li>
        </ol>
      </div>
      <IntroTeams api={api} />
      <div class="chip info">
        {t('quiz.intro.info', { rounds: data.rounds, time: data.answerTime })}
      </div>
      <div class="intro-bar">
        <div class="intro-bar-fill" style={left.fill} />
      </div>
      <div class="blink title ready">{t('quiz.intro.ready')}</div>
    </div>
  );
}

// ----------------------------------------------------------------- question

const SEGMENTS = 24;

/** The big countdown: seconds and a bar of segments over the whole answer time. */
function Countdown({ api, data }: { api: Api; data: V<'question'> }) {
  const { audio } = api;
  const left = useTimeLeft(data.endsAt);
  const total = data.endsAt - data.startedAt;
  const frac = useComputed(() => left.ms.value / total);
  const lit = useComputed(() => Math.ceil(frac.value * SEGMENTS));
  const tone = useComputed(() => (frac.value < 0.2 ? ' red' : frac.value < 0.5 ? ' yellow' : ''));
  const urgent = useComputed(() =>
    left.seconds.value <= 5 && left.ms.value > 0 ? 'timer urgent' : 'timer',
  );
  // the countdown music builds up with the clock; the buzzer when the time is up
  const buzzed = useRef(false);
  useSignalEffect(() => {
    audio.setIntensity(1 - frac.value);
    if (left.ms.value <= 0 && !buzzed.current) {
      buzzed.current = true;
      audio.stopMusic();
      audio.buzzer();
    }
  });
  useEffect(
    () => () => {
      if (!buzzed.current) audio.stopMusic();
    },
    [],
  );
  useEverySecond(left, (sec) => {
    if (sec <= 10 && sec > 0) audio.tick(sec <= 5);
  });
  return (
    <div class={urgent}>
      <div class="timer-num">{left.seconds}</div>
      <Segments lit={lit.value} tone={tone.value} />
    </div>
  );
}

function Segments({ lit, tone }: { lit: number; tone: string }) {
  return (
    <div class="timer-bar">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <div class={`seg${i < lit ? ' on' : ''}${tone}`} />
      ))}
    </div>
  );
}

function Question({ data: d, api }: Props<'question'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0);
    // the countdown builds up with the clock – every question the next track
    audio.playMusic('countdown');
    document.body.classList.add('focus');
    return () => {
      document.body.classList.remove('focus');
      audio.setIntensity(0);
    };
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'answered') audio.submit();
  });
  // who answered since the last view pops in
  const seen = useRef(new Set<string>());
  const before = useMemo(() => seen.current, [d]);
  const answered = new Set(d.answered);
  useLayoutEffect(() => {
    seen.current = answered;
  }, [d]);
  return (
    <>
      <Header api={api} data={d} />
      <div class="q-main">
        <div class="panel q-panel pop-in">
          <div class="q-text" style={{ fontSize: questionSize(d.text) }}>
            {d.text}
          </div>
          {d.unit && <div class="q-unit">{t('quiz.answerIn', { unit: d.unit })}</div>}
        </div>
        <Countdown api={api} data={d} />
      </div>
      <div class="q-footer">
        <div class="answer-faces">
          {d.waiting.map((pid) => {
            const p = api.player(pid);
            const done = answered.has(pid);
            return (
              <div
                class={`answer-face${done ? ' done' : ''}${done && !before.has(pid) ? ' pop-in' : ''}`}
              >
                <Face p={p} size={56} />
                <div class="n">{p.name}</div>
                {done && <div class="tick">✔</div>}
              </div>
            );
          })}
        </div>
        <div class="answered-count">
          {t('quiz.answered', { n: answered.size, total: d.waiting.length })}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------- reveal

function niceDomain(correct: number, guesses: QuizGuess[]): [number, number] {
  const diffs = guesses.map((g) => g.diff).sort((a, b) => a - b);
  const med = diffs.length ? diffs[Math.floor((diffs.length - 1) / 2)] : 0;
  const limit = Math.max(med * 4, Math.abs(correct) * 0.15, 1);
  const inliers = guesses.filter((g) => g.diff <= limit);
  let lo = Math.min(correct, ...inliers.map((g) => g.value));
  let hi = Math.max(correct, ...inliers.map((g) => g.value));
  if (hi - lo < 1e-9) {
    lo -= Math.max(1, Math.abs(correct) * 0.1);
    hi += Math.max(1, Math.abs(correct) * 0.1);
  }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

/** The reveal, step by step: drum roll, the answer counts up, the flag, the guesses worst → best. */
interface Steps {
  revealed: boolean;
  flag: boolean;
  markers: boolean;
  /** rows shown, counted from the last (worst) */
  rows: number;
  best: boolean;
}

function Reveal({ data, api }: Props<'reveal'>) {
  const { t, audio, fmt } = api;
  const unit = data.unit ? ` ${data.unit}` : '';
  const num = useSignal('?');
  const [s, setS] = useState<Steps>({
    revealed: false,
    flag: false,
    markers: false,
    rows: 0,
    best: false,
  });
  const step = (change: Partial<Steps>) => setS((x) => ({ ...x, ...change }));

  // ------- number line: markers sorted by value, stacked where they'd overlap
  const [lo, hi] = niceDomain(data.correct, data.guesses);
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const markers = useMemo(() => {
    const levels: number[] = [];
    return [...data.guesses]
      .sort((a, b) => a.value - b.value)
      .map((g) => {
        const x = pos(g.value);
        let lvl = 0;
        while (levels[lvl] !== undefined && x - levels[lvl] < 5.5) lvl++;
        levels[lvl] = x;
        return { g, x, lvl, out: g.value < lo ? '◀' : g.value > hi ? '▶' : null };
      });
  }, []);
  // ------- list rows (best first, revealed worst → best)
  const rows: (QuizGuess | string)[] = [...data.guesses, ...data.missing];
  const compact = rows.length > 6;

  useEffect(() => {
    let alive = true;
    audio.fadeOutMusic(0.3);
    (async () => {
      audio.drumroll(1.5);
      await sleep(1600);
      if (!alive) return;
      step({ revealed: true });
      await animateNumber(
        (v) => (num.value = v),
        data.correct,
        (n) => fmtAnswer(n, data.year),
        800,
      );
      if (!alive) return;
      audio.ding();
      step({ flag: true });
      await sleep(500);
      if (!alive) return;
      step({ markers: true });
      const wait = Math.max(220, Math.min(550, 4000 / Math.max(1, rows.length)));
      for (let i = rows.length - 1; i >= 0; i--) {
        if (!alive) return;
        const g = rows[i];
        step({ rows: rows.length - i });
        if (typeof g !== 'string' && g.exact) audio.achievement();
        else if (typeof g !== 'string' && g.place === 1) audio.coin();
        else audio.blip();
        await sleep(wait);
      }
      if (alive) step({ best: true });
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <Header api={api} data={data} />
      <div class="reveal-q">{data.text}</div>
      <div class={s.revealed ? 'answer-box revealed' : 'answer-box'}>
        <div class="correct-label">{t('quiz.correctIs')}</div>
        <div class="answer">
          <span class="answer-num">{num}</span>
          <span class="answer-unit">{unit}</span>
        </div>
      </div>
      {data.guesses.length ? (
        <div class="numline">
          <div class="numline-axis" />
          {markers.map(({ g, x, lvl, out }) => (
            <div
              class={`marker${s.markers ? ' show' : ''}${s.best && g.place === 1 ? ' best' : ''}`}
              style={{ left: `${x}%`, bottom: `${1.2 + lvl * 4.2}vh` }}
            >
              <Face p={api.player(g.pid)} size={40} />
              {out && <div class="out">{out}</div>}
            </div>
          ))}
          {s.flag && (
            <div class="quiz-flag pop-in" style={{ left: `${pos(data.correct)}%` }}>
              <div class="quiz-flag-label">{`★ ${fmtAnswer(data.correct, data.year)}`}</div>
              <div class="quiz-flag-pole" />
            </div>
          )}
        </div>
      ) : (
        <div class="no-answers">{t('quiz.noAnswers')}</div>
      )}
      <div class={compact ? 'guess-list compact' : 'guess-list'}>
        {rows.map((g, i) => {
          const shown = i >= rows.length - s.rows;
          const vis = shown ? ' slide-up' : ' hidden';
          if (typeof g === 'string') {
            const p = api.player(g);
            return (
              <div class={`guess-row missing${vis}`}>
                <div class="place">–</div>
                <Face p={p} size={40} />
                <div class="gname">{p.name}</div>
                <div class="gval">{t('quiz.noAnswer')}</div>
                <div class="gdiff" />
                <div class="gpts zero">0</div>
              </div>
            );
          }
          const p = api.player(g.pid);
          return (
            <div
              class={`guess-row${g.place === 1 ? ' best' : ''}${g.exact ? ' exact' : ''}${g.over ? ' over' : ''}${vis}`}
            >
              <div class="place">{g.over ? '✕' : `${g.place}.`}</div>
              <Face p={p} size={40} />
              <div class="gname">{p.name}</div>
              <div class="gval">{`${fmtAnswer(g.value, data.year)}${unit}`}</div>
              <div class="gdiff">
                {g.exact
                  ? t('quiz.exact')
                  : g.over
                    ? t('quiz.over', { n: fmt(g.diff) })
                    : t('quiz.off', { n: fmt(g.diff) })}
              </div>
              <div class={g.points ? 'gpts' : 'gpts zero'}>{g.points ? `+${g.points}` : '0'}</div>
            </div>
          );
        })}
      </div>
      {data.info ? (
        <div class={s.best ? 'panel info slide-up' : 'panel info hidden'}>
          <Emoji e="💡" size={32} />
          <span>{data.info}</span>
        </div>
      ) : (
        ''
      )}
    </>
  );
}

// ------------------------------------------------------------------- scores

function Scores({ data, api }: Props<'scores'>) {
  const { t, audio } = api;
  const max = Math.max(1, ...data.standings.map((s) => s.score));
  const compact = data.standings.length > 8;
  // the bars grow to the new score one after the other
  const [grown, setGrown] = useState(0);
  useEffect(() => {
    const timers = data.standings.map((_, i) => setTimeout(() => setGrown(i + 1), 700 + i * 80));
    audio.playMusic('thinking');
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <>
      <Header api={api} data={data} />
      <h1 class="center standings-title">
        {data.last ? t('quiz.finalStandings') : t('quiz.standings')}
      </h1>
      <div class={compact ? 'standings cols2' : 'standings'}>
        {data.standings.map((s, i) => {
          const p = api.player(s.pid);
          const score = i < grown ? s.score : s.score - s.delta;
          return (
            <div
              class={`stand-row${compact ? ' compact' : ''} slide-up`}
              style={{ animationDelay: `${i * 0.08}s` }}
            >
              <div class="place">{`${s.rank}.`}</div>
              <Face p={p} size={compact ? 36 : 48} />
              <div class="sname">{p.name}</div>
              <div class="bar">
                <div
                  class="bar-fill"
                  style={{ width: `${(score / max) * 100}%`, background: p.color }}
                />
              </div>
              <div class="sc">{String(score)}</div>
              {s.delta ? (
                <div class="delta pop-in" style={{ animationDelay: `${0.8 + i * 0.08}s` }}>
                  {`+${s.delta}`}
                </div>
              ) : (
                <div class="delta none" />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

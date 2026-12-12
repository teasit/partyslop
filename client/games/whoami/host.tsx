import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Avatar, Emoji, Face } from '/js/ui/components.js';
import { useEverySecond, useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { Guess, WhoAmIHostView, WhoAmITypes } from '/shared/games/whoami.js';

type Api = HostApi<WhoAmITypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<WhoAmITypes, 'hostEvent'>;
type View = WhoAmIHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/whoami/whoami.css');

const MYSTERY_COLOR = '#7b6cc0';

/** Host screen of "Wer bin ich?". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), reveal: screen(Reveal) },
    {
      cls: 'whoami',
      onDestroy: () => api.audio.setIntensity(0),
      keepOut: '.wa-figure, .wa-board-box',
    },
  );
}

// ------------------------------------------------------------------ helpers

function Mystery({ scale }: { scale: number }) {
  return (
    <Avatar
      p={{ color: MYSTERY_COLOR }}
      pose="idle"
      scale={scale}
      hd={4}
      head="mystery"
      cls="wa-mystery"
    />
  );
}

/** Letter tiles. mask: array of chars (null = hidden). */
function NameBoard({
  mask,
  revealAll = false,
  fresh = null,
}: {
  mask: (string | null)[];
  revealAll?: boolean;
  fresh?: number | null;
}) {
  // tiles as big as possible while the longest word still fits into the middle column
  const longest = Math.max(
    ...mask
      .map((ch) => ch ?? '_')
      .join('')
      .split(' ')
      .map((w) => [...w].length),
    1,
  );
  const words: { ch: string | null; i: number }[][] = [[]];
  mask.forEach((ch, i) => {
    if (ch === ' ') words.push([]);
    else words[words.length - 1].push({ ch, i });
  });
  return (
    <div class="wa-board" style={{ '--tile': `${Math.max(1.6, Math.min(4.2, 30 / longest))}vw` }}>
      {words.map((w) => (
        <div class="wa-word">
          {w.map(({ ch, i }) =>
            ch === null || /[\p{L}\p{N}]/u.test(ch) ? (
              <div
                key={i}
                class={`wa-tile${ch === null ? ' covered' : ''}${revealAll ? ' gold' : ''}${fresh === i ? ' fresh' : ''}`}
                style={{ animationDelay: revealAll ? `${i * 0.06}s` : '' }}
              >
                {ch ?? ''}
              </div>
            ) : (
              <div key={i} class="wa-punct">
                {ch}
              </div>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

function Timer({ api, endsAt, text }: { api: Api; endsAt: number | null; text: string }) {
  const left = useTimeLeft(endsAt);
  useEverySecond(left, (sec) => {
    if (sec <= 3 && sec > 0) api.audio.tick(true);
  });
  return (
    <div class="wa-timer">
      <div class="wa-timer-bar">
        <div class="wa-timer-fill" style={left.width} />
      </div>
      <div class="wa-timer-label">{text}</div>
    </div>
  );
}

function hintSize(n: number) {
  if (n <= 2) return '2.3rem';
  if (n <= 4) return '2rem';
  return '1.75rem';
}

// -------------------------------------------------------------------- intro

function Intro({ data: d, api }: Props<'intro'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  const left = useTimeLeft(d.endsAt);
  return (
    <div class="center-screen wa-intro">
      <div class="wa-logo">
        <Mystery scale={4} />
        <h1>{t('whoami.name')}</h1>
      </div>
      <div class="muted tagline">{t('whoami.tagline')}</div>
      <div class="panel rules">
        <h2>{t('whoami.intro.title')}</h2>
        <ol>
          {[1, 2, 3, 4].map((n, i) => (
            <li class="slide-up" style={{ animationDelay: `${i * 0.6}s` }}>
              {t(`whoami.intro.rule${n}`)}
            </li>
          ))}
        </ol>
      </div>
      <div class="chip info">
        {t('whoami.intro.info', { figures: d.figures, time: d.hintTime })}
      </div>
      <div class="intro-bar">
        <div class="intro-bar-fill" style={left.fill} />
      </div>
    </div>
  );
}

// --------------------------------------------------------------------- play

function Header({
  api,
  d,
  children,
}: {
  api: Api;
  d: { figure: number; figures: number; set?: { icon: string; title: string } };
  children?: ComponentChildren;
}) {
  const { t } = api;
  return (
    <div class="wa-header">
      <div class="chip round">{t('whoami.figure', { n: d.figure, total: d.figures })}</div>
      {d.set && (
        <div class="chip">
          <Emoji e={d.set.icon} size={24} />
          {d.set.title}
        </div>
      )}
      {children}
      <div class="grow" />
    </div>
  );
}

function FeedItem({
  api,
  g,
  isNew = false,
  points = null,
}: {
  api: Api;
  g: Guess;
  isNew?: boolean;
  points?: number | null;
}) {
  const p = api.player(g.pid);
  // correct answers stay secret until the reveal (text is null while the figure runs)
  const text = g.text ?? `${api.t('whoami.solvedIt')}${points ? ` +${points}` : ''}`;
  return (
    <div class={`wa-guess${g.ok ? ' ok' : ' no'}${isNew ? ' pop-in' : ''}`}>
      <Face p={p} size={36} />
      <div class="wa-guess-body">
        <div class="wa-guess-name">{p.name}</div>
        <div class="wa-guess-text">{text}</div>
      </div>
      <div class="wa-guess-mark">{g.ok ? '✔' : '✘'}</div>
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'hint') audio.ding();
    else if (e.e === 'letters') audio.whoosh();
    else if (e.e === 'letter') audio.pop();
    else if (e.e === 'wrong') audio.buzzer();
    else if (e.e === 'solved') e.order === 0 ? audio.achievement() : audio.coin();
  });
  const letters = x.phase === 'letters';
  // what the previous view showed: new guesses pop in, the newest letter glows
  const seen = useRef<{ feed: number; mask: (string | null)[] | null }>({ feed: 0, mask: null });
  const { newFrom, fresh } = useMemo(() => {
    const prev = seen.current.mask;
    let fresh: number | null = null;
    if (letters && x.mask && prev)
      x.mask.forEach((ch, i) => {
        if (ch !== null && prev[i] === null) fresh = i;
      });
    return { newFrom: seen.current.feed, fresh };
  }, [x]);
  useLayoutEffect(() => {
    seen.current = { feed: x.feed.length, mask: letters && x.mask ? x.mask : seen.current.mask };
  }, [x]);
  useEffect(() => {
    audio.setIntensity(
      letters
        ? Math.min(
            1,
            0.5 +
              0.5 * (1 - x.lettersLeft / Math.max(1, x.mask?.filter((c) => c !== ' ').length || 1)),
          )
        : Math.min(0.45, (x.step - 1) * 0.1),
    );
  });
  const start = Math.max(0, x.feed.length - 7);
  const pts = new Map((x.solved || []).map((r) => [r.pid, r.points]));
  const tried = new Set(x.tried);
  const solved = new Set((x.solved || []).map((r) => r.pid));
  return (
    <>
      <Header api={api} d={x}>
        <div class={letters ? 'chip wa-step last' : 'chip wa-step'}>
          {letters ? t('whoami.lastRound') : t('whoami.hintOf', { n: x.step, total: x.hintCount })}
        </div>
        <div class="chip wa-worth">
          {x.points === 1 ? t('whoami.worth1') : t('whoami.worth', { n: x.points })}
        </div>
      </Header>
      <div class="wa-main">
        <div class="wa-col left">
          <div class="wa-hints" style={{ '--hint-size': hintSize(x.hints.length) }}>
            {x.hints.map((hint, i) => (
              <div
                key={i}
                class={
                  i === x.hints.length - 1 && !letters
                    ? 'wa-hint slide-up latest'
                    : 'wa-hint slide-up'
                }
              >
                <div class="wa-hint-n">{t('whoami.hint', { n: i + 1 })}</div>
                <div class="wa-hint-text">{hint}</div>
              </div>
            ))}
          </div>
        </div>
        <div class="wa-col center">
          <div class={letters && x.mask ? 'wa-figure small' : 'wa-figure'}>
            <div class="wa-qmarks">
              {['?', '?', '?'].map((q, i) => (
                <span style={{ animationDelay: `${i * 0.9}s` }}>{q}</span>
              ))}
            </div>
            <Mystery scale={7} />
            <div class="wa-pedestal" />
          </div>
          <div class="wa-board-box">
            {letters && x.mask && <NameBoard mask={x.mask} fresh={fresh} />}
          </div>
        </div>
        <div class="wa-col right">
          <div class="wa-col-title">{t('whoami.guesses')}</div>
          <div class="wa-feed">
            {x.feed.slice(start).map((g, i) => (
              <FeedItem
                key={start + i}
                api={api}
                g={g}
                isNew={start + i >= newFrom}
                points={g.ok ? (pts.get(g.pid) ?? null) : null}
              />
            ))}
          </div>
        </div>
      </div>
      <div class="wa-bottom">
        <Timer
          api={api}
          endsAt={x.endsAt}
          text={
            letters
              ? t('whoami.nextLetter')
              : x.step < x.hintCount
                ? t('whoami.nextHint')
                : t('whoami.nameComing')
          }
        />
        <div class="wa-strip">
          {x.players.map((pid) => {
            const p = api.player(pid);
            const cls = solved.has(pid) ? ' solved' : tried.has(pid) ? ' tried' : '';
            return (
              <div class={`wa-pl${cls}`}>
                <Face p={p} size={44} />
                <div class="n">{p.name}</div>
                {solved.has(pid) ? (
                  <div class="ok">✔</div>
                ) : (
                  tried.has(pid) && <div class="x">✘</div>
                )}
              </div>
            );
          })}
          <div class="wa-tried">
            {solved.size
              ? t('whoami.solvedCount', { n: solved.size, total: x.players.length })
              : t('whoami.tried', { n: tried.size, total: x.players.length })}
          </div>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------- reveal

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio } = api;
  const winner = d.winner ? api.player(d.winner) : null;
  // drum roll, then the mystery head is replaced by the real face
  const [shown, setShown] = useState(false);
  useEffect(() => {
    audio.setIntensity(0);
    audio.stopMusic?.();
    audio.drumroll?.(1.2);
    const timer = setTimeout(() => {
      setShown(true);
      if (winner) audio.fanfare();
      else audio.sad();
    }, 1300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <div class="wa-main">
        <div class="wa-col left">
          <div class="wa-hints all" style={{ '--hint-size': hintSize(d.hints.length) }}>
            {d.hints.map((x, i) => (
              <div class="wa-hint">
                <div class="wa-hint-n">{t('whoami.hint', { n: i + 1 })}</div>
                <div class="wa-hint-text">{x}</div>
              </div>
            ))}
          </div>
        </div>
        <div class="wa-col center">
          <div class="wa-itwas">{t('whoami.itWas')}</div>
          <div class={shown ? 'wa-figure reveal flash' : 'wa-figure reveal'}>
            <div class="wa-flash" />
            {shown ? (
              <Avatar
                p={{ color: d.color, avatar: d.face }}
                pose={winner ? 'happy' : 'idle'}
                scale={7}
                hd={4}
              />
            ) : (
              <Mystery scale={7} />
            )}
            <div class="wa-pedestal" />
          </div>
          <div class="wa-board-box">
            <NameBoard mask={[...d.name]} revealAll />
          </div>
          <div class="wa-result">
            {shown &&
              (winner ? (
                <div class="wa-solvers">
                  {d.solvers.slice(0, 6).map((r, i) => {
                    const p = api.player(r.pid);
                    const when =
                      r.step > d.hintCount
                        ? t('whoami.afterLetters')
                        : t('whoami.afterHint', { n: r.step });
                    return (
                      <div
                        class={i === 0 ? 'wa-solver slide-up first' : 'wa-solver slide-up'}
                        style={{ animationDelay: `${0.2 + i * 0.25}s` }}
                      >
                        {i === 0 ? (
                          <Avatar p={p} pose="happy" scale={2} />
                        ) : (
                          <Face p={p} size={36} />
                        )}
                        <div class="wa-solver-name">
                          {i === 0 ? t('whoami.firstSolver', { name: p.name }) : p.name}
                        </div>
                        <div class="wa-solver-when">{when}</div>
                        <div class="wa-solver-pts">{`+${r.points}`}</div>
                      </div>
                    );
                  })}
                  {d.solvers.length > 6 && (
                    <div class="muted">{t('whoami.moreSolvers', { n: d.solvers.length - 6 })}</div>
                  )}
                </div>
              ) : (
                <div class="wa-nobody pop-in">{t('whoami.nobody')}</div>
              ))}
          </div>
        </div>
        <div class="wa-col right">
          {d.standings ? (
            <>
              <div class="wa-col-title">{t('whoami.standings')}</div>
              {d.standings.map((r) => {
                const p = api.player(r.pid);
                return (
                  <div class={r.pid === d.winner ? 'wa-stand hl' : 'wa-stand'}>
                    <span class="r">{`${r.rank}.`}</span>
                    <Face p={p} size={32} />
                    <span class="n">{p.name}</span>
                    <span class="s">{api.points(r.score)}</span>
                  </div>
                );
              })}
            </>
          ) : (
            <>
              <div class="wa-col-title">{t('whoami.guesses')}</div>
              <div class="wa-feed">
                {d.solvers.map((r) => (
                  <FeedItem
                    api={api}
                    g={{ pid: r.pid, ok: true, text: null, step: r.step }}
                    points={r.points}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import { SnakeStage, type Look } from './scene.js';
import {
  introRules,
  F_ALIVE,
  type SnakeHostEvent,
  type SnakeHostView,
  type SnakeTypes,
  type SnakeRow,
  type SnakeTick,
} from '/shared/games/snake.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { TickQueue } from '/js/common/ticks.js';
import { HOWTO } from './howto.js';

type Api = HostApi<SnakeTypes>;
type View = SnakeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/snake/snake.css');

/** kill feed lines on the TV */
const FEED_MAX = 5;
/** how often the ranking is re-drawn (ms) */
const BOARD_MS = 300;

/**
 * TV of Schlangengrube: the pit (round or a rectangle) on the left (as big as the screen is high), the live
 * ranking by length and the kill feed on the right; between the rounds the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnakeHostEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'snake', keepOut: '.sg-stage, .sg-side' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="snake"
      endsAt={d.endsAt}
      music="rave"
      rules={introRules(d).map(([k, p]) => t(`snake.intro.${k}`, p))}
      info={t('snake.intro.mode', { rounds: d.rounds })}
      howto={HOWTO}
    />
  );
}

// ------------------------------------------------------------------ the round

/** A line of the kill feed. */
type FeedLine = { n: number; pid: string; by: string | null; how: string; mass: number };

function Play({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('rave', { intensity: 0.35 });
  const lookOf = (pid: string): Look => {
    const p = api.player(pid);
    return {
      pid,
      name: p.name,
      color: p.color || '#3ee0d0',
      face: api.faceEl(p, 22, '', 'idle', { react: false }),
    };
  };
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<SnakeStage | null>(null);
  // ticks are played at the pace the server sent them (smooth on a jittery connection)
  const [ticks] = useState(() => new TickQueue<SnakeTick>(api.serverNow));
  useLayoutEffect(() => {
    const s = new SnakeStage(box.current!, d.arena, d.order.map(lookOf), d.food);
    s.feed = () => ticks.due();
    stage.current = s;
    return () => s.destroy();
  }, []);
  useLayoutEffect(() => {
    for (const pid of d.order) stage.current!.addSnake(lookOf(pid));
  }, [d]);

  // the ranking by length: re-drawn a few times a second, not with every tick
  const rows = useRef<SnakeRow[]>([]);
  const [kills, setKills] = useState<Record<string, number>>(() => ({ ...d.kills }));
  useLayoutEffect(() => {
    setKills((k) => {
      const out = { ...k };
      for (const [pid, n] of Object.entries(d.kills)) out[pid] = Math.max(out[pid] || 0, n);
      return out;
    });
  }, [d.kills]);
  const [, redraw] = useState(0);

  // the countdown before the round and the clock (signals: no re-render every 100 ms)
  const count = useSignal<{ text: string; cls: string }>({ text: '', cls: 'sg-count hidden' });
  const clock = useSignal('');
  const hot = useSignal(false);
  const cur = useRef(d);
  cur.current = d;
  useLayoutEffect(() => {
    let lastSec = -1;
    let boardAt = 0;
    const step = () => {
      const x = cur.current;
      const now = api.serverNow();
      const toGo = x.goAt - now;
      const c = count.value;
      if (toGo > 0) {
        const n = String(Math.ceil(toGo / 1000));
        if (c.text !== n || c.cls !== 'sg-count') {
          if (c.text !== n) audio.tick(true);
          count.value = { text: n, cls: 'sg-count' };
        }
      } else if (toGo > -700) {
        if (!c.cls.includes('go')) {
          count.value = { text: t('snake.board.go'), cls: 'sg-count go' };
          audio.ding();
        }
      } else if (!c.cls.includes('hidden')) count.value = { ...c, cls: `${c.cls} hidden` };
      const left = x.endsAt - now;
      clock.value = fmtClock(Math.min(left, x.endsAt - x.goAt));
      const s = Math.ceil(left / 1000);
      if (s !== lastSec && s <= 10 && s > 0 && toGo <= 0) {
        audio.tick(s <= 3);
        hot.value = true;
        audio.setIntensity(1);
      }
      lastSec = s;
      if (now - boardAt > BOARD_MS) {
        boardAt = now;
        redraw((n) => n + 1);
      }
    };
    const loop = setInterval(step, 100);
    return () => clearInterval(loop);
  }, []);

  const [feed, setFeed] = useState<FeedLine[]>([]);
  const feedN = useRef(0);
  const eatAt = useRef(0);
  useGameEvent<SnakeHostEvent>((e, now) => {
    if (e.e === 'tick') {
      rows.current = e.p;
      ticks.push(e, now);
      // a soft blip when somebody eats a big piece (not every pellet)
      if (e.fr.length >= 3 && performance.now() - eatAt.current > 250) {
        eatAt.current = performance.now();
        audio.blip();
      }
      return;
    }
    if (e.e === 'out') {
      const p = api.player(e.pid);
      stage.current?.burst(e.x, e.y, p.color || '#ffffff', Math.min(90, 20 + e.mass / 4));
      const line = { n: ++feedN.current, pid: e.pid, by: e.by, how: e.how, mass: e.mass };
      setFeed((f) => [line, ...f].slice(0, FEED_MAX));
      if (e.by) {
        const by = e.by;
        setKills((k) => ({ ...k, [by]: (k[by] || 0) + 1 }));
        audio.knock();
      } else audio.thud();
      if (e.mass >= 150) audio.noise({ t: 0, dur: 0.5, vol: 0.2, hp: 80, lp: 1400 });
    } else if (e.e === 'spawn') {
      audio.pop();
    }
  });

  const board = d.order
    .map((pid, i) => ({ pid, row: rows.current[i] }))
    .sort((p, q) => (q.row?.[3] ?? 0) - (p.row?.[3] ?? 0))
    .slice(0, 16);
  const name = (pid: string, size: number) => {
    const p = api.player(pid);
    return (
      <>
        <Face p={p} size={size} />
        <b style={{ color: p.color }}>{p.name}</b>
      </>
    );
  };
  return (
    <div class="sg-play">
      <div class="sg-stage-wrap" style={{ aspectRatio: `${d.arena.w} / ${d.arena.h}` }}>
        <div class="sg-stage" ref={box} />
        <div class={count.value.cls}>{count.value.text}</div>
      </div>
      <div class="sg-side">
        <div class="sg-top">
          <div class="sg-round">{t('snake.board.round', { n: d.round, total: d.rounds })}</div>
          <div class={hot.value ? 'sg-clock hot' : 'sg-clock'}>
            <Emoji e="⏱" size={16} cls="inline" /> <span>{clock}</span>
          </div>
        </div>
        <div class="sg-board-title">{t('snake.board.longest')}</div>
        <div class="sg-board">
          {board.map(({ pid, row }, i) => {
            const p = api.player(pid);
            const alive = row ? (row[4] & F_ALIVE) !== 0 : true;
            const cls = `sg-row${alive ? '' : ' dead'}${i === 0 && row?.[3] ? ' first' : ''}`;
            return (
              <div key={pid} class={cls} style={{ '--c': p.color }}>
                <span class="sg-rank">{`${i + 1}.`}</span>
                <Face p={p} size={22} />
                <span class="sg-name">{p.name}</span>
                {kills[pid] ? <span class="sg-kills">{`${kills[pid]}✖`}</span> : <span />}
                <span class="sg-len">{alive ? String(row?.[3] ?? 0) : '💀'}</span>
              </div>
            );
          })}
        </div>
        <div class="sg-feed">
          {feed.map((l) => (
            <div key={l.n} class="sg-feed-line">
              {l.by ? (
                <>
                  {name(l.by, 18)}
                  {' ✖ '}
                  {name(l.pid, 18)}
                  {l.mass >= 50 && <span class="sg-feed-mass">{` (${l.mass})`}</span>}
                </>
              ) : (
                <>
                  {name(l.pid, 18)}
                  {` ${t(
                    l.how === 'wall'
                      ? 'snake.board.wall'
                      : l.how === 'self'
                        ? 'snake.board.self'
                        : 'snake.board.crashed',
                  )}`}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ between the rounds

function Break({ data: d, api }: Props<'break'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.2);
    audio.chips(3);
  });
  const totals = Object.entries(d.totals).sort((a, b) => b[1] - a[1]);
  return (
    <div class="sg-break">
      <h2 class="sg-break-title">{t('snake.break.title', { n: d.round })}</h2>
      <div class="sg-break-body">
        <div class="panel sg-results">
          {d.results.map((r) => {
            const p = api.player(r.pid);
            return (
              <div
                class={r.place === 1 && r.mass > 0 ? 'sg-res first' : 'sg-res'}
                style={{ '--c': p.color }}
              >
                <span class="sg-res-place">{`${r.place}.`}</span>
                <Face p={p} size={28} />
                <span class="sg-res-name">{p.name}</span>
                <span class="sg-res-len">{t('snake.break.length', { n: r.mass })}</span>
                <span class="sg-res-kills">
                  {r.kills ? t('snake.break.kills', { n: r.kills }) : ''}
                </span>
                <span class="sg-res-pts">{`+${r.pts}`}</span>
              </div>
            );
          })}
        </div>
        <div class="panel sg-totals">
          <div class="sg-results-title">{t('snake.break.total')}</div>
          {totals.slice(0, 16).map(([pid, n], i) => (
            <div class="sg-tot">
              <span class="sg-tot-rank">{`${i + 1}.`}</span>
              <Face p={api.player(pid)} size={22} />
              <span class="sg-tot-name">{api.player(pid).name}</span>
              <span class="sg-tot-pts">{String(n)}</span>
            </div>
          ))}
        </div>
      </div>
      <div class="sg-next">{t(d.next === 'end' ? 'snake.break.end' : 'snake.break.next')}</div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

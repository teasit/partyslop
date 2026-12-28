import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import {
  CLEAN_PTS,
  ROPES,
  WARN_S,
  troubleText,
  type RopeHostEvent,
  type RopeHostView,
  type RopeTypes,
  type Trouble,
} from '/shared/games/rope.js';
import { howtoFor } from './howto.js';
import { RopeTv } from './tv.js';

type Api = HostApi<RopeTypes>;
type View = RopeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/rope/rope.css');

/** TV of Drahtseilakt: every walker from behind in split screen; between the rounds the results. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, RopeHostEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'hw', keepOut: '.hw-views, .hw-results' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="rope"
      endsAt={d.endsAt}
      music="tension"
      rules={[
        t(`rope.intro.rule1${d.control}`),
        t('rope.intro.rule2'),
        t('rope.intro.rule3'),
        t('rope.intro.rule4', { n: CLEAN_PTS }),
      ]}
      info={t('rope.intro.mode', { rounds: d.rounds, ropes: ROPES })}
      howto={howtoFor(d.control)}
    />
  );
}

// ------------------------------------------------------------------ the round

/** What lies over a walker's view: who it is, their place and the way to go. */
function Cell({ api, pid, home }: { api: Api; pid: string; home: number }) {
  const p = api.player(pid);
  return (
    <div class="hw-cell" style={{ '--c': p.color }}>
      <div class="hw-tag">
        <Face p={p} size={26} />
        <span class="hw-name">{p.name}</span>
        <span class="hw-place" />
      </div>
      <div class="hw-way">
        <i />
        {Array.from({ length: ROPES - 1 }, (_, i) => (
          <b style={{ left: `${((i + 1) / ROPES) * 100}%` }} />
        ))}
      </div>
      <div class="hw-shout">{api.t('rope.board.fell')}</div>
      {home > 0 && <div class="hw-home">{api.t('rope.board.home', { n: home })}</div>}
    </div>
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('tension', { intensity: 0.3 });
  const views = useRef<HTMLDivElement>(null);
  const cur = useRef(d);
  cur.current = d;
  const tv = useMemo(
    () =>
      new RopeTv({
        length: d.length,
        seed: d.seed,
        rows: d.rows,
        serverNow: api.serverNow,
        looks: d.order.map((pid) => {
          const p = api.player(pid);
          return { look: p, color: parseInt((p.color || '#ff4f9a').slice(1), 16) };
        }),
      }),
    [],
  );

  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const off = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const announce = (x: Trouble, wait: number) => {
    tv.trouble(x);
    setTrouble(x);
    clearTimeout(off.current);
    off.current = setTimeout(() => setTrouble(null), wait * 1000 + x.dur * 1000);
  };

  // the cells: texts and classes are only touched when something changed
  useLayoutEffect(() => {
    const box = views.current!;
    const unfill = tv.mv.fill(box, 8);
    if (d.trouble) announce(d.trouble, 0);
    const cells = [...box.querySelectorAll<HTMLElement>('.hw-cell')].map((el) => ({
      el,
      place: el.querySelector<HTMLElement>('.hw-place')!,
      way: el.querySelector<HTMLElement>('.hw-way i')!,
      was: '',
    }));
    const loop = setInterval(() => {
      const done = new Map(cur.current.finished.map(([pid], i) => [pid, i]));
      const { order } = cur.current;
      const way = order.map((pid, i) =>
        done.has(pid) ? 1e6 - done.get(pid)! : (tv.shown[i]?.d ?? 0),
      );
      cells.forEach((c, i) => {
        const s = tv.shown[i];
        if (!s) return;
        const place = way.filter((w) => w > way[i]).length + 1;
        const k = Math.max(0, Math.min(1, s.d / tv.course.goal));
        const now = `${place} ${k.toFixed(3)} ${s.fell > 0}`;
        if (now === c.was) return;
        c.was = now;
        c.place.textContent = order.length > 1 ? t('rope.board.place', { n: place }) : '';
        c.way.style.transform = `scaleX(${k.toFixed(3)})`;
        c.el.classList.toggle('fell', s.fell > 0);
      });
    }, 150);
    return () => {
      clearInterval(loop);
      clearTimeout(off.current);
      unfill();
      tv.destroy();
    };
  }, []);

  // the countdown and the clock (signals: no re-render)
  const count = useSignal({ text: '', cls: 'hw-count hidden' });
  const clock = useSignal('');
  const hot = useSignal(false);
  useLayoutEffect(() => {
    let lastSec = -1;
    const step = () => {
      const { goAt, endsAt } = cur.current;
      const now = api.serverNow();
      const toGo = goAt - now;
      const c = count.value;
      if (toGo > 0) {
        const n = String(Math.ceil(toGo / 1000));
        if (c.text !== n) {
          audio.tick(true);
          count.value = { text: n, cls: 'hw-count' };
        }
      } else if (toGo > -800) {
        if (!c.cls.includes('go')) {
          count.value = { text: t('rope.board.go'), cls: 'hw-count go' };
          audio.ding();
        }
      } else if (!c.cls.includes('hidden')) count.value = { text: '', cls: 'hw-count hidden' };
      const left = Math.min(endsAt - now, endsAt - goAt);
      clock.value = fmtClock(Math.max(0, left));
      const s = Math.ceil(left / 1000);
      hot.value = s <= 10;
      if (s !== lastSec && s <= 10 && s > 0) audio.tick(s <= 3);
      lastSec = s;
    };
    step();
    const loop = setInterval(step, 100);
    return () => clearInterval(loop);
  }, []);

  useGameEvent<RopeHostEvent>((e, now) => {
    if (e.e === 'tick') tv.push(e.t, e.p, now ?? api.serverNow());
    else if (e.e === 'trouble') {
      announce(e.x, WARN_S);
      if (e.x.kind === 'gust')
        audio.noise({ dur: WARN_S + e.x.dur, vol: 0.16 * Math.abs(e.x.power), hp: 250, lp: 1100 });
      else audio.alarm();
    } else if (e.e === 'fall') audio.oops();
    else if (e.e === 'home') {
      if (e.place === 1) audio.win();
      else audio.ding();
      if (e.place === 1) audio.setIntensity(0.9);
      tv.cheer(d.order.indexOf(e.pid));
    }
  });

  const home = new Map(d.finished.map(([pid], i) => [pid, i + 1]));
  const side =
    trouble?.kind === 'shake' ? 'shake' : trouble && trouble.power > 0 ? 'left' : 'right';
  return (
    <div class="hw-play">
      <div class="hw-top">
        <span class="hw-round">{t('rope.board.round', { n: d.round, total: d.rounds })}</span>
        <span class={hot.value ? 'hw-clock hot' : 'hw-clock'}>
          <Emoji e="⏱" size={16} cls="inline" /> <span>{clock}</span>
        </span>
        <span class={trouble ? `hw-warn ${side}` : 'hw-warn hidden'}>
          {trouble && (
            <>
              <Emoji e={side === 'shake' ? '〰️' : '💨'} size={22} cls="inline" />{' '}
              {t(troubleText(trouble))}
            </>
          )}
        </span>
      </div>
      <div class="hw-views pp-cells" ref={views}>
        {d.order.map((pid) => (
          <Cell key={pid} api={api} pid={pid} home={home.get(pid) ?? 0} />
        ))}
      </div>
      <div class={count.value.cls}>{count.value.text}</div>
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
  const total = new Map(d.standings.map((r) => [r.pid, r.score]));
  return (
    <div class="hw-break center-screen">
      <h2>{t('rope.break.title', { n: d.round })}</h2>
      <div class="panel hw-results">
        <div class="hw-res hw-head muted">
          <span class="hw-res-total">{t('rope.break.total')}</span>
        </div>
        {d.results.map((r) => {
          const p = api.player(r.pid);
          return (
            <div
              key={r.pid}
              class={r.time !== null && r.place === 1 ? 'hw-res first' : 'hw-res'}
              style={{ '--c': p.color }}
            >
              <span>{`${r.place}.`}</span>
              <Face p={p} size={30} />
              <span class="hw-res-name">{p.name}</span>
              <span>
                {r.time !== null
                  ? fmtClock(r.time * 1000)
                  : t('rope.break.ropes', { n: r.ropes, of: ROPES })}
              </span>
              <span class={r.falls ? 'hw-res-falls' : 'hw-res-clean'}>
                {r.falls > 1
                  ? t('rope.break.falls', { n: r.falls })
                  : t(r.falls ? 'rope.break.fall' : 'rope.break.clean')}
              </span>
              <span class="hw-res-pts">{`+${r.pts}`}</span>
              <span class="hw-res-total">{String(total.get(r.pid) ?? 0)}</span>
            </div>
          );
        })}
      </div>
      <div class="muted">{t(d.last ? 'rope.break.end' : 'rope.break.next')}</div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

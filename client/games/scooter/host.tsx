import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import {
  screen,
  useEmote,
  useGameEvent,
  useMusic,
  useOnce,
  type ScreenProps,
} from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import {
  ringWarning,
  type ScooterEvent,
  type ScooterHostView,
  type ScooterTypes,
} from '/shared/games/scooter.js';
import { HOWTO } from './howto.js';
import { Round, riderOf } from './round.js';
import { ScooterScene } from './scene.js';
import { ScooterSound } from './sound.js';

type Api = HostApi<ScooterTypes>;
type V<S extends ScooterHostView['screen']> = Extract<ScooterHostView, { screen: S }>;
type Props<S extends ScooterHostView['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/scooter/scooter.css');

const FEED_MAX = 4;

/**
 * TV of Autoscooter: the whole platform and the fair around it from straight above – the picture
 * never moves. On its right who is still up there; between the rounds the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<ScooterHostView, Api, ScooterEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'scooter' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="scooter"
      endsAt={d.endsAt}
      music="rave"
      rules={['rule1', 'rule2', 'rule3', ...(d.shrink ? ['rule4'] : [])].map((k) =>
        t(`scooter.intro.${k}`),
      )}
      info={t('scooter.intro.mode', { rounds: d.rounds })}
      howto={HOWTO}
    />
  );
}

// ------------------------------------------------------------------ the round

type FeedLine = { n: number; pid: string; by: string | null };

function Play({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('rave', { intensity: 0.35 });
  const box = useRef<HTMLDivElement>(null);
  const round = useRef<Round | null>(null);
  const [sound] = useState(() => new ScooterSound(audio));
  const [out, setOut] = useState<string[]>([]);
  const [kicks, setKicks] = useState(d.kicks);
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const feedN = useRef(0);
  const [won, setWon] = useState<string[] | null>(null);
  const count = useSignal('');
  const go = useSignal(false);
  const clock = useSignal('');
  const alarm = useSignal(false);

  useLayoutEffect(() => {
    const riders = d.order.map((pid) => riderOf((p) => api.player(p), pid));
    const scene = new ScooterScene({ parent: box.current!, view: 'top', r0: d.r0, riders });
    const r = (round.current = new Round(scene, d, api.serverNow));
    setOut([...r.out]);
    let sec = -1;
    scene.ready.then(() =>
      scene.stage.onFrame((dt) => {
        if (!scene.built) return;
        const now = r.t;
        r.frame(dt);
        scene.top();
        scene.tick(dt);
        sound.rings(now, r.view.shrink);
        // (signals: only what is new touches the page)
        const s = Math.ceil(-now);
        if (s !== sec) {
          if (s > 0) audio.tick(true);
          else if (s === 0 && sec > 0) audio.ding();
          sec = s;
        }
        go.value = now >= 0;
        count.value = now < 0 ? String(s) : now < 0.8 ? t('scooter.board.go') : '';
        clock.value = fmtClock(Math.max(0, now) * 1000);
        alarm.value = ringWarning(now, r.view.shrink) !== null;
      }),
    );
    return () => {
      scene.destroy();
      round.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    round.current?.update(d);
    setOut([...round.current!.out]);
    setKicks(d.kicks);
  }, [d]);

  useGameEvent<ScooterEvent>((e, now) => {
    round.current?.event(e, now);
    if (e.e === 'boost') sound.boost(e.n);
    else if (e.e === 'hit') sound.hit(e.v);
    else if (e.e === 'chip') sound.chip();
    else if (e.e === 'out') {
      sound.fall();
      setOut((o) => [...o, e.pid]);
      const { by } = e;
      if (by) setKicks((k) => ({ ...k, [by]: (k[by] || 0) + 1 }));
      setFeed((f) => [{ n: ++feedN.current, pid: e.pid, by }, ...f].slice(0, FEED_MAX));
      // two are left: it gets serious
      if (e.left === 2) audio.setIntensity(1);
    } else if (e.e === 'won') {
      setWon(e.pids);
      audio.win();
    }
  });
  useEmote((pid, emote) => !!round.current?.emote(pid, emote));

  // who is up there first, then those who fell, the last one first
  const board = [...d.order.filter((p) => !out.includes(p)), ...[...out].reverse()];
  return (
    <div class="as-play">
      <div class="as-3d" ref={box} />
      <div class="as-top">
        <span class="as-chip">{t('scooter.board.round', { n: d.round, total: d.rounds })}</span>
        <span class="as-chip">
          <Emoji e="⏱" size={16} cls="inline" /> {clock}
        </span>
      </div>
      <div class="as-side">
        {board.map((pid) => {
          const p = api.player(pid);
          return (
            <div
              key={pid}
              class={out.includes(pid) ? 'as-row out' : 'as-row'}
              style={{ '--c': p.color }}
            >
              <Face p={p} size={28} />
              <b class="as-name">{p.name}</b>
              {!!kicks[pid] && (
                <span class="as-kicks">
                  <Emoji e="💥" size={16} cls="inline" /> {kicks[pid]}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div class="as-feed">
        {feed.map((l) => (
          <div key={l.n} class="as-feed-line">
            {l.by && (
              <>
                <Who api={api} pid={l.by} /> <Emoji e="💥" size={18} cls="inline" />{' '}
              </>
            )}
            <Who api={api} pid={l.pid} />
            {!l.by && ` ${t('scooter.board.fell')}`}
          </div>
        ))}
      </div>
      {alarm.value && !won && <div class="as-alarm">{t('scooter.board.ring')}</div>}
      {count.value && <div class={go.value ? 'as-big go' : 'as-big'}>{count.value}</div>}
      {won && (
        <div class="as-won">
          {won.length === 1
            ? t('scooter.board.wins', { name: api.player(won[0]).name })
            : t('scooter.board.draw')}
        </div>
      )}
    </div>
  );
}

function Who({ api, pid }: { api: Api; pid: string }) {
  const p = api.player(pid);
  return (
    <>
      <Face p={p} size={20} /> <b style={{ color: p.color }}>{p.name}</b>
    </>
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
    <div class="as-break">
      <h2>{t('scooter.break.title', { n: d.round })}</h2>
      <div class="as-break-body">
        <div class="panel as-results">
          {d.results.map((r) => {
            const p = api.player(r.pid);
            return (
              <div
                key={r.pid}
                class={r.place === 1 ? 'as-res first' : 'as-res'}
                style={{ '--c': p.color }}
              >
                <span>{`${r.place}.`}</span>
                <Face p={p} size={32} />
                <b class="as-name">{p.name}</b>
                <span class="as-res-kicks">
                  {r.kicks ? t('scooter.break.kicks', { n: r.kicks }) : ''}
                </span>
                <span class="as-pts">{`+${r.pts}`}</span>
              </div>
            );
          })}
        </div>
        <div class="panel as-totals">
          <div class="as-totals-title">{t('scooter.break.total')}</div>
          {totals.slice(0, 10).map(([pid, n], i) => (
            <div key={pid} class="as-tot">
              <span>{`${i + 1}.`}</span>
              <Face p={api.player(pid)} size={24} />
              <span class="as-name">{api.player(pid).name}</span>
              <span class="as-pts">{n}</span>
            </div>
          ))}
        </div>
      </div>
      <div class="muted">{t(d.next === 'end' ? 'scooter.break.end' : 'scooter.break.next')}</div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

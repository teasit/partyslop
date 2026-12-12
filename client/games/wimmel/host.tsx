import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, Standings, TimerBar, useMount, useWidget } from '/js/ui/components.js';
import { sceneView } from './view.js';
import { markEl, Poster } from './poster.js';
import { MAX_MISSES } from '/shared/games/wimmel.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { WimmelHostView, WimmelTypes } from '/shared/games/wimmel.js';

type Api = HostApi<WimmelTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<WimmelTypes, 'hostEvent'>;
type View = WimmelHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/wimmel/wimmel.css');

/** TV of "Wimmelbild". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      wanted: screen(Wanted),
      search: screen(Search),
      reveal: screen(Reveal),
      scores: screen(Scores),
    },
    {
      cls: 'wimmel',
      onDestroy: () => api.audio.setIntensity(0),
      keepOut: '.wm-poster, .wm-scene-box',
    },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="wimmel"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4].map((n) => t(`wimmel.intro.rule${n}`))}
      info={t('wimmel.intro.info', { rounds: d.rounds, time: d.time })}
    />
  );
}

function Header({
  api,
  d,
  children,
}: {
  api: Api;
  d: { round: number; rounds: number };
  children?: ComponentChildren;
}) {
  return (
    <div class="g-header">
      <div class="chip round">{api.t('common.round', { n: d.round, total: d.rounds })}</div>
      {children}
    </div>
  );
}

function Wanted({ data: d, api }: Props<'wanted'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.fadeOutMusic(0.3);
    audio.ding();
  });
  return (
    <>
      <Header api={api} d={d}>
        <div class="chip">{t('wimmel.in', { map: t(`wimmel.maps.${d.map}`) })}</div>
      </Header>
      <div class="wm-wanted">
        <Poster look={d.look} scale={0} cls="big" text={false} />
        <div class="wm-remember blink">{t('wimmel.remember')}</div>
      </div>
      <TimerBar endsAt={d.endsAt} />
    </>
  );
}

function Search({ data: x, api }: Props<'search'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
    audio.setIntensity(0.3);
  });
  const view = useWidget(
    () => sceneView(x.scene),
    (v) => v.destroy(),
  );
  // the picture fits itself into its box (it measures its parent)
  const box = useMount<HTMLDivElement>(view.el);
  useLayoutEffect(() => view.setHint(x.hint), [x.hint]);
  useGameEvent<Ev>((e) => {
    if (e.e === 'found') audio.coin();
    else if (e.e === 'miss') audio.blip();
    else if (e.e === 'hint') {
      audio.ding();
      audio.setIntensity(0.6);
    }
  });
  const found = new Map(x.found.map((f, i) => [f.pid, i]));
  const out = new Set(x.out);
  const order = [...x.players].sort((a, b) => (found.get(a) ?? 99) - (found.get(b) ?? 99));
  return (
    <>
      <Header api={api} d={x} />
      <div class="wm-layout">
        <div class="wm-side">
          <Poster look={x.look} scale={0} cls="side" text={false} />
          <div class="wm-count">
            {t('wimmel.found', { n: x.found.length, total: x.players.length })}
          </div>
          <div class="wm-hintnote">{x.hint ? t('wimmel.hint') : ''}</div>
          <div class="wm-rows">
            {order.map((pid) => {
              const p = api.player(pid);
              const misses = x.misses[pid] ?? 0;
              const f = found.has(pid);
              return (
                <div key={pid} class={`wm-row${f ? ' found' : ''}${out.has(pid) ? ' out' : ''}`}>
                  <Face p={p} size={30} />
                  <span class="gname">{p.name}</span>
                  {f ? (
                    <span class="wm-ok">{found.get(pid) === 0 ? '🥇 ✓' : '✓'}</span>
                  ) : (
                    <span class="wm-tries">
                      {Array.from({ length: MAX_MISSES }, (_, i) => (
                        <i class={i < misses ? 'x' : undefined} />
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div class="wm-scene-box" ref={box} />
      </div>
      <TimerBar
        endsAt={x.endsAt}
        label
        onSecond={(s) => {
          if (s <= 5 && s > 0) audio.tick(s <= 3);
        }}
      />
    </>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio, fmt } = api;
  const view = useWidget(
    () => sceneView(d.scene),
    (v) => v.destroy(),
  );
  // the picture fits itself into its box (it measures its parent)
  const box = useMount<HTMLDivElement>(view.el);
  const sorted = [...d.results].sort(
    (a, b) => b.points - a.points || (a.ms ?? 1e9) - (b.ms ?? 1e9),
  );
  // the results come in one by one
  const [shown, setShown] = useState(0);
  const [nobody, setNobody] = useState(false);
  useEffect(() => {
    audio.fadeOutMusic(0.4);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    const center: [number, number] = [d.target.x + d.target.w / 2, d.target.y + d.target.h / 2];
    later(400, () => {
      audio.ding();
      view.spotlight(d.target);
      view.addMarker([center[0], d.target.y], markEl('wm-arrow', '▼'), 'arrow pop-in');
    });
    // where everybody locked in last (finders sit on the target, so only show misses)
    d.results
      .filter((r) => r.ms == null && r.pins.length)
      .forEach((r, i) =>
        later(900 + i * 120, () => {
          view.addMarker(
            r.pins[r.pins.length - 1],
            api.faceEl(api.player(r.pid), 26),
            'face pop-in',
          );
        }),
      );
    sorted.forEach((r, i) =>
      later(1200 + i * 250, () => {
        setShown(i + 1);
        if (r.points) audio.blip();
      }),
    );
    if (!d.results.some((r) => r.ms != null)) later(1200, () => setNobody(true));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <div class="wm-layout">
        <div class="wm-side">
          <Poster look={d.look} scale={0} cls="side" text={false} />
          <div class="wm-results">
            {nobody && <div class="muted">{t('wimmel.nobody')}</div>}
            {sorted.slice(0, shown).map((r) => {
              const p = api.player(r.pid);
              return (
                <div class="wm-row slide-up">
                  <Face p={p} size={30} />
                  <span class="gname">{p.name}</span>
                  <span class="muted">
                    {r.ms == null
                      ? t('wimmel.missed')
                      : t('wimmel.secs', { n: fmt(Math.round(r.ms / 100) / 10) })}
                  </span>
                  <b class={r.points ? undefined : 'zero'}>{`+${r.points}`}</b>
                </div>
              );
            })}
          </div>
        </div>
        <div class="wm-scene-box" ref={box} />
      </div>
    </>
  );
}

function Scores({ data: d, api }: Props<'scores'>) {
  return (
    <Standings
      api={api}
      standings={d.standings}
      title={api.t(d.last ? 'common.finalStandings' : 'common.standings')}
      label={(s) => api.fmt(s)}
    />
  );
}

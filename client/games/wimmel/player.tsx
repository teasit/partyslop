import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TimerBar, useMount, useWidget } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import { sceneView } from './view.js';
import { markEl, Poster, Sprite } from './poster.js';
import { MAX_MISSES } from '/shared/games/wimmel.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import type { PlayerApi } from '/js/common/api.js';
import type { WimmelPlayerView, WimmelTypes, XY } from '/shared/games/wimmel.js';

type Api = PlayerApi<WimmelTypes>;
type View = WimmelPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/wimmel/wimmel.css');

/** Phone of "Wimmelbild": zoom, tap the wanted person, lock in. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api>(
    root,
    api,
    {
      intro: screen(Intro),
      wait: screen(Wait),
      wanted: screen(Wanted),
      search: screen(Search),
      reveal: screen(Reveal),
      scores: screen(Scores),
    },
    { cls: 'wimmel', fallback: screen(Fallback) },
  );
}

function Fallback({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  const { t } = api;
  return <PlayerIntro game="wimmel" rules={[1, 2, 3, 4].map((n) => t(`wimmel.intro.rule${n}`))} />;
}

function Wait({ api }: Props<'wait'>) {
  return <PlayerMessage text={api.t('common.wait')} icon="🔍" />;
}

function Wanted({ data: d, api }: Props<'wanted'>) {
  const { t, vibrate } = api;
  useOnce(() => vibrate(30));
  return (
    <div class="g-col wm-p">
      <div class="g-top">
        <span>{t('common.round', { n: d.round, total: d.rounds })}</span>
        <span>{t(`wimmel.maps.${d.map}`)}</span>
      </div>
      <TimerBar endsAt={d.endsAt} />
      <div class="wm-pwanted">
        <Poster look={d.look} scale={10} cls="pop-in" />
        <div class="big blink">{t('wimmel.remember')}</div>
      </div>
    </div>
  );
}

function Search({ data: x, api }: Props<'search'>) {
  const { t, vibrate, fmt } = api;
  const [pin, setPin] = useState<XY | null>(null);
  // sent, until the server's answer (the next view)
  const [sentOn, setSentOn] = useState<V<'search'> | null>(null);
  const sending = sentOn === x;
  // frozen after a miss: the ice counts down, then it thaws by itself
  const frozen = useComputed(() => x.frozenUntil > serverClock.value).value;
  const iceSecs = useComputed(() =>
    String(Math.ceil(Math.max(0, x.frozenUntil - serverClock.value) / 1000)),
  );
  const locked = !!x.found || x.out;

  const latest = useRef({ locked, frozen, sending });
  latest.current = { locked, frozen, sending };
  const view = useWidget(
    () =>
      sceneView(x.scene, {
        interactive: true,
        onPin(xy) {
          const s = latest.current;
          if (s.locked || s.frozen || s.sending) return;
          vibrate(10);
          setPin(xy);
        },
      }),
    (v) => v.destroy(),
  );
  // the picture fits itself into its box (it measures its parent)
  const box = useMount<HTMLDivElement>(view.el);

  // a new miss takes the pin away; found: zoom in on it
  const seen = useRef({ misses: x.misses.length, found: !!x.found });
  useLayoutEffect(() => {
    if (x.misses.length > seen.current.misses) {
      seen.current.misses = x.misses.length;
      setPin(null);
      view.setPin(null);
      vibrate([80, 40, 80]);
    }
    if (x.found && !seen.current.found) {
      seen.current.found = true;
      vibrate([30, 30, 60, 30, 120]);
      view.focus(x.found.at, 6);
    }
  }, [x]);
  // the marks on the picture: drawn again only when they change
  const marks = JSON.stringify([x.misses, x.found?.at ?? null, x.out, pin]);
  useLayoutEffect(() => {
    view.clearMarkers();
    for (const m of x.misses) view.addMarker(m, markEl('wm-x', '✕'), 'miss');
    if (x.found) view.addMarker(x.found.at, markEl('wm-check', '✓'), 'hit pop-in');
    else if (pin && !x.out) view.setPin(pin);
  }, [marks]);
  useLayoutEffect(() => view.setHint(x.hint), [x.hint]);
  useEffect(() => {
    api.attention(locked ? null : { key: x.key, endsAt: x.endsAt });
  }, [locked, x.key, x.endsAt]);

  let status: { cls: string; text: string };
  if (x.found) status = { cls: 'wm-status', text: t('common.waitOthers') };
  else if (x.out) status = { cls: 'wm-status bad', text: t('wimmel.player.out') };
  else if (x.misses.length) {
    const left = MAX_MISSES - x.misses.length;
    status = {
      cls: 'wm-status bad',
      text: left === 1 ? t('wimmel.player.missLast') : t('wimmel.player.miss', { n: left }),
    };
  } else
    status = {
      cls: 'wm-status',
      text: x.hint ? t('wimmel.hint') : t(pin ? 'wimmel.player.pinned' : 'wimmel.player.tap'),
    };
  const lock = () => {
    if (!pin || locked || frozen || sending) return;
    setSentOn(x);
    vibrate(25);
    api.send({ a: 'lock', x: pin[0], y: pin[1] });
  };
  const wide = useWide();
  useKeys({ main: lock }, wide);
  const top = (
    <div class="g-top">
      <span>{t('common.round', { n: x.round, total: x.rounds })}</span>
      <div class="wm-tries">
        {Array.from({ length: MAX_MISSES }, (_, i) => (
          <i class={i < x.misses.length ? 'x' : undefined} />
        ))}
      </div>
    </div>
  );
  const scene = (
    <div class="wm-pscene" ref={box}>
      <div class="wm-mini">
        <Sprite look={x.look} scale={3} />
      </div>
      <div class="wm-zoom">
        <button class="btn ghost small" onClick={() => view.zoom(1.6)}>
          {t('wimmel.player.zoomIn')}
        </button>
        <button class="btn ghost small" onClick={() => view.zoom(0.625)}>
          {t('wimmel.player.zoomOut')}
        </button>
      </div>
      <div class={frozen ? 'wm-ice on' : 'wm-ice'}>
        <div class="wm-ice-text">{t('wimmel.player.frozen')}</div>
        <div class="wm-ice-secs">{iceSecs}</div>
      </div>
      <div class={x.found ? 'wm-banner on' : 'wm-banner'}>
        {x.found && (
          <>
            <div class="wm-banner-title">{t('wimmel.player.found')}</div>
            <div class="qp-points">{`+${x.found.points}`}</div>
            <div>
              {t('wimmel.player.foundIn', {
                secs: fmt(Math.round(x.found.ms / 100) / 10),
                place: x.found.place,
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
  const statusEl = (
    <div class={status.cls}>{x.out && !x.found ? <div>{status.text}</div> : status.text}</div>
  );
  const button = (
    <button
      class={locked ? 'btn green wm-lock hidden' : 'btn green wm-lock'}
      disabled={!pin || locked || frozen || sending}
      onClick={lock}
    >
      {t('wimmel.player.lock')}
    </button>
  );
  // a PC: the picture big, clicked right there (the wheel zooms); who I look for, my tries and the
  // button on the right
  if (wide)
    return (
      <WideFrame
        cls="wm-p wm-psearch"
        fill
        stage={scene}
        mine={
          <>
            {top}
            <TimerBar endsAt={x.endsAt} />
            <div class="wm-pwanted">
              <Poster look={x.look} scale={5} />
            </div>
            {statusEl}
            {button}
          </>
        }
      />
    );
  return (
    <div class="g-col wm-p wm-psearch">
      {top}
      <TimerBar endsAt={x.endsAt} />
      {scene}
      {statusEl}
      {button}
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, fmt, vibrate } = api;
  const view = useWidget(
    () => sceneView(d.scene, { interactive: true }),
    (v) => v.destroy(),
  );
  // the picture fits itself into its box (it measures its parent)
  const box = useMount<HTMLDivElement>(view.el);
  const m = d.mine;
  useLayoutEffect(() => {
    for (const p of m?.pins || [])
      if (m?.ms == null) view.addMarker(p, markEl('wm-x', '✕'), 'miss');
    view.spotlight(d.target);
    const raf = requestAnimationFrame(() =>
      view.focus([d.target.x + d.target.w / 2, d.target.y + d.target.h / 2], 5),
    );
    if (m?.ms != null) vibrate([60, 30, 60]);
    return () => cancelAnimationFrame(raf);
  }, []);
  if (useWide())
    return (
      <WideFrame
        cls="wm-p"
        fill
        stage={<div class="wm-pscene" ref={box} />}
        mine={
          <>
            {m && m.ms != null ? (
              <div class="qp-points pop-in">{`+${m.points}`}</div>
            ) : (
              <div class="big">{t('wimmel.player.notFound')}</div>
            )}
            {m && m.ms != null && (
              <div class="center">{t('wimmel.secs', { n: fmt(Math.round(m.ms / 100) / 10) })}</div>
            )}
          </>
        }
      />
    );
  return (
    <div class="g-col wm-p">
      {m && m.ms != null ? (
        <div class="qp-points pop-in">{`+${m.points}`}</div>
      ) : (
        <div class="big">{t('wimmel.player.notFound')}</div>
      )}
      {m && m.ms != null && (
        <div class="center">{t('wimmel.secs', { n: fmt(Math.round(m.ms / 100) / 10) })}</div>
      )}
      <div class="wm-pscene" ref={box} />
    </div>
  );
}

function Scores({ data: d, api }: Props<'scores'>) {
  const { t, fmt } = api;
  return (
    <div class="p-center">
      {d.rank ? (
        <div class="qp-big">{t('quiz.player.rank', { rank: d.rank, total: d.players })}</div>
      ) : null}
      <div class="title">{fmt(d.score ?? 0)}</div>
      {d.delta ? <div class="qp-points pop-in">{`+${d.delta}`}</div> : null}
      <div class="muted blink">{t('common.wait')}</div>
    </div>
  );
}

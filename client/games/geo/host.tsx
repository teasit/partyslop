import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import {
  DoneFaces,
  Face,
  HostIntro,
  Standings,
  TimerBar,
  useMount,
  useWidget,
} from '/js/ui/components.js';
import { mapView } from './map.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { GeoHostView, GeoTypes } from '/shared/games/geo.js';

type Api = HostApi<GeoTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<GeoTypes, 'hostEvent'>;
type View = GeoHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/geo/geo.css');

/** TV of "Kartenraten". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), guess: screen(Guess), reveal: screen(Reveal), scores: screen(Scores) },
    { cls: 'geo', onDestroy: () => api.audio.setIntensity(0) },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3].map((n) => t(`geo.intro.rule${n}`));
  if (d.mode === 'photo') rules.push(t('geo.intro.rule4'));
  return (
    <HostIntro
      game="geo"
      endsAt={d.endsAt}
      rules={rules}
      info={t('geo.intro.info', { rounds: d.rounds, time: d.time })}
    />
  );
}

function Header({ api, d }: { api: Api; d: { round: number; rounds: number } }) {
  return (
    <div class="g-header">
      <div class="chip round">{api.t('common.round', { n: d.round, total: d.rounds })}</div>
    </div>
  );
}

function Prompt({ api, d }: { api: Api; d: { photo: string | null; name: string | null } }) {
  const { t } = api;
  if (d.photo && !d.name)
    return (
      <div class="geo-prompt">
        <div class="geo-q">{t('geo.whereWas')}</div>
        <img class="px geo-photo pop-in" src={d.photo} alt="" />
      </div>
    );
  return (
    <div class="geo-prompt">
      <div class="geo-q">{t('geo.whereIs')}</div>
      <div class="geo-name pop-in">{d.name}</div>
      {d.photo && <img class="px geo-photo small" src={d.photo} alt="" />}
    </div>
  );
}

function Guess({ data: x, api }: Props<'guess'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
    audio.setIntensity(0.3);
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'done') audio.submit();
  });
  const map = useWidget(
    () => mapView(x.map),
    (m) => m.destroy(),
  );
  const box = useMount<HTMLDivElement>(map.el);
  const done = new Set(x.done);
  return (
    <>
      <Header api={api} d={x} />
      <div class="geo-layout">
        <div class="geo-side">
          <Prompt api={api} d={x} />
          <div>
            <DoneFaces
              players={x.players.map((pid) => api.player(pid))}
              done={(pid) => done.has(pid)}
            />
          </div>
          <div class="muted geo-count">
            {t('geo.done', { n: x.done.length, total: x.players.length })}
          </div>
        </div>
        <div class="geo-map-box" ref={box} />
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
  const { t, audio, faceEl, emojiImg, fmt } = api;
  const map = useWidget(
    () => mapView(d.map),
    (m) => m.destroy(),
  );
  const box = useMount<HTMLDivElement>(map.el);
  // the distances worst → best; every new row comes in on top
  const order = [...d.results].reverse();
  const [rows, setRows] = useState(0);
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    audio.fadeOutMusic(0.4);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    // pins drop in, then the flag, then the lines and distances (worst → best)
    d.results.forEach((r, i) =>
      later(300 + i * 150, () => {
        map.addMarker(r.xy, faceEl(api.player(r.pid), 30), 'face pop-in');
        audio.blip();
      }),
    );
    later(600 + d.results.length * 150, () => {
      audio.ding();
      map.addMarker(d.target, emojiImg('🚩', 40), 'flag pop-in');
      setFlag(true);
      order.forEach((r, i) =>
        later(500 + i * 380, () => {
          map.line(r.xy, d.target, api.player(r.pid).color);
          setRows(i + 1);
          if (r.points >= 900) audio.coin();
          else audio.blip();
        }),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <>
      <Header api={api} d={d} />
      <div class="geo-layout">
        <div class="geo-side">
          <div class="geo-prompt">
            <div class="geo-q">{t('geo.whereIs')}</div>
            <div class="geo-name">{d.name}</div>
            {d.photo && <img class="px geo-photo small" src={d.photo} alt="" />}
          </div>
          {d.info && <div class="muted geo-info">{d.info}</div>}
          <div class="geo-results">
            {order
              .slice(0, rows)
              .reverse()
              .map((r) => (
                <div key={r.pid} class="geo-row slide-up">
                  <Face p={api.player(r.pid)} size={32} />
                  <span class="gname">{api.player(r.pid).name}</span>
                  <span class="km">{t('geo.km', { n: fmt(r.km) })}</span>
                  <b class={r.points ? undefined : 'zero'}>+{r.points}</b>
                </div>
              ))}
            {flag && !d.results.length && <div class="muted">{t('geo.noGuesses')}</div>}
          </div>
        </div>
        <div class="geo-map-box" ref={box} />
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

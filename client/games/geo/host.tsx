import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { DoneFaces, Face, HostIntro, TimerBar, useMount, useWidget } from '/js/ui/components.js';
import { IntroTeams } from '/js/ui/teams.js';
import { GeoMap } from './map.js';
import { StreetBox } from './street-box.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { GeoHostView, GeoTypes, MapInfo } from '/shared/games/geo.js';
import { Scores } from '/js/ui/scores.js';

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
    { cls: 'geo' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3].map((n) => t(`geo.intro.rule${n}`));
  if (d.mode === 'street') rules.push(t('geo.intro.rule4'));
  if (d.mode === 'mixed') rules.push(t('geo.intro.ruleMixed'));
  return (
    <HostIntro
      game="geo"
      endsAt={d.endsAt}
      rules={rules}
      info={t('geo.intro.info', { rounds: d.rounds, time: d.time })}
    >
      <IntroTeams api={api} />
    </HostIntro>
  );
}

function Header({ api, d }: { api: Api; d: { round: number; rounds: number } }) {
  return (
    <div class="g-header">
      <div class="chip round">{api.t('common.round', { n: d.round, total: d.rounds })}</div>
    </div>
  );
}

function Prompt({ api, d }: { api: Api; d: { name: string | null } }) {
  const { t } = api;
  if (!d.name)
    return (
      <div class="geo-prompt">
        <div class="geo-name street pop-in">{t('geo.whereWas')}</div>
      </div>
    );
  return (
    <div class="geo-prompt">
      <div class="geo-q">{t('geo.whereIs')}</div>
      <div class="geo-name pop-in">{d.name}</div>
    </div>
  );
}

function EmptyMap({ map: info }: { map: MapInfo }) {
  const map = useWidget(
    () => new GeoMap(info),
    (m) => m.destroy(),
  );
  return <div class="geo-map-box" ref={useMount<HTMLDivElement>(map.el)} />;
}

function Guess({ data: x, api }: Props<'guess'>) {
  const { t, audio } = api;
  useMusic('thinking', { intensity: 0.3 });
  useGameEvent<Ev>((e) => {
    if (e.e === 'done') audio.submit();
  });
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
        {x.street ? (
          <StreetBox
            spot={x.street}
            spin
            loading={t('geo.loading')}
            ask={(page) => api.game({ a: 'sync', page })}
            onFail={(why) => api.game({ a: 'nostreet', key: x.key, why })}
          />
        ) : (
          <EmptyMap map={x.map} />
        )}
      </div>
      <TimerBar endsAt={x.endsAt} label tick />
    </>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio, faceEl, emojiImg, fmt } = api;
  const map = useWidget(
    () => new GeoMap(d.map),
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
      map.addMarker(d.target, emojiImg('🚩', 40), 'geo-flag pop-in');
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

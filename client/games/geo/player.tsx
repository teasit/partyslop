import { useEffect } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import {
  Face,
  PlayerIntro,
  PlayerMessage,
  TimerBar,
  useMount,
  useWidget,
} from '/js/ui/components.js';
import { TeamNote } from '/js/ui/teams.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import { GeoMap } from './map.js';
import { StreetBox } from './street-box.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { GeoPlayerView, GeoTypes, XY } from '/shared/games/geo.js';
import { PlayerScores, Points } from '/js/ui/scores.js';

type Api = PlayerApi<GeoTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<GeoTypes, 'playerEvent'>;
type View = GeoPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/geo/geo.css');

/** Phone of "Kartenraten": drop a pin on the map. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      guess: screen(Guess),
      reveal: screen(Reveal),
      scores: screen(PlayerScores),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  return (
    <PlayerIntro
      game="geo"
      rules={[1, 2, 3].map((n) => api.t(`geo.intro.rule${n}`))}
      before={<TeamNote api={api} />}
    />
  );
}

function Guess({ data: d, api }: Props<'guess'>) {
  const { t, vibrate } = api;
  const pin = useSignal<XY | null>(d.pin);
  const sent = useSignal(!!d.pin);
  // Street View over the map; loaded when it is first opened – without a TV that is right away
  const looking = useSignal(!!d.street && !d.pin && !api.room()?.tv);
  const looked = useSignal(looking.value);
  const map = useWidget(
    () => {
      const m = new GeoMap(d.map, {
        interactive: true,
        onPin(xy: XY) {
          if (sent.value) return;
          vibrate(10);
          pin.value = xy;
          m.setPin(xy);
        },
      });
      if (d.pin) m.setPin(d.pin);
      return m;
    },
    (m) => m.destroy(),
  );
  const box = useMount<HTMLDivElement>(map.el);
  useEffect(() => {
    api.attention(sent.value ? null : { key: d.key, endsAt: d.endsAt });
    if (sent.value) map.setPin(pin.value);
  }, [sent.value]);
  // team play: a teammate has set our pin
  useEffect(() => {
    if (!d.pin || sent.value) return;
    pin.value = d.pin;
    sent.value = true;
  }, [!!d.pin]);
  const confirm = () => {
    if (!pin.value || sent.value) return;
    vibrate([30, 30, 60]);
    api.send({ a: 'pin', x: pin.value[0], y: pin.value[1] });
    sent.value = true;
  };
  const wide = useWide();
  useKeys({ main: confirm }, wide);
  const top = (
    <div class="g-top">
      <span>{t('common.round', { n: d.round, total: d.rounds })}</span>
      <span>{d.name ? t('geo.whereIs') : t('geo.whereWas')}</span>
    </div>
  );
  const street = d.street;
  const look = !!street && looking.value;
  const what = street ? (
    <button
      class="btn ghost small geo-look"
      onClick={() => {
        looked.value = true;
        looking.value = !looking.value;
      }}
    >
      {t(look ? 'geo.player.map' : 'geo.player.look')}
    </button>
  ) : (
    <div class="geo-pname">{d.name}</div>
  );
  const mapEl = (
    <div class={look ? 'geo-map-wrap looking' : 'geo-map-wrap'} ref={box}>
      {street && looked.value && (
        <StreetBox
          spot={street}
          loading={t('geo.loading')}
          ask={(page) => api.send({ a: 'sync', page })}
          onFail={(why) => api.send({ a: 'nostreet', key: d.key, why })}
        />
      )}
      <div class="geo-zoom">
        <button class="btn ghost small" onClick={() => map.zoom(1.6)}>
          {t('geo.player.zoomIn')}
        </button>
        <button class="btn ghost small" onClick={() => map.zoom(0.625)}>
          {t('geo.player.zoomOut')}
        </button>
      </div>
    </div>
  );
  const status = (
    <div class="muted center geo-status">
      {sent.value ? t('common.waitOthers') : t(wide ? 'geo.player.clickMap' : 'geo.player.tapMap')}
    </div>
  );
  const button = (
    <button class="btn yellow geo-confirm" disabled={sent.value || !pin.value} onClick={confirm}>
      {sent.value ? t('geo.player.sent') : t('geo.player.confirm')}
    </button>
  );
  // a PC: the map big, clicked right there; the question and the button on the right
  if (wide)
    return (
      <WideFrame
        cls="geo-p"
        fill
        stage={mapEl}
        mine={
          <>
            {top}
            <TimerBar endsAt={d.endsAt} />
            {what}
            {status}
            {button}
          </>
        }
      />
    );
  return (
    <div class="g-col geo-p">
      {top}
      <TimerBar endsAt={d.endsAt} />
      {what}
      {mapEl}
      {status}
      {button}
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, fmt, vibrate, faceEl, emojiImg } = api;
  const map = useWidget(
    () => {
      const m = new GeoMap(d.map);
      m.addMarker(d.target, emojiImg('🚩', 28), 'geo-flag');
      // the others' pins too (as on the TV), mine with its line to the flag
      for (const r of d.results)
        if (r.pid !== d.mine?.pid) m.addMarker(r.xy, faceEl(api.player(r.pid), 18), 'face');
      if (d.mine) {
        m.addMarker(d.mine.xy, faceEl(api.player(d.mine.pid), 22), 'face');
        m.line(d.mine.xy, d.target, '#ffd23f');
      }
      return m;
    },
    (m) => m.destroy(),
  );
  const box = useMount<HTMLDivElement>(map.el);
  useOnce(() => {
    if (d.mine && d.mine.points >= 800) vibrate([60, 30, 60]);
  });
  // a PC: the map with every pin big, my points right, everybody's distance in the table
  if (useWide())
    return (
      <WideFrame
        cls="geo-p"
        fill
        stage={<div class="geo-map-wrap" ref={box} />}
        mine={
          <>
            <div class="geo-pname">{d.name}</div>
            {d.mine ? <Points n={d.mine.points} /> : <div class="big">{t('geo.player.noPin')}</div>}
            {d.mine && <div class="center">{t('geo.player.distance', { n: fmt(d.mine.km) })}</div>}
            {d.info && <div class="muted center">{d.info}</div>}
          </>
        }
        table={
          <WideTable
            api={api}
            rows={d.results.map((r) => ({
              pid: r.pid,
              score: `+${r.points}`,
              note: t('geo.player.distance', { n: fmt(r.km) }),
            }))}
          />
        }
      />
    );
  return (
    <div class="g-col geo-p">
      <div class="geo-pname">{d.name}</div>
      {d.mine ? <Points n={d.mine.points} /> : <div class="big">{t('geo.player.noPin')}</div>}
      {d.mine && <div class="center">{t('geo.player.distance', { n: fmt(d.mine.km) })}</div>}
      <div class="geo-map-wrap" ref={box} />
      {d.info && <div class="muted center">{d.info}</div>}
      <div class="geo-presults">
        {d.results.map((r, i) => (
          <div class={r.pid === d.mine?.pid ? 'geo-pres mine' : 'geo-pres'} key={r.pid}>
            <span>{`${i + 1}.`}</span>
            <Face p={api.player(r.pid)} size={20} />
            <span class="grow">{api.player(r.pid).name}</span>
            <span>{t('geo.player.distance', { n: fmt(r.km) })}</span>
            <b>{`+${r.points}`}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

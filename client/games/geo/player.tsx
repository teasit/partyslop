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
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import { mapView } from './map.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { GeoPlayerView, GeoTypes, XY } from '/shared/games/geo.js';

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
    { intro: screen(Intro), guess: screen(Guess), reveal: screen(Reveal), scores: screen(Scores) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  return <PlayerIntro game="geo" rules={[1, 2, 3].map((n) => api.t(`geo.intro.rule${n}`))} />;
}

function Guess({ data: d, api }: Props<'guess'>) {
  const { t, vibrate } = api;
  const pin = useSignal<XY | null>(d.pin);
  const sent = useSignal(!!d.pin);
  const map = useWidget(
    () => {
      const m = mapView(d.map, {
        interactive: true,
        onPin(xy: XY) {
          if (sent.value) return;
          vibrate(10);
          pin.value = xy;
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
  const what =
    d.photo && !d.name ? (
      <img class="px geo-pphoto" src={d.photo} alt="" />
    ) : (
      <div class="geo-pname">{d.name}</div>
    );
  const mapEl = (
    <div class="geo-map-wrap" ref={box}>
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
    <button class="btn green geo-confirm" disabled={sent.value || !pin.value} onClick={confirm}>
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
      const m = mapView(d.map);
      m.addMarker(d.target, emojiImg('🚩', 28), 'flag');
      // the others' pins too (as on the TV), mine with its line to the flag
      for (const r of d.results)
        if (r.pid !== d.mine?.pid) m.addMarker(r.xy, faceEl(api.player(r.pid), 18), 'face');
      if (d.mine) {
        m.addMarker(d.mine.xy, faceEl(api.me(), 22), 'face');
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
            {d.mine ? (
              <div class={d.mine.points ? 'qp-points pop-in' : 'qp-points pop-in zero'}>
                +{d.mine.points}
              </div>
            ) : (
              <div class="big">{t('geo.player.noPin')}</div>
            )}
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
      {d.mine ? (
        <div class={d.mine.points ? 'qp-points pop-in' : 'qp-points pop-in zero'}>
          +{d.mine.points}
        </div>
      ) : (
        <div class="big">{t('geo.player.noPin')}</div>
      )}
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

function Scores({ data: d, api }: Props<'scores'>) {
  const { t, fmt } = api;
  return (
    <div class="p-center">
      {d.rank && (
        <div class="qp-big">{t('quiz.player.rank', { rank: d.rank, total: d.players })}</div>
      )}
      <div class="title">{fmt(d.score ?? 0)}</div>
      {d.delta ? <div class="qp-points pop-in">+{d.delta}</div> : null}
      <div class="muted blink">{t('common.wait')}</div>
    </div>
  );
}

/**
 * Kart – the garage on a phone or PC, before every race: on the left everything a player can set
 * up on their kart, on the right the kart with them in it, seen from the front corner. "Ready" when
 * done; the race starts when all are (or when the time is up).
 *
 * A new option (a paint job, a horn …) is a field of `Car` (shared/games/kart.ts, checked by
 * `cleanCar`) and one entry in OPTIONS; what it changes on the kart belongs into `KartModel`, so the
 * race shows it, too.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ScreenProps } from '/js/ui/screen.js';
import { TimerBar } from '/js/ui/components.js';
import { usePageLayout } from '/js/ui/layout.js';
import { useWide } from '/js/ui/wide.js';
import { isPc } from '/js/common/device.js';
import { landscapeOnly } from '/js/common/landscape.js';
import type { PlayerApi } from '/js/common/api.js';
import type { Car, ClassRule, KartPlayerView, KartTypes } from '/shared/games/kart.js';
import { Kart, placeKart } from '/shared/games/kart/physics.js';
import { getTrack } from '/shared/games/kart/tracks.js';
import { loadCar, saveCar } from './car.js';
import { driversOf, KartScene } from './scene.js';

type GarageView = Extract<KartPlayerView, { screen: 'garage' }>;

interface Option {
  key: keyof Car;
  /** the choices; their texts: kart.garage.<key>.<value> and …<value>Info */
  values: Car[keyof Car][];
  /** only shown when … */
  when?: (o: { classes: ClassRule; pc: boolean }) => boolean;
}
const OPTIONS: Option[] = [
  { key: 'cls', values: ['easy', 'fast'], when: (o) => o.classes === 'free' },
  // (a PC is steered with its keys)
  { key: 'steer', values: ['touch', 'tilt'], when: (o) => !o.pc },
  { key: 'assist', values: [false, true] },
  { key: 'autoGas', values: [false, true] },
];

/** the camera: this far round from behind (rad: 45° from the front), and how far it sways */
const CORNER = Math.PI * 0.75;
const SWAY = 0.22;

/** The kart on the grid of the next track. */
function Showroom({ d, api, car }: { d: GarageView; api: PlayerApi<KartTypes>; car: Car }) {
  const box = useRef<HTMLDivElement>(null);
  const [k] = useState(() => new Kart());
  k.fast = car.cls === 'fast';
  useEffect(() => {
    const track = getTrack(d.track);
    const g = track.grid(0);
    placeKart(k, g.s, 0);
    const drivers = driversOf([d.me], d.teams, (pid) => api.player(pid));
    const scene = new KartScene({ parent: box.current!, track, drivers, me: d.me });
    let gone = false;
    let time = 0;
    void scene.ready.then(() => {
      if (gone) return;
      scene.stage.onFrame((dt) => {
        time += dt;
        scene.tick(dt);
        scene.setKart(d.me, k, dt);
        scene.chase(k, dt, { back: 3.3, high: 1.05, around: CORNER + SWAY * Math.sin(time * 0.5) });
      });
      box.current?.classList.add('on');
    });
    return () => {
      gone = true;
      scene.destroy();
    };
  }, [d.key]);
  return <div class="kt-show" ref={box} />;
}

export function Garage({ data: d, api }: ScreenProps<GarageView, PlayerApi<KartTypes>>) {
  const { t } = api;
  const wide = useWide();
  usePageLayout('whole', () => wide);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => landscapeOnly(root.current!), []);
  const [pc] = useState(isPc);
  // the kart of last time – the lobby's class wins
  const [car, setCar] = useState<Car>(() => {
    const own = loadCar() ?? d.car;
    return d.classes === 'free' ? own : { ...own, cls: d.classes };
  });
  useEffect(() => api.send({ a: 'car', car }), []);
  const pick = (next: Car) => {
    // (a class the lobby chose is not the player's choice)
    saveCar(d.classes === 'free' ? next : { ...next, cls: loadCar()?.cls ?? next.cls });
    setCar(next);
    api.send({ a: 'car', car: next });
    api.vibrate(8);
  };
  const ready = d.ready.includes(d.me);
  return (
    <div class="kt-garage" ref={root}>
      <div class="kt-gopts">
        <div class="kt-ghead">
          <b>{t('kart.garage.title')}</b>
          <span class="muted">
            {t('kart.board.race', { n: d.race, total: d.races })} · {t(`kart.track.${d.track}`)}
          </span>
        </div>
        <div class="kt-glist">
          {OPTIONS.filter((o) => !o.when || o.when({ classes: d.classes, pc })).map((o) => (
            <div class="kt-gopt" key={o.key} data-opt={o.key}>
              <div class="kt-glabel">{t(`kart.garage.${o.key}.title`)}</div>
              <div class="kt-gpick">
                {o.values.map((v) => (
                  <button
                    type="button"
                    key={String(v)}
                    class={car[o.key] === v ? 'btn tile pp-opt selected' : 'btn tile pp-opt'}
                    aria-pressed={car[o.key] === v}
                    onClick={() => pick({ ...car, [o.key]: v })}
                  >
                    {t(`kart.garage.${o.key}.${v}`)}
                  </button>
                ))}
              </div>
              <div class="kt-ginfo">{t(`kart.garage.${o.key}.${car[o.key]}Info`)}</div>
            </div>
          ))}
        </div>
      </div>
      <div class="kt-gshow">
        <Showroom d={d} api={api} car={car} />
        <div class="kt-gclass">{t(`kart.garage.cls.${car.cls}`)}</div>
        <div class="kt-gready">
          <TimerBar endsAt={d.endsAt} label tick />
          <button
            type="button"
            class={ready ? 'btn block ghost' : 'btn block green'}
            onClick={() => {
              api.audio.unlock();
              api.send({ a: 'ready', on: !ready });
            }}
          >
            {ready
              ? t('common.readyWaiting', { n: d.ready.length, total: d.order.length })
              : t('common.ready')}
          </button>
        </div>
      </div>
    </div>
  );
}

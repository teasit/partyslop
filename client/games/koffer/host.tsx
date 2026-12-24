import { useEffect } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { HostIntro, TimerBar } from '/js/ui/components.js';
import type { HostApi } from '/js/common/api.js';
import {
  introRules,
  type KofferEvent,
  type KofferHostView,
  type KofferTypes,
} from '/shared/games/koffer.js';
import { Bays, ResultList, resultTitle, useBays } from './field.js';
import { Countdown } from './countdown.js';

type Api = HostApi<KofferTypes>;
type View = KofferHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/koffer/koffer.css');

/** TV of "Übergepäck": every bay with its plane. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KofferEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(PlayScreen), result: screen(Result) },
    { cls: 'kf-tv', keepOut: '.kf-bay' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="koffer"
      endsAt={d.endsAt}
      music="sunny"
      rules={introRules(d).map((k) => t(`koffer.intro.${k}`, { n: d.goal }))}
      info={d.flights ? t('koffer.intro.info', { n: d.flights }) : t('koffer.intro.endless')}
    />
  );
}

function PlayScreen({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('sunny', { intensity: 0.2 });
  const bays = useBays(d);
  // the fuller the plane, the tenser the music
  const most = Math.max(...bays.map((b) => b.loaded)) / d.goal;
  useEffect(() => audio.setIntensity(0.2 + 0.7 * Math.min(1, most)), [most]);
  useGameEvent<KofferEvent>((e) => {
    if (e.e === 'rest') audio.knock();
    else if (e.e === 'load') {
      audio.whoosh();
      audio.coin();
    } else if (e.e === 'bulky') audio.buzzer();
    else if (e.e === 'takeoff') audio.win();
    else if (e.e === 'over') audio.alarm();
  });
  return (
    <>
      <div class="kf-top">
        <span>{d.flights ? t('koffer.flight', { n: d.flight, total: d.flights }) : ''}</span>
        {!d.flights && d.record > 0 && <span>{t('koffer.record', { n: d.record })}</span>}
      </div>
      <Bays d={d} bays={bays} api={api} />
      <Countdown goAt={d.goAt} api={api} tick={() => audio.tick(true)} go={() => audio.ding()} />
    </>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  useOnce(() => audio.chips(3));
  const points = d.bays[0].points;
  return (
    <div class="kf-break">
      <h1>{resultTitle(api, d)}</h1>
      {!d.flights && (
        <div class="chip info">
          {points > d.record
            ? t('koffer.result.newRecord', { n: points })
            : t('koffer.record', { n: d.record })}
        </div>
      )}
      <ResultList api={api} bays={d.bays} />
      {!d.last && (
        <div class="muted">{t('koffer.flight', { n: d.flight + 1, total: d.flights })}</div>
      )}
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

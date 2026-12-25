import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { DoneFaces, HostIntro, TimerBar } from '/js/ui/components.js';
import { roundEnd } from '/js/common/round-end.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import {
  KNIFE_MS,
  cutFood,
  shownAt,
  type Ends,
  type HalbeHostView,
  type HalbeTypes,
} from '/shared/games/halbe.js';
import type { Food } from '/shared/games/halbe-foods.js';
import { Board, CutBoard, Cuts, grade, introRules } from './board.js';
import { Garden } from './garden.js';

type Api = HostApi<HalbeTypes>;
type Ev = GamePart<HalbeTypes, 'hostEvent'>;
type View = HalbeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/halbe/halbe.css');

/** TV of "Halbe-Halbe": the food on a table in the garden, then everybody's cuts. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), aim: screen(Aim), result: screen(Result) },
    { cls: 'hh-tv', keepOut: '.hh-board, .hh-crews, .hh-verdict', scenery: '.hh-scene canvas' },
  );
}

/** What a cut looks like, next to the rules. */
const STEAK: Food = { kind: 'steak', seed: 5 };
const ENDS: Ends = [
  { x: 40, y: 12 },
  { x: 56, y: 88 },
];

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <>
      <Garden dim />
      <HostIntro
        game="halbe"
        endsAt={d.endsAt}
        music="sunny"
        rules={introRules(d)}
        aside={<Example />}
        info={t('halbe.intro.info', { rounds: d.rounds, time: d.cutTime })}
      />
    </>
  );
}

function Example() {
  return (
    <div class="hh-example">
      <CutBoard food={STEAK} cut={{ ends: ENDS, percent: cutFood(STEAK, ENDS), turn: 1 }} />
    </div>
  );
}

function Head({ d, api }: { d: V<'aim'> | V<'result'>; api: Api }) {
  const { t } = api;
  return (
    <div class="g-header">
      <span class="chip round">{t('halbe.round', { n: d.round, total: d.rounds })}</span>
      <span class="chip">{t(`halbe.foods.${d.food.kind}`)}</span>
    </div>
  );
}

function Aim({ data: d, api }: Props<'aim'>) {
  const { t, audio } = api;
  useMusic('sunny', { intensity: 0.2 });
  useOnce(() => audio.flip());
  useGameEvent<Ev>(() => audio.submit());
  return (
    <>
      <Garden />
      <Head d={d} api={api} />
      <div class="hh-table">
        <Board food={d.food} />
      </div>
      <div class="hh-crews">
        {d.crews.map((c, i) => (
          <div key={i} class="hh-card" style={{ '--c': c.color }}>
            {c.name && <span class="hh-name">{c.name}</span>}
            <DoneFaces players={c.members.map(api.player)} done={(pid) => c.done.includes(pid)} />
          </div>
        ))}
      </div>
      <TimerBar endsAt={d.endsAt} tick />
    </>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, audio } = api;
  useMusic('sunny', { intensity: 0.5 });
  useOnce(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    for (const c of d.crews) {
      at(shownAt(c.turn) - KNIFE_MS, () => audio.whoosh());
      at(shownAt(c.turn), () => audio.knock());
    }
    at(shownAt(d.crews.length - 1) + 300, () => {
      if (d.crews.length === 1) {
        const g = grade(d.crews[0].percent);
        if (g === 'bad') audio.oops();
        else if (g === 'fair') audio.pop();
        else audio.ding();
        return;
      }
      const best = d.crews.filter((c) => c.best);
      roundEnd(audio, {
        winners: best.flatMap((c) => c.members),
        players: d.crews.flatMap((c) => c.members).length,
        teamOf: (pid) => {
          const id = d.crews.findIndex((c) => c.name && c.members.includes(pid));
          return id < 0 ? undefined : { id };
        },
      });
    });
    return () => timers.forEach(clearTimeout);
  });
  const { record } = d;
  const score = d.crews[0].score;
  return (
    <>
      <Garden />
      <Head d={d} api={api} />
      <Cuts api={api} food={d.food} crews={d.crews} />
      {record !== null && (record > 0 || d.last) && (
        <div class="chip info hh-record">
          {d.last && score > record
            ? t('halbe.newRecord', { n: api.fmt(score) })
            : t('halbe.record', { n: api.fmt(record) })}
        </div>
      )}
    </>
  );
}

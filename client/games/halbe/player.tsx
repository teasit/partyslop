import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useAttention, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { PictureColumns } from '/js/ui/columns.js';
import { WideFrame, WideTable, useWide } from '/js/ui/wide.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  offBy,
  shownAt,
  type Crew,
  type HalbePlayerView,
  type HalbeTypes,
} from '/shared/games/halbe.js';
import { AimBoard, useKnife, type Knife } from './aim.js';
import { CrewTag, CutBoard, Cuts, grade, introRules, pair } from './board.js';
import { planksUrl } from './garden.js';

type Api = PlayerApi<HalbeTypes>;
type View = HalbePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/halbe/halbe.css');

/** Phone and PC of "Halbe-Halbe": my own board – no look at the TV needed. */
export function mount(root: HTMLElement, api: Api) {
  root.style.setProperty('--hh-planks', planksUrl());
  return screenRouter<View, Api>(
    root,
    api,
    { intro: screen(Intro), aim: screen(Aim), result: screen(Result) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d }: Props<'intro'>) {
  return <PlayerIntro game="halbe" rules={introRules(d)} />;
}

function Head({ d, api }: { d: V<'aim'> | V<'result'>; api: Api }) {
  const { t } = api;
  return (
    <div class="hh-head">
      <span>{t('halbe.round', { n: d.round, total: d.rounds })}</span>
      <b>{t(`halbe.foods.${d.food.kind}`)}</b>
    </div>
  );
}

/** The crews with their points, for the PC's side panel. */
function Table({ crews, api, note }: { crews: Crew[]; api: Api; note?: (i: number) => string }) {
  return (
    <WideTable
      api={api}
      title={api.t('common.standings')}
      rows={crews.map((c, i) => ({
        // a team by its name, a player alone by their face
        ...(c.name ? { name: c.name, color: c.color } : { pid: c.members[0] }),
        score: api.fmt(c.score),
        note: note?.(i) || undefined,
      }))}
    />
  );
}

function Aim({ data: d, api }: Props<'aim'>) {
  const { t } = api;
  const wide = useWide();
  const knife = useKnife(d.my, d.round, api);
  const due = knife.open.length > 0;
  useAttention(api, due ? { key: d.key, endsAt: d.endsAt } : null);
  const head = (
    <>
      <Head d={d} api={api} />
      <TimerBar endsAt={d.endsAt} label={!wide} />
    </>
  );
  const board = <AimBoard food={d.food} my={d.my} knife={knife} api={api} />;
  const controls = <Controls d={d} api={api} knife={knife} wide={wide} />;
  if (!wide)
    return (
      <PictureColumns
        cls="g-col hh-phone"
        head={head}
        picture={<div class="hh-wood">{board}</div>}
        controls={controls}
      />
    );
  return (
    <WideFrame
      cls="hh-wide"
      fill
      stage={
        <>
          {head}
          <div class="hh-table hh-wood">{board}</div>
        </>
      }
      mine={controls}
      table={
        <Table
          crews={d.crews}
          api={api}
          note={(i) =>
            d.crews[i].done.length === d.crews[i].members.length ? t('halbe.done') : ''
          }
        />
      }
    />
  );
}

/** The button – or what I'm waiting for. */
function Controls({ d, api, knife, wide }: { d: V<'aim'>; api: Api; knife: Knife; wide: boolean }) {
  const { t } = api;
  const { my } = d;
  if (!my) return <p class="hh-hint">{t('halbe.player.watch')}</p>;
  const me = api.me()?.id;
  const mate = my.held.find((p) => p && p !== me) ?? null;
  const name = mate ? api.player(mate).name : '';
  if (!my.mine.length) return <p class="hh-hint">{t('halbe.player.resting', { name })}</p>;
  if (!knife.open.length)
    return (
      <div class="hh-locked">
        <b>{t('halbe.player.locked')}</b>
        <p class="hh-hint">
          {mate && !my.locked.every(Boolean)
            ? t('halbe.player.waitPartner', { name })
            : d.crews.length > 1
              ? t('halbe.player.waitOthers')
              : ''}
        </p>
      </div>
    );
  return (
    <>
      <p class="hh-hint">
        {wide
          ? t(mate ? 'halbe.player.keysPair' : 'halbe.player.keys')
          : mate
            ? t('halbe.player.pair', { name })
            : t('halbe.player.single')}
      </p>
      <button class="btn primary big hh-lock" disabled={!knife.ready} onClick={knife.lock}>
        {t(mate ? 'halbe.player.lock' : 'halbe.player.cut')}
      </button>
    </>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t } = api;
  const wide = useWide();
  const me = api.me()?.id;
  const mine = d.crews.find((c) => c.members.includes(me ?? ''));
  // the audience looks at the best one
  const shown = mine ?? d.crews.reduce((a, b) => (b.turn > a.turn ? b : a));
  const all = shownAt(d.crews.length - 1);
  useOnce(() => {
    if (!mine) return;
    const good = mine.percent !== null && offBy(mine.percent) <= 1;
    const timer = setTimeout(() => api.vibrate(good ? [30, 30, 40] : 60), shownAt(mine.turn));
    return () => clearTimeout(timer);
  });
  const record = d.record !== null && (d.record > 0 || d.last) && (
    <p class="hh-hint hh-late" style={{ '--at': `${all + 500}ms` }}>
      {d.last && d.crews[0].score > d.record
        ? t('halbe.newRecord', { n: api.fmt(d.crews[0].score) })
        : t('halbe.record', { n: api.fmt(d.record) })}
    </p>
  );
  if (wide)
    return (
      <WideFrame
        cls="hh-wide"
        fill
        stage={
          <>
            <Head d={d} api={api} />
            <div class="hh-table hh-wood">
              <Cuts api={api} food={d.food} crews={d.crews} />
            </div>
          </>
        }
        table={
          <>
            <div class="hh-late" style={{ '--at': `${all + 500}ms` }}>
              <Table crews={[...d.crews].sort((a, b) => b.score - a.score)} api={api} />
            </div>
            {record}
          </>
        }
      />
    );
  const ranking = [...d.crews].sort((a, b) => b.turn - a.turn);
  return (
    <PictureColumns
      cls="g-col hh-phone"
      head={<Head d={d} api={api} />}
      picture={
        <div class="hh-wood">
          <CutBoard food={d.food} cut={shown} />
        </div>
      }
      controls={
        <>
          <div class="hh-verdict" style={{ '--at': `${shownAt(shown.turn) + 350}ms` }}>
            <span class={`hh-pair ${grade(shown.percent)}`}>
              {shown.percent === null ? t('halbe.missed') : pair(shown.percent)}
            </span>
            <span class="hh-gain">{t('halbe.points', { n: shown.points })}</span>
          </div>
          {d.crews.length > 1 && (
            <div class="hh-late hh-rank" style={{ '--at': `${all + 500}ms` }}>
              {ranking.map((c) => (
                <div
                  key={c.members[0]}
                  class={c === mine ? 'hh-row mine' : 'hh-row'}
                  style={{ '--c': c.color }}
                >
                  <CrewTag api={api} crew={c} size={24} faces={c.members.length > 1} />
                  <span class={`hh-pair ${grade(c.percent)}`}>
                    {c.percent === null ? '–' : pair(c.percent)}
                  </span>
                  <b>{api.fmt(c.score)}</b>
                </div>
              ))}
            </div>
          )}
          {record}
        </>
      }
    />
  );
}

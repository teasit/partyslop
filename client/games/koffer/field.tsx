/** What TV, PC and phone share: a bay with its canvas, who loads it, how full the plane is. */
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useGameEvent } from '/js/ui/screen.js';
import { Dom, Emoji, Face } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type {
  BayInfo,
  BayInfoState,
  BayResult,
  BayTick,
  KofferEvent,
  Play,
} from '/shared/games/koffer.js';
import { pieceArt } from './luggage.js';
import { BayStage, HEIGHT, stageWidth, type Side } from './stage.js';

type Api = Pick<BaseApi, 'player' | 'faceEl' | 't' | 'serverNow'>;

/**
 * How the bays are doing, kept up to date by the ticks. The luggage is the canvas's business
 * (`BayCanvas`): a pushed piece renders nothing here.
 */
export function useBays(d: Play): BayInfoState[] {
  const [bays, setBays] = useState<BayInfoState[]>(() => d.bays.map((b) => b.state));
  useLayoutEffect(() => setBays(d.bays.map((b) => b.state)), [d]);
  useGameEvent<KofferEvent>((e) => {
    if (e.e !== 'tick') return;
    const news = e.bays.filter((b) => Object.keys(b).some((k) => k !== 'bay' && k !== 'air'));
    if (news.length)
      setBays((old) =>
        old.map((b, i) =>
          merge(
            b,
            news.find((n) => n.bay === i),
          ),
        ),
      );
  });
  return bays;
}

const merge = (b: BayInfoState, news?: BayTick): BayInfoState =>
  news ? { ...b, ...news, next: { ...b.next, ...news.next } } : b;

/** The canvas of bay `i`. */
export function BayCanvas({
  d,
  i,
  api,
  side,
  left,
  me,
}: {
  d: Play;
  i: number;
  api: Api;
  side: Side;
  left?: boolean;
  me?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<BayStage | null>(null);
  useLayoutEffect(() => {
    const s = new BayStage(box.current!, {
      api,
      bay: d.bays[i],
      w: d.w,
      goal: d.goal,
      side,
      left,
      me,
      more: !d.flights,
    });
    stage.current = s;
    return () => s.destroy();
  }, []);
  // the whole view again: after a reconnect
  useLayoutEffect(() => stage.current!.set(d.bays[i].state), [d]);
  useGameEvent<KofferEvent>((e) => {
    const s = stage.current;
    if (!s) return;
    if (e.e === 'tick') {
      const news = e.bays.find((b) => b.bay === i);
      if (news) s.tick(news);
    } else if (!('bay' in e) || e.bay !== i) return;
    else if (e.e === 'rest') s.rest(e);
    else if (e.e === 'load') s.load(e.rows);
    else if (e.e === 'takeoff') s.takeoff();
    else s.close();
  });
  return (
    <div
      class="kf-stage"
      ref={box}
      style={{ '--kf-aspect': `${stageWidth(d.w, side)} / ${HEIGHT}` }}
    />
  );
}

/** A piece of luggage as a picture; `cell`: its size (px per cell). */
export function Luggage({ kind, cell }: { kind: number; cell: number }) {
  const art = useMemo(() => pieceArt(kind), [kind]);
  art.style.width = `${(art.width / 16) * cell}px`;
  return <Dom node={art} />;
}

/** The name of a bay: its team, or the player who loads it alone. */
export function bayName(api: Api, b: Pick<BayInfo | BayResult, 'name' | 'crew'>): string {
  return b.name ?? (b.crew.length === 1 ? api.player(b.crew[0]).name : api.t('koffer.together'));
}

/** How full the plane at the gate is. */
export function Fill({ loaded, goal }: { loaded: number; goal: number }) {
  const n = Math.min(loaded, goal);
  return (
    <div class="kf-fill">
      <i style={{ transform: `scaleX(${n / goal})` }} />
      <span>{`${n}/${goal}`}</span>
    </div>
  );
}

/** Above a bay: whose it is, the points, the plane, and what comes next for whom. */
export function BayHead({
  api,
  b,
  s,
  goal,
  me = '',
}: {
  api: Api;
  b: BayInfo;
  s: BayInfoState;
  goal: number;
  me?: string;
}) {
  return (
    <div class={`kf-head${b.crew.includes(me) ? ' mine' : ''}`} style={{ '--c': b.color }}>
      <div class="kf-head-row">
        <b class="kf-name">{bayName(api, b)}</b>
        <span class="kf-points">{s.points}</span>
      </div>
      <div class="kf-head-row">
        <Emoji e="✈️" size={20} />
        <Fill loaded={s.loaded} goal={goal} />
        {s.planes > 0 && <span class="kf-planes">{`×${s.planes}`}</span>}
      </div>
      <div class="kf-crew">
        {b.crew.map((pid) => (
          <div key={pid} class={pid === s.up ? 'kf-mate up' : 'kf-mate'}>
            <Face p={api.player(pid)} size={26} />
            <Luggage kind={s.next[pid]} cell={8} />
          </div>
        ))}
        {s.bulky > 0 && <span class="kf-bulky">{api.t('koffer.bulkyComing', { n: s.bulky })}</span>}
      </div>
    </div>
  );
}

/** All bays (`bays`: useBays) side by side – the TV, and a PC that plays (`me`: its own bay stands out). */
export function Bays({
  d,
  bays,
  api,
  me,
}: {
  d: Play;
  bays: BayInfoState[];
  api: Api;
  me?: string;
}) {
  const n = d.bays.length;
  const side: Side = n === 1 ? 'plane' : n === 2 ? 'tail' : 'hatch';
  return (
    <div class={`kf-bays n${n}`}>
      {d.bays.map((b, i) => (
        <div key={i} class={bays[i].over ? 'kf-bay over' : 'kf-bay'}>
          <BayHead api={api} b={b} s={bays[i]} goal={d.goal} me={me} />
          <div class="kf-pic">
            <BayCanvas d={d} i={i} api={api} side={side} left={n === 2 && i === 0} me={me} />
            {bays[i].over && <div class="kf-stamp">{api.t('koffer.over')}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Between the flights: who won, the points of every bay. */
export function ResultList({ api, bays }: { api: Api; bays: BayResult[] }) {
  return (
    <div class="kf-results">
      {[...bays]
        .sort((a, b) => b.points - a.points)
        .map((b) => (
          <div
            key={b.crew[0]}
            class={b.won ? 'kf-result won' : 'kf-result'}
            style={{ '--c': b.color }}
          >
            <span class="kf-result-crew">
              {b.crew.map((pid) => (
                <Face key={pid} p={api.player(pid)} size={28} />
              ))}
            </span>
            <span class="kf-result-name">
              <b>{bayName(api, b)}</b>
              <small>
                {b.over ? api.t('koffer.over') : api.t('koffer.result.rows', { n: b.loaded })}
              </small>
            </span>
            <span class="kf-gained">{`+${b.gained}`}</span>
            <b class="kf-total">{b.points}</b>
          </div>
        ))}
    </div>
  );
}

/** What the result says at the top. */
export function resultTitle(
  api: Api,
  d: { how: 'full' | 'over'; flights: number; planes: number; bays: BayResult[] },
): string {
  if (!d.flights) return api.t('koffer.result.coop', { n: d.planes });
  const won = d.bays.find((b) => b.won);
  return api.t(`koffer.result.${d.how}`, { name: won ? bayName(api, won) : '' });
}

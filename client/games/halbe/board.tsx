/** What the TV, the phone and the PC layout of Halbe-Halbe share: the board, a cut on it, the crews. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { locale, points, t } from '/js/common/i18n.js';
import { fxFrames } from '/js/common/pixel-art.js';
import { rasterCanvas } from '/js/common/raster-canvas.js';
import { Dom, Face } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type { Raster } from '/shared/raster.js';
import { foodShape, type Food } from '/shared/games/halbe-foods.js';
import {
  KNIFE_MS,
  POINTS,
  bladeOf,
  clip,
  offBy,
  shownAt,
  type Crew,
  type CutRow,
  type Ends,
  type Pt,
} from '/shared/games/halbe.js';
import type { FxId } from '/shared/pixels/fx.js';
import { cuttingBoard, foodPiece, knife, wholeFood } from './paint.js';

/** how far the pieces move apart, each (board units) */
const APART = 3.6;

/** 48.3 → "48,3" */
export const num = (v: number) =>
  v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const pair = (percent: number) => `${num(percent)} : ${num(100 - percent)}`;
/** how good a cut is, for its colour */
export const grade = (percent: number | null) => {
  if (percent === null) return 'bad';
  const off = offBy(percent);
  return off <= 1 ? 'top' : off <= 5 ? 'good' : off < 10 ? 'fair' : 'bad';
};

/** A painted picture as big as the board (each place needs a canvas of its own). */
function Pic({ of, cls = '' }: { of: Raster; cls?: string }) {
  const canvas = useMemo(() => {
    const c = rasterCanvas(of);
    c.className = `hh-pic ${cls}`;
    return c;
  }, [of, cls]);
  return <Dom node={canvas} />;
}

/** An effect of the pixel-art kit, played once from `at` ms on in the middle of its box. */
export function Film({ fx, at = 0, seed = 1 }: { fx: FxId; at?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const { frames, fps } = fxFrames(fx, { seed });
    const c = ref.current!;
    c.width = frames[0].width;
    c.height = frames[0].height;
    const g = c.getContext('2d')!;
    let i = 0;
    let timer = window.setTimeout(function next() {
      g.clearRect(0, 0, c.width, c.height);
      const frame = frames[i++];
      if (!frame) return;
      g.drawImage(frame, 0, 0);
      timer = window.setTimeout(next, 1000 / fps);
    }, at);
    return () => clearTimeout(timer);
  }, [fx, at, seed]);
  return <canvas ref={ref} class="hh-film" />;
}

/** Fingers on the board, where there is something to aim. */
export interface Fingers {
  onPointerDown?(e: PointerEvent): void;
  onPointerMove?(e: PointerEvent): void;
  onPointerUp?(e: PointerEvent): void;
  onPointerCancel?(e: PointerEvent): void;
  onContextMenu?(e: Event): void;
}

/** The cutting board with a food on it; `children` lie on top, placed in percent of the board. */
export function Board({
  food,
  children,
  cls = '',
  ...on
}: {
  food: Food;
  children?: ComponentChildren;
  cls?: string;
} & Fingers) {
  return (
    <div class={`hh-board ${cls}`} {...on}>
      <Pic of={cuttingBoard()} />
      <Pic of={wholeFood(food)} cls="hh-whole" />
      {children}
    </div>
  );
}

/** The middle of a piece, for its label. */
function middleOf(poly: Pt[]): Pt {
  let [a, x, y] = [0, 0, 0];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const k = p.x * q.y - q.x * p.y;
    a += k;
    x += (p.x + q.x) * k;
    y += (p.y + q.y) * k;
  });
  return a ? { x: x / (3 * a), y: y / (3 * a) } : poly[0];
}

/** A cut from beginning to end: the knife comes down, the pieces part, and how big they are. */
export function CutBoard({
  food,
  cut,
}: {
  food: Food;
  cut: Pick<CutRow, 'ends' | 'percent' | 'turn'>;
}) {
  const { ends, percent, turn } = cut;
  const at = shownAt(turn);
  const blade = useMemo(() => bladeOf(ends), [ends]);
  const pieces = useMemo(
    () =>
      percent === null
        ? []
        : ([-1, 1] as const).map((side) => ({
            side,
            pic: foodPiece(food, blade, side),
            mid: middleOf(clip(foodShape(food).outline, blade, side)),
            size: side < 0 ? percent : 100 - percent,
          })),
    [food.seed, food.kind, blade, percent],
  );
  const [dx, dy] = [blade.nx * APART, blade.ny * APART];
  return (
    <Board food={food} cls={percent === null ? 'hh-missed' : 'hh-cut'}>
      {/* for the animations in halbe.css: when the knife is through */}
      {pieces.map(({ side, pic }) => (
        <div
          key={side}
          class="hh-piece"
          style={{ '--at': `${at}ms`, '--x': `${side * dx}%`, '--y': `${side * dy}%` }}
        >
          <Pic of={pic} />
        </div>
      ))}
      <Swing ends={ends} at={at} />
      {pieces.map(({ side, mid, size }) => (
        <b
          key={side}
          class={`hh-size ${grade(percent)}`}
          style={{
            left: `${mid.x + side * dx * 1.6}%`,
            top: `${mid.y + side * dy * 1.6}%`,
            '--at': `${at + 250}ms`,
          }}
        >
          {num(size)}
        </b>
      ))}
      {percent === null && (
        <b class="hh-size hh-air bad" style={{ '--at': `${at}ms` }}>
          {t('halbe.missed')}
        </b>
      )}
    </Board>
  );
}

/** The knife runs along the cut, right across the board. */
function Swing({ ends, at }: { ends: Ends; at: number }) {
  const { nx, ny, c } = bladeOf(ends);
  // the place on the line next to the middle of the board
  const k = c - (nx * 50 + ny * 50);
  // along the line, never upside down
  const w = (Math.atan2(nx, -ny) * 180) / Math.PI;
  const turned = w > 90 ? w - 180 : w <= -90 ? w + 180 : w;
  return (
    <div
      class="hh-swing"
      style={{
        left: `${50 + nx * k}%`,
        top: `${50 + ny * k}%`,
        transform: `rotate(${turned.toFixed(2)}deg)`,
        '--from': `${at - KNIFE_MS}ms`,
        '--for': `${KNIFE_MS}ms`,
      }}
    >
      <Pic of={knife()} cls="hh-knife" />
    </div>
  );
}

type Players = Pick<BaseApi, 'player'>;
export const crewName = (api: Players, c: Crew) => c.name ?? api.player(c.members[0]).name;

/** The faces of a crew and its name (`faces` alone: where there is no room for a team's name). */
export function CrewTag({
  api,
  crew,
  size = 32,
  faces = false,
}: {
  api: Players;
  crew: Crew;
  size?: number;
  faces?: boolean;
}) {
  return (
    <span class="hh-crew" style={{ '--c': crew.color }}>
      {crew.members.map((pid) => (
        <Face key={pid} p={api.player(pid)} size={size} />
      ))}
      {!faces && <span class="hh-name">{crewName(api, crew)}</span>}
    </span>
  );
}

/** All cuts of a round side by side, as on the TV. */
export function Cuts({ api, food, crews }: { api: Players; food: Food; crews: CutRow[] }) {
  const all = shownAt(crews.length - 1) + 700;
  return (
    <div class={`hh-cuts n${crews.length}`}>
      {crews.map((c, i) => (
        <div
          key={i}
          class={c.best ? 'hh-col best' : 'hh-col'}
          style={{ '--c': c.color, '--all': `${all}ms` }}
        >
          <CrewTag api={api} crew={c} />
          <div class="hh-fit">
            <CutBoard food={food} cut={c} />
            {c.best && <Film fx="confetti" at={all} seed={i + 1} />}
          </div>
          <div class="hh-verdict" style={{ '--at': `${shownAt(c.turn) + 350}ms` }}>
            <span class={`hh-pair ${grade(c.percent)}`}>
              {c.percent === null ? t('halbe.missed') : pair(c.percent)}
            </span>
            <span class="hh-gain">{t('halbe.points', { n: c.points })}</span>
            <span class="hh-total">{points(c.score)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The rules of this very game: alone or in pairs, with or without opponents. */
export function introRules(d: { pairs: boolean; singles: boolean; alone: boolean }): string[] {
  const { full, perPercent: per, closest } = POINTS;
  return [
    t('halbe.intro.same'),
    ...(d.singles ? [t('halbe.intro.single')] : []),
    ...(d.pairs ? [t('halbe.intro.pair')] : []),
    t('halbe.intro.holes'),
    d.alone
      ? t('halbe.intro.pointsAlone', { full, per })
      : t('halbe.intro.points', { full, per, closest }),
  ];
}

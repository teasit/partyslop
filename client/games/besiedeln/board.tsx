/**
 * What the TV and the phones of Besiedeln share: the island (a canvas made once per board), the
 * dice, resource and piece icons, a seat's colour, the seats, the open offer, the log, the costs,
 * and the texts for the phase and the log (a big screen shows the phone like the TV).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Emoji, Face } from '/js/ui/components.js';
import { sized, tvUnit } from '/js/common/pixel.js';
import {
  Island,
  pieceIconUrl,
  resIconUrl,
  setArtWorld,
  type Ghost,
  type IslandOptions,
  type PieceIcon,
  type Target,
  type Targets,
} from './island.js';
import {
  AWARD_VP,
  COST,
  DICE_MS,
  RES,
  bagTotal,
  isLarge,
  type Bag,
  type LogEntry,
  type Res,
  type SeatInfo,
  type Table,
  type World,
} from '/shared/games/besiedeln.js';
import type { BaseApi } from '/js/common/api.js';

type Api = Pick<BaseApi, 't' | 'player'>;

const WORLD_APIS = new WeakMap<object, Map<World, unknown>>();
/**
 * The screen in the table's world (call it first thing in a screen): the island's resource and
 * piece icons are that world's, and on Mars `api.t('besiedeln.x')` looks up `besiedeln.mars.x`
 * first (the i18n files override only the texts that differ), else `besiedeln.x`.
 */
export function inWorld<A extends Pick<BaseApi, 't'>>(api: A, t: Table | null | undefined): A {
  const world: World = t?.world ?? 'island';
  setArtWorld(world);
  if (world === 'island') return api;
  let byWorld = WORLD_APIS.get(api);
  if (!byWorld) WORLD_APIS.set(api, (byWorld = new Map()));
  let w = byWorld.get(world) as A | undefined;
  if (!w) {
    const tr: BaseApi['t'] = (key, params) => {
      if (key.startsWith('besiedeln.')) {
        const own = `besiedeln.${world}.${key.slice('besiedeln.'.length)}`;
        const s = api.t(own, params);
        if (s !== own) return s;
      }
      return api.t(key, params);
    };
    w = new Proxy(api, {
      get(o, k) {
        if (k === 't') return tr;
        const v = Reflect.get(o, k);
        return typeof v === 'function' ? v.bind(o) : v;
      },
    });
    byWorld.set(world, w);
  }
  return w;
}

/** The emoji of the army (knights / rover patrols) and of the longest road (roads / tracks). */
export const awardEmoji = (t: Pick<Table, 'world'>) =>
  t.world === 'mars' ? { army: '🚙', road: '🛤️' } : { army: '⚔️', road: '🛣️' };

/**
 * The island canvas: made when the board changes (a new game), otherwise only updated. `onIsland`
 * gets the instance (for harvests, drop-ins and the robber's move on events).
 */
export function IslandView({
  table,
  opts,
  targets = null,
  selected = null,
  ghost = null,
  onTap,
  onKraken,
  onEgg,
  onIsland,
  cls = 'bs-sea',
}: {
  table: Table;
  opts?: Omit<IslandOptions, 'onTap' | 'onKraken' | 'onEgg'>;
  targets?: Targets | null;
  selected?: Target | null;
  ghost?: Ghost;
  onTap?: (t: Target | null) => void;
  onKraken?: (id: number) => void;
  onEgg?: (id: number) => void;
  onIsland?: (i: Island | null) => void;
  cls?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const island = useRef<Island | null>(null);
  const tap = useRef(onTap);
  tap.current = onTap;
  const kraken = useRef(onKraken);
  kraken.current = onKraken;
  const egg = useRef(onEgg);
  egg.current = onEgg;
  // a new board, or another picture size (a big screen): a new island
  const shape =
    table.hexes.map((h) => `${h.q},${h.r},${h.t},${h.n}`).join(';') +
    `|${opts?.width}x${opts?.height}`;
  useLayoutEffect(() => {
    const i = new Island(ref.current!, table, {
      ...opts,
      onTap: onTap ? (t) => tap.current?.(t) : null,
      onKraken: onKraken ? (id) => kraken.current?.(id) : null,
      onEgg: onEgg ? (id) => egg.current?.(id) : null,
    });
    island.current = i;
    onIsland?.(i);
    return () => {
      onIsland?.(null);
      i.destroy();
      island.current = null;
    };
  }, [shape]);
  useEffect(() => {
    island.current?.setTable(table);
  }, [table]);
  const tkey = JSON.stringify([targets, selected, ghost]);
  useEffect(() => {
    island.current?.setTargets(targets, selected, ghost);
  }, [tkey, shape]);
  return <div class={cls} ref={ref} />;
}

/** pip cells (0…8 of a 3×3 grid) per face */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({ n }: { n: number }) {
  return (
    <div class="bs-die">
      {Array.from({ length: 9 }, (_, i) => (
        <span class={PIPS[n]?.includes(i) ? 'pip' : ''} />
      ))}
    </div>
  );
}

const rnd = () => 1 + Math.floor(Math.random() * 6);

/**
 * Two pixel dice and their sum. `rollKey` changes with every roll: then they tumble for `ms` (the
 * server holds the roll's outcome that long) before they show `dice` (a 7 in red) – pass the
 * roll event's dice: the table with the new numbers only comes once they landed.
 */
export function Dice({
  dice,
  rollKey,
  ms = DICE_MS,
  seven,
}: {
  dice: [number, number] | null;
  rollKey: number | string | null;
  ms?: number;
  seven: string;
}) {
  const [face, setFace] = useState<[number, number] | null>(dice);
  const [rolling, setRolling] = useState(false);
  // set at once (the state only with the next render): the dice of this very roll must not show
  const tumbling = useRef(false);
  const first = useRef(true);
  const latest = useRef(dice);
  latest.current = dice;
  useEffect(() => {
    if (first.current || rollKey === null) {
      first.current = false;
      if (!tumbling.current) setFace(dice);
      return;
    }
    tumbling.current = true;
    setRolling(true);
    setFace([rnd(), rnd()]);
    const until = performance.now() + ms;
    const id = window.setInterval(() => {
      if (performance.now() >= until) {
        clearInterval(id);
        tumbling.current = false;
        setRolling(false);
        setFace(latest.current);
        return;
      }
      setFace([rnd(), rnd()]);
    }, 70);
    return () => {
      clearInterval(id);
      tumbling.current = false;
    };
  }, [rollKey]);
  useEffect(() => {
    if (!tumbling.current) setFace(dice);
  }, [dice?.join()]);
  if (!face) return null;
  const sum = face[0] + face[1];
  return (
    <div class={rolling ? 'bs-dice rolling' : 'bs-dice landed'}>
      <div class="bs-dice-faces">
        <Die n={face[0]} />
        <Die n={face[1]} />
      </div>
      {!rolling && (
        <div class={sum === 7 ? 'bs-sum seven' : 'bs-sum'}>{sum === 7 ? seven : `= ${sum}`}</div>
      )}
    </div>
  );
}

/** A resource's pixel icon. */
export function ResIcon({ res, size = 20 }: { res: Res; size?: number }) {
  return <img class="bs-ricon" src={resIconUrl(res)} {...sized(size)} alt={res} />;
}

/** Resources with their count (the zeros faded or left out). */
export function ResRow({
  bag,
  size = 18,
  zeros = true,
  cls = '',
}: {
  bag: Partial<Bag>;
  size?: number;
  zeros?: boolean;
  cls?: string;
}) {
  return (
    <span class={`bs-resrow ${cls}`}>
      {RES.filter((r) => zeros || bag[r]).map((r) => (
        <span class={bag[r] ? 'bs-res' : 'bs-res zero'}>
          <ResIcon res={r} size={size} />
          <b>{bag[r] || 0}</b>
        </span>
      ))}
    </span>
  );
}

/** A cost as icons (2 grain → two icons). */
export function Cost({ cost, size = 16 }: { cost: Partial<Bag>; size?: number }) {
  return (
    <span class="bs-cost">
      {RES.flatMap((r) =>
        Array.from({ length: cost[r] || 0 }, () => <ResIcon res={r} size={size} />),
      )}
    </span>
  );
}

/** A road, settlement or city as on the island (in a seat's colour), or a development card. */
export function PieceImg({
  kind,
  color,
  px = 2,
  title,
}: {
  kind: PieceIcon;
  color: string;
  /** screen pixels per pixel of the island (the city a bit less: it is twice as tall) */
  px?: number;
  title?: string;
}) {
  const i = pieceIconUrl(kind, color);
  const k = kind === 'city' ? px * 0.75 : px;
  return (
    <img
      class="bs-pimg"
      src={i.url}
      style={{ width: tvUnit(Math.round(i.w * k)), height: tvUnit(Math.round(i.h * k)) }}
      alt={title ?? kind}
      title={title}
    />
  );
}

const LEGEND: PieceIcon[] = ['road', 'settlement', 'city', 'dev'];
/** a colour that is nobody's for the legend */
const NEUTRAL = '#c8c0d8';

/** What each piece costs (the TV and a big screen; the phone's buttons don't show it). */
export function CostLegend({ api }: { api: Api }) {
  return (
    <div class="bs-legend">
      <div class="bs-legend-title muted">{api.t('besiedeln.costs')}</div>
      <div class="bs-legend-grid">
        {LEGEND.map((k) => {
          const name = api.t(k === 'dev' ? 'besiedeln.player.buyDev' : `besiedeln.piece.${k}`);
          return (
            <div class="bs-legend-row" title={name}>
              <span class="bs-legend-icon">
                <PieceImg kind={k} color={NEUTRAL} px={2.2} title={name} />
              </span>
              <Cost cost={COST[k]} size={24} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A seat: face, name, cards, development cards, knights, road, points and awards. */
export function SeatRow({ api, t, i, s }: { api: Api; t: Table; i: number; s: SeatInfo }) {
  const tr = t.turn;
  const over = t.winner !== null;
  const on = !over && (tr.stone1 === i || tr.stone2 === i);
  const actor = !over && tr.actor === i && tr.phase !== 'discard';
  const owes = !over && !!tr.discard?.seats.includes(i);
  const em = awardEmoji(t);
  const cls = ['bs-seat', actor && 'actor', on && 'on', t.winner === i && 'won']
    .filter(Boolean)
    .join(' ');
  return (
    <div class={cls} style={{ '--seat': s.color }}>
      <div class="bs-seat-face">
        <Face p={api.player(s.pid)} size={40} />
        {t.winner === i && (
          <div class="bs-crown">
            <Emoji e="👑" size={24} />
          </div>
        )}
      </div>
      <div class="bs-seat-mid">
        <div class="bs-name">
          {api.player(s.pid).name}
          {tr.stone2 === i && !over && <span class="bs-tag">{api.t('besiedeln.plays')}</span>}
          {owes && <span class="bs-tag warn">−{Math.floor(s.cards / 2)}</span>}
        </div>
        <div class="bs-stats">
          <span title="cards">
            <Emoji e="🃏" size={16} />
            {s.cards}
          </span>
          <span title="development">
            <Emoji e="📜" size={16} />
            {s.devs}
          </span>
          <span class={t.army === i ? 'award' : ''} title="knights">
            <Emoji e={em.army} size={16} />
            {s.knights}
          </span>
          <span class={t.longest === i ? 'award' : ''} title="road">
            <Emoji e={em.road} size={16} />
            {s.road}
          </span>
        </div>
      </div>
      <div class="bs-score">
        <div class="bs-points">{over && s.final !== undefined ? s.final : s.vp}</div>
        {over && s.points ? (
          <div class="bs-bonus">+{s.points} 📜</div>
        ) : (
          <div class="bs-awards">
            {t.longest === i && (
              <span title={api.t('besiedeln.award.longest')}>
                {em.road}+{AWARD_VP}
              </span>
            )}
            {t.army === i && (
              <span title={api.t('besiedeln.award.army')}>
                {em.army}+{AWARD_VP}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** The bank's cards and the development cards left. */
export function Bank({ api, t }: { api: Api; t: Table }) {
  return (
    <div class="bs-bank">
      <span class="muted">{api.t('besiedeln.bank')}</span>
      <ResRow bag={t.bank} size={16} />
      <span class="bs-deck">
        <Emoji e="📜" size={16} />
        {t.deck}
      </span>
    </div>
  );
}

/** The open offer of the player on turn, and everybody's answer. */
export function OfferBox({ api, t }: { api: Api; t: Table }) {
  const o = t.offer;
  if (!o) return null;
  return (
    <div class="bs-offer pop-in">
      <div class="bs-offer-head">
        <Swatch color={t.seats[o.from].color} />
        {seatName(api, t, o.from)}
      </div>
      <div class="bs-offer-row">
        <ResRow bag={o.give} zeros={false} size={20} />
        <span class="bs-arrow">⇄</span>
        <ResRow bag={o.get} zeros={false} size={20} />
      </div>
      <div class="bs-answers">
        {o.answers.map((a, i) =>
          i === o.from ? null : (
            <span
              class={a === true ? 'yes' : a === false ? 'no' : 'open'}
              style={{ '--seat': t.seats[i].color }}
            >
              <Face p={api.player(t.seats[i].pid)} size={22} />
              {a === true ? '✔' : a === false ? '✖' : '…'}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** What happened lately, the newest on top. */
export function Log({ api, t, log }: { api: Api; t: Table; log: LogEntry[] }) {
  return (
    <div class="bs-log">
      {log
        .slice()
        .reverse()
        .map((e) => {
          const seat = 'seat' in e && typeof e.seat === 'number' ? e.seat : null;
          const trade = tradeOf(e);
          return (
            <div
              class="bs-logline"
              key={e.id}
              style={{ '--seat': seat !== null ? t.seats[seat]?.color : '#888' }}
            >
              <span>{logText(api, t, e)}</span>
              {trade && (
                <span class="bs-logtrade">
                  <ResRow bag={trade.give} zeros={false} size={14} />
                  {'⇄'}
                  <ResRow bag={trade.get} zeros={false} size={14} />
                </span>
              )}
            </div>
          );
        })}
    </div>
  );
}

export function Swatch({ color, big = false }: { color: string; big?: boolean }) {
  return <span class={big ? 'bs-swatch big' : 'bs-swatch'} style={{ '--seat': color }} />;
}

/** The rules: the base game, with five or six the paired turns. */
export function rulesOf(api: Pick<Api, 't'>, t: Table): string[] {
  const rules = [1, 2, 3, 4, 5].map((n) => api.t(`besiedeln.intro.rule${n}`, { goal: t.goal }));
  if (isLarge(t.seats.length)) rules.push(api.t('besiedeln.intro.pair'));
  return rules;
}

/** The name of whoever sits at `seat`. */
export const seatName = (api: Api, t: Table, seat: number | null) =>
  seat === null || seat < 0 ? '' : api.player(t.seats[seat]?.pid ?? '').name;

/** "Anna rolls", "Ben moves the robber" … */
export function phaseText(api: Api, t: Table): string {
  const tr = t.turn;
  const name = seatName(api, t, tr.actor);
  if (t.winner !== null) return api.t('besiedeln.phase.over', { name: seatName(api, t, t.winner) });
  if (tr.phase === 'setup')
    return api.t(
      tr.setup?.need === 'road' ? 'besiedeln.phase.setupRoad' : 'besiedeln.phase.setupSettlement',
      { name },
    );
  if (tr.phase === 'discard') return api.t('besiedeln.phase.discard');
  if (tr.phase === 'main' && tr.part === 2) return api.t('besiedeln.phase.mainPart2', { name });
  return api.t(`besiedeln.phase.${tr.phase}`, { name });
}

const resList = (api: Api, res: Res[]) => res.map((r) => api.t(`besiedeln.res.${r}`)).join(' + ');

/** One line of the log. */
export function logText(api: Api, t: Table, e: LogEntry): string {
  const name = 'seat' in e && typeof e.seat === 'number' ? seatName(api, t, e.seat) : '';
  switch (e.k) {
    case 'roll':
      return api.t('besiedeln.log.roll', { name, n: e.dice[0] + e.dice[1] });
    case 'build':
      return api.t(`besiedeln.log.build.${e.kind}`, { name });
    case 'buy':
      return api.t('besiedeln.log.buy', { name });
    case 'dev':
      return api.t(`besiedeln.log.dev.${e.kind}`, {
        name,
        res: resList(api, e.res ?? []),
        n: e.n ?? 0,
      });
    case 'robber':
      return e.from === null
        ? api.t('besiedeln.log.robber', { name })
        : api.t('besiedeln.log.robberFrom', { name, from: seatName(api, t, e.from) });
    case 'trade':
      return e.with === null
        ? api.t('besiedeln.log.tradeBank', { name })
        : api.t('besiedeln.log.tradePlayer', { name, with: seatName(api, t, e.with) });
    case 'discard':
      return api.t('besiedeln.log.discard', { name, n: e.n });
    case 'award':
      return e.seat === null
        ? api.t(`besiedeln.log.award.${e.kind}None`)
        : api.t(`besiedeln.log.award.${e.kind}`, { name: seatName(api, t, e.seat) });
    case 'short':
      return api.t('besiedeln.log.short', { res: resList(api, e.res) });
    case 'auto':
      return api.t('besiedeln.log.auto', { name });
    case 'win':
      return api.t('besiedeln.log.win', { name });
    case 'kraken':
      return api.t('besiedeln.log.kraken', { name });
    case 'egg':
      return api.t('besiedeln.log.egg', { name });
  }
}

/** The trade part of a log line (what changed hands). */
export function tradeOf(e: LogEntry): { give: Partial<Bag>; get: Partial<Bag> } | null {
  return e.k === 'trade' && bagTotal(e.give) + bagTotal(e.get) > 0
    ? { give: e.give, get: e.get }
    : null;
}

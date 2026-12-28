/**
 * The bot of Turmsturm. `plan()` is one decision from what a phone knows: a defender builds near
 * the end of the open paths first, mixes its towers and makes them better; an attacker sends what
 * it can pay (more of what the towers are weak against), trains and helps to open the next path.
 * Bots always say yes when a teammate asks for gold.
 */
import {
  LEVEL_PRICES,
  MAPS,
  MAX_LEVEL,
  OPENINGS,
  px,
  TOWER,
  UNIT,
  UNITS,
  along,
  wayOf,
  type Act,
  type FieldInfo,
  type MapId,
  type Me,
  type SiegeMsg,
  type SiegePlayerView,
  type TowerId,
  type UnitId,
} from '../../../shared/games/siege.ts';
import type { BotKit, GameBot } from '../../types.ts';

const worth = new Map<string, number[]>();
/** How good each site is while the first `open` paths are open: how much of them it reaches. */
export function siteWorth(map: MapId, open: number): number[] {
  const key = `${map}:${open}`;
  let list = worth.get(key);
  if (!list) {
    const { sites, routes } = MAPS[map];
    const ways = routes.slice(0, open).map(wayOf);
    list = sites.map((site) => {
      const [x, y] = px(site);
      let n = 0;
      for (const way of ways)
        for (let s = 0; s < way.length; s += 8) {
          const [wx, wy] = along(way, s);
          // the shared end of the paths counts for each of them
          if (Math.hypot(wx - x, wy - y) < 96) n++;
        }
      return n;
    });
    worth.set(key, list);
  }
  return list;
}

type Random = () => number;
const pick = <T>(list: readonly T[], rnd: Random): T => list[Math.floor(rnd() * list.length)];

function defend(f: FieldInfo, me: Me, rnd: Random): Act | null {
  const { sites } = MAPS[f.map];
  const good = siteWorth(f.map, f.open);
  const free = sites
    .map((_, i) => i)
    .filter((i) => !f.towers.some((t) => t.site === i))
    .sort((a, b) => good[b] - good[a]);
  const weak = f.towers.filter((t) => t.level < 3).sort((a, b) => good[b.site] - good[a.site]);
  if (free.length && (f.towers.length < 5 || !weak.length || rnd() < 0.4)) {
    const kinds: TowerId[] = ['archer', 'mage', 'archer', 'cannon', 'mage', 'barracks'];
    const tower = kinds[f.towers.length % kinds.length];
    return { k: 'build', site: free[Math.floor(rnd() * Math.min(2, free.length))], tower };
  }
  return weak.length ? { k: 'up', site: weak[0].site } : null;
}

function attack(f: FieldInfo, me: Me, rnd: Random): Act | null {
  if (f.wave < 1) return null;
  const next = OPENINGS[f.open - 1];
  if (next && f.wave >= next.from && rnd() < 0.15) return { k: 'route' };
  const can = UNITS.filter((u) => f.wave >= UNIT[u].from);
  const train = can.filter((u) => f.levels[u] < MAX_LEVEL);
  if (train.length && rnd() < 0.12) return { k: 'level', unit: pick(train, rnd) };
  const count = (t: TowerId) => f.towers.filter((x) => x.tower === t).length;
  const like: Partial<Record<UnitId, number>> = {
    knight: 1 + count('archer') + count('cannon'),
    ghost: 1 + count('mage') + count('barracks'),
    bat: 1 + count('cannon') + count('barracks'),
    golem: 3,
    dragon: 4,
  };
  const pay = can.filter((u) => UNIT[u].price <= me.gold);
  if (!pay.length) return null;
  const bag = pay.flatMap((u) => Array<UnitId>(like[u] ?? 1).fill(u));
  return { k: 'send', unit: pick(bag, rnd), route: Math.floor(rnd() * f.open) };
}

export function priceOf(f: FieldInfo, act: Act): number {
  switch (act.k) {
    case 'build':
      return TOWER[act.tower].prices[0];
    case 'up': {
      const t = f.towers.find((x) => x.site === act.site);
      return t && t.level < 3 ? TOWER[t.tower].prices[t.level] : Infinity;
    }
    case 'send':
      return UNIT[act.unit].price;
    case 'level':
      return LEVEL_PRICES[act.unit][f.levels[act.unit]] ?? Infinity;
    case 'route':
      return OPENINGS[f.open - 1]?.price ?? Infinity;
  }
}

export function plan(
  f: FieldInfo,
  me: Me,
  now: number,
  rnd: Random = Math.random,
): SiegeMsg | null {
  if (f.held !== null) return null;
  if (me.ask && !(me.id in me.ask.votes)) return { a: 'vote', yes: true };
  const act = me.side === 'defend' ? defend(f, me, rnd) : attack(f, me, rnd);
  if (!act) return null;
  const price = priceOf(f, act);
  if (price <= me.gold) return { a: 'buy', act };
  // together, when it is worth it
  if (me.mates > 1 && !me.ask && now >= me.askAt && price <= me.teamGold && rnd() < 0.25)
    return { a: 'buy', act, pool: true };
  return null;
}

export function siegeBot(kit: BotKit): GameBot {
  let view: Extract<SiegePlayerView, { screen: 'play' }> | null = null;
  let running = false;
  return {
    view(d: SiegePlayerView) {
      view = d.screen === 'play' ? d : null;
      if (running || !view) return;
      running = true;
      kit.every(
        () => {
          if (kit.stopped() || !view) return (running = false);
          const msg = plan(view.field, view.me, Date.now());
          if (msg) kit.send(msg);
          return true;
        },
        900,
        { realtime: true },
      );
    },
  };
}

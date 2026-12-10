import {
  BONUS_POINTS, CONSOLATION, COST, HUT_YIELD, RES, START_BAG, TOWN_YIELD, TRADE_RATE, WEATHER_BOOST, WEATHER_DECK, YIELD,
  affords, generateIsland, isLand, neighbours, shuffleWith,
  type Bag, type BuildKind, type Gain, type Options, type Res, type Rng, type Tile, type Weather,
} from '../../../shared/games/besiedeln.ts';

export { seeded, generateIsland } from '../../../shared/games/besiedeln.ts';

export type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: string };

export interface EngineOptions {
  rng?: Rng;
  /** a fixed island (tests) */
  island?: { map: Tile[]; starts: number[] };
}

/** The rules of one island: tiles, the seats' resources, weather, storm, building and trading. */
export class IslandEngine {
  rng: Rng;
  map: Tile[];
  nbr: number[][];
  bags: Bag[];
  storm: number;
  weather: Weather | null = null;
  dice: [number, number] | null = null;
  deck: Weather[] = [];
  round = 0;

  constructor(seats: number, { rng = Math.random, island }: EngineOptions = {}) {
    this.rng = rng;
    const isl = island ?? generateIsland(seats, rng);
    this.map = isl.map.map((t) => ({ ...t }));
    this.nbr = neighbours(this.map);
    this.bags = Array.from({ length: seats }, () => ({ ...START_BAG }));
    isl.starts.forEach((tile, seat) => {
      this.map[tile].o = seat;
      this.map[tile].l = 1;
    });
    // the storm starts on a random free tile
    const free = this.map.map((_, i) => i).filter((i) => this.map[i].o === null);
    this.storm = free.length ? free[Math.floor(rng() * free.length)] : 0;
  }

  // -------------------------------------------------------------- rounds

  drawWeather(): Weather {
    if (!this.deck.length) this.deck = shuffleWith([...WEATHER_DECK], this.rng);
    return this.deck.pop()!;
  }

  /** The storm drifts to a random neighbouring tile. */
  driftStorm() {
    const ns = this.nbr[this.storm];
    if (ns.length) this.storm = ns[Math.floor(this.rng() * ns.length)];
  }

  rollDice(): [number, number] {
    const d = () => 1 + Math.floor(this.rng() * 6);
    return [d(), d()];
  }

  /**
   * Starts a round: weather, storm, a roll of two dice. The buildings on tiles with the rolled
   * number produce (hut/jetty HUT_YIELD, town TOWN_YIELD, +1 on the terrain the weather favours) –
   * except under the storm. A 7 produces nothing and the storm rages on (two extra steps).
   * Whoever got nothing gets CONSOLATION of a random tile of theirs.
   */
  startRound(dice: [number, number] = this.rollDice()): { dice: [number, number]; gains: Gain[] } {
    this.round++;
    this.weather = this.drawWeather();
    this.dice = dice;
    const sum = dice[0] + dice[1];
    this.driftStorm();
    if (this.weather === 'wind') this.driftStorm();
    if (sum === 7) {
      this.driftStorm();
      this.driftStorm();
    }
    const boost = WEATHER_BOOST[this.weather];
    const gains: Gain[] = [];
    this.map.forEach((t, i) => {
      if (t.o === null || t.l === 0 || t.n !== sum || i === this.storm) return;
      const n = (t.l === 2 ? TOWN_YIELD : HUT_YIELD) + (t.t === boost ? 1 : 0);
      const res = YIELD[t.t];
      this.bags[t.o][res] += n;
      gains.push({ tile: i, res, n });
    });
    this.bags.forEach((bag, seat) => {
      if (gains.some((g) => this.map[g.tile].o === seat)) return;
      const mine = this.map.flatMap((t, i) => (t.o === seat && t.l > 0 ? [i] : []));
      if (!mine.length) return;
      const tile = mine[Math.floor(this.rng() * mine.length)];
      const res = YIELD[this.map[tile].t];
      bag[res] += CONSOLATION;
      gains.push({ tile, res, n: CONSOLATION, consolation: true });
    });
    return { dice, gains };
  }

  // ------------------------------------------------------------ building

  /** What `seat` could build on `tile` (ignoring the cost), or why not. */
  kindAt(seat: number, tile: number): Result<{ kind: BuildKind }> {
    const t = this.map[tile];
    if (!t) return { ok: false, error: 'illegal' };
    if (tile === this.storm) return { ok: false, error: 'storm' };
    if (t.o === seat) return t.l === 1 && isLand(t.t) ? { ok: true, kind: 'stadt' } : { ok: false, error: 'maxed' };
    if (t.o !== null) return { ok: false, error: 'taken' };
    // free tile: needs a neighbouring land tile of the seat (jetties are built from the shore)
    if (!this.nbr[tile].some((j) => this.map[j].o === seat && isLand(this.map[j].t))) return { ok: false, error: 'not_adjacent' };
    return { ok: true, kind: isLand(t.t) ? 'huette' : 'steg' };
  }

  options(seat: number): Options {
    const out: Options = { huette: [], steg: [], stadt: [] };
    this.map.forEach((_, i) => {
      const k = this.kindAt(seat, i);
      if (k.ok && affords(this.bags[seat], COST[k.kind])) out[k.kind].push(i);
    });
    return out;
  }

  build(seat: number, tile: number): Result<{ kind: BuildKind }> {
    const k = this.kindAt(seat, tile);
    if (!k.ok) return k;
    const cost = COST[k.kind];
    if (!affords(this.bags[seat], cost)) return { ok: false, error: 'cost' };
    for (const r of RES) this.bags[seat][r] -= cost[r] || 0;
    const t = this.map[tile];
    t.o = seat;
    t.l = k.kind === 'stadt' ? 2 : 1;
    return k;
  }

  /** TRADE_RATE of `give` for one `get` at the merchant. */
  trade(seat: number, give: Res, get: Res): Result {
    if (!RES.includes(give) || !RES.includes(get) || give === get) return { ok: false, error: 'illegal' };
    if (this.bags[seat][give] < TRADE_RATE) return { ok: false, error: 'cost' };
    this.bags[seat][give] -= TRADE_RATE;
    this.bags[seat][get] += 1;
    return { ok: true };
  }

  // ------------------------------------------------------------- scoring

  tiles(seat: number): number {
    return this.map.filter((t) => t.o === seat).length;
  }

  /** hut/jetty 1, town 2 */
  points(seat: number): number {
    return this.map.reduce((s, t) => s + (t.o === seat ? t.l : 0), 0);
  }

  /** The seats with the most tiles (they get BONUS_POINTS at the end). */
  bonusSeats(): number[] {
    const n = this.bags.map((_, s) => this.tiles(s));
    const max = Math.max(...n);
    return max > 0 ? n.flatMap((x, s) => (x === max ? [s] : [])) : [];
  }

  finalScore(seat: number): number {
    return this.points(seat) + (this.bonusSeats().includes(seat) ? BONUS_POINTS : 0);
  }

  /** A sensible move for bots and tests: build what is possible (town > hut > jetty), else trade surplus. */
  botAction(seat: number): { a: 'build'; tile: number } | { a: 'trade'; give: Res; get: Res } | null {
    const o = this.options(seat);
    const pick = (a: number[]) => a[Math.floor(this.rng() * a.length)];
    if (o.stadt.length) return { a: 'build', tile: pick(o.stadt) };
    if (o.huette.length) return { a: 'build', tile: pick(o.huette) };
    if (o.steg.length) return { a: 'build', tile: pick(o.steg) };
    return botTrade(this.bags[seat]);
  }
}

/** Trade the biggest surplus (≥ TRADE_RATE) for what is missing most. */
export function botTrade(bag: Bag): { a: 'trade'; give: Res; get: Res } | null {
  const give = [...RES].sort((a, b) => bag[b] - bag[a])[0];
  if (bag[give] < TRADE_RATE + 1) return null;
  const get = [...RES].filter((r) => r !== give).sort((a, b) => bag[a] - bag[b])[0];
  return { a: 'trade', give, get };
}

/**
 * The rules of Besiedeln (the classic hex settling game) – one board, its players and whose turn
 * it is. No timers and no network: the game (index.ts) feeds it the phones' messages (`act`),
 * drains `events` after each one and asks `autoMove` when somebody's time runs out.
 *
 * Turn order (the basic game; 5–6 players see below):
 *   setup:   everybody places a settlement and a road next to it, in seat order from the first
 *            player, then a second one in reverse order – the second settlement yields one
 *            resource of every tile it touches
 *   a turn:  roll (a development card may be played before) → production → trade and build in
 *            any order, play at most one development card (not one bought this turn) → end
 *   a 7:     nobody produces; everybody with more than 7 cards gives half back (rounded down);
 *            the player moves the robber and steals a card from somebody next to it
 *
 * 5–6 players (the big board): two players take part in every turn. Stone 1 rolls and plays a
 * normal turn; then stone 2 (three seats to the left) may trade with the bank only, build and play
 * one card. Both stones then move one seat on. Both count as "on turn" for the victory: whoever
 * has the goal wins at once, stone 1 first.
 */
import {
  ARMY_MIN,
  AWARD_VP,
  BANK_RATE,
  COST,
  DEV_KINDS,
  HAND_LIMIT,
  PIECES,
  RES,
  ROAD_MIN,
  YIELD,
  affords,
  bagTotal,
  emptyBag,
  graphOf,
  harborsAt,
  isLarge,
  layoutFor,
  makeBoard,
  pips,
  vbCity,
  vbSeat,
  type Bag,
  type Board,
  type Can,
  type DevKind,
  type Gain,
  type Graph,
  type Layout,
  type MapKind,
  type Offer,
  type Phase,
  type Piece,
  type Res,
  type Rng,
  type BesiedelnMsg,
} from '../../../shared/games/besiedeln.ts';
import { shuffled } from '../../../shared/kit/loot.ts';

export type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const OK = { ok: true } as const;

/** What happened – the game turns these into events, log lines, sounds and achievements. */
export type EngineEvent =
  | { e: 'build'; seat: number; kind: Piece; at: number; free: boolean }
  | { e: 'setupGain'; seat: number; gains: Gain[] }
  | { e: 'roll'; seat: number; dice: [number, number]; gains: Gain[]; short: Res[] }
  | { e: 'discard'; seat: number; res: Bag }
  | { e: 'robber'; seat: number; hex: number }
  | { e: 'steal'; seat: number; from: number; res: Res }
  | { e: 'buy'; seat: number; kind: DevKind }
  | { e: 'dev'; seat: number; kind: DevKind; res?: Res[]; n?: number }
  | {
      e: 'trade';
      seat: number;
      with: number | null;
      give: Partial<Bag>;
      get: Partial<Bag>;
      rate?: number;
    }
  | { e: 'offer'; seat: number }
  | { e: 'award'; kind: 'longest' | 'army'; seat: number | null }
  | { e: 'turn'; seat: number; part: 1 | 2 }
  | { e: 'play' }
  | { e: 'win'; seat: number };

export interface EngineOptions {
  rng?: Rng;
  /** a fixed board (tests) */
  board?: Board;
  map?: MapKind;
  /** victory points to win */
  goal?: number;
  /** the seat that starts (default: random – the highest roll) */
  first?: number;
}

/** A development card in a hand: `at` is the turn it was bought in. */
export interface HeldCard {
  kind: DevKind;
  at: number;
}

/** Positive whole numbers per resource, or null (garbage from a phone). */
export function cleanBag(x: unknown): Bag | null {
  if (!x || typeof x !== 'object') return null;
  const out = emptyBag();
  for (const r of RES) {
    const v = (x as Record<string, unknown>)[r];
    if (v === undefined || v === null || v === 0) continue;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 99) return null;
    out[r] = v;
  }
  return out;
}

const isRes = (r: unknown): r is Res => RES.includes(r as Res);
const sparse = (b: Bag): Partial<Bag> =>
  Object.fromEntries(RES.filter((r) => b[r]).map((r) => [r, b[r]]));

export class Engine {
  n: number;
  rng: Rng;
  L: Layout;
  board: Board;
  g: Graph;
  harborAt: (Res | null | undefined)[];
  goal: number;
  /** per vertex: -1, or seat · 2 + (city ? 1 : 0) */
  vb: number[];
  /** per edge: -1 or the seat */
  roads: number[];
  robber: number;
  hands: Bag[];
  devs: HeldCard[][];
  knights: number[];
  /** pieces on the board per seat */
  built: Record<Piece, number>[];
  bank: Bag;
  deck: DevKind[];
  longest: number | null = null;
  army: number | null = null;
  roadLen: number[];

  /** the turn (0: setup) */
  no = 0;
  stone1: number;
  stone2: number | null;
  part: 1 | 2 = 1;
  phase: Phase = 'setup';
  rolled = false;
  devPlayed = false;
  dice: [number, number] | null = null;
  roadsLeft = 0;
  /** where the robber and the free roads lead back to */
  back: 'roll' | 'main' = 'main';
  /** a 7: seat → cards still to give back */
  discards = new Map<number, number>();
  setupOrder: number[];
  setupStep = 0;
  setupNeed: 'settlement' | 'road' = 'settlement';
  setupVertex = -1;
  offer: Offer | null = null;
  /** per seat: every offer of another player counts as declined at once */
  autoDecline: boolean[];
  winner: number | null = null;
  events: EngineEvent[] = [];

  constructor(seats: number, opts: EngineOptions = {}) {
    const rng = opts.rng ?? Math.random;
    this.n = seats;
    this.rng = rng;
    this.L = layoutFor(seats);
    this.board = opts.board ?? makeBoard(seats, opts.map ?? 'classic', rng);
    this.g = graphOf(this.board.hexes);
    this.harborAt = harborsAt(this.g, this.board.harbors);
    this.goal = opts.goal ?? 10;
    this.vb = this.g.vx.map(() => -1);
    this.roads = this.g.eV.map(() => -1);
    const deserts = this.board.hexes.flatMap((h, i) => (h.t === 'desert' ? [i] : []));
    this.robber = deserts.length ? deserts[Math.floor(rng() * deserts.length)] : 0;
    this.hands = Array.from({ length: seats }, emptyBag);
    this.devs = Array.from({ length: seats }, () => []);
    this.knights = Array(seats).fill(0);
    this.autoDecline = Array(seats).fill(false);
    this.built = Array.from({ length: seats }, () => ({ road: 0, settlement: 0, city: 0 }));
    this.roadLen = Array(seats).fill(0);
    this.bank = { ...emptyBag() };
    for (const r of RES) this.bank[r] = this.L.bank;
    this.deck = shuffled(
      DEV_KINDS.flatMap((k) => Array<DevKind>(this.L.deck[k]).fill(k)),
      rng,
    );
    const first = opts.first ?? Math.floor(rng() * seats);
    const order = Array.from({ length: seats }, (_, i) => (first + i) % seats);
    this.setupOrder = [...order, ...[...order].reverse()];
    this.stone1 = first;
    this.stone2 = isLarge(seats) ? (first + 3) % seats : null;
  }

  // ---------------------------------------------------------------- who

  /** Who has to decide now (during a 7 the discarders decide too, see `discards`). */
  get actor(): number {
    if (this.phase === 'setup') return this.setupOrder[this.setupStep];
    return this.part === 1 || this.stone2 === null ? this.stone1 : this.stone2;
  }

  get over() {
    return this.winner !== null;
  }

  get setupRound(): 1 | 2 {
    return this.setupStep < this.n ? 1 : 2;
  }

  left(seat: number): Record<Piece, number> {
    const b = this.built[seat];
    return {
      road: PIECES.road - b.road,
      settlement: PIECES.settlement - b.settlement,
      city: PIECES.city - b.city,
    };
  }

  // ---------------------------------------------------------------- points

  pointCards(seat: number) {
    return this.devs[seat].filter((c) => c.kind === 'point').length;
  }

  /** Victory points: settlement 1, city 2, longest road and largest army 2 each, point cards. */
  vp(seat: number, hidden = true): number {
    const b = this.built[seat];
    return (
      b.settlement +
      2 * b.city +
      (this.longest === seat ? AWARD_VP : 0) +
      (this.army === seat ? AWARD_VP : 0) +
      (hidden ? this.pointCards(seat) : 0)
    );
  }

  /** Whoever is on turn and has the goal wins (with two stones: stone 1 first). */
  checkWin() {
    if (this.over || this.phase === 'setup') return;
    const on = this.stone2 === null ? [this.stone1] : [this.stone1, this.stone2];
    for (const s of on) {
      if (this.vp(s) >= this.goal) {
        this.winner = s;
        this.phase = 'over';
        this.offer = null;
        this.discards.clear();
        this.events.push({ e: 'win', seat: s });
        return;
      }
    }
  }

  // ---------------------------------------------------------------- where

  /** Free corners for a settlement: nothing on the neighbouring corners, a road of the seat leads there (not in the setup). */
  settlementSpots(seat: number, setup = this.phase === 'setup'): number[] {
    const { g, vb, roads } = this;
    const out: number[] = [];
    for (let v = 0; v < vb.length; v++) {
      if (vb[v] !== -1 || g.vAdj[v].some((u) => vb[u] !== -1)) continue;
      if (!setup && !g.vEdge[v].some((e) => roads[e] === seat)) continue;
      out.push(v);
    }
    return out;
  }

  citySpots(seat: number): number[] {
    return this.vb.flatMap((b, v) => (b === seat * 2 ? [v] : []));
  }

  /** Free edges a road of the seat can go to: next to its building, or on from its road (not through somebody else's building). */
  roadSpots(seat: number): number[] {
    const { g, vb, roads } = this;
    if (this.phase === 'setup') {
      return this.setupVertex < 0 ? [] : g.vEdge[this.setupVertex].filter((e) => roads[e] === -1);
    }
    const out: number[] = [];
    for (let e = 0; e < roads.length; e++) {
      if (roads[e] !== -1) continue;
      const ok = g.eV[e].some((v) => {
        if (vb[v] !== -1) return vbSeat(vb[v]) === seat;
        return g.vEdge[v].some((f) => f !== e && roads[f] === seat);
      });
      if (ok) out.push(e);
    }
    return out;
  }

  /** Seats (not `seat`) with a building next to the tile and at least one card. */
  victimsAt(hex: number, seat: number): number[] {
    const out = new Set<number>();
    for (const v of this.g.hV[hex] || []) {
      const s = vbSeat(this.vb[v]);
      if (s >= 0 && s !== seat && bagTotal(this.hands[s]) > 0) out.add(s);
    }
    return [...out].sort((a, b) => a - b);
  }

  /** What the bank gives one card for: 4, 3 with a 3 : 1 harbour, 2 with this resource's harbour. */
  rate(seat: number, res: Res): number {
    let best = BANK_RATE;
    this.vb.forEach((b, v) => {
      if (b < 0 || vbSeat(b) !== seat) return;
      const h = this.harborAt[v];
      if (h === res) best = Math.min(best, 2);
      else if (h === null) best = Math.min(best, 3);
    });
    return best;
  }

  /** The development cards the seat may play now. */
  playable(seat: number): DevKind[] {
    if (seat !== this.actor || this.devPlayed || this.over) return [];
    const when = this.phase === 'main' || (this.phase === 'roll' && this.part === 1);
    if (!when) return [];
    const kinds = new Set(
      this.devs[seat].filter((c) => c.at < this.no && c.kind !== 'point').map((c) => c.kind),
    );
    if (kinds.has('roads') && (!this.left(seat).road || !this.roadSpots(seat).length))
      kinds.delete('roads');
    if (kinds.has('plenty') && bagTotal(this.bank) === 0) kinds.delete('plenty');
    return DEV_KINDS.filter((k) => kinds.has(k));
  }

  /** Everything the seat can do right now (for its phone and the bots). */
  can(seat: number): Can {
    const me = seat === this.actor && !this.over;
    const ph = this.phase;
    const main = me && ph === 'main';
    const setup = me && ph === 'setup';
    const left = this.left(seat);
    const rates = Object.fromEntries(RES.map((r) => [r, this.rate(seat, r)])) as Record<
      Res,
      number
    >;
    const roadNow =
      (setup && this.setupNeed === 'road') || (me && ph === 'roads') || (main && left.road > 0);
    return {
      roll: me && ph === 'roll',
      end: main || (me && ph === 'roads'),
      buy: main && this.deck.length > 0,
      bank: main,
      offer: main && this.part === 1,
      answer: !!this.offer && this.offer.from !== seat && ph === 'main',
      settlement:
        setup && this.setupNeed === 'settlement'
          ? this.settlementSpots(seat, true)
          : main && left.settlement > 0
            ? this.settlementSpots(seat, false)
            : [],
      city: main && left.city > 0 ? this.citySpots(seat) : [],
      road: roadNow ? this.roadSpots(seat) : [],
      robber:
        me && ph === 'robber'
          ? this.board.hexes.flatMap((_, i) => (i === this.robber ? [] : [i]))
          : [],
      steal: me && ph === 'steal' ? this.victimsAt(this.robber, seat) : [],
      play: this.playable(seat),
      discard: this.discards.get(seat) ?? 0,
      rates,
    };
  }

  // ---------------------------------------------------------------- actions

  /** A message of a phone (anything can come in – every field is checked). */
  act(seat: number, msg: BesiedelnMsg): Result {
    if (!msg || typeof msg !== 'object') return fail('illegal');
    if (this.over) return fail('over');
    if (!Number.isInteger(seat) || seat < 0 || seat >= this.n) return fail('illegal');
    switch (msg.a) {
      case 'roll':
        return this.roll(seat);
      case 'build':
        return this.build(seat, msg.kind, Number(msg.at));
      case 'buy':
        return this.buyDev(seat);
      case 'play':
        return this.playDev(seat, msg.kind, msg.res);
      case 'robber':
        return this.moveRobber(seat, Number(msg.hex));
      case 'steal':
        return this.steal(seat, Number(msg.seat));
      case 'discard':
        return this.discard(seat, msg.res);
      case 'bank':
        return this.bankTrade(seat, msg.give, msg.get);
      case 'offer':
        return this.makeOffer(seat, msg.give, msg.get);
      case 'answer':
        return this.answer(seat, msg.ok === true);
      case 'autoDecline':
        return this.setAutoDecline(seat, msg.on);
      case 'accept':
        return this.accept(seat, Number(msg.seat));
      case 'cancel':
        return this.cancelOffer(seat);
      case 'end':
        return this.endTurn(seat);
      default:
        return fail('illegal');
    }
  }

  pay(seat: number, cost: Partial<Bag>) {
    for (const r of RES) {
      const c = cost[r] || 0;
      this.hands[seat][r] -= c;
      this.bank[r] += c;
    }
  }

  build(seat: number, kind: Piece, at: number): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (kind !== 'road' && kind !== 'settlement' && kind !== 'city') return fail('illegal');
    if (!Number.isInteger(at)) return fail('illegal');
    const ph = this.phase;
    if (ph === 'setup') {
      if (kind !== this.setupNeed) return fail(`place_${this.setupNeed}`);
      if (kind === 'settlement') {
        if (!this.settlementSpots(seat, true).includes(at)) return fail('illegal');
        this.place(seat, 'settlement', at, true);
        this.setupVertex = at;
        this.setupNeed = 'road';
        if (this.setupRound === 2) {
          const gains: Gain[] = [];
          for (const h of this.g.vHex[at]) {
            const res = YIELD[this.board.hexes[h].t];
            if (!res || this.bank[res] < 1) continue;
            this.bank[res]--;
            this.hands[seat][res]++;
            gains.push({ hex: h, v: at, seat, res, n: 1 });
          }
          this.events.push({ e: 'setupGain', seat, gains });
        }
        return OK;
      }
      if (!this.roadSpots(seat).includes(at)) return fail('illegal');
      this.place(seat, 'road', at, true);
      this.setupStep++;
      this.setupNeed = 'settlement';
      this.setupVertex = -1;
      if (this.setupStep >= this.setupOrder.length) this.startPlay();
      else this.events.push({ e: 'turn', seat: this.actor, part: 1 });
      return OK;
    }
    if (ph === 'roads') {
      if (kind !== 'road') return fail('place_road');
      if (!this.left(seat).road) return fail('no_pieces');
      if (!this.roadSpots(seat).includes(at)) return fail('illegal');
      this.place(seat, 'road', at, true);
      this.roadsLeft--;
      if (this.roadsLeft <= 0 || !this.left(seat).road || !this.roadSpots(seat).length) {
        this.roadsLeft = 0;
        this.phase = this.back;
      }
      this.checkWin();
      return OK;
    }
    if (ph !== 'main') return fail(ph === 'roll' ? 'roll_first' : 'wrong_phase');
    if (!this.left(seat)[kind]) return fail('no_pieces');
    const spots =
      kind === 'road'
        ? this.roadSpots(seat)
        : kind === 'settlement'
          ? this.settlementSpots(seat, false)
          : this.citySpots(seat);
    if (!spots.includes(at)) return fail(kind === 'settlement' ? 'no_spot' : 'illegal');
    if (!affords(this.hands[seat], COST[kind])) return fail('cost');
    this.pay(seat, COST[kind]);
    this.place(seat, kind, at, false);
    this.checkWin();
    return OK;
  }

  place(seat: number, kind: Piece, at: number, free: boolean) {
    if (kind === 'road') this.roads[at] = seat;
    else if (kind === 'settlement') this.vb[at] = seat * 2;
    else {
      this.vb[at] = seat * 2 + 1;
      this.built[seat].settlement--;
    }
    this.built[seat][kind]++;
    this.events.push({ e: 'build', seat, kind, at, free });
    // a road can make a longer road, a settlement can cut somebody's road in two
    if (kind !== 'city') this.updateLongest();
  }

  startPlay() {
    this.no = 1;
    this.part = 1;
    this.phase = 'roll';
    this.rolled = false;
    this.devPlayed = false;
    this.events.push({ e: 'play' });
    this.events.push({ e: 'turn', seat: this.stone1, part: 1 });
  }

  roll(seat: number, dice?: [number, number]): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'roll') return fail(this.rolled ? 'rolled' : 'wrong_phase');
    const d = (): number => 1 + Math.floor(this.rng() * 6);
    this.dice = dice ?? [d(), d()];
    this.rolled = true;
    const sum = this.dice[0] + this.dice[1];
    if (sum === 7) {
      this.events.push({ e: 'roll', seat, dice: this.dice, gains: [], short: [] });
      for (let s = 0; s < this.n; s++) {
        const t = bagTotal(this.hands[s]);
        if (t > HAND_LIMIT) this.discards.set(s, Math.floor(t / 2));
      }
      this.back = 'main';
      this.phase = this.discards.size ? 'discard' : 'robber';
      return OK;
    }
    const { gains, short } = this.produce(sum);
    this.events.push({ e: 'roll', seat, dice: this.dice, gains, short });
    this.phase = 'main';
    return OK;
  }

  /**
   * Every settlement (1) and city (2) next to a tile with the number – not under the robber –
   * gets the tile's resource. When the bank can't pay everybody a resource, nobody gets it
   * (unless only one player gets it: they get what is left).
   */
  produce(sum: number): { gains: Gain[]; short: Res[] } {
    const owed = Array.from({ length: this.n }, emptyBag);
    const all: Gain[] = [];
    this.board.hexes.forEach((h, i) => {
      const res = YIELD[h.t];
      if (h.n !== sum || !res || i === this.robber) return;
      for (const v of this.g.hV[i]) {
        const b = this.vb[v];
        if (b < 0) continue;
        const n = vbCity(b) ? 2 : 1;
        owed[vbSeat(b)][res] += n;
        all.push({ hex: i, v, seat: vbSeat(b), res, n });
      }
    });
    const short: Res[] = [];
    const paid = new Set<Res>();
    for (const r of RES) {
      const total = owed.reduce((s, o) => s + o[r], 0);
      if (!total) continue;
      const who = owed.flatMap((o, s) => (o[r] ? [s] : []));
      if (total <= this.bank[r]) {
        for (const s of who) this.hands[s][r] += owed[s][r];
        this.bank[r] -= total;
        paid.add(r);
      } else if (who.length === 1 && this.bank[r] > 0) {
        this.hands[who[0]][r] += this.bank[r];
        this.bank[r] = 0;
        paid.add(r);
        short.push(r);
      } else short.push(r);
    }
    return { gains: all.filter((g) => paid.has(g.res)), short };
  }

  discard(seat: number, res: unknown): Result {
    const need = this.discards.get(seat);
    if (this.phase !== 'discard' || !need) return fail('no_discard');
    const bag = cleanBag(res);
    if (!bag || bagTotal(bag) !== need) return fail('discard_count');
    if (!affords(this.hands[seat], bag)) return fail('cost');
    this.pay(seat, bag);
    this.discards.delete(seat);
    this.events.push({ e: 'discard', seat, res: bag });
    if (!this.discards.size) this.phase = 'robber';
    return OK;
  }

  moveRobber(seat: number, hex: number): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'robber') return fail('wrong_phase');
    if (!Number.isInteger(hex) || !this.board.hexes[hex]) return fail('illegal');
    if (hex === this.robber) return fail('robber_stay');
    this.robber = hex;
    this.events.push({ e: 'robber', seat, hex });
    const v = this.victimsAt(hex, seat);
    if (v.length === 1) this.rob(seat, v[0]);
    if (v.length > 1) this.phase = 'steal';
    else this.phase = this.back;
    return OK;
  }

  steal(seat: number, from: number): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'steal') return fail('wrong_phase');
    if (!this.victimsAt(this.robber, seat).includes(from)) return fail('illegal');
    this.rob(seat, from);
    this.phase = this.back;
    return OK;
  }

  /** One random card of `from` goes to `seat`. */
  rob(seat: number, from: number) {
    const cards = RES.flatMap((r) => Array<Res>(this.hands[from][r]).fill(r));
    if (!cards.length) return;
    const res = cards[Math.floor(this.rng() * cards.length)];
    this.hands[from][res]--;
    this.hands[seat][res]++;
    this.events.push({ e: 'steal', seat, from, res });
  }

  buyDev(seat: number): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'main') return fail(this.phase === 'roll' ? 'roll_first' : 'wrong_phase');
    if (!this.deck.length) return fail('deck_empty');
    if (!affords(this.hands[seat], COST.dev)) return fail('cost');
    this.pay(seat, COST.dev);
    const kind = this.deck.pop()!;
    this.devs[seat].push({ kind, at: this.no });
    this.events.push({ e: 'buy', seat, kind });
    this.checkWin();
    return OK;
  }

  playDev(seat: number, kind: DevKind, res?: unknown): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (!DEV_KINDS.includes(kind) || kind === 'point') return fail('illegal');
    if (this.devPlayed) return fail('one_card');
    if (!(this.phase === 'main' || (this.phase === 'roll' && this.part === 1)))
      return fail('wrong_phase');
    const hand = this.devs[seat];
    const i = hand.findIndex((c) => c.kind === kind && c.at < this.no);
    if (i < 0) return fail(hand.some((c) => c.kind === kind) ? 'fresh_card' : 'no_card');
    const list = Array.isArray(res) ? res : [];
    if (kind === 'plenty') {
      if (list.length !== 2 || !list.every(isRes)) return fail('illegal');
      const want = emptyBag();
      for (const r of list as Res[]) want[r]++;
      if (!affords(this.bank, want)) return fail('bank_empty');
      for (const r of RES) {
        this.bank[r] -= want[r];
        this.hands[seat][r] += want[r];
      }
    } else if (kind === 'monopoly') {
      if (list.length !== 1 || !isRes(list[0])) return fail('illegal');
    } else if (kind === 'roads') {
      if (!this.left(seat).road || !this.roadSpots(seat).length) return fail('no_spot');
    }
    hand.splice(i, 1);
    this.devPlayed = true;
    this.back = this.rolled ? 'main' : 'roll';
    if (kind === 'knight') {
      this.knights[seat]++;
      this.events.push({ e: 'dev', seat, kind });
      this.updateArmy(seat);
      this.phase = 'robber';
    } else if (kind === 'roads') {
      this.events.push({ e: 'dev', seat, kind });
      this.roadsLeft = Math.min(2, this.left(seat).road);
      this.phase = 'roads';
    } else if (kind === 'plenty') {
      this.events.push({ e: 'dev', seat, kind, res: list as Res[] });
    } else {
      const r = list[0] as Res;
      let n = 0;
      for (let s = 0; s < this.n; s++) {
        if (s === seat) continue;
        n += this.hands[s][r];
        this.hands[seat][r] += this.hands[s][r];
        this.hands[s][r] = 0;
      }
      this.events.push({ e: 'dev', seat, kind, res: [r], n });
    }
    this.checkWin();
    return OK;
  }

  bankTrade(seat: number, give: unknown, get: unknown): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'main') return fail(this.phase === 'roll' ? 'roll_first' : 'wrong_phase');
    if (!isRes(give) || !isRes(get) || give === get) return fail('illegal');
    const rate = this.rate(seat, give);
    if (this.hands[seat][give] < rate) return fail('cost');
    if (this.bank[get] < 1) return fail('bank_empty');
    this.hands[seat][give] -= rate;
    this.bank[give] += rate;
    this.bank[get]--;
    this.hands[seat][get]++;
    this.events.push({
      e: 'trade',
      seat,
      with: null,
      give: { [give]: rate },
      get: { [get]: 1 },
      rate,
    });
    return OK;
  }

  /** The player on turn (stone 1) offers a trade to everybody. */
  makeOffer(seat: number, give: unknown, get: unknown): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase !== 'main') return fail(this.phase === 'roll' ? 'roll_first' : 'wrong_phase');
    if (this.part !== 1) return fail('bank_only');
    const g = cleanBag(give);
    const w = cleanBag(get);
    if (!g || !w || !bagTotal(g) || !bagTotal(w)) return fail('offer_empty');
    if (RES.some((r) => g[r] && w[r])) return fail('offer_same');
    if (!affords(this.hands[seat], g)) return fail('cost');
    this.offer = {
      from: seat,
      give: sparse(g),
      get: sparse(w),
      // a seat with "decline automatically" has said no already
      answers: Array.from({ length: this.n }, (_, s) =>
        s !== seat && this.autoDecline[s] ? false : null,
      ),
    };
    this.events.push({ e: 'offer', seat });
    return OK;
  }

  answer(seat: number, ok: boolean): Result {
    const o = this.offer;
    if (!o || this.phase !== 'main') return fail('no_offer');
    if (seat === o.from) return fail('illegal');
    if (ok && !affords(this.hands[seat], { ...emptyBag(), ...o.get })) return fail('cost');
    o.answers[seat] = ok;
    return OK;
  }

  /** The switch "decline offers automatically"; switched on, it also declines the open offer. */
  setAutoDecline(seat: number, on: unknown): Result {
    if (typeof on !== 'boolean') return fail('illegal');
    this.autoDecline[seat] = on;
    const o = this.offer;
    if (on && o && o.from !== seat && o.answers[seat] === null) o.answers[seat] = false;
    return OK;
  }

  accept(seat: number, partner: number): Result {
    const o = this.offer;
    if (!o || this.phase !== 'main') return fail('no_offer');
    if (seat !== o.from) return fail('illegal');
    if (o.answers[partner] !== true) return fail('not_accepted');
    const give = { ...emptyBag(), ...o.give };
    const get = { ...emptyBag(), ...o.get };
    if (!affords(this.hands[seat], give)) return fail('cost');
    if (!affords(this.hands[partner], get)) {
      o.answers[partner] = null;
      return fail('partner_cost');
    }
    for (const r of RES) {
      this.hands[seat][r] += get[r] - give[r];
      this.hands[partner][r] += give[r] - get[r];
    }
    this.offer = null;
    this.events.push({ e: 'trade', seat, with: partner, give: o.give, get: o.get });
    return OK;
  }

  cancelOffer(seat: number): Result {
    if (!this.offer || this.offer.from !== seat) return fail('no_offer');
    this.offer = null;
    return OK;
  }

  /** Ends the turn (or the free road building of a development card). */
  endTurn(seat: number): Result {
    if (seat !== this.actor) return fail('not_your_turn');
    if (this.phase === 'roads') {
      this.roadsLeft = 0;
      this.phase = this.back;
      return OK;
    }
    if (this.phase !== 'main') return fail(this.phase === 'roll' ? 'roll_first' : 'wrong_phase');
    this.offer = null;
    if (this.part === 1 && this.stone2 !== null) {
      // 5–6 players: now stone 2 plays along
      this.part = 2;
      this.devPlayed = false;
      this.events.push({ e: 'turn', seat: this.stone2, part: 2 });
      this.checkWin();
      return OK;
    }
    this.no++;
    this.stone1 = (this.stone1 + 1) % this.n;
    if (this.stone2 !== null) this.stone2 = (this.stone2 + 1) % this.n;
    this.part = 1;
    this.phase = 'roll';
    this.rolled = false;
    this.devPlayed = false;
    this.events.push({ e: 'turn', seat: this.stone1, part: 1 });
    this.checkWin();
    return OK;
  }

  // ---------------------------------------------------------------- awards

  /** The longest trail of the seat's roads – not through other players' buildings. */
  longestRoad(seat: number): number {
    const { g, roads, vb } = this;
    const starts = new Set<number>();
    roads.forEach((o, e) => {
      if (o === seat) for (const v of g.eV[e]) starts.add(v);
    });
    if (!starts.size) return 0;
    const used = new Set<number>();
    let best = 0;
    const dfs = (v: number, len: number) => {
      if (len > best) best = len;
      if (len > 0 && vb[v] >= 0 && vbSeat(vb[v]) !== seat) return;
      for (const e of g.vEdge[v]) {
        if (roads[e] !== seat || used.has(e)) continue;
        used.add(e);
        const [a, b] = g.eV[e];
        dfs(a === v ? b : a, len + 1);
        used.delete(e);
      }
    };
    for (const v of starts) dfs(v, 0);
    return best;
  }

  /**
   * The longest road (at least 5): whoever has it keeps it until somebody builds a longer one.
   * When it is cut and somebody else is now longer, it moves on – if several tie for the
   * longest, or nobody has 5 any more, it is put aside until one player alone has the longest.
   */
  updateLongest() {
    this.roadLen = Array.from({ length: this.n }, (_, s) => this.longestRoad(s));
    const len = this.roadLen;
    const max = Math.max(...len);
    const h = this.longest;
    let next: number | null;
    if (h !== null && len[h] >= ROAD_MIN && len[h] >= max) next = h;
    else {
      const top = len.flatMap((l, s) => (l === max ? [s] : []));
      next = max >= ROAD_MIN && top.length === 1 ? top[0] : null;
    }
    if (next !== h) {
      this.longest = next;
      this.events.push({ e: 'award', kind: 'longest', seat: next });
    }
  }

  /** The largest army (at least 3 knights) goes to whoever played more knights than its holder. */
  updateArmy(seat: number) {
    const k = this.knights;
    if (this.army === seat || k[seat] < ARMY_MIN) return;
    if (this.army !== null && k[seat] <= k[this.army]) return;
    this.army = seat;
    this.events.push({ e: 'award', kind: 'army', seat });
  }

  // ---------------------------------------------------------------- time's up

  /**
   * A sensible move for whoever has to decide when their time runs out (or they are offline):
   * the best free corner and a road in the setup, roll, the robber onto the strongest opponent
   * tile, steal from whoever holds the most, free roads, then end the turn. Nothing is built or
   * bought for them. Discards: `autoDiscard`.
   */
  autoMove(): { seat: number; msg: BesiedelnMsg } | null {
    if (this.over || this.phase === 'discard') return null;
    const seat = this.actor;
    const can = this.can(seat);
    switch (this.phase) {
      case 'setup':
        if (this.setupNeed === 'settlement') {
          const v = bestSpot(this, can.settlement, seat);
          return { seat, msg: { a: 'build', kind: 'settlement', at: v } };
        }
        return { seat, msg: { a: 'build', kind: 'road', at: bestRoad(this, can.road, seat) } };
      case 'roll':
        return { seat, msg: { a: 'roll' } };
      case 'robber':
        return { seat, msg: { a: 'robber', hex: robberTarget(this, seat) } };
      case 'steal': {
        const v = [...can.steal].sort(
          (a, b) => bagTotal(this.hands[b]) - bagTotal(this.hands[a]),
        )[0];
        return { seat, msg: { a: 'steal', seat: v } };
      }
      case 'roads':
        if (!can.road.length) return { seat, msg: { a: 'end' } };
        return { seat, msg: { a: 'build', kind: 'road', at: bestRoad(this, can.road, seat) } };
      case 'main':
        return { seat, msg: { a: 'end' } };
      default:
        return null;
    }
  }

  /** The cards a seat gives back on a 7 when it doesn't choose: from what it has most of. */
  autoDiscard(seat: number): Bag {
    const need = this.discards.get(seat) ?? 0;
    return discardPick(this.hands[seat], need);
  }
}

// ------------------------------------------------------------------ strategy (bots, time's up)

/** What the bots and the timeouts need to know about the board. */
export interface BoardView {
  board: Board;
  g: Graph;
  vb: number[];
  roads: number[];
  robber: number;
  harborAt: (Res | null | undefined)[];
}

/** Give back `need` cards, always from what there is most of. */
export function discardPick(hand: Bag, need: number): Bag {
  const left = { ...hand };
  const out = emptyBag();
  for (let k = 0; k < need; k++) {
    const r = [...RES].sort((a, b) => left[b] - left[a])[0];
    if (!left[r]) break;
    left[r]--;
    out[r]++;
  }
  return out;
}

/** How good a free corner is for `seat`: the chances of its tiles, new resources, a harbour. */
export function spotValue(b: BoardView, v: number, seat: number): number {
  const mine = new Set<Res>();
  b.vb.forEach((x, u) => {
    if (x >= 0 && vbSeat(x) === seat)
      for (const h of b.g.vHex[u]) {
        const r = YIELD[b.board.hexes[h].t];
        if (r) mine.add(r);
      }
  });
  let score = 0;
  const seen = new Set<Res>();
  for (const h of b.g.vHex[v]) {
    const hex = b.board.hexes[h];
    const r = YIELD[hex.t];
    if (!r) continue;
    let p = pips(hex.n);
    if (h === b.robber) p *= 0.4;
    score += p;
    if (!mine.has(r) && !seen.has(r)) score += 1.5;
    seen.add(r);
    if (r === 'brick' || r === 'wood') score += 0.3;
  }
  const harbor = b.harborAt[v];
  if (harbor !== undefined) score += harbor === null ? 1 : 0.8;
  return score;
}

export function bestSpot(b: BoardView, spots: number[], seat: number): number {
  let best = spots[0];
  let bs = -Infinity;
  for (const v of spots) {
    const s = spotValue(b, v, seat) + Math.random() * 0.2;
    if (s > bs) [best, bs] = [v, s];
  }
  return best;
}

/** A road towards the best free corner within reach (else any). */
export function bestRoad(b: BoardView, spots: number[], seat: number): number {
  let best = spots[0];
  let bs = -Infinity;
  for (const e of spots) {
    let s = Math.random() * 0.3;
    for (const v of b.g.eV[e]) {
      // corners one and two steps away that could still take a settlement
      const free = (u: number) => b.vb[u] === -1 && b.g.vAdj[u].every((w) => b.vb[w] === -1);
      if (free(v)) s = Math.max(s, spotValue(b, v, seat));
      for (const u of b.g.vAdj[v]) if (free(u)) s = Math.max(s, spotValue(b, u, seat) * 0.7);
    }
    if (s > bs) [best, bs] = [e, s];
  }
  return best;
}

/** The tile that hurts the others most (by chance and buildings) and not `seat` itself. */
export function robberTarget(b: BoardView, seat: number, leader?: number): number {
  let best = -1;
  let bs = -Infinity;
  b.board.hexes.forEach((h, i) => {
    if (i === b.robber) return;
    let s = Math.random() * 0.2;
    for (const v of b.g.hV[i]) {
      const x = b.vb[v];
      if (x < 0) continue;
      const w = (vbCity(x) ? 2 : 1) * pips(h.n);
      if (vbSeat(x) === seat) s -= w * 3;
      else s += w * (vbSeat(x) === leader ? 1.6 : 1) + 0.5;
    }
    if (s > bs) [best, bs] = [i, s];
  });
  return best < 0 ? (b.robber + 1) % b.board.hexes.length : best;
}

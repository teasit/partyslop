import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { Engine, type EngineEvent } from './engine.ts';
import { besiedelnBot } from './bot.ts';
import type { GameDef } from '../../types.ts';
import {
  COST,
  DICE_MS,
  EGG_SHOW_MS,
  MAP_KINDS,
  MAX_SEATS,
  RES,
  SEAT_COLORS,
  WORLDS,
  bagTotal,
  graphOf,
  type BesiedelnEvent,
  type BesiedelnMsg,
  type BesiedelnSettings,
  type BesiedelnTypes,
  type EggInfo,
  type KrakenInfo,
  type LogEntry,
  type Table,
  type World,
} from '../../../shared/games/besiedeln.ts';

const INTRO_MS = 16_000;
const END_MS = 14_000;
/** a player who is offline gets this long before the time runs out for them */
const OFFLINE_MS = 4_000;
/** a 7: this long to choose the cards to give back */
const DISCARD_MS = 30_000;
/** placing a settlement and a road in the setup takes at most this long */
const SETUP_MS = 60_000;
/** after the time ran out mid-turn (a 7 …) the rest of the turn is shown this long at least */
const MIN_LEFT_MS = 2_500;
/** after a roll: nothing goes on until the dice landed on the screens (a little extra for the network) */
export const ROLL_HOLD_MS = DICE_MS + 200;
const LOG_MAX = 7;
/** the kraken rises about every five minutes (± KRAKEN_JITTER) … */
export const KRAKEN_EVERY_MS = 5 * 60_000;
const KRAKEN_JITTER_MS = 45_000;
/** … for this long, then dives again; killed, it sinks for this long */
export const KRAKEN_SHOW_MS = 5_000;
const KRAKEN_SINK_MS = 2_500;
/** the easter egg (a pirate ship; Mars: a flying saucer) crosses once per game, as one of these turns begins */
export const EGG_TURNS: [number, number] = [3, 10];
/** caught, it flees for this long (it crosses for EGG_SHOW_MS) */
const EGG_FLEE_MS = 3_000;

/** a log line before it gets its id */
type NewLog = LogEntry extends infer T ? (T extends unknown ? Omit<T, 'id'> : never) : never;

/**
 * Besiedeln: the classic hex settling game, turn by turn (rules: engine.ts). The game adds the
 * clock – every turn has a time limit, then the rest is played for the player (roll, robber,
 * end) – the views for the TV and the phones, the log and the achievements.
 */
class Besiedeln extends RoundGame<BesiedelnTypes, BesiedelnSettings> {
  seats: string[];
  seatOf = new Map<string, number>();
  g: Engine;
  /** the deadline of whoever decides now */
  endsAt = 0;
  /** a 7: the deadline for giving cards back */
  discardEndsAt = 0;
  /** a 7: what was left of the turn when the discarding began */
  turnLeft = 0;
  /** turn · part · setup step: a new one starts the clock anew */
  armedFor = '';
  cancelTurn: (() => void) | null = null;
  cancelDiscard: (() => void) | null = null;
  /** the dice were just rolled: true until the roll is through the engine, then the hold's timer */
  rolledNow = false;
  holding: (() => void) | null = null;
  /** the time ran out during the hold (or the auto-played turn rolled): play on after it */
  autoAfterHold = false;
  log: LogEntry[] = [];
  logId = 0;
  /** harbour and bank trades per seat (achievement "Hafenmeister") */
  harborTrades: number[];
  trades: number[];
  /** the kraken while it is up (or sinking) */
  kraken: KrakenInfo | null = null;
  krakenId = 0;
  cancelKraken: (() => void) | null = null;
  /** the easter egg while it crosses (only one per game) */
  egg: EggInfo | null = null;
  eggId = 0;
  eggTurn = EGG_TURNS[0] + Math.floor(Math.random() * (EGG_TURNS[1] - EGG_TURNS[0] + 1));
  cancelEgg: (() => void) | null = null;
  /** names and pictures: the island or Mars (the rules are the same) */
  world: World;

  constructor(ctx: Besiedeln['ctx'], s: BesiedelnSettings) {
    super(ctx, s);
    this.seats = shuffle(ctx.participants()).slice(0, MAX_SEATS);
    this.seats.forEach((pid, i) => this.seatOf.set(pid, i));
    this.g = new Engine(this.seats.length, { goal: s.vp, map: s.map });
    this.world = s.world === 'mars' ? 'mars' : 'island';
    this.harborTrades = this.seats.map(() => 0);
    this.trades = this.seats.map(() => 0);
  }

  override start() {
    this.phase = 'intro';
    this.endsAt = Date.now() + INTRO_MS;
    const table = this.table();
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt: this.endsAt, table });
    this.ctx.allPlayers((pid) => ({
      screen: 'intro',
      key: 'intro',
      seat: this.seatOf.get(pid) ?? 0,
      table,
    }));
    this.after(INTRO_MS, () => {
      this.phase = 'play';
      this.update();
      this.planKraken();
    });
  }

  // ------------------------------------------------------------------ the easter egg

  /** Once per game, as turn `eggTurn` begins: the pirate ship (Mars: the flying saucer) sets out. */
  raiseEgg() {
    const g = this.g;
    if (this.eggId || this.phase !== 'play' || g.over || g.phase === 'setup' || g.no < this.eggTurn)
      return;
    const id = ++this.eggId;
    this.egg = { id, dead: null };
    this.cancelEgg = this.ctx.timer(EGG_SHOW_MS, () => this.eggGone(id));
  }

  eggGone(id: number) {
    this.cancelEgg = null;
    if (this.egg?.id !== id) return;
    this.egg = null;
    this.broadcast();
  }

  /** A tap on the easter egg: the first to get there catches it (a hidden achievement). */
  hitEgg(seat: number, id: number) {
    const egg = this.egg;
    if (!egg || egg.id !== id || egg.dead !== null) return;
    egg.dead = seat;
    const pid = this.seats[seat];
    const mars = this.world === 'mars';
    this.ctx.unlock(pid, mars ? 'alien' : 'pirat');
    this.addLog({ k: 'egg', seat });
    this.ctx.moderate({
      kind: 'egg',
      what: mars
        ? `Eine fliegende Untertasse kreuzt über den Mars – und ${this.pname(pid)} erwischt sie.`
        : `Die Black Pearl segelt an der Insel vorbei – und ${this.pname(pid)} entert sie.`,
      weight: 0.5,
    });
    this.broadcast();
    this.cancelEgg?.();
    this.cancelEgg = this.ctx.timer(EGG_FLEE_MS, () => this.eggGone(id));
  }

  // ------------------------------------------------------------------ the kraken

  /** The next kraken in about five minutes. */
  planKraken() {
    this.cancelKraken?.();
    const ms = KRAKEN_EVERY_MS + (Math.random() * 2 - 1) * KRAKEN_JITTER_MS;
    this.cancelKraken = this.ctx.timer(ms, () => this.raiseKraken());
  }

  /** The kraken rises off a stretch of coast without a harbour, and dives again unless killed. */
  raiseKraken() {
    this.cancelKraken = null;
    if (this.phase !== 'play' || this.g.over) return;
    const graph = graphOf(this.g.board.hexes);
    const harbors = new Set(this.g.board.harbors.map((h) => h.e));
    const coast = graph.eHex.flatMap((hs, e) => (hs.length === 1 && !harbors.has(e) ? [e] : []));
    const edge = coast[Math.floor(Math.random() * coast.length)] ?? 0;
    const id = ++this.krakenId;
    this.kraken = { id, edge, dead: null };
    this.broadcast();
    this.cancelKraken = this.ctx.timer(KRAKEN_SHOW_MS, () => this.krakenGone(id));
  }

  krakenGone(id: number) {
    this.cancelKraken = null;
    if (this.kraken?.id === id) {
      this.kraken = null;
      this.broadcast();
    }
    if (this.phase === 'play' && !this.g.over) this.planKraken();
  }

  /** The third tap on the kraken: the first to get there kills it (a hidden achievement). */
  hitKraken(seat: number, id: number) {
    const k = this.kraken;
    if (!k || k.id !== id || k.dead !== null) return;
    k.dead = seat;
    const pid = this.seats[seat];
    const mars = this.world === 'mars';
    this.ctx.unlock(pid, mars ? 'erstkontakt' : 'krakenslayer');
    this.addLog({ k: 'kraken', seat });
    this.ctx.moderate({
      kind: 'kraken',
      what: mars
        ? `Ein UFO schwebt am Rand der Kolonie – und ${this.pname(pid)} fotografiert es zuerst.`
        : `Ein Kraken taucht vor der Insel auf – und ${this.pname(pid)} erlegt ihn mit drei Hieben.`,
      weight: 0.5,
    });
    this.broadcast();
    this.cancelKraken?.();
    this.cancelKraken = this.ctx.timer(KRAKEN_SINK_MS, () => this.krakenGone(id));
  }

  // ------------------------------------------------------------------ the clock

  /** What the clock belongs to: a new turn (or part, or setup step) gets a new deadline. */
  clockKey() {
    const g = this.g;
    return g.phase === 'setup' ? `s${g.setupStep}` : `t${g.no}.${g.part}`;
  }

  /** Starts the actor's clock with `ms` (offline players get a few seconds). */
  arm(ms: number) {
    this.cancelTurn?.();
    this.cancelTurn = null;
    if (this.g.over || this.phase !== 'play') return;
    const pid = this.seats[this.g.actor];
    if (!this.ctx.isOnline(pid)) ms = Math.min(ms, OFFLINE_MS);
    this.endsAt = Date.now() + ms;
    this.cancelTurn = this.ctx.timer(ms, () => {
      this.cancelTurn = null;
      this.timeUp();
    });
  }

  turnMs() {
    return this.g.phase === 'setup'
      ? Math.min(SETUP_MS, this.s.turnTime * 1000)
      : this.s.turnTime * 1000;
  }

  /** The actor's time ran out: the rest of the turn is played for them (no building). */
  timeUp(again = false) {
    const g = this.g;
    if (g.over || g.phase === 'discard') return;
    if (this.holding) {
      this.autoAfterHold = true;
      return;
    }
    const key = this.clockKey();
    const seat = g.actor;
    if (!again) this.addLog({ k: 'auto', seat });
    for (let i = 0; i < 20 && !g.over && this.clockKey() === key; i++) {
      const m = g.autoMove();
      if (!m) break;
      const r = g.act(m.seat, m.msg);
      if (!r.ok) break;
      this.drain();
      // rolled for them: the rest once the dice landed
      if (this.rolledNow) {
        this.autoAfterHold = true;
        break;
      }
      // a 7: the others give cards back first (their own clock)
      if (g.discards.size) break;
    }
    this.update();
  }

  /** Discarding: the actor's clock stands still, the discarders have their own. */
  startDiscard() {
    this.turnLeft = Math.max(MIN_LEFT_MS, this.endsAt - Date.now());
    this.cancelTurn?.();
    this.cancelTurn = null;
    this.armDiscard();
  }

  armDiscard() {
    this.cancelDiscard?.();
    const offline = [...this.g.discards.keys()].every((s) => !this.ctx.isOnline(this.seats[s]));
    const ms = offline ? OFFLINE_MS : DISCARD_MS;
    this.discardEndsAt = Date.now() + ms;
    this.cancelDiscard = this.ctx.timer(ms, () => {
      this.cancelDiscard = null;
      for (const s of [...this.g.discards.keys()]) {
        this.g.act(s, { a: 'discard', res: this.g.autoDiscard(s) });
      }
      this.drain();
      this.update();
    });
  }

  // ------------------------------------------------------------------ flow

  /** After every change: events out, clocks right, views out. */
  update() {
    const g = this.g;
    this.drain();
    if (this.rolledNow) {
      // the dice tumble on the screens: the outcome (cards, a 7, the next moves) after they landed
      this.rolledNow = false;
      this.holding = this.ctx.timer(ROLL_HOLD_MS, () => {
        this.holding = null;
        if (this.autoAfterHold) {
          this.autoAfterHold = false;
          this.timeUp(true);
        } else this.update();
      });
      return;
    }
    if (g.over) {
      this.cancelTurn?.();
      this.cancelDiscard?.();
      this.cancelTurn = this.cancelDiscard = null;
      // the game is won: the kraken leaves the island in peace
      this.cancelKraken?.();
      this.cancelKraken = null;
      this.kraken = null;
      this.cancelEgg?.();
      this.cancelEgg = null;
      this.egg = null;
      if (this.phase !== 'done') this.gameOver();
      return this.broadcast();
    }
    if (g.phase === 'discard') {
      if (!this.cancelDiscard) this.startDiscard();
    } else if (this.cancelDiscard || this.discardEndsAt) {
      // everybody gave their cards back: the actor's clock runs on
      this.cancelDiscard?.();
      this.cancelDiscard = null;
      this.discardEndsAt = 0;
      this.armedFor = this.clockKey();
      this.arm(this.turnLeft);
    }
    if (g.phase !== 'discard' && this.armedFor !== this.clockKey()) {
      this.armedFor = this.clockKey();
      this.arm(this.turnMs());
    }
    this.raiseEgg();
    this.broadcast();
  }

  gameOver() {
    const { ctx, g } = this;
    this.phase = 'done';
    const w = g.winner!;
    const name = this.pname(this.seats[w]);
    ctx.moderate({
      kind: 'over',
      what: `${name} gewinnt mit ${g.vp(w)} Siegpunkten.`,
      facts: {
        punkte: this.seats.map((p, s) => ({
          name: this.pname(p),
          punkte: g.vp(s),
          staedte: g.built[s].city,
          siedlungen: g.built[s].settlement,
        })),
      },
      weight: 0.9,
    });
    this.seats.forEach((pid, s) => {
      ctx.stat(pid, 'settlements', g.built[s].settlement + g.built[s].city);
      ctx.stat(pid, 'cities', g.built[s].city);
      ctx.stat(pid, 'knights', g.knights[s]);
      ctx.stat(pid, 'trades', this.trades[s]);
      if (g.longest === s && g.roadLen[s] >= 8) ctx.unlock(pid, 'handelsweg');
      if (g.knights[s] >= 5) ctx.unlock(pid, 'feldherr');
    });
    this.after(END_MS, () => ctx.finish(this.ranking()));
  }

  ranking() {
    const g = this.g;
    const w = g.winner;
    const others = this.seats
      .map((pid, s) => ({ pid, s, score: g.vp(s) }))
      .filter((x) => x.s !== w)
      .sort((a, b) => b.score - a.score);
    const out = others.map((x) => ({
      id: x.pid,
      score: x.score,
      rank: 2 + others.findIndex((y) => y.score === x.score),
      label: this.ctx.t('besiedeln.label', { n: x.score }),
    }));
    if (w !== null) {
      out.unshift({
        id: this.seats[w],
        score: g.vp(w),
        rank: 1,
        label: this.ctx.t('besiedeln.label', { n: g.vp(w) }),
      });
    }
    return out;
  }

  addLog(e: NewLog) {
    this.log.push({ ...e, id: ++this.logId } as LogEntry);
    if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX);
  }

  emit(ev: BesiedelnEvent) {
    this.ctx.hostEvent(ev);
    this.ctx.broadcastEvent(ev);
  }

  /** The engine's events → events, log, private news, moderator, achievements. */
  drain() {
    for (const ev of this.g.events.splice(0)) this.handle(ev);
  }

  handle(ev: EngineEvent) {
    const { g, ctx } = this;
    const pid = (s: number) => this.seats[s];
    switch (ev.e) {
      case 'build':
        this.emit({ e: 'build', seat: ev.seat, kind: ev.kind, at: ev.at });
        if (g.phase !== 'setup') this.addLog({ k: 'build', seat: ev.seat, kind: ev.kind });
        if (ev.kind === 'city')
          ctx.moderate({
            kind: 'city',
            what:
              this.world === 'mars'
                ? `${this.pname(pid(ev.seat))} baut ein Habitat zur Kuppelstadt aus.`
                : `${this.pname(pid(ev.seat))} baut eine Siedlung zur Stadt aus.`,
            weight: 0.12,
          });
        break;
      case 'roll': {
        this.rolledNow = true;
        this.emit({ e: 'roll', seat: ev.seat, dice: ev.dice, gains: ev.gains });
        this.addLog({ k: 'roll', seat: ev.seat, dice: ev.dice });
        if (ev.short.length) this.addLog({ k: 'short', res: ev.short });
        if (ev.dice[0] + ev.dice[1] === 7)
          ctx.moderate({
            kind: 'seven',
            what:
              this.world === 'mars'
                ? `${this.pname(pid(ev.seat))} würfelt eine 7: Staubsturm! Niemand bekommt etwas, wer zu viele Karten hat, muss die Hälfte abgeben, und der Sturm zieht weiter.`
                : `${this.pname(pid(ev.seat))} würfelt eine 7: niemand bekommt etwas, wer zu viele Karten hat, muss die Hälfte abgeben, und der Räuber zieht um.`,
            weight: 0.2,
            stale: () => g.phase !== 'discard' && g.phase !== 'robber',
          });
        break;
      }
      case 'discard':
        this.addLog({ k: 'discard', seat: ev.seat, n: bagTotal(ev.res) });
        break;
      case 'robber':
        this.emit({ e: 'robber', seat: ev.seat, hex: ev.hex });
        this.addLog({ k: 'robber', seat: ev.seat, from: null });
        break;
      case 'steal': {
        this.emit({ e: 'steal', seat: ev.seat, from: ev.from });
        const last = this.log[this.log.length - 1];
        if (last?.k === 'robber' && last.seat === ev.seat) last.from = ev.from;
        const news = { e: 'stolen', res: ev.res, from: ev.from, to: ev.seat } as const;
        ctx.playerEvent(pid(ev.seat), news);
        ctx.playerEvent(pid(ev.from), news);
        break;
      }
      case 'buy':
        this.emit({ e: 'buy', seat: ev.seat });
        ctx.playerEvent(pid(ev.seat), { e: 'drew', kind: ev.kind });
        this.addLog({ k: 'buy', seat: ev.seat });
        break;
      case 'dev':
        this.emit({ e: 'dev', seat: ev.seat, kind: ev.kind });
        this.addLog({ k: 'dev', seat: ev.seat, kind: ev.kind, res: ev.res, n: ev.n });
        if (ev.kind === 'monopoly' && (ev.n ?? 0) >= 6) ctx.unlock(pid(ev.seat), 'monopolist');
        if (ev.kind === 'monopoly')
          ctx.moderate({
            kind: 'monopoly',
            what: `${this.pname(pid(ev.seat))} spielt ein Monopol und bekommt von allen ${ev.n} Karten.`,
            weight: 0.4,
          });
        break;
      case 'trade':
        this.emit({ e: 'trade', seat: ev.seat, with: ev.with });
        this.addLog({ k: 'trade', seat: ev.seat, with: ev.with, give: ev.give, get: ev.get });
        this.trades[ev.seat]++;
        if (ev.with !== null) this.trades[ev.with]++;
        if (ev.rate !== undefined && ev.rate < 4 && ++this.harborTrades[ev.seat] === 5)
          ctx.unlock(pid(ev.seat), 'hafenmeister');
        break;
      case 'offer':
        this.emit({ e: 'offer', seat: ev.seat });
        break;
      case 'award':
        this.emit({ e: 'award', kind: ev.kind, seat: ev.seat });
        this.addLog({ k: 'award', kind: ev.kind, seat: ev.seat });
        if (ev.seat !== null)
          ctx.moderate({
            kind: ev.kind,
            what:
              ev.kind === 'longest'
                ? this.world === 'mars'
                  ? `${this.pname(pid(ev.seat))} hat jetzt das längste Trassennetz (${g.roadLen[ev.seat]} Stück) – zwei Siegpunkte.`
                  : `${this.pname(pid(ev.seat))} hat jetzt die längste Straße (${g.roadLen[ev.seat]} Stück) – zwei Siegpunkte.`
                : this.world === 'mars'
                  ? `${this.pname(pid(ev.seat))} hat jetzt die größte Rover-Flotte (${g.knights[ev.seat]} Patrouillen) – zwei Siegpunkte.`
                  : `${this.pname(pid(ev.seat))} hat jetzt das größte Heer (${g.knights[ev.seat]} Ritter) – zwei Siegpunkte.`,
            weight: 0.35,
          });
        break;
      case 'turn':
        this.emit({ e: 'turn', seat: ev.seat });
        break;
      case 'win':
        this.emit({ e: 'win', seat: ev.seat });
        this.addLog({ k: 'win', seat: ev.seat });
        break;
      case 'setupGain':
      case 'play':
        break;
    }
  }

  // ------------------------------------------------------------------ views

  table(): Table {
    const g = this.g;
    const over = g.over;
    return {
      hexes: g.board.hexes,
      harbors: g.board.harbors,
      vb: [...g.vb],
      roads: [...g.roads],
      robber: g.robber,
      dice: g.dice,
      bank: { ...g.bank },
      deck: g.deck.length,
      seats: this.seats.map((pid, s) => ({
        pid,
        color: SEAT_COLORS[s],
        cards: bagTotal(g.hands[s]),
        devs: g.devs[s].length,
        knights: g.knights[s],
        vp: g.vp(s, false),
        road: g.roadLen[s],
        left: g.left(s),
        ...(over ? { final: g.vp(s), points: g.pointCards(s) } : {}),
      })),
      longest: g.longest,
      army: g.army,
      turn: {
        no: g.no,
        actor: g.actor,
        stone1: g.stone1,
        stone2: g.stone2,
        part: g.part,
        phase: g.phase,
        endsAt: this.endsAt,
        setup: g.phase === 'setup' ? { round: g.setupRound, need: g.setupNeed } : null,
        discard:
          g.phase === 'discard'
            ? { seats: [...g.discards.keys()].sort((a, b) => a - b), endsAt: this.discardEndsAt }
            : null,
        roadsLeft: g.roadsLeft,
        rolled: g.rolled,
        devPlayed: g.devPlayed,
      },
      offer: g.offer ? { ...g.offer, answers: [...g.offer.answers] } : null,
      goal: g.goal,
      winner: g.winner,
      kraken: this.kraken && { ...this.kraken },
      egg: this.egg && { ...this.egg },
      world: this.world,
    };
  }

  broadcast() {
    // the dice are still tumbling: the views follow once they landed (update after the hold)
    if (this.holding) return;
    const g = this.g;
    const table = this.table();
    const log = this.log.map((l) => ({ ...l }));
    this.ctx.host({ screen: 'play', key: 'play', table, log });
    this.ctx.allPlayers((pid) => {
      const seat = this.seatOf.get(pid) ?? 0;
      return {
        screen: 'play',
        key: 'play',
        seat,
        table,
        hand: { ...g.hands[seat] },
        devs: g.devs[seat].map((c) => ({ kind: c.kind, fresh: c.at >= g.no })),
        can: g.can(seat),
        log,
        autoDecline: g.autoDecline[seat],
      };
    });
  }

  // --------------------------------------------------------------- messages

  onPlayer(pid: string, msg: BesiedelnMsg) {
    if (this.phase !== 'play' || !msg || typeof msg !== 'object') return;
    const seat = this.seatOf.get(pid);
    if (seat === undefined) return;
    if (msg.a === 'kraken') return this.hitKraken(seat, Number(msg.id));
    if (msg.a === 'egg') return this.hitEgg(seat, Number(msg.id));
    // a switch, not a move: counts while the dice tumble too
    if (msg.a === 'autoDecline') {
      if (this.g.setAutoDecline(seat, msg.on).ok) this.broadcast();
      return;
    }
    // nothing counts while the dice tumble
    if (this.holding) return;
    const r = this.g.act(seat, msg);
    if (!r.ok) {
      this.ctx.playerEvent(pid, { e: 'error', error: r.error });
      return;
    }
    this.update();
  }

  override onReconnect(pid: string) {
    const seat = this.seatOf.get(pid);
    if (seat === undefined || this.phase !== 'play') return;
    // back in time for their own turn: give them a moment
    if (seat === this.g.actor && this.g.phase !== 'discard' && !this.g.over) {
      const left = this.endsAt - Date.now();
      if (left < 20_000) this.arm(Math.min(20_000, this.turnMs()));
      this.broadcast();
    }
  }

  onLeave(pid: string) {
    const seat = this.seatOf.get(pid);
    if (seat === undefined || this.phase !== 'play' || this.g.over) return;
    if (this.g.phase === 'discard') {
      if (this.g.discards.has(seat) && this.discardEndsAt - Date.now() > OFFLINE_MS) {
        const allOff = [...this.g.discards.keys()].every((s) => !this.ctx.isOnline(this.seats[s]));
        if (allOff) {
          this.armDiscard();
          this.broadcast();
        }
      }
    } else if (seat === this.g.actor && this.endsAt - Date.now() > OFFLINE_MS) {
      this.arm(OFFLINE_MS);
      this.broadcast();
    }
  }

  override dispose() {
    super.dispose();
    this.cancelTurn?.();
    this.cancelDiscard?.();
    this.cancelKraken?.();
    this.cancelEgg?.();
    this.holding?.();
  }
}

const besiedeln: GameDef<BesiedelnSettings, BesiedelnTypes> = {
  id: 'besiedeln',
  order: 135,
  bot: besiedelnBot,
  demo: { vp: 5, turnTime: 30 },
  moderator: {
    talk: 0.3,
    about:
      'Besiedeln: das klassische Siedler-Brettspiel auf einer Insel (oder, je nach Einstellung, auf dem Mars) – reihum würfeln, Rohstoffe ernten, handeln, Straßen, Siedlungen und Städte bauen (auf dem Mars: Trassen, Habitate und Kuppelstädte). Wer zuerst die nötigen Siegpunkte hat, gewinnt.',
  },
  icon: '🏝️',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  minutes: 60,
  difficulty: 3,
  screen: 'own',
  achievements: [
    { id: 'handelsweg', icon: '🛣️' },
    { id: 'feldherr', icon: '⚔️' },
    { id: 'monopolist', icon: '💰' },
    { id: 'hafenmeister', icon: '⚓' },
    { id: 'krakenslayer', icon: '🦑', secret: true },
    { id: 'erstkontakt', icon: '👽', secret: true },
    { id: 'pirat', icon: '🏴‍☠️', secret: true },
    { id: 'alien', icon: '🛸', secret: true },
  ],
  stats: ['settlements', 'cities', 'knights', 'trades'],

  async settingsSchema({ i18n }) {
    const t = (k: string, p?: Record<string, string | number>) => i18n.t(`besiedeln.${k}`, p);
    const cost = (k: keyof typeof COST) =>
      RES.filter((r) => COST[k][r])
        .map((r) => `${COST[k][r]} ${t(`res.${r}`)}`)
        .join(' + ');
    return [
      { key: 'vp', type: 'number', min: 5, max: 15, step: 1, default: 10 },
      { key: 'turnTime', type: 'number', min: 30, max: 300, step: 15, default: 120, unit: 's' },
      {
        key: 'map',
        type: 'select',
        default: 'classic',
        options: MAP_KINDS.map((v) => ({
          value: v,
          label: t(`map.${v}`),
          desc: t(`map.${v}Desc`),
        })),
      },
      {
        key: 'world',
        type: 'select',
        default: 'island',
        options: WORLDS.map((v) => ({
          value: v,
          label: t(`world.${v}`),
          desc: t(`world.${v}Desc`),
        })),
      },
      {
        key: 'costs',
        type: 'info',
        icon: '🏠',
        text: t('settings.costsInfo', {
          road: cost('road'),
          settlement: cost('settlement'),
          city: cost('city'),
          dev: cost('dev'),
        }),
      },
    ];
  },

  create(ctx, settings) {
    return new Besiedeln(ctx, settings);
  },
};
export default besiedeln;

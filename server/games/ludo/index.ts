import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { LudoEngine } from './engine.ts';
import { ludoBot } from './bot.ts';
import {
  MAX_BOARDS,
  MAX_PER_BOARD,
  PIECES,
  inGoal,
  pickMove,
  seatsFor,
  tableSizes,
} from '../../../shared/games/ludo.ts';
import type { GameDef } from '../../types.ts';
import type {
  LudoAct,
  LudoBoard,
  LudoEvent,
  LudoMsg,
  LudoSettings,
  LudoTypes,
  Seat,
} from '../../../shared/games/ludo.ts';

const INTRO_MS = 12_000;
const END_MS = 6_000;
/** players who are offline roll and move after this long */
const OFFLINE_MS = 1_500;
/** with only one possible move, it is made by itself after this long */
const AUTO_MS = 1_100;
/** nothing to move: the roll stays on the screens this long before the turn passes */
const PASS_MS = 1_400;

interface Board {
  id: number;
  /** pid per seat */
  seats: (string | null)[];
  g: LudoEngine;
  endsAt: number;
  cancel: (() => void) | null;
  /** per seat: pieces thrown out / times thrown out / who threw it out last */
  caught: number[];
  lost: number[];
  by: (Seat | null)[];
}

/**
 * Rauswurf! – the classic race game: up to four players on one board, five to eight on two boards
 * in parallel (random seating). Every board has its own turn timer; when time is up (or the player
 * is offline) the server rolls and moves for them. The game ends when the last board is decided.
 */
class Ludo extends RoundGame<LudoTypes, LudoSettings> {
  boards: Board[] = [];
  boardOf = new Map<string, Board>();

  constructor(ctx: Ludo['ctx'], s: LudoSettings) {
    super(ctx, s);
    const order = shuffle(ctx.participants());
    let at = 0;
    tableSizes(order.length).forEach((n, id) => {
      const pids = order.slice(at, at + n);
      at += n;
      const used = seatsFor(n);
      const seats: (string | null)[] = [null, null, null, null];
      used.forEach((seat, i) => (seats[seat] = pids[i]));
      const b: Board = {
        id,
        seats,
        g: new LudoEngine(used, { mustCapture: s.mustCapture, until: s.until }),
        endsAt: 0,
        cancel: null,
        caught: [0, 0, 0, 0],
        lost: [0, 0, 0, 0],
        by: [null, null, null, null],
      };
      this.boards.push(b);
      for (const pid of pids) this.boardOf.set(pid, b);
    });
  }

  override start() {
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      tables: this.boards.map((b) => b.seats),
      mustCapture: this.s.mustCapture,
      until: this.s.until,
    });
    this.ctx.allPlayers((pid) => {
      const b = this.boardOf.get(pid)!;
      const seat = b.seats.indexOf(pid) as Seat;
      return {
        screen: 'intro',
        key: 'intro',
        seat,
        board: b.id,
        boards: this.boards.length,
        mates: b.seats.filter((p): p is string => !!p && p !== pid),
      };
    });
    this.after(INTRO_MS, () => {
      this.phase = 'play';
      for (const b of this.boards) this.arm(b);
      this.broadcast();
    });
  }

  // ------------------------------------------------------------------ flow

  pidOf(b: Board, seat: Seat) {
    return b.seats[seat]!;
  }

  /** Starts the timer of what the player to move has to do now (roll or choose a piece). */
  arm(b: Board, ms?: number) {
    b.cancel?.();
    b.cancel = null;
    const g = b.g;
    if (g.over || g.phase === 'wait') {
      b.endsAt = 0;
      return;
    }
    const pid = this.pidOf(b, g.turn);
    const wait = ms ?? (this.ctx.isOnline(pid) ? this.s.turnTime * 1000 : OFFLINE_MS);
    b.endsAt = Date.now() + wait;
    b.cancel = this.ctx.timer(wait, () => {
      b.cancel = null;
      if (g.phase === 'roll') this.roll(b, g.turn);
      else if (g.phase === 'move') {
        const m = pickMove(g.moves);
        if (m) this.move(b, g.turn, m.piece);
      }
    });
  }

  roll(b: Board, seat: Seat): boolean {
    const g = b.g;
    const pid = this.pidOf(b, seat);
    const r = g.roll(seat);
    if (!r.ok) {
      this.ctx.playerEvent(pid, { e: 'error', error: r.error });
      return false;
    }
    this.emit(b, { e: 'roll', board: b.id, pid, value: r.value });
    if (r.value === 6) {
      this.ctx.stat(pid, 'sixes');
      if (g.sixes === 3) this.ctx.unlock(pid, 'triple_six');
    }
    if (r.next === 'pass') {
      this.emit(b, { e: 'pass', board: b.id, pid });
      b.cancel?.();
      b.endsAt = 0;
      b.cancel = this.ctx.timer(PASS_MS, () => {
        b.cancel = null;
        g.next();
        this.arm(b);
        this.broadcast();
      });
    } else if (r.next === 'move' && r.moves.length === 1) this.arm(b, AUTO_MS);
    else this.arm(b);
    this.broadcast();
    return true;
  }

  move(b: Board, seat: Seat, piece: number): boolean {
    const g = b.g;
    const { ctx } = this;
    const pid = this.pidOf(b, seat);
    const r = g.move(seat, piece);
    if (!r.ok) {
      ctx.playerEvent(pid, { e: 'error', error: r.error });
      return false;
    }
    const m = r.move;
    this.emit(b, {
      e: 'move',
      board: b.id,
      pid,
      out: m.from < 0,
      goal: inGoal(m.to) && !inGoal(m.from),
    });
    if (m.captures) {
      const vs = m.captures.seat;
      const victim = this.pidOf(b, vs);
      this.emit(b, { e: 'capture', board: b.id, pid, victim });
      ctx.stat(pid, 'captures');
      if (++b.caught[seat] === 3) ctx.unlock(pid, 'hunter');
      if (b.by[seat] === vs) ctx.unlock(pid, 'revenge');
      b.lost[vs]++;
      b.by[vs] = seat;
      ctx.moderate({
        kind: 'capture',
        what: `${this.pname(pid)} wirft eine Figur von ${this.pname(victim)} raus – zurück ins Haus!`,
        weight: 0.35,
        stale: () => g.over,
      });
    }
    if (r.home) {
      const place = g.places.length;
      this.emit(b, { e: 'home', board: b.id, pid, place });
      if (place === 1 && b.lost[seat] === 0) ctx.unlock(pid, 'untouchable');
      ctx.moderate({
        kind: 'home',
        what:
          place === 1
            ? `${this.pname(pid)} hat alle Figuren im Ziel und gewinnt am Tisch!`
            : `${this.pname(pid)} ist als ${place}. mit allen Figuren im Ziel.`,
        weight: place === 1 ? 0.8 : 0.3,
      });
    }
    if (g.over) {
      g.next();
      this.emit(b, { e: 'over', board: b.id });
    } else if (!r.again) g.next();
    this.arm(b);
    this.broadcast();
    if (this.boards.every((x) => x.g.over)) this.allOver();
    return true;
  }

  /** An event for the TV and the players of the board. */
  emit(b: Board, ev: LudoEvent) {
    this.ctx.hostEvent(ev);
    for (const p of b.seats) if (p) this.ctx.playerEvent(p, ev);
  }

  allOver() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.broadcast();
    this.after(END_MS, () => this.ctx.finish(this.ranking()));
  }

  /**
   * Who is home ranks by place on their board (the winners of two boards share first place), then
   * everybody else by how far their pieces have come.
   */
  ranking() {
    const { ctx } = this;
    return this.boards.flatMap((b) =>
      b.g.seats.map((seat) => {
        const pid = this.pidOf(b, seat);
        const place = b.g.places.indexOf(seat);
        if (place >= 0)
          return {
            id: pid,
            score: 1000 - place * 200,
            label: ctx.t('ludo.label.place', { n: place + 1 }),
          };
        const home = b.g.pieces[seat].filter(inGoal).length;
        return {
          id: pid,
          score: b.g.progress(seat),
          label: ctx.t('ludo.label.pieces', { n: home, max: PIECES }),
        };
      }),
    );
  }

  // ------------------------------------------------------------------ views

  boardView(b: Board): LudoBoard {
    const g = b.g;
    return {
      id: b.id,
      seats: b.seats,
      pieces: g.pieces.map((ps, s) => (b.seats[s] ? [...ps] : [])),
      turn: g.turn,
      die: g.die,
      rolls: g.rolls,
      phase: g.phase,
      tries: g.tries,
      endsAt: b.endsAt,
      last: g.last && { ...g.last },
      places: g.places.map((s) => this.pidOf(b, s)),
      over: g.over,
    };
  }

  act(b: Board, me: Seat): LudoAct | null {
    const g = b.g;
    if (this.phase !== 'play' || g.over || g.turn !== me) return null;
    if (g.phase === 'roll') return { kind: 'roll', tries: g.tries };
    if (g.phase === 'move') return { kind: 'move', die: g.die!, moves: g.moves };
    return null;
  }

  broadcast() {
    const views = new Map(this.boards.map((b) => [b, this.boardView(b)]));
    this.ctx.host({
      screen: 'play',
      key: 'play',
      boards: [...views.values()],
      done: this.phase === 'done',
    });
    this.ctx.allPlayers((pid) => {
      const b = this.boardOf.get(pid)!;
      const me = b.seats.indexOf(pid) as Seat;
      return { screen: 'play', key: 'play', board: views.get(b)!, me, act: this.act(b, me) };
    });
  }

  // --------------------------------------------------------------- messages

  onPlayer(pid: string, msg: LudoMsg) {
    if (this.phase !== 'play' || !msg || typeof msg !== 'object') return;
    const b = this.boardOf.get(pid);
    if (!b || b.g.over) return;
    const seat = b.seats.indexOf(pid) as Seat;
    if (msg.a === 'roll') this.roll(b, seat);
    else if (msg.a === 'move' && Number.isInteger(msg.piece)) this.move(b, seat, msg.piece);
  }

  onJoin() {
    // the seats are fixed – late joiners watch
    return false;
  }

  override dispose() {
    super.dispose();
    for (const b of this.boards) b.cancel?.();
  }
}

const ludo: GameDef<LudoSettings, LudoTypes> = {
  id: 'ludo',
  order: 210,
  demo: { turnTime: 5, mustCapture: false, until: 'first' },
  bot: ludoBot,
  moderator: {
    talk: 0.3,
    about:
      'Rauswurf!: Das klassische Würfel-Laufspiel – mit einer Sechs raus aus dem Haus, einmal ums Brett, fremde Figuren rauswerfen. Bis vier Spieler an einem Brett, ab fünf Spielern zwei Bretter gleichzeitig.',
  },
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  icon: '🎲',
  minPlayers: 2,
  maxPlayers: MAX_BOARDS * MAX_PER_BOARD,
  minutes: 30,
  difficulty: 1,
  screen: 'own',
  achievements: [
    { id: 'triple_six', icon: '🎲' },
    { id: 'hunter', icon: '🎯' },
    { id: 'revenge', icon: '😤' },
    { id: 'untouchable', icon: '🛡️' },
  ],
  stats: ['captures', 'sixes'],

  async settingsSchema({ i18n }) {
    const t = i18n.t.bind(i18n);
    return [
      { key: 'turnTime', type: 'number', min: 5, max: 60, step: 5, default: 15, unit: 's' },
      { key: 'mustCapture', type: 'bool', default: false },
      {
        key: 'until',
        type: 'select',
        default: 'first',
        options: (['first', 'all'] as const).map((v) => ({
          value: v,
          label: t(`ludo.until.${v}`),
        })),
      },
      {
        key: 'tables',
        type: 'info',
        icon: '👥',
        text: t('ludo.settings.tablesInfo', { n: MAX_PER_BOARD, max: MAX_BOARDS * MAX_PER_BOARD }),
      },
    ];
  },

  create(ctx, settings) {
    return new Ludo(ctx, settings);
  },
};
export default ludo;

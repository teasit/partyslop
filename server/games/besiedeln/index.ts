import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { IslandEngine } from './engine.ts';
import type { GameDef } from '../../types.ts';
import {
  BONUS_POINTS, COST, MAX_SEATS, RES, SEAT_COLORS,
  type BesiedelnEvent, type BesiedelnMsg, type BesiedelnSettings, type BesiedelnTypes, type BoardState, type Phase, type Res,
} from '../../../shared/games/besiedeln.ts';

const INTRO_MS = 14_000;
/** the dice roll and the harvest are shown this long before building starts */
const HARVEST_MS = 5_000;
const END_MS = 9_000;

/**
 * Besiedeln: everybody settles the same island at the same time. Each round: weather + storm +
 * harvest, then a build phase with a timer (ends early when everybody pressed "Fertig"). After
 * the last round the most points win (huts and jetties 1, towns 2, the most tiles +2).
 */
class Besiedeln extends RoundGame<BesiedelnTypes, BesiedelnSettings> {
  seats: string[];
  seatOf = new Map<string, number>();
  g: IslandEngine;
  roundPhase: Phase = 'harvest';
  endsAt = 0;
  done = new Set<number>();
  /** buildings per seat this game (achievement "Baumeister") */
  built: number[];

  constructor(ctx: Besiedeln['ctx'], s: BesiedelnSettings) {
    super(ctx, s);
    this.seats = shuffle(ctx.participants()).slice(0, MAX_SEATS);
    this.seats.forEach((pid, i) => this.seatOf.set(pid, i));
    this.g = new IslandEngine(this.seats.length);
    this.built = this.seats.map(() => 0);
  }

  override start() {
    this.phase = 'intro';
    this.endsAt = Date.now() + INTRO_MS;
    const board = this.board();
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt: this.endsAt, board });
    this.ctx.allPlayers((pid) => {
      const seat = this.seatOf.get(pid);
      if (seat === undefined) return { screen: 'watch', key: 'watch' };
      return { screen: 'intro', key: 'intro', seat, color: SEAT_COLORS[seat], board };
    });
    this.after(INTRO_MS, () => {
      this.phase = 'play';
      this.nextRound();
    });
  }

  // ------------------------------------------------------------------ flow

  nextRound() {
    const { dice, gains } = this.g.startRound();
    this.roundPhase = 'harvest';
    this.done.clear();
    this.endsAt = Date.now() + HARVEST_MS;
    this.broadcast();
    this.emit({ e: 'harvest', dice, gains });
    if (dice[0] + dice[1] === 7) this.ctx.moderate({ kind: 'seven', what: 'Eine 7 wurde gewürfelt: niemand erntet, der Sturm tobt über die Insel.', weight: 0.2, stale: () => this.roundPhase !== 'harvest' });
    this.after(HARVEST_MS, () => {
      this.roundPhase = 'build';
      this.endsAt = Date.now() + this.s.buildTime * 1000;
      this.broadcast();
      this.after(this.s.buildTime * 1000, () => this.endBuild());
    });
  }

  endBuild() {
    if (this.roundPhase !== 'build') return;
    if (this.g.round >= this.s.rounds) return this.gameOver();
    this.nextRound();
  }

  gameOver() {
    const { ctx, g } = this;
    this.roundPhase = 'end';
    this.phase = 'done';
    this.endsAt = Date.now() + END_MS;
    this.broadcast();
    const bonus = g.bonusSeats();
    this.seats.forEach((pid, s) => {
      ctx.stat(pid, 'buildings', this.built[s]);
      ctx.stat(pid, 'towns', g.map.filter((t) => t.o === s && t.l === 2).length);
      if (bonus.includes(s) && bonus.length === 1) ctx.unlock(pid, 'inselkoenig');
      if (g.map.filter((t) => t.o === s && t.t === 'fisch').length >= 4) ctx.unlock(pid, 'fischer');
    });
    const best = Math.max(...this.seats.map((_, s) => g.finalScore(s)));
    ctx.moderate({
      kind: 'over',
      what: `Die Insel ist besiedelt. ${this.seats.filter((_, s) => g.finalScore(s) === best).map((p) => this.pname(p)).join(' und ')} hat die meisten Punkte.`,
      facts: { punkte: this.seats.map((p, s) => ({ name: this.pname(p), punkte: g.finalScore(s), felder: g.tiles(s) })) },
      weight: 0.8,
    });
    this.after(END_MS, () => ctx.finish(this.ranking()));
  }

  ranking() {
    return this.seats.map((pid, s) => {
      const score = this.g.finalScore(s);
      return { id: pid, score, label: this.ctx.t('besiedeln.label', { n: score, tiles: this.g.tiles(s) }) };
    });
  }

  emit(ev: BesiedelnEvent) {
    this.ctx.hostEvent(ev);
    this.ctx.broadcastEvent(ev);
  }

  // ------------------------------------------------------------------ views

  board(): BoardState {
    const g = this.g;
    return {
      round: g.round,
      rounds: this.s.rounds,
      phase: this.roundPhase,
      endsAt: this.endsAt,
      weather: g.weather,
      dice: g.dice,
      storm: g.storm,
      map: g.map.map((t) => ({ ...t })),
      seats: this.seats.map((pid, s) => ({
        pid,
        color: SEAT_COLORS[s],
        res: { ...g.bags[s] },
        points: g.points(s) + (this.roundPhase === 'end' && g.bonusSeats().includes(s) ? BONUS_POINTS : 0),
        tiles: g.tiles(s),
        done: this.done.has(s),
      })),
    };
  }

  broadcast() {
    const board = this.board();
    const bonus = this.roundPhase === 'end' ? this.g.bonusSeats() : [];
    this.ctx.host({ screen: 'play', key: 'play', board, bonus });
    const none = { huette: [], steg: [], stadt: [] };
    this.ctx.allPlayers((pid) => {
      const seat = this.seatOf.get(pid);
      if (seat === undefined) return { screen: 'watch', key: 'watch' };
      const can = this.roundPhase === 'build' && !this.done.has(seat) ? this.g.options(seat) : none;
      return { screen: 'play', key: 'play', seat, board, can, bonus };
    });
  }

  // --------------------------------------------------------------- messages

  onPlayer(pid: string, msg: BesiedelnMsg) {
    if (this.phase !== 'play' || this.roundPhase !== 'build' || !msg || typeof msg !== 'object') return;
    const seat = this.seatOf.get(pid);
    if (seat === undefined) return;
    const err = (error: string) => this.ctx.playerEvent(pid, { e: 'error', error });
    if (msg.a === 'build') {
      const tile = Number(msg.tile);
      if (!Number.isInteger(tile)) return;
      const r = this.g.build(seat, tile);
      if (!r.ok) return err(r.error);
      this.built[seat]++;
      this.done.delete(seat);
      this.emit({ e: 'built', seat, tile, kind: r.kind });
      if (r.kind === 'stadt') {
        this.ctx.moderate({ kind: 'town', what: `${this.pname(pid)} baut eine Hütte zur Stadt aus.`, weight: 0.15, stale: () => this.roundPhase !== 'build' });
      }
      if (this.g.tiles(seat) >= 10) this.ctx.unlock(pid, 'grossgrund');
      this.broadcast();
    } else if (msg.a === 'trade') {
      const give = msg.give as Res;
      const get = msg.get as Res;
      const r = this.g.trade(seat, give, get);
      if (!r.ok) return err(r.error);
      this.emit({ e: 'trade', seat, give, get });
      this.broadcast();
    } else if (msg.a === 'done') {
      this.done.add(seat);
      const waiting = this.seats.some((p, s) => !this.done.has(s) && this.ctx.isOnline(p));
      if (!waiting) this.skip();
      else this.broadcast();
    }
  }

  onJoin() {
    // the island is shared out at the start – late joiners watch
    return false;
  }
  // "Weiter" on the host (RoundGame.onHost) ends the intro, the harvest or the build phase
}

const besiedeln: GameDef<BesiedelnSettings, BesiedelnTypes> = {
  id: 'besiedeln',
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  icon: '🏝️',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  achievements: [
    { id: 'inselkoenig', icon: '👑' },
    { id: 'grossgrund', icon: '🗺️' },
    { id: 'fischer', icon: '🎣' },
  ],
  stats: ['buildings', 'towns'],

  async settingsSchema({ i18n }) {
    const cost = (k: keyof typeof COST) => RES.filter((r) => COST[k][r]).map((r) => `${COST[k][r]} ${i18n.t(`besiedeln.res.${r}`)}`).join(' + ');
    return [
      { key: 'rounds', type: 'number', min: 4, max: 20, step: 1, default: 10 },
      { key: 'buildTime', type: 'number', min: 15, max: 120, step: 5, default: 40, unit: 's' },
      { key: 'costs', type: 'info', icon: '🏠', text: i18n.t('besiedeln.settings.costsInfo', { huette: cost('huette'), steg: cost('steg'), stadt: cost('stadt') }) },
    ];
  },

  create(ctx, settings) {
    return new Besiedeln(ctx, settings);
  },
};
export default besiedeln;

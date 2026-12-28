import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { shipsBot } from './bot.ts';
import {
  MAX_PLAYERS,
  PTS_HIT,
  PTS_LAST,
  PTS_SINK,
  SEAS,
  autoAim,
  cellsOf,
  cleanFleet,
  randomFleet,
  schedule,
  seaFor,
  type Aim,
  type Battle,
  type SeaName,
  type SeaView,
  type Ship,
  type ShipsMsg,
  type ShipsSettings,
  type ShipsTypes,
  type Shot,
  type Volley,
} from '../../../shared/games/ships.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 14_000;
const PLACE_MS = 60_000;
const END_MS = 9_000;
/** whose turn it is, but the phone is gone: the server aims for them after this long */
const OFFLINE_MS = 1_500;

/** A player's fleet and what the others know of it. */
export interface Sea {
  pid: string;
  ships: Ship[];
  /** cells that were shot at */
  shot: Set<number>;
  /** indexes into `ships`, in the order they went down */
  sunk: number[];
}

/** What everybody may know of a sea. */
export function publicSea(s: Sea, size: number): SeaView {
  const down = new Set(s.sunk.flatMap((i) => cellsOf(s.ships[i], size)));
  const afloat = s.ships.filter((_, i) => !s.sunk.includes(i));
  const alive = new Set(afloat.flatMap((x) => cellsOf(x, size)));
  const shot = [...s.shot];
  return {
    pid: s.pid,
    misses: shot.filter((c) => !alive.has(c) && !down.has(c)),
    hits: shot.filter((c) => alive.has(c)),
    sunk: s.sunk.map((i) => s.ships[i]),
    left: afloat.map((x) => x.len),
  };
}

/** Lets the shots land one after the other: what each of them hits, and which ships go down. */
export function resolve(
  seas: Map<string, Sea>,
  shots: (Aim & { by: string })[],
  size: number,
): Shot[] {
  const seen = new Set<string>();
  return shots.map(({ by, sea, cell }) => {
    const s = seas.get(sea)!;
    const i = s.ships.findIndex((x) => cellsOf(x, size).includes(cell));
    const shot: Shot = { by, sea, cell, hit: i >= 0 };
    const key = `${sea}|${cell}`;
    if (seen.has(key)) shot.again = true;
    seen.add(key);
    s.shot.add(cell);
    if (i >= 0 && !s.sunk.includes(i) && cellsOf(s.ships[i], size).every((c) => s.shot.has(c))) {
      s.sunk.push(i);
      shot.sunk = s.ships[i];
    }
    return shot;
  });
}

/**
 * Schiffe versenken: everybody hides a fleet, then they shoot – by turns (whoever hits shoots again)
 * or all at once in salvos. The last fleet afloat ends the game; the points decide.
 */
class Ships extends RoundGame<ShipsTypes, ShipsSettings> {
  order: string[] = [];
  size: number = SEAS.large.size;
  fleet: readonly number[] = SEAS.large.fleet;
  salvo = false;
  seas = new Map<string, Sea>();
  ready = new Set<string>();
  round = 0;
  turn: string | null = null;
  /** aimed and fired in this round, in the order it came in */
  aims = new Map<string, Aim[]>();
  volley: Volley | null = null;
  /** the seas as they were before the volley that flies */
  before: SeaView[] | null = null;
  endsAt = 0;
  winner: string | null = null;
  /** hits in a row; shots fired so far */
  streak = new Map<string, number>();

  override start() {
    this.initScores();
    this.order = shuffle(this.ctx.participants());
    const n = this.order.length;
    const sea = SEAS[this.s.sea === 'auto' ? seaFor(n) : this.s.sea];
    this.size = sea.size;
    this.fleet = sea.fleet;
    this.salvo = this.s.mode === 'auto' ? n > 2 : this.s.mode === 'salvo';
    for (const pid of this.order)
      this.seas.set(pid, {
        pid,
        ships: randomFleet(this.size, this.fleet),
        shot: new Set(),
        sunk: [],
      });
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      salvo: this.salvo,
      shots: this.shotsPerTurn,
      fleet: [...this.fleet],
      ghosts: this.s.ghosts && n > 2,
    });
    this.ctx.allPlayers(() => ({
      screen: 'intro',
      key: 'intro',
      salvo: this.salvo,
      shots: this.shotsPerTurn,
    }));
    this.after(INTRO_MS, () => this.place());
  }

  get shotsPerTurn() {
    return this.salvo ? this.s.shots : 1;
  }

  // ------------------------------------------------------------------ hiding the fleet

  place() {
    this.phase = 'place';
    this.endsAt = Date.now() + PLACE_MS;
    this.sendPlace();
    this.after(PLACE_MS + this.ctx.grace(), () => this.battle());
    this.waitFor(
      (p) => this.ready.has(p),
      700,
      () => this.battle(),
    );
  }

  sendPlace() {
    this.ctx.host({
      screen: 'place',
      key: 'place',
      endsAt: this.endsAt,
      size: this.size,
      fleet: [...this.fleet],
      order: this.order,
      ready: [...this.ready],
    });
    this.ctx.allPlayers((pid) => ({
      screen: 'place',
      key: 'place',
      endsAt: this.endsAt,
      size: this.size,
      ships: this.seas.get(pid)!.ships,
      ready: this.ready.has(pid),
      done: this.ready.size,
      players: this.order.length,
    }));
  }

  // ------------------------------------------------------------------ the battle

  battle() {
    this.turn = this.salvo ? null : this.order[0];
    this.aim();
  }

  afloat(pid: string) {
    return this.seas.get(pid)!.sunk.length < this.fleet.length;
  }

  /** May shoot in this round: with a ship left, or from the lifeboat. */
  shoots(pid: string) {
    return (this.afloat(pid) || this.s.ghosts) && (this.turn === null || this.turn === pid);
  }

  /** From the lifeboat there is a single shot. */
  shotsOf(pid: string) {
    return this.afloat(pid) ? this.shotsPerTurn : 1;
  }

  views(): SeaView[] {
    return this.order.map((p) => publicSea(this.seas.get(p)!, this.size));
  }

  aim() {
    this.phase = 'aim';
    this.round++;
    this.volley = null;
    this.before = null;
    this.aims.clear();
    const alone = this.turn !== null && !this.ctx.isOnline(this.turn);
    const ms = alone ? OFFLINE_MS : this.s.aimTime * 1000;
    this.endsAt = Date.now() + ms;
    this.broadcast();
    this.after(ms + this.ctx.grace(), () => this.fire());
    this.waitFor(
      (p) => this.aims.has(p),
      300,
      () => this.fire(),
      () => this.order.filter((p) => this.shoots(p)),
    );
  }

  fire() {
    const seas = this.views();
    const shots: (Aim & { by: string })[] = [];
    for (const [by, aims] of this.aims) for (const a of aims) shots.push({ by, ...a });
    // whoever didn't aim in time: the gunner fires somewhere
    for (const by of this.order)
      if (this.shoots(by) && !this.aims.has(by))
        for (const a of autoAim(seas, by, this.size, this.shotsOf(by))) shots.push({ by, ...a });
    this.phase = 'fire';
    this.before = seas;
    this.volley = { at: Date.now(), shots: resolve(this.seas, shots, this.size) };
    this.broadcast();
    this.after(schedule(this.volley.shots).end, () => this.landed());
  }

  /** Points, achievements and what is next – after everybody has seen it. */
  landed() {
    const { ctx } = this;
    const shots = this.volley!.shots;
    const sank = new Map<string, number>();
    for (const s of shots) {
      const row = s.hit ? (this.streak.get(s.by) ?? 0) + 1 : 0;
      this.streak.set(s.by, row);
      if (row === 4) ctx.unlock(s.by, 'spree');
      if (!s.hit) continue;
      ctx.stat(s.by, 'hits');
      this.addScore(s.by, PTS_HIT);
      if (!s.sunk) continue;
      ctx.stat(s.by, 'sunk');
      this.addScore(s.by, PTS_SINK);
      sank.set(s.by, (sank.get(s.by) ?? 0) + 1);
      if (!this.before!.find((b) => b.pid === s.by)!.left.length) ctx.unlock(s.by, 'ghost');
      const out = !this.afloat(s.sea);
      ctx.moderate({
        kind: 'sunk',
        what: out
          ? 'Schiffe versenken: Das letzte Schiff einer Flotte ist gesunken.'
          : 'Schiffe versenken: Ein Schiff wurde versenkt.',
        facts: { schuetze: this.pname(s.by), opfer: this.pname(s.sea), laenge: s.sunk.len },
        weight: out ? 0.7 : 0.35,
        stale: () => this.phase === 'done',
      });
    }
    for (const [pid, n] of sank) if (n >= 2) ctx.unlock(pid, 'double');
    const left = this.order.filter((p) => this.afloat(p));
    if (left.length <= 1) return this.end(left[0] ?? null);
    // by turns: a hit shoots again
    if (this.turn !== null && !(shots[0]?.hit && this.shoots(this.turn))) this.next();
    this.aim();
  }

  next() {
    const n = this.order.length;
    const from = this.order.indexOf(this.turn!);
    for (let i = 1; i <= n; i++) {
      const pid = this.order[(from + i) % n];
      if (this.afloat(pid) || this.s.ghosts) {
        this.turn = pid;
        return;
      }
    }
  }

  end(winner: string | null) {
    this.phase = 'end';
    this.volley = null;
    this.before = null;
    this.turn = null;
    this.winner = winner;
    if (winner) {
      this.addScore(winner, PTS_LAST);
      const s = this.seas.get(winner)!;
      if (!s.sunk.length) this.ctx.unlock(winner, 'untouched');
    }
    this.endsAt = Date.now() + END_MS;
    this.broadcast();
    this.after(END_MS, () => this.finish());
  }

  finish() {
    this.phase = 'done';
    this.ctx.save();
    this.ctx.finish(
      this.standings().map((r) => ({
        id: r.pid,
        score: r.score,
        label: this.ctx.t('ships.label', { n: r.score }),
      })),
    );
  }

  // ------------------------------------------------------------------ views

  broadcast() {
    const phase = this.phase as Battle['phase'];
    const battle: Battle = {
      phase,
      round: this.round,
      size: this.size,
      seas: this.before ?? this.views(),
      points: Object.fromEntries(this.scores),
      turn: this.turn,
      endsAt: this.endsAt,
      fired: [...this.aims.keys()],
      volley: this.volley,
      winner: this.winner,
      found:
        phase === 'end'
          ? [...this.seas.values()].map((s) => ({
              pid: s.pid,
              ships: s.ships.filter((_, i) => !s.sunk.includes(i)),
            }))
          : [],
    };
    this.ctx.host({ screen: 'battle', key: 'battle', ...battle });
    this.ctx.allPlayers((pid) => ({
      screen: 'battle',
      key: 'battle',
      ...battle,
      me: pid,
      ships: this.seas.get(pid)!.ships,
      shots: phase === 'aim' && this.shoots(pid) && !this.aims.has(pid) ? this.shotsOf(pid) : 0,
    }));
  }

  // ------------------------------------------------------------------ messages

  onPlayer(pid: string, msg: ShipsMsg) {
    if (!msg || typeof msg !== 'object' || !this.seas.has(pid)) return;
    if (msg.a === 'fleet' && this.phase === 'place') this.takeFleet(pid, msg);
    else if (msg.a === 'fire' && this.phase === 'aim') this.takeAims(pid, msg.aims);
  }

  takeFleet(pid: string, msg: { ships: unknown; ready: unknown }) {
    const ships = cleanFleet(msg.ships, this.size, this.fleet);
    if (!ships) return this.ctx.playerEvent(pid, { e: 'error', error: 'fleet' });
    this.seas.get(pid)!.ships = ships;
    const was = this.ready.has(pid);
    if (msg.ready === true) this.ready.add(pid);
    else this.ready.delete(pid);
    if (was !== this.ready.has(pid)) this.sendPlace();
  }

  takeAims(pid: string, aims: unknown) {
    if (!this.shoots(pid) || this.aims.has(pid) || this.ctx.actedAt(pid) > this.endsAt) return;
    const n = this.shotsOf(pid);
    const seen = new Set<string>();
    const clean: Aim[] = [];
    for (const a of Array.isArray(aims) ? aims.slice(0, n) : []) {
      const { sea, cell } = (a ?? {}) as Partial<Aim>;
      const s = typeof sea === 'string' && sea !== pid ? this.seas.get(sea) : undefined;
      if (!s || !Number.isInteger(cell) || cell! < 0 || cell! >= this.size ** 2) continue;
      if (!this.afloat(s.pid) || s.shot.has(cell!) || seen.has(`${sea}|${cell}`)) continue;
      seen.add(`${sea}|${cell}`);
      clean.push({ sea: s.pid, cell: cell! });
    }
    if (!clean.length) return this.ctx.playerEvent(pid, { e: 'error', error: 'aim' });
    this.aims.set(pid, clean);
    this.broadcast();
  }
}

const ships: GameDef<ShipsSettings, ShipsTypes> = {
  id: 'ships',
  order: 132,
  bot: shipsBot,
  demo: { mode: 'salvo', sea: 'small', shots: 3, aimTime: 10, ghosts: true },
  party: { sea: 'small' },
  moderator: {
    talk: 0.35,
    about:
      'Schiffe versenken: Jeder versteckt eine Flotte in seinem Meer und schießt auf die Felder der anderen. Zu zweit abwechselnd, ab drei Spielern feuern alle gleichzeitig. Wessen Flotte als letzte schwimmt, bekommt Extrapunkte.',
  },
  beta: true,
  icon: '🚢',
  minPlayers: 2,
  maxPlayers: MAX_PLAYERS,
  minutes: 8,
  difficulty: 1,
  screen: 'own',
  achievements: [
    { id: 'spree', icon: '🎯' },
    { id: 'double', icon: '💥' },
    { id: 'untouched', icon: '🛡️' },
    { id: 'ghost', icon: '🛟', secret: true },
  ],
  stats: ['sunk', 'hits'],

  async settingsSchema({ i18n }) {
    const t = i18n.t.bind(i18n);
    const select = <T extends string>(key: string, values: readonly T[]) => ({
      key,
      type: 'select' as const,
      default: 'auto',
      options: values.map((value) => ({ value, label: t(`ships.${key}.${value}`) })),
    });
    return [
      select('mode', ['auto', 'turns', 'salvo']),
      select('sea', ['auto', ...(Object.keys(SEAS) as SeaName[])]),
      { key: 'shots', type: 'number', min: 1, max: 5, step: 1, default: 2 },
      { key: 'aimTime', type: 'number', min: 10, max: 60, step: 5, default: 25, unit: 's' },
      { key: 'ghosts', type: 'bool', default: true },
    ];
  },

  create(ctx, settings) {
    return new Ships(ctx, settings);
  },
};
export default ships;

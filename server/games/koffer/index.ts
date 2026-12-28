import { RoundGame } from '../base.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import type { GameDef } from '../../types.ts';
import type { Team } from '../../../shared/protocol.ts';
import { Bay, type BayEvent } from './bay.ts';
import { cruise, type Speed } from './pace.ts';
import { kofferBot } from './bot.ts';
import {
  COUNTDOWN_MS,
  MAX_PLAYERS,
  POINTS,
  ROWS,
  TICK_MS,
  widthFor,
  type BayInfo,
  type BayTick,
  type KofferEvent,
  type KofferSettings,
  type KofferTypes,
  type Play,
} from '../../../shared/games/koffer.ts';

const INTRO_MS = 14_000;
const RESULT_MS = 9000;
/** the takeoff is seen before the result covers it */
const END_MS = 2600;
/** relay: the breath between a piece at rest and the next one (s) */
const BREATH = 0.2;
/** together: the breath once every bay is done with a wave (s) */
const WAVE_BREATH = 0.6;
/** achievements */
const TRIPLE = 3;
const FLYER_PLANES = 3;
const TIDY_ROWS = ROWS / 2;
const TIDY_GOAL = 10;

interface Crew {
  bay: Bay;
  /** the team; null: a player alone, or everybody together */
  team: Team | null;
  color: string;
  /** relay: seconds until the next piece comes, whether or not the last one lies */
  wait: number;
  /** relay: seconds since the last piece came to rest with nothing in the air */
  idle: number;
  flightsWon: number;
  /** points before this flight */
  before: number;
}

/** What a phone that shows one bay needs of an event: of the others only how full their planes are. */
function ofBay(e: KofferEvent, bay: number): KofferEvent | null {
  if (e.e === 'bulky') return e.to === bay ? e : null;
  if (e.e !== 'tick') return e.bay === bay ? e : null;
  const bays = e.bays.flatMap((b): BayTick[] => {
    if (b.bay === bay) return [b];
    const { loaded, points, over } = b;
    if (loaded === undefined && points === undefined && over === undefined) return [];
    return [{ bay: b.bay, loaded, points, over }];
  });
  return bays.length ? { e: 'tick', bays } : null;
}

/**
 * Übergepäck: crews stow luggage on a belt; full rows roll into their plane. Relay: the pieces come
 * one after the other, faster and faster, until the whole crew is stowing at once. Together:
 * everybody gets a piece at the same time, on a steady beat. The first full plane wins the
 * flight; a bay that overflows is closed. Alone, or all on one plane: it goes on until then.
 */
class Koffer extends RoundGame<KofferTypes, KofferSettings> {
  crews: Crew[];
  /** one bay for everybody: no opponents */
  coop: boolean;
  w: number;
  flight = 0;
  goAt = 0;
  /** seconds this flight has been played (stands still while paused) */
  t = 0;
  /** when the last step was (ms), and how fast the pieces fall since then (ms per row) */
  now = 0;
  fall = 1000;
  /** together: seconds until the next wave, and since every bay is done */
  wave = 0;
  waveIdle = 0;
  /** the view of this flight */
  view: (Play & { screen: 'play' }) | null = null;
  /** who sees all bays (a PC): they hear everything, a phone only of its own bay */
  wide = new Set<string>();
  /** pid → rows their pieces completed */
  rows = new Map<string, number>();
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });

  constructor(ctx: Koffer['ctx'], s: KofferSettings) {
    super(ctx, s);
    const teams = ctx.teams();
    const pids = ctx.participants();
    this.coop = !teams.length && (s.coop || pids.length === 1);
    const sizes = teams.length ? teams.map((x) => x.members.length) : [this.coop ? pids.length : 1];
    this.w = widthFor(Math.max(...sizes));
    const crew = (members: string[], team: Team | null): Crew => ({
      bay: new Bay(members, this.w),
      team,
      color: team?.color ?? ctx.profile(members[0])?.color ?? '#3ee0d0',
      wait: 0,
      idle: 0,
      flightsWon: 0,
      before: 0,
    });
    this.crews = teams.length
      ? teams.map((x) => crew(x.members, x))
      : this.coop
        ? [crew(pids, null)]
        : pids.map((pid) => crew([pid], null));
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const { flow, goal, bulky } = this.s;
    const intro = {
      screen: 'intro' as const,
      key: 'intro',
      flow,
      goal,
      bulky,
      coop: this.coop,
      flights: this.flights,
    };
    this.ctx.host({ ...intro, endsAt: Date.now() + INTRO_MS });
    this.ctx.allPlayers(() => intro);
    this.ctx.audience(intro);
    this.after(INTRO_MS, () => this.nextFlight());
  }

  /** 0: co-op, it goes on until the bay overflows. */
  get flights(): number {
    return this.coop ? 0 : this.s.flights;
  }

  nextFlight() {
    this.flight++;
    for (const c of this.crews) {
      const { points } = c.bay;
      c.bay = new Bay(c.bay.crew, this.w);
      // who starts moves on with every flight
      c.bay.turn = (this.flight - 1) % c.bay.crew.length;
      c.bay.points = points;
      c.before = points;
      c.wait = c.idle = 0;
    }
    this.t = this.wave = this.waveIdle = 0;
    this.goAt = Date.now() + COUNTDOWN_MS;
    this.phase = 'play';
    this.broadcast();
    this.loop.start();
  }

  step(dt: number, now: number) {
    this.now = now;
    if (now >= this.goAt) {
      this.t += dt;
      const speed = cruise(this.s.flow, this.s.pace, this.t, this.coop, this.crews[0].bay.planes);
      this.fall = speed.fall * 1000;
      if (this.s.flow === 'relay') for (const c of this.crews) this.relay(c, dt, speed);
      else this.together(dt, speed);
      if (this.phase !== 'play') return;
      for (const c of this.crews) {
        this.handle(c, c.bay.step(dt, speed.fall));
        if (this.phase !== 'play') return;
      }
    }
    this.tick();
  }

  /** The crew's players who are here and have nothing in the air, whose turn it is first. */
  free(c: Crew): string[] {
    const { crew, air, turn } = c.bay;
    return [...crew.slice(turn), ...crew.slice(0, turn)].filter(
      (p) => !air.has(p) && this.ctx.isOnline(p),
    );
  }

  give(c: Crew, pid: string) {
    c.bay.spawn(pid);
    c.bay.turn = (c.bay.crew.indexOf(pid) + 1) % c.bay.crew.length;
  }

  /** One after the other: the next piece comes when the last one lies, or when its time is up. */
  relay(c: Crew, dt: number, { gap }: Speed) {
    if (c.bay.over) return;
    c.wait -= dt;
    c.idle = c.bay.air.size ? 0 : c.idle + dt;
    if (c.wait > 0 && c.idle < BREATH) return;
    const [pid] = this.free(c);
    // everybody has their hands full: whoever is done first goes on
    if (!pid) return;
    this.give(c, pid);
    c.wait = gap;
    c.idle = 0;
  }

  /**
   * Everybody at once: a wave on every beat, the same for all bays – sooner only when all of them
   * are done. Every crew gets as many pieces; in a bigger one they take turns at sitting out.
   */
  together(dt: number, { gap }: Speed) {
    const open = this.crews.filter(
      (c) => !c.bay.over && c.bay.crew.some((p) => this.ctx.isOnline(p)),
    );
    if (!open.length) return;
    this.wave -= dt;
    this.waveIdle = open.some((c) => c.bay.air.size) ? 0 : this.waveIdle + dt;
    if (this.wave > 0 && this.waveIdle < WAVE_BREATH) return;
    // time is up: what is still in the air falls
    for (const c of open)
      for (const p of [...c.bay.air.values()]) {
        if (c.bay.air.has(p.pid)) this.handle(c, c.bay.drop(p));
        if (this.phase !== 'play') return;
      }
    const n = Math.min(...open.map((c) => c.bay.crew.filter((p) => this.ctx.isOnline(p)).length));
    for (const c of open)
      if (!c.bay.over) for (const p of this.free(c).slice(0, n)) this.give(c, p);
    this.wave = gap;
    this.waveIdle = 0;
  }

  /** To the TV, and to every phone what its screen shows: less to send, and less to wake up for. */
  event(e: KofferEvent) {
    const { ctx, wide } = this;
    ctx.hostEvent(e);
    // the audience may be on a PC, too
    if (this.crews.length === 1 || ctx.audienceMembers().length) return ctx.broadcastEvent(e);
    this.crews.forEach((c, bay) => {
      const mine = ofBay(e, bay);
      for (const pid of c.bay.crew) {
        const it = wide.has(pid) ? e : mine;
        if (it) ctx.playerEvent(pid, it);
      }
    });
  }

  handle(c: Crew, events: BayEvent[]) {
    const bay = this.crews.indexOf(c);
    for (const e of events) {
      if (e.e === 'rest') {
        this.event({ ...e, bay });
        this.ctx.stat(e.pid, 'pieces');
      } else if (e.e === 'load') this.loadRows(c, bay, e);
      else {
        this.event({ e: 'over', bay });
        this.ctx.unlock(e.pid, 'overweight');
        const open = this.crews.filter((x) => !x.bay.over);
        if (this.coop) this.endFlight('over', null);
        else if (open.length === 1) this.endFlight('over', open[0]);
      }
      if (this.phase !== 'play') return;
    }
  }

  loadRows(c: Crew, bay: number, e: Extract<BayEvent, { e: 'load' }>) {
    const n = e.rows.length;
    const { pid, rows } = e;
    this.event({ e: 'load', bay, pid, rows });
    c.bay.points += n * POINTS.row;
    this.rows.set(pid, (this.rows.get(pid) ?? 0) + n);
    this.ctx.stat(pid, 'rows', n);
    if (n >= TRIPLE) this.ctx.unlock(pid, 'triple');
    if (e.handbag) this.ctx.unlock(pid, 'handbag');
    if (c.bay.loaded >= this.s.goal) {
      this.event({ e: 'takeoff', bay });
      if (!this.coop) return this.endFlight('full', c);
      c.bay.points += POINTS.plane;
      c.bay.nextPlane(this.s.goal);
      if (c.bay.planes === FLYER_PLANES) for (const p of c.bay.crew) this.ctx.unlock(p, 'flyer');
    }
    if (n < 2 || !this.s.bulky || this.coop) return;
    // to whoever is ahead of the others
    const to = this.crews
      .filter((x) => x !== c && !x.bay.over)
      .sort((a, b) => b.bay.loaded - a.bay.loaded)[0];
    if (!to) return;
    to.bay.sendBulky(n - 1);
    this.event({ e: 'bulky', from: bay, to: this.crews.indexOf(to), n: n - 1 });
  }

  endFlight(how: 'full' | 'over', winner: Crew | null) {
    this.phase = 'end';
    this.loop.stop();
    if (winner) {
      winner.flightsWon++;
      winner.bay.points += POINTS.plane;
      if (this.s.goal >= TIDY_GOAL && winner.bay.peak <= TIDY_ROWS)
        for (const p of winner.bay.crew) this.ctx.unlock(p, 'tidy');
    }
    this.tick();
    this.after(END_MS, () => this.result(how, winner));
  }

  result(how: 'full' | 'over', winner: Crew | null) {
    this.phase = 'result';
    const last = this.coop || this.flight >= this.s.flights;
    const { planes, points } = this.crews[0].bay;
    const record = this.record;
    const view = {
      screen: 'result' as const,
      key: `e${this.flight}`,
      flight: this.flight,
      flights: this.flights,
      how,
      planes,
      record,
      last,
      bays: this.crews.map((c) => ({
        name: c.team?.name ?? null,
        color: c.color,
        crew: c.bay.crew,
        loaded: c.bay.loaded,
        over: c.bay.over,
        won: c === winner,
        gained: c.bay.points - c.before,
        points: c.bay.points,
      })),
    };
    if (this.coop && points > record) {
      (this.ctx.data().records ??= {})[this.recordKey] = points;
      this.ctx.save();
    }
    this.ctx.host({ ...view, endsAt: Date.now() + RESULT_MS });
    this.ctx.allPlayers(() => view);
    this.ctx.audience(view);
    this.after(RESULT_MS, () => (last ? this.finish() : this.nextFlight()));
    const { flight } = this;
    this.ctx.moderate({
      kind: 'summary',
      what: this.coop
        ? 'Übergepäck: Der Laderaum ist übergelaufen, das Spiel ist vorbei. Kommentiere das Ergebnis kurz.'
        : how === 'full'
          ? 'Ein Flugzeug ist voll beladen und hebt ab. Kommentiere den Flug kurz.'
          : 'Bei den anderen ist der Laderaum übergelaufen: Übergepäck! Kommentiere das kurz.',
      facts: this.coop
        ? { flugzeuge: planes, punkte: points, rekord: record }
        : {
            sieger: winner && this.nameOf(winner),
            stand: this.crews.map((c) => ({ wer: this.nameOf(c), punkte: c.bay.points })),
          },
      weight: 0.6,
      stale: () => this.flight !== flight || this.phase !== 'result',
    });
  }

  nameOf(c: Crew): string {
    return c.team?.name ?? c.bay.crew.map((p) => this.pname(p)).join(', ');
  }

  finish() {
    this.phase = 'done';
    const { ctx } = this;
    ctx.save();
    if (this.coop) {
      // together there is no winner: the places go by the rows everybody completed
      const { points, crew } = this.crews[0].bay;
      return ctx.finish(
        crew.map((id) => {
          const n = this.rows.get(id) ?? 0;
          return {
            id,
            score: crew.length > 1 ? n : points,
            label: ctx.t(crew.length > 1 ? 'koffer.label.rows' : 'koffer.label.points', {
              n: crew.length > 1 ? n : points,
            }),
          };
        }),
      );
    }
    ctx.finish(
      this.crews.flatMap((c) =>
        c.bay.crew.map((id) => ({
          id,
          score: c.bay.points,
          label: ctx.t('koffer.label.points', { n: c.bay.points }),
        })),
      ),
      this.crews[0].team
        ? { teams: this.crews.map((c) => ({ id: c.team!.id, score: c.bay.points })) }
        : {},
    );
  }

  // ------------------------------------------------------------------ views

  get recordKey(): string {
    return `${this.s.flow}:${this.s.pace}:${this.s.goal}:${this.crews[0].bay.crew.length}`;
  }

  get record(): number {
    return (this.coop && this.ctx.data().records?.[this.recordKey]) || 0;
  }

  /** Relay: whose piece comes next. */
  upNext(c: Crew): string | null {
    return this.s.flow === 'relay' && c.bay.crew.length > 1 ? (this.free(c)[0] ?? null) : null;
  }

  broadcast() {
    const state = (c: Crew) => {
      // the last step is long ago after a pause
      const now = Math.max(this.now, Date.now() - TICK_MS);
      return c.bay.state(this.upNext(c), now, this.fall);
    };
    // The view stays alive: whoever (re)connects or comes back after a pause gets it again, with
    // the bays as they are then – the events only tell what changes.
    const bays: BayInfo[] = this.crews.map((c) => ({
      name: c.team?.name ?? null,
      color: c.color,
      crew: c.bay.crew,
      get state() {
        return state(c);
      },
    }));
    const view = (this.view = {
      screen: 'play' as const,
      key: `f${this.flight}`,
      flight: this.flight,
      flights: this.flights,
      goal: this.s.goal,
      w: this.w,
      flow: this.s.flow,
      goAt: this.goAt,
      record: this.record,
      bays,
    });
    this.ctx.host(view);
    this.ctx.allPlayers((me) => ({ ...view, me }));
    this.ctx.audience({ ...view, me: '' });
  }

  /** Tells everybody what is new – a piece that just falls is not (`Bay.news`). */
  tick() {
    const bays = this.crews.flatMap((c, bay) => {
      const news = c.bay.news(this.upNext(c), this.now, this.fall);
      return news ? [{ bay, ...news }] : [];
    });
    if (bays.length) this.event({ e: 'tick', bays });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: KofferTypes['playerMsg']) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.a === 'watch') {
      if (this.wide.has(pid)) return;
      this.wide.add(pid);
      // what it has not heard of so far
      if (this.view && (this.phase === 'play' || this.phase === 'end'))
        this.ctx.player(pid, { ...this.view, me: pid });
      return;
    }
    if (this.phase !== 'play') return;
    const c = this.crews.find((x) => x.bay.crew.includes(pid));
    const p = c?.bay.air.get(pid);
    // a tap meant for the piece before
    if (!c || !p || msg.id !== p.id) return;
    if (msg.a === 'move') {
      const { d } = msg;
      if (!Number.isInteger(d) || !d || Math.abs(d) > this.w) return;
      c.bay.move(p, d);
    } else if (msg.a === 'turn') {
      if (msg.d !== 1 && msg.d !== -1) return;
      c.bay.turnPiece(p, msg.d);
    } else if (msg.a === 'down') c.bay.down(p);
    else if (msg.a === 'drop') this.handle(c, c.bay.drop(p));
    else return;
    if (this.phase !== 'play') return;
    // at once, not with the next step: the piece answers the thumb
    this.tick();
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro and the result – never a running flight
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

const koffer: GameDef<KofferSettings, KofferTypes> = {
  id: 'koffer',
  bot: kofferBot,
  order: 145,
  beta: true,
  demo: { coop: true, goal: 6 },
  moderator: {
    talk: 0.3,
    about:
      'Übergepäck: Teams stapeln Koffer und Taschen, die von oben kommen, lückenlos auf ein Förderband. Volle Reihen rollen ins Flugzeug; wer sein Flugzeug zuerst voll hat, gewinnt. Quillt der Laderaum über, heißt es: Übergepäck!',
  },
  icon: '🧳',
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  minutes: 8,
  difficulty: 2,
  // every phone shows its own bay
  screen: 'own',
  party: { goal: 8 },
  audience: true,
  teams: { min: 2, max: 4, minPerTeam: 1, optional: true },
  achievements: [
    { id: 'triple', icon: '📦' },
    { id: 'handbag', icon: '👜' },
    { id: 'tidy', icon: '🥇' },
    { id: 'flyer', icon: '✈️' },
    { id: 'overweight', icon: '⚖️', secret: true },
  ],
  stats: ['pieces', 'rows'],

  settingsSchema({ i18n }) {
    const { t } = i18n;
    const options = (key: string, values: string[]) =>
      values.map((value) => ({ value, label: t(`koffer.${key}.${value}`) }));
    return [
      {
        key: 'flow',
        type: 'select',
        default: 'relay',
        options: options('flow', ['relay', 'together']),
      },
      {
        key: 'pace',
        type: 'select',
        default: 'normal',
        options: options('pace', ['easy', 'normal', 'fast']),
      },
      { key: 'goal', type: 'number', min: 4, max: 30, step: 1, default: 12 },
      { key: 'flights', type: 'number', min: 1, max: 7, step: 1, default: 3 },
      { key: 'bulky', type: 'bool', default: true },
      { key: 'coop', type: 'bool', default: false },
      { key: 'how', type: 'info', icon: '🧳', text: t('koffer.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Koffer(ctx, settings);
  },
};
export default koffer;

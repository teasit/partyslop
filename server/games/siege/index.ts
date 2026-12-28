import { RoundGame } from '../base.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import { World, type WorldEvent } from './world.ts';
import { siegeBot } from './bot.ts';
import {
  LENGTHS,
  MAP_IDS,
  PREP_MS,
  SEND_EVERY,
  TICK_MS,
  TOWERS,
  UNITS,
  VIEW_MS,
  type Act,
  type FieldInfo,
  type HalfResult,
  type MapId,
  type SiegeEvent,
  type SiegeMsg,
  type SiegeSettings,
  type SiegeTypes,
  type TeamInfo,
} from '../../../shared/games/siege.ts';
import { fmtClock } from '../../../shared/clock.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 25_000;
/** the fallen castle stays in the picture before the result */
const FALL_MS = 2500;
const HALF_MS = 12_000;
/** achievements: a castle that stood this many waves; one stormed before this wave was over */
const LONG_WAVES = 14;
const QUICK_WAVES = 5;

/** An action as a phone sent it, checked field by field; null: nonsense. */
export function cleanAct(act: unknown): Act | null {
  if (!act || typeof act !== 'object') return null;
  const { k, site, tower, unit, route } = act as Record<string, unknown>;
  const index = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  const aUnit = UNITS.find((u) => u === unit);
  const aTower = TOWERS.find((x) => x === tower);
  if (k === 'build' && index(site) && aTower) return { k, site, tower: aTower };
  if (k === 'up' && index(site)) return { k, site };
  if (k === 'send' && aUnit && index(route)) return { k, unit: aUnit, route };
  if (k === 'level' && aUnit) return { k, unit: aUnit };
  if (k === 'route') return { k };
  return null;
}

/**
 * Turmsturm: two teams, one castle. The half itself (paths, monsters, towers, gold) is world.ts;
 * this class runs the two halves with the sides swapped in real time, the views and the result.
 */
class Siege extends RoundGame<SiegeTypes, SiegeSettings> {
  map: MapId;
  teams: TeamInfo[];
  half = 0;
  world: World | null = null;
  results: HalfResult[] = [];
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });
  tickN = 0;
  viewAt = 0;
  sent = new Map<string, string>();

  constructor(ctx: Siege['ctx'], s: SiegeSettings) {
    super(ctx, s);
    this.map = s.map === 'random' ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)] : s.map;
    this.teams = ctx
      .teams()
      .filter((t) => t.members.length)
      .slice(0, 2)
      .map(({ id, name, color, members }) => ({ id, name, color, members }));
    this.initScores();
  }

  /** index of the team that defends in this half (chosen by lot, then the other one) */
  first = Math.random() < 0.5 ? 0 : 1;
  get defend(): number {
    return this.half === 0 ? this.first : 1 - this.first;
  }

  teamOf(pid: string): number {
    return this.teams.findIndex((t) => t.members.includes(pid));
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const intro = {
      screen: 'intro' as const,
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      map: this.map,
      teams: this.teams,
      defend: this.defend,
    };
    this.ctx.host(intro);
    this.ctx.allPlayers((pid) => ({ ...intro, team: this.teamOf(pid) }));
    this.after(INTRO_MS, () => this.play());
  }

  play() {
    this.phase = 'play';
    const now = Date.now();
    this.world = new World({
      map: this.map,
      length: this.s.length,
      defend: this.teams[this.defend].members,
      attack: this.teams[1 - this.defend].members,
      startAt: now + PREP_MS,
      now,
      target: this.results[0]?.held ?? null,
    });
    this.sent.clear();
    this.broadcast(true);
    this.loop.start(now);
  }

  step(dt: number, now: number) {
    const w = this.world!;
    for (const p of w.players.values()) p.away = !this.ctx.isOnline(p.id);
    this.handle(w.step(dt, now));
    if (++this.tickN % SEND_EVERY === 0) {
      this.tell({ e: 'tick', u: w.rows(), s: w.shots });
      w.shots = [];
    }
    this.broadcast();
  }

  /** An event for every screen: the phones show the field, too. */
  tell(e: SiegeEvent) {
    this.ctx.hostEvent(e);
    this.ctx.playerEvent(this.ctx.onlineParticipants(), e);
  }

  handle(events: WorldEvent[]) {
    const w = this.world!;
    for (const e of events)
      switch (e.e) {
        case 'wave':
        case 'level':
          this.tell(e);
          break;
        case 'open':
          this.tell(e);
          if (e.by) this.ctx.stat(e.by, 'paths');
          break;
        case 'built':
          this.tell({ e: 'built', site: e.site, tower: e.tower, level: e.level });
          if (e.level === 1) this.ctx.stat(e.by, 'towers');
          break;
        case 'hit':
          this.tell({ e: 'hit', hearts: e.hearts });
          if (e.by) {
            this.ctx.stat(e.by, 'hearts', e.hearts);
            if (e.unit === 'dragon') this.ctx.unlock(e.by, 'dragon');
          }
          break;
        case 'paid':
          for (const [pid, share] of Object.entries(e.shares))
            this.ctx.playerEvent(pid, { e: 'paid', share: Math.round(share) });
          break;
        case 'refused':
          this.ctx.playerEvent(e.by, { e: 'denied', why: 'no' });
          break;
        case 'over':
          this.over(e.held);
          break;
      }
    if (events.length && w.held === null) this.broadcast(true);
  }

  over(held: number) {
    const w = this.world!;
    this.results.push({
      team: this.defend,
      held,
      wave: w.wave,
      builder: w.best('defend'),
      raider: w.best('attack'),
    });
    if (w.wave >= LONG_WAVES) for (const p of w.team('defend')) this.ctx.unlock(p.id, 'fortress');
    // (only where the castle fell: a beaten time ends the half, too)
    if (w.wave <= QUICK_WAVES && w.hearts <= 0)
      for (const p of w.team('attack')) this.ctx.unlock(p.id, 'blitz');
    this.broadcast(true);
    this.after(FALL_MS, () => this.result());
  }

  /** the team that held out longer; -1: both the same */
  winner(): number {
    const [a, b] = this.results;
    if (a.held === b.held) return -1;
    return a.held > b.held ? a.team : b.team;
  }

  result() {
    this.phase = 'half';
    this.loop.stop();
    const last = this.results.length === 2;
    const view = {
      screen: 'half' as const,
      key: `half${this.half}`,
      endsAt: Date.now() + HALF_MS,
      teams: this.teams,
      results: this.results,
      winner: last ? this.winner() : null,
    };
    this.ctx.host(view);
    this.ctx.allPlayers((pid) => ({ ...view, team: this.teamOf(pid) }));
    const r = this.results[this.half];
    this.ctx.moderate({
      kind: 'round',
      what: last
        ? 'Beide Teams haben verteidigt, das Ergebnis steht fest.'
        : 'Die Burg ist gefallen, jetzt werden die Seiten getauscht.',
      facts: {
        verteidiger: this.teams[r.team].name,
        gehaltenSekunden: Math.round(r.held / 1000),
        welle: r.wave,
        besterErbauer: r.builder && this.pname(r.builder.pid),
        besterAngreifer: r.raider && this.pname(r.raider.pid),
      },
      weight: 0.6,
      stale: () => this.phase !== 'half',
    });
    this.after(HALF_MS, () => {
      if (last) return this.finishGame();
      this.half = 1;
      this.play();
    });
  }

  finishGame() {
    this.phase = 'done';
    const winner = this.winner();
    const held = this.teams.map((_, i) => this.results.find((r) => r.team === i)?.held ?? 0);
    const seconds = held.map((ms) => Math.ceil(ms / 1000));
    this.ctx.finish(
      this.teams.flatMap((t, i) =>
        t.members.map((id) => ({
          id,
          score: seconds[i],
          rank: winner === -1 || winner === i ? 1 : 2,
          label: this.ctx.t('siege.label', { t: fmtClock(held[i]) }),
        })),
      ),
      {
        // (a second apart is a win, however it is rounded)
        teams: this.teams.map((t, i) => ({
          id: t.id,
          score: seconds[i] + (winner === i ? 1 : 0),
        })),
      },
    );
  }

  // ------------------------------------------------------------------ the phones

  onPlayer(pid: string, msg: SiegeMsg) {
    const w = this.world;
    if (!msg || typeof msg !== 'object' || this.phase !== 'play' || !w || w.held !== null) return;
    if (msg.a === 'vote') {
      if (typeof msg.yes === 'boolean') w.vote(pid, msg.yes);
    } else if (msg.a === 'sell') {
      if (Number.isInteger(msg.site)) w.sell(pid, msg.site);
    } else if (msg.a === 'buy') {
      const act = cleanAct(msg.act);
      if (!act) return;
      const done = msg.pool === true ? w.ask(pid, act) : w.buy(pid, act);
      if (done !== 'ok') {
        const why = done === 'no' && act.k === 'build' && w.towers.has(act.site) ? 'taken' : done;
        this.ctx.playerEvent(pid, { e: 'denied', why });
      }
    } else return;
    // the answer comes with the next step
    this.viewAt = 0;
  }

  onLeave() {
    // their gold goes to the others while they are away (see step)
  }

  override onReconnect() {
    this.sent.clear();
    this.broadcast(true);
  }

  override onResume() {
    super.onResume();
    this.sent.clear();
    this.broadcast(true);
  }

  timed() {
    return this.world ? [this.world] : [];
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }

  // ------------------------------------------------------------------ views

  field(w: World): FieldInfo {
    return {
      map: this.map,
      half: this.half,
      teams: this.teams,
      defend: this.defend,
      hearts: w.hearts,
      wave: w.wave,
      startAt: w.startAt,
      nextAt: w.nextAt,
      towers: [...w.towers.values()].map(({ site, tower, level, by }) => ({
        site,
        tower,
        level,
        by,
      })),
      open: w.open,
      levels: { ...w.levels },
      target: w.target,
      held: w.held,
    };
  }

  /** The views, at most every VIEW_MS and only to whom they changed. */
  broadcast(force = false) {
    const w = this.world;
    if (this.phase !== 'play' || !w) return;
    const now = Date.now();
    if (!force && now - this.viewAt < VIEW_MS) return;
    this.viewAt = now;
    const field = this.field(w);
    const play = { screen: 'play' as const, key: `play${this.half}`, field };
    const fresh = (to: string, view: object) => {
      const json = JSON.stringify(view);
      if (this.sent.get(to) === json) return false;
      this.sent.set(to, json);
      return true;
    };
    if (fresh('host', play)) this.ctx.host(play);
    for (const pid of this.ctx.participants()) {
      const me = w.me(pid);
      if (!me) continue;
      const view = { ...play, me };
      if (fresh(pid, view)) this.ctx.player(pid, view);
    }
  }
}

const siege: GameDef<SiegeSettings, SiegeTypes> = {
  id: 'siege',
  order: 199,
  beta: true,
  icon: '🏯',
  minutes: 10,
  difficulty: 2,
  minPlayers: 2,
  maxPlayers: 10,
  screen: 'own',
  teams: { min: 2, max: 2, minPerTeam: 1 },
  demo: { map: 'meadow', length: 'short' },
  demoRuns: ['play'],
  moderator: {
    talk: 0.3,
    about:
      'Turmsturm: Ein Team schickt Monster auf mehreren Wegen zur Burg, das andere baut Türme. Die Burg fällt am Ende immer, es zählt, wie lange sie steht. Danach werden die Seiten getauscht.',
  },
  bot: siegeBot,
  achievements: [
    { id: 'fortress', icon: '🧱' },
    { id: 'blitz', icon: '⚡' },
    { id: 'dragon', icon: '🐉' },
  ],
  stats: ['towers', 'hearts', 'paths'],

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      {
        key: 'map',
        type: 'select',
        default: 'random',
        options: ['random', ...MAP_IDS].map((v) => ({ value: v, label: t(`siege.map.${v}`) })),
      },
      {
        key: 'length',
        type: 'select',
        default: 'normal',
        options: LENGTHS.map((v) => ({ value: v, label: t(`siege.length.${v}`) })),
      },
      { key: 'how', type: 'info', icon: '📱', text: t('siege.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Siege(ctx, {
      map: MAP_IDS.find((m) => m === settings.map) ?? 'random',
      length: LENGTHS.find((l) => l === settings.length) ?? 'normal',
    });
  },
};
export default siege;

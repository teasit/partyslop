import { RoundGame } from '../base.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import type { GameDef } from '../../types.ts';
import { scooterBot } from './bot.ts';
import { World } from './world.ts';
import {
  COUNTDOWN_MS,
  EMOTE_CD,
  KICK_PTS,
  MAX_PLAYERS,
  PLACE_PTS,
  TICK_MS,
  type RoundResult,
  type RoundView,
  type ScooterEvent,
  type ScooterMsg,
  type ScooterSettings,
  type ScooterTypes,
} from '../../../shared/games/scooter.ts';

const INTRO_MS = 14_000;
/** the winner is celebrated on the platform, then come the standings */
const WON_MS = 2600;
const BREAK_MS = 8000;
/** a phone that is gone this long: its car leaves the round */
const GONE_MS = 10_000;
/** achievement: so many pushed off in one round */
const SWEEP = 3;

/**
 * Autoscooter: everybody on one round platform without a barrier; who is up there last wins the
 * round. The server moves all cars (world.ts) and tells every screen the same.
 */
class Scooter extends RoundGame<ScooterTypes, ScooterSettings> {
  round = 0;
  world: World | null = null;
  goAt = 0;
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play' || this.phase === 'won',
  });
  offlineSince = new Map<string, number>();
  results: RoundResult[] = [];

  constructor(ctx: Scooter['ctx'], s: ScooterSettings) {
    super(ctx, s);
    this.initScores();
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const { rounds, shrink } = this.s;
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      rounds,
      shrink,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', shrink }));
    this.after(INTRO_MS, () => this.startRound());
  }

  startRound() {
    this.round++;
    this.stopTimer();
    this.initScores();
    const pids = [...this.ctx.participants()].slice(0, MAX_PLAYERS);
    const now = Date.now();
    this.goAt = now + COUNTDOWN_MS;
    this.world = new World({
      pids,
      chips: this.s.chips,
      shrink: this.s.shrink,
      seed: Math.floor(Math.random() * 2 ** 31),
    });
    this.offlineSince.clear();
    this.phase = 'play';
    this.broadcast();
    this.loop.start(now);
  }

  step(dt: number, now: number) {
    const w = this.world;
    if (!w) return;
    if (now >= this.goAt && dt > 0) {
      // (the first step only runs from the start signal on)
      const ev = w.step(Math.min(dt, (now - this.goAt) / 1000));
      if (this.phase === 'play') this.gone(w, now, ev);
      for (const e of ev) this.tell(e);
      if (this.phase === 'play' && w.over) this.decide(w);
    }
    this.tell({ e: 'tick', p: w.rows(), ...(w.fresh && { c: w.chips }) });
    w.fresh = false;
  }

  /** TV and phones show the same. */
  tell(e: ScooterEvent) {
    this.ctx.hostEvent(e);
    this.ctx.playerEvent(this.ctx.participants(), e);
    if (e.e !== 'out' || !e.by || this.phase !== 'play') return;
    this.ctx.stat(e.by, 'kicks');
    this.ctx.moderate({
      kind: 'kill',
      weight: 0.25,
      stale: () => this.phase !== 'play',
      what: 'Jemand wurde mit dem Autoscooter von der Platte gerammt.',
      facts: { opfer: this.pname(e.pid), taeter: this.pname(e.by), nochOben: e.left },
    });
  }

  /** Phones without a connection let go of the stick, and after a while their car goes. */
  gone(w: World, now: number, ev: ScooterEvent[]) {
    for (const r of w.alive) {
      if (this.ctx.isOnline(r.pid)) {
        this.offlineSince.delete(r.pid);
        continue;
      }
      const since = this.offlineSince.get(r.pid) ?? now;
      this.offlineSince.set(r.pid, since);
      if (now - since >= GONE_MS) w.fall(r, ev);
    }
  }

  /** One is left (or the time is up): the places are fixed, the cars drive on for a moment. */
  decide(w: World) {
    this.phase = 'won';
    const places = w.places();
    this.results = places.map(({ rider, place }) => ({
      pid: rider.pid,
      place,
      kicks: rider.kicks,
      pts: (PLACE_PTS[place - 1] ?? 0) + rider.kicks * KICK_PTS,
    }));
    const first = places.filter((p) => p.place === 1).map((p) => p.rider);
    for (const r of this.results) this.addScore(r.pid, r.pts);
    for (const r of w.riders) if (r.kicks >= SWEEP) this.ctx.unlock(r.pid, 'sweeper');
    if (first.length === 1) {
      this.ctx.stat(first[0].pid, 'wins');
      if (places.length >= 3 && first[0].boosts === 0) this.ctx.unlock(first[0].pid, 'gentle');
    }
    this.tell({ e: 'won', pids: first.map((r) => r.pid) });
    this.after(WON_MS, () => this.endRound());
  }

  endRound() {
    this.loop.stop();
    this.phase = 'break';
    const next = this.round >= this.s.rounds ? 'end' : 'round';
    const key = `b${this.round}`;
    const totals = Object.fromEntries(this.scores);
    const standings = this.standings();
    this.ctx.host({
      screen: 'break',
      key,
      round: this.round,
      endsAt: Date.now() + BREAK_MS,
      results: this.results,
      totals,
      next,
    });
    this.ctx.allPlayers((pid) => {
      const r = this.results.find((x) => x.pid === pid);
      return {
        screen: 'break',
        key,
        place: r?.place ?? null,
        kicks: r?.kicks ?? 0,
        pts: r?.pts ?? 0,
        total: totals[pid] ?? 0,
        rank: standings.find((x) => x.pid === pid)?.rank ?? 0,
        top: standings.slice(0, 8),
        next,
      };
    });
    this.modStandings(
      this.round,
      this.s.rounds,
      Object.fromEntries(this.results.map((r) => [r.pid, r.pts])),
    );
    this.after(BREAK_MS, () => (next === 'end' ? this.finishGame() : this.startRound()));
  }

  finishGame() {
    this.phase = 'done';
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('scooter.label', { n: score }),
      })),
    );
  }

  // ------------------------------------------------------------------ views

  broadcast() {
    const w = this.world;
    if (!w || !(this.phase === 'play' || this.phase === 'won')) return;
    const view: { screen: 'play'; key: string } & RoundView = {
      screen: 'play',
      key: `r${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      goAt: this.goAt,
      r0: w.r0,
      shrink: w.shrink,
      order: w.riders.map((r) => r.pid),
      cars: w.rows(),
      chips: w.chips,
      kicks: Object.fromEntries(w.riders.map((r) => [r.pid, r.kicks])),
    };
    this.ctx.host(view);
    this.ctx.allPlayers((pid) => ({
      ...view,
      me: pid,
      color: this.ctx.profile(pid)?.color || '#ffd23f',
    }));
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: ScooterMsg) {
    if (!msg || typeof msg !== 'object' || msg.a !== 'pad') return;
    const pad = cleanPad(msg);
    // (a button pressed before the start is no boost: there are no chips on board yet)
    if (pad) this.world?.pad(pid, pad);
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the waits – never a running round
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  onLeave(pid: string) {
    this.world?.pad(pid, { x: 0, y: 0, b: 0 });
  }

  override onReconnect() {
    this.broadcast();
  }

  override onResume() {
    super.onResume();
    this.broadcast();
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

const scooter: GameDef<ScooterSettings, ScooterTypes> = {
  id: 'scooter',
  order: 192,
  beta: true,
  demo: { rounds: 1, chips: 'lots' },
  moderator: {
    talk: 0.35,
    about:
      'Autoscooter: Alle fahren nachts auf dem Jahrmarkt gleichzeitig auf einer runden Platte ohne Bande. Fahrchips laden den Schub, ein Knopf zündet ihn. Wer einen anderen trifft, gibt ihm seinen Schwung und bleibt stehen; wer vorbeifährt, rutscht leicht selbst über den Rand. Nach 45 Sekunden fallen die äußeren Ringe der Platte ab. Wer als Letzter oben ist, gewinnt die Runde.',
  },
  // every phone shows its own car in 3D
  screen: 'own',
  party: { rounds: 3 },
  icon: '🎪',
  emoteCooldown: EMOTE_CD,
  phoneEmotes: true,
  minPlayers: 2,
  maxPlayers: MAX_PLAYERS,
  minutes: 6,
  difficulty: 1,
  achievements: [
    { id: 'sweeper', icon: '🧹' },
    { id: 'gentle', icon: '🕊️' },
  ],
  stats: ['wins', 'kicks'],
  bot: scooterBot,

  settingsSchema({ i18n }) {
    const { t } = i18n;
    return [
      { key: 'rounds', type: 'number', min: 1, max: 10, step: 1, default: 5 },
      {
        key: 'chips',
        type: 'select',
        default: 'normal',
        options: (['few', 'normal', 'lots'] as const).map((v) => ({
          value: v,
          label: t(`scooter.chips.${v}`),
        })),
      },
      { key: 'shrink', type: 'bool', default: true },
      { key: 'how', type: 'info', icon: '📱', text: t('scooter.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Scooter(ctx, {
      rounds: settings.rounds,
      chips: ['few', 'normal', 'lots'].includes(settings.chips) ? settings.chips : 'normal',
      shrink: settings.shrink !== false,
    });
  },
};
export default scooter;

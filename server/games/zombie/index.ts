import { RoundGame } from '../base.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { World, type WorldEvent } from './world.ts';
import { zombieBot } from './bot.ts';
import {
  COUNTDOWN_MS, DAY_LENGTHS, DIFFICULTY, FULL_EVERY, INV_SLOTS, MAX_PLAYERS, PHONE_EVERY, RECIPES, TICK_MS, ZOMBIE_DEFS,
  type DayLength, type Difficulty, type Phase, type ResultRow, type ZombieMsg, type ZombieSettings, type ZombieTypes,
} from '../../../shared/games/zombie.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 15_000;
/** the end screen before the podium */
const OVER_MS = 9000;
/** after the last survivor went down: a moment to see it before the wipe / the end */
const WIPE_MS = 2500;
const PTS_DAWN = 10;
const PTS_REVIVE = 5;
const PTS_CRAFT = 1;
const PTS_WIN = 20;

/**
 * Zombie Überleben: 1–4 survivors in one world, each with their own part of the TV (split
 * screen). Day and night take turns; every night brings more and faster zombies. Survive the
 * nights together. The simulation is world.ts; this class runs the clock around it.
 */
class Zombie extends RoundGame<ZombieTypes, ZombieSettings> {
  world: World;
  day = 1;
  dayPhase: Phase = 'day';
  phaseEndsAt = 0;
  goAt = 0;
  lives: number;
  wipedAt = 0;
  /** all survivors are down: the wipe (or the end) is coming */
  wiping = false;
  stopTick: (() => void) | null = null;
  lastStep = 0;
  tickN = 0;
  /** survivors whose phone needs a new view */
  dirty = new Set<string>();
  hostDirty = false;
  won = false;

  constructor(ctx: Zombie['ctx'], s: ZombieSettings) {
    super(ctx, s);
    this.lives = s.lives;
    const pids = ctx.participants().slice(0, MAX_PLAYERS);
    this.world = new World({ seed: Math.floor(Math.random() * 2 ** 31), pids, difficulty: s.difficulty });
    this.initScores();
  }

  get dayMs(): number {
    return DAY_LENGTHS[this.s.dayLength].day * 1000;
  }

  get nightMs(): number {
    return DAY_LENGTHS[this.s.dayLength].night * 1000;
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt: Date.now() + INTRO_MS, nights: this.s.nights, dayLength: this.s.dayLength, difficulty: this.s.difficulty, lives: this.s.lives });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro' }));
    this.after(INTRO_MS, () => this.begin());
  }

  begin() {
    const now = Date.now();
    this.phase = 'play';
    this.goAt = now + COUNTDOWN_MS;
    this.phaseEndsAt = this.goAt + this.dayMs;
    this.lastStep = now;
    this.broadcast();
    this.loop();
    this.ctx.moderate({
      kind: 'round', weight: 0.4, stale: () => Date.now() > this.goAt + 4000,
      what: `Die Überlebenden starten an der Kreuzung. Sie müssen ${this.s.nights} Nächte überstehen.`,
      facts: { spieler: this.world.players.map((p) => this.pname(p.pid)) },
    });
  }

  loop() {
    this.stopTick = this.ctx.timer(TICK_MS, () => {
      const now = Date.now();
      const dt = Math.min(0.1, Math.max(0, (now - this.lastStep) / 1000));
      this.lastStep = now;
      this.step(dt, now);
      if (this.phase === 'play') this.loop();
    });
  }

  /** How many zombies the world should have now: more players, later days and nights → more. */
  pressure(): number {
    const n = this.world.players.length;
    const base = 6 + 4 * n;
    return Math.round(base * (this.dayPhase === 'night' ? 2.2 : 1) * (1 + 0.3 * (this.day - 1)) * DIFFICULTY[this.s.difficulty].horde);
  }

  step(dt: number, now: number) {
    if (now >= this.goAt) {
      const w = this.world;
      w.night = this.dayPhase === 'night';
      w.target = this.pressure();
      // phones that are gone: their survivor stands still
      for (const p of w.players) if (!this.ctx.isOnline(p.pid)) w.release(p.pid);
      this.handle(w.step(dt, now));
      if (now >= this.phaseEndsAt) this.turn(now);
      if (this.phase !== 'play') return;
      if (!this.wiping && w.standing() === 0) {
        this.wiping = true;
        this.after(WIPE_MS, () => this.wipe());
      }
    }
    this.tickN++;
    const full = this.tickN % FULL_EVERY === 0;
    this.ctx.hostEvent({ e: 'tick', t: this.world.tick(now, false, full) });
    if (this.tickN % PHONE_EVERY === 0) {
      const t = this.world.tick(now, true, full || this.tickN % (FULL_EVERY * PHONE_EVERY) === 0);
      for (const p of this.world.players) this.ctx.playerEvent(p.pid, { e: 'tick', ...t });
    }
    this.flush();
  }

  /** Day → night, night → the next day (or the end). */
  turn(now: number) {
    if (this.dayPhase === 'day') {
      this.dayPhase = 'night';
      this.phaseEndsAt = now + this.nightMs;
      this.ctx.hostEvent({ e: 'dusk', day: this.day });
      this.ctx.moderate({ kind: 'dusk', weight: 0.35, stale: () => this.dayPhase !== 'night', what: `Nacht ${this.day} von ${this.s.nights} bricht an – jetzt kommen mehr und schnellere Zombies.`, facts: {} });
    } else {
      // dawn: everybody who made it through the night scores
      for (const p of this.world.players) {
        if (p.state === 'dead') continue;
        p.stats.nights++;
        this.addScore(p.pid, PTS_DAWN);
        this.ctx.stat(p.pid, 'nights');
      }
      if (this.day >= this.s.nights) {
        this.won = true;
        this.end();
        return;
      }
      this.day++;
      this.dayPhase = 'day';
      this.phaseEndsAt = now + this.dayMs;
      this.handle(this.world.respawnDead());
      this.world.restock();
      this.ctx.hostEvent({ e: 'dawn', day: this.day });
    }
    this.hostDirty = true;
    for (const p of this.world.players) this.dirty.add(p.pid);
  }

  /** Nobody is standing any more: a life is gone (everybody back at the camp) – or the game. */
  wipe() {
    this.wiping = false;
    if (this.phase !== 'play' || this.world.standing() > 0) return;
    if (this.lives <= 0) {
      this.end();
      return;
    }
    this.lives--;
    this.wipedAt = Date.now();
    this.handle(this.world.wipe());
    this.ctx.hostEvent({ e: 'wipe', lives: this.lives });
    this.ctx.moderate({ kind: 'wipe', weight: 0.6, stale: () => Date.now() > this.wipedAt + 8000, what: `Alle Überlebenden sind gefallen und wachen ohne Ausrüstung im Lager auf. Noch ${this.lives} Leben übrig.`, facts: {} });
    this.hostDirty = true;
  }

  /** World events → TV, phones, scores, achievements. */
  handle(events: WorldEvent[]) {
    for (const ev of events) {
      switch (ev.e) {
        case 'inv':
          this.dirty.add(ev.pid);
          break;
        case 'shot':
        case 'swing':
        case 'hit':
        case 'smash':
          this.ctx.hostEvent(ev);
          break;
        case 'chop':
          this.ctx.hostEvent({ e: 'chop', x: ev.x, y: ev.y, felled: ev.felled });
          break;
        case 'build':
          this.ctx.hostEvent({ e: 'build', x: ev.x, y: ev.y });
          break;
        case 'zdie':
          this.ctx.hostEvent(ev);
          if (ev.by) {
            this.addScore(ev.by, ZOMBIE_DEFS[ev.kind].pts);
            this.ctx.playerEvent(ev.by, { e: 'kill', kind: ev.kind });
            this.ctx.stat(ev.by, 'kills');
          }
          break;
        case 'hurt':
          this.ctx.hostEvent({ e: 'hurt', pid: ev.pid });
          this.ctx.playerEvent(ev.pid, { e: 'hurt', dmg: ev.dmg });
          break;
        case 'down':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'down' });
          this.hostDirty = true;
          if (this.world.standing() > 0) this.ctx.moderate({ kind: 'down', weight: 0.2, stale: () => this.world.byPid.get(ev.pid)?.state !== 'down', what: 'Ein Überlebender liegt am Boden und muss wiederbelebt werden.', facts: { name: this.pname(ev.pid) } });
          break;
        case 'revived':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'revived', by: ev.by });
          this.addScore(ev.by, PTS_REVIVE);
          this.ctx.stat(ev.by, 'revives');
          this.hostDirty = true;
          break;
        case 'dead':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'dead' });
          this.hostDirty = true;
          break;
        case 'respawn':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'respawn' });
          this.hostDirty = true;
          break;
        case 'pickup':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'pickup', kind: ev.kind, n: ev.n });
          break;
        case 'eat':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'eat', kind: ev.kind });
          break;
        case 'craft':
          this.ctx.hostEvent(ev);
          this.ctx.playerEvent(ev.pid, { e: 'craft', kind: ev.kind });
          this.addScore(ev.pid, PTS_CRAFT);
          break;
        case 'full':
        case 'noAmmo':
        case 'cant':
          this.ctx.playerEvent(ev.pid, { e: ev.e });
          break;
        case 'low':
          this.ctx.playerEvent(ev.pid, { e: 'low', what: ev.what });
          break;
      }
    }
  }

  end() {
    this.stopTick?.();
    this.stopTick = null;
    this.stopTimer();
    this.phase = 'over';
    const w = this.world;
    if (this.won) for (const p of w.players) this.addScore(p.pid, PTS_WIN);
    const rows: ResultRow[] = w.players.map((p) => ({ pid: p.pid, score: this.scores.get(p.pid) || 0, ...p.stats }));
    const survived = this.won ? this.s.nights : this.day - 1;
    for (const p of w.players) {
      if (this.won) {
        this.ctx.stat(p.pid, 'survived');
        if (p.stats.downs === 0) this.ctx.unlock(p.pid, 'untouched');
        if (p.stats.kills === 0) this.ctx.unlock(p.pid, 'pacifist');
      }
      if (p.stats.revives >= 3) this.ctx.unlock(p.pid, 'medic');
      if (p.stats.chopped >= 10) this.ctx.unlock(p.pid, 'lumberjack');
      if (p.stats.kills >= 50) this.ctx.unlock(p.pid, 'horde');
      if (p.stats.crafted >= 5) this.ctx.unlock(p.pid, 'crafter');
    }
    this.ctx.host({ screen: 'over', key: 'over', won: this.won, nights: this.s.nights, survived, rows, endsAt: Date.now() + OVER_MS });
    const ranks = new Map(this.standings().map((r) => [r.pid, r.rank]));
    this.ctx.allPlayers((pid) => {
      const p = w.byPid.get(pid);
      return { screen: 'over', key: 'over', won: this.won, score: this.scores.get(pid) || 0, rank: ranks.get(pid) ?? 0, kills: p?.stats.kills ?? 0 };
    });
    this.ctx.moderate({
      kind: 'end', weight: 0.8, stale: () => this.phase !== 'over',
      what: this.won ? `Geschafft: Die Gruppe hat alle ${this.s.nights} Nächte überlebt!` : `Die Zombies haben gewonnen – die Gruppe hat ${survived} von ${this.s.nights} Nächten überlebt.`,
      facts: { stand: this.standings().map((r) => ({ platz: r.rank, name: this.pname(r.pid), punkte: r.score })) },
    });
    this.after(OVER_MS, () => this.finishGame());
  }

  finishGame() {
    this.phase = 'done';
    const survived = this.won ? this.s.nights : this.day - 1;
    this.ctx.finish([...this.scores].map(([pid, score]) => ({ id: pid, score, label: this.ctx.t('zombie.label', { n: score, nights: survived }) })));
  }

  // ------------------------------------------------------------------ views

  /** Sends the views that changed. */
  flush() {
    if (this.hostDirty) this.broadcastHost();
    for (const pid of this.dirty) this.sendPlayer(pid);
    this.dirty.clear();
  }

  broadcast() {
    this.broadcastHost();
    this.ctx.allPlayers((pid) => this.playerView(pid));
  }

  broadcastHost() {
    this.hostDirty = false;
    if (this.phase !== 'play') return;
    const w = this.world;
    this.ctx.host({
      screen: 'play', key: 'play', w: w.w, h: w.h, tiles: w.encoded(), order: w.players.map((p) => p.pid), day: this.day, nights: this.s.nights,
      phase: this.dayPhase, phaseEndsAt: this.phaseEndsAt, goAt: this.goAt, lives: this.lives, scores: Object.fromEntries(this.scores), wipedAt: this.wipedAt,
    });
  }

  sendPlayer(pid: string) {
    if (this.phase !== 'play') return;
    this.ctx.player(pid, this.playerView(pid));
  }

  playerView(pid: string): ZombieTypes['player'] {
    const w = this.world;
    const p = w.byPid.get(pid);
    if (!p) return { screen: 'watch', key: 'watch' };
    return {
      screen: 'play', key: 'play', me: pid, seed: w.seed, slot: w.players.indexOf(p), order: w.players.map((q) => q.pid), day: this.day, nights: this.s.nights,
      phase: this.dayPhase, phaseEndsAt: this.phaseEndsAt, goAt: this.goAt, lives: this.lives, inv: p.inv.map((s) => (s ? { ...s } : null)), hand: p.hand,
      state: p.state, downUntil: p.downUntil, use: p.use,
    };
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: ZombieMsg) {
    if (!msg || typeof msg !== 'object' || this.phase !== 'play' || Date.now() < this.goAt) return;
    const now = Date.now();
    const slot = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < INV_SLOTS ? (v as number) : -1);
    if (msg.a === 'pad') {
      const pad = cleanPad(msg);
      if (pad) this.world.pad(pid, pad.x, pad.y, pad.b);
    } else if (msg.a === 'use') {
      const i = slot(msg.slot);
      if (i >= 0) this.handle(this.world.useSlot(pid, i, now));
    } else if (msg.a === 'drop') {
      const i = slot(msg.slot);
      if (i >= 0) this.handle(this.world.drop(pid, i, now));
    } else if (msg.a === 'craft') {
      if (typeof msg.recipe === 'string' && Object.hasOwn(RECIPES, msg.recipe)) this.handle(this.world.craft(pid, msg.recipe));
    }
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro and the end screen – never the running game
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  /** Late joiners: in as a new survivor next to a teammate while there is room. */
  onJoin(pid: string) {
    const w = this.world;
    if (w.players.length >= MAX_PLAYERS || w.byPid.has(pid) || this.phase === 'over' || this.phase === 'done') return false;
    const p = w.addSurvivor(pid);
    const mate = w.players.find((q) => q !== p && q.state === 'alive');
    if (mate) [p.x, p.y] = w.freeNear(mate.x, mate.y);
    if (!this.scores.has(pid)) this.scores.set(pid, 0);
    if (this.phase === 'play') this.broadcast();
    return true;
  }

  onLeave(pid: string) {
    this.world.release(pid);
  }

  override onReconnect(pid: string) {
    if (this.phase === 'play') {
      this.broadcastHost();
      this.sendPlayer(pid);
    }
  }

  override dispose() {
    super.dispose();
    this.stopTick?.();
  }
}

const zombie: GameDef<ZombieSettings, ZombieTypes> = {
  id: 'zombie',
  order: 230,
  demo: { nights: 1, dayLength: 'short', difficulty: 'normal', lives: 1 },
  bot: zombieBot,
  moderator: { talk: 0.3, about: 'Zombie Überleben: Bis zu vier Spieler überleben gemeinsam in einer offenen Welt voller Zombies, jeder mit seinem eigenen Bildausschnitt auf dem geteilten Fernseher. Sie plündern Häuser und Autowracks nach Essen, Wasser, Waffen und Material, basteln Verbände, Barrikaden und Munition und müssen mehrere Nächte überstehen – nachts kommen mehr und schnellere Zombies. Wer am Boden liegt, kann von den anderen wiederbelebt werden.' },
  beta: true,
  icon: '🧟',
  pausable: false,
  emoteCooldown: 5000,
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  achievements: [
    { id: 'untouched', icon: '🛡️' },
    { id: 'medic', icon: '🩹' },
    { id: 'lumberjack', icon: '🪓' },
    { id: 'horde', icon: '🧟' },
    { id: 'crafter', icon: '🔨' },
    { id: 'pacifist', icon: '🕊️', secret: true },
  ],
  stats: ['survived', 'nights', 'kills', 'revives'],

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      { key: 'nights', type: 'number', min: 1, max: 10, step: 1, default: 3 },
      { key: 'dayLength', type: 'select', default: 'normal', options: (['short', 'normal', 'long'] as const).map((v) => ({ value: v, label: t(`zombie.dayLength.${v}`), desc: t(`zombie.dayLength.${v}Desc`) })) },
      { key: 'difficulty', type: 'select', default: 'normal', options: (['easy', 'normal', 'hard'] as const).map((v) => ({ value: v, label: t(`zombie.difficulty.${v}`), desc: t(`zombie.difficulty.${v}Desc`) })) },
      { key: 'lives', type: 'number', min: 0, max: 5, step: 1, default: 2 },
      { key: 'how', type: 'info', icon: '📱', text: t('zombie.settings.how') },
    ];
  },

  create(ctx, settings) {
    const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => ((opts as readonly unknown[]).includes(v) ? (v as T) : d);
    const num = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
    const s: ZombieSettings = {
      nights: num(settings.nights, 1, 10, 3),
      dayLength: pick<DayLength>(settings.dayLength, ['short', 'normal', 'long'], 'normal'),
      difficulty: pick<Difficulty>(settings.difficulty, ['easy', 'normal', 'hard'], 'normal'),
      lives: num(settings.lives, 0, 5, 2),
    };
    return new Zombie(ctx, s);
  },
};
export default zombie;

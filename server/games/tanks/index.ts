import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { simulate, crateGift, type Fire, type SimCrate, type SimTank } from './sim.ts';
import { tanksBot } from './bot.ts';
import {
  buildTerrain,
  clampAngle,
  clampPower,
  encodeSurf,
  placeTanks,
  rng,
  startAmmo,
  surfAt,
  tankY,
  A_DRIVING,
  A_READY,
  DRIVE_SPEED,
  FUEL,
  MAX_CLIMB,
  MAX_HP,
  MODES,
  PTS_KILL,
  PTS_WIN,
  SPECIALS,
  TANK_HALF,
  THEMES,
  W,
  WEAPONS,
  WIND_MAX,
  type AimRow,
  type CrateInfo,
  type Gift,
  type Phase,
  type RoundResult,
  type Special,
  type TankInfo,
  type TanksMsg,
  type TanksSettings,
  type TanksTypes,
  type TeamInfo,
  type Theme,
  type Volley,
  type WeaponId,
} from '../../../shared/games/tanks.ts';
import type { GameDef } from '../../types.ts';
import type { Team } from '../../../shared/protocol.ts';

const INTRO_MS = 14_000;
/** the TV gets the volley a moment before it starts */
const FIRE_LEAD_MS = 700;
/** after the last shot landed, before the next turn */
const AFTER_VOLLEY_MS = 1600;
/** everybody locked in: this long, then fire */
const ALL_READY_MS = 600;
/** the round is decided: the winner banner */
const OVER_MS = 4500;
const BREAK_MS = 10_000;
/** driving and aiming go out this often (ms) */
const LOOP_MS = 50;
const AIM_EVERY_MS = 100;
/** a kill from this far away: the 'longshot' trophy */
const LONGSHOT = 350;

interface Tank extends SimTank {
  angle: number;
  power: number;
  weapon: WeaponId;
  ready: boolean;
  fuel: number;
  drive: number;
  /** this round: damage dealt to enemies, kills, when it was destroyed (for the places) */
  dmg: number;
  kills: number;
  outOrder: number;
}

/**
 * Panzerschlacht: artillery with simultaneous turns. Each turn everybody aims at once on the
 * phone (and may drive a little); when all are locked in or the time is up, every tank fires and
 * the volley (sim.ts) plays on the TV. In the `turns` mode a turn is one shot after the other:
 * the `active` tank aims and drives, fires alone, then the next one in the line-up. Rounds on a
 * new battlefield, points for damage, kills and the round win.
 */
class Tanks extends RoundGame<TanksTypes, TanksSettings> {
  round = 0;
  turn = 0;
  surf: Int16Array = new Int16Array(W);
  theme: Theme = 'meadow';
  wind = 0;
  /** the tanks of this round, in the order of the aim rows */
  order: string[] = [];
  /** turns mode: whose shot it is, and who still shoots in this turn */
  active: string | null = null;
  queue: string[] = [];
  tanks = new Map<string, Tank>();
  crates: SimCrate[] = [];
  crateId = 0;
  endsAt = 0;
  fireAt = 0;
  volley: Volley | null = null;
  volleyId = 0;
  /** what the TV starts the volley from: the ground and tanks before it */
  preSurf = '';
  preTanks: TankInfo[] = [];
  preCrates: CrateInfo[] = [];
  winners: string[] = [];
  results: RoundResult[] = [];
  teamList: Team[] = [];
  /** teams count in this round (at least two of them are in it) */
  teamsOn = false;
  stopLoop: (() => void) | null = null;
  dirty = false;
  lastAim = 0;
  lastLoop = 0;
  r: () => number = Math.random;

  constructor(ctx: Tanks['ctx'], s: TanksSettings) {
    super(ctx, s);
    this.teamList = ctx.teams().filter((t) => t.members.length);
    this.initScores();
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      rounds: this.s.rounds,
      weapons: this.s.weapons,
      crates: this.s.crates,
      teams: this.teamList.length > 0,
      wind: this.s.wind,
      mode: this.s.mode,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', mode: this.s.mode }));
    this.after(INTRO_MS, () => this.startRound());
  }

  teamOf(pid: string): number | null {
    return this.teamsOn ? this.ctx.teamOf(pid) : null;
  }

  /** The order along the battlefield: shuffled, with teams taking turns so teammates don't stand side by side. */
  lineUp(pids: string[]): string[] {
    const teams = new Set(pids.map((p) => this.ctx.teamOf(p)).filter((t) => t !== null));
    this.teamsOn = teams.size > 1;
    if (!this.teamsOn) return shuffle(pids);
    const lists = shuffle(
      this.teamList.map((t) => shuffle(t.members.filter((m) => pids.includes(m)))),
    );
    const rest = shuffle(pids.filter((p) => !lists.some((l) => l.includes(p))));
    const out: string[] = [];
    for (let i = 0; lists.some((l) => i < l.length); i++)
      for (const l of lists) if (i < l.length) out.push(l[i]);
    return [...out, ...rest];
  }

  startRound() {
    this.round++;
    const pids = this.ctx.participants();
    this.order = this.lineUp(pids);
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.r = rng(seed ^ 0x1234);
    this.surf = buildTerrain(seed);
    const xs = placeTanks(this.surf, this.order.length, seed);
    this.theme = THEMES[Math.floor(this.r() * THEMES.length)];
    this.tanks = new Map(
      this.order.map((pid, i) => {
        const x = xs[i];
        const t: Tank = {
          pid,
          x,
          y: tankY(this.surf, x),
          hp: MAX_HP,
          alive: true,
          team: this.teamOf(pid),
          ammo: startAmmo(this.s.weapons),
          angle: x < W / 2 ? 50 : 130,
          power: 60,
          weapon: 'shell',
          ready: false,
          fuel: FUEL,
          drive: 0,
          dmg: 0,
          kills: 0,
          outOrder: 0,
        };
        return [pid, t];
      }),
    );
    const max = WIND_MAX[this.s.wind];
    this.wind = Math.round((this.r() * 2 - 1) * max * 0.6);
    this.crates = [];
    this.turn = 0;
    this.winners = [];
    this.ctx.moderate({
      kind: 'round',
      weight: 0.25,
      stale: () => this.turn > 1 || this.phase !== 'aim',
      what: `Runde ${this.round} von ${this.s.rounds}: ein neues Schlachtfeld, alle Panzer voll repariert.`,
      facts: { reihenfolge: this.order.map((p) => this.pname(p)) },
    });
    this.nextTurn();
  }

  nextTurn() {
    this.turn++;
    // the wind drifts from turn to turn
    const max = WIND_MAX[this.s.wind];
    if (this.turn > 1 && max)
      this.wind = Math.max(-max, Math.min(max, this.wind + Math.round((this.r() * 2 - 1) * 3)));
    if (this.s.crates && this.turn % 2 === 0 && this.crates.length < 2) this.dropCrate();
    for (const t of this.tanks.values()) {
      t.ready = false;
      t.fuel = FUEL;
      t.drive = 0;
      if (t.ammo[t.weapon] === 0) t.weapon = 'shell';
    }
    if (this.s.mode === 'turns') {
      // one after the other, in the line-up's order
      this.queue = this.order.filter((pid) => this.tanks.get(pid)!.alive);
      if (!this.nextShooter()) this.afterVolley();
      return;
    }
    this.startAim();
  }

  /**
   * Turns mode: the next tank of this turn aims (the ones gone or offline are skipped). False when
   * nobody is left in this turn.
   */
  nextShooter(): boolean {
    while (this.queue.length) {
      const pid = this.queue.shift()!;
      const t = this.tanks.get(pid);
      if (!t?.alive || !this.ctx.isOnline(pid)) continue;
      this.active = pid;
      t.ready = false;
      t.fuel = FUEL;
      t.drive = 0;
      if (t.ammo[t.weapon] === 0) t.weapon = 'shell';
      this.startAim();
      return true;
    }
    this.active = null;
    return false;
  }

  startAim() {
    this.volley = null;
    this.phase = 'aim';
    this.endsAt = Date.now() + this.s.aimTime * 1000;
    this.broadcast();
    this.startLoop();
    this.after(this.s.aimTime * 1000, () => this.fire());
  }

  dropCrate() {
    for (let tries = 0; tries < 20; tries++) {
      const x = Math.round(30 + this.r() * (W - 60));
      if (
        [...this.tanks.values()].some((t) => Math.abs(t.x - x) < 24) ||
        this.crates.some((c) => Math.abs(c.x - x) < 30)
      )
        continue;
      this.crates.push({ id: ++this.crateId, x, y: surfAt(this.surf, x) });
      return;
    }
  }

  startLoop() {
    this.stopLoop?.();
    this.lastLoop = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.2, (now - this.lastLoop) / 1000);
      this.lastLoop = now;
      this.drive(dt);
      if (this.dirty && now - this.lastAim >= AIM_EVERY_MS) this.sendAim(now);
      if (this.phase === 'aim') this.stopLoop = this.ctx.timer(LOOP_MS, tick);
    };
    this.stopLoop = this.ctx.timer(LOOP_MS, tick);
  }

  drive(dt: number) {
    for (const t of this.tanks.values()) {
      if (!t.drive || !t.alive || t.ready || t.fuel <= 0) continue;
      const dx = Math.min(t.fuel, DRIVE_SPEED * dt) * t.drive;
      const nx = Math.max(TANK_HALF, Math.min(W - TANK_HALF, t.x + dx));
      if (nx === t.x) {
        t.drive = 0;
        continue;
      }
      const ny = tankY(this.surf, nx);
      // too steep uphill: stuck
      if (t.y - ny > MAX_CLIMB * Math.abs(nx - t.x) + 1) continue;
      t.fuel = Math.max(0, t.fuel - Math.abs(nx - t.x));
      t.x = nx;
      t.y = ny;
      this.dirty = true;
    }
  }

  aimRows(): AimRow[] {
    return this.order.map((pid) => {
      const t = this.tanks.get(pid)!;
      return [
        Math.round(t.x * 10),
        t.angle,
        (t.ready ? A_READY : 0) | (t.drive && t.fuel > 0 && !t.ready ? A_DRIVING : 0),
      ];
    });
  }

  sendAim(now: number) {
    this.dirty = false;
    this.lastAim = now;
    const rows = this.aimRows();
    this.ctx.hostEvent({ e: 'aim', t: rows });
    for (const pid of this.order) this.ctx.playerEvent(pid, { e: 'aim', t: rows });
  }

  /** Everybody who can still shoot (alive and online) locked in? (turns: the active tank) */
  allReady(): boolean {
    if (this.active) {
      const t = this.tanks.get(this.active);
      return !t?.alive || t.ready || !this.ctx.isOnline(t.pid);
    }
    const shooters = [...this.tanks.values()].filter((t) => t.alive && this.ctx.isOnline(t.pid));
    return shooters.length > 0 && shooters.every((t) => t.ready);
  }

  fire() {
    if (this.phase !== 'aim') return;
    this.stopLoop?.();
    this.stopLoop = null;
    this.stopTimer();
    this.phase = 'fire';
    for (const t of this.tanks.values()) t.drive = 0;
    this.preSurf = encodeSurf(this.surf);
    this.preTanks = this.tankInfos();
    this.preCrates = this.crateInfos();
    const shownScores = this.liveScores();
    // everybody fires what they aimed – a tank whose phone is gone and never locked in stays quiet
    const fires: Fire[] = [];
    for (const t of this.tanks.values()) {
      if (!t.alive || (!t.ready && !this.ctx.isOnline(t.pid))) continue;
      // turns mode: only the tank whose shot it is
      if (this.active && t.pid !== this.active) continue;
      const w = t.ammo[t.weapon] !== 0 ? t.weapon : 'shell';
      if (t.ammo[w] > 0) t.ammo[w]--;
      fires.push({ pid: t.pid, w, angle: t.angle, power: t.power });
    }
    const tanks = [...this.tanks.values()];
    const before = new Map(tanks.map((t) => [t.pid, { hp: t.hp, alive: t.alive }]));
    const { volley, booms } = simulate(this.surf, tanks, this.crates, this.wind, fires, {
      id: ++this.volleyId,
      gift: () => crateGift(this.s.weapons, this.r),
    });
    this.volley = volley;
    const now = Date.now();
    this.fireAt = now + FIRE_LEAD_MS;

    // points, kills, trophies
    const dealt = new Map<string, number>();
    const taken = new Map<string, number>();
    const killed = new Map<string, string[]>();
    const by = new Map<string, string>();
    for (const b of booms) {
      const shooter = this.tanks.get(b.pid);
      let enemies = 0;
      for (const [pid, dmg] of b.hits) {
        taken.set(pid, (taken.get(pid) || 0) + dmg);
        if (!shooter || !this.enemies(b.pid, pid)) continue;
        enemies++;
        shooter.dmg += dmg;
        dealt.set(b.pid, (dealt.get(b.pid) || 0) + dmg);
        this.ctx.stat(b.pid, 'damage', dmg);
        if (b.direct === pid) this.ctx.unlock(b.pid, 'bullseye');
      }
      if (enemies >= 2) this.ctx.unlock(b.pid, 'double');
      for (const pid of b.kills) {
        by.set(pid, b.pid);
        const victim = this.tanks.get(pid);
        if (victim)
          victim.outOrder =
            this.turn * 100_000 +
            (volley.events.find((e) => e.e === 'die' && e.pid === pid)?.t ?? 0);
        if (pid === b.pid) {
          this.ctx.unlock(pid, 'oops');
          continue;
        }
        if (!shooter || !this.enemies(b.pid, pid)) continue;
        shooter.kills++;
        killed.set(b.pid, [...(killed.get(b.pid) || []), pid]);
        this.ctx.stat(b.pid, 'kills');
        const far =
          Math.abs(b.x - (this.preTanks.find((t) => t.pid === b.pid)?.x ?? b.x)) >= LONGSHOT;
        if (far) this.ctx.unlock(b.pid, 'longshot');
        this.ctx.moderate({
          kind: 'kill',
          weight: far ? 0.45 : 0.2,
          stale: () => Date.now() > this.fireAt + volley.dur + 4000,
          what: far
            ? 'Ein Panzer wurde quer über das ganze Schlachtfeld abgeschossen.'
            : 'Ein Panzer wurde zerstört.',
          facts: { schuetze: this.pname(b.pid), opfer: this.pname(pid) },
        });
      }
    }
    const gifts = new Map<string, Gift[]>();
    for (const e of volley.events)
      if (e.e === 'crate') gifts.set(e.pid, [...(gifts.get(e.pid) || []), e.gift]);

    this.broadcast(shownScores);
    this.after(FIRE_LEAD_MS + volley.dur + AFTER_VOLLEY_MS, () => {
      for (const pid of this.order) {
        const t = this.tanks.get(pid)!;
        const b = before.get(pid)!;
        this.ctx.playerEvent(pid, {
          e: 'result',
          dealt: dealt.get(pid) || 0,
          taken: taken.get(pid) || 0,
          kills: killed.get(pid) || [],
          died: b.alive && !t.alive,
          by: by.get(pid) ?? null,
          gifts: gifts.get(pid) || [],
        });
      }
      this.afterVolley();
    });
  }

  enemies(a: string, b: string): boolean {
    if (a === b) return false;
    const ta = this.teamOf(a),
      tb = this.teamOf(b);
    return ta === null || tb === null || ta !== tb;
  }

  side(pid: string): string {
    const t = this.teamOf(pid);
    return t === null ? `p:${pid}` : `t:${t}`;
  }

  afterVolley() {
    const alive = [...this.tanks.values()].filter((t) => t.alive);
    const sides = new Set(alive.map((t) => this.side(t.pid)));
    if (sides.size <= 1 && this.order.length > 1) {
      // one side left (its fallen members win with it) – or nobody
      const side = [...sides][0];
      this.winners = side ? this.order.filter((p) => this.side(p) === side) : [];
      return this.roundOver();
    }
    // turns mode: the next tank of this turn
    if (this.s.mode === 'turns' && this.nextShooter()) return;
    if (this.turn >= this.s.maxTurns) {
      // out of turns: the side with the most armour left wins
      const hp = new Map<string, number>();
      for (const t of alive) hp.set(this.side(t.pid), (hp.get(this.side(t.pid)) || 0) + t.hp);
      const best = Math.max(...hp.values());
      const top = new Set([...hp].filter(([, v]) => v === best).map(([k]) => k));
      this.winners = this.order.filter((p) => top.has(this.side(p)));
      return this.roundOver();
    }
    this.nextTurn();
  }

  roundOver() {
    this.phase = 'over';
    this.volley = null;
    this.active = null;
    this.queue = [];
    this.broadcast();
    const names = this.winners.map((p) => this.pname(p));
    this.ctx.moderate({
      kind: 'roundOver',
      weight: 0.35,
      stale: () => this.phase !== 'over',
      what: names.length
        ? `Runde ${this.round} ist entschieden.`
        : `Runde ${this.round}: Alle Panzer sind gleichzeitig zerstört.`,
      facts: { sieger: names },
    });
    this.after(OVER_MS, () => this.endRound());
  }

  endRound() {
    this.phase = 'break';
    const win = new Set(this.winners);
    const n = this.order.length;
    // places: the winners first, then the others by how long they lasted
    const rest = this.order
      .filter((p) => !win.has(p))
      .map((p) => this.tanks.get(p)!)
      .sort(
        (a, b) =>
          Number(b.alive) - Number(a.alive) || (b.alive ? b.hp - a.hp : b.outOrder - a.outOrder),
      );
    const place = new Map<string, number>();
    for (const p of this.winners) place.set(p, 1);
    let pl = this.winners.length + 1;
    rest.forEach((t, i) => {
      const prev = rest[i - 1];
      if (
        prev &&
        (prev.alive ? prev.hp === t.hp && t.alive : !t.alive && prev.outOrder === t.outOrder)
      )
        place.set(t.pid, place.get(prev.pid)!);
      else place.set(t.pid, pl);
      pl++;
    });
    this.results = this.order
      .map((pid) => {
        const t = this.tanks.get(pid)!;
        const won = win.has(pid);
        const pts = t.dmg + t.kills * PTS_KILL + (won ? PTS_WIN : 0);
        this.addScore(pid, pts);
        if (won) {
          this.ctx.stat(pid, 'wins');
          if (t.alive && t.hp === MAX_HP && n >= 3) this.ctx.unlock(pid, 'untouched');
        }
        return { pid, place: place.get(pid) ?? n, dmg: t.dmg, kills: t.kills, pts, alive: t.alive };
      })
      .sort((a, b) => a.place - b.place || b.pts - a.pts);
    const next = this.round >= this.s.rounds ? 'end' : 'round';
    const totals = Object.fromEntries(this.scores);
    const ranks = new Map(this.standings().map((r) => [r.pid, r.rank]));
    this.ctx.host({
      screen: 'break',
      key: `b${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      endsAt: Date.now() + BREAK_MS,
      results: this.results,
      totals,
      next,
      teams: this.teamInfo(),
    });
    this.ctx.allPlayers((pid) => {
      const r = this.results.find((x) => x.pid === pid);
      return {
        screen: 'break',
        key: `b${this.round}`,
        place: r?.place ?? 0,
        pts: r?.pts ?? 0,
        dmg: r?.dmg ?? 0,
        kills: r?.kills ?? 0,
        total: totals[pid] || 0,
        rank: ranks.get(pid) ?? 0,
        next,
      };
    });
    if (next === 'round')
      this.modStandings(
        this.round,
        this.s.rounds,
        Object.fromEntries(this.results.map((r) => [r.pid, r.pts])),
      );
    this.after(BREAK_MS, () => (next === 'end' ? this.finishGame() : this.startRound()));
  }

  finishGame() {
    this.phase = 'done';
    const teams = this.teamInfo();
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('tanks.label', { n: score }),
      })),
      teams.length ? { teams: teams.map((t) => ({ id: t.id, score: t.score })) } : undefined,
    );
  }

  // ------------------------------------------------------------------ views

  tankInfos(): TankInfo[] {
    return this.order.map((pid) => {
      const t = this.tanks.get(pid)!;
      return {
        pid,
        x: Math.round(t.x * 10) / 10,
        y: t.y,
        hp: t.hp,
        alive: t.alive,
        angle: t.angle,
        power: t.power,
        weapon: t.weapon,
        ready: t.ready,
        team: t.team,
      };
    });
  }

  crateInfos(): CrateInfo[] {
    return this.crates.map((c) => ({ ...c }));
  }

  teamInfo(): TeamInfo[] {
    return this.teamList.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      members: t.members,
      score: t.members.reduce((a, pid) => a + (this.scores.get(pid) || 0), 0),
    }));
  }

  /** the totals plus what this round brought so far */
  liveScores(): Record<string, number> {
    const out = Object.fromEntries(this.scores);
    for (const t of this.tanks.values())
      out[t.pid] = (out[t.pid] || 0) + t.dmg + t.kills * PTS_KILL;
    return out;
  }

  broadcast(scores = this.liveScores()) {
    if (this.phase !== 'aim' && this.phase !== 'fire' && this.phase !== 'over') return;
    const phase = this.phase as Phase;
    const key = `r${this.round}`;
    const firing = phase === 'fire';
    const surf = firing ? this.preSurf : encodeSurf(this.surf);
    const tanks = firing ? this.preTanks : this.tankInfos();
    const crates = firing ? this.preCrates : this.crateInfos();
    const common = {
      round: this.round,
      rounds: this.s.rounds,
      turn: this.turn,
      maxTurns: this.s.maxTurns,
      phase,
      endsAt: this.endsAt,
      active: this.active,
      wind: this.wind,
      theme: this.theme,
      surf,
      tanks,
      crates,
      winners: this.winners,
    };
    this.ctx.host({
      screen: 'play',
      key,
      ...common,
      volley: firing ? this.volley : null,
      fireAt: this.fireAt,
      scores,
      teams: this.teamInfo(),
    });
    const teams = this.teamInfo();
    // every player has a tank (the participants of the round)
    for (const [pid, t] of this.tanks) {
      const tm = t.team !== null ? teams.find((x) => x.id === t.team) : undefined;
      this.ctx.player(pid, {
        screen: 'play',
        key,
        me: pid,
        ...common,
        ammo: { ...t.ammo },
        fuel: Math.round(t.fuel),
        team: tm ? { id: tm.id, name: tm.name, color: tm.color } : null,
      });
    }
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: TanksMsg) {
    if (!msg || typeof msg !== 'object' || this.phase !== 'aim') return;
    const t = this.tanks.get(pid);
    if (!t || !t.alive || t.ready) return;
    // turns mode: only the tank whose shot it is
    if (this.active && this.active !== pid) return;
    switch (msg.a) {
      case 'aim': {
        const angle = Number(msg.angle),
          power = Number(msg.power);
        if (!Number.isFinite(angle) || !Number.isFinite(power)) return;
        t.angle = clampAngle(angle);
        t.power = clampPower(power);
        this.dirty = true;
        break;
      }
      case 'drive': {
        const d = Number(msg.dir);
        t.drive = d > 0 ? 1 : d < 0 ? -1 : 0;
        this.dirty = true;
        break;
      }
      case 'weapon': {
        if (!(WEAPONS as readonly string[]).includes(msg.w) || t.ammo[msg.w] === 0) return;
        t.weapon = msg.w;
        this.dirty = true;
        break;
      }
      case 'fire': {
        t.ready = true;
        t.drive = 0;
        this.ctx.hostEvent({ e: 'ready', pid });
        this.broadcast();
        if (this.allReady()) this.after(ALL_READY_MS, () => this.fire());
        break;
      }
    }
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro, the winner banner and the break – never a turn or a volley
    if (msg?.a === 'next' && this.phase !== 'aim' && this.phase !== 'fire') this.skip();
  }

  onLeave(pid: string) {
    const t = this.tanks.get(pid);
    if (t) t.drive = 0;
    // the others may all be locked in already
    if (this.phase === 'aim' && this.allReady()) this.after(ALL_READY_MS, () => this.fire());
  }

  override onReconnect() {
    if (this.phase === 'aim' || this.phase === 'fire' || this.phase === 'over') this.broadcast();
  }

  override dispose() {
    super.dispose();
    this.stopLoop?.();
  }
}

const ICONS: Record<Special, string> = {
  triple: '🔱',
  bouncer: '🏀',
  cluster: '🎆',
  roller: '🎳',
  dirt: '⛰️',
  nuke: '☢️',
};

const tanks: GameDef<TanksSettings, TanksTypes> = {
  id: 'tanks',
  order: 220,
  demo: {
    rounds: 1,
    mode: 'together',
    aimTime: 12,
    maxTurns: 5,
    wind: 'normal',
    weapons: ['triple', 'bouncer', 'cluster', 'roller', 'dirt', 'nuke'],
    crates: true,
  },
  bot: tanksBot,
  moderator: {
    talk: 0.35,
    about:
      'Panzerschlacht: Artillerie-Duell auf einem hügeligen Schlachtfeld. Jeden Zug zielen alle gleichzeitig auf dem Handy (Winkel, Kraft, Waffe, ein Stück fahren), dann fliegen alle Schüsse gleichzeitig über den Fernseher – oder, je nach Einstellung, schießt einer nach dem anderen. Mit Wind, Kratern und Spezialwaffen. Wer zuletzt fährt, gewinnt die Runde.',
  },
  beta: true,
  icon: '💥',
  // emotes pop up over the tanks: one every 3 s per player
  emoteCooldown: 3000,
  minPlayers: 2,
  maxPlayers: 8,
  teams: { min: 2, max: 4, minPerTeam: 1, optional: true },
  achievements: [
    { id: 'bullseye', icon: '🎯' },
    { id: 'double', icon: '✌️' },
    { id: 'longshot', icon: '🔭' },
    { id: 'untouched', icon: '🛡️' },
    { id: 'oops', icon: '🤦', secret: true },
  ],
  stats: ['wins', 'kills', 'damage'],

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      { key: 'rounds', type: 'number', min: 1, max: 8, step: 1, default: 3 },
      {
        key: 'mode',
        type: 'select',
        default: 'together',
        options: MODES.map((v) => ({ value: v, label: t(`tanks.mode.${v}`) })),
      },
      { key: 'aimTime', type: 'number', min: 10, max: 60, step: 5, default: 25, unit: 's' },
      { key: 'maxTurns', type: 'number', min: 4, max: 20, step: 1, default: 10 },
      {
        key: 'wind',
        type: 'select',
        default: 'normal',
        options: (['off', 'calm', 'normal', 'storm'] as const).map((v) => ({
          value: v,
          label: t(`tanks.wind.${v}`),
        })),
      },
      {
        key: 'weapons',
        type: 'multi',
        default: [...SPECIALS],
        options: SPECIALS.map((k) => ({
          value: k,
          label: t(`tanks.weapon.${k}`),
          icon: ICONS[k],
          desc: t(`tanks.weaponDesc.${k}`),
        })),
      },
      { key: 'crates', type: 'bool', default: true },
      { key: 'how', type: 'info', icon: '📱', text: t('tanks.settings.how') },
    ];
  },

  create(ctx, settings) {
    const s: TanksSettings = {
      rounds: Math.max(1, Math.min(8, Math.round(Number(settings.rounds) || 3))),
      mode: MODES.includes(settings.mode) ? settings.mode : 'together',
      aimTime: Math.max(10, Math.min(60, Math.round(Number(settings.aimTime) || 25))),
      maxTurns: Math.max(4, Math.min(20, Math.round(Number(settings.maxTurns) || 10))),
      wind: (['off', 'calm', 'normal', 'storm'] as const).includes(settings.wind)
        ? settings.wind
        : 'normal',
      weapons: (Array.isArray(settings.weapons) ? settings.weapons : []).filter((k: string) =>
        (SPECIALS as readonly string[]).includes(k),
      ),
      crates: settings.crates !== false,
    };
    return new Tanks(ctx, s);
  },
};
export default tanks;

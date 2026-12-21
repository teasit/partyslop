import { RoundGame } from '../base.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { zivtenBot } from './bot.ts';
import {
  AMT_BLOCK_MS,
  AMT_FINE,
  AMT_SIGHT,
  ARTS,
  BUST_RANGE,
  BUTTON,
  CELL_TASK_MS,
  DARK_MS,
  DOVES_MS,
  GULLIES,
  GULLY_RANGE,
  MAX_PLAYERS,
  MEET_CD_MS,
  MIN_TASK_MS,
  NAME_COUNT,
  NPCS,
  NPC_RANGE,
  PHONE_EVERY,
  PTS,
  RAID_MS,
  REPORT_RANGE,
  ROOM_IDS,
  SAB_CD_MS,
  SELL_CD_MS,
  SIGHT,
  SIGHT_COP,
  SIGHT_DARK,
  SPEED,
  STATIONS,
  TAG_COLORS,
  TICK_MS,
  USE_RANGE,
  WALLS,
  clearLine,
  copCount,
  dist,
  drawTasks,
  fixStops,
  isBuyer,
  npcAt,
  roomAt,
  spawnAt,
  stopsOf,
  walk,
  type BuyerId,
  type EndWhy,
  type Fate,
  type MeetCall,
  type Reveal,
  type Role,
  type RoomId,
  type Row,
  type Rumour,
  type SabKind,
  type Sabotage,
  type TaskState,
  type Wall,
  type ZivtenMsg,
  type ZivtenSettings,
  type ZivtenTypes,
} from '../../../shared/games/zivten.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 20_000;
const ROLES_MS = 9000;
const VERDICT_MS = 9000;
const END_MS = 16_000;
/** the first bust of a round comes no sooner than this */
const FIRST_BUST_MS = 15_000;
/** a phone gone this long: its player has gone underground (out of the round) */
const GONE_MS = 25_000;
/** the camera on the TV: every … it shows one room for … */
const CAM_EVERY_MS = 24_000;
const CAM_MS = 10_000;
const OMA_MS = [26_000, 40_000];

interface Char {
  pid: string;
  role: Role;
  job: number;
  fate: Fate;
  /** the phone was gone for too long: out, and the errands no longer count */
  gone: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
  tasks: TaskState[];
  taskAt: number;
  cellAt: number;
  bustAt: number;
  gully: number | null;
  meets: number;
  busts: number;
  goodVotes: number;
  /** haggling since, and where */
  talk: { npc: BuyerId; at: number; x: number; y: number } | null;
  cash: number;
  soldAt: Partial<Record<BuyerId, number>>;
  blockAt: number;
}

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const shuffled = <T>(list: readonly T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const doneTasks = (c: Char) => c.tasks.filter((t) => t.step >= stopsOf(t.id).length).length;

/**
 * Zivtenalarm: crooks run errands in the quarter, undercover cops bust them one by one. Whoever
 * finds a lonely slipper calls a crisis meeting at the kiosk, where everybody votes somebody out
 * of town. The simulation (walking, seeing, busting) runs here; every phone only gets what its
 * character can see, and the TV never gives away who was busted before a meeting.
 */
export class Zivten extends RoundGame<ZivtenTypes, ZivtenSettings> {
  round = 0;
  chars: Char[] = [];
  byPid = new Map<string, Char>();
  slippers: { pid: string; x: number; y: number; at: number }[] = [];
  /** as known since the last meeting */
  fates: Record<string, Fate> = {};
  endsAt = 0;
  sabAt = 0;
  meetAt = 0;
  sab: Sabotage | null = null;
  cam: RoomId | null = null;
  camAt = 0;
  omaAt = 0;
  call: MeetCall | null = null;
  votes = new Map<string, string>();
  offlineSince = new Map<string, number>();
  walls: Wall[] = WALLS.map(() => null);
  tickN = 0;
  /** the meetings so far (view keys) */
  meetN = 0;
  loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });

  constructor(ctx: Zivten['ctx'], s: ZivtenSettings) {
    super(ctx, s);
    this.initScores();
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const endsAt = Date.now() + INTRO_MS;
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt, rounds: this.s.rounds });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro' }));
    this.after(INTRO_MS, () => this.startRound());
  }

  startRound() {
    this.round++;
    const pids = this.ctx.participants();
    const cops = new Set(shuffled(pids).slice(0, copCount(pids.length, Number(this.s.cops) || 0)));
    const jobs = shuffled(Array.from({ length: NAME_COUNT.jobs }, (_, i) => i + 1));
    this.chars = shuffled(pids).map((pid, i) => ({
      pid,
      role: cops.has(pid) ? 'cop' : 'crook',
      job: jobs[i % jobs.length],
      fate: 'free',
      gone: false,
      ...spawnAt(i, pids.length),
      dx: 0,
      dy: 0,
      tasks: drawTasks(this.s.tasks).map((id) => ({ id, step: 0 })),
      taskAt: 0,
      cellAt: 0,
      bustAt: 0,
      gully: null,
      meets: 1,
      busts: 0,
      goodVotes: 0,
      talk: null,
      cash: 0,
      soldAt: {},
      blockAt: 0,
    }));
    this.byPid = new Map(this.chars.map((c) => [c.pid, c]));
    this.fates = Object.fromEntries(this.chars.map((c) => [c.pid, 'free']));
    this.slippers = [];
    this.walls = WALLS.map(() => null);
    this.offlineSince.clear();
    this.sab = null;
    this.phase = 'roles';
    const endsAt = Date.now() + ROLES_MS;
    const key = `roles${this.round}`;
    this.ctx.host({
      screen: 'roles',
      key,
      endsAt,
      cops: cops.size,
      round: this.round,
      rounds: this.s.rounds,
    });
    for (const c of this.chars)
      this.ctx.player(c.pid, {
        screen: 'roles',
        key,
        endsAt,
        role: c.role,
        job: c.job,
        mates: this.mates(c),
      });
    this.after(ROLES_MS, () => this.play(this.s.roundTime * 60_000, FIRST_BUST_MS));
  }

  /** Into the streets (again): `left` ms on the clock, the first bust after `bustIn`. */
  play(left: number, bustIn: number) {
    const now = Date.now();
    this.stopTimer();
    this.phase = 'play';
    this.endsAt = now + left;
    this.sabAt = now + SAB_CD_MS / 2;
    this.meetAt = now + MEET_CD_MS;
    this.sab = null;
    this.slippers = [];
    this.cam = null;
    this.camAt = now + CAM_EVERY_MS / 2;
    this.omaAt = now + OMA_MS[0];
    const free = this.free();
    free.forEach((c, i) => {
      Object.assign(c, spawnAt(i, free.length), { dx: 0, dy: 0, gully: null, talk: null });
      c.bustAt = now + bustIn;
    });
    for (const c of this.chars) if (c.fate !== 'free') c.cellAt = now + CELL_TASK_MS / 2;
    this.sendPlay();
    this.loop.start(now);
  }

  step(dt: number, now: number) {
    for (const c of this.chars) {
      if (this.ctx.isOnline(c.pid)) this.offlineSince.delete(c.pid);
      else if (!c.gone) {
        c.dx = c.dy = 0;
        const since = this.offlineSince.get(c.pid) ?? now;
        this.offlineSince.set(c.pid, since);
        if (now - since > GONE_MS) {
          c.gone = true;
          if (c.fate === 'free') c.fate = this.fates[c.pid] = 'out';
          this.sendPlay();
          if (this.checkEnd()) return;
        }
      }
      if (c.fate !== 'free' || c.gully !== null || (!c.dx && !c.dy)) continue;
      Object.assign(c, walk(c, c.dx * SPEED * dt, c.dy * SPEED * dt));
    }
    if (this.sab && now >= this.sab.endsAt) {
      if (this.sab.k === 'raid') return this.endRound('cop', 'raid');
      this.sab = null;
      this.sendPlay();
    }
    if (this.s.oma) this.watchTv(now);
    if (++this.tickN % PHONE_EVERY === 0) this.ticks(now);
    if (now >= this.endsAt) this.endRound('cop', 'time');
  }

  /** What each phone sees. */
  ticks(now: number) {
    const row = (pid: string, p: { x: number; y: number }): Row => [
      this.chars.findIndex((c) => c.pid === pid),
      Math.round(p.x * 100),
      Math.round(p.y * 100),
    ];
    for (const c of this.chars) {
      if (c.fate !== 'free' || !this.ctx.isOnline(c.pid)) continue;
      const target = now >= c.bustAt ? this.target(c) : null;
      this.ctx.playerEvent(c.pid, {
        e: 'tick',
        me: [Math.round(c.x * 100), Math.round(c.y * 100)],
        seen: this.free()
          .filter((o) => o !== c && o.gully === null && this.sees(c, o))
          .map((o) => row(o.pid, o)),
        slippers: this.slippers.filter((s) => this.sees(c, s)).map((s) => row(s.pid, s)),
        gully: c.gully,
        bust: target ? this.chars.indexOf(target) : null,
        report: !!this.slipperNear(c),
      });
    }
    if (this.cam)
      this.ctx.hostEvent({
        e: 'cam',
        p: this.free()
          .filter((c) => c.gully === null && roomAt(c.x, c.y) === this.cam)
          .map((c) => [Math.round(c.x * 100), Math.round(c.y * 100)]),
      });
  }

  /** The surveillance camera and Oma Gerda. */
  watchTv(now: number) {
    if (now >= this.camAt) {
      this.cam = this.cam ? null : pick(ROOM_IDS.filter((r) => r !== 'kiosk'));
      this.camAt = now + (this.cam ? CAM_MS : CAM_EVERY_MS - CAM_MS);
      this.sendHost();
    }
    if (now < this.omaAt) return;
    this.omaAt = now + OMA_MS[0] + Math.random() * (OMA_MS[1] - OMA_MS[0]);
    this.ctx.hostEvent({ e: 'oma', r: this.rumour(now) });
  }

  rumour(now: number): Rumour {
    // a slipper nobody finds: after a while the neighbours complain about the smell
    for (const s of this.slippers) {
      const room = roomAt(s.x, s.y);
      if (room && now - s.at > 25_000 && Math.random() < 0.6) return { k: 'smell', room };
    }
    const inside = this.free().flatMap((c) => {
      const room = c.gully === null ? roomAt(c.x, c.y) : null;
      return room ? [{ pid: c.pid, room }] : [];
    });
    const roll = Math.random();
    if (inside.length && roll < 0.75) {
      const { pid, room } = pick(inside);
      if (roll < 0.4) return { k: 'seen', room, pid };
      return { k: 'count', room, n: inside.filter((x) => x.room === room).length };
    }
    return { k: 'nonsense', n: 1 + Math.floor(Math.random() * NAME_COUNT.nonsense) };
  }

  // ------------------------------------------------------------------ who can do what

  free() {
    return this.chars.filter((c) => c.fate === 'free');
  }

  mates(c: Char): string[] {
    if (c.role !== 'cop') return [];
    return this.chars.filter((o) => o !== c && o.role === 'cop').map((o) => o.pid);
  }

  sees(c: Char, o: { x: number; y: number }): boolean {
    const far = c.role === 'cop' ? SIGHT_COP : this.sab?.k === 'dark' ? SIGHT_DARK : SIGHT;
    return dist(c, o) <= far && clearLine(c, o);
  }

  target(c: Char): Char | null {
    if (c.role !== 'cop' || c.fate !== 'free' || c.gully !== null) return null;
    let best: Char | null = null;
    for (const o of this.chars) {
      if (o.role === 'cop' || o.fate !== 'free' || dist(c, o) > BUST_RANGE) continue;
      if (clearLine(c, o) && (!best || dist(c, o) < dist(c, best))) best = o;
    }
    return best;
  }

  slipperNear(c: Char) {
    if (c.gully !== null) return undefined;
    return this.slippers.find((s) => dist(c, s) <= REPORT_RANGE && this.sees(c, s));
  }

  /** Errands of the crooks (jail counts, what is left of gone phones doesn't). */
  progress(): { done: number; total: number } {
    let done = 0,
      total = 0;
    for (const c of this.chars) {
      if (c.role === 'cop') continue;
      const d = doneTasks(c);
      done += d;
      total += c.gone ? d : c.tasks.length;
    }
    return { done, total };
  }

  checkEnd(): boolean {
    const cops = this.free().filter((c) => c.role === 'cop').length;
    const crooks = this.free().length - cops;
    const { done, total } = this.progress();
    if (!cops) this.endRound('crook', 'votes');
    else if (total > 0 && done >= total) this.endRound('crook', 'tasks');
    else if (crooks <= cops) this.endRound('cop', 'busts');
    else return false;
    return true;
  }

  // ------------------------------------------------------------------ the meeting

  meet(call: MeetCall) {
    const left = Math.max(30_000, this.endsAt - Date.now());
    this.loop.stop();
    this.phase = 'meet';
    this.call = call;
    this.votes.clear();
    this.meetN++;
    this.sab = null;
    for (const c of this.chars) {
      this.fates[c.pid] = c.fate;
      c.dx = c.dy = 0;
    }
    const ms = this.s.meetTime * 1000;
    this.endsAt = Date.now() + ms;
    this.sendMeet();
    this.after(ms + this.ctx.grace(), () => this.verdict(left));
    this.waitFor(
      (p) => this.votes.has(p),
      1200,
      () => this.verdict(left),
      () => this.free().map((c) => c.pid),
    );
    this.ctx.moderate({
      kind: 'meeting',
      weight: 0.5,
      stale: () => this.phase !== 'meet' || this.votes.size > 1,
      what: call.slipper
        ? 'Jemand hat eine einsame Badelatsche gefunden – der Besitzer sitzt im Kittchen. Krisensitzung am Wasserhäuschen: Alle diskutieren, wer der Zivilbeamte ist. Heize kurz an, aber verdächtige niemanden mit Begründung.'
        : 'Jemand hat ohne Anlass eine Krisensitzung am Wasserhäuschen einberufen.',
      facts: {
        einberufen_von: this.pname(call.by),
        verhaftet: call.slipper ? this.pname(call.slipper) : undefined,
      },
    });
  }

  verdict(left: number) {
    if (this.phase !== 'meet') return;
    this.phase = 'verdict';
    const count = new Map<string, number>();
    for (const v of this.votes.values()) count.set(v, (count.get(v) || 0) + 1);
    const top = [...count].sort((a, b) => b[1] - a[1]);
    // most votes – a tie or "skip" on top: nobody goes
    const out = top.length && top[0][0] && top[0][1] !== top[1]?.[1] ? top[0][0] : null;
    for (const [voter, v] of this.votes) {
      const c = this.byPid.get(voter)!;
      if (c.role !== 'crook' || this.byPid.get(v)?.role !== 'cop') continue;
      c.goodVotes++;
      this.ctx.stat(voter, 'nose');
    }
    const c = out ? this.byPid.get(out)! : null;
    if (c) c.fate = this.fates[c.pid] = 'out';
    const wasCop = c && this.s.reveal ? c.role === 'cop' : null;
    const key = `v${this.round}-${this.meetN}`;
    this.ctx.host({
      screen: 'verdict',
      key,
      call: this.call!,
      fates: { ...this.fates },
      endsAt: Date.now() + VERDICT_MS,
      votes: Object.fromEntries(this.votes),
      out,
      wasCop,
    });
    this.ctx.allPlayers((pid) => ({ screen: 'verdict', key, out, wasCop, me: pid }));
    if (c)
      this.ctx.moderate({
        kind: 'verdict',
        weight: 0.6,
        stale: () => this.phase !== 'verdict',
        what: 'Die Runde hat abgestimmt: Jemand wird aus dem Bahnhofsviertel verbannt und nach Offenbach versetzt.',
        facts: {
          verbannt: this.pname(c.pid),
          war_zivilbeamter: wasCop === null ? 'geheim' : wasCop,
        },
      });
    this.after(VERDICT_MS, () => {
      if (!this.checkEnd()) this.play(left, this.s.bustCd * 1000);
    });
  }

  endRound(winner: Role, why: EndWhy) {
    this.loop.stop();
    this.phase = 'end';
    this.sab = null;
    const reveal: Reveal[] = this.chars.map((c) => {
      const tasks = doneTasks(c);
      const crook = c.role === 'crook';
      const won = c.role === winner && !c.gone;
      const pts =
        (won ? (crook ? PTS.crookWin : PTS.copWin) : 0) +
        (crook
          ? tasks * PTS.task +
            c.goodVotes * PTS.vote +
            Math.min(PTS.cashMax, Math.floor(c.cash / PTS.cash))
          : c.busts * PTS.bust);
      this.addScore(c.pid, pts);
      if (won) {
        this.ctx.stat(c.pid, crook ? 'crookWins' : 'copWins');
        if (!crook && c.fate === 'free' && c.busts >= 3) this.ctx.unlock(c.pid, 'supercop');
        if (!crook && why === 'time') this.ctx.unlock(c.pid, 'gentrified');
        if (c.fate === 'jail' && why === 'tasks' && tasks === c.tasks.length)
          this.ctx.unlock(c.pid, 'cellphone');
      }
      if (c.goodVotes >= 2) this.ctx.unlock(c.pid, 'nose');
      const { pid, role, job, fate, busts, cash } = c;
      return { pid, role, job, fate, tasks, busts, cash, pts };
    });
    reveal.sort((a, b) => (a.role === b.role ? b.pts - a.pts : a.role === 'cop' ? -1 : 1));
    const key = `end${this.round}`;
    const totals = Object.fromEntries(this.scores);
    this.ctx.host({
      screen: 'end',
      key,
      endsAt: Date.now() + END_MS,
      round: this.round,
      rounds: this.s.rounds,
      winner,
      why,
      reveal,
      totals,
    });
    for (const r of reveal)
      this.ctx.player(r.pid, {
        screen: 'end',
        key,
        role: r.role,
        won: r.role === winner && !this.byPid.get(r.pid)!.gone,
        why,
        pts: r.pts,
        total: totals[r.pid] || 0,
      });
    this.ctx.moderate({
      kind: 'round_end',
      weight: 0.7,
      stale: () => this.phase !== 'end',
      what:
        winner === 'crook'
          ? 'Die Runde ist vorbei: Die Ganoven haben gewonnen.'
          : why === 'time'
            ? 'Die Zeit ist um: Das Viertel wurde gentrifiziert, überall Hafermilch. Die Zivilbeamten gewinnen.'
            : 'Die Runde ist vorbei: Die Zivilbeamten haben gewonnen.',
      facts: {
        zivilbeamte: reveal.filter((r) => r.role === 'cop').map((r) => this.pname(r.pid)),
        festnahmen: reveal.reduce((n, r) => n + r.busts, 0),
      },
    });
    this.after(END_MS, () => (this.round >= this.s.rounds ? this.finishGame() : this.startRound()));
  }

  finishGame() {
    this.phase = 'done';
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('zivten.label', { n: score }),
      })),
    );
  }

  // ------------------------------------------------------------------ views

  sendHost() {
    this.ctx.host({
      screen: 'play',
      key: `p${this.round}-${this.meetN}`,
      round: this.round,
      rounds: this.s.rounds,
      endsAt: this.endsAt,
      ...this.progress(),
      fates: { ...this.fates },
      sab: this.sab && { ...this.sab },
      cam: this.cam,
      walls: [...this.walls],
    });
  }

  sendPlayer(c: Char) {
    this.ctx.player(c.pid, {
      screen: 'play',
      key: `p${this.round}-${this.meetN}`,
      me: c.pid,
      order: this.chars.map((x) => x.pid),
      role: c.role,
      mates: this.mates(c),
      fate: c.fate,
      tasks: c.tasks.map((t) => ({ ...t })),
      ...this.progress(),
      endsAt: this.endsAt,
      sab: this.sab && { ...this.sab },
      bustAt: c.bustAt,
      sabAt: this.sabAt,
      meets: c.meets,
      meetAt: this.meetAt,
      cellAt: c.cellAt,
      walls: [...this.walls],
      cash: c.cash,
      soldAt: { ...c.soldAt },
      blockAt: c.blockAt,
    });
  }

  sendPlay() {
    if (this.phase !== 'play') return;
    this.sendHost();
    for (const c of this.chars) this.sendPlayer(c);
  }

  sendMeet() {
    const base = {
      key: `m${this.round}-${this.meetN}`,
      call: this.call!,
      fates: { ...this.fates },
      endsAt: this.endsAt,
    };
    this.ctx.host({ screen: 'meet', voted: [...this.votes.keys()], ...base });
    for (const c of this.chars)
      this.ctx.player(c.pid, {
        screen: 'meet',
        me: c.pid,
        fate: c.fate,
        vote: this.votes.get(c.pid) ?? null,
        mates: this.mates(c),
        ...base,
      });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: ZivtenMsg) {
    const c = this.byPid.get(pid);
    if (!c || !msg || typeof msg !== 'object') return;
    if (this.phase === 'meet') {
      if (msg.a !== 'vote' || c.fate !== 'free' || this.votes.has(pid)) return;
      if (msg.pid !== '' && this.byPid.get(msg.pid)?.fate !== 'free') return;
      this.votes.set(pid, msg.pid);
      this.sendMeet();
      return;
    }
    if (this.phase !== 'play') return;
    const now = Date.now();
    if (msg.a === 'done') return this.taskDone(c, msg.i, now, msg.art);
    // a cop who was found out still has the radio
    if (msg.a === 'sab') return this.sabotage(c, msg.k, now);
    if (c.fate !== 'free') return;
    if (msg.a === 'pad') {
      const pad = cleanPad(msg);
      if (pad) Object.assign(c, { dx: pad.x, dy: pad.y });
      return;
    }
    if (msg.a === 'gully') return this.useGully(c, msg.to);
    if (c.gully !== null) return;
    if (msg.a === 'fix') this.fix(c, msg.at);
    else if (msg.a === 'talk') this.talk(c, msg.npc, now);
    else if (msg.a === 'sell') this.sell(c, msg.npc, now);
    else if (msg.a === 'bust') this.bust(c, now);
    else if (msg.a === 'report') {
      const s = this.slipperNear(c);
      if (s) this.meet({ by: pid, slipper: s.pid, room: roomAt(s.x, s.y) });
    } else if (msg.a === 'button') {
      if (c.meets < 1 || now < this.meetAt || this.sab?.k === 'raid') return;
      if (dist(c, BUTTON) > USE_RANGE) return;
      c.meets--;
      this.meet({ by: pid, slipper: null, room: null });
    }
  }

  /** The public order office watches: no deal, a fine, and lie low for a while. */
  caught(c: Char, now: number): boolean {
    const amt = npcAt('amt', now);
    if (dist(c, amt) > AMT_SIGHT || !clearLine(c, amt)) return false;
    c.talk = null;
    c.blockAt = now + AMT_BLOCK_MS;
    c.cash = Math.max(0, c.cash - AMT_FINE);
    this.ctx.playerEvent(c.pid, { e: 'amt' });
    this.sendPlayer(c);
    return true;
  }

  /** Haggling starts next to the customer; they may stroll on meanwhile, the seller has to stay. */
  talk(c: Char, npc: unknown, now: number) {
    if (!isBuyer(npc) || now < c.blockAt || dist(c, npcAt(npc, now)) > NPC_RANGE + 0.7) return;
    if (!this.caught(c, now)) c.talk = { npc, at: now, x: c.x, y: c.y };
  }

  /** Did they haggle long enough, on the spot and unseen? */
  dealt(c: Char, npc: BuyerId, now: number): boolean {
    const k = c.talk;
    if (k?.npc !== npc || now - k.at < MIN_TASK_MS || dist(c, k) > 1) return false;
    c.talk = null;
    return !this.caught(c, now);
  }

  sell(c: Char, npc: unknown, now: number) {
    if (!isBuyer(npc) || now < (c.soldAt[npc] ?? 0) || !this.dealt(c, npc, now)) return;
    const eur = NPCS[npc].pays;
    c.cash += eur;
    c.soldAt[npc] = now + SELL_CD_MS;
    this.ctx.stat(c.pid, 'sales');
    this.ctx.playerEvent(c.pid, { e: 'sold', eur });
    this.sendPlayer(c);
  }

  taskDone(c: Char, i: unknown, now: number, art?: unknown) {
    const task = typeof i === 'number' ? c.tasks[i] : undefined;
    const stop = task && stopsOf(task.id)[task.step];
    if (!task || !stop || c.gully !== null || now - c.taskAt < MIN_TASK_MS) return;
    if (c.fate === 'free') {
      if (stop.npc) {
        if (!this.dealt(c, stop.npc, now)) return;
      } else if (dist(c, STATIONS[stop.at]) > USE_RANGE + 0.5) return;
    } else if (now < c.cellAt || c.role === 'cop') return;
    task.step++;
    c.taskAt = now;
    c.cellAt = now + CELL_TASK_MS;
    const wall = WALLS.findIndex((w) => w === stop.at);
    if (wall >= 0) {
      // anything unknown is a pink banana
      const [motif, color] = Array.isArray(art) ? art : [];
      this.walls[wall] = [
        Number.isInteger(motif) && ARTS[motif] ? motif : 0,
        Number.isInteger(color) && TAG_COLORS[color] ? color : 0,
      ];
      // everybody sees the new graffiti – a cop's, too
      if (c.role === 'cop') this.sendPlay();
    }
    // a cop's errands are ticked off on their phone only
    if (c.role === 'cop' || task.step < stopsOf(task.id).length) return this.sendPlayer(c);
    this.ctx.stat(c.pid, 'errands');
    this.ctx.hostEvent({ e: 'task' });
    this.sendPlay();
    this.checkEnd();
  }

  bust(c: Char, now: number) {
    const o = now >= c.bustAt ? this.target(c) : null;
    if (!o) return;
    o.fate = 'jail';
    o.dx = o.dy = 0;
    o.cellAt = now + CELL_TASK_MS / 2;
    this.slippers.push({ pid: o.pid, x: o.x, y: o.y, at: now });
    c.busts++;
    c.bustAt = now + this.s.bustCd * 1000;
    this.ctx.stat(c.pid, 'busts');
    // only these two hear about it: the TV and the others find out by the slipper
    this.sendPlayer(o);
    this.sendPlayer(c);
    this.ctx.playerEvent(o.pid, { e: 'busted', by: c.pid });
    this.ctx.playerEvent(c.pid, { e: 'bust', pid: o.pid });
    this.checkEnd();
  }

  useGully(c: Char, to: unknown) {
    if (c.role !== 'cop') return;
    if (to === 'in' && c.gully === null) {
      const i = GULLIES.findIndex((g) => dist(c, g) <= GULLY_RANGE);
      if (i < 0) return;
      c.gully = i;
    } else if (to === 'next' && c.gully !== null) c.gully = (c.gully + 1) % GULLIES.length;
    else if (to === 'out' && c.gully !== null) {
      c.gully = null;
      return;
    } else return;
    Object.assign(c, GULLIES[c.gully], { dx: 0, dy: 0 });
  }

  sabotage(c: Char, k: SabKind, now: number) {
    const ms = { dark: DARK_MS, raid: RAID_MS, doves: DOVES_MS };
    if (c.role !== 'cop' || c.gone || this.sab || now < this.sabAt || !Object.hasOwn(ms, k)) return;
    this.sab = { k, endsAt: now + ms[k], fixed: [false, false] };
    this.sabAt = this.sab.endsAt + SAB_CD_MS;
    this.sendPlay();
  }

  fix(c: Char, at: unknown) {
    const s = this.sab;
    const stop = fixStops(s).find((x) => x.at === at);
    if (!s || !stop || dist(c, STATIONS[stop.at]) > USE_RANGE + 0.5) return;
    if (s.k === 'raid') s.fixed[stop.at === 'west' ? 0 : 1] = true;
    if (s.k === 'dark' || s.fixed.every(Boolean)) {
      this.ctx.hostEvent({ e: 'fixed', k: s.k });
      this.sab = null;
      this.sabAt = Date.now() + SAB_CD_MS;
    }
    this.sendPlay();
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" never cuts a round in the streets short
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  onLeave(pid: string) {
    const c = this.byPid.get(pid);
    if (c) c.dx = c.dy = 0;
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

const zivten: GameDef<ZivtenSettings, ZivtenTypes> = {
  id: 'zivten',
  order: 45,
  // every phone shows its own view, the TV adds the map and the rumours
  screen: 'helps',
  beta: true,
  // drugs, sex work, guns: only in 18+ lobbies (and no demo on the public join page)
  adult: true,
  icon: '🚨',
  pausable: false,
  minPlayers: 4,
  maxPlayers: MAX_PLAYERS,
  moderator: {
    talk: 0.5,
    about:
      'Zivtenalarm: Ein Social-Deduction-Spiel im völlig überdrehten Frankfurter Bahnhofsviertel. Die Ganoven erledigen krumme Aufträge (Mehl abwiegen, Geld waschen, Graffiti sprühen, Ware an Börsen-Björn und Techno-Tobi verticken, ohne dass das Ordnungsamt es sieht), unter ihnen sind Zivilbeamte, die heimlich Leute verhaften. Von Verhafteten bleibt nur eine Badelatsche. In Krisensitzungen am Wasserhäuschen wird abgestimmt, wer nach Offenbach verbannt wird. Verrate nie, wer ein Zivilbeamter sein könnte.',
  },
  achievements: [
    { id: 'supercop', icon: '🚨' },
    { id: 'gentrified', icon: '☕' },
    { id: 'cellphone', icon: '📱' },
    { id: 'nose', icon: '🕵️' },
  ],
  stats: ['crookWins', 'copWins', 'errands', 'sales', 'busts', 'nose'],
  bot: zivtenBot,

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      { key: 'rounds', type: 'number', min: 1, max: 6, step: 1, default: 2 },
      { key: 'roundTime', type: 'number', min: 4, max: 15, step: 1, default: 8, unit: 'min' },
      {
        key: 'cops',
        type: 'select',
        default: '0',
        options: ['0', '1', '2', '3', '4'].map((value) => ({
          value,
          label: value === '0' ? t('zivten.copsAuto') : value,
        })),
      },
      { key: 'tasks', type: 'number', min: 3, max: 8, step: 1, default: 5 },
      { key: 'bustCd', type: 'number', min: 10, max: 60, step: 5, default: 25, unit: 's' },
      { key: 'meetTime', type: 'number', min: 30, max: 180, step: 15, default: 75, unit: 's' },
      { key: 'reveal', type: 'bool', default: true },
      { key: 'oma', type: 'bool', default: true },
      { key: 'how', type: 'info', icon: '📱', text: t('zivten.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Zivten(ctx, settings);
  },
};
export default zivten;

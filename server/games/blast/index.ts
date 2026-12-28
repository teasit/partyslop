import { RoundGame, rankScores } from '../base.ts';
import { shuffle } from '../../util.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { Arena, type ArenaEvent } from './arena.ts';
import {
  ARENA_MAX,
  ARENA_NAMES,
  BASIC_KIT,
  COUNTDOWN_MS,
  DEFAULT_ITEMS,
  FULL_EVERY,
  ITEMS,
  LAYOUTS,
  LOADED_KIT,
  MAPS,
  PHONE_EVERY,
  PLACE_PTS,
  SLEEP_MS,
  SUDDEN_MS,
  TICK_MS,
  TWO_FROM,
  type ArenaFx,
  type ArenaInfo,
  type BlastMsg,
  type BlastSettings,
  type BlastTypes,
  type ItemKind,
  type Kit,
  type Layout,
  type MapKind,
  type MapSetting,
  type RoundResult,
  type TeamInfo,
} from '../../../shared/games/blast.ts';
import type { GameDef } from '../../types.ts';
import type { Team } from '../../../shared/protocol.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import { blastBot } from './bot.ts';

const INTRO_MS = 15_000;
/** after the last arena is decided, before the break */
const OVER_MS = 3000;
const BREAK_MS = 9000;
/** an explosion this close (tiles) makes the phone buzz */
const NEAR = 3;
/** round wins for the 'veteran' trophy (the arm skin with the burning bomb) */
const VETERAN_WINS = 10;

/**
 * Bombenstimmung: a grid arena with bombs, crates and power-ups. Up to 8 players per arena; with
 * more (or when the lobby asks for it) two arenas run at the same time, side by side on the TV,
 * with the players moving between them after each round (ladder), shuffled or fixed. The
 * simulation of one arena is arena.ts; this class runs the rounds around it.
 */
class Blast extends RoundGame<BlastTypes, BlastSettings> {
  round = 0;
  /** the players of each arena for the next round */
  groups: string[][] = [];
  arenas: Arena[] = [];
  /** players not in the current round */
  watching: string[] = [];
  goAt = 0;
  endsAt = 0;
  suddenAt = 0;
  /** the simulation: TICK_MS steps while the round is played */
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });
  tickN = 0;
  /** all arenas decided: waiting for the break */
  allOver = false;
  offlineSince = new Map<string, number>();
  results: RoundResult[] = [];
  up: string[] = [];
  down: string[] = [];
  /** went up from B to A at some point (achievement) */
  climbed = new Set<string>();
  kills = new Map<string, number>();
  teamList: Team[] = [];
  finalists: string[] = [];
  /** `mix`: the maps still to come, in the order they are played */
  mapQueue: MapKind[] = [];
  /** the map of the current round */
  map: MapKind = 'classic';

  constructor(ctx: Blast['ctx'], s: BlastSettings) {
    super(ctx, s);
    this.teamList = ctx.teams().filter((t) => t.members.length);
    this.initScores();
    this.groups = this.split(ctx.participants());
  }

  get twoArenas(): boolean {
    return this.groups.length > 1;
  }

  /** the round in which the grand final is played (0: none) */
  get finalRound(): number {
    return this.s.final && this.twoArenas && this.s.rounds >= 2 ? this.s.rounds : 0;
  }

  arenaCount(n: number): number {
    if (n > ARENA_MAX) return 2;
    if (this.s.arenas === 'one') return 1;
    if (this.s.arenas === 'two') return n >= 4 ? 2 : 1;
    return n >= TWO_FROM ? 2 : 1;
  }

  /** The first split: random – with teams, every team spread over both arenas. */
  split(pids: string[]): string[][] {
    const n = this.arenaCount(pids.length);
    if (n === 1) return [shuffle(pids)];
    let order: string[];
    if (this.teamList.length) {
      // round robin over the teams: t0, t1, t2, t0, … – then alternate the arenas
      const lists = this.teamList.map((t) => shuffle(t.members.filter((m) => pids.includes(m))));
      const rest = shuffle(pids.filter((p) => !lists.some((l) => l.includes(p))));
      order = [];
      for (let i = 0; lists.some((l) => i < l.length); i++)
        for (const l of lists) if (i < l.length) order.push(l[i]);
      order.push(...rest);
    } else order = shuffle(pids);
    const g: string[][] = [[], []];
    order.forEach((pid, i) => g[i % 2].push(pid));
    return g;
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const items = this.s.items;
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      rounds: this.s.rounds,
      arenas: this.groups.length,
      items,
      teams: this.teamList.length > 0,
      mix: this.s.mix,
      final: this.finalRound > 0,
      ghosts: this.s.ghosts,
      map: this.s.map,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', ghosts: this.s.ghosts }));
    this.after(INTRO_MS, () => this.startRound());
  }

  /** The map of the next round: the chosen one, or with `mix` every map once before any again. */
  nextMap(): MapKind {
    if (this.s.map !== 'mix') return this.s.map;
    if (!this.mapQueue.length) {
      const q = shuffle([...MAPS]);
      // never the same map twice in a row
      if (q[0] === this.map && q.length > 1) q.push(q.shift()!);
      this.mapQueue = q;
    }
    return this.mapQueue.shift()!;
  }

  layoutFor(arenas: number, players: number): Layout {
    if (arenas > 1) return 'square';
    return players <= 4 ? 'small' : 'wide';
  }

  startRound() {
    this.round++;
    let groups = this.groups
      .map((g) => g.filter((pid) => this.ctx.participants().includes(pid)))
      .filter((g) => g.length);
    if (this.round === this.finalRound) {
      // the grand final: the best 4 of each arena
      const best = (g: string[]) =>
        rankScores(g.map((pid) => ({ pid, score: this.scores.get(pid) || 0 })))
          .slice(0, 4)
          .map((r) => r.pid);
      this.finalists = groups.flatMap(best);
      groups = [this.finalists];
    }
    const inRound = new Set(groups.flat());
    this.watching = this.ctx.participants().filter((pid) => !inRound.has(pid));
    const now = Date.now();
    this.goAt = now + COUNTDOWN_MS;
    this.endsAt = this.goAt + this.s.roundTime * 1000;
    this.suddenAt = this.endsAt - SUDDEN_MS;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.map = this.nextMap();
    this.arenas = groups.map((pids, id) => {
      const layout = this.layoutFor(groups.length, pids.length);
      // teams only count in an arena with at least two of them
      const teamsHere = new Set(pids.map((p) => this.ctx.teamOf(p)).filter((t) => t !== null));
      return new Arena({
        id,
        layout,
        map: this.map,
        seed: seed + id * 7919,
        pids: shuffle(pids),
        kit: {
          ...(this.s.startKit === 'loaded' ? LOADED_KIT : BASIC_KIT),
          // for beginners: everybody starts with a bubble, it survives one hit
          bubble: this.s.startBubble === true,
        },
        items: this.s.items,
        ghosts: this.s.ghosts,
        endsAt: this.endsAt,
        suddenAt: this.suddenAt,
        teamOf: teamsHere.size > 1 ? (p) => this.ctx.teamOf(p) : undefined,
      });
    });
    this.allOver = false;
    this.offlineSince.clear();
    this.phase = 'play';
    this.broadcast();
    this.loop.start(now);
    const names = groups.map((g) => g.map((p) => this.pname(p)));
    this.ctx.moderate({
      kind: 'round',
      weight: 0.3,
      stale: () => Date.now() > this.goAt + 2000,
      what:
        this.round === this.finalRound
          ? 'Das große Finale beginnt: die besten Bomber aus beiden Arenen in einer Arena.'
          : `Runde ${this.round} von ${this.s.rounds} beginnt${names.length > 1 ? ' in zwei Arenen gleichzeitig' : ''}.`,
      facts: { arenen: names },
    });
  }

  step(dt: number, now: number) {
    let changed = false;
    if (now >= this.goAt) {
      for (const a of this.arenas) {
        const ev = a.step(dt, now);
        this.sleepers(a, now, ev);
        if (ev.length) changed = this.handle(a, ev) || changed;
      }
    }
    this.tickN++;
    const full = this.tickN % FULL_EVERY === 0;
    this.ctx.hostEvent({ e: 'tick', t: this.arenas.map((a) => a.tick(now, false, full)) });
    if (this.tickN % PHONE_EVERY === 0) {
      for (const a of this.arenas) {
        const t = a.tick(now, true, full || this.tickN % (FULL_EVERY * PHONE_EVERY) === 0);
        this.ctx.playerEvent(a.order, { e: 'tick', ...t });
      }
    }
    if (changed) this.broadcast();
    if (!this.allOver && this.arenas.length && this.arenas.every((a) => a.over)) {
      this.allOver = true;
      this.after(OVER_MS, () => this.endRound());
    }
  }

  /** Players whose phone is gone too long fall asleep (out). */
  sleepers(a: Arena, now: number, ev: ArenaEvent[]) {
    for (const p of a.players) {
      if (!p.alive) continue;
      if (this.ctx.isOnline(p.pid)) {
        this.offlineSince.delete(p.pid);
        continue;
      }
      a.release(p.pid);
      const since = this.offlineSince.get(p.pid) ?? now;
      this.offlineSince.set(p.pid, since);
      if (now - since >= SLEEP_MS) a.sleep(p.pid, ev);
    }
  }

  /** Something to see in an arena: to the TV and to the phones playing in it. */
  show(a: Arena, fx: ArenaFx) {
    this.ctx.hostEvent(fx);
    this.ctx.playerEvent(a.order, { e: 'arena', fx });
  }

  /** Arena events → TV, phones, achievements. Returns whether the views need an update. */
  handle(a: Arena, events: ArenaEvent[]): boolean {
    let changed = false;
    for (const ev of events) {
      switch (ev.e) {
        case 'boom':
          this.show(a, {
            e: 'boom',
            a: a.id,
            x: ev.x,
            y: ev.y,
            n: ev.n,
            ...(ev.nuke ? { nuke: true, range: ev.range } : {}),
          });
          for (const p of a.players)
            if (
              p.alive &&
              Math.abs(p.x - ev.x) + Math.abs(p.y - ev.y) <= NEAR + (ev.nuke ? ev.range : 0)
            )
              this.ctx.playerEvent(p.pid, { e: 'near' });
          break;
        case 'out':
          this.show(a, { e: 'out', a: a.id, pid: ev.pid, by: ev.by, how: ev.how });
          this.ctx.playerEvent(ev.pid, { e: 'out', by: ev.by, how: ev.how });
          if (ev.by) {
            this.ctx.playerEvent(ev.by, { e: 'kill', pid: ev.pid });
            this.ctx.stat(ev.by, 'kills');
          }
          changed = true;
          break;
        case 'pickup':
          this.show(a, {
            e: 'pickup',
            a: a.id,
            pid: ev.pid,
            kind: ev.kind,
            x: ev.x,
            y: ev.y,
            curse: ev.curse,
          });
          this.ctx.playerEvent(ev.pid, { e: 'pickup', kind: ev.kind, curse: ev.curse });
          break;
        case 'pop':
          this.show(a, { e: 'pop', a: a.id, pid: ev.pid });
          this.ctx.playerEvent(ev.pid, { e: 'pop' });
          break;
        case 'gift':
          this.show(a, { e: 'gift', a: a.id, pid: ev.pid, x: ev.x, y: ev.y });
          changed = true;
          break;
        case 'chain':
          this.show(a, { e: 'chain', a: a.id, pid: ev.pid, n: ev.n });
          if (ev.n >= 4) this.ctx.unlock(ev.pid, 'chain');
          if (ev.n >= 4)
            this.ctx.moderate({
              kind: 'chain',
              weight: 0.35,
              what: `Kettenreaktion: ${ev.n} Bomben auf einmal!`,
              facts: { name: this.pname(ev.pid), bomben: ev.n },
              stale: () => this.phase !== 'play',
            });
          break;
        case 'warp':
          this.show(a, { e: 'warp', a: a.id, pid: ev.pid, from: ev.from, to: ev.to });
          break;
        case 'sudden':
          this.show(a, { e: 'sudden', a: a.id });
          break;
        case 'over':
          this.show(a, { e: 'over', a: a.id, winners: ev.winners });
          changed = true;
          break;
        case 'kit':
          changed = true;
          break;
      }
    }
    return changed;
  }

  endRound() {
    this.loop.stop();
    this.phase = 'break';
    const two = this.arenas.length > 1;
    const final = this.round === this.finalRound;
    this.results = [];
    for (const a of this.arenas) {
      const placed = a.players.length;
      for (const p of a.players) {
        const place = a.places.get(p.pid) ?? placed;
        let pts = place <= PLACE_PTS.length && placed > 1 ? PLACE_PTS[place - 1] : 0;
        if (two && a.id === 0 && place <= 4 && placed > 1) pts += 1;
        pts += p.kills;
        if (final) pts *= 2;
        this.addScore(p.pid, pts);
        this.kills.set(p.pid, (this.kills.get(p.pid) || 0) + p.kills);
        this.results.push({ pid: p.pid, arena: a.id, place, pts, kills: p.kills });
        this.ctx.stat(p.pid, 'crates', p.crates);
        if (p.crates >= 25) this.ctx.unlock(p.pid, 'demolition');
        if (place === 1 && placed > 1) {
          this.ctx.stat(p.pid, 'wins');
          if (this.ctx.getStat(p.pid, 'wins') >= VETERAN_WINS) this.ctx.unlock(p.pid, 'veteran');
          if (p.kills === 0 && placed >= 3 && p.alive) this.ctx.unlock(p.pid, 'pacifist');
          if (p.popped && p.alive) this.ctx.unlock(p.pid, 'bubble_win');
          if (two && a.id === 0 && this.climbed.has(p.pid)) this.ctx.unlock(p.pid, 'climber');
        }
      }
    }
    // the next split
    this.up = [];
    this.down = [];
    if (!final && two) this.groups = this.nextGroups();
    const next: 'round' | 'final' | 'end' =
      this.round >= this.s.rounds ? 'end' : this.round + 1 === this.finalRound ? 'final' : 'round';
    if (next === 'final') {
      const best = (g: string[]) =>
        rankScores(g.map((pid) => ({ pid, score: this.scores.get(pid) || 0 })))
          .slice(0, 4)
          .map((r) => r.pid);
      this.finalists = this.groups.flatMap(best);
    }
    this.broadcastBreak(next);
    const st = this.standings();
    if (st.length >= 2) {
      this.ctx.moderate({
        kind: 'standings',
        weight: 0.3,
        stale: () => this.phase !== 'break',
        what: `Zwischenstand nach Runde ${this.round} von ${this.s.rounds}. Nur kurz: eine Auffälligkeit.`,
        facts: {
          stand: st
            .slice(0, 6)
            .map((r) => ({ platz: r.rank, name: this.pname(r.pid), punkte: r.score })),
        },
      });
    }
    this.after(BREAK_MS, () => (next === 'end' ? this.finishGame() : this.startRound()));
  }

  /** Who plays where in the next round (two arenas). */
  nextGroups(): string[][] {
    const [A, B] = this.arenas;
    if (this.s.mix === 'fixed') return [A.order, B.order];
    if (this.s.mix === 'shuffle' || this.teamList.length)
      return this.split([...A.order, ...B.order]);
    // ladder: the best of B go up, the last of A go down
    const byPlace = (a: Arena) =>
      [...a.order].sort(
        (x, y) =>
          (a.places.get(x) ?? 99) - (a.places.get(y) ?? 99) ||
          a.byPid.get(y)!.kills - a.byPid.get(x)!.kills,
      );
    const sa = byPlace(A),
      sb = byPlace(B);
    const n = Math.min(2, sa.length - 1, sb.length - 1);
    if (n <= 0) return [A.order, B.order];
    this.down = sa.slice(sa.length - n);
    this.up = sb.slice(0, n);
    for (const pid of this.up) this.climbed.add(pid);
    return [
      [...sa.slice(0, sa.length - n), ...this.up],
      [...this.down, ...sb.slice(n)],
    ];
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

  totals(): Record<string, number> {
    return Object.fromEntries([...this.scores]);
  }

  finishGame() {
    this.phase = 'done';
    const teams = this.teamInfo();
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('blast.label', { n: score }),
      })),
      teams.length ? { teams: teams.map((t) => ({ id: t.id, score: t.score })) } : undefined,
    );
  }

  // ------------------------------------------------------------------ views

  arenaInfo(a: Arena): ArenaInfo {
    const { w, h } = LAYOUTS[a.layout];
    return {
      id: a.id,
      name: ARENA_NAMES[a.id] ?? String(a.id + 1),
      layout: a.layout,
      map: a.map,
      w,
      h,
      tiles: a.encoded(),
      feats: a.encodedFeats(),
      order: a.order,
      places: a.livePlaces(),
      over: a.over,
      winners: a.winners,
      suddenOn: a.suddenOn,
    };
  }

  broadcast() {
    if (this.phase !== 'play') return;
    const key = `r${this.round}`;
    const final = this.round === this.finalRound;
    this.ctx.host({
      screen: 'play',
      key,
      round: this.round,
      rounds: this.s.rounds,
      final,
      arenas: this.arenas.map((a) => this.arenaInfo(a)),
      goAt: this.goAt,
      endsAt: this.endsAt,
      suddenAt: this.suddenAt,
      scores: this.totals(),
      teams: this.teamInfo(),
      watching: this.watching,
    });
    const teams = this.teamInfo();
    this.ctx.allPlayers((pid) => {
      const a = this.arenas.find((x) => x.byPid.has(pid));
      if (!a)
        return {
          screen: 'watch',
          key: `w${this.round}`,
          round: this.round,
          rounds: this.s.rounds,
          reason: final ? 'final' : 'late',
        };
      const p = a.byPid.get(pid)!;
      const t = p.team !== null ? teams.find((x) => x.id === p.team) : undefined;
      const { w, h } = LAYOUTS[a.layout];
      return {
        screen: 'play',
        key,
        me: pid,
        arena: a.id,
        arenaName: ARENA_NAMES[a.id] ?? '',
        arenas: this.arenas.length,
        round: this.round,
        rounds: this.s.rounds,
        final,
        layout: a.layout,
        map: a.map,
        w,
        h,
        tiles: a.encoded(),
        feats: a.encodedFeats(),
        order: a.order,
        goAt: this.goAt,
        endsAt: this.endsAt,
        suddenAt: this.suddenAt,
        alive: p.alive,
        ghost: p.ghost,
        gift: p.gift,
        kit: { ...p.kit },
        curse: p.curse,
        curseUntil: p.curseUntil,
        team: t ? { id: t.id, name: t.name, color: t.color } : null,
        over: a.over,
        place: a.over || !p.alive ? (a.livePlaces()[pid] ?? null) : null,
        by: p.by,
      };
    });
  }

  broadcastBreak(next: 'round' | 'final' | 'end') {
    const totals = this.totals();
    const standings = this.standings();
    const ranks = new Map(standings.map((r) => [r.pid, r.rank]));
    const top = standings.slice(0, 8);
    this.ctx.host({
      screen: 'break',
      key: `b${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      endsAt: Date.now() + BREAK_MS,
      results: this.results,
      totals,
      up: this.up,
      down: this.down,
      next,
      finalists: next === 'final' ? this.finalists : [],
      teams: this.teamInfo(),
      arenas: this.arenas.length,
    });
    this.ctx.allPlayers((pid) => {
      const r = this.results.find((x) => x.pid === pid);
      return {
        screen: 'break',
        key: `b${this.round}`,
        place: r?.place ?? null,
        pts: r?.pts ?? 0,
        total: totals[pid] || 0,
        rank: ranks.get(pid) ?? 0,
        move: this.up.includes(pid) ? 'up' : this.down.includes(pid) ? 'down' : null,
        next,
        finalist: this.finalists.includes(pid),
        top,
      };
    });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: BlastMsg) {
    if (!msg || typeof msg !== 'object' || msg.a !== 'pad') return;
    const pad = cleanPad(msg);
    if (!pad || this.phase !== 'play' || Date.now() < this.goAt) return;
    const at = this.ctx.actedAt(pid);
    for (const a of this.arenas) if (a.byPid.has(pid)) a.pad(pid, pad.x, pad.y, pad.b, at);
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro and the break – never a running round
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  onLeave(pid: string) {
    for (const a of this.arenas) a.release(pid);
  }

  override onReconnect() {
    if (this.phase === 'play') this.broadcast();
  }

  override onResume() {
    super.onResume();
    this.broadcast();
  }

  timed() {
    return this.arenas;
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

/** A start kit as icons: 💣 per bomb, 🔥 per range step, then ⚡ / 👢 / … for what else it has. */
function kitIcons(kit: Kit, icons: Record<ItemKind, string>): string {
  return (
    icons.bomb.repeat(kit.bombs) +
    icons.range.repeat(kit.range) +
    icons.speed.repeat(kit.speed) +
    (['boots', 'fuse', 'pierce', 'bubble', 'nuke'] as const)
      .filter((k) => kit[k])
      .map((k) => icons[k])
      .join('')
  );
}

const blast: GameDef<BlastSettings, BlastTypes> = {
  id: 'blast',
  bot: blastBot,
  order: 190,
  public: true,
  demo: {
    rounds: 2,
    roundTime: 90,
    arenas: 'auto',
    mix: 'ladder',
    final: false,
    items: ['bomb', 'range', 'speed', 'boots', 'fuse', 'pierce', 'bubble', 'mystery', 'nuke'],
    startKit: 'loaded',
    startBubble: false,
    ghosts: true,
    map: 'mix',
  },
  moderator: {
    talk: 0.3,
    about:
      'Bombenstimmung: Alle laufen gleichzeitig durch ein Labyrinth aus Kisten, legen Bomben, sprengen Kisten und einander und sammeln Extras. Wer zuletzt steht, gewinnt die Runde. Ab neun Spielern laufen zwei Arenen gleichzeitig nebeneinander, die Besten steigen von Arena B in Arena A auf.',
  },
  icon: '💣',
  // emotes appear over the heads in the arena: one every 5 s per player
  emoteCooldown: 5000,
  minPlayers: 1,
  maxPlayers: ARENA_MAX * 2,
  minutes: 12,
  difficulty: 1,
  // the phones can show the arena themselves (client/games/blast/phoneview.tsx)
  screen: 'helps',
  party: { rounds: 3 },
  teams: { min: 2, max: 4, minPerTeam: 1, optional: true },
  achievements: [
    { id: 'chain', icon: '⛓️' },
    { id: 'demolition', icon: '🧱' },
    { id: 'pacifist', icon: '🕊️' },
    { id: 'climber', icon: '🪜' },
    { id: 'bubble_win', icon: '🫧', secret: true },
    // 10 rounds won: unlocks the arm skin "arms-fusebomb" (shared/items-fun.ts)
    { id: 'veteran', icon: '💣' },
  ],
  stats: ['wins', 'kills', 'crates'],

  settingsSchema({ i18n }) {
    const t = i18n.t;
    const icons: Record<ItemKind, string> = {
      bomb: '💣',
      range: '🔥',
      speed: '⚡',
      boots: '👢',
      fuse: '📟',
      pierce: '🗡️',
      bubble: '🫧',
      mystery: '❓',
      nuke: '☢️',
    };
    return [
      { key: 'rounds', type: 'number', min: 1, max: 10, step: 1, default: 5 },
      { key: 'roundTime', type: 'number', min: 90, max: 300, step: 15, default: 150, unit: 's' },
      {
        key: 'arenas',
        type: 'select',
        default: 'auto',
        options: (['auto', 'one', 'two'] as const).map((v) => ({
          value: v,
          label: t(`blast.arenas.${v}`),
          desc: t(`blast.arenas.${v}Desc`),
        })),
      },
      {
        key: 'mix',
        type: 'select',
        default: 'ladder',
        options: (['ladder', 'shuffle', 'fixed'] as const).map((v) => ({
          value: v,
          label: t(`blast.mix.${v}`),
          desc: t(`blast.mix.${v}Desc`),
        })),
      },
      { key: 'final', type: 'bool', default: true },
      {
        key: 'items',
        type: 'multi',
        default: [...DEFAULT_ITEMS],
        options: ITEMS.map((k) => ({
          value: k,
          label: t(`blast.item.${k}`),
          icon: icons[k],
          desc: t(`blast.itemDesc.${k}`),
        })),
      },
      {
        key: 'startKit',
        type: 'select',
        default: 'basic',
        // the kit as its items: one icon per bomb and per range step (the label is the tooltip)
        iconOnly: true,
        options: (['basic', 'loaded'] as const).map((v) => ({
          value: v,
          label: t(`blast.kit.${v}`),
          icon: kitIcons(v === 'loaded' ? LOADED_KIT : BASIC_KIT, icons),
        })),
      },
      { key: 'startBubble', type: 'bool', default: false },
      { key: 'ghosts', type: 'bool', default: true },
      {
        key: 'map',
        type: 'select',
        default: 'classic',
        options: ([...MAPS, 'mix'] as const).map((v) => ({
          value: v,
          label: t(`blast.map.${v}`),
          desc: t(`blast.map.${v}Desc`),
        })),
      },
      { key: 'how', type: 'info', icon: '📱', text: t('blast.settings.how') },
    ];
  },

  create(ctx, settings) {
    const s: BlastSettings = {
      ...settings,
      items: (settings.items || []).filter((k) => (ITEMS as readonly string[]).includes(k)),
      map: ([...MAPS, 'mix'] as string[]).includes(settings.map)
        ? (settings.map as MapSetting)
        : 'classic',
    };
    return new Blast(ctx, s);
  },
};
export default blast;

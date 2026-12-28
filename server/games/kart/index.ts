import { BLAST_MS, STRIKE_MS, type Strike } from '../../../shared/games/kart/orbital.ts';
import { RoundGame, rankScores } from '../base.ts';
import { kartBot } from './bot.ts';
import {
  BOX_AGAIN_MS,
  BOX_RESPAWN_MS,
  cleanCar,
  COUNTDOWN_MS,
  FLY_MS,
  EMOTE_CD,
  FINISH_GRACE_MS,
  FINISH_SHOW_MS,
  ITEM_ICON,
  ITEMS,
  Laps,
  MAX_PLAYERS,
  OIL_LIFE,
  PLACE_PTS,
  ROCKET_FASTER,
  ROCKET_LIFE,
  ROCKET_LOAD_MS,
  ROCKET_V,
  TICK_MS,
  pickTarget,
  rollItem,
  spendItem,
  takeItem,
  SHOCK_R,
  SHOCK_REPORT_MS,
  type Car,
  type RollFor,
  type Hazard,
  type Item,
  type KartMsg,
  type KartRow,
  type KartSettings,
  type KartTypes,
  type RaceResult,
  type RaceTeam,
  type Standing,
} from '../../../shared/games/kart.ts';
import { JET_S, JET_V } from '../../../shared/games/kart/jet.ts';
import { cleanRow } from '../../../shared/games/kart/remote.ts';
import { mixGrid, teamPlacePts, teamRace } from '../../../shared/games/kart/teams.ts';
import { getTrack, TRACK_IDS } from '../../../shared/games/kart/tracks.ts';
import type { Track } from '../../../shared/games/kart/track.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 12_000;
const RESULTS_MS = 12_000;
/** the garage closes at the latest after this long … */
const GARAGE_MS = 30_000;
/** … or this long after the last player is ready */
const READY_MS = 700;
/** the fastest a kart can go (m/s) without the afterburner: the fast class, flawless, boosting downhill
 * – faster rows are not believed */
const MAX_V = 52;
/** the afterburner may last this much longer than it does (ms): clocks, late rows */
const JET_SLACK_MS = 400;
/** a race ends at the latest after this many seconds per lap */
const LAP_CAP_S = 150;
/** a phone that asks for the same box again may be this much early (ms): rows take unequally long */
const BOX_SLACK_MS = 500;
/** achievements */
const SNIPER_HITS = 3;

interface Racer {
  pid: string;
  laps: Laps;
  row: KartRow | null;
  /** server ms since the start of the last row (its own stamp) */
  rowT: number;
  /** s of the last believed row */
  s: number;
  lapStart: number;
  best: number | null;
  /** ms from the start, when home */
  time: number | null;
  place: number | null;
  item: Item | null;
  uses: number;
  /** the item after that one, and how often the button was pressed */
  next: Item | null;
  used: number;
  /** the afterburner is on until (server ms since the start) */
  jetUntil: number;
  /** its last shockwave (server ms since the start), and whom it got already */
  waveAt: number;
  waveGot: Set<string>;
  /** box id → when it took that box last (server ms since the start) */
  boxAt: Map<number, number>;
  hits: number;
  grid: number;
  /** led at every standings check so far */
  ledAll: boolean;
}

/** the target's phone may say this late (ms) how an orbital strike went */
const ZAP_REPORT_MS = 2000;

/**
 * Kart: kart races on the phones. The server is the referee – it counts laps from the rows the
 * phones send (checkpoints in order), keeps the places, decides what is in an item box and who
 * got it first, launches rockets and drops oil, and passes everything on 20 times a second. It
 * does no physics: every phone drives its own kart (see shared/games/kart.ts for why).
 */
class KartGame extends RoundGame<KartTypes, KartSettings> {
  race = 0;
  track: Track = getTrack(TRACK_IDS[0]);
  trackId = TRACK_IDS[0];
  goAt = 0;
  order: string[] = [];
  racers = new Map<string, Racer>();
  boxes: Record<number, number> = {};
  hazards: Hazard[] = [];
  /** the orbital strike that is on, until its target has said how it went */
  strike: Strike | null = null;
  nextId = 1;
  firstHomeAt = 0;
  /** passes the karts on (every TICK_MS while the race runs) */
  override loop = new RealtimeLoop(this.ctx, TICK_MS, () => this.tick(), {
    while: () => this.phase === 'race',
  });
  tickN = 0;
  results: RaceResult[] = [];
  lastTracks: string[] = [];
  /** a team race: the teams with the ones in this race (everybody for themselves: empty) */
  teams: RaceTeam[] = [];
  teamScores = new Map<number, number>();
  /** how everybody set up their kart, and who is done in the garage */
  cars = new Map<string, Car>();
  ready = new Set<string>();
  /** who has seen enough of the flight over the track */
  skips = new Set<string>();
  garageUntil = 0;

  constructor(ctx: KartGame['ctx'], s: KartSettings) {
    super(ctx, s);
    this.initScores();
    // at least two teams with somebody in them, or everybody drives for themselves
    const teams = ctx.teams().filter((tm) => tm.members.length);
    if (teams.length < 2) return;
    this.teams = teams;
    for (const tm of teams) this.teamScores.set(tm.id, 0);
  }

  /** The teams as they are now (somebody may have joined or left), empty: no team race. */
  liveTeams() {
    return this.ctx.teams().filter((tm) => this.teamScores.has(tm.id));
  }

  get wild() {
    return this.s.chaos === 'wild';
  }

  teamOf(pid: string): RaceTeam | null {
    return this.teams.find((tm) => tm.members.includes(pid)) ?? null;
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const kinds = this.s.items ? this.s.kinds : [];
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      races: this.s.races,
      laps: this.s.laps,
      kinds,
      teams: this.teams,
    });
    this.ctx.allPlayers((pid) => ({
      screen: 'intro',
      key: 'intro',
      kinds,
      team: this.teamOf(pid),
    }));
    this.after(INTRO_MS, () => this.garage());
  }

  carOf(pid: string): Car {
    return cleanCar(this.cars.get(pid), this.s.classes);
  }

  /** Who drives the fast class. */
  fast(pids: string[]): string[] {
    return pids.filter((pid) => this.carOf(pid).cls === 'fast');
  }

  /** Before every race: everybody sets up their kart, until all are ready. */
  garage() {
    this.race++;
    this.trackId = this.pickTrack();
    this.lastTracks.push(this.trackId);
    this.phase = 'garage';
    this.ready.clear();
    this.garageUntil = Date.now() + GARAGE_MS;
    this.after(GARAGE_MS, () => this.startRace());
    this.waitFor(
      (pid) => this.ready.has(pid),
      READY_MS,
      () => this.startRace(),
    );
    this.sendGarage();
  }

  sendGarage() {
    const order = this.ctx.participants().slice(0, MAX_PLAYERS);
    const base = {
      screen: 'garage' as const,
      key: `garage${this.race}`,
      race: this.race,
      races: this.s.races,
      track: this.trackId,
      laps: this.s.laps,
      endsAt: this.garageUntil,
      classes: this.s.classes,
      order,
      ready: order.filter((pid) => this.ready.has(pid)),
      teams: this.liveTeams(),
    };
    this.ctx.host({ ...base, fast: this.fast(order) });
    this.ctx.allPlayers((pid) => ({ ...base, me: pid, car: this.carOf(pid) }));
  }

  onGarage(pid: string, msg: KartMsg) {
    if (msg.a === 'car') this.cars.set(pid, cleanCar(msg.car, this.s.classes));
    else if (msg.a !== 'ready') return;
    else if (msg.on === true) this.ready.add(pid);
    else this.ready.delete(pid);
    this.sendGarage();
  }

  pickTrack(): string {
    if (TRACK_IDS.includes(this.s.track)) return this.s.track;
    // random: not the same one twice in a row
    const fresh = TRACK_IDS.filter((id) => id !== this.lastTracks.at(-1));
    return fresh[Math.floor(Math.random() * fresh.length)];
  }

  startRace() {
    this.track = getTrack(this.trackId);
    const pids = this.ctx.participants().slice(0, MAX_PLAYERS);
    // first race random; then the leaders start at the back
    if (this.race === 1) pids.sort(() => Math.random() - 0.5);
    else pids.sort((a, b) => (this.scores.get(a) || 0) - (this.scores.get(b) || 0));
    this.teams = this.liveTeams().map((tm) => ({
      ...tm,
      members: tm.members.filter((pid) => pids.includes(pid)),
    }));
    this.order = this.teams.length ? mixGrid(pids, this.teams) : pids;
    this.racers.clear();
    this.order.forEach((pid, i) =>
      this.racers.set(pid, {
        pid,
        laps: new Laps(this.track.L),
        row: null,
        rowT: -Infinity,
        s: this.track.grid(i).s,
        lapStart: 0,
        best: null,
        time: null,
        place: null,
        item: null,
        uses: 0,
        next: null,
        used: 0,
        jetUntil: -Infinity,
        waveAt: -Infinity,
        waveGot: new Set(),
        boxAt: new Map(),
        hits: 0,
        grid: i,
        ledAll: true,
      }),
    );
    this.boxes = {};
    this.hazards = [];
    this.strike = null;
    this.firstHomeAt = 0;
    this.skips.clear();
    this.goAt = Date.now() + FLY_MS + COUNTDOWN_MS;
    this.tickN = 0;
    this.phase = 'race';
    this.broadcast();
    this.loop.start();
    this.ctx.moderate({
      kind: 'race',
      weight: 0.3,
      stale: () => Date.now() > this.goAt,
      what: `Rennen ${this.race} von ${this.s.races} auf der Strecke "${this.ctx.t(`kart.track.${this.trackId}`)}": ${pids.length} Karts in der Startaufstellung, ${this.s.laps} Runden.`,
    });
  }

  /** ms since the start signal (it stands still in the countdown after a pause) */
  now() {
    return Math.max(Date.now(), this.ctx.heldUntil()) - this.goAt;
  }

  /** The flight over the track before the countdown. */
  get flying() {
    return this.phase === 'race' && this.now() < -COUNTDOWN_MS;
  }

  /** More than half of the people who are here (the bots don't mind). */
  skipsNeeded() {
    const people = this.order.filter((pid) => this.ctx.isOnline(pid) && !this.ctx.isBot(pid));
    return Math.floor(people.length / 2) + 1;
  }

  onSkip(pid: string) {
    if (!this.flying || this.skips.has(pid)) return;
    this.skips.add(pid);
    if (!this.checkSkips()) this.broadcast();
  }

  /** Enough have skipped the flight (also because somebody has left). */
  checkSkips() {
    if (!this.skips.size || !this.flying) return false;
    const here = [...this.skips].filter((pid) => this.ctx.isOnline(pid));
    if (here.length < this.skipsNeeded()) return false;
    this.land();
    return true;
  }

  /** The flight is over: the countdown. */
  land() {
    this.goAt = Date.now() + COUNTDOWN_MS;
    this.broadcast();
  }

  tick() {
    this.checkSkips();
    const t = this.now();
    this.tickN++;
    this.hazards = this.hazards.filter((h) => t - h.t0 <= h.life);
    if (this.strike && t > this.strike.t0 + STRIKE_MS + ZAP_REPORT_MS) this.strike = null;
    const k = this.order.map((pid) => this.racers.get(pid)?.row ?? null);
    const tick: { e: 'tick'; t: number; k: (KartRow | null)[]; st?: Standing[] } = {
      e: 'tick',
      t,
      k,
    };
    if (this.tickN % 5 === 0) {
      const places = this.places();
      tick.st = this.order.map((pid) => {
        const r = this.racers.get(pid)!;
        return [Math.max(0, r.laps.lap), places.get(pid) ?? 0, r.time != null ? 1 : 0];
      });
      if (t > 5000)
        for (const [pid, place] of places)
          if (place !== 1) {
            const r = this.racers.get(pid);
            if (r) r.ledAll = false;
          }
    }
    this.ctx.hostEvent(tick);
    this.ctx.broadcastEvent(tick);
    this.checkEnd();
  }

  /** metres since the start line */
  driven(r: Racer) {
    return r.laps.dist(this.track.progress(r.s));
  }

  /** The time of a kart, or the one it would have needed at its pace (null: it hardly moved). */
  timeOf(r: Racer): number | null {
    if (r.time != null) return r.time;
    const all = this.track.L * this.s.laps;
    const done = this.driven(r);
    return done > all * 0.05 ? (this.now() * all) / Math.min(done, all) : null;
  }

  /** The places right now: home first (by time), then by the distance driven. */
  places(): Map<string, number> {
    const list = [...this.racers.values()].sort((a, b) => {
      if (a.place != null || b.place != null) return (a.place ?? Infinity) - (b.place ?? Infinity);
      return this.driven(b) - this.driven(a);
    });
    return new Map(list.map((r, i) => [r.pid, i + 1]));
  }

  checkEnd() {
    const now = Date.now();
    const racing = [...this.racers.values()].filter(
      (r) => r.time == null && this.ctx.isOnline(r.pid),
    );
    // (the last one home is seen for a moment: crying, like the first one cheers)
    const lastHome = Math.max(...[...this.racers.values()].map((r) => r.time ?? -Infinity));
    const allHome = racing.length === 0 && this.now() >= lastHome + FINISH_SHOW_MS;
    const grace = this.firstHomeAt && now > this.firstHomeAt + FINISH_GRACE_MS;
    const cap = now > this.goAt + this.s.laps * LAP_CAP_S * 1000;
    if (allHome || grace || cap) this.endRace();
  }

  endRace() {
    if (this.phase !== 'race') return;
    this.loop.stop();
    this.phase = 'results';
    const places = this.places();
    const list = [...this.racers.values()].sort(
      (a, b) => (places.get(a.pid) ?? 99) - (places.get(b.pid) ?? 99),
    );
    const n = list.length;
    this.results = list.map((r, i) => ({
      pid: r.pid,
      place: i + 1,
      time: r.time,
      best: r.best,
      pts: this.teams.length ? teamPlacePts(i + 1, n) : n > 1 ? (PLACE_PTS[i] ?? 0) : 0,
    }));
    const teams = teamRace(
      list.map((r, i) => ({ pid: r.pid, place: i + 1, time: this.timeOf(r) })),
      this.teams,
    ).map((tm) => {
      const total = (this.teamScores.get(tm.id) || 0) + tm.pts;
      this.teamScores.set(tm.id, total);
      return { ...tm, total };
    });
    for (const res of this.results) {
      this.addScore(res.pid, res.pts);
      this.ctx.stat(res.pid, 'races');
      const r = this.racers.get(res.pid)!;
      if (res.place === 1 && n > 1) {
        this.ctx.stat(res.pid, 'wins');
        if (n >= 3 && r.ledAll) this.ctx.unlock(res.pid, 'flag_to_flag');
        if (n >= 4 && r.grid === n - 1) this.ctx.unlock(res.pid, 'comeback');
      }
    }
    const next = this.race >= this.s.races ? 'end' : 'race';
    const totals = Object.fromEntries([...this.scores]);
    const ranks = new Map(this.standings().map((r) => [r.pid, r.rank]));
    const key = `res${this.race}`;
    this.ctx.host({
      screen: 'results',
      key,
      race: this.race,
      races: this.s.races,
      track: this.trackId,
      results: this.results,
      totals,
      teams,
      endsAt: Date.now() + RESULTS_MS,
      next,
    });
    this.ctx.allPlayers((pid) => {
      const res = this.results.find((x) => x.pid === pid);
      const team = teams.find((tm) => tm.members.includes(pid)) ?? null;
      return {
        screen: 'results',
        key,
        place: res?.place ?? null,
        time: res?.time ?? null,
        pts: res?.pts ?? 0,
        total: team ? team.total : totals[pid] || 0,
        rank: team ? 1 + teams.filter((x) => x.total > team.total).length : (ranks.get(pid) ?? 0),
        team,
        next,
      };
    });
    const win = this.results[0];
    if (win && n > 1)
      this.ctx.moderate({
        kind: 'race_end',
        weight: 0.45,
        stale: () => this.phase !== 'results',
        what: `Rennen ${this.race} ist vorbei.`,
        facts: {
          sieger: this.pname(win.pid),
          zeit: win.time != null ? `${(win.time / 1000).toFixed(1)} s` : null,
          zweiter: this.pname(this.results[1]?.pid),
          ...(teams.length
            ? { teams: teams.map((tm) => `${tm.name}: +${tm.pts}, gesamt ${tm.total}`).join('; ') }
            : {}),
        },
      });
    if (!teams.length) this.modStandings(this.race, this.s.races);
    this.after(RESULTS_MS, () => (next === 'end' ? this.finishGame() : this.garage()));
  }

  finishGame() {
    this.phase = 'done';
    const teams = this.liveTeams().map((tm) => ({
      ...tm,
      score: this.teamScores.get(tm.id) || 0,
    }));
    if (teams.length) {
      const ranking = teams.flatMap((tm) =>
        tm.members.map((id) => ({
          id,
          score: tm.score,
          label: this.ctx.t('kart.teamLabel', { team: tm.name, n: tm.score }),
        })),
      );
      return this.ctx.finish(ranking, { teams: teams.map(({ id, score }) => ({ id, score })) });
    }
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('kart.label', { n: score }),
      })),
    );
  }

  // ------------------------------------------------------------------ views

  base(key: string) {
    return {
      key,
      race: this.race,
      races: this.s.races,
      track: this.trackId,
      laps: this.s.laps,
      goAt: this.goAt,
      at: this.now(),
      order: this.order,
      teams: this.teams,
      fast: this.fast(this.order),
      items: this.s.items,
      boxes: { ...this.boxes },
      hazards: this.hazards,
      strike: this.strike,
      skips: [...this.skips],
      skipsNeeded: this.skipsNeeded(),
    };
  }

  broadcast() {
    if (this.phase !== 'race') return;
    const key = `race${this.race}`;
    this.ctx.host({
      screen: 'race',
      ...this.base(key),
      scores: Object.fromEntries([...this.scores]),
      teamScores: Object.fromEntries([...this.teamScores]),
    });
    this.ctx.allPlayers((pid) => {
      const r = this.racers.get(pid);
      if (!r) return { screen: 'watch', key: `watch${this.race}` };
      const { row, laps, item, uses, next, used } = r;
      return {
        screen: 'race',
        ...this.base(key),
        me: pid,
        color: this.ctx.profile(pid)?.color || '#ff4f9a',
        car: this.carOf(pid),
        mine: row && { row, lap: laps.lap, sec: laps.sec, item, uses, next, used },
      };
    });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: KartMsg) {
    if (!msg || typeof msg !== 'object') return;
    if (this.phase === 'garage') this.onGarage(pid, msg);
    if (this.phase !== 'race') return;
    const r = this.racers.get(pid);
    if (!r) return;
    if (msg.a === 'skip') this.onSkip(pid);
    else if (msg.a === 'st') this.onRow(r, msg.k);
    else if (msg.a === 'box') this.onBox(r, msg.id);
    else if (msg.a === 'use') this.onUse(r, msg);
    else if (msg.a === 'hit') this.onHit(r, msg.id, msg.ok);
    else if (msg.a === 'shoved') this.onShoved(r, msg.by, msg.ok);
    else if (msg.a === 'zapped') this.onZapped(r, msg.ok);
  }

  onRow(r: Racer, raw: unknown) {
    const now = this.now();
    const row = cleanRow(raw, now < r.jetUntil);
    if (!row) return;
    // the stamp: not from the future, not older than 2 s (then it is "now")
    if (row[0] > now + 100 || row[0] < now - 2000) row[0] = now;
    if (row[0] <= r.rowT) return;
    const s = row[1] / 100;
    if (!this.track.valid(s)) return;
    const dtS = Math.max(0.02, (row[0] - r.rowT) / 1000);
    const moved = Math.abs(this.track.delta(r.s, s));
    // faster than any kart: not believed (respawns go back, which is fine: backwards is slow)
    // (on a shortcut a metre is worth more of the lap)
    const rate = Math.max(this.track.rate(r.s), this.track.rate(s));
    const top = r.rowT < r.jetUntil ? JET_V : MAX_V;
    if (r.row && moved > top * rate * dtS + 12 && this.track.delta(r.s, s) > 0) return;
    r.row = row;
    r.rowT = row[0];
    if (row[0] < 0) return;
    r.s = s;
    if (r.time != null) return;
    if (!r.laps.see(this.track.progress(s))) return;
    const lap = r.laps.lap;
    if (lap >= 1) {
      const lt = row[0] - r.lapStart;
      if (r.best == null || lt < r.best) r.best = lt;
    }
    r.lapStart = row[0];
    if (lap >= this.s.laps) this.home(r, row[0]);
    else if (lap >= 1) {
      this.ctx.hostEvent({ e: 'lap', pid: r.pid, lap });
      this.ctx.broadcastEvent({ e: 'lap', pid: r.pid, lap });
    }
  }

  home(r: Racer, t: number) {
    const done = [...this.racers.values()].filter((x) => x.place != null).length;
    r.place = done + 1;
    r.time = Math.max(0, t);
    if (!this.firstHomeAt) this.firstHomeAt = Date.now();
    const e = { e: 'fin' as const, pid: r.pid, place: r.place, time: r.time };
    this.ctx.hostEvent(e);
    this.ctx.broadcastEvent(e);
    if (r.place === 1)
      this.ctx.moderate({
        kind: 'finish',
        weight: 0.5,
        stale: () => this.phase !== 'race',
        what: `Der erste Kart ist im Ziel!`,
        facts: { sieger: this.pname(r.pid), zeit: `${(r.time / 1000).toFixed(1)} s` },
      });
  }

  onBox(r: Racer, id: unknown) {
    const now = this.now();
    let got: Item | null = null;
    const box = this.track.boxes.find((b) => b.id === id);
    if (!box) return;
    // somebody else was first, it just had this one, items are off, or not racing: the phone learns it got nothing new
    const there = (this.boxes[box.id] ?? -Infinity) <= now;
    const again = now - (r.boxAt.get(box.id) ?? -Infinity) < BOX_AGAIN_MS - BOX_SLACK_MS;
    const near = Math.abs(this.track.delta(box.s, r.s)) < 30;
    if (this.s.items && r.time == null && now >= 0 && there && !again && near) {
      this.boxes[box.id] = now + BOX_RESPAWN_MS;
      r.boxAt.set(box.id, now);
      const e = { e: 'box' as const, id: box.id, at: this.boxes[box.id] };
      this.ctx.hostEvent(e);
      this.ctx.broadcastEvent(e);
      if (!r.next) got = rollItem(this.rollFor(r), Math.random());
      if (got) takeItem(r, got);
    }
    this.sayHeld(r, got);
  }

  /** Tells a phone what its kart holds; `got`: the answer to a box. */
  sayHeld(r: Racer, got?: Item | null) {
    const { item, uses, next, used } = r;
    const e = { e: 'item' as const, item, uses, next, used };
    this.ctx.playerEvent(r.pid, got === undefined ? e : { ...e, got });
  }

  /** What the dice of an item box have to know about a kart. */
  rollFor(r: Racer): RollFor {
    const racing = [...this.racers.values()].filter(
      (x) => x === r || (x.time == null && this.ctx.isOnline(x.pid)),
    );
    const front = Math.max(...racing.map((x) => this.driven(x)));
    return {
      gap: front - this.driven(r),
      aim: this.target(r, r.s) !== null,
      alone: racing.length === 1,
      // (one at a time, in the karts or in the sky)
      strike:
        !this.strike &&
        !racing.some((x) => x.item === 'orbital' || x.next === 'orbital') &&
        this.first(r) !== null,
      // (one afterburner at a time)
      jet: r.item !== 'jet' && r.next !== 'jet',
      last: this.lastBy(r),
      wild: this.wild,
      only: this.s.kinds,
    };
  }

  /** For the last one still on the road: how many metres the first is ahead (everybody else: 0). */
  lastBy(r: Racer): number {
    const all = [...this.racers.values()];
    const mine = this.driven(r);
    // (whoever has left stands somewhere at the very back: not the last one racing)
    if (all.some((x) => x.time == null && this.ctx.isOnline(x.pid) && this.driven(x) < mine))
      return 0;
    return Math.max(...all.map((x) => this.driven(x))) - mine;
  }

  /** The afterburner: from now on this kart may be that fast. */
  ignite(r: Racer, now: number) {
    r.jetUntil = now + JET_S * 1000 + JET_SLACK_MS;
    this.ctx.moderate({
      kind: 'jet',
      weight: 0.4,
      stale: () => this.now() > r.jetUntil,
      what: `${this.pname(r.pid)} liegt zurück und zündet jetzt den Nachbrenner: ein riesiges Raketentriebwerk klappt aus dem Kart.`,
    });
  }

  onUse(r: Racer, msg: Extract<KartMsg, { a: 'use' }>) {
    r.used++;
    // nobody left to call it on (or one is on): it stays in the kart
    const to = r.item === 'orbital' && !this.strike ? this.first(r) : null;
    const it = r.item === 'orbital' && !to ? null : spendItem(r);
    this.sayHeld(r);
    if (!it) return;
    const now = this.now();
    if (it === 'jet') this.ignite(r, now);
    if (it === 'shock') {
      r.waveAt = now;
      r.waveGot.clear();
      const e = { e: 'wave' as const, pid: r.pid, s: r.s, d: (r.row?.[2] ?? 0) / 100 };
      this.ctx.hostEvent(e);
      this.ctx.broadcastEvent(e);
    }
    if (it === 'orbital' && to) this.callStrike(r, to, now);
    if (it !== 'rocket' && it !== 'oil') return;
    const tr = this.track;
    const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
    // where the phone says it was – but not far from its last row
    let s = tr.wrap(num(msg.s, r.s));
    if (!tr.valid(s) || Math.abs(tr.delta(r.s, s)) > 30) s = r.s;
    const wall = tr.wallAt(s);
    const d = Math.max(-wall, Math.min(wall, num(msg.d, 0)));
    const t0 = Math.max(now - 1000, Math.min(now, num(msg.at, now)));
    const v = Math.max(0, Math.min(MAX_V, num(msg.v, 0)));
    const base = { id: this.nextId++, owner: r.pid, d };
    const h: Hazard =
      it === 'rocket'
        ? {
            ...base,
            kind: 'rocket',
            // from where the kart will be when the bazooka is ready
            s: tr.progress(tr.wrap(s + (v * ROCKET_LOAD_MS) / 1000 + 2.5)),
            cut: tr.cutOf(s)?.i ?? null,
            v: Math.max(ROCKET_V, v + ROCKET_FASTER),
            t0: t0 + ROCKET_LOAD_MS,
            life: ROCKET_LIFE,
            to: this.target(r, s),
          }
        : { ...base, kind: 'oil', s: tr.wrap(s - 2.5), v: 0, t0, life: OIL_LIFE };
    this.hazards.push(h);
    this.ctx.hostEvent({ e: 'shot', h });
    this.ctx.broadcastEvent({ e: 'shot', h });
  }

  /** Who a rocket fired at `s` goes after: the next kart ahead that still races – no teammate. */
  target(r: Racer, s: number): string | null {
    const mates = this.teamOf(r.pid)?.members ?? [];
    const karts = [...this.racers.values()].filter(
      (x) =>
        x !== r && x.row && x.time == null && !mates.includes(x.pid) && this.ctx.isOnline(x.pid),
    );
    return pickTarget(this.track, s, karts);
  }

  /** Who an orbital strike of `r` comes down on: the first rival still on the road. */
  first(r: Racer): Racer | null {
    const mates = this.teamOf(r.pid)?.members ?? [];
    const rivals = [...this.racers.values()].filter(
      (x) =>
        x !== r && x.row && x.time == null && !mates.includes(x.pid) && this.ctx.isOnline(x.pid),
    );
    return rivals.sort((a, b) => this.driven(b) - this.driven(a))[0] ?? null;
  }

  callStrike(r: Racer, to: Racer, now: number) {
    const strike = { by: r.pid, to: to.pid, t0: now };
    this.strike = strike;
    this.ctx.hostEvent({ e: 'strike', strike });
    this.ctx.broadcastEvent({ e: 'strike', strike });
    this.ctx.moderate({
      kind: 'strike',
      weight: 0.5,
      stale: () => this.now() > now + BLAST_MS,
      what: `${this.pname(r.pid)} hat einen Orbitalschlag auf ${this.pname(to.pid)} gerufen: Drei Laser aus dem All kreisen ein, gleich kommt der Strahl.`,
    });
  }

  /** The target's phone says that the beam came: once, and not before its time. */
  onZapped(r: Racer, hurt: unknown) {
    const x = this.strike;
    if (x?.to !== r.pid || this.now() < x.t0 + BLAST_MS - 500) return;
    this.strike = null;
    const ok = hurt !== false;
    const e = { e: 'zapped' as const, victim: r.pid, by: x.by, ok };
    this.ctx.hostEvent(e);
    this.ctx.broadcastEvent(e);
    if (ok) this.scoreHit(x.by);
  }

  onHit(r: Racer, id: unknown, hurt: unknown) {
    const i = this.hazards.findIndex((h) => h.id === id);
    if (i < 0) return;
    const h = this.hazards[i];
    // teammates drive through each other's oil
    if (h.owner !== r.pid && this.teamOf(r.pid)?.members.includes(h.owner)) return;
    // the victim must be near it
    const at = this.track.wrap(h.s + (h.v * Math.max(0, this.now() - h.t0)) / 1000);
    if (Math.abs(this.track.delta(at, r.s)) > 40) return;
    this.hazards.splice(i, 1);
    const ok = hurt !== false;
    const e = { e: 'gone' as const, id: h.id, victim: r.pid, by: h.owner, kind: h.kind, ok };
    this.ctx.hostEvent(e);
    this.ctx.broadcastEvent(e);
    if (h.owner === r.pid || !ok) return;
    this.scoreHit(h.owner);
  }

  scoreHit(by: string) {
    this.ctx.stat(by, 'hits');
    const owner = this.racers.get(by);
    if (owner && ++owner.hits >= SNIPER_HITS) this.ctx.unlock(by, 'sniper');
  }

  /** The phone of a victim says that a shockwave got it: once per wave, and only near it. */
  onShoved(r: Racer, by: unknown, hurt: unknown) {
    const from = typeof by === 'string' ? this.racers.get(by) : undefined;
    if (!from || from === r || from.waveGot.has(r.pid)) return;
    if (this.teamOf(r.pid)?.members.includes(from.pid)) return;
    if (this.now() - from.waveAt > SHOCK_REPORT_MS) return;
    if (Math.abs(this.track.apart(from.s, r.s)) > SHOCK_R + 30) return;
    from.waveGot.add(r.pid);
    const ok = hurt !== false;
    const e = { e: 'shoved' as const, victim: r.pid, by: from.pid, ok };
    this.ctx.hostEvent(e);
    this.ctx.broadcastEvent(e);
    if (ok) this.scoreHit(from.pid);
  }

  override onHost(msg: { a?: unknown }) {
    if (msg?.a !== 'next') return;
    // "Weiter" skips the intro, the garage and the results; a running race ends with the places as
    // they are now, the flight over the track with the countdown. Not in the countdown: a second press
    // would throw the race away.
    if (this.phase !== 'race') this.skip();
    else if (this.flying) this.land();
    else if (this.now() >= 0) this.endRace();
  }

  onJoin(pid: string) {
    if (!this.scores.has(pid)) this.scores.set(pid, 0);
    if (this.phase === 'garage') this.sendGarage();
    // a running race has its grid: watch, drive in the next one
    if (this.phase === 'race') this.ctx.player(pid, { screen: 'watch', key: `watch${this.race}` });
    return true;
  }

  override onReconnect() {
    if (this.phase === 'race') this.broadcast();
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

/** for the tests */
export { KartGame, rankScores };

const kart: GameDef<KartSettings, KartTypes> = {
  id: 'kart',
  order: 197,
  public: true,
  demo: {
    races: 1,
    laps: 1,
    track: 'looping',
    classes: 'free',
    items: true,
    kinds: [...ITEMS],
    chaos: 'normal',
  },
  // ("Weiter" ends a race)
  demoRuns: ['race'],
  moderator: {
    talk: 0.35,
    about:
      'Kart: ein Kart-Rennen. Jeder fährt sein eigenes Kart auf dem Handy (mit dem Daumen oder geneigt wie ein Lenkrad), der Fernseher zeigt das Rennen. Vor jedem Rennen richtet jeder in der Garage sein Kart ein: Steuerung, automatisches Gas, eine Fahrhilfe und (wenn die Lobby es erlaubt) die Klasse – das gemütliche Kart, das fast nie bremsen muss, oder das schnelle, das Können verlangt. Wer beim Countdown zur richtigen Zeit Gas gibt, bekommt einen Raketenstart; wer lange fehlerfrei fährt, wird bis zu 10 % schneller. Kurze Kurven bremst man an, in langen lädt Driften einen Mini-Turbo, Boost-Felder geben Schub, es gibt Sprünge und einen Looping. Zwei Items passen ins Kart, sie werden nacheinander eingesetzt. In Itemboxen stecken Turbos, Raketen (eine Bazooka klappt aus dem Kart, die Rakete verfolgt das nächste Kart davor), Ölfässer (der Fleck dahinter bringt andere ins Schleudern), Schutzschilde, Druckwellen (schleudern alle Karts ringsum zur Seite und sprengen anfliegende Raketen), der Orbitalschlag (drei Laser aus dem All kreisen den Führenden 5 Sekunden lang ein, dann verbrennt ihn ein riesiger Strahl zum Skelett) und der Regenbogen (6 Sekunden schnell und unverwundbar). Je weiter jemand zurückliegt, desto eher steckt in der Box der Nachbrenner, für den Letzten in mindestens jeder vierten: Ein riesiges Raketentriebwerk klappt aus dem Kart und schießt es gut 2 Sekunden lang mit 400 km/h von allein die Strecke entlang, über die Köpfe der anderen hinweg. Manche Strecken haben Abkürzungen durch Matsch oder über einen Lava-Sprung. Im Teamrennen zählen die Plätze aller zusammen, das schnellere Team bekommt einen Punkt extra. Wer dicht hinter einem anderen fährt, wird vom Windschatten gezogen; Tricks beim Springen geben Schub.',
  },
  screen: 'own',
  party: { races: 1 },
  icon: '🏎️',
  emoteCooldown: EMOTE_CD,
  phoneEmotes: true,
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  minutes: 8,
  difficulty: 2,
  // everybody for themselves by default; the lobby can switch to teams
  teams: { min: 2, max: 4, minPerTeam: 1, optional: true },
  achievements: [
    { id: 'flag_to_flag', icon: '🏁' },
    { id: 'comeback', icon: '📈' },
    { id: 'sniper', icon: '🚀' },
  ],
  stats: ['wins', 'races', 'hits'],
  bot: kartBot,

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      {
        key: 'classes',
        type: 'select',
        default: 'free',
        options: (['free', 'easy', 'fast'] as const).map((v) => ({
          value: v,
          label: t(`kart.classes.${v}`),
        })),
      },
      {
        key: 'track',
        type: 'select',
        default: 'random',
        options: ['random', ...TRACK_IDS].map((v) => ({ value: v, label: t(`kart.track.${v}`) })),
      },
      { key: 'races', type: 'number', min: 1, max: 6, step: 1, default: 2 },
      { key: 'laps', type: 'number', min: 1, max: 5, step: 1, default: 3 },
      { key: 'items', type: 'bool', default: true },
      {
        key: 'kinds',
        type: 'multi',
        default: [...ITEMS],
        options: ITEMS.map((it) => ({
          value: it,
          label: t(`kart.items.${it}.name`),
          icon: ITEM_ICON[it],
          desc: t(`kart.items.${it}.desc`),
        })),
      },
      {
        key: 'chaos',
        type: 'select',
        default: 'normal',
        options: (['normal', 'wild'] as const).map((v) => ({
          value: v,
          label: t(`kart.chaos.${v}`),
        })),
      },
      { key: 'how', type: 'info', icon: '📱', text: t('kart.settings.how') },
    ];
  },

  create(ctx, settings) {
    const { classes } = settings;
    const track = [...TRACK_IDS, 'random'].includes(settings.track) ? settings.track : 'random';
    const kinds = ITEMS.filter((it) => settings.kinds?.includes(it));
    return new KartGame(ctx, {
      ...settings,
      classes: classes === 'easy' || classes === 'fast' ? classes : 'free',
      track,
      items: settings.items !== false,
      kinds: kinds.length ? kinds : [...ITEMS],
      chaos: settings.chaos === 'wild' ? 'wild' : 'normal',
    });
  },
};
export default kart;

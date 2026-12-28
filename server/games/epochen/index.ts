import { RoundGame } from '../base.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import { World, type Cmd, type WorldEvent } from './world.ts';
import { aiPlan } from './ai.ts';
import { epochenBot } from './bot.ts';
import {
  baseMaxHp,
  ESCALATION_MIN,
  HOST_EVERY,
  LENGTHS,
  LENGTH_FACTOR,
  MAX_TEAM,
  PHONE_MS,
  PINGS,
  ROLES,
  ROLES_MS,
  TICK_MS,
  type EpochenMsg,
  type EpochenSettings,
  type EpochenTypes,
  type Length,
  type TeamInfo,
} from '../../../shared/games/epochen.ts';
import type { GameDef } from '../../types.ts';

const INTRO_MS = 20_000;
/** a base fell: this long on the TV before the podium */
const OVER_MS = 5000;
/** the team list on the TV is sent again at most this often */
const HOST_VIEW_MS = 500;
/** a "save for the age" ping makes the AIs keep their gold this long */
const SAVE_MS = 25_000;
/** points for every member of the winning team */
const WIN_PTS = 100;

const TEAM_COLOR_FALLBACK = ['#4a8cff', '#ff4057'];

/**
 * Epochenschlacht: two teams, one lane. The battle itself (troops, turrets, gold, ages) is
 * world.ts; this class runs the intro, the roles, the realtime loop, the AIs that even out the
 * teams, and the views for the TV and the phones.
 */
class Epochen extends RoundGame<EpochenTypes, EpochenSettings> {
  world: World;
  teamMeta: { id: number; name: string; color: string }[];
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });
  tickN = 0;
  hostSent = '';
  hostAt = 0;
  phoneSent = new Map<string, string>();
  phoneAt = 0;
  startedAt = 0;
  introEndsAt = 0;
  rolesEndsAt = 0;

  constructor(ctx: Epochen['ctx'], s: EpochenSettings) {
    super(ctx, s);
    const split = this.split();
    this.teamMeta = split.map((t, i) => ({
      id: t.id,
      name: t.name,
      color: t.color || TEAM_COLOR_FALLBACK[i],
    }));
    // even teams: the smaller one is filled up with AIs
    const size = Math.min(MAX_TEAM, Math.max(...split.map((t) => t.members.length), 1));
    let aiN = 0;
    const teams = split.map((t, ti) => {
      const list: [string, string, boolean][] = t.members
        .slice(0, MAX_TEAM)
        .map((pid) => [pid, this.pname(pid), false]);
      while (list.length < size)
        list.push([`ai:${ti}:${list.length}`, ctx.t('epochen.ai', { n: ++aiN }), true]);
      return list;
    });
    const f = LENGTH_FACTOR[s.length];
    this.world = new World({
      teams,
      escalateAt: ESCALATION_MIN.map((m) => m * 60_000 * f),
      roles: s.roles,
      start: Date.now(),
    });
    this.initScores();
  }

  /** the two teams of the lobby (or the players split in two, if the lobby has no teams) */
  split(): { id: number; name: string; color: string; members: string[] }[] {
    const teams = this.ctx
      .teams()
      .filter((t) => t.members.length)
      .slice(0, 2);
    if (teams.length === 2) return teams;
    const pids = this.ctx.participants();
    const half = Math.ceil(pids.length / 2);
    const name = (i: number) => this.ctx.t('epochen.team', { n: i + 1 });
    return [
      {
        id: 0,
        name: teams[0]?.name ?? name(0),
        color: teams[0]?.color ?? '',
        members: pids.slice(0, half),
      },
      { id: 1, name: name(1), color: '', members: pids.slice(half) },
    ];
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    this.introEndsAt = Date.now() + INTRO_MS;
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: this.introEndsAt,
      length: this.s.length,
      roles: this.s.roles,
      teams: this.teams(),
    });
    this.introPhones();
    this.after(INTRO_MS, () => (this.s.roles ? this.roles() : this.begin()));
  }

  introPhones() {
    this.ctx.allPlayers((pid) => {
      const c = this.world.byId.get(pid);
      return { screen: 'intro', key: c ? 'intro' : 'watch', team: c?.team ?? 0 };
    });
  }

  /** The roles: a screen of their own, ROLES_MS long or until every human has one. */
  roles() {
    this.phase = 'roles';
    this.rolesEndsAt = Date.now() + ROLES_MS;
    this.rolesViews();
    this.after(ROLES_MS, () => this.begin());
    const humans = () =>
      this.world.sides.flatMap((s) => s.cmds.filter((c) => !c.ai).map((c) => c.id));
    // everybody has one: a moment to see the roles (and still switch), then the battle
    this.waitFor(
      (pid) => !!this.world.byId.get(pid)?.role,
      1500,
      () => this.begin(),
      humans,
    );
  }

  rolesViews() {
    const endsAt = this.rolesEndsAt;
    this.ctx.host({ screen: 'roles', key: 'roles', endsAt, teams: this.teams() });
    this.ctx.allPlayers((pid) => {
      const c = this.world.byId.get(pid);
      if (!c) return { screen: 'intro', key: 'watch', team: 0 };
      const side = this.world.sides[c.team];
      return {
        screen: 'roles',
        key: 'roles',
        endsAt,
        team: c.team,
        color: this.teamMeta[c.team].color,
        teamName: this.teamMeta[c.team].name,
        role: c.role,
        taken: side.cmds.flatMap((o) => (o.role ? [{ role: o.role, pid: o.id }] : [])),
      };
    });
  }

  begin() {
    this.phase = 'play';
    this.world.assignRoles();
    // the clock starts now
    const now = Date.now();
    this.startedAt = now;
    this.world.start = now;
    this.world.now = now;
    for (const s of this.world.sides)
      for (const c of s.cmds) {
        c.refillAt = now + this.world.refillMs();
        c.thinkAt = now + 800 + c.slot * 300;
      }
    this.broadcast(true);
    this.loop.start(now);
  }

  step(dt: number, now: number) {
    const w = this.world;
    if (w.winner === null) {
      this.think(now);
      this.handle(w.step(dt, now));
    }
    this.tickN++;
    if (this.tickN % HOST_EVERY === 0) this.ctx.hostEvent({ e: 'tick', ...w.tick() });
    this.broadcast();
  }

  /** the AIs (and the commanders of players who dropped out) */
  think(now: number) {
    const w = this.world;
    for (const s of w.sides)
      for (const c of s.cmds) {
        if (now < c.thinkAt) continue;
        if (!c.ai && this.ctx.isOnline(c.id)) continue;
        c.thinkAt = now + 600 + Math.random() * 700;
        const me = w.me(c.id);
        if (!me) continue;
        const own = { melee: 0, ranged: 0 };
        for (const u of w.units)
          if (u.team === c.team && (u.kind === 'melee' || u.kind === 'ranged')) own[u.kind]++;
        const v = w.votes.get(c.team);
        const plan = aiPlan({
          me,
          now,
          saving: now - s.saveAt < SAVE_MS,
          own,
          voted: !!v && c.id in v.votes,
        });
        if (plan) this.act(c, plan);
      }
  }

  handle(ev: WorldEvent[]) {
    for (const e of ev) {
      switch (e.e) {
        case 'kill':
          this.ctx.hostEvent({ e: 'kill', team: e.team, x: e.x, gold: e.gold });
          if (e.by && !e.by.startsWith('ai:')) this.ctx.stat(e.by, 'kills');
          break;
        case 'ageup':
          this.ctx.hostEvent({ e: 'ageup', team: e.team, age: e.age });
          for (const c of this.world.sides[e.team].cmds)
            if (!c.ai) {
              this.ctx.playerEvent(c.id, { e: 'ageup', age: e.age });
              this.ctx.stat(c.id, 'ageups');
            }
          this.broadcast(true);
          break;
        case 'rejected':
          this.ctx.hostEvent({ e: 'rejected', team: e.team });
          this.broadcast(true);
          break;
        case 'squad':
          this.ctx.hostEvent({ e: 'squad', team: e.team, n: e.n });
          break;
        case 'escalate':
          this.ctx.hostEvent({ e: 'escalate', level: e.level });
          this.broadcast(true);
          break;
        case 'over':
          this.over(e.winner);
          break;
      }
    }
  }

  over(winner: number) {
    this.broadcast(true);
    for (const c of this.world.sides[winner].cmds)
      if (!c.ai) {
        this.ctx.stat(c.id, 'won');
        if (this.world.sides[winner].hp >= baseMaxHp(this.world.sides[winner].age))
          this.ctx.unlock(c.id, 'flawless');
      }
    this.after(OVER_MS, () => this.finishGame());
  }

  finishGame() {
    this.phase = 'done';
    this.loop.stop();
    const w = this.world;
    const ranking: { id: string; score: number }[] = [];
    for (const s of w.sides)
      for (const c of s.cmds) {
        if (c.ai) continue;
        const score = c.score + (s.id === w.winner ? WIN_PTS : 0);
        this.addScore(c.id, score);
        ranking.push({ id: c.id, score });
      }
    // players without a commander (more than four on a team) still get a place
    for (const pid of this.ctx.participants())
      if (!w.byId.has(pid)) ranking.push({ id: pid, score: 0 });
    this.ctx.finish(
      ranking.map((r) => ({ ...r, label: this.ctx.t('epochen.label', { n: r.score }) })),
      {
        teams: w.sides.map((s) => ({
          id: this.teamMeta[s.id].id,
          score: s.cmds.reduce((a, c) => a + c.score, 0) + (s.id === w.winner ? WIN_PTS * 10 : 0),
        })),
      },
    );
  }

  // ------------------------------------------------------------------ actions

  /** One action of a commander – a phone's message or an AI's plan. */
  act(c: Cmd, m: EpochenMsg): boolean {
    const w = this.world;
    switch (m.a) {
      case 'send':
        return w.send(c.id, m.kind);
      case 'special':
        return w.special(c.id);
      case 'turret':
        return w.turret(c.id, m.op);
      case 'upgrade':
        return w.upgrade(c.id);
      case 'ageup': {
        const ok = w.askAgeUp(c.id);
        if (ok) this.broadcast(true);
        return ok;
      }
      case 'vote': {
        const ok = w.vote(c.id, m.yes);
        if (ok) this.broadcast(true);
        return ok;
      }
      case 'ping': {
        const ok = w.ping(c.id, m.p);
        if (ok) {
          this.ctx.hostEvent({ e: 'ping', id: c.id, team: c.team, p: m.p });
          for (const o of w.sides[c.team].cmds)
            if (!o.ai && o !== c) this.ctx.playerEvent(o.id, { e: 'ping', id: c.id, p: m.p });
        }
        return ok;
      }
      default:
        return false;
    }
  }

  onPlayer(pid: string, msg: EpochenMsg) {
    if (!msg || typeof msg !== 'object') return;
    const c = this.world.byId.get(pid);
    if (!c) return;
    // the roles are picked on a screen of their own; another free one switches
    if (msg.a === 'role') {
      if (this.phase !== 'roles' || !ROLES.includes(msg.role)) return;
      if (this.world.pickRole(pid, msg.role)) this.rolesViews();
      return;
    }
    if (this.phase !== 'play' || this.world.winner !== null) return;
    let clean: EpochenMsg | null = null;
    switch (msg.a) {
      case 'send':
        if (msg.kind === 'melee' || msg.kind === 'ranged') clean = { a: 'send', kind: msg.kind };
        break;
      case 'special':
      case 'upgrade':
      case 'ageup':
        clean = { a: msg.a };
        break;
      case 'turret':
        if (msg.op === 'buy' || msg.op === 'upgrade' || msg.op === 'sell')
          clean = { a: 'turret', op: msg.op };
        break;
      case 'vote':
        if (typeof msg.yes === 'boolean') clean = { a: 'vote', yes: msg.yes };
        break;
      case 'ping':
        if (PINGS.includes(msg.p)) clean = { a: 'ping', p: msg.p };
        break;
    }
    if (!clean) return;
    if (!this.act(c, clean) && (clean.a === 'special' || clean.a === 'ageup'))
      this.ctx.playerEvent(pid, { e: 'denied' });
    else this.phoneAt = 0;
  }

  override onHost(msg: { a?: unknown }) {
    if (msg?.a === 'next' && (this.phase === 'intro' || this.phase === 'roles')) this.skip();
  }

  onLeave() {
    // the commander is played by the AI while the phone is gone (see think)
  }

  override onReconnect() {
    if (this.phase === 'play') this.broadcast(true);
    else if (this.phase === 'intro') this.introPhones();
    else if (this.phase === 'roles') this.rolesViews();
  }

  override onResume() {
    super.onResume();
    this.broadcast(true);
  }

  timed() {
    return [this.world];
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }

  // ------------------------------------------------------------------ views

  teams(): TeamInfo[] {
    const w = this.world;
    return w.sides.map((s) => ({
      id: s.id,
      name: this.teamMeta[s.id].name,
      color: this.teamMeta[s.id].color,
      age: s.age,
      hp: Math.round(s.hp),
      maxHp: baseMaxHp(s.age),
      commanders: s.cmds.map((c) => w.commander(c)),
      gold: Math.floor(w.teamGold(s.id)),
      ageUpPrice: w.ageUpPrice(s.id),
    }));
  }

  /** The views: the TV at most every HOST_VIEW_MS, the phones every PHONE_MS – when changed. */
  broadcast(force = false) {
    if (this.phase !== 'play') return;
    const now = Date.now();
    const w = this.world;
    if (force || now - this.hostAt >= HOST_VIEW_MS) {
      this.hostAt = now;
      const next = w.level < 3 ? w.start + w.escalateAt[w.level] : null;
      const view: EpochenTypes['host'] = {
        screen: 'play',
        key: 'play',
        teams: this.teams(),
        level: w.level,
        startedAt: w.start,
        nextAt: next,
        votes: [...w.votes.values()],
        winner: w.winner,
      };
      const json = JSON.stringify(view);
      if (force || json !== this.hostSent) {
        this.hostSent = json;
        this.ctx.host(view);
      }
    }
    if (force || now - this.phoneAt >= PHONE_MS) {
      this.phoneAt = now;
      for (const s of w.sides)
        for (const c of s.cmds) {
          if (c.ai) continue;
          const me = w.me(c.id);
          if (!me) continue;
          const view: EpochenTypes['player'] = {
            screen: 'play',
            key: 'play',
            me,
            color: this.teamMeta[c.team].color,
            winner: w.winner,
            level: w.level,
          };
          const json = JSON.stringify(view);
          if (!force && json === this.phoneSent.get(c.id)) continue;
          this.phoneSent.set(c.id, json);
          this.ctx.player(c.id, view);
        }
      // players beyond four per team watch the TV
      for (const pid of this.ctx.participants())
        if (!w.byId.has(pid) && !this.phoneSent.has(pid)) {
          this.phoneSent.set(pid, 'intro');
          this.ctx.player(pid, { screen: 'intro', key: 'watch', team: 0 });
        }
    }
  }
}

const epochen: GameDef<EpochenSettings, EpochenTypes> = {
  id: 'epochen',
  order: 198,
  beta: true,
  icon: '🏰',
  minPlayers: 2,
  maxPlayers: 8,
  minutes: 15,
  difficulty: 3,
  screen: 'shared',
  party: { length: 'short' },
  teams: { min: 2, max: 2, minPerTeam: 1 },
  demo: { length: 'short', roles: true },
  moderator: {
    talk: 0.3,
    about:
      'Epochenschlacht: Zwei Teams verteidigen je eine Basis an den Enden einer Straße und schicken Truppen zur Basis der Gegner. Jeder hat einen Geschützplatz auf dem Turm, Gold und eigene Truppen. Mit gemeinsamem Gold steigt das Team in die nächste Epoche auf: Steinzeit, Mittelalter, Schießpulver, Moderne, Zukunft.',
  },
  bot: epochenBot,
  achievements: [{ id: 'flawless', icon: '🛡️' }],
  stats: ['kills', 'ageups'],

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      {
        key: 'length',
        type: 'select',
        default: 'normal',
        options: LENGTHS.map((v) => ({ value: v, label: t(`epochen.length.${v}`) })),
      },
      { key: 'roles', type: 'bool', default: true },
      { key: 'how', type: 'info', icon: '📱', text: t('epochen.settings.how') },
    ];
  },

  create(ctx, settings) {
    const length: Length = LENGTHS.includes(settings.length) ? settings.length : 'normal';
    return new Epochen(ctx, { length, roles: settings.roles !== false });
  },
};
export default epochen;

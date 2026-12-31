/**
 * Team play: a team plays as one player. A game written for single players gets it with one field,
 * `teams: TEAM_PLAY` – the lobby offers "everybody for themselves" or teams, and in teams the room
 * hands the game a `ctx` in which every team is one player (`ctx.participants()` are team keys):
 *
 * - whatever a phone sends counts for its team – the first answer is the team's answer,
 * - a team's view, events, stats and achievements go to all its members,
 * - at the end everybody gets their team's place, and the podium shows the teams.
 *
 * The game's own code stays the same. Where the person matters: `ctx.actor(id)` (who sent the
 * message) and `ctx.people(id)` (who is behind an entry). Screens: `api.player(key)` is the team
 * (name, colour, emblem); `IntroTeams` (TV) and `TeamNote` (phone) of /js/ui/teams.js explain it.
 */
import type { PublicProfile, RankingInput, Team, TeamRule } from '../../shared/protocol.ts';
import { keyTeam, teamKey } from '../../shared/teamplay.ts';
import type { GameCtx } from '../types.ts';

/** `GameDef.teams` of a game that a team can play as one. */
export const TEAM_PLAY: TeamRule = {
  min: 2,
  max: 4,
  minPerTeam: 1,
  optional: true,
  together: true,
};

export class TeamPlay<G = any> {
  /** what the game gets */
  readonly ctx: GameCtx<G>;
  private room: GameCtx<G>;
  /** team key → the member whose message came last */
  private actors = new Map<string, string>();

  constructor(room: GameCtx<G>) {
    this.room = room;
    this.ctx = this.makeCtx();
  }

  private team(id: string): Team | undefined {
    const n = keyTeam(id);
    return n === null ? undefined : this.room.teams().find((tm) => tm.id === n);
  }

  private keys(): string[] {
    return this.room.teams().map((tm) => teamKey(tm.id));
  }

  /** The people behind an id: a team's members, or the player. */
  private people(id: string): string[] {
    return this.team(id)?.members ?? [id];
  }

  /** The key a player plays under. */
  key(pid: string): string | null {
    const n = this.room.teamOf(pid);
    return n === null ? null : teamKey(n);
  }

  /**
   * `pid` sends a game message: the key it counts for. null: it doesn't count – a bot only plays
   * for a team without people, else its random answer would beat theirs.
   */
  act(pid: string): string | null {
    const key = this.key(pid);
    if (!key) return null;
    const { room } = this;
    if (room.isBot(pid) && this.people(key).some((p) => !room.isBot(p) && room.isOnline(p)))
      return null;
    this.actors.set(key, pid);
    return key;
  }

  /** `pid` dropped out: the key of the team, if nobody of it is left. */
  left(pid: string): string | null {
    const key = this.key(pid);
    return key && !this.ctx.isOnline(key) ? key : null;
  }

  /** The room's ctx with teams for players. A player's id still works everywhere. */
  private makeCtx(): GameCtx<G> {
    const { room } = this;
    const people = (id: string) => this.people(id);
    const actor = (id: string) => this.actors.get(id) ?? people(id)[0] ?? id;
    const own: Partial<GameCtx<G>> = {
      participants: () => this.keys(),
      isOnline: (id) => people(id).some((pid) => room.isOnline(pid)),
      onlineParticipants: () => this.keys().filter((id) => ctx.isOnline(id)),
      everyOnline(done) {
        const online = ctx.onlineParticipants();
        return online.length > 0 && online.every(done);
      },
      actor,
      people,
      latency: (id) => room.latency(actor(id)),
      actedAt: (id) => room.actedAt(actor(id)),
      elapsed: (id, since) => room.elapsed(actor(id), since),
      viewAge: (id, renderDelay) => room.viewAge(actor(id), renderDelay),
      profile: (id) => {
        const team = this.team(id);
        return team ? teamProfile(team) : room.profile(id);
      },
      isBot: (id) => people(id).every((pid) => room.isBot(pid)),
      player(id, data) {
        for (const pid of people(id)) room.player(pid, data);
      },
      allPlayers: (fn) => {
        for (const id of this.keys()) ctx.player(id, fn(id));
      },
      playerEvent(id, data) {
        room.playerEvent(typeof id === 'string' ? people(id) : [...id].flatMap(people), data);
      },
      teamOf: (id) => keyTeam(id) ?? room.teamOf(id),
      unlock(id, achId) {
        for (const pid of people(id)) room.unlock(pid, achId);
      },
      stat(id, key, n) {
        for (const pid of people(id)) room.stat(pid, key, n);
      },
      getStat: (id, key) => Math.max(...people(id).map((pid) => room.getStat(pid, key))),
      finish(ranking: RankingInput[]) {
        room.finish(
          ranking.flatMap((r) => people(r.id).map((id) => ({ ...r, id }))),
          { teams: ranking.map((r) => ({ id: keyTeam(r.id)!, score: r.score })) },
        );
      },
    };
    // everything else (timers, content, the moderator …) is the room's
    const ctx: GameCtx<G> = Object.assign(Object.create(room), own);
    return ctx;
  }
}

const teamProfile = (team: Team): PublicProfile => ({
  id: teamKey(team.id),
  name: team.name,
  color: team.color,
  avatar: null,
  faces: {},
  equip: {},
  title: null,
  vip: false,
});

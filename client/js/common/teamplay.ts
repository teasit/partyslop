/**
 * Team play on the pages (server/kit/teamplay.ts): the games get a team's key where a player's id
 * would be, and `api.player(key)` answers with this stand-in – so a team shows up in every list,
 * face row and score table of a game like a player does.
 */
import { keyTeam, teamKey } from '/shared/teamplay.js';
import type { PublicProfile, TeamRef, TeamsInfo } from '/shared/protocol.js';
import type { Look } from '../avatar/core.js';
import { unknownPlayer } from './api.js';

const made = new Map<string, PublicProfile & Look>();

/** A team as a player: its name, its colour, and an emblem for a face. */
export function teamAsPlayer(tm: TeamRef): PublicProfile {
  const key = `${tm.id}|${tm.name}|${tm.color}`;
  let p = made.get(key);
  if (!p) {
    p = { ...unknownPlayer(teamKey(tm.id)), name: tm.name, color: tm.color, emblem: true };
    made.set(key, p);
  }
  return p;
}

/** `api.player` for a team's key (undefined: not one, or no such team). */
export function teamPlayer(
  key: string,
  teams: Pick<TeamsInfo, 'list'> | null | undefined,
): PublicProfile | undefined {
  const id = keyTeam(key);
  const tm = id === null ? undefined : teams?.list.find((x) => x.id === id);
  return tm && teamAsPlayer(tm);
}

/** Team play: the team a player answers for (null: everybody plays for themselves). */
export function myTeam(
  pid: string | null | undefined,
  teams: Pick<TeamsInfo, 'together' | 'list' | 'of'> | null | undefined,
): TeamRef | null {
  if (!pid || !teams?.together) return null;
  return teams.list.find((tm) => tm.id === teams.of[pid]) ?? null;
}

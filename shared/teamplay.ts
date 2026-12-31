/**
 * Team play: games that everybody can play alone and a team can play as one (`TeamRule.together`,
 * server/kit/teamplay.ts). There a team's key stands wherever a player's id does – in the game's
 * maps, its views and its events; the clients show it as a player of its own (`api.player(key)`).
 */

/** The key a team plays under. */
export const teamKey = (id: number) => `team${id}`;

/** The team of a key; null: a player's id. */
export function keyTeam(key: string): number | null {
  const m = /^team(\d)$/.exec(key);
  return m && Number(m[1]);
}

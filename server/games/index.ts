// Registry of all available games: every folder server/games/<id>/ with an index.ts that
// default-exports its GameDef. Nothing to register – adding the folder is enough, so parallel
// game branches don't conflict on a shared list. See server/games/README.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameDef } from '../types.ts';

const DIR = path.dirname(fileURLToPath(import.meta.url));

const ids = fs
  .readdirSync(DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(DIR, e.name, 'index.ts')))
  .map((e) => e.name);

const all: GameDef[] = (
  await Promise.all(
    ids.map(async (id) => {
      const def: GameDef | undefined = (await import(`./${id}/index.ts`)).default;
      if (!def) throw new Error(`server/games/${id}/index.ts has no default export (its GameDef)`);
      if (def.id !== id)
        throw new Error(
          `server/games/${id}/index.ts: id "${def.id}" must match its folder "${id}"`,
        );
      return def;
    }),
  )
).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id));

/** Every game, beta ones included: texts and achievements (earned titles stay visible). */
export const allGames = new Map(all.map((g) => [g.id, g]));

/**
 * The games players can pick: without the `beta` ones unless beta games are on (config.betaGames),
 * on a public server (config.publicServer) only those released for it (`public`).
 */
export function enabledGames(betaGames: boolean, publicServer = false): Map<string, GameDef> {
  return new Map(
    all.filter((g) => (betaGames || !g.beta) && (!publicServer || g.public)).map((g) => [g.id, g]),
  );
}

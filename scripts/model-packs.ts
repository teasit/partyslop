// The model packs of shared/models/packs/, found by their files (no list to keep): for the contact
// sheets (model-sheet.ts) and the tests. The browser's gallery asks the server for the same list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelPack } from '../shared/models/model.ts';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../shared/models/packs');

export const packIds = () =>
  fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => f.slice(0, -3))
    .sort();

/** These packs (default: all of them). */
export async function loadPacks(ids: string[] = []): Promise<ModelPack[]> {
  const out: ModelPack[] = [];
  for (const id of ids.length ? ids : packIds())
    out.push(((await import(path.join(DIR, `${id}.ts`))) as { PACK: ModelPack }).PACK);
  return out;
}

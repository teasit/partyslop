import { addCostumes, type CatalogItem, type Look } from '/js/avatar/core.js';
import { SLOTS } from '/shared/items.js';
import type { FigureLook } from '/shared/games/whoami.js';
import { isPiece, pieceItem } from './costume-art.js';
import { COSTUMES } from './costumes.js';

const painted = new Map<string, CatalogItem>();

/**
 * The avatar of the revealed figure: in the costume of its archetype, with the picture from the
 * figure file as its face if there is one (then only what leaves the face free).
 */
export function figureLook(look: FigureLook | null, color: string, face: string | null): Look {
  if (!look) return { color, avatar: face };
  const { woman, color: own, skin, ...worn } = COSTUMES[look.type];
  const pieces = { ...worn, ...(look.gender === 'female' ? woman : null) };
  const equip: Look['equip'] = {};
  const fresh: CatalogItem[] = [];
  for (const slot of SLOTS) {
    const name = pieces[slot];
    if (!name || (face && (slot === 'hat' || slot === 'hair' || slot === 'glasses'))) continue;
    if (!isPiece(name)) {
      equip[slot] = name;
      continue;
    }
    if (!painted.has(name)) {
      painted.set(name, pieceItem(name));
      fresh.push(painted.get(name)!);
    }
    equip[slot] = painted.get(name)!.id;
  }
  // before the avatar asks the catalog for them
  if (fresh.length) void addCostumes(fresh);
  return {
    color: own || color,
    avatar: face,
    equip,
    gender: look.gender,
    skin: face ? undefined : skin,
  };
}

/**
 * All backdrop themes by their id: for a gallery, a menu, a random pick. A game that shows only one or
 * two imports them from their file, so that only those are bundled.
 *
 * A theme is colours and layers, far → near. A new one is a few lines: pick a sky, a haze colour (the
 * sky's at the horizon), and let the parts paint in plain material colours – `fade` and `mist` make
 * them distant. Look at it with `node scripts/backdrop-sheet.ts <id>`.
 */
import type { BackdropTheme } from '../backdrop.ts';
import * as nature from './nature.ts';
import * as space from './space.ts';
import * as tale from './tale.ts';
import * as town from './town.ts';

const isTheme = (v: unknown): v is BackdropTheme =>
  typeof v === 'object' && v !== null && 'layers' in v;

export const BACKDROPS: Record<string, BackdropTheme> = Object.fromEntries(
  [nature, town, space, tale]
    .flatMap((m) => Object.values(m).filter(isTheme))
    .map((t) => [t.id, t]),
);

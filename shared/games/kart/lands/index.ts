/**
 * Vollgas – the lands with a file of their own: what stands around their track. The ground and the
 * tunnels' surroundings are drawn by the file of the same name in client/games/kart/lands/.
 */
import type { Planner } from '../planner.ts';
import { city } from './city.ts';
import { jungle } from './jungle.ts';
import { reef } from './reef.ts';
import { snow } from './snow.ts';
import { space } from './space.ts';

export type LandName = 'snow' | 'jungle' | 'reef' | 'city' | 'space';

export const LANDS: Record<LandName, (p: Planner) => void> = { snow, jungle, reef, city, space };

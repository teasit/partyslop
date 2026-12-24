// (a file of its own: the phones show the icons, too, and do not need PixiJS for that)
import type { Role } from '/shared/games/epochen.js';

export const ROLE_ICON: Record<Role, string> = {
  vanguard: '🛡️',
  marksman: '🏹',
  engineer: '🔧',
  quartermaster: '💰',
};

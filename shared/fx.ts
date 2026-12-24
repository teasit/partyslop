/**
 * The names of the sound library (client/js/common/audio/fx.ts has the sounds): `audio.fx('ak')`.
 * Shared, because the server checks the names the TV passes on to the phones.
 * Listen to them all: /preview.html?sounds
 */
export const FX_NAMES = [
  // guns
  'pistol',
  'revolver',
  'smg',
  'ak',
  'rifle',
  'sniper',
  'shotgun',
  'minigun',
  'silenced',
  'musket',
  'bow',
  'laser',
  'railgun',
  'launcher',
  'rocket',
  'cannon',
  // handling a gun
  'dryFire',
  'reload',
  'pumpAction',
  'shellCasing',
  // explosions
  'firecracker',
  'grenade',
  'explosion',
  'bigExplosion',
  'nuke',
  'dirtBurst',
  'depthCharge',
  'debris',
  // what flies and hits
  'bombWhistle',
  'flyby',
  'ricochet',
  'bulletHit',
  'metalHit',
  'shieldHit',
  'bounce',
  'fistHit',
  // elements
  'flame',
  'sizzle',
  'splash',
  'zap',
  'freeze',
  'glassBreak',
  // creatures
  'zombieGroan',
  'monsterRoar',
  'bite',
  'splat',
  // signals and magic
  'gong',
  'boxingBell',
  'siren',
  'powerUp',
  'heal',
  'teleport',
] as const;
export type FxName = (typeof FX_NAMES)[number];

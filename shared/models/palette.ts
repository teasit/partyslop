/**
 * The colours of the models: the same family as the app's UI, the arenas and the avatars (deep
 * purple shadows, warm wood, neon accents), so that a palm, a rocket and an arcade cabinet look
 * like one game. Use these names first; a colour of its own only where none of them fits.
 */
export const C = {
  // neutrals: they lean to purple, never pure grey or black
  ink: 0x140c1c,
  dark: 0x241a33,
  coal: 0x37333f,
  slate: 0x5a5870,
  stone: 0x8a8aa0,
  steel: 0xa9a3c4,
  silver: 0xc9bfe8,
  white: 0xf4f0ff,
  // the accents of the UI
  pink: 0xff4f9a,
  red: 0xff4057,
  orange: 0xff9a3c,
  yellow: 0xffd23f,
  gold: 0xd9a21b,
  green: 0x6fdc4a,
  leaf: 0x3f9e2c,
  teal: 0x3ee0d0,
  cyan: 0x3ef2ff,
  blue: 0x4a8cff,
  navy: 0x1f2f6b,
  violet: 0x8a5cff,
  lilac: 0x8a7cc0,
  purple: 0x3e2d72,
  // materials
  wood: 0xa0663a,
  woodDark: 0x6b3f22,
  woodLight: 0xc8965a,
  straw: 0xe8c46a,
  sand: 0xf0d890,
  dirt: 0x8a5530,
  brick: 0xb0503c,
  concrete: 0x9a96a8,
  asphalt: 0x37333f,
  rust: 0xa8522a,
  olive: 0x5e6b3a,
  bone: 0xe8e0d0,
  skin: 0xf0b48a,
  coral: 0xff7a6a,
  grass: 0x58b03c,
  moss: 0x3a7a34,
  water: 0x2f9ae0,
  foam: 0xbdf4ff,
  ice: 0xbfe4ff,
  snow: 0xf0f4ff,
  lava: 0xff7a1a,
  glass: 0x9ad8f0,
  moon: 0xb8b0cc,
  mars: 0xc8603a,
} as const;

export type ColorName = keyof typeof C;

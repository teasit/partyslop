/**
 * The genres of the lobby's menu music. The host ticks them in the 🔊 panel or on the VIP remote; the
 * engine that makes the music keeps the choice (Chip.genres). Which tracks a genre has: GENRES in
 * client/js/common/audio/songs.ts; its name: `music.genres` in i18n/.
 */
export const MUSIC_GENRES = [
  'chiptune',
  'techno',
  'synthwave',
  'funk',
  'reggae',
  'latin',
  'jazz',
  'lofi',
  'ambient',
] as const;
export type MusicGenre = (typeof MUSIC_GENRES)[number];

/** Until the host picks: all but the slow ambience, which puts a waiting party to sleep. */
export const DEFAULT_GENRES: readonly MusicGenre[] = MUSIC_GENRES.filter((g) => g !== 'ambient');

/** The known genres in `raw` (a message, a stored setting), each once, in the order above. */
export const knownGenres = (raw: unknown): MusicGenre[] =>
  Array.isArray(raw) ? MUSIC_GENRES.filter((g) => raw.includes(g)) : [];

/**
 * What on the server needs the admin: the red box above the lobbies and the red numbers in the
 * menu. Only problems the admin can do something about, worked out from what the page polls anyway.
 */
import type { AdminEmotes, AdminMusic, AdminOverview } from '../../../shared/protocol.ts';

const DAY = 86_400_000;
/** cookies that expire sooner than this are worth a warning */
export const COOKIE_WARN_MS = 14 * DAY;
/** an error of the moderator is news for this long */
const ERROR_MS = DAY;

export interface Need {
  section: 'discord' | 'music' | 'emotes' | 'moderator';
  tab?: string;
  /** text: `admin.needs.<key>` */
  key: string;
  vars?: Record<string, string | number>;
  /** how many things are wrong (the red number adds them up) */
  n: number;
}

export function needsYou(
  o: Pick<AdminOverview, 'discord' | 'moderator'> | null,
  music: AdminMusic | null,
  emotes: Pick<AdminEmotes, 'emotes' | 'storage'> | null,
  now: number,
): Need[] {
  const out: Need[] = [];
  const add = (
    section: Need['section'],
    tab: string | undefined,
    key: string,
    vars?: Need['vars'],
    n = 1,
  ) => out.push({ section, tab, key, vars, n });

  if (music) {
    const failed = music.songs.filter((s) => s.status === 'error').length;
    if (!music.version) add('music', 'status', 'ytdlp');
    if (failed) add('music', 'songs', 'songs', { n: failed }, failed);
    const c = music.cookies;
    if (c.present && !c.loggedIn) add('music', 'cookies', 'cookiesLogin');
    else if (c.present && c.expiresAt != null && c.expiresAt - now < COOKIE_WARN_MS) {
      // rounded like the cookie box does it, so that both name the same day
      const days = Math.round((c.expiresAt - now) / DAY);
      if (days < 0) add('music', 'cookies', 'cookiesExpired');
      else if (days === 0) add('music', 'cookies', 'cookiesToday');
      else add('music', 'cookies', 'cookiesSoon', { n: days });
    }
  }

  const m = o?.moderator;
  if (m?.enabled) {
    if (m.limit.reached) add('moderator', 'usage', 'limit');
    if (m.lastError && now - m.lastError.at < ERROR_MS) add('moderator', 'comments', 'moderator');
    const lv = m.localVoices;
    const voices = lv.broken.length + lv.unreadable.length;
    if (voices) add('moderator', 'status', 'voices', { n: voices }, voices);
  }

  if (o?.discord?.state === 'error') add('discord', undefined, 'discord');
  if (o?.discord?.publicUrlMissing) add('discord', undefined, 'publicUrl');

  if (emotes) {
    if (emotes.storage.mounted === false) add('emotes', undefined, 'emotesMount');
    const broken = emotes.emotes.filter((e) => e.error).length;
    if (broken) add('emotes', undefined, 'emotesBroken', { n: broken }, broken);
  }
  return out;
}

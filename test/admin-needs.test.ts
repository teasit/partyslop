// What the admin page lists under "needs you" (client/js/admin/needs.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsYou } from '../client/js/admin/needs.ts';
import type { AdminEmotes, AdminMusic, AdminOverview } from '../shared/protocol.ts';

const NOW = Date.UTC(2026, 11, 24);
const DAY = 86_400_000;

type Moderator = Partial<AdminOverview['moderator']>;
const overview = (m: Moderator = {}, discord: Partial<AdminOverview['discord']> | null = null) =>
  ({
    discord,
    moderator: {
      enabled: true,
      limit: { perHour: 120, perDay: 600, hour: 1, day: 1, reached: false },
      localVoices: { broken: [], unreadable: [] },
      lastError: null,
      ...m,
    },
  }) as unknown as AdminOverview;
const music = (over: Partial<AdminMusic> = {}, cookies: Partial<AdminMusic['cookies']> = {}) =>
  ({
    version: '2026.12.08',
    songs: [],
    cookies: { present: false, loggedIn: false, expiresAt: null, ...cookies },
    ...over,
  }) as unknown as AdminMusic;
const emotes = (mounted: boolean | null, errors: number) =>
  ({
    storage: { writable: true, mounted },
    emotes: Array.from({ length: 3 }, (_, i) => ({ error: i < errors })),
  }) as unknown as AdminEmotes;
const keys = (...args: Parameters<typeof needsYou>) => needsYou(...args).map((n) => n.key);

test('needs you: nothing while all is well, or not loaded yet', () => {
  assert.deepEqual(needsYou(null, null, null, NOW), []);
  assert.deepEqual(needsYou(overview(), music(), emotes(null, 0), NOW), []);
  assert.deepEqual(needsYou(overview({}, { state: 'online' }), music(), emotes(true, 0), NOW), []);
});

test('needs you: failed songs count one by one and lead to the song list', () => {
  const songs = [{ status: 'error' }, { status: 'ready' }, { status: 'error' }];
  assert.deepEqual(needsYou(null, music({ songs } as Partial<AdminMusic>), null, NOW), [
    { section: 'music', tab: 'songs', key: 'songs', vars: { n: 2 }, n: 2 },
  ]);
  assert.deepEqual(keys(null, music({ version: null }), null, NOW), ['ytdlp']);
});

test('needs you: YouTube cookies – no login, expired, today, soon, far away', () => {
  const at = (days: number) =>
    needsYou(
      null,
      music({}, { present: true, loggedIn: true, expiresAt: NOW + days * DAY }),
      null,
      NOW,
    );
  assert.deepEqual(keys(null, music({}, { present: true }), null, NOW), ['cookiesLogin']);
  assert.equal(at(-3)[0].key, 'cookiesExpired');
  assert.equal(at(0.2)[0].key, 'cookiesToday');
  assert.equal(at(5)[0].key, 'cookiesSoon');
  assert.deepEqual(at(5)[0].vars, { n: 5 });
  assert.deepEqual(at(20), []);
});

test('needs you: moderator – only while it is on, an old error is no news', () => {
  const limit = { perHour: 1, perDay: 1, hour: 1, day: 1, reached: true };
  const failed = (at: number) => ({ lastError: { at, message: 'x' } });
  assert.deepEqual(keys(overview({ limit }), null, null, NOW), ['limit']);
  assert.deepEqual(keys(overview({ limit, enabled: false }), null, null, NOW), []);
  assert.deepEqual(keys(overview(failed(NOW - 60_000)), null, null, NOW), ['moderator']);
  assert.deepEqual(keys(overview(failed(NOW - 2 * DAY)), null, null, NOW), []);
  const localVoices = { broken: ['a.onnx'], unreadable: ['b.onnx'] };
  const [voices] = needsYou(overview({ localVoices } as Moderator), null, null, NOW);
  assert.deepEqual([voices.key, voices.n], ['voices', 2]);
});

test('needs you: Discord and emotes', () => {
  const discord = { state: 'error', publicUrlMissing: true } as const;
  assert.deepEqual(keys(overview({}, discord), null, null, NOW), ['discord', 'publicUrl']);
  assert.deepEqual(keys(null, null, emotes(false, 2), NOW), ['emotesMount', 'emotesBroken']);
});

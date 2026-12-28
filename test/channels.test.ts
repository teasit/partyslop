// Release channels: beta games are only offered in the beta channel (:beta, dev) or with BETA_GAMES=1;
// a public server (PUBLIC_SERVER=1) only offers the games released for it;
// the version shows in the lobby's corner there too (or with SHOW_VERSION=1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allGames, enabledGames } from '../server/games/index.ts';
import { adminReq, startServer, openHost, type Msg } from './helpers.ts';

// The games out of beta. Listed instead of the beta ones on purpose: a new game starts in beta and
// so doesn't touch this file (no conflicts between parallel game branches) – only taking a game
// out of beta adds it here.
const STABLE = [
  'quiz',
  'poker',
  'songs',
  'whoami',
  'bluff',
  'price',
  'draw',
  'taboo',
  'geo',
  'durak',
  'quip',
  'memory',
  'salad',
  'rap',
  'muehle',
  'mutter',
  'besiedeln',
  'zeitstrahl',
  'snake',
  'tretstart',
  'kanu',
  'blast',
  'kart',
];
const BETA = [...allGames.keys()].filter((id) => !STABLE.includes(id));

test('every game outside STABLE is flagged beta – new games start in beta', () => {
  for (const id of STABLE) assert.ok(allGames.has(id), `${id} (in STABLE) exists`);
  for (const g of allGames.values())
    assert.equal(!!g.beta, !STABLE.includes(g.id), `${g.id}: beta flag`);
});

test('enabledGames leaves out beta games unless they are on', () => {
  const stable = enabledGames(false);
  for (const id of BETA) assert.ok(!stable.has(id), `${id} hidden`);
  assert.ok(stable.has('quiz'));
  assert.equal(enabledGames(true).size, allGames.size);
});

test('public server: only the games released for it, never a beta game by accident', () => {
  const open = enabledGames(true, true);
  assert.ok(open.has('quiz') && open.has('kart'));
  // songs belong to others, look and name are close to a known board game, real companies are named
  for (const id of ['songs', 'besiedeln', 'tretstart']) assert.ok(!open.has(id), `${id} is off`);
  for (const g of open.values()) assert.equal(g.public, true, g.id);
  assert.ok([...enabledGames(false, true).values()].every((g) => !g.beta));
});

async function lobbyGames(env: Record<string, string>) {
  return (await lobbyRoom(env)).games as { id: string; beta: boolean }[];
}

async function lobbyRoom(env: Record<string, string>) {
  const srv = await startServer({ env });
  try {
    const host = await openHost(srv);
    const room = await host.wait((m: Msg) => m.t === 'room');
    host.close();
    return room;
  } finally {
    await srv.stop();
  }
}

test(
  'stable channel: no beta games in the lobby, BETA_GAMES=1 brings them back with the badge flag',
  { timeout: 30_000 },
  async () => {
    const stable = await lobbyGames({ RELEASE_CHANNEL: 'stable' });
    assert.ok(stable.length > 0);
    assert.ok(
      stable.every((g) => !g.beta && !BETA.includes(g.id)),
      'stable lobby has no beta games',
    );

    const optIn = await lobbyGames({ RELEASE_CHANNEL: 'stable', BETA_GAMES: '1' });
    assert.deepEqual(
      optIn
        .filter((g) => g.beta)
        .map((g) => g.id)
        .sort(),
      [...BETA].sort(),
    );
    assert.ok(optIn.find((g) => g.id === 'quiz')?.beta === false);
  },
);

test(
  'version in the lobby corner: on in the beta channel, off for releases, SHOW_VERSION overrides',
  { timeout: 30_000 },
  async () => {
    const beta = await lobbyRoom({ RELEASE_CHANNEL: 'beta', GIT_SHA: '0123456789abcdef' });
    assert.equal(beta.version, 'beta-0123456');
    const release = await lobbyRoom({ RELEASE_CHANNEL: 'stable', APP_VERSION: '0.9.0' });
    assert.equal(release.version, undefined);
    const releaseOn = await lobbyRoom({
      RELEASE_CHANNEL: 'stable',
      APP_VERSION: '0.9.0',
      SHOW_VERSION: '1',
    });
    assert.equal(releaseOn.version, '0.9.0');
    const betaOff = await lobbyRoom({ RELEASE_CHANNEL: 'beta', SHOW_VERSION: '0' });
    assert.equal(betaOff.version, undefined);
  },
);

test(
  'PUBLIC_SERVER=1: the lobby starts family-friendly with the released games, no music library',
  { timeout: 30_000 },
  async () => {
    const srv = await startServer({ env: { PUBLIC_SERVER: '1' } });
    try {
      const host = await openHost(srv);
      const room = await host.wait((m: Msg) => m.t === 'room');
      const ids = room.games.map((g: { id: string }) => g.id).sort();
      assert.deepEqual(ids, [...enabledGames(true, true).keys()].sort());
      assert.equal(room.rating, 'sfw');
      assert.equal(room.sfwLocked, false, 'the host may switch to 18+');
      host.close();
      const music = await adminReq(srv, 'GET', '/api/admin/music');
      assert.equal(music.status, 404);
    } finally {
      await srv.stop();
    }
    assert.equal((await lobbyRoom({})).rating, 'adult', 'self-hosted: as before');
  },
);

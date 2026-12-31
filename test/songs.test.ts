import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseSongFile,
  youtubeId,
  MusicLibrary,
  parseCookies,
  cookieSummary,
} from '../server/music.ts';
import { startServer, adminReq } from './helpers.ts';
import { TeamPlay } from '../server/kit/teamplay.ts';
import type { Config } from '../server/config.ts';
import { matches, norm } from '../server/games/songs/match.ts';
import songsGame, { slotCorrect, yearPoints } from '../server/games/songs/index.ts';
import type { Song } from '../server/music.ts';
import type { GameCtx } from '../server/types.ts';
import type { SongSettings, SongTypes } from '../shared/games/songs.ts';
import type { RankingInput } from '../shared/protocol.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('parseSongFile reads songs, sources and errors', () => {
  const s = parseSongFile(
    '@titel: X\n@icon: 📼\nQueen | Bohemian Rhapsody | 1975\nA | B | 1999 | https://youtu.be/dQw4w9WgXcQ | 42\nC | D | 1999 | lied.mp3\nKaputt | | 1990\nE | F | neun\n',
  );
  assert.equal(s.title, 'X');
  assert.equal(s.songs.length, 3);
  assert.deepEqual(s.songs[0], {
    artist: 'Queen',
    title: 'Bohemian Rhapsody',
    year: 1975,
    source: null,
    start: null,
    key: s.songs[0].key,
  });
  assert.equal(s.songs[1].start, 42);
  assert.equal(s.songs[2].source, 'lied.mp3');
  assert.equal(s.errors.length, 2);
  assert.notEqual(s.songs[0].key, s.songs[1].key);
});

test('built-in song lists are valid and unique', () => {
  // only what the song lists need (no custom folder)
  const lib = new MusicLibrary({
    musicDir: path.join(ROOT, 'mounts/music'),
    songsDir: null,
    musicMode: 'auto',
  } as unknown as Config);
  const lists = lib.loadLists();
  assert.ok(lists.length >= 2);
  const all = lists.flatMap((l) => l.songs);
  assert.ok(all.length >= 80);
  for (const l of lists) assert.deepEqual(l.errors, [], l.file);
  const keys = all.map((s) => `${s.artist}|${s.title}`.toLowerCase());
  assert.equal(new Set(keys).size, keys.length, 'no duplicates');
});

test('youtubeId understands links and ids', () => {
  assert.equal(youtubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('lied.mp3'), null);
  assert.equal(youtubeId(null), null);
});

test('fuzzy title/artist matching', () => {
  assert.ok(matches('bohemian rapsody', 'Bohemian Rhapsody'));
  assert.ok(matches('Satisfaction', "(I Can't Get No) Satisfaction"));
  assert.ok(matches('i cant get no satisfaction', "(I Can't Get No) Satisfaction"));
  assert.ok(matches('Bruno Mars', 'Mark Ronson feat. Bruno Mars', true));
  assert.ok(matches('mark ronson', 'Mark Ronson feat. Bruno Mars', true));
  assert.ok(matches('Beyonce', 'Beyoncé', true));
  assert.ok(matches('Die Ärzte', 'Die Ärzte', true));
  assert.ok(matches('teen spirit', 'Smells Like Teen Spirit') === false, 'too short partial');
  assert.ok(matches('smells like teen', 'Smells Like Teen Spirit'));
  assert.ok(!matches('mine', 'ABBA', true));
  assert.ok(!matches('a', 'ABBA', true));
  assert.ok(!matches('', 'X'));
  assert.equal(norm('The Beatles'), 'beatles');
});

test('timeline slots and year points', () => {
  const tl = [{ year: 1980 }, { year: 1990 }, { year: 2000 }];
  assert.ok(slotCorrect(tl, 0, 1975));
  assert.ok(!slotCorrect(tl, 0, 1985));
  assert.ok(slotCorrect(tl, 1, 1985));
  assert.ok(slotCorrect(tl, 1, 1990), 'same year counts on both sides');
  assert.ok(slotCorrect(tl, 2, 1990));
  assert.ok(slotCorrect(tl, 3, 2010));
  assert.ok(!slotCorrect(tl, 3, 1999));
  assert.ok(slotCorrect([], 0, 1999));
  assert.deepEqual([0, 1, 2, 3, 5, 6].map(yearPoints), [5, 3, 2, 2, 1, 0]);
});

test('downloaded songs come first, the TV gets the first clip during the intro', () => {
  const song = (key: string, source: string | null): Song => ({
    key,
    artist: key,
    title: key,
    year: 2000,
    source,
    start: null,
  });
  // y* stream from YouTube, f* are files, "none" can't be played at all
  const songs = [
    song('y1', 'dQw4w9WgXcQ'),
    song('f1', 'f1.mp3'),
    song('none', null),
    song('y2', 'dQw4w9WgXcQ'),
    song('f2', 'f2.mp3'),
    song('f3', 'f3.mp3'),
  ];
  const music = {
    loadLists: () => [{ id: 'l', title: 'L', icon: '🎵', custom: false, songs }],
    playable: (s: Song) =>
      s.key.startsWith('f')
        ? { type: 'file', url: `/media/songs/${s.key}.mp3`, duration: 200 }
        : s.key.startsWith('y')
          ? { type: 'youtube', videoId: 'dQw4w9WgXcQ', duration: 200 }
          : null,
  };
  const views: SongTypes['host'][] = [];
  const ctx = {
    music,
    participants: () => ['p1'],
    teams: () => [],
    content: () => ({ addPool() {}, isUsed: () => false }),
    timer: () => () => {},
    host: (v: SongTypes['host']) => views.push(v),
    player() {},
  } as unknown as GameCtx<SongTypes>;
  const settings: SongSettings = {
    mode: 'year',
    rounds: 5,
    target: 8,
    clipTime: 30,
    startAt: 'auto',
    steal: false,
    sets: ['l'],
  };
  const game = songsGame.create(ctx, settings) as unknown as { deck: Song[]; start(): void };
  const keys = game.deck.map((s) => s.key);
  assert.deepEqual(keys.slice(0, 3).sort(), ['f1', 'f2', 'f3']);
  assert.deepEqual(keys.slice(3).sort(), ['y1', 'y2']);
  game.start();
  const intro = views.at(-1)!;
  assert.equal(intro.screen, 'intro');
  assert.ok(intro.screen === 'intro' && intro.next?.source.type === 'file');
  // auto: a third into the song (200 s → 60 s), fixed when the song is drawn
  assert.equal(intro.next?.startAt, 60);
  assert.equal(game.deck.length, 4, 'the next song is no longer in the deck');
});

// ------------------------------------------------------------------ team mode

type SongMsg = SongTypes['playerMsg'];

/** A running game of team 0 (a1, a2) against team 1 (b1), every song from 2000. */
function teamGame(over: Partial<SongSettings> = {}) {
  const songs: Song[] = Array.from({ length: 20 }, (_, i) => ({
    key: `s${i}`,
    artist: `Artist ${i}`,
    title: `Title ${i}`,
    year: 2000,
    source: `s${i}.mp3`,
    start: 0,
  }));
  const teams = [
    { id: 0, name: 'Rot', color: '#f00', members: ['a1', 'a2'] },
    { id: 1, name: 'Blau', color: '#00f', members: ['b1'] },
  ];
  const pids = teams.flatMap((tm) => tm.members);
  const views = new Map<string, SongTypes['player']>();
  const offline = new Set<string>();
  const unlocked: string[] = [];
  let host!: SongTypes['host'];
  let finished: { ranking: RankingInput[]; teams?: { id: number; score: number }[] } | null = null;
  const ctx = {
    music: {
      loadLists: () => [{ id: 'l', title: 'L', icon: '🎵', custom: false, songs }],
      playable: (s: Song) => ({ type: 'file', url: `/media/songs/${s.key}.mp3`, duration: 200 }),
    },
    participants: () => pids,
    teams: () => teams,
    teamOf: (pid: string) => teams.find((tm) => tm.members.includes(pid))?.id ?? null,
    isOnline: (pid: string) => !offline.has(pid),
    isBot: () => false,
    content: () => ({ addPool() {}, isUsed: () => false, markUsed() {} }),
    timer: () => () => {},
    elapsed: () => 0,
    host: (v: SongTypes['host']) => (host = v),
    hostEvent() {},
    player: (pid: string, v: SongTypes['player']) => views.set(pid, v),
    unlock: (pid: string, id: string) => unlocked.push(`${pid}:${id}`),
    stat() {},
    moderate() {},
    save() {},
    t: (k: string) => k,
    finish: (ranking: RankingInput[], extra: { teams?: { id: number; score: number }[] } = {}) =>
      (finished = { ranking, ...extra }),
  } as unknown as GameCtx<SongTypes>;
  // the room's side of team play: every phone's message counts for its team
  const play = new TeamPlay(ctx);
  const game = songsGame.create(play.ctx, {
    mode: 'timeline',
    rounds: 5,
    target: 8,
    clipTime: 30,
    startAt: 'auto',
    steal: false,
    sets: ['l'],
    ...over,
  }) as unknown as {
    start(): void;
    skip(): void;
    song: Song;
    players: Map<string, { timeline: { year: number }[]; tokens: number; points: number }>;
    onPlayer(pid: string, msg: SongMsg): void;
    onHost(msg: { a: 'playing'; round: number }): void;
  };
  game.start();
  return {
    game,
    views,
    offline,
    unlocked,
    host: () => host,
    finished: () => finished,
    red: () => game.players.get('team0')!,
    blue: () => game.players.get('team1')!,
    send: (pid: string, msg: SongMsg) => game.onPlayer(play.act(pid)!, msg),
    /** to the next song, the clip plays */
    next() {
      game.skip();
      if (host.screen === 'listen') game.onHost({ a: 'playing', round: host.round });
    },
    listen() {
      assert.ok(host.screen === 'listen' && host.turn);
      return { ...host, turn: host.turn };
    },
  };
}

test('teams take turns: one timeline per team, only the team at turn may place', () => {
  const g = teamGame();
  assert.equal(g.game.players.size, 2, 'one entry per team');
  g.next();
  assert.equal(g.listen().turn.pid, 'team0');
  assert.equal(g.listen().rounds, 10, 'a round is one song per team');
  assert.equal(g.views.get('a1')!.screen, 'place');
  assert.equal(g.views.get('a2')!.screen, 'place');
  assert.equal(g.views.get('b1')!.screen, 'rival');

  for (const msg of [
    { a: 'place', slot: 0 },
    { a: 'buy' },
    { a: 'decade' },
    { a: 'skip' },
  ] as const)
    g.send('b1', msg);
  assert.equal(g.listen().turn.placed, null, 'the others may not answer');
  assert.equal(g.blue().tokens, 2, 'nor spend coins on it');

  g.send('b1', { a: 'name', title: g.game.song.title, artist: g.game.song.artist });
  g.send('a2', { a: 'place', slot: 1 });
  g.send('a1', { a: 'place', slot: 0 });
  assert.equal(g.listen().turn.placed, 1, "a teammate's answer counts, once");
  assert.equal(g.listen().turn.closing, true);
  g.game.skip();
  assert.equal(g.host().screen, 'reveal');
  assert.equal(g.red().timeline.length, 2);
  assert.equal(g.blue().timeline.length, 1, 'no card for the others');
  assert.equal(g.blue().tokens, 3, 'but a coin for naming the song');

  g.next();
  assert.equal(g.listen().turn.pid, 'team1');
  assert.equal(g.views.get('a1')!.screen, 'rival');
  // nobody of the blue team is there: red is at turn again
  g.game.skip();
  g.next();
  assert.equal(g.listen().turn.pid, 'team0');
  g.offline.add('b1');
  g.game.skip();
  g.next();
  assert.equal(g.listen().turn.pid, 'team0');
});

test('teams: another song costs a coin, the turn stays', () => {
  const g = teamGame();
  g.next();
  const before = g.listen();
  const song = g.game.song.key;
  g.send('a1', { a: 'skip' });
  assert.notEqual(g.game.song.key, song);
  assert.equal(g.views.get('a1')!.screen, 'wait', 'until the new clip plays');
  g.game.onHost({ a: 'playing', round: 1 });
  const after = g.listen();
  assert.equal(after.turn.pid, 'team0');
  assert.equal(after.round, before.round);
  assert.notEqual(after.key, before.key, 'the TV starts the new clip');
  assert.equal(g.red().tokens, 1);
});

test('teams: stealing (Hitster) – a coin on the right gap takes a misplaced card', () => {
  const g = teamGame({ steal: true });
  g.red().timeline = [{ year: 1980 }, { year: 1990 }, { year: 2010 }];
  g.next();
  g.send('b1', { a: 'steal', slot: 2 });
  assert.equal(g.blue().tokens, 2, 'not before the team has answered');
  g.send('a1', { a: 'place', slot: 0 });
  g.send('b1', { a: 'steal', slot: 0 });
  g.send('b1', { a: 'steal', slot: 9 });
  g.send('b1', { a: 'steal', slot: Number.NaN });
  g.send('a2', { a: 'steal', slot: 2 });
  assert.equal(g.blue().tokens, 2, 'only a free gap of the timeline');
  assert.equal(g.listen().turn.steals.length, 0, 'and not the own card');
  g.send('b1', { a: 'steal', slot: 2 });
  assert.equal(g.blue().tokens, 1);
  g.game.skip();
  assert.equal(g.red().timeline.length, 3);
  assert.equal(g.blue().timeline.length, 2, 'the card is stolen');

  // the team at turn was right (2000 next to 2000 fits on both sides): the coin is lost
  g.next();
  g.send('b1', { a: 'place', slot: 0 });
  g.send('a1', { a: 'steal', slot: 1 });
  g.game.skip();
  assert.equal(g.blue().timeline.length, 3);
  assert.equal(g.red().timeline.length, 3);
  assert.equal(g.red().tokens, 1);
});

test('teams: without the setting nobody steals', () => {
  const g = teamGame();
  g.red().timeline = [{ year: 1980 }, { year: 2010 }];
  g.next();
  g.send('a1', { a: 'place', slot: 0 });
  g.send('b1', { a: 'steal', slot: 1 });
  g.game.skip();
  assert.equal(g.blue().timeline.length, 1);
  assert.equal(g.blue().tokens, 2);
});

test('teams, year mode: points only for the team at turn, a coin for the others', () => {
  const g = teamGame({ mode: 'year' });
  g.next();
  const { title, artist } = g.game.song;
  g.send('b1', { a: 'year', value: 2000 });
  g.send('b1', { a: 'name', title, artist });
  g.send('a1', { a: 'name', title, artist });
  g.send('a1', { a: 'year', value: 2000 });
  g.game.skip();
  assert.equal(g.red().points, 7);
  assert.equal(g.red().tokens, 2);
  assert.equal(g.blue().points, 0);
  assert.equal(g.blue().tokens, 3);
});

test('teams: everybody in the winning team wins', () => {
  const g = teamGame({ target: 3 });
  g.red().timeline = [{ year: 1980 }, { year: 1990 }];
  g.next();
  g.send('a1', { a: 'place', slot: 2 });
  g.game.skip();
  const v = g.host();
  assert.ok(v.screen === 'reveal');
  assert.deepEqual(v.winners, ['team0']);
  g.game.skip();
  const end = g.finished()!;
  assert.deepEqual(end.teams, [
    { id: 0, score: 32 },
    { id: 1, score: 12 },
  ]);
  assert.deepEqual(
    end.ranking.map((r) => [r.id, r.score]),
    [
      ['a1', 32],
      ['a2', 32],
      ['b1', 12],
    ],
  );
  assert.ok(g.unlocked.includes('a2:historian'));
  assert.ok(!g.unlocked.includes('a1:song_champ'), 'only one opponent');
});

// ------------------------------------------------------------ admin: YouTube cookies + songs

const COOKIES = [
  '# Netscape HTTP Cookie File',
  '.youtube.com\tTRUE\t/\tTRUE\t1893456000\tLOGIN_INFO\tabc',
  '#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t1861920000\t__Secure-3PSID\tdef',
  '.youtube.com\tTRUE\t/\tFALSE\t0\tPREF\tf6=40000000',
  '.example.org\tTRUE\t/\tFALSE\t1893456000\tx\ty',
].join('\n');

test('cookieSummary finds the YouTube login and its expiry', () => {
  assert.equal(parseCookies(COOKIES).length, 4);
  assert.deepEqual(cookieSummary(COOKIES), {
    count: 4,
    youtube: 3,
    loggedIn: true,
    expiresAt: 1861920000 * 1000,
  });
  const anon = cookieSummary('.youtube.com\tTRUE\t/\tFALSE\t0\tPREF\tx');
  assert.equal(anon.loggedIn, false);
  assert.equal(anon.expiresAt, null);
  assert.equal(cookieSummary('no cookies here\n# comment').count, 0);
});

function tmpLibrary(mode: 'auto' | 'stream' = 'auto') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-music-'));
  const songsDir = path.join(tmp, 'songs');
  fs.mkdirSync(songsDir);
  fs.writeFileSync(
    path.join(songsDir, 'test.txt'),
    '@titel: Testliste\nDie Testband | Ein Testlied | 1975\nA | B | 1999 | lied.mp3\n',
  );
  const lib = new MusicLibrary({
    musicDir: path.join(tmp, 'music'),
    dataDir: path.join(tmp, 'data'),
    songsDir,
    musicMode: mode,
    ytdlp: '/nonexistent/yt-dlp',
  } as unknown as Config);
  return { lib, tmp };
}

test('admin: uploaded cookies are validated and stored', () => {
  const { lib, tmp } = tmpLibrary();
  assert.equal(lib.cookieInfo().present, false);
  assert.equal(lib.cookiesFile(), null);
  assert.equal(lib.setCookies('  '), 'empty');
  assert.equal(lib.setCookies('hello world'), 'format');
  assert.equal(lib.setCookies('.example.org\tTRUE\t/\tFALSE\t0\tx\ty'), 'no_youtube');

  assert.equal(lib.setCookies('.youtube.com\tTRUE\t/\tFALSE\t0\tPREF\tx'), 'ok');
  let info = lib.cookieInfo();
  assert.equal(info.present, true);
  assert.equal(info.loggedIn, false);
  assert.equal(lib.cookiesFile(), path.join(tmp, 'data', 'youtube-cookies.txt'));
  assert.equal(fs.statSync(lib.cookiesFile()!).mode & 0o777, 0o600);
  assert.ok(fs.readFileSync(lib.cookiesFile()!, 'utf8').startsWith('# Netscape'));

  // replacing them
  assert.equal(lib.setCookies(COOKIES), 'ok');
  info = lib.cookieInfo();
  assert.equal(info.loggedIn, true);

  assert.equal(lib.removeCookies(), true);
  assert.equal(lib.removeCookies(), false);
  assert.equal(lib.cookieInfo().present, false);
  assert.equal(lib.cookiesFile(), null);
});

test('admin: songs list their state, a picked video replaces the found one', () => {
  const { lib } = tmpLibrary('stream');
  const m = lib.admin();
  assert.equal(m.lists.find((l) => l.title === 'Testliste')?.total, 2);
  assert.ok(m.songs.length > 2, 'the built-in lists too');
  const mine = m.songs.find((s) => s.artist === 'Die Testband')!;
  assert.equal(mine.list, 'Testliste');
  assert.equal(mine.play, null);
  assert.equal(mine.status, 'pending');

  assert.equal(lib.songAction('nope', 'retry'), 'not_found');
  assert.equal(lib.songAction(mine.key, 'video', 'not a video'), 'bad_video');
  assert.equal(
    lib.songAction(mine.key, 'video', 'https://www.youtube.com/watch?v=fJ9rUzIMcZQ'),
    'ok',
  );
  const after = lib.admin().songs.find((s) => s.key === mine.key)!;
  assert.equal(after.videoId, 'fJ9rUzIMcZQ');
  assert.equal(after.manual, true);
  assert.equal(after.play, 'youtube');

  // searching again forgets the picked video
  assert.equal(lib.songAction(mine.key, 'redownload'), 'ok');
  const again = lib.admin().songs.find((s) => s.key === mine.key)!;
  assert.equal(again.videoId, null);
  assert.equal(again.manual, false);
});

test('admin API: music panel data and cookie upload', async () => {
  const srv = await startServer();
  try {
    const m = await adminReq(srv, 'GET', '/api/admin/music');
    assert.equal(m.status, 200);
    assert.equal(m.json.version, null, 'no yt-dlp in the tests');
    assert.ok(m.json.songs.length > 0);
    assert.equal(m.json.cookies.present, false);

    const bad = await adminReq(srv, 'POST', '/api/admin/music/cookies', { text: 'nope' });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'format');
    const ok = await adminReq(srv, 'POST', '/api/admin/music/cookies', { text: COOKIES });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.cookies.present, true);
    assert.equal(ok.json.cookies.loggedIn, true);

    // changing requests need JSON (no cross-site forms)
    const form = await fetch(`${srv.H}/api/admin/music/cookies`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'text/plain' },
    });
    assert.equal(form.status, 403);
    const del = await adminReq(srv, 'DELETE', '/api/admin/music/cookies');
    assert.equal(del.status, 200);
    assert.equal((await adminReq(srv, 'GET', '/api/admin/music')).json.cookies.present, false);

    const song = m.json.songs[0];
    const r = await adminReq(srv, 'POST', '/api/admin/music/song', {
      key: song.key,
      action: 'video',
      video: 'dQw4w9WgXcQ',
    });
    assert.equal(r.status, 200);
    const s2 = (await adminReq(srv, 'GET', '/api/admin/music')).json.songs.find(
      (s: { key: string }) => s.key === song.key,
    );
    assert.equal(s2.videoId, 'dQw4w9WgXcQ');
    assert.equal(s2.manual, true);

    const stop = await adminReq(srv, 'POST', '/api/admin/music/stop', {});
    assert.equal(stop.status, 200);
    assert.deepEqual(stop.json, { ok: true, dropped: 0, aborted: 0 });
  } finally {
    await srv.stop();
  }
});

test('admin: the cookie test uses a song that failed as age-restricted', async () => {
  const { lib, tmp } = tmpLibrary();
  // a fake yt-dlp: answers -J with the URL it was asked for as the title
  const bin = path.join(tmp, 'yt-dlp');
  fs.writeFileSync(
    bin,
    '#!/bin/sh\nfor a; do u="$a"; done\nprintf \'{"title":"%s","formats":[{"format_id":"141"}]}\' "$u"\n',
    { mode: 0o755 },
  );
  lib.config.ytdlp = bin;
  lib.version = 'fake';
  lib.db.a = { status: 'ready', attempts: 1, videoId: 'aaaaaaaaaaa' };
  lib.db.b = {
    status: 'error',
    attempts: 2,
    videoId: 'bbbbbbbbbbb',
    error:
      'ERROR: [youtube] bbbbbbbbbbb: Sign in to confirm your age. This video may be inappropriate',
  };
  const r = await lib.testCookies();
  assert.equal(r.ok, true);
  assert.equal(r.ageCheck, true);
  assert.equal(r.premium, true);
  assert.match(r.videoTitle!, /bbbbbbbbbbb/);

  delete lib.db.b;
  const plain = await lib.testCookies();
  assert.equal(plain.ageCheck, false);
  assert.match(plain.videoTitle!, /aaaaaaaaaaa/);
});

test('admin stop: the queue empties, running downloads are killed and stay pending', async () => {
  const { lib, tmp } = tmpLibrary('auto');
  // a fake yt-dlp that hangs like a slow download and leaves a .part file behind
  const bin = path.join(tmp, 'yt-dlp');
  fs.writeFileSync(
    bin,
    '#!/bin/sh\nfor a; do case "$p" in -o) o="$a";; esac; p="$a"; done\n' +
      'touch "$(echo "$o" | sed "s/%(ext)s/m4a.part/")"\nexec sleep 30\n',
    { mode: 0o755 },
  );
  lib.config.ytdlp = bin;
  lib.version = 'fake';
  const songs = lib.allSongs().filter((s) => !lib.localFile(s));
  assert.ok(songs.length > 3);
  lib.ensure(songs);
  assert.equal(lib.running, 2);
  assert.equal(lib.queue.length, songs.length - 2);
  const running = songs.slice(0, 2);
  // wait until both fake downloads have started (their .part files exist)
  const part = (s: { key: string }) => path.join(lib.dir, `${s.key}.m4a.part`);
  for (let i = 0; i < 100 && !running.every((s) => fs.existsSync(part(s))); i++)
    await new Promise((r) => setTimeout(r, 20));
  assert.ok(running.every((s) => fs.existsSync(part(s))));

  const t0 = Date.now();
  assert.deepEqual(lib.stop(), { dropped: songs.length - 2, aborted: 2 });
  assert.equal(lib.queue.length, 0);
  for (let i = 0; i < 100 && lib.running; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(lib.running, 0, 'the yt-dlp processes were killed');
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(lib.queued.size, 0);
  for (const s of running) {
    assert.equal(lib.status(s), 'pending', 'no error for a stopped download');
    assert.equal(lib.entry(s)?.attempts, 0);
    assert.equal(fs.existsSync(part(s)), false, 'the half download is removed');
  }
  assert.equal(lib.admin().queued, 0);
});

test('every yt-dlp run gets its own private copy of the cookies', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-cookies-'));
  const cookies = path.join(tmp, 'youtube-cookies.txt');
  fs.writeFileSync(
    cookies,
    '# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tx\n',
  );
  const lib = new MusicLibrary({
    musicDir: path.join(tmp, 'music'),
    dataDir: tmp,
    songsDir: null,
    musicMode: 'auto',
  } as unknown as Config);
  const copyOf = (args: string[]) => args[args.indexOf('--cookies') + 1];
  const a = copyOf(lib.baseArgs());
  const b = copyOf(lib.baseArgs());
  assert.notEqual(a, b, 'parallel runs must not share one file');
  assert.equal(fs.readFileSync(a, 'utf8'), fs.readFileSync(cookies, 'utf8'));
  assert.equal(fs.statSync(a).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(a)).mode & 0o777, 0o700);
  fs.rmSync(path.dirname(a), { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

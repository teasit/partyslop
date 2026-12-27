import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Chip reads its settings from localStorage – the tests run without a browser
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => null, setItem: () => {} },
  configurable: true,
});
// not a static import: audio.ts needs the DOM types, which the test project does not have
const AUDIO = '../client/js/common/audio.ts';
const chipModule = await import(AUDIO);
const { Chip, GENRES, PLAYLISTS, SONGS } = chipModule;

interface Playlist {
  tracks: string[];
  bars: number;
}
interface Song {
  bpm(i: number): number;
  step(a: unknown, s: number, t: number, i: number, d: number): void;
}
const playlists = PLAYLISTS as Record<string, Playlist>;
const songs = SONGS as Record<string, Song>;

const i18n = (lang: string) =>
  JSON.parse(fs.readFileSync(new URL(`../i18n/${lang}.json`, import.meta.url), 'utf8'));

test('music: every playlist track exists and every track has a name', () => {
  for (const [name, list] of Object.entries(playlists))
    for (const tr of list.tracks) assert.ok(songs[tr], `${name}: unknown track ${tr}`);
  for (const lang of ['de', 'en']) {
    const names = i18n(lang).music.tracks;
    for (const key of Object.keys(songs)) assert.ok(names[key], `${lang}: no name for ${key}`);
  }
});

test('music: every track the client asks for exists', () => {
  const dir = new URL('../client/', import.meta.url);
  const files = fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f));
  let found = 0;
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    // playMusic('x'), useMusic('x'), playMusic(c ? 'x' : 'y') and <HostIntro music="x">
    const calls = [...src.matchAll(/(?:play|use)Music\(([^)]*)\)/g)].map((m) => m[1]);
    const names = calls.flatMap((c) => [...c.matchAll(/'(\w+)'/g)].map((m) => m[1]));
    names.push(...[...src.matchAll(/\bmusic="(\w+)"/g)].map((m) => m[1]));
    for (const name of names) {
      found++;
      assert.ok(songs[name] || playlists[name], `${f}: unknown music ${name}`);
    }
  }
  assert.ok(found > 20, `only ${found} music names found – is the pattern still right?`);
});

/** Counts what a song plays in some bars at one intensity (a fake engine, no WebAudio). */
function notes(key: string, intensity: number, bars = 4) {
  let n = 0;
  const count = () => {
    n++;
  };
  const fake = { tone: count, noise: count, kick: count, musicBus: {}, pulse12: {}, pulse25: {} };
  const song = songs[key];
  const d = 60 / song.bpm(intensity) / 4;
  for (let s = 0; s < bars * 16; s++) song.step(fake, s, s * d, intensity, d);
  return n;
}

test('music: the suspense tracks build up with the stakes', () => {
  for (const key of [...playlists.stakes.tracks, ...playlists.countdown.tracks]) {
    if (key === 'tension') continue;
    const song = songs[key];
    assert.ok(song.bpm(1) > song.bpm(0), `${key}: faster at the top`);
    const calm = notes(key, 0);
    const mid = notes(key, 0.5);
    const top = notes(key, 1);
    assert.ok(calm > 0 && calm < mid && mid < top, `${key}: ${calm} < ${mid} < ${top}`);
  }
});

test('music: each round plays the next track of the rotation, never one twice in a row', () => {
  const chip = new Chip();
  const list = playlists.stakes;
  const played: string[] = [];
  // a new Music object per round, like playMusic() after the music stopped
  for (let round = 0; round < list.tracks.length * 4; round++) {
    const m = { name: 'stakes', list, track: 'stakes' };
    chip.nextTrack(m);
    played.push(m.track);
  }
  for (let i = 1; i < played.length; i++) assert.notEqual(played[i], played[i - 1]);
  // every shuffled round plays all tracks once
  for (let i = 0; i < played.length; i += list.tracks.length)
    assert.deepEqual(played.slice(i, i + list.tracks.length).sort(), [...list.tracks].sort());
});

/** What a techno track plays per bar: kicks and everything (a fake engine, no WebAudio). */
function techno(key: string, intensity: number) {
  const song = songs[key] as Song & { bars?: number };
  const kicks: number[] = [];
  const all: number[] = [];
  let bar = 0;
  const count = () => all[bar]++;
  const fake = {
    tone: count,
    noise: count,
    synth: count,
    riser: count,
    kick: count,
    punch: () => {
      kicks[bar]++;
      count();
    },
    musicBus: {},
    driveBus: {},
    pulse12: {},
    pulse25: {},
  };
  const d = 60 / song.bpm(intensity) / 4;
  for (let s = 0; s < (song.bars ?? 0) * 16; s++) {
    bar = Math.floor(s / 16);
    kicks[bar] ??= 0;
    all[bar] ??= 0;
    song.step(fake, s, s * d, intensity, d);
  }
  return { kicks, all, total: all.reduce((a, b) => a + b, 0) };
}

test('music: ten techno tracks for the action games, in the lobby too', () => {
  const rave = playlists.rave.tracks;
  assert.equal(rave.length, 10);
  for (const key of rave) assert.ok(playlists.menu.tracks.includes(key), `menu lacks ${key}`);
  for (const game of ['blast', 'horde', 'snake', 'tanks']) {
    const src = fs.readFileSync(
      new URL(`../client/games/${game}/host.tsx`, import.meta.url),
      'utf8',
    );
    assert.match(src, /useMusic\('rave'[,)]/, `${game} plays the rave playlist`);
  }
});

test('music: the techno tracks drop, build up and get hotter with the intensity', () => {
  for (const key of playlists.rave.tracks) {
    const song = songs[key] as Song & { bars?: number };
    assert.equal(song.bars, 64, `${key}: a full arrangement`);
    assert.ok(song.bpm(1) > song.bpm(0), `${key}: faster at the top`);
    const calm = techno(key, 0);
    const hot = techno(key, 1);
    // four on the floor, a breakdown without kick before the drop – unless it is hot
    assert.equal(calm.kicks[0], 4, `${key}: kick from the first bar`);
    for (const bar of [28, 29, 30, 31])
      assert.equal(calm.kicks[bar], 0, `${key}: breakdown ${bar}`);
    for (const bar of [28, 29, 30, 31]) assert.equal(hot.kicks[bar], 4, `${key}: hot ${bar}`);
    // the drop is fuller than the intro, and the top fuller than calm
    assert.ok(calm.all[40] > calm.all[0], `${key}: drop ${calm.all[40]} > intro ${calm.all[0]}`);
    assert.ok(hot.total > calm.total, `${key}: ${hot.total} > ${calm.total}`);
  }
});

/** A WebAudio stand-in that is just enough for skipping (nodes that connect and fade). */
function fakeAudio() {
  const param = () => ({
    value: 1,
    setTargetAtTime() {},
    setValueAtTime() {},
    cancelScheduledValues() {},
  });
  const node = () => ({
    gain: param(),
    curve: null,
    oversample: 'none',
    connect: (n: unknown) => n,
    disconnect() {},
  });
  return { ctx: { currentTime: 5, createGain: node, createWaveShaper: node }, node };
}

/** What a Nordic track plays per 16-step bar, and through which bus (a fake engine, no WebAudio). */
function nordic(key: string, intensity = 0) {
  const song = songs[key] as Song & { bars?: number };
  const perBar: number[] = [];
  let bar = 0;
  let total = 0;
  let inHall = 0;
  const fake = {
    musicBus: {},
    hall: {},
    driveBus: {},
    pulse12: {},
    pulse25: {},
    tone: (o: { bus?: unknown }) => count(o),
    noise: (o: { bus?: unknown }) => count(o),
    synth: (o: { bus?: unknown }) => count(o),
    riser: (o: { bus?: unknown }) => count(o),
    kick: () => count({}),
    punch: () => count({}),
  };
  function count(o: { bus?: unknown }) {
    perBar[bar] = (perBar[bar] ?? 0) + 1;
    total++;
    if (o.bus === fake.hall) inHall++;
  }
  const d = 60 / song.bpm(intensity) / 4;
  const steps = (song.bars ?? 0) * 16;
  for (let s = 0; s < steps; s++) {
    bar = Math.floor(s / 16);
    perBar[bar] ??= 0;
    song.step(fake, s, s * d, intensity, d);
  }
  return { perBar, total, inHall, seconds: steps * d };
}

test('music: ten Nordic ambience tracks for Besiedeln, calm whatever the intensity', () => {
  const list = playlists.nordic.tracks;
  assert.equal(list.length, 10);
  assert.equal(new Set(list).size, 10, 'no track twice');
  const host = fs.readFileSync(
    new URL('../client/games/besiedeln/host.tsx', import.meta.url),
    'utf8',
  );
  assert.match(host, /useMusic\(.*'nordic'\)/, 'Besiedeln plays the Nordic playlist');
  for (const key of list) {
    const song = songs[key] as Song & { bars?: number };
    assert.ok(song.bars, `${key}: a written-out arrangement`);
    assert.equal(song.bpm(0), song.bpm(1), `${key}: one tempo`);
    assert.ok(song.bpm(0) <= 90, `${key}: slow`);
    assert.equal(
      nordic(key, 1).total,
      nordic(key, 0).total,
      `${key}: the intensity changes nothing`,
    );
  }
});

test('music: the Nordic tracks swell in, never fall silent, fade out, in a hall', () => {
  for (const key of playlists.nordic.tracks) {
    const { perBar, total, inHall, seconds } = nordic(key);
    assert.ok(seconds > 120 && seconds < 240, `${key}: ${Math.round(seconds)} s`);
    const busiest = Math.max(...perBar);
    const n = perBar.length;
    assert.ok(perBar[0] < busiest / 2, `${key}: a quiet start (${perBar[0]} of ${busiest})`);
    assert.ok(perBar[n - 1] < busiest / 2, `${key}: a quiet end (${perBar[n - 1]} of ${busiest})`);
    // something new at least every other bar (long notes ring on in between)
    for (let b = 0; b + 1 < n - 2; b++)
      assert.ok(perBar[b] + perBar[b + 1] > 0, `${key}: silent in bars ${b} and ${b + 1}`);
    assert.ok(inHall > total * 0.6, `${key}: ${inHall} of ${total} notes in the hall`);
  }
});

test('music: ten electric ambience tracks for Besiedeln on Mars, calm whatever the intensity', () => {
  const list = playlists.mars.tracks;
  assert.equal(list.length, playlists.nordic.tracks.length, 'as many as the island has');
  assert.equal(new Set(list).size, 10, 'no track twice');
  for (const key of list) assert.ok(!playlists.nordic.tracks.includes(key), `${key}: its own`);
  const host = fs.readFileSync(
    new URL('../client/games/besiedeln/host.tsx', import.meta.url),
    'utf8',
  );
  assert.match(host, /useMusic\(\S+ === 'mars' \? 'mars' :/, 'Mars plays the Mars playlist');
  for (const key of list) {
    const song = songs[key] as Song & { bars?: number };
    assert.ok(song.bars, `${key}: a written-out arrangement`);
    assert.equal(song.bpm(0), song.bpm(1), `${key}: one tempo`);
    assert.ok(song.bpm(0) <= 90, `${key}: slow`);
    assert.equal(
      nordic(key, 1).total,
      nordic(key, 0).total,
      `${key}: the intensity changes nothing`,
    );
  }
});

test('music: the Mars tracks swell in, never fall silent, fade out, in a hall', () => {
  for (const key of playlists.mars.tracks) {
    const { perBar, total, inHall, seconds } = nordic(key);
    assert.ok(seconds > 120 && seconds < 240, `${key}: ${Math.round(seconds)} s`);
    const busiest = Math.max(...perBar);
    const n = perBar.length;
    assert.ok(perBar[0] < busiest / 2, `${key}: a quiet start (${perBar[0]} of ${busiest})`);
    assert.ok(perBar[n - 1] < busiest / 2, `${key}: a quiet end (${perBar[n - 1]} of ${busiest})`);
    for (let b = 0; b + 1 < n - 2; b++)
      assert.ok(perBar[b] + perBar[b + 1] > 0, `${key}: silent in bars ${b} and ${b + 1}`);
    assert.ok(inHall > total * 0.6, `${key}: ${inHall} of ${total} notes in the hall`);
  }
});

/** What a puzzle track plays per 16-step bar, and through which bus (a fake engine, no WebAudio). */
function puzzle(key: string, intensity = 0) {
  const song = songs[key] as Song & { bars?: number };
  const perBar: number[] = [];
  let bar = 0;
  let total = 0;
  let inRoom = 0;
  const fake = {
    musicBus: {},
    room: {},
    hall: {},
    driveBus: {},
    pulse12: {},
    pulse25: {},
    tone: (o: { bus?: unknown }) => count(o),
    noise: (o: { bus?: unknown }) => count(o),
    synth: (o: { bus?: unknown; freq: number; vol?: number }) => {
      assert.ok(Number.isFinite(o.freq) && o.freq > 20 && o.freq < 12000, `${key}: ${o.freq} Hz`);
      assert.ok((o.vol ?? 0) > 0 && (o.vol ?? 0) < 1, `${key}: level ${o.vol}`);
      count(o);
    },
    riser: (o: { bus?: unknown }) => count(o),
    kick: () => count({}),
    punch: () => count({}),
  };
  function count(o: { bus?: unknown }) {
    perBar[bar] = (perBar[bar] ?? 0) + 1;
    total++;
    if (o.bus === fake.room) inRoom++;
  }
  const d = 60 / song.bpm(intensity) / 4;
  const steps = Math.round((song.bars ?? 0) * 16);
  for (let s = 0; s < steps; s++) {
    bar = Math.floor(s / 16);
    perBar[bar] ??= 0;
    song.step(fake, s, s * d, intensity, d);
  }
  return { perBar, total, inRoom, seconds: steps * d };
}

test('music: fifteen smooth thinking tracks for the puzzle games – jazz, lofi and puzzle café', async () => {
  const mod = await import('../client/js/common/music-puzzle.ts');
  for (const genre of [mod.PUZZLE_JAZZ, mod.PUZZLE_LOFI, mod.PUZZLE_CAFE])
    assert.equal(genre.length, 5);
  const list = playlists.puzzle.tracks;
  assert.equal(list.length, 15);
  assert.equal(new Set(list).size, 15, 'no track twice');
  for (const game of ['muehle', 'memory', 'draw', 'halbe']) {
    const src = fs.readFileSync(
      new URL(`../client/games/${game}/host.tsx`, import.meta.url),
      'utf8',
    );
    assert.match(src, /useMusic\('puzzle'/, `${game} plays the puzzle playlist`);
    assert.match(src, /music="puzzle"/, `${game}: its intro too`);
    assert.doesNotMatch(src, /(play|use)Music\('thinking'/, `${game}: no other thinking music`);
  }
  for (const key of list) {
    const song = songs[key] as Song & { bars?: number };
    assert.ok(song.bars, `${key}: a written-out arrangement`);
    assert.equal(song.bpm(0), song.bpm(1), `${key}: one tempo`);
    assert.ok(song.bpm(0) >= 60 && song.bpm(0) <= 160, `${key}: ${song.bpm(0)} bpm`);
    assert.equal(puzzle(key, 1).total, puzzle(key, 0).total, `${key}: calm at any intensity`);
  }
});

test('music: the puzzle tracks last a while, never fall silent and play in a room', () => {
  for (const key of playlists.puzzle.tracks) {
    const { perBar, total, inRoom, seconds } = puzzle(key);
    assert.ok(seconds > 90 && seconds < 240, `${key}: ${Math.round(seconds)} s`);
    // the last bar may only ring out
    for (let b = 0; b < perBar.length - 1; b++)
      assert.ok(perBar[b] > 0, `${key}: silent in bar ${b}`);
    assert.ok(inRoom > total * 0.4, `${key}: ${inRoom} of ${total} notes in the room`);
  }
});

test('music: every genre of the menu has tracks and a name, every track its own length', async () => {
  const { MUSIC_GENRES, DEFAULT_GENRES, knownGenres } = await import('../shared/music-genres.ts');
  const genres = GENRES as Record<string, string[]>;
  assert.deepEqual(Object.keys(genres), [...MUSIC_GENRES]);
  assert.ok(MUSIC_GENRES.length <= 10, 'the ticks fit into the 🔊 panel');
  const all = Object.values(genres).flat();
  assert.deepEqual(playlists.menu.tracks, all);
  assert.equal(new Set(all).size, all.length, 'no track in two genres');
  for (const [genre, tracks] of Object.entries(genres)) {
    assert.ok(tracks.length >= 4, `${genre}: ${tracks.length} tracks`);
    // the chiptunes have the menu's 40 bars, the others end where they are written to end
    if (genre !== 'chiptune')
      for (const key of tracks) assert.ok((songs[key] as { bars?: number }).bars, `${key}: bars`);
    for (const lang of ['de', 'en']) assert.ok(i18n(lang).music.genres[genre], `${lang}: ${genre}`);
  }
  assert.ok(!DEFAULT_GENRES.includes('ambient'));
  assert.deepEqual(knownGenres(['lofi', 'polka', 'techno', 'lofi', 7]), ['techno', 'lofi']);
  assert.deepEqual(knownGenres('techno'), []);
});

test('music: the party and podium tracks play through, the same at any intensity', async () => {
  const mod = await import('../client/js/common/music-party.ts');
  for (const key of Object.keys(mod.PARTY_SONGS)) {
    const { perBar, total, seconds } = puzzle(key);
    assert.ok(seconds > 75 && seconds < 200, `${key}: ${Math.round(seconds)} s`);
    // the last bar may only ring out
    for (let b = 0; b < perBar.length - 1; b++)
      assert.ok(perBar[b] > 0, `${key}: silent in bar ${b}`);
    assert.equal(puzzle(key, 1).total, total, `${key}: the same at any intensity`);
  }
  // the podium: a rotation of several tunes. No track may be called like its playlist – a phone
  // that follows the TV by track name would play the playlist
  assert.ok(playlists.victory.tracks.length >= 6);
  for (const name of Object.keys(playlists)) assert.ok(!songs[name], `${name}: song and playlist`);
});

test('music: every race track of Vollgas has its own tunes, faster from lap to lap', async () => {
  const { TRACK_IDS, getTrack } = await import('../shared/games/kart/tracks.ts');
  const { KART_SONGS } = await import('../client/js/common/music-kart.ts');
  const lists = TRACK_IDS.map((id) => getTrack(id).def.music);
  assert.equal(new Set(lists).size, TRACK_IDS.length, 'no two tracks share a playlist');
  const all = lists.flatMap((name) => {
    assert.ok(playlists[name], `unknown playlist ${name}`);
    assert.ok(playlists[name].tracks.length >= 3, `${name}: a change from race to race`);
    return playlists[name].tracks;
  });
  assert.equal(new Set(all).size, all.length, 'every tune belongs to one track');
  for (const key of all) {
    const song = songs[key];
    // the menu and the start of a race play it as it is written, the last lap is faster
    assert.equal(song.bpm(0.45), song.bpm(0), `${key}: starts at its own tempo`);
    assert.ok(song.bpm(0.95) > song.bpm(0) * 1.05, `${key}: the last lap`);
  }
  for (const key of Object.keys(KART_SONGS)) {
    assert.ok(all.includes(key), `${key} is played`);
    const { perBar, total, seconds } = puzzle(key);
    assert.ok(seconds > 75 && seconds < 200, `${key}: ${Math.round(seconds)} s`);
    // the last bar may only ring out
    for (let b = 0; b < perBar.length - 1; b++)
      assert.ok(perBar[b] > 0, `${key}: silent in bar ${b}`);
    assert.equal(puzzle(key, 1).total, total, `${key}: the same notes at any intensity`);
  }
});

test('music: chord symbols, voicings and melodies of the puzzle tracks', async () => {
  const { parseChord, parseChart, voicing, phrase } =
    await import('../client/js/common/audio/arranger.ts');
  assert.deepEqual(parseChord('E7/G#'), { root: 4, bass: 8, intervals: [0, 4, 7, 10] });
  assert.equal(parseChord('Bbm6').root, 10);
  assert.throws(() => parseChord('H7'));
  assert.throws(() => parseChord('Cxyz'));
  // two chords share a bar
  assert.deepEqual(
    parseChart('Fmaj7 | Am7 D7').map((bar) => bar.length),
    [1, 2],
  );
  // Dm9 without its root: F A C E from E3 up
  assert.deepEqual(voicing(parseChord('Dm9'), 52), [52, 53, 57, 60]);
  // a triad keeps its root
  assert.deepEqual(voicing(parseChord('C'), 55), [55, 60, 64]);
  assert.deepEqual(phrase('C5 - . E5').notes, [
    [0, 72, 2],
    [3, 76, 1],
  ]);
});

test('sound: the TV passes its named sound effects on, the phone plays them by name', async () => {
  const { SFX_NAMES } = await import('../shared/protocol.ts');
  const chip = new Chip();
  // every name the server lets through is a sound effect of the engine
  for (const name of SFX_NAMES) assert.equal(typeof chip[name], 'function', name);
  const relayed: [string, number[]][] = [];
  const stop = chip.relaySfx(SFX_NAMES, (name: string, args: number[]) =>
    relayed.push([name, args]),
  );
  chip.tick(true);
  chip.cashIn(500, 10, 'extra');
  chip.ding();
  // nothing plays without unlock(), but everything is passed on – numbers only, at most two
  assert.deepEqual(relayed, [
    ['tick', [1]],
    ['cashIn', [500, 10]],
    ['ding', []],
  ]);
  assert.equal(chip.cashIn(500, 10), 0, 'the wrapped method still returns its result');
  stop();
  chip.ding();
  assert.equal(relayed.length, 4, 'stopped: nothing more is passed on');
  assert.ok(!Object.hasOwn(chip, 'ding'), 'the class method is back');

  // the phone: only known names, only numbers
  const calls: [string, unknown[]][] = [];
  const phone = new Chip();
  phone.tick = (...a: unknown[]) => calls.push(['tick', a]);
  phone.playSfx(SFX_NAMES, 'tick', [1, 2, 3]);
  phone.playSfx(SFX_NAMES, 'unlock', []);
  phone.playSfx(SFX_NAMES, 'constructor', []);
  phone.playSfx(SFX_NAMES, 'tick', [Number.NaN]);
  assert.deepEqual(calls, [
    ['tick', [1, 2]],
    ['tick', [0]],
  ]);
});

test('sound: music and sound effects each have a volume, the phone keeps its own settings', () => {
  const store = new Map<string, string>();
  const saved = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
    configurable: true,
  });
  try {
    store.set('pp_sfx_vol', '0.3');
    const tv = new Chip();
    assert.equal(tv.sfxMuted, false);
    assert.equal(tv.musicMuted, false);
    assert.equal(tv.sfxLevel, 0.3);
    let changes = 0;
    tv.onVolumeChange(() => changes++);
    tv.setSfxLevel(0.8);
    tv.setSfxMuted(true);
    assert.equal(changes, 2, 'the sound effect slider and switch tell the listeners too');
    assert.equal(tv.sfxVol, 0);
    assert.equal(store.get('pp_sfx_vol'), '0.8');

    // the phone: muted until the player turns it on, and not the TV's settings
    const phone = new Chip();
    phone.storeAs('pp_phone_', { muted: true });
    assert.equal(phone.musicMuted, true);
    assert.equal(phone.sfxMuted, true);
    assert.equal(phone.sfxLevel, 1);
    phone.setMusicMuted(false);
    phone.setMusicLevel(0.4);
    assert.equal(store.get('pp_phone_muted_music'), '0');
    assert.equal(store.get('pp_phone_music_vol'), '0.4');
    assert.equal(store.get('pp_muted_music'), undefined, 'the TV setting stays as it was');
    const again = new Chip();
    again.storeAs('pp_phone_', { muted: true });
    assert.equal(again.musicMuted, false);
    assert.equal(again.sfxMuted, true);
    assert.equal(again.musicLevel, 0.4);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: saved, configurable: true });
  }
});

test('sound: the TV tells the phones what it is going to play before its sound is unlocked', () => {
  const chip = new Chip();
  let changes = 0;
  chip.onTrackChange(() => changes++);
  chip.playMusic('menu');
  assert.equal(chip.wanted, 'menu');
  assert.equal(chip.currentTrack, null, 'nothing plays yet');
  assert.equal(changes, 1);
  chip.playMusic('menu');
  assert.equal(changes, 1, 'the same music again: no change');
  chip.fadeOutMusic();
  assert.equal(chip.wanted, null, 'faded out before it started: not wanted any more');
  assert.equal(changes, 2);
});

test('music: a tap wakes the audio that the phone stopped (suspended or interrupted)', async () => {
  // Safari on iPhone/iPad: a call, Discord voice or the lock screen "interrupts" the context –
  // the 🎵 button (unlock) must resume it, not only a "suspended" one
  const { wakeAudio } = await import('../client/js/common/audio-wake.ts');
  for (const state of ['suspended', 'interrupted', 'running', 'closed']) {
    let resumed = 0;
    const ctx = { state, resume: async () => void resumed++ };
    const chip = new Chip();
    chip.ctx = ctx;
    chip.unlock();
    wakeAudio(ctx);
    const wake = state === 'suspended' || state === 'interrupted';
    assert.equal(resumed, wake ? 2 : 0, `${state}: ${wake ? 'resumed' : 'left alone'}`);
  }
  // a refused resume (no user gesture) is no error: the next tap tries again
  wakeAudio({ state: 'interrupted', resume: () => Promise.reject(new Error('NotAllowedError')) });
});

test('music: the end of a tap starts the sound too (iPhone and iPad refuse pointerdown)', async () => {
  // Safari on a touch screen lets sound start only at the end of a tap: listening to pointerdown
  // alone left the phones and an iPad TV silent
  const { onGesture, GESTURE_EVENTS } = await import('../client/js/common/audio-wake.ts');
  for (const ev of ['pointerup', 'touchend', 'pointerdown', 'keydown'])
    assert.ok((GESTURE_EVENTS as readonly string[]).includes(ev), `${ev} counts as a gesture`);
  const target = new EventTarget();
  let calls = 0;
  const off = onGesture(() => calls++, target);
  for (const ev of GESTURE_EVENTS) target.dispatchEvent(new Event(ev));
  assert.equal(calls, GESTURE_EVENTS.length);
  off();
  target.dispatchEvent(new Event('pointerup'));
  assert.equal(calls, GESTURE_EVENTS.length, 'removed');
  // every page that starts sound on a tap goes through onGesture, none listens to pointerdown alone
  for (const file of ['js/player/main.ts', 'js/host/main.ts', 'js/common/attention-fallback.ts']) {
    const src = fs.readFileSync(new URL(`../client/${file}`, import.meta.url), 'utf8');
    assert.match(src, /onGesture\(/, `${file} uses onGesture`);
  }
});

test('music: the sound plays through Silent Mode on iPhone and iPad while it is on', async () => {
  // Safari plays Web Audio as "ambient": Silent Mode muted the game entirely
  const { playThroughSilentMode } = await import('../client/js/common/audio-wake.ts');
  playThroughSilentMode(true, {}); // other browsers: no audioSession, nothing happens
  playThroughSilentMode(true, undefined);
  const nav = { audioSession: { type: 'auto' } };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
  try {
    const chip = new Chip();
    chip.setMusicMuted(true);
    chip.setSfxMuted(true);
    assert.equal(nav.audioSession.type, 'auto', 'before the sound started: left alone');
    const { ctx, node } = fakeAudio();
    chip.ctx = Object.assign(ctx, { state: 'running' });
    // what unlock() sets up
    chip.sfxBus = node();
    chip.unlock();
    assert.equal(nav.audioSession.type, 'auto', 'all muted: other apps keep the audio');
    chip.setMusicMuted(false);
    assert.equal(nav.audioSession.type, 'playback', 'music on: through Silent Mode');
    chip.setMusicMuted(true);
    assert.equal(nav.audioSession.type, 'auto');
    chip.setSfxMuted(false);
    assert.equal(nav.audioSession.type, 'playback', 'sound effects on too');
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
});

test('music: five tracks for every age of Epochenschlacht, the future plays the techno', async () => {
  const mod = await import('../client/js/common/music-ages.ts');
  const ages = ['stoneAge', 'medieval', 'gunpowder', 'modern'];
  assert.deepEqual(Object.keys(mod.AGE_PLAYLISTS), ages);
  const all = new Set<string>();
  for (const age of ages) {
    const list = playlists[age].tracks;
    assert.equal(list.length, 5, `${age}: five tracks`);
    for (const key of list) {
      assert.ok(!all.has(key), `${key} only once`);
      all.add(key);
      // every bar plays something, at sane pitches and levels (checked in puzzle())
      const { perBar, seconds } = puzzle(key);
      assert.equal(perBar.length, mod.AGE_BARS, `${key}: ${mod.AGE_BARS} bars`);
      perBar.forEach((n, bar) => assert.ok(n > 0, `${key}: bar ${bar} is not silent`));
      assert.ok(seconds > 60 && seconds < 150, `${key}: ${Math.round(seconds)} s`);
    }
  }
  const src = fs.readFileSync(new URL('../client/games/epochen/host.tsx', import.meta.url), 'utf8');
  for (const name of [...ages, 'rave'])
    assert.ok(src.includes(`'${name}'`), `epochen plays ${name}`);
  assert.match(src, /switchMusic\(/, 'an age-up changes the music like a skip');
});

test('music: the host screen in a page plays on the page’s engine, only where the sound is made', () => {
  const chip = new Chip();
  const frame = () => {
    const gone: (() => void)[] = [];
    return { win: { addEventListener: (_e: string, fn: () => void) => gone.push(fn) }, gone };
  };
  const a = frame();
  const view = chip.shareWith(a.win, ['ding', 'tick']);
  // a PC next to a TV: the TV's music and sound effects count, not the picture's
  let dings = 0;
  chip.tone = () => dings++;
  chip.seq = () => dings++;
  chip.ctx = fakeAudio().ctx;
  chip.ctx.state = 'running';
  view.playMusic('menu');
  view.ding();
  assert.equal(chip.wanted, null);
  assert.equal(dings, 0);
  chip.ctx = null;
  // no TV: this device makes the sound – the same engine, the same volume
  // (the TV went while the picture was on: what it asked for last starts by itself)
  chip.leads = true;
  assert.equal(chip.wanted, 'menu');
  view.playMusic('menu');
  view.setIntensity(0.7);
  assert.equal(chip.wanted, 'menu');
  assert.equal(chip.intensity, 0.7);
  chip.musicLevel = 0.3;
  assert.equal(view.musicLevel, 0.3);
  // the frame passes its own sound effects on, not the page's clicks
  const relayed: string[] = [];
  view.relaySfx(['ding', 'tick'], (name: string) => relayed.push(name));
  view.ding();
  chip.tick();
  assert.deepEqual(relayed, ['ding']);
  // the frame goes: its music and its subscriptions with it
  let heard = 0;
  view.onTrackChange(() => heard++);
  for (const fn of a.gone) fn();
  assert.equal(chip.wanted, null);
  heard = 0;
  chip.playMusic('lobby');
  assert.equal(heard, 0);
});

test('every: without workers it falls back to an interval and stops', async () => {
  const { every } = await import('../client/js/common/every.ts');
  let n = 0;
  const stop = every(5, () => n++);
  await new Promise((r) => setTimeout(r, 40));
  stop();
  const seen = n;
  assert.ok(seen > 0, 'it ticked');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(n, seen, 'nothing after stop');
});

// ------------------------------------------------------------- the music player (<audio> elements)
// The music is pre-rendered (npm run music) and plays in <audio> elements (music-player.ts). These
// tests run the engine on fake elements and a fake clock, with a manifest made from the render plan
// (the files themselves are not needed: the real ones play in test/browser.test.ts).

// (not static imports: browser code, see AUDIO above)
const PLAN_MODULE = '../client/js/common/audio/plan.ts';
const PLAYER_MODULE = '../client/js/common/audio/music-player.ts';
const PLAN = await import(PLAN_MODULE);
const PLAYER = await import(PLAYER_MODULE);
const { BREATH, CUT, DRIFT, HOLD, HYSTERESIS, POOL, PRELOAD, XFADE } = PLAYER;

interface Render {
  variant: string;
  from: number;
  bpm: number;
  loopStart: number;
  loopEnd: number;
  duration: number;
  files: Record<'opus' | 'aac', { name: string; bytes: number }>;
}
interface Manifest {
  bpmAt: number[];
  tracks: Record<string, { bpm: number[]; renders: Render[] }>;
}

/** A manifest as `npm run music` writes it, from the render plan (every tail 1 s). */
function manifest(): Manifest {
  const tracks: Manifest['tracks'] = {};
  for (const p of PLAN.planAll()) {
    const t = (tracks[p.track] ??= { bpm: PLAN.trackBpm(p.track), renders: [] });
    const base = p.variant === 'main' ? p.track : `${p.track}.${p.variant}`;
    t.renders.push({
      variant: p.variant,
      intensity: p.intensity,
      from: p.from,
      bpm: p.bpm,
      steps: p.steps,
      bars: p.bars,
      loopStart: p.loopStart,
      loopEnd: p.loopEnd,
      tail: 1,
      duration: p.loopEnd + 1,
      peak: -10,
      hash: 'h',
      input: 'i',
      files: { opus: { name: `${base}.webm`, bytes: 1 }, aac: { name: `${base}.m4a`, bytes: 1 } },
    } as Render);
  }
  const formats = [
    { id: 'opus', ext: 'webm', mime: 'audio/webm; codecs="opus"', kbps: 96 },
    { id: 'aac', ext: 'm4a', mime: 'audio/mp4; codecs="mp4a.40.2"', kbps: 128 },
  ];
  return {
    version: 1,
    rate: 48000,
    channels: 2,
    gain: 1,
    formats,
    bpmAt: PLAN.BPM_AT,
    tracks,
  } as Manifest;
}
const MANIFEST = manifest();
const render = (track: string, variant = 'main') =>
  MANIFEST.tracks[track].renders.find((r) => r.variant === variant)!;
const bpm = (track: string, i: number) =>
  PLAYER.bpmAt(MANIFEST.tracks[track], MANIFEST.bpmAt, i) as number;

/** An <audio> element that plays by the fake clock (iOS: its volume can't be set). */
class FakeEl {
  private _src = '';
  private _t = 0;
  private _vol = 1;
  paused = true;
  ended = false;
  playbackRate = 1;
  preservesPitch?: boolean;
  preload = '';
  /** how often its position was set (a seek) */
  seeks = 0;
  /** it takes so long from play() until it plays (seconds) */
  delay = 0;
  private waiting = 0;
  /** the volumes written, in order */
  volumes: number[] = [];
  private ios: boolean;
  constructor(ios = false) {
    this.ios = ios;
  }
  get src() {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
    this._t = 0;
    this.paused = true;
  }
  get currentTime() {
    return this._t;
  }
  set currentTime(v: number) {
    this._t = v;
    this.seeks++;
  }
  get volume() {
    return this._vol;
  }
  set volume(v: number) {
    if (this.ios) return;
    this._vol = v;
    this.volumes.push(v);
  }
  play() {
    this.paused = false;
    this.waiting = this.delay;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  load() {
    this._t = 0;
  }
  canPlayType(mime: string) {
    return mime.includes('opus') ? 'probably' : '';
  }
  addEventListener() {}
  advance(dt: number) {
    if (this.paused) return;
    const wait = Math.min(this.waiting, dt);
    this.waiting -= wait;
    this._t += (dt - wait) * this.playbackRate;
  }
  /** the file it plays (a name in /music/) */
  get file() {
    return this._src.startsWith('/music/') ? this._src.slice(7) : null;
  }
}

const flush = () => new Promise((r) => setImmediate(r));

/** A WebAudio context stand-in: enough for unlock() and the iOS route. */
function fakeCtx() {
  const { ctx, node } = fakeAudio();
  const routed: unknown[] = [];
  return {
    ctx: Object.assign(ctx, {
      state: 'running',
      resume: async () => {},
      suspend: async () => {},
      destination: node(),
      createMediaElementSource: (el: unknown) => {
        routed.push(el);
        return node();
      },
    }),
    node,
    routed,
  };
}

/**
 * An engine on fake elements and a fake clock, unlocked, the manifest loaded on its first music.
 * `pass(sec)`: time goes by in small steps, the player looks after each.
 */
function device({ manifest = MANIFEST as Manifest | null, ios = false, delay = 0 } = {}) {
  const w = { t: 1000, els: [] as FakeEl[], warns: [] as string[] };
  const chip = new Chip({
    now: () => w.t,
    makeElement: () => {
      const e = new FakeEl(ios);
      e.delay = delay;
      w.els.push(e);
      return e;
    },
    loadManifest: async () => manifest,
    every: () => () => {},
    later: () => {},
    warn: (m: string) => w.warns.push(m),
  });
  const { ctx, node, routed } = fakeCtx();
  chip.ctx = ctx;
  chip.sfxBus = node();
  // the fake elements start at once (see the test of the start lag)
  chip.player.lead = delay;
  chip.unlock();
  const pass = (sec: number, step = 0.01) => {
    for (let x = 0; x < sec - 1e-9; x += step) {
      w.t += step;
      for (const e of w.els) e.advance(step);
      chip.player.tick();
    }
  };
  /** the elements that play music now */
  const playing = () => w.els.filter((e) => !e.paused && e.file);
  return { chip, w, pass, playing, routed, ctx };
}

const near = (a: number, b: number, tol: number, what: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} ± ${tol}`);

test('music: the first track starts from its file at once, not with the first tick', async () => {
  const { chip, playing } = device();
  chip.playMusic('menu');
  await flush(); // the manifest
  const track = chip.currentTrack;
  assert.ok(playlists.menu.tracks.includes(track));
  assert.equal(playing().length, 1);
  assert.equal(playing()[0].file, render(track).files.opus.name, 'Opus, the first format it plays');
  // the next music: no manifest to wait for, it plays right away
  const before = playing()[0];
  chip.playMusic('stakes');
  const now = playing().filter((e) => e !== before);
  assert.equal(now.length, 1);
  assert.match(now[0].file!, /\.calm\.webm$/);
  chip.stopMusic();
});

test('music: a playlist moves on at the end of its track, a breath after loopEnd, the next one loaded early', async () => {
  const { chip, w, pass, playing } = device();
  chip.playMusic('thinking');
  await flush();
  const first = chip.currentTrack;
  const r = render(first);
  const el = playing()[0];
  const rate = el.playbackRate;
  assert.equal(rate, bpm(first, 0) / r.bpm, 'the tempo at intensity 0');
  const changes: string[] = [];
  chip.onTrackChange(() => changes.push(chip.currentTrack));
  const end = r.loopEnd + (BREATH - r.loopStart) * rate;
  // nothing loaded early yet
  pass((end - PRELOAD * rate - 0.5) / rate, 0.05);
  const loaded = () => w.els.filter((e) => e.paused && e.file && e !== el);
  assert.equal(loaded().length, 0);
  // PRELOAD seconds before: the next track's file is loaded, paused at its start
  pass(1, 0.05);
  assert.equal(loaded().length, 1);
  const next = loaded()[0];
  assert.equal(next.currentTime, 0);
  assert.notEqual(next.file, el.file);
  // just before the handover: still the first track
  pass((end - el.currentTime) / rate - 0.02);
  assert.deepEqual(changes, []);
  pass(0.04);
  assert.equal(changes.length, 1, 'the next track');
  assert.notEqual(changes[0], first);
  assert.equal(chip.trackEnded, true, 'it ended by itself');
  assert.equal(next.paused, false, 'the loaded element plays it');
  assert.equal(next.file, render(changes[0]).files.opus.name);
  near(next.currentTime, 0, 0.03, 'from its start');
  // the old one is a breath past loopEnd (its tail rings out), and stops at the end of its file
  near(el.currentTime, end, 0.03 * rate, 'handed over at loopEnd + breath');
  assert.equal(el.paused, false);
  pass(r.duration - el.currentTime + 0.05);
  assert.equal(el.paused, true, 'its tail is over');
  assert.equal(playing().length, 1);
  chip.stopMusic();
});

test('music: a track that plays until the round ends loops – a second element at loopEnd − loopStart', async () => {
  const { chip, w, pass, playing } = device();
  chip.setIntensity(0.3);
  chip.playMusic('stakes');
  await flush();
  const track = chip.currentTrack;
  const r = render(track, 'calm');
  const el = playing()[0];
  const rate = el.playbackRate;
  near(rate, bpm(track, 0.3) / r.bpm, 1e-9, 'tempo');
  const L = r.loopEnd - r.loopStart;
  let changes = 0;
  chip.onTrackChange(() => changes++);
  pass((L - 1) / rate, 0.05);
  // the same file loaded for the loop
  const loaded = w.els.filter((e) => e.paused && e.file === el.file && e !== el);
  assert.equal(loaded.length, 1);
  pass((L - el.currentTime) / rate - 0.02);
  assert.equal(playing().length, 1);
  pass(0.04);
  assert.equal(playing().length, 2, 'the loop starts while the end rings out');
  near(el.currentTime, L, 0.03 * rate, 'at loopEnd − loopStart');
  near(loaded[0].currentTime, 0, 0.03 * rate, 'the second one from the top');
  // its step 0 sounds where the first one's music ends
  // (within a tick of the fake clock: the browser's precise timeout is not faked here)
  near(loaded[0].currentTime + L, el.currentTime, 0.011 * rate, 'step 0 at loopEnd');
  assert.equal(changes, 0, 'no track change');
  pass(r.loopStart + 1.05);
  assert.equal(el.paused, true, 'the tail is over');
  assert.deepEqual(playing(), [loaded[0]]);
  chip.stopMusic();
});

test('music: the intensity sets the tempo by playbackRate, never by a seek, and switches calm and tense with hysteresis', async () => {
  const { chip, pass, playing } = device();
  chip.setIntensity(0.2);
  chip.playMusic('countdown');
  await flush();
  const track = chip.currentTrack;
  const calm = render(track, 'calm');
  const tense = render(track, 'tense');
  const el = playing()[0];
  assert.equal(el.file, calm.files.opus.name);
  assert.equal(el.preservesPitch, PLAYER.PRESERVE_PITCH);
  pass(5);
  const seeks = el.seeks;
  // more tension, still the calm render: faster, gliding, no seek
  chip.setIntensity(0.5);
  pass(0.05);
  const halfway = el.playbackRate;
  pass(2);
  assert.ok(halfway > bpm(track, 0.2) / calm.bpm && halfway < bpm(track, 0.5) / calm.bpm, 'glides');
  near(el.playbackRate, bpm(track, 0.5) / calm.bpm, 0.003, 'tempo at 0.5');
  assert.equal(el.seeks, seeks, 'no seek for the tempo');
  // the tense render from its `from` on: a crossfade at the same step
  const pos = el.currentTime;
  chip.setIntensity(tense.from);
  pass(0.01);
  const t = playing().find((e) => e.file === tense.files.opus.name)!;
  assert.ok(t, 'the tense render plays');
  near(t.currentTime, PLAYER.mapPos(calm, tense, pos), 0.05, 'at the same step');
  near(t.playbackRate, bpm(track, tense.from) / tense.bpm, 1e-6, 'at its own tempo');
  pass(XFADE + 0.05);
  assert.equal(el.paused, true, 'the calm one faded out');
  // a little calmer: it stays tense (hysteresis) …
  chip.setIntensity(tense.from - HYSTERESIS / 2);
  pass(0.5);
  assert.deepEqual(playing(), [t]);
  // … calm again only clearly below
  chip.setIntensity(tense.from - HYSTERESIS - 0.01);
  pass(XFADE + 0.05);
  assert.equal(playing().length, 1);
  assert.equal(playing()[0].file, calm.files.opus.name);
  chip.stopMusic();
});

test('music: muted, the elements pause and the track runs on – turned on, it plays from where it would be', async () => {
  const { chip, pass, playing } = device();
  chip.playMusic('stakes');
  await flush();
  const rate = playing()[0].playbackRate;
  pass(3);
  chip.setMusicMuted(true);
  pass(CUT + 0.02);
  assert.equal(playing().length, 0, 'paused, not playing at volume 0');
  pass(5);
  chip.setMusicMuted(false);
  assert.equal(playing().length, 1);
  near(playing()[0].currentTime, (8 + CUT + 0.02) * rate, 0.05, 'where it would be by now');
  // the slider at zero is silence, too
  chip.setMusicLevel(0);
  pass(CUT + 0.02);
  assert.equal(playing().length, 0);
  chip.setMusicLevel(0.5);
  assert.equal(playing().length, 1);
  // a phone in the background: paused too
  chip.hold(true);
  pass(CUT + 0.02);
  assert.equal(playing().length, 0);
  chip.hold(false);
  assert.equal(playing().length, 1);
  chip.stopMusic();
});

test('music: volume, ducking and fades ramp the element volume in small steps', async () => {
  const { chip, pass, playing } = device();
  chip.setMusicLevel(0.8);
  chip.playMusic('menu');
  await flush();
  const el = playing()[0];
  pass(0.1);
  near(el.volume, 0.8, 1e-9, 'the music volume');
  // a cut voice, the slider or ducking never jumps by much
  const steps = () => el.volumes.slice(1).map((v, i) => Math.abs(v - el.volumes[i]));
  el.volumes = [el.volume];
  chip.duck(true, 0.25);
  pass(0.5);
  near(el.volume, 0.2, 1e-9, 'ducked');
  assert.ok(Math.max(...steps()) < 0.1, `steps ${Math.max(...steps())}`);
  chip.duck(false);
  pass(0.5);
  near(el.volume, 0.8, 1e-9, 'back up');
  el.volumes = [el.volume];
  chip.fadeOutMusic(0.2);
  pass(0.2);
  near(el.volume, 0, 1e-9, 'faded out');
  assert.ok(Math.max(...steps()) < 0.1);
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(chip.music, null, 'stopped after the fade');
  // the next music at full volume again
  chip.playMusic('menu');
  near(playing()[0].volume, 0.8, 1e-9, 'restored');
  chip.stopMusic();
});

test('music: the host skips forward and back through the playlist, a skip cuts with a short fade', async () => {
  const { chip, pass, playing } = device();
  chip.playMusic('rave');
  await flush();
  const m = chip.music;
  let changes = 0;
  chip.onTrackChange(() => changes++);
  assert.equal(chip.canSkip, true);
  // no track before the first one: back starts it over
  const first = m.track;
  pass(2);
  chip.skipTrack(-1);
  assert.equal(m.track, first);
  near(playing().at(-1)!.currentTime, 0, 1e-9, 'from the start');
  // forward, forward, back, back, forward: through the history and back to where it was
  chip.skipTrack(1);
  const second = m.track;
  chip.skipTrack(1);
  const third = m.track;
  assert.notEqual(second, first);
  assert.notEqual(third, second);
  chip.skipTrack(-1);
  assert.equal(m.track, second);
  chip.skipTrack(-1);
  assert.equal(m.track, first);
  chip.skipTrack(1);
  assert.equal(m.track, second);
  chip.skipTrack(1);
  assert.equal(m.track, third);
  assert.equal(changes, 7);
  // the next track starts right away, the old one fades out in a moment
  pass(1);
  const old = playing()[0];
  chip.skipTrack(1);
  assert.equal(playing().length, 2);
  assert.equal(chip.trackEnded, false, 'a cut');
  pass(CUT + 0.02);
  assert.equal(old.paused, true);
  assert.equal(playing()[0].file, render(m.track).files.opus.name);
  // a single song or a game's own music (Song Quiz) can't be skipped
  chip.setExternalTrack('songs');
  assert.equal(chip.canSkip, false);
  chip.setExternalTrack(null);
  chip.playMusic('victoryLap');
  assert.equal(chip.canSkip, false);
  chip.stopMusic();
  pass(CUT + 0.02);
  assert.equal(playing().length, 0, 'stopped');
});

test('music: the menu plays the ticked genres only, the last one stays', async () => {
  const { chip, playing, pass } = device();
  const of = (genre: string) => (GENRES as Record<string, string[]>)[genre];
  assert.ok(chip.genres.length > 5, 'most are ticked at first');
  chip.playMusic('menu');
  await flush();
  // back to one genre: the track of another one is skipped at once, the rest never comes up
  let changes = 0;
  chip.onVolumeChange(() => changes++);
  for (const g of [...chip.genres]) if (g !== 'reggae') chip.setGenre(g, false);
  assert.deepEqual(chip.genres, ['reggae']);
  assert.ok(changes > 5, 'the panel and the remote hear about it');
  assert.ok(of('reggae').includes(chip.currentTrack));
  pass(CUT + 0.02);
  assert.deepEqual(
    playing().map((e) => e.file),
    [render(chip.currentTrack).files.opus.name],
  );
  for (let i = 0; i < 12; i++) {
    chip.skipTrack(1);
    assert.ok(of('reggae').includes(chip.currentTrack), chip.currentTrack);
  }
  // nor by skipping back past the change
  for (let i = 0; i < 25; i++) {
    chip.skipTrack(-1);
    assert.ok(of('reggae').includes(chip.currentTrack), chip.currentTrack);
  }
  // the last one can't go
  chip.setGenre('reggae', false);
  assert.deepEqual(chip.genres, ['reggae']);
  // another one: what plays plays on, the new genre is in the next shuffle
  const now = chip.currentTrack;
  chip.setGenre('ambient', true);
  assert.equal(chip.currentTrack, now);
  const seen = new Set<string>();
  for (let i = 0; i < 24; i++) {
    chip.skipTrack(1);
    seen.add(chip.currentTrack);
  }
  assert.deepEqual([...seen].sort(), [...of('reggae'), ...of('ambient')].sort());
  // other playlists don't care
  chip.playMusic('rave');
  assert.ok(playlists.rave.tracks.includes(chip.currentTrack));
  chip.stopMusic();
});

test('sound: the podium has several fanfares, picked by any number', () => {
  const chip = new Chip();
  chip.ctx = fakeAudio().ctx;
  chip.ctx.state = 'running';
  const tune = (which?: number) => {
    const freqs: number[] = [];
    chip.jingle = (_n: string, _s: number, play: (t: number, bus: unknown) => void) => play(0, {});
    chip.tone = (o: { freq: number }) => freqs.push(Math.round(o.freq));
    chip.noise = () => {};
    chip.fanfare(which);
    return freqs.join();
  };
  const four = [0, 1, 2, 3].map(tune);
  assert.equal(new Set(four).size, 4);
  assert.equal(tune(), four[0]);
  // a phone gets the number from the TV: any one is fine
  assert.equal(tune(4), four[0]);
  assert.equal(tune(-1.7), four[1]);
});

test('music: switchMusic cuts over to another playlist like a skip, the same one plays on', async () => {
  const { chip, pass, playing } = device();
  chip.playMusic('stoneAge');
  await flush();
  const first = chip.music;
  const el = playing()[0];
  pass(1);
  chip.switchMusic('stoneAge');
  assert.equal(chip.music, first, 'the same playlist again: nothing changes');
  assert.deepEqual(playing(), [el]);
  // the next age: the old track is cut, the new one starts right away
  chip.switchMusic('medieval');
  assert.equal(chip.music.name, 'medieval');
  assert.ok(playlists.medieval.tracks.includes(chip.currentTrack));
  const now = playing().find((e) => e !== el)!;
  assert.equal(now.file, render(chip.currentTrack).files.opus.name);
  near(now.currentTime, 0, 1e-9, 'from the start');
  pass(CUT + 0.02);
  assert.equal(el.paused, true, 'the long notes of the age before are cut');
  chip.stopMusic();
});

test('music: the TV tells whether its playlist moved on by itself or a new round cut over', async () => {
  const { chip, pass } = device();
  chip.playMusic('thinking');
  await flush();
  assert.equal(chip.trackEnded, false, 'new music: a cut');
  const r = render(chip.currentTrack);
  pass(r.loopEnd + 1, 0.05);
  assert.equal(chip.trackEnded, true, 'the track ended by itself');
  chip.nextRound();
  assert.equal(chip.trackEnded, false, 'a new round cuts over');
  chip.stopMusic();
});

test('music: without a manifest the music is silent with one warning, the rest goes on', async () => {
  const { chip, w, pass, playing } = device({ manifest: null });
  let changes = 0;
  chip.onTrackChange(() => changes++);
  chip.playMusic('menu');
  await flush();
  assert.equal(w.warns.length, 1, w.warns.join());
  assert.match(w.warns[0], /manifest\.json/);
  const track = chip.currentTrack;
  assert.ok(playlists.menu.tracks.includes(track), 'a track of the playlist, by name');
  assert.equal(playing().length, 0, 'silent');
  assert.ok(chip.position, 'a position for the phones');
  // the track doesn't end: the playlist stays on it until the round changes or a skip
  pass(300, 0.5);
  assert.equal(chip.currentTrack, track);
  chip.skipTrack(1);
  assert.notEqual(chip.currentTrack, track);
  chip.playMusic('stakes');
  await flush();
  assert.equal(changes, 4);
  assert.equal(w.warns.length, 1, 'only one warning');
  assert.equal(playing().length, 0);
  chip.stopMusic();
});

test('music: a phone plays the TV track from where the TV is, and seeks only when they drift apart', async () => {
  const tv = device();
  const phone = device();
  tv.chip.setIntensity(0.3);
  tv.chip.playMusic('stakes');
  await flush();
  tv.pass(10, 0.05);
  const sync = (ago = 0, more = {}) => ({ ...tv.chip.position, ago, ...more });
  // it joins late: from where the TV is now (the message took 0.5 s)
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync(0.5) });
  await flush();
  const el = phone.playing()[0];
  const tvEl = tv.playing()[0];
  assert.equal(el.file, tvEl.file, 'the same file');
  // (the TV tells its position to the millisecond)
  near(el.currentTime, tvEl.currentTime + 0.5 * tvEl.playbackRate, 0.002, 'where the TV is');
  near(el.playbackRate, tvEl.playbackRate, 1e-9, 'at its tempo');
  tv.pass(0.5); // (the message took its time)
  // a little apart (below DRIFT): no seek
  const seeks = el.seeks;
  phone.pass(3);
  tv.pass(3);
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync(DRIFT - 0.1) });
  phone.pass(0.1);
  assert.equal(el.seeks, seeks);
  assert.deepEqual(phone.playing(), [el]);
  // the intensity alone: the tempo follows, no seek
  tv.chip.setIntensity(0.5);
  tv.pass(1);
  phone.pass(1);
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync() });
  phone.pass(2);
  tv.pass(2);
  assert.equal(phone.chip.intensity, 0.5);
  near(el.playbackRate, tvEl.playbackRate, 0.003, 'the TV tempo');
  assert.deepEqual(phone.playing(), [el]);
  // further apart: back to where the TV is, crossfaded
  phone.pass(0.5);
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync() });
  const back = phone.playing().find((e) => e !== el)!;
  near(back.currentTime, tvEl.currentTime, 0.01, 'in step again');
  phone.pass(CUT + 0.02);
  assert.deepEqual(phone.playing(), [back]);
  // the TV's render, whatever the intensity says here
  tv.chip.setIntensity(0.9);
  tv.pass(XFADE + 0.1);
  phone.pass(XFADE + 0.1);
  assert.match(tv.playing()[0].file!, /\.tense\./);
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync() });
  phone.pass(XFADE + 0.1);
  tv.pass(XFADE + 0.1);
  assert.equal(phone.playing().length, 1);
  assert.equal(phone.playing()[0].file, tv.playing()[0].file);
  near(phone.playing()[0].currentTime, tv.playing()[0].currentTime, 0.05, 'tense, in step');
  // the TV fades out: the phone too
  tv.chip.fadeOutMusic(0.5);
  phone.chip.followMusic(tv.chip.currentTrack, { sync: sync() });
  assert.equal(phone.chip.music.fading, 0.5);
  tv.chip.stopMusic();
  phone.chip.stopMusic();
});

test('music: a phone plays its copy of the TV track to its end when the TV moved on by itself', async () => {
  const { chip, pass, playing } = device();
  const tracks = playlists.menu.tracks.filter((n) => !(songs[n] as Song & { bars?: number }).bars);
  const [a, b, c] = tracks;
  // the TV's track: a single track of the menu playlist (it lasts the playlist's bars)
  chip.followMusic(a);
  await flush();
  const ra = render(a);
  const el = playing()[0];
  const rate = el.playbackRate;
  pass(ra.loopEnd / 2 / rate, 0.05);
  // the TV's playlist moved on: no cut halfway, the next one waits for the end
  chip.followMusic(b, { ended: true });
  assert.equal(chip.currentTrack, a);
  assert.deepEqual(playing(), [el], 'nothing cut');
  const played: string[] = [];
  chip.onTrackChange(() => played.push(chip.currentTrack));
  // at its end the next track begins, a breath after loopEnd
  pass((ra.loopEnd + BREATH - el.currentTime) / rate);
  assert.deepEqual(played, [b]);
  assert.equal(chip.trackEnded, true);
  assert.equal(playing().length, 2, 'the tail of the one before rings out');
  // a skip (or a new round, other music) on the TV cuts over at once
  chip.followMusic(c);
  assert.equal(chip.currentTrack, c);
  assert.equal(chip.trackEnded, false);
  // the end of a track without news from the TV: it waits a moment, then starts over
  const rc = render(c);
  const cel = playing().find((e) => e.file === rc.files.opus.name)!;
  pass((rc.loopEnd + BREATH - cel.currentTime) / cel.playbackRate + 0.05, 0.05);
  assert.equal(chip.currentTrack, c);
  assert.equal(chip.player.pastEnd, true, 'it waits for the TV');
  assert.ok(!playing().some((e) => e !== cel), 'nothing new meanwhile');
  pass(HOLD);
  assert.equal(chip.player.pastEnd, false);
  const again = playing().find((e) => e !== cel && e.file === rc.files.opus.name);
  assert.ok(again && again.currentTime < 0.1, 'from the top');
  // the TV's next track while this one is past its end: at once
  pass(rc.loopEnd + BREATH, 0.05);
  assert.equal(chip.player.pastEnd, true);
  chip.followMusic(a, { ended: true });
  assert.equal(chip.currentTrack, a);
  chip.stopMusic();
});

test('music: iOS ignores element.volume – only there the elements play through the sound effects context', async () => {
  const normal = device();
  assert.equal(normal.chip.player.volumeWorks, true);
  assert.equal(normal.routed.length, 0, 'not through WebAudio elsewhere');
  const ios = device({ ios: true });
  assert.equal(ios.chip.player.volumeWorks, false);
  assert.equal(ios.routed.length, POOL, 'every element of the pool');
  // the volume goes to its gain, smoothly
  const set: number[] = [];
  for (const v of ios.chip.player.voices as { gain: { gain: { setTargetAtTime: unknown } } }[])
    v.gain.gain.setTargetAtTime = (x: number) => set.push(x);
  ios.chip.setMusicLevel(0.5);
  ios.chip.playMusic('menu');
  await flush();
  ios.pass(0.1);
  assert.equal(set.at(-1), 0.5);
  ios.chip.stopMusic();
});

test('sound: speech plays in an <audio> element of its own, the music ducks meanwhile', async () => {
  const els: { src: string; volume: number; paused: boolean; onended: (() => void) | null }[] = [];
  class Audio {
    src = '';
    volume = 1;
    paused = true;
    ended = false;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      els.push(this);
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }
  Object.defineProperty(globalThis, 'Audio', { value: Audio, configurable: true });
  try {
    const { chip, ctx, pass, playing } = device();
    (ctx as { decodeAudioData?: unknown }).decodeAudioData = () => {
      throw new Error('no decodeAudioData');
    };
    // the speech elements start in the gesture (unlock), like the music's
    assert.equal(els.length, 2);
    assert.ok(els.every((e) => e.src.startsWith('data:audio/wav')));
    chip.playMusic('menu');
    await flush();
    const wav = new TextEncoder().encode('RIFF....WAVE').buffer;
    let done = false;
    const p = chip.playVoice(wav, 0.3).then(() => (done = true));
    const el = els.find((e) => !e.paused && e.src.startsWith('blob:'))!;
    assert.ok(el, 'one of the started elements plays it, from a blob');
    assert.equal(el.volume, 1, 'at full level');
    pass(0.5);
    near(playing()[0].volume, 0.3, 1e-9, 'the music ducks');
    await flush();
    assert.equal(done, false);
    el.onended!();
    await p;
    pass(0.5);
    near(playing()[0].volume, 1, 1e-9, 'and comes back');
    chip.stopMusic();
  } finally {
    delete (globalThis as { Audio?: unknown }).Audio;
  }
});

test('sound: the sound effects run at the device’s sample rate, without the music’s buses', () => {
  const made: unknown[] = [];
  const { node } = fakeAudio();
  class AudioContext {
    state = 'running';
    sampleRate = 44100;
    currentTime = 0;
    destination = node();
    constructor(opts: unknown) {
      made.push(opts);
    }
    resume = async () => {};
    createGain = node;
    createBiquadFilter = () => ({ ...node(), frequency: { value: 0 }, Q: { value: 0 } });
    createDynamicsCompressor = node;
    createPeriodicWave = () => ({});
    createBuffer = (_c: number, len: number) => {
      const d = new Float32Array(len);
      return { getChannelData: () => d };
    };
  }
  Object.defineProperty(globalThis, 'window', { value: { AudioContext }, configurable: true });
  try {
    const chip = new Chip();
    chip.latency = 'playback';
    chip.unlock();
    assert.deepEqual(made, [{ latencyHint: 'playback' }], 'no sample rate of its own');
    assert.ok(chip.sfxBus && chip.master, 'the sound effects chain');
    assert.equal(chip.musicBus, undefined, 'no music buses in the live engine');
    assert.equal(chip.musicGain, undefined);
    // the drumroll's kick sounds on the effects bus, at the level it had on the music bus
    const tones: { vol?: number; bus?: unknown }[] = [];
    chip.tone = (o: { vol?: number; bus?: unknown }) => tones.push(o);
    chip.noise = () => {};
    chip.drumroll(0.1);
    near(tones[0].vol!, (0.7 * 0.55) / 0.9, 1e-9, 'kick level');
    assert.equal(tones[0].bus, undefined, 'the sound effect bus');
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

test('music: the hall belongs to the track bus – made once per bus (the renderer’s synth)', () => {
  const { Synth } = chipModule;
  const synth = new Synth();
  const { ctx, node } = fakeAudio();
  let verbs = 0;
  Object.assign(ctx, {
    sampleRate: 8000,
    createConvolver: () => {
      verbs++;
      return node();
    },
    createBuffer: (channels: number, len: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(len));
      return { getChannelData: (i: number) => data[i] };
    },
    // what the tail's echo is made of
    createDelay: () => ({ ...node(), delayTime: { value: 0 } }),
    createBiquadFilter: () => ({ ...node(), frequency: { value: 0 }, Q: { value: 0 } }),
    createChannelSplitter: node,
    createChannelMerger: node,
  });
  synth.ctx = ctx;
  synth.musicGain = node();
  synth.musicBus = node();
  const hall = synth.hall;
  assert.equal(synth.hall, hall);
  assert.equal(verbs, 1);
  // another track bus: its own hall (the impulse response is made once)
  synth.musicBus = node();
  assert.notEqual(synth.hall, hall);
  assert.equal(verbs, 2);
});

test('music: elements start early by their measured start lag, so a loop lands on its step 0', async () => {
  // an element that takes 80 ms to sound (a slow TV box may take longer)
  const { chip, pass, playing } = device({ delay: 0.08 });
  chip.player.lead = PLAYER.START_LEAD;
  chip.setIntensity(0.3);
  chip.playMusic('stakes');
  await flush();
  const el0 = playing()[0];
  const r = render(chip.currentTrack, 'calm');
  const L = r.loopEnd - r.loopStart;
  // measured on every loop: closer each time
  pass((3 * L) / el0.playbackRate, 0.02);
  near(chip.player.lead, 0.08, 0.01, 'measured');
  const el = playing()[0];
  pass((L - el.currentTime) / el.playbackRate - 0.2);
  // the loop's element starts early; where is it when the first one's music ends?
  let at = -1;
  for (let i = 0; i < 40 && at < 0; i++) {
    pass(0.01);
    const next = playing().find((e) => e !== el);
    if (el.currentTime >= L && next) at = next.currentTime;
  }
  near(at, 0, 0.012, 'its step 0 at the first one’s loopEnd');
  chip.stopMusic();
});

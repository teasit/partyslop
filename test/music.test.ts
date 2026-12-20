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
const { Chip, PLAYLISTS, SONGS } = chipModule;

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
    const m = { name: 'stakes', song: null, list, step: 0, next: 0, track: '' };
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

test('music: the host skips forward and back through the playlist', () => {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  // what unlock() sets up
  chip.musicGain = node();
  chip.musicBus = node();
  const m = { name: 'rave', song: null, list: playlists.rave, step: 0, next: 0, track: undefined };
  chip.music = m;
  chip.nextTrack(m);
  let changes = 0;
  chip.onTrackChange(() => changes++);
  assert.equal(chip.canSkip, true);
  // no track before the first one: back starts it over
  const first = m.track;
  m.step = 99;
  chip.skipTrack(-1);
  assert.equal(m.track, first);
  assert.equal(m.step, 0);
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
  // the next track starts right away, on a fresh output (the old one is faded out)
  const bus = chip.musicBus;
  chip.skipTrack(1);
  assert.notEqual(chip.musicBus, bus);
  assert.ok(m.next > ctx.currentTime && m.next < ctx.currentTime + 0.1);
  // a single song or a game's own music (Song Quiz) can't be skipped
  chip.setExternalTrack('songs');
  assert.equal(chip.canSkip, false);
  chip.setExternalTrack(null);
  chip.music = { ...m, list: null };
  assert.equal(chip.canSkip, false);
});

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

test('music: the hall belongs to the track bus – made once, a new one after a skip', () => {
  const chip = new Chip();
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
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const hall = chip.hall;
  assert.equal(chip.hall, hall);
  assert.equal(verbs, 1);
  const m = {
    name: 'nordic',
    song: null,
    list: playlists.nordic,
    step: 0,
    next: 0,
    track: undefined,
  };
  chip.music = m;
  chip.nextTrack(m);
  chip.skipTrack(1);
  assert.notEqual(chip.hall, hall);
  assert.equal(verbs, 2);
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
  for (const game of ['muehle', 'memory', 'draw']) {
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

test('music: chord symbols, voicings and melodies of the puzzle tracks', async () => {
  const { parseChord, parseChart, voicing, phrase } =
    await import('../client/js/common/music-puzzle.ts');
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
    chip.musicGain = node();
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

test('music: switchMusic cuts over to another playlist like a skip, the same one plays on', () => {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const undo = silence([...playlists.stoneAge.tracks, ...playlists.medieval.tracks]);
  chip.playMusic('stoneAge');
  const first = chip.music;
  const bus = chip.musicBus;
  assert.equal(first.name, 'stoneAge');
  // the same playlist again: nothing changes
  chip.switchMusic('stoneAge');
  assert.equal(chip.music, first);
  assert.equal(chip.musicBus, bus);
  // the next age: the old track is cut (a fresh bus), the new one starts right away
  const starts: number[] = [];
  for (const n of playlists.medieval.tracks)
    songs[n].step = (_a, s, t) => {
      if (s === 0) starts.push(t);
    };
  chip.switchMusic('medieval');
  assert.equal(chip.music.name, 'medieval');
  assert.notEqual(chip.musicBus, bus);
  assert.ok(playlists.medieval.tracks.includes(chip.music.track));
  assert.equal(starts.length, 1);
  assert.ok(starts[0] > ctx.currentTime && starts[0] < ctx.currentTime + 0.1);
  chip.stopMusic();
  undo();
});

test('music: switching to other music cuts the long notes of the track before', () => {
  // Besiedeln → lobby: the Nordic drones last minutes and must not ring on under the menu music
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const faded: unknown[] = [];
  const undo = silence([...playlists.nordic.tracks, ...playlists.menu.tracks]);
  const watch = () => {
    const bus = chip.musicBus;
    bus.gain.setTargetAtTime = (v: number) => {
      if (v === 0) faded.push(bus);
    };
    return bus;
  };
  try {
    chip.playMusic('nordic');
    const nordicBus = watch();
    chip.playMusic('menu');
    assert.deepEqual(faded, [nordicBus], 'the Nordic track bus fades out');
    assert.notEqual(chip.musicBus, nordicBus, 'the menu plays on a fresh bus');
    // the same music again changes nothing
    const menuBus = watch();
    chip.playMusic('menu');
    assert.equal(chip.musicBus, menuBus);
    // stopping cuts it too
    chip.stopMusic();
    assert.deepEqual(faded, [nordicBus, menuBus]);
    assert.equal(chip.music, null);
  } finally {
    // the scheduler is a timer: never leave it running
    chip.stopMusic();
    undo();
  }
});

test('music: a held-up page plays on from now instead of a burst of missed notes', () => {
  const { Chip: C, MUSIC_AHEAD, MUSIC_AHEAD_HIDDEN } = chipModule;
  const chip = new C();
  const { ctx } = fakeAudio();
  chip.ctx = ctx;
  const at: number[] = [];
  const song = { bpm: () => 150, step: (_a: unknown, _s: number, t: number) => at.push(t) };
  const m = { name: 'x', song, list: null, step: 0, next: ctx.currentTime };
  chip.music = m;
  chip.schedule(m);
  // everything up to the lookahead is handed over, nothing in the past
  assert.ok(at.length > 0);
  assert.ok(at.every((t) => t >= ctx.currentTime && t < ctx.currentTime + MUSIC_AHEAD));
  // the main thread was busy for almost as long as the buffer: nothing is missed, on time
  const last = at.at(-1)!;
  at.length = 0;
  ctx.currentTime += MUSIC_AHEAD - 0.1;
  chip.schedule(m);
  assert.ok(Math.abs(at[0] - last - 0.1) < 1e-6, 'the next 16th follows the last one');
  // it was busy for much longer: the steps go on from now, in their order
  const step = m.step;
  at.length = 0;
  ctx.currentTime += MUSIC_AHEAD + 1;
  chip.schedule(m);
  assert.ok(at[0] >= ctx.currentTime, `no note in the past (${at[0]} < ${ctx.currentTime})`);
  const full = Math.ceil(MUSIC_AHEAD / 0.1);
  assert.ok(at.length <= full, `no burst of the missed steps (${at.length})`);
  assert.equal(m.step, step + at.length);
  // a hidden tab gets its ticks late: it schedules much further ahead
  Object.defineProperty(globalThis, 'document', { value: { hidden: true }, configurable: true });
  try {
    at.length = 0;
    chip.schedule(m);
    assert.ok(m.next >= ctx.currentTime + MUSIC_AHEAD_HIDDEN);
    assert.ok(MUSIC_AHEAD_HIDDEN >= 1, 'at least a second: hidden tabs tick once a second');
  } finally {
    delete (globalThis as { document?: unknown }).document;
  }
  chip.music = null;
});

test('music: the first notes are handed over at once, not with the first tick', () => {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const key = playlists.menu.tracks[0];
  const was = songs[key].step;
  let notes = 0;
  songs[key].step = () => notes++;
  try {
    chip.playMusic(key);
    assert.ok(notes > 0, 'the page may be busy with the new screen before the first tick');
    assert.ok(chip.music.next >= ctx.currentTime + chipModule.MUSIC_AHEAD);
  } finally {
    chip.stopMusic();
    songs[key].step = was;
  }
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

/** Silences the steps of these songs (the fake context makes no notes); returns the undo. */
function silence(names: string[]) {
  const was = names.map((n) => [n, songs[n].step] as const);
  for (const n of names) songs[n].step = () => {};
  return () => {
    for (const [n, step] of was) songs[n].step = step;
  };
}

test('music: a phone plays its copy of the TV track to its end when the TV moved on by itself', () => {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const tracks = playlists.menu.tracks.filter((n) => !(songs[n] as Song & { bars?: number }).bars);
  const [a, b, c] = tracks;
  const len = playlists.menu.bars * 16;
  const undo = silence(playlists.menu.tracks);
  try {
    // the TV's track: a single track of the menu playlist (it lasts the playlist's bars)
    chip.followMusic(a);
    const m = chip.music;
    assert.equal(m.name, a);
    m.step = len / 2;
    // the TV's playlist moved on: no cut halfway, the next one waits for the end
    const bus = chip.musicBus;
    chip.followMusic(b, { ended: true });
    assert.equal(chip.music, m, 'still the same music');
    assert.equal(m.name, a);
    assert.equal(chip.musicBus, bus, 'nothing cut');
    assert.equal(m.then.name, b);
    // at its end the next track begins (after a breath), on the same bus
    const played: string[] = [];
    chip.onTrackChange(() => played.push(chip.currentTrack));
    m.step = len;
    m.next = ctx.currentTime;
    chip.schedule(m);
    assert.deepEqual(played, [b]);
    assert.equal(m.name, b);
    assert.ok(m.step > 0 && m.step < 16);
    assert.equal(chip.trackEnded, true);
    // a skip (or a new round, other music) on the TV cuts over at once
    m.step = 4;
    chip.followMusic(c);
    assert.notEqual(chip.music, m);
    assert.equal(chip.music.name, c);
    assert.notEqual(chip.musicBus, bus, 'the old track is cut');
    assert.equal(chip.trackEnded, false);
    // a track that already ran past its end (it loops on): the next one starts at once
    chip.music.step = len + 3;
    const looped = chip.music;
    chip.followMusic(a, { ended: true });
    assert.notEqual(chip.music, looped);
    assert.equal(chip.music.name, a);
  } finally {
    chip.stopMusic();
    undo();
  }
});

test('music: a phone plays in step with the TV – a late start, another tempo, the end, a fade', () => {
  const [a, b] = playlists.menu.tracks.filter((n) => !(songs[n] as Song & { bars?: number }).bars);
  const undo = silence(playlists.menu.tracks);
  const device = () => {
    const chip = new Chip();
    const { ctx, node } = fakeAudio();
    chip.ctx = ctx;
    chip.musicGain = node();
    chip.musicBus = node();
    ctx.currentTime += Math.random() * 100; // every device has its own audio clock
    return { chip, ctx };
  };
  const tv = device();
  const phone = device();
  const now = performance.now;
  let clock = 1000;
  performance.now = () => clock * 1000;
  const pass = (sec: number) => {
    for (let i = 0; i < sec * 40; i++) {
      clock += 1 / 40;
      for (const d of [tv, phone]) {
        d.ctx.currentTime += 1 / 40;
        if (d.chip.music) d.chip.schedule(d.chip.music);
      }
    }
  };
  /** how far the two are apart (s): when the phone's next step starts on the TV */
  const apart = () => {
    const [x, y] = [tv.chip.position, phone.chip.position];
    const d = 60 / songs[a].bpm(x.intensity) / 4;
    return Math.abs(y.in - (x.in + (y.step - x.step) * d));
  };
  const follow = (opts = {}) =>
    phone.chip.followMusic(tv.chip.currentTrack, { ...opts, sync: tv.chip.position });
  try {
    tv.chip.playMusic(a);
    pass(3.21);
    follow();
    assert.ok(phone.chip.position.step > 10, 'it joins in the middle');
    assert.ok(apart() < 1e-6, `${apart()} s apart after a late start`);
    // the suspense rises: the phone follows, in step with the new tempo
    let moods = 0;
    tv.chip.onMoodChange(() => moods++);
    tv.chip.setIntensity(0.8);
    assert.equal(moods, 1);
    pass(0.05); // the message takes a moment: some steps have the old tempo here
    follow();
    assert.equal(phone.chip.intensity, 0.8);
    assert.ok(apart() < 1e-6, `${apart()} s apart after a tempo change`);
    // the end of the track: the phone waits for what comes next instead of starting over
    const len = playlists.menu.bars * 16;
    phone.chip.music.step = len;
    pass(0.2);
    assert.equal(phone.chip.music.step, len);
    phone.chip.followMusic(b, { ended: true });
    pass(0.1);
    assert.equal(phone.chip.currentTrack, b);
    // … but not for ever (the TV is gone)
    phone.chip.music.step = len;
    pass(4);
    assert.ok(phone.chip.music.step > len);
    // the TV fades out: the phone too, at the same time
    tv.chip.fadeOutMusic(0.5);
    follow();
    assert.equal(phone.chip.music.fading, 0.5);
  } finally {
    performance.now = now;
    tv.chip.stopMusic();
    phone.chip.stopMusic();
    undo();
  }
});

test('music: the TV tells whether its playlist moved on by itself or a new round cut over', () => {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const undo = silence(playlists.menu.tracks);
  try {
    chip.playMusic('menu');
    assert.equal(chip.trackEnded, false, 'new music: a cut');
    const m = chip.music;
    m.step = playlists.menu.bars * 16 + 999; // past the end of any track
    m.song = { ...m.song, bars: undefined };
    m.next = ctx.currentTime;
    chip.schedule(m);
    assert.equal(chip.trackEnded, true, 'the track ended by itself');
    chip.nextRound();
    m.next = ctx.currentTime;
    chip.schedule(m);
    assert.equal(chip.trackEnded, false, 'a new round cuts over');
  } finally {
    chip.stopMusic();
    undo();
  }
});

/** An engine that plays `song` without WebAudio; `played`: the steps it made notes for. */
function playing(song: object) {
  const chip = new Chip();
  const { ctx, node } = fakeAudio();
  chip.ctx = ctx;
  chip.musicGain = node();
  chip.musicBus = node();
  const played: number[] = [];
  const m = {
    name: 'test',
    song: { bpm: () => 150, step: (_a: unknown, s: number) => played.push(s), ...song },
    list: null,
    step: 0,
    next: ctx.currentTime,
  };
  chip.music = m;
  return { chip, ctx, m, played };
}

test('music: muted, the track runs on without making notes and is back in step at once', () => {
  // a 16th at 150 bpm: 0.1 s
  const { chip, ctx, m, played } = playing({});
  chip.schedule(m);
  assert.ok(played.length >= 10, 'a second ahead');
  const bus = chip.musicBus;
  chip.setMusicMuted(true);
  assert.notEqual(chip.musicBus, bus, 'what was scheduled is cut');
  played.length = 0;
  ctx.currentTime += 4;
  m.next = ctx.currentTime - 0.01;
  const before = m.step;
  chip.schedule(m);
  assert.deepEqual(played, [], 'no notes');
  assert.ok(m.step >= before + 10, 'the steps go on (the phones follow them)');
  // where the track is at a time doesn't change by turning it on again
  const start = m.next - m.step * 0.1;
  chip.setMusicMuted(false);
  assert.ok(Math.abs(m.next - m.step * 0.1 - start) < 1e-6, 'the same place in the track');
  assert.ok(played[0] <= before + 1, `from now on (${played[0]}), not only a second later`);
  assert.equal(new Set(played).size, played.length, 'no note twice');
  // the slider at zero is silence, too
  played.length = 0;
  chip.setMusicLevel(0);
  ctx.currentTime += 1;
  chip.schedule(m);
  assert.deepEqual(played, []);
  chip.setMusicLevel(0.5);
  assert.ok(played.length > 0);
});

test('music: a track with drones starts over when it is turned on again', () => {
  const { chip, m, played } = playing({ drones: true });
  m.step = 100;
  chip.setMusicMuted(true);
  chip.schedule(m);
  assert.deepEqual(played, []);
  let changes = 0;
  chip.onTrackChange(() => changes++);
  chip.setMusicMuted(false);
  assert.equal(played[0], 0);
  assert.equal(changes, 1, 'the phones hear about it');
});

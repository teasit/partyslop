/**
 * The game's sound: the music – pre-rendered chiptune tracks (`npm run music`) played in <audio>
 * elements by the music player (audio/music-player.ts) – and the sound effects, synthesized live
 * with WebAudio on the synth (audio/synth.ts): pulse/triangle oscillators and noise, NES style.
 * See docs/dev/audio-performance.md.
 */
import { MUSIC_VOL, Synth, midi, type NoiseOptions, type ToneOptions } from './audio/synth.ts';
import { GENRES, PLAYLISTS, SONGS, trackSteps, type Playlist } from './audio/songs.ts';
import {
  MusicPlayer,
  type Advance,
  type PlayerDeps,
  type PlayerPosition,
  type PlayerSync,
  SILENCE,
} from './audio/music-player.ts';
import { FX, FX_RATE, fxSamples } from './audio/fx.ts';
import type { FxName } from '../../../shared/fx.ts';
import { DEFAULT_GENRES, knownGenres, type MusicGenre } from '../../../shared/music-genres.ts';
import { playThroughSilentMode, wakeAudio } from './audio-wake.ts';

// the songs and the synth live in audio/ (the music renderer uses them without the engine)
export { GENRES, PLAYLISTS, SONGS } from './audio/songs.ts';
export type { Playlist, Song } from './audio/songs.ts';
export { Synth } from './audio/synth.ts';
export type { NoiseOptions, RiserOptions, SynthOptions, ToneOptions } from './audio/synth.ts';

// ---------------------------------------------------------------- engine

/** tracks remembered per playlist for skipping back */
const HISTORY = 20;
/** speech of the AI moderator (its own <audio> element, at full level) */
const VOICE_VOL = 1;
const SFX_VOL = 0.9;
/** how long ducking for speech takes (seconds) */
const DUCK_SEC = 0.3;

/**
 * The jingles that say how something ended, by weight. Only one sounds at a time (see
 * Chip.jingle): a heavier or newer one cuts what plays, a lighter one is left out. So a game may
 * just play what fits each event – "you're out" and "you won" in the same moment don't mix.
 * docs/dev/sound-design.md says which one to use when.
 */
const JINGLES = {
  oops: 1,
  buzzer: 1,
  achievement: 1,
  roundOver: 2,
  win: 2,
  sad: 3,
  fanfare: 3,
} as const;
/** the same jingle again within this time (seconds) is one event heard twice */
const JINGLE_AGAIN = 0.3;
/** how long a jingle that is cut takes to fade out (seconds) */
const JINGLE_CUT = 0.03;

/**
 * The fanfares of the podium: the run up as [midi note, seconds], then the held chord at 1.2 s on its
 * bass note. Chip.fanfare picks one by number.
 */
const FANFARES: { run: [number, number][]; chord: number[]; bass: number }[] = [
  {
    run: [
      [67, 0],
      [67, 0.12],
      [67, 0.24],
      [72, 0.36],
      [76, 0.72],
      [79, 0.96],
    ],
    chord: [72, 76, 79, 84],
    bass: 48,
  },
  // up a step at a time: A flat, B flat, C
  {
    run: [
      [68, 0],
      [72, 0.12],
      [75, 0.24],
      [70, 0.48],
      [74, 0.6],
      [77, 0.72],
    ],
    chord: [72, 76, 79, 84],
    bass: 48,
  },
  // a hunting call
  {
    run: [
      [65, 0],
      [65, 0.16],
      [69, 0.32],
      [72, 0.48],
      [69, 0.72],
      [72, 0.84],
      [77, 0.96],
    ],
    chord: [69, 72, 77, 81],
    bass: 41,
  },
  // down the dominant and home
  {
    run: [
      [79, 0],
      [74, 0.12],
      [71, 0.24],
      [74, 0.48],
      [77, 0.6],
      [79, 0.84],
    ],
    chord: [72, 76, 79, 88],
    bass: 48,
  },
];

/** The music that is playing: a song, or a playlist moving through its tracks. */
interface Music {
  name: string;
  list: Playlist | null;
  /** the song (SONGS key) that plays */
  track: string;
  /** fadeOutMusic() is about to stop it: over so many seconds */
  fading?: number;
  /** what plays once this track has ended (followMusic: the TV's track moved on) */
  then?: string;
  /** it follows the TV's music: the end of the track waits for what the TV plays next */
  follows?: boolean;
}

/**
 * Where the music is (Chip.position): this file position (seconds) of this render of the track
 * that plays, at this intensity (`fade`: it fades out over so many seconds).
 */
export interface MusicPosition extends PlayerPosition {
  intensity: number;
  fade?: number;
}

/**
 * Chip.followMusic: did the TV's last track end by itself, and where the TV's track is (`ago`:
 * seconds since it was there).
 */
export interface FollowOptions {
  ended?: boolean;
  sync?: (MusicPosition & { ago: number }) | null;
}

/** ms between two `small` library sounds (shots, hits) that the TV passes on to the phones */
const FX_RELAY_GAP = 120;

export interface FxOptions {
  /** louder or softer than the sound is on its own (0..2, default 1) */
  vol?: number;
  /** faster and higher or slower and deeper (0.25..4, default 1 with a little variation) */
  rate?: number;
  /** seconds from now */
  wait?: number;
  /** where it plays (default: the sound effects); not passed on to the phones */
  bus?: AudioNode | null;
}

export class Chip extends Synth<AudioContext> {
  sfxMuted: boolean;
  musicMuted: boolean;
  /** music volume, 0..1 (the element volume of the music files; the mute switch is separate) */
  musicLevel: number;
  /** sound effect volume, 0..1 (scales SFX_VOL; like musicLevel) */
  sfxLevel: number;
  /** the genres the menu music plays, at least one (see setGenre) */
  genres: readonly MusicGenre[] = DEFAULT_GENRES;
  /** where the settings are kept in localStorage (see storeAs) */
  private prefix = 'pp_';
  music: Music | null = null;
  /** plays the music files */
  readonly player: MusicPlayer;
  /** called whenever the playing track changes (or the music stops) */
  private trackListeners = new Set<() => void>();
  /** called whenever a volume, a mute switch or the menu's genres change */
  private volumeListeners = new Set<() => void>();
  /** called whenever the intensity changes or the music starts to fade out */
  private moodListeners = new Set<() => void>();
  /**
   * Music a game plays itself (Song Quiz clips): shown as the track instead of the chiptune one –
   * a key for trackName(), never the real song title (that would spoil the answer).
   */
  externalTrack: string | null = null;
  /** the music to play as soon as audio is unlocked */
  wanted: string | null = null;
  /**
   * playlist → the tracks still to come in this round of the shuffle, the last one played and the
   * ones before it (for skipping back)
   */
  private rotation = new Map<string, { queue: string[]; last?: string; history: string[] }>();
  intensity = 0;
  lastPop = 0;
  /**
   * The sound effects context's latencyHint, set before unlock(). Phones keep 'interactive': a tap
   * answers at once. The TV takes 'playback': larger buffers wake its audio thread less often.
   */
  latency: AudioContextLatencyCategory = 'interactive';
  /** the music is turned down for speech (the factor) */
  private ducked = 1;
  /** a phone in the background: no sound (see hold) */
  private held = false;
  /** the jingle that sounds (see jingle): its own gain, so that it can be cut */
  private jingling: { name: keyof typeof JINGLES; at: number; end: number; out: GainNode } | null =
    null;
  /** <audio> elements for speech, started in unlock() like the music's */
  private speech: HTMLAudioElement[] = [];

  /** `deps`: the music player's world (the tests pass fakes). */
  constructor(deps?: PlayerDeps) {
    super();
    this.sfxMuted = this.musicMuted = false;
    this.musicLevel = this.sfxLevel = 1;
    this.player = new MusicPlayer(
      {
        upcoming: () => this.upcoming(),
        advance: () => this.advance(),
        moved: () => this.emitTrack(true),
      },
      deps,
    );
    this.load(false);
    // back from another app or the lock screen: the phone may have stopped the audio meanwhile –
    // try to play on at once (without a gesture this can be refused, then the next tap does it)
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      wakeAudio(this.ctx);
      this.player.resume();
    });
  }

  /**
   * Keeps the settings under another localStorage prefix, with other defaults: the phone's sound
   * is not the TV's (both can run in one browser), and it starts muted – a phone next to the TV
   * should not play everything twice. Call it before the first unlock().
   */
  storeAs(prefix: string, { muted = false } = {}) {
    this.prefix = prefix;
    this.load(muted);
    this.applySfxVol();
    this.applyMusicVol();
  }

  private load(defaultMuted: boolean) {
    const get = (key: string) => {
      try {
        return localStorage.getItem(this.prefix + key);
      } catch {
        return null; // private mode
      }
    };
    const flag = (v: string | null) => (v == null ? defaultMuted : v === '1');
    const level = (v: string | null) => {
      const n = Number(v ?? 1);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
    };
    // sound effects and music can be muted separately (the old single setting = both)
    const legacy = get('muted');
    this.sfxMuted = flag(get('muted_sfx') ?? legacy);
    this.musicMuted = flag(get('muted_music') ?? legacy);
    this.musicLevel = level(get('music_vol'));
    this.sfxLevel = level(get('sfx_vol'));
    const genres = knownGenres(get('genres')?.split(','));
    this.genres = genres.length ? genres : DEFAULT_GENRES;
    this.player.setVolume(this.musicVol * this.ducked, 0);
    this.player.setSilent(this.musicVol === 0 || this.held);
  }

  private save(key: string, value: string) {
    try {
      localStorage.setItem(this.prefix + key, value);
    } catch {
      /* private mode */
    }
  }

  /**
   * Volume of the music elements, respecting the mute setting (the files are at the level the
   * music had in the old live engine, so 1 keeps its balance with the sound effects).
   */
  get musicVol() {
    return this.musicMuted ? 0 : this.musicLevel;
  }

  /** Target gain of the sound effect bus, respecting the mute setting and the volume. */
  get sfxVol() {
    return this.sfxMuted ? 0 : SFX_VOL * this.sfxLevel;
  }

  /** Name (SONGS key) of the track that is playing right now, or null. */
  get currentTrack(): string | null {
    if (this.externalTrack) return this.externalTrack;
    return this.music?.track ?? null;
  }

  /** Subscribes to track changes; returns the unsubscribe function. */
  onTrackChange(fn: () => void) {
    this.trackListeners.add(fn);
    return () => {
      this.trackListeners.delete(fn);
    };
  }

  /**
   * Was the last track change a playlist moving on by itself (the track had ended)? Else it was
   * cut: a skip, a new round, other music. The phones that play the TV's music go by it
   * (followMusic).
   */
  trackEnded = false;

  private emitTrack(ended = false) {
    this.trackEnded = ended;
    for (const fn of this.trackListeners) fn();
  }

  /** A game plays its own music (null: it stopped) – see externalTrack. */
  setExternalTrack(key: string | null) {
    if (this.externalTrack === key) return;
    this.externalTrack = key;
    this.emitTrack();
  }

  /** Volume of music a game plays itself (0..1): follows the music slider and mute switch. */
  get externalVol() {
    return this.musicMuted ? 0 : this.musicLevel;
  }

  /** Subscribes to volume, mute and genre changes; returns the unsubscribe function. */
  onVolumeChange(fn: () => void) {
    this.volumeListeners.add(fn);
    return () => {
      this.volumeListeners.delete(fn);
    };
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /**
   * Starts the sound without a gesture if the browser allows it: a page opened by a click on our
   * own pages (🎮, 📺, HOSTEN) may play at once. A short-lived context finds out – the engine's own
   * one, refused, would play everything it got meanwhile at once when the first click starts it.
   */
  async autostart(): Promise<boolean> {
    if (this.ctx || typeof AudioContext === 'undefined') return this.ready;
    const probe = new AudioContext();
    if (probe.state !== 'running')
      await new Promise<void>((res) => {
        probe.onstatechange = () => res();
        setTimeout(res, 300);
      });
    const allowed = probe.state === 'running';
    void probe.close().catch(() => {});
    if (allowed) this.unlock();
    return allowed;
  }

  /**
   * Must be called from a user gesture (or see autostart): makes the sound effects' context and
   * lets the music's and the speech's <audio> elements play.
   */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        // the device's own sample rate: no resampling, the sound effects are cheap
        this.ctx = new AC({ latencyHint: this.latency });
      } catch {
        this.ctx = new AC();
      }
      this.build();
      this.sfxBus.gain.value = this.sfxVol;
    }
    this.applySession();
    wakeAudio(this.ctx);
    this.blessSpeech();
    // a gesture: the page is in front
    if (this.held) this.hold(false);
    this.player.unlock(this.ctx);
    if (this.wanted && !this.music) this.playMusic(this.wanted);
  }

  /**
   * Only the sound effects' part of the synth: the master gain, a 9 kHz lowpass and a compressor
   * (as the sound effects always had), the effect bus, the pulse waves and the noise. The music's
   * buses and reverbs of Synth.build are for the renderer (scripts/render-music.ts); Synth stays
   * as it is, its code is part of the music's input hash.
   */
  override build() {
    const c = this.ctx!;
    this.master = c.createGain();
    this.master.gain.value = 0.6;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9000;
    const comp = c.createDynamicsCompressor();
    this.master.connect(lp).connect(comp).connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.pulse25 = this.makePulse(0.25);
    this.pulse12 = this.makePulse(0.125);
    const len = c.sampleRate;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  /**
   * While any sound is on, it plays through the iPhone's / iPad's Silent Mode (see
   * playThroughSilentMode) – only once the sound was started, a page that stays silent leaves the
   * phone's audio alone.
   */
  private applySession() {
    if (this.ctx) playThroughSilentMode(!(this.sfxMuted && this.musicMuted));
  }

  /** Mutes the sound effects (blips, dings, fanfares …). */
  setSfxMuted(m: boolean) {
    this.sfxMuted = m;
    this.save('muted_sfx', m ? '1' : '0');
    this.applySfxVol();
    this.applySession();
  }

  /** Sets the sound effect volume (0..1) and remembers it. */
  setSfxLevel(v: number) {
    this.sfxLevel = Math.max(0, Math.min(1, v));
    this.save('sfx_vol', String(this.sfxLevel));
    this.applySfxVol();
  }

  private applySfxVol() {
    for (const fn of this.volumeListeners) fn();
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
  }

  /** Mutes the music (the chiptune tracks and the clips of Song Quiz – see externalVol). */
  setMusicMuted(m: boolean) {
    this.musicMuted = m;
    this.save('muted_music', m ? '1' : '0');
    this.applyMusicVol();
    this.applySession();
  }

  /** Sets the music volume (0..1) and remembers it. */
  setMusicLevel(v: number) {
    this.musicLevel = Math.max(0, Math.min(1, v));
    this.save('music_vol', String(this.musicLevel));
    this.applyMusicVol();
  }

  /**
   * Muted (or at zero) the music's elements pause instead of playing at volume 0 – a slow TV box
   * decodes nothing nobody hears. Its track's clock runs on: turned on again, it plays from where
   * it would be by now (and the phones that follow it stay where the TV is).
   */
  private applyMusicVol() {
    for (const fn of this.volumeListeners) fn();
    if (!this.music?.fading) this.player.setVolume(this.musicVol * this.ducked, 0.05);
    this.player.setSilent(this.musicVol === 0 || this.held);
  }

  /**
   * A phone in the background stays quiet (Android plays a hidden tab's sound on): the music
   * pauses and the sound effects' context is suspended; false: both again (if they are on).
   */
  hold(on: boolean) {
    this.held = on;
    this.player.setSilent(this.musicVol === 0 || on);
    if (!this.ctx) return;
    if (on) void this.ctx.suspend().catch(() => {});
    else wakeAudio(this.ctx);
  }

  // ------------------------------------------------------------- music

  /** Plays a song or a playlist (PLAYLISTS: shuffled tracks that change every few bars). */
  playMusic(name: string) {
    const was = this.wanted;
    this.wanted = name;
    // nothing plays before unlock(), but the TV tells the phones what it is going to play
    if (!this.ctx) {
      if (was !== name) this.emitTrack();
      return;
    }
    if (this.music?.name === name && !this.music.fading) return;
    this.stopMusic(true);
    const list = PLAYLISTS[name] ?? null;
    if (!list && !SONGS[name]) return;
    this.player.setVolume(this.musicVol * this.ducked, 0);
    const m: Music = { name, list, track: name };
    if (list) this.nextTrack(m);
    const f = this.following;
    if (f?.name === name) m.follows = true;
    this.music = m;
    this.player.follows = !!m.follows;
    this.player.play(m.track, {
      loops: this.loops(m),
      sync: m.follows ? this.syncFor(m.track) : null,
    });
    this.emitTrack();
  }

  /**
   * Does the track loop until the round ends (a song, a playlist with `bars: 0`)? Else it moves on
   * at its end: a playlist to its next track, a phone to the TV's next one.
   */
  private loops(m: Music) {
    if (m.follows)
      return trackSteps({ song: SONGS[m.track], list: null, track: m.track, name: m.track }) === 0;
    return !(m.list && m.list.bars > 0);
  }

  /** where the TV's track is now (followMusic), if it is `track` */
  private syncFor(track: string): PlayerSync | null {
    const s = this.following?.sync;
    if (!s || s.track !== track) return null;
    return { ...s, ago: s.ago + (performance.now() / 1000 - this.following!.got) };
  }

  /** The tracks a playlist plays: all of them, of the menu music those of the ticked genres. */
  private tracksOf(name: string, list: Playlist): string[] {
    return name === 'menu' ? this.genres.flatMap((g) => GENRES[g]) : list.tracks;
  }

  /**
   * Ticks or unticks a genre of the menu music and remembers it. The last one stays: silence is what
   * the mute switch is for. A track that plays and is no longer wanted is skipped.
   */
  setGenre(genre: MusicGenre, on: boolean) {
    const next = knownGenres(on ? [...this.genres, genre] : this.genres.filter((g) => g !== genre));
    if (!next.length || next.length === this.genres.length) return;
    this.genres = next;
    this.save('genres', next.join(','));
    // a new shuffle, so that a genre just ticked comes up soon
    const r = this.rotation.get('menu');
    if (r) r.queue = [];
    const m = this.music;
    if (
      m?.name === 'menu' &&
      m.list &&
      !m.fading &&
      !this.tracksOf('menu', m.list).includes(m.track)
    )
      this.changeTrack(m, 1);
    for (const fn of this.volumeListeners) fn();
  }

  /** Refills a playlist's shuffled round: all its tracks, never the last one first. */
  private refill(r: { queue: string[]; last?: string }, name: string, list: Playlist) {
    if (r.queue.length) return;
    r.queue = [...this.tracksOf(name, list)].sort(() => Math.random() - 0.5);
    if (r.queue[0] === r.last && r.queue.length > 1) r.queue.push(r.queue.shift()!);
  }

  /**
   * Next track of a playlist: a shuffled round through all tracks, never the same one twice in a
   * row – also across playMusic calls (each round of a game gets the next track).
   */
  nextTrack(m: Pick<Music, 'name' | 'list' | 'track'>) {
    if (!m.list) return;
    let r = this.rotation.get(m.name);
    if (!r) this.rotation.set(m.name, (r = { queue: [], history: [] }));
    // the track that played until now (a new round: the one of the last round) – for skipping back
    const before = m.track !== m.name ? m.track : r.last;
    if (before) r.history = [...r.history, before].slice(-HISTORY);
    this.refill(r, m.name, m.list);
    m.track = r.last = r.queue.shift()!;
  }

  /** Back to the track before (it comes next again afterwards); none: this one from the start. */
  prevTrack(m: Music) {
    const r = this.rotation.get(m.name);
    // (not back to a genre that was unticked meanwhile)
    const tracks = m.list ? this.tracksOf(m.name, m.list) : [];
    let prev = r?.history.pop();
    while (r && prev && !tracks.includes(prev)) prev = r.history.pop();
    if (r && prev) {
      r.queue.unshift(m.track);
      m.track = r.last = prev;
    }
  }

  /** The track a playlist plays next (its element is loaded early). */
  private upcoming(): string | null {
    const m = this.music;
    if (!m) return null;
    if (m.then) return PLAYLISTS[m.then] ? null : m.then;
    const r = this.rotation.get(m.name);
    if (!m.list || !(m.list.bars > 0) || !r) return null;
    this.refill(r, m.name, m.list);
    return r.queue[0];
  }

  /** The track that doesn't loop has ended (MusicPlayer): what comes next. */
  private advance(): Advance {
    const m = this.music;
    if (!m) return 'loop';
    if (m.then) {
      // the track that followMusic was waiting for
      const name = m.then;
      m.then = undefined;
      m.name = name;
      m.list = PLAYLISTS[name] ?? null;
      m.track = name;
      if (m.list) this.nextTrack(m);
      return { track: m.track, loops: this.loops(m), sync: this.syncFor(m.track) };
    }
    // a phone: the TV says what comes next (if it doesn't, the track starts over)
    if (m.follows) return 'hold';
    if (m.list && m.list.bars > 0) {
      this.nextTrack(m);
      return { track: m.track, loops: false };
    }
    return 'loop';
  }

  /** A new round: a playing playlist cuts over to its next track. */
  nextRound() {
    if (this.ctx && this.music?.list && !this.music.fading) this.changeTrack(this.music, 1);
  }

  /** Can the host skip tracks right now? Only in a playlist, not in a game's own music. */
  get canSkip() {
    const m = this.music;
    return !!this.ctx && !this.externalTrack && !!m?.list && !m.fading;
  }

  /** The host skips: 1 = the next track of the playlist, -1 = the one before. */
  skipTrack(dir: 1 | -1) {
    if (this.music && this.canSkip) this.changeTrack(this.music, dir);
  }

  private changeTrack(m: Music, dir: 1 | -1) {
    if (dir > 0) this.nextTrack(m);
    else this.prevTrack(m);
    m.then = undefined;
    this.player.play(m.track, { loops: this.loops(m) });
    this.emitTrack();
  }

  /**
   * Changes to another song or playlist the way a skip changes tracks: what played so far is cut
   * and the new music starts right away (music that follows the game, e.g. a team reaching a new
   * age). The same name again changes nothing. playMusic does the same (it cuts the music before
   * too); this name says what the game means.
   */
  switchMusic(name: string) {
    this.playMusic(name);
  }

  /**
   * Plays what another device plays (the phones and the PC play the TV's track), from where it is
   * there. The TV's track moving on by itself (`ended`) doesn't cut the one playing here: it plays
   * to its own end first (the two are seldom more than a moment apart). A skip, a new round or
   * other music cut over at once, as on the TV. The same track again: back in step only if the two
   * are more than DRIFT apart, never for the tempo alone.
   */
  followMusic(name: string, { ended = false, sync = null }: FollowOptions = {}) {
    const m = this.music;
    this.following = { name, sync, got: performance.now() / 1000 };
    if (sync) {
      // (no mood change: that is the TV's)
      this.intensity = sync.intensity;
      this.player.setIntensity(sync.intensity);
      // it fades out there
      if (sync.fade) {
        if (m && !m.fading) this.fadeOutMusic(sync.fade);
        return;
      }
    }
    if (
      ended &&
      this.ctx &&
      m &&
      !m.fading &&
      m.name !== name &&
      (PLAYLISTS[name] || SONGS[name]) &&
      !this.player.loopsNow &&
      !this.player.pastEnd
    ) {
      m.then = name;
      return;
    }
    if (m?.name === name && !m.fading) {
      if (sync && m.follows) this.player.follow(sync);
    } else this.playMusic(name);
  }

  /** the music this device follows (followMusic), also before its sound is unlocked */
  private following: {
    name: string;
    sync: (MusicPosition & { ago: number }) | null;
    /** when it came (performance.now() in seconds) */
    got: number;
  } | null = null;

  /** Where the music is, for the devices that follow it (null: nothing plays). */
  get position(): MusicPosition | null {
    const m = this.music;
    const w = m && this.ctx ? this.player.where() : null;
    if (!m || !w) return null;
    return { ...w, intensity: this.intensity, ...(m.fading ? { fade: m.fading } : {}) };
  }

  /** Stops the music: what played is cut with a short fade. */
  stopMusic(keepWanted = false) {
    const was = this.wanted;
    if (!keepWanted) {
      this.wanted = null;
      this.following = null;
    }
    if (!this.music) {
      if (was !== this.wanted) this.emitTrack();
      return;
    }
    this.music = null;
    this.player.stop();
    this.emitTrack();
  }

  fadeOutMusic(sec = 0.6) {
    // nothing plays (yet): it isn't wanted any more either
    if (!this.music || !this.ctx) return this.stopMusic();
    const m = this.music;
    m.fading = sec;
    for (const fn of this.moodListeners) fn();
    this.player.setVolume(0, sec);
    setTimeout(() => {
      if (this.music === m) this.stopMusic();
      if (!this.music?.fading) this.player.setVolume(this.musicVol * this.ducked, 0);
    }, sec * 1000);
    this.wanted = null;
  }

  /** Turns the music down while somebody talks (the AI moderator) – and back up. */
  duck(on: boolean, level = 0.25) {
    this.ducked = on ? level : 1;
    if (!this.music?.fading) this.player.setVolume(this.musicVol * this.ducked, DUCK_SEC);
  }

  /** Lets the speech elements play later without a gesture (like the music's, see unlock). */
  private blessSpeech() {
    if (this.speech.length || typeof Audio === 'undefined') return;
    for (let i = 0; i < 2; i++) {
      const el = new Audio();
      el.src = SILENCE;
      el.play().then(
        () => el.src === SILENCE && el.pause(),
        () => {},
      );
      this.speech.push(el);
    }
  }

  /**
   * Plays speech (MP3 or WAV of the AI moderator, a game's recordings) in an <audio> element of its
   * own, at full quality; the music ducks meanwhile. Resolves when done (or when it can't play).
   */
  async playVoice(mp3: ArrayBuffer, duck = 0.25): Promise<void> {
    const type = new TextDecoder().decode(mp3.slice(0, 4)) === 'RIFF' ? 'audio/wav' : 'audio/mpeg';
    const url = URL.createObjectURL(new Blob([mp3], { type }));
    // a free one of the elements started in unlock(), else a new one (it may be refused then)
    const el = this.speech.find((e) => e.paused || e.ended) ?? new Audio();
    el.src = url;
    el.volume = VOICE_VOL;
    this.duck(true, duck);
    try {
      await new Promise<void>((res) => {
        el.onended = () => res();
        el.onerror = () => res();
        el.play().catch(() => res());
      });
    } finally {
      el.onended = el.onerror = null;
      el.pause();
      URL.revokeObjectURL(url);
      this.duck(false);
    }
  }

  // ----------------------------------------------------------- one engine for two pages

  /**
   * This device makes the lobby's music: the host screen in the page starts and stops it (a TV has
   * no such page around it). Else the page plays what the lobby's TV plays (followMusic) and the
   * host screen's music calls do nothing – until the TV goes and this device takes over: what the
   * host screen asked for last starts then.
   */
  get leads() {
    return this.leading;
  }
  set leads(on: boolean) {
    if (on === this.leading) return;
    this.leading = on;
    if (on) this.guest?.takeOver();
    else if (this.guest) this.setExternalTrack(null);
  }
  private leading = false;
  private guest: { view: Chip; leave: () => void; takeOver: () => void } | null = null;

  /**
   * This engine for the host screen in a frame of the page (`?embed`, see tvview.ts): one engine,
   * one volume, one music – never two copies that play side by side. Its music only counts while
   * this device `leads`, its named sound effects too (else they come from the TV, `relayed`).
   * What it overrides or subscribes to (relaySfx, onTrackChange …) stays with it and ends when the
   * frame goes or loads another page.
   */
  shareWith(win: Window, relayed: readonly string[]): Chip {
    this.guest?.leave();
    const own = new Map<PropertyKey, unknown>();
    const offs: (() => void)[] = [];
    /** the last music the host screen asked for, also while another device leads */
    const asked: { name: string | null; intensity: number; external: string | null } = {
      name: null,
      intensity: 0,
      external: null,
    };
    const note = (k: PropertyKey, [x]: unknown[]) => {
      if (k === 'playMusic' || k === 'switchMusic') asked.name = x as string;
      else if (k === 'stopMusic' || k === 'fadeOutMusic') asked.name = null;
      else if (k === 'setIntensity') asked.intensity = x as number;
      else if (k === 'setExternalTrack') asked.external = x as string | null;
    };
    const musical = new Set<PropertyKey>([
      'playMusic',
      'switchMusic',
      'stopMusic',
      'fadeOutMusic',
      'nextRound',
      'skipTrack',
      'setIntensity',
      'setExternalTrack',
      'fx',
      ...relayed,
    ]);
    for (const k of ['onTrackChange', 'onVolumeChange', 'onMoodChange'] as const)
      own.set(k, (fn: () => void) => {
        const off = this[k](fn);
        offs.push(off);
        return off;
      });
    const view: Chip = new Proxy(this, {
      get: (chip, k) => {
        if (own.has(k)) return own.get(k);
        const v = Reflect.get(chip, k, chip);
        if (typeof v !== 'function') return v;
        // relaySfx overrides methods of what it is called on: this view, not the page's engine
        const bound = v.bind(k === 'relaySfx' ? view : chip);
        const fn = musical.has(k)
          ? (...a: unknown[]) => {
              note(k, a);
              return chip.leads ? bound(...a) : undefined;
            }
          : bound;
        own.set(k, fn);
        return fn;
      },
      set: (chip, k, v) =>
        typeof v === 'function' ? !!own.set(k, v) : Reflect.set(chip, k, v, chip),
      deleteProperty: (_chip, k) => own.delete(k) || true,
    });
    const leave = () => {
      if (this.guest?.view !== view) return;
      this.guest = null;
      for (const off of offs) off();
      // what the host screen started goes with it
      if (this.leads) {
        this.setExternalTrack(null);
        this.stopMusic();
      }
    };
    const takeOver = () => {
      this.setIntensity(asked.intensity);
      if (asked.external) this.setExternalTrack(asked.external);
      if (asked.name) this.playMusic(asked.name);
    };
    this.guest = { view, leave, takeOver };
    win.addEventListener('pagehide', leave);
    return view;
  }

  /** How tense the music is (0..1): the tempo, and the calm or tense render of a suspense track. */
  setIntensity(x: number) {
    const was = this.intensity;
    this.intensity = Math.max(0, Math.min(1, x));
    this.player.setIntensity(this.intensity);
    if (this.intensity !== was) for (const fn of this.moodListeners) fn();
  }

  /** Subscribes to the intensity changing and the music fading out; returns the unsubscribe function. */
  onMoodChange(fn: () => void) {
    this.moodListeners.add(fn);
    return () => {
      this.moodListeners.delete(fn);
    };
  }

  // ---------------------------------------------------------------- sfx

  /**
   * Plays a sound of the library (audio/fx.ts, listen: /preview.html?sounds): guns, explosions,
   * hits, creatures … A burst needs no throttle in the game: the same sound again within its `gap`
   * is left out. Every shot sounds a little different. Returns whether it counted.
   */
  fx(name: FxName, { vol = 1, rate, wait = 0, bus = null }: FxOptions = {}): boolean {
    const def = Object.hasOwn(FX, name) ? FX[name] : null;
    if (!def) return false;
    const now = performance.now();
    const at = now + wait * 1000;
    if (Math.abs(at - (this.fxAt.get(name) ?? -Infinity)) < (def.gap ?? 60)) return false;
    this.fxAt.set(name, at);
    const c = this.ctx;
    // muted: nothing to make
    if (!c || (!bus && this.sfxVol === 0)) return true;
    const src = c.createBufferSource();
    src.buffer = this.fxBuffer(name);
    src.playbackRate.value =
      rate === undefined ? 0.96 + Math.random() * 0.08 : Math.max(0.25, Math.min(4, rate));
    const g = c.createGain();
    g.gain.value = def.vol * Math.max(0, Math.min(2, vol));
    src.connect(g).connect(bus ?? this.sfxBus);
    src.onended = () => g.disconnect();
    src.start(c.currentTime + Math.max(0, wait));
    return true;
  }

  /**
   * Makes library sounds ahead of time, one after the other between two frames: a screen that is
   * going to need them calls it when it opens, so that the first shot does not cost a frame.
   */
  loadFx(...names: FxName[]) {
    const next = () => {
      const name = names.shift();
      if (!name) return;
      fxSamples(name);
      setTimeout(next, 30);
    };
    setTimeout(next, 30);
  }

  /** when a library sound last played (performance.now()) */
  private fxAt = new Map<FxName, number>();
  private fxBuffers = new Map<FxName, AudioBuffer>();

  private fxBuffer(name: FxName): AudioBuffer {
    let buf = this.fxBuffers.get(name);
    if (!buf) {
      const data = fxSamples(name);
      buf = this.ctx!.createBuffer(1, data.length, FX_RATE);
      buf.copyToChannel(data, 0);
      this.fxBuffers.set(name, buf);
    }
    return buf;
  }

  /**
   * Calls `fn(name, args)` whenever one of the named sound effects is played (before it plays,
   * muted or not) – the TV passes them on to the phones. Only number and boolean arguments
   * are passed on (booleans as 0 / 1). Sounds of the library go by their own name, with volume and
   * rate; of the `small` ones only some, so that a machine gun leaves room for the rest. Returns
   * the function that stops it.
   */
  relaySfx(names: readonly string[], fn: (name: string, args: number[]) => void): () => void {
    const self = this as unknown as Record<string, (...a: unknown[]) => unknown>;
    const originals = new Map<string, (...a: unknown[]) => unknown>();
    for (const name of names) {
      const orig = self[name];
      if (typeof orig !== 'function' || Object.hasOwn(this, name)) continue;
      originals.set(name, orig);
      self[name] = (...a: unknown[]) => {
        const args = a
          .slice(0, 2)
          .filter((x) => typeof x === 'number' || typeof x === 'boolean')
          .map(Number);
        fn(name, args);
        return orig.apply(this, a);
      };
    }
    if (!Object.hasOwn(this, 'fx')) {
      const orig = self.fx;
      originals.set('fx', orig);
      let smallAt = -Infinity;
      self.fx = (...a: unknown[]) => {
        const played = orig.apply(this, a);
        const [name, o = {}] = a as [FxName, FxOptions?];
        const now = performance.now();
        if (!played || o.bus || !names.includes(name)) return played;
        if (FX[name].small) {
          if (now - smallAt < FX_RELAY_GAP) return played;
          smallAt = now;
        }
        const args = o.rate === undefined ? [o.vol ?? 1] : [o.vol ?? 1, o.rate];
        const pass = () => fn(name, args);
        if (o.wait) setTimeout(pass, o.wait * 1000);
        else pass();
        return played;
      };
    }
    return () => {
      for (const name of originals.keys()) delete self[name];
    };
  }

  /** Plays a sound effect another screen passed on (relaySfx) – unknown names do nothing. */
  playSfx(names: readonly string[], name: string, args: readonly number[] = []) {
    if (!names.includes(name)) return;
    if (Object.hasOwn(FX, name)) {
      const [vol = 1, rate] = args.map((x) => (Number.isFinite(x) ? x : 1));
      this.fx(name as FxName, { vol, rate });
      return;
    }
    const f = (this as unknown as Record<string, unknown>)[name];
    if (typeof f !== 'function') return;
    const nums = args.slice(0, 2).map((x) => (Number.isFinite(x) ? x : 0));
    (f as (...a: unknown[]) => unknown).apply(this, nums);
  }

  /**
   * The drum kick of the synth plays on the music's bus, which the live engine has no more: here it
   * is a sound effect (drumroll), at the level it had on the music bus.
   */
  override kick(t: number, vol = 0.5) {
    super.kick(t, (vol * MUSIC_VOL) / SFX_VOL);
  }

  /**
   * A start in the past means now. `t` is the context's time, so `t: 0` lies long ago in a running
   * game: the sound would be over before it began, and nobody would hear it.
   */
  private soon(t: number | undefined) {
    const now = this.ctx?.currentTime ?? 0;
    return t === undefined ? now : Math.max(t, now);
  }
  override tone(o: ToneOptions) {
    super.tone({ ...o, t: this.soon(o.t) });
  }
  override noise(o: NoiseOptions) {
    super.noise({ ...o, t: this.soon(o.t) });
  }

  seq(
    notes: number[],
    {
      step = 0.07,
      wave = 'square',
      vol = 0.15,
      dur = null,
      t = null,
      bus = null,
    }: {
      step?: number;
      wave?: OscillatorType | 'pulse';
      vol?: number;
      dur?: number | null;
      /** start (AudioContext time), default now */
      t?: number | null;
      bus?: AudioNode | null;
    } = {},
  ) {
    if (!this.ctx) return;
    const t0 = t ?? this.ctx.currentTime + 0.01;
    notes.forEach(
      (n, i) =>
        n &&
        this.tone({
          freq: midi(n),
          t: t0 + i * step,
          dur: dur || step * 1.2,
          wave: wave === 'pulse' ? this.pulse25 : wave,
          vol,
          bus,
        }),
    );
  }

  /**
   * Plays one of the JINGLES on a gain of its own, `sec` long, `wait` seconds from now – unless a
   * heavier one sounds. What sounds is cut. `play` gets the start time and the bus.
   */
  private jingle(
    name: keyof typeof JINGLES,
    sec: number,
    play: (t0: number, bus: GainNode) => void,
    wait = 0,
  ) {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    const on = this.jingling;
    if (on && now < on.end) {
      if (JINGLES[name] < JINGLES[on.name]) return;
      if (name === on.name && now - on.at < JINGLE_AGAIN) return;
      on.out.gain.setTargetAtTime(0, now, JINGLE_CUT / 3);
      setTimeout(() => on.out.disconnect(), 200);
    }
    const out = c.createGain();
    out.connect(this.sfxBus);
    const t0 = now + 0.02 + Math.max(0, Math.min(2, wait));
    this.jingling = { name, at: now, end: t0 + sec, out };
    play(t0, out);
  }

  blip() {
    this.seq([84], { step: 0.05, vol: 0.08 });
  }
  click() {
    this.seq([79], { step: 0.03, vol: 0.06 });
  }
  join() {
    this.seq([72, 76, 79, 84], { step: 0.06, wave: 'pulse', vol: 0.14 });
  }
  submit() {
    if (this.ctx) this.tone({ freq: 660, slide: 1320, dur: 0.1, vol: 0.1, wave: this.pulse25 });
  }
  tick(urgent = false) {
    if (this.ctx)
      this.tone({
        freq: urgent ? 1760 : 1320,
        dur: 0.035,
        vol: urgent ? 0.09 : 0.05,
        wave: 'square',
      });
  }
  ding() {
    this.seq([88, 93], { step: 0.09, wave: 'pulse', vol: 0.14, dur: 0.4 });
  }
  coin() {
    this.seq([83, 88], { step: 0.07, vol: 0.12, dur: 0.25 });
  }
  achievement() {
    this.jingle('achievement', 0.4, (t, bus) =>
      this.seq([72, 76, 79, 84, 88, 91, 96], { step: 0.045, wave: 'pulse', vol: 0.11, t, bus }),
    );
  }

  pop() {
    const now = performance.now();
    if (!this.ctx || now - this.lastPop < 70) return;
    this.lastPop = now;
    this.tone({
      freq: 900 + Math.random() * 600,
      slide: 1800 + Math.random() * 400,
      dur: 0.06,
      vol: 0.035,
      wave: this.pulse12,
    });
  }

  /** Wrong, or the time is up: harsh. For a small mishap see oops(). */
  buzzer() {
    this.jingle('buzzer', 0.6, (t, bus) => {
      this.tone({ freq: 98, t, dur: 0.6, vol: 0.18, wave: 'sawtooth', bus });
      this.tone({ freq: 104, t, dur: 0.6, vol: 0.12, wave: 'square', bus });
    });
  }

  /** A small mishap (gutter ball, nobody knew it, time ran out): two short falling notes. */
  oops() {
    this.jingle('oops', 0.45, (t, bus) => {
      this.tone({ freq: midi(67), t, dur: 0.14, wave: this.pulse25, vol: 0.12, bus });
      this.tone({
        freq: midi(63),
        slide: midi(60),
        t: t + 0.15,
        dur: 0.28,
        wave: this.pulse25,
        vol: 0.12,
        bus,
      });
    });
  }

  /**
   * Somebody won a round, a duel, a flight …: a short, bright run up to a chord. The end of the
   * whole game is the podium's fanfare(). `wait` (seconds): after the explosion that decided it.
   */
  win(wait = 0) {
    this.jingle(
      'win',
      1,
      (t, bus) => {
        this.seq([67, 72, 76], { step: 0.09, wave: 'pulse', vol: 0.14, t, bus });
        for (const n of [72, 76, 79])
          this.tone({
            freq: midi(n),
            t: t + 0.28,
            dur: 0.65,
            wave: n === 79 ? this.pulse25 : 'square',
            vol: n === 79 ? 0.12 : 0.05,
            bus,
          });
        this.tone({ freq: midi(48), t: t + 0.28, dur: 0.6, wave: 'triangle', vol: 0.26, bus });
      },
      wait,
    );
  }

  /**
   * A round is over and nobody won it (a draw, everybody out, playing alone): a calm close, neither
   * happy nor sad. `wait`: like win().
   */
  roundOver(wait = 0) {
    this.jingle(
      'roundOver',
      0.9,
      (t, bus) => {
        this.seq([79, 74], { step: 0.15, wave: 'triangle', vol: 0.22, t, bus });
        for (const n of [60, 67, 72])
          this.tone({
            freq: midi(n),
            t: t + 0.32,
            dur: 0.55,
            wave: 'triangle',
            vol: n === 60 ? 0.2 : 0.13,
            bus,
          });
      },
      wait,
    );
  }

  drumroll(sec = 1.6) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let x = 0; x < sec; x += 0.045)
      this.noise({ t: t0 + x, dur: 0.04, vol: 0.04 + 0.14 * (x / sec), hp: 900 });
    this.noise({ t: t0 + sec, dur: 0.7, vol: 0.22, hp: 4000 });
    this.kick(t0 + sec, 0.7);
  }

  /**
   * The whole game is won (the podium) – or something as rare as a perfect strike streak. `which`:
   * one of the FANFARES by any whole number (the podium counts on, so that it isn't always the same;
   * the phones hear the TV's).
   */
  fanfare(which = 0) {
    const { run, chord, bass } = FANFARES[Math.abs(Math.trunc(which)) % FANFARES.length];
    this.jingle('fanfare', 2.6, (t0, bus) => {
      for (const [n, at] of run)
        this.tone({ freq: midi(n), t: t0 + at, dur: 0.22, wave: this.pulse25, vol: 0.15, bus });
      for (const n of chord)
        this.tone({
          freq: midi(n),
          t: t0 + 1.2,
          dur: 1.4,
          wave: n === chord.at(-1) ? this.pulse25 : 'square',
          vol: 0.07,
          vibrato: true,
          bus,
        });
      this.tone({ freq: midi(bass), t: t0 + 1.2, dur: 1.4, wave: 'triangle', vol: 0.35, bus });
      this.noise({ t: t0 + 1.2, dur: 1, vol: 0.15, hp: 5000, bus });
    });
  }

  /**
   * The whole game is lost, and that is the joke (the Durak): a long sad trombone. Never for one
   * player going out while the others play on – that is a thud().
   */
  sad() {
    this.jingle('sad', 2.4, (t0, bus) => {
      [67, 66, 65].forEach((n, i) =>
        this.tone({
          freq: midi(n),
          t: t0 + i * 0.42,
          dur: 0.38,
          wave: this.pulse25,
          vol: 0.12,
          bus,
        }),
      );
      this.tone({
        freq: midi(64),
        slide: midi(62),
        t: t0 + 1.26,
        dur: 1.1,
        wave: this.pulse25,
        vol: 0.12,
        vibrato: true,
        bus,
      });
    });
  }

  chips(n = 3) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.045 + Math.random() * 0.02;
      this.tone({ freq: 2400 + Math.random() * 900, t, dur: 0.03, vol: 0.05, wave: 'square' });
      this.noise({ t, dur: 0.03, vol: 0.06, hp: 5000 });
    }
  }

  /**
   * "Cashing in": coins pouring onto a pile of coins. The bigger the win (in big blinds), the
   * longer it pours (0.7 … 4.5 s); it starts thin, gets dense, trickles out and ends with a ka-ching.
   */
  cashIn(amount: number, unit = 1): number {
    if (!this.ctx) return 0;
    const sec = Math.max(
      0.7,
      Math.min(4.5, 0.6 + Math.log2(Math.max(1, amount / Math.max(1, unit))) * 0.45),
    );
    const t0 = this.ctx.currentTime + 0.02;
    let t = 0;
    while (t < sec) {
      const p = t / sec;
      // density: ramps up quickly, stays, then trickles out
      const gap =
        0.018 +
        0.09 * (p < 0.15 ? 1 - p / 0.15 : p > 0.8 ? (p - 0.8) / 0.2 : 0) +
        Math.random() * 0.025;
      const at = t0 + t;
      const pitch = 2000 + Math.random() * 1600 - p * 400;
      // a coin: short bright ping + metallic click, sometimes a second bounce
      this.tone({
        freq: pitch,
        t: at,
        dur: 0.045,
        vol: 0.035 + Math.random() * 0.02,
        wave: 'square',
      });
      this.tone({ freq: pitch * 1.5, t: at + 0.004, dur: 0.03, vol: 0.015, wave: 'triangle' });
      this.noise({ t: at, dur: 0.02, vol: 0.04, hp: 6000 });
      if (Math.random() < 0.35)
        this.tone({ freq: pitch * 0.94, t: at + 0.05, dur: 0.025, vol: 0.018, wave: 'square' });
      // the pile rustles underneath
      if (Math.random() < 0.3) this.noise({ t: at, dur: 0.06, vol: 0.025, hp: 3000, lp: 9000 });
      t += gap;
    }
    // ka-ching
    this.tone({ freq: midi(91), t: t0 + sec + 0.05, dur: 0.12, vol: 0.09, wave: this.pulse25 });
    this.tone({ freq: midi(96), t: t0 + sec + 0.14, dur: 0.45, vol: 0.09, wave: this.pulse25 });
    return sec;
  }

  /**
   * A dull, heavy thud: something soft hits the ground (a low sine drop plus a muffled bump).
   * Somebody is out while the game goes on.
   */
  thud() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this.tone({ freq: 110, slide: 40, t: t0, dur: 0.22, vol: 0.45, wave: 'sine' });
    this.tone({ freq: 70, slide: 35, t: t0, dur: 0.3, vol: 0.25, wave: 'triangle' });
    this.noise({ t: t0, dur: 0.08, vol: 0.18, hp: 30, lp: 400 });
  }

  knock() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    [0, 0.12].forEach((d) =>
      this.tone({ freq: 180, slide: 90, t: t0 + d, dur: 0.07, vol: 0.3, wave: 'triangle' }),
    );
  }

  flip() {
    if (!this.ctx) return;
    this.noise({ dur: 0.12, vol: 0.1, hp: 3000 });
    this.seq([0, 0, 81, 86], { step: 0.05, wave: 'pulse', vol: 0.1 });
  }

  alarm() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < 4; i++)
      this.tone({
        freq: i % 2 ? 660 : 880,
        t: t0 + i * 0.12,
        dur: 0.11,
        vol: 0.09,
        wave: 'square',
      });
  }

  whoosh() {
    if (!this.ctx) return;
    this.noise({ dur: 0.35, vol: 0.12, hp: 2500 });
  }
}

/**
 * The page's engine. The host screen in the player page (`?embed`) has none of its own: it uses the
 * one of the page around it.
 */
export const audio: Chip = enclosing() ?? new Chip();

/** A page that shows the host screen in a frame lends it its engine (see Chip.shareWith). */
declare global {
  interface Window {
    psAudio?: (frame: Window) => Chip;
  }
}
function enclosing(): Chip | null {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return null;
  try {
    return window.parent.psAudio?.(window) ?? null;
  } catch {
    return null; // a page of another origin around us
  }
}

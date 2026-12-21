/**
 * Tiny procedural chiptune engine (WebAudio). No audio files – everything is synthesized
 * with pulse/triangle oscillators and noise, NES style (the techno tracks add filtered saws and a
 * distorted kick, the Nordic ambience of Besiedeln a long hall).
 */
import { MUSIC_VOL, Synth, midi } from './audio/synth.ts';
import { PLAYLISTS, SONGS, trackSteps, type Playlist, type Song } from './audio/songs.ts';
import { playThroughSilentMode, wakeAudio } from './audio-wake.ts';
import { every } from './every.ts';

/**
 * How far ahead the music is scheduled (seconds). WebAudio plays the notes on time, but the
 * scheduler that hands them over runs on the page's main thread: a game loading its screen, a
 * busy render or the PC's TV picture in a frame can hold it up for a moment, and whatever wasn't
 * handed over by then comes too late. The price: tempo and suspense follow the intensity up to this
 * much later. A hidden tab gets the scheduler's ticks late (the browser
 * throttles it): a long buffer keeps it playing on.
 */
export const MUSIC_AHEAD = 1;
export const MUSIC_AHEAD_HIDDEN = 2;
/** how often the scheduler looks (ms; from a worker, see every()) */
const MUSIC_TICK_MS = 25;

/**
 * The engine's sample rate (Hz). Everything it plays goes through a 9 kHz lowpass (see
 * Synth.build), so 24 kHz – sound up to 12 kHz – loses nothing you hear and halves what the audio
 * thread computes: a slow TV box (Android TV) lagged with the music on. Recorded audio played
 * through the engine is cut at 12 kHz too (the Piper voices are 22 kHz anyway): clips that must
 * sound like the original play in an <audio> element of their own, like the Song Quiz clips
 * (song-player.ts).
 * See docs/dev/audio-performance.md.
 */
export const MUSIC_RATE = 24000;

// the songs and the synth live in audio/ (the music renderer uses them without the engine)
export { PLAYLISTS, SONGS } from './audio/songs.ts';
export type { Playlist, Song } from './audio/songs.ts';
export { Synth } from './audio/synth.ts';
export type { NoiseOptions, RiserOptions, SynthOptions, ToneOptions } from './audio/synth.ts';

// ---------------------------------------------------------------- engine

/** tracks remembered per playlist for skipping back */
const HISTORY = 20;
/** speech of the AI moderator (straight to the speakers, not through the master bus) */
const VOICE_VOL = 1;
const SFX_VOL = 0.9;

/** Where a track is: `step` starts at `t` (s on this device's clock, performance.now()). */
interface Place {
  step: number;
  t: number;
}

/** The music that is playing: a song, or a playlist moving through its tracks. */
interface Music {
  name: string;
  song: Song | null;
  list: Playlist | null;
  track?: string;
  step: number;
  next: number;
  /** fadeOutMusic() is about to stop it: over so many seconds */
  fading?: number;
  /** what plays once this track has ended, and from where (followMusic: the TV's track moved on) */
  then?: { name: string; at: Place | null };
  /** it follows the TV's music: the end of the track waits for what the TV plays next */
  follows?: boolean;
  /** … since when it waits (ctx time) */
  heldAt?: number;
  /** stops the scheduler's ticks */
  stop?: () => void;
}

/** Where the music is (Chip.position). */
export interface MusicPosition {
  step: number;
  in: number;
  intensity: number;
  fade?: number;
}

/** Chip.followMusic: did the TV's last track end by itself, and where the new one is there. */
export interface FollowOptions {
  ended?: boolean;
  sync?: MusicPosition | null;
}

export class Chip extends Synth<AudioContext> {
  sfxMuted: boolean;
  musicMuted: boolean;
  /** music volume, 0..1 (scales MUSIC_VOL; the mute switch is separate so unmuting restores it) */
  musicLevel: number;
  /** sound effect volume, 0..1 (scales SFX_VOL; like musicLevel) */
  sfxLevel: number;
  /** where the settings are kept in localStorage (see storeAs) */
  private prefix = 'pp_';
  music: Music | null = null;
  /** called whenever the playing track changes (or the music stops) */
  private trackListeners = new Set<() => void>();
  /** called whenever the music volume or its mute switch changes */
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
   * The context's latencyHint, set before unlock(). Phones keep 'interactive': a tap answers at
   * once. The TV takes 'playback': larger buffers wake its audio thread less often – a slow TV box
   * keeps up – and its sound lags a little (what the phones play along with allows for it, see
   * heard).
   */
  latency: AudioContextLatencyCategory = 'interactive';

  constructor() {
    super();
    this.sfxMuted = this.musicMuted = false;
    this.musicLevel = this.sfxLevel = 1;
    this.load(false);
    // back from another app or the lock screen: the phone may have stopped the audio meanwhile –
    // try to play on at once (without a gesture this can be refused, then the next tap does it)
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (!document.hidden) wakeAudio(this.ctx);
      // going to the background: fill the long buffer now, before the ticks slow down
      else if (this.music) this.schedule(this.music);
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
    this.applySilence();
  }

  private save(key: string, value: string) {
    try {
      localStorage.setItem(this.prefix + key, value);
    } catch {
      /* private mode */
    }
  }

  /** Target gain of the music bus, respecting the mute setting and the volume. */
  get musicVol() {
    return this.musicMuted ? 0 : MUSIC_VOL * this.musicLevel;
  }

  /** Target gain of the sound effect bus, respecting the mute setting and the volume. */
  get sfxVol() {
    return this.sfxMuted ? 0 : SFX_VOL * this.sfxLevel;
  }

  /** Name (SONGS key) of the track that is playing right now, or null. */
  get currentTrack(): string | null {
    if (this.externalTrack) return this.externalTrack;
    const m = this.music;
    if (!m) return null;
    return m.track ?? m.name;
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

  /** Subscribes to music / sound effect volume and mute changes; returns the unsubscribe function. */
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

  /** Must be called from a user gesture (or see autostart). */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC({ sampleRate: MUSIC_RATE, latencyHint: this.latency });
      } catch {
        // an old browser that only plays at the device's rate
        this.ctx = new AC();
      }
      const c = this.ctx;
      // its clock stands still until it runs: only now is it known where the music is
      c.addEventListener('statechange', () => c.state === 'running' && this.realign());
      this.build();
      this.musicGain.gain.value = this.musicVol;
      this.sfxBus.gain.value = this.sfxVol;
    }
    this.applySession();
    wakeAudio(this.ctx);
    if (this.wanted && !this.music) this.playMusic(this.wanted);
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

  /** nobody hears the music: no notes are made, only the steps go on (see schedule) */
  private silent = false;

  /**
   * The music went silent or is heard again. Silent: what is already scheduled goes too – notes
   * nobody hears cost a slow TV PC as much as loud ones. Heard again: back to the step that is due
   * now, not only to the next one to be scheduled (up to MUSIC_AHEAD later).
   */
  private applySilence() {
    const silent = this.musicVol === 0;
    if (silent === this.silent) return;
    this.silent = silent;
    const m = this.music;
    const c = this.ctx;
    if (!m?.song || !c || m.fading) return;
    if (silent) return this.cutTrack();
    if (m.song.drones) {
      // its drones started with the track: from the top, as for a device that joins later
      m.step = 0;
      m.next = c.currentTime + 0.05;
      this.emitTrack();
    } else {
      const d = 60 / m.song.bpm(this.intensity) / 4;
      const n = Math.min(m.step, Math.max(0, Math.floor((m.next - c.currentTime) / d)));
      m.step -= n;
      m.next -= n * d;
    }
    this.schedule(m);
  }

  private applyMusicVol() {
    this.applySilence();
    for (const fn of this.volumeListeners) fn();
    if (!this.ctx) return;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.05);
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
    const list = PLAYLISTS[name];
    const song = list ? null : SONGS[name];
    if (!list && !song) return;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.setValueAtTime(this.musicVol, this.ctx.currentTime);
    const m: Music = { name, song, list, step: 0, next: this.ctx.currentTime + 0.06 };
    if (list) this.nextTrack(m);
    if (this.following?.name === name) {
      m.follows = true;
      this.place(m, this.following.at, m.next);
    }
    this.music = m;
    // the first notes right away: the scheduler's first tick waits until the page is done with what
    // it is doing – and the music often starts with a screen that takes a while to build
    this.schedule(m);
    m.stop = every(MUSIC_TICK_MS, () => this.schedule(m));
    this.emitTrack();
  }

  /**
   * Next track of a playlist: a shuffled round through all tracks, never the same one twice in a
   * row – also across playMusic calls (each round of a game gets the next track).
   */
  nextTrack(m: Music) {
    if (!m.list) return;
    let r = this.rotation.get(m.name);
    if (!r) this.rotation.set(m.name, (r = { queue: [], history: [] }));
    // the track that played until now (a new round: the one of the last round) – for skipping back
    const before = m.track ?? r.last;
    if (before) r.history = [...r.history, before].slice(-HISTORY);
    if (!r.queue.length) {
      r.queue = [...m.list.tracks].sort(() => Math.random() - 0.5);
      if (r.queue[0] === r.last && r.queue.length > 1) r.queue.push(r.queue.shift()!);
    }
    m.track = r.last = r.queue.shift()!;
    m.song = SONGS[m.track];
    m.step = 0;
  }

  /** Back to the track before (it comes next again afterwards); none: this one from the start. */
  prevTrack(m: Music) {
    const r = this.rotation.get(m.name);
    const prev = r?.history.pop();
    if (r && prev) {
      if (m.track) r.queue.unshift(m.track);
      m.track = r.last = prev;
      m.song = SONGS[prev];
    }
    m.step = 0;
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
    this.cutTrack();
    m.next = this.ctx!.currentTime + 0.05;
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
   * Plays what another device plays (the phones and the PC play the TV's track). The TV's track
   * moving on by itself (`ended`) doesn't cut the one playing here: it plays to its own end first.
   * This copy seldom started with the TV's (sound turned on halfway, a reconnect, the TV's sound
   * unlocked later), and the TV tells the next track ahead of time – cutting over at once cut
   * the tracks short. A skip, a new round or other music cut over at once, as on the TV.
   */
  followMusic(name: string, { ended = false, sync = null }: FollowOptions = {}) {
    const m = this.music;
    const at = sync && { step: sync.step, t: performance.now() / 1000 + sync.in };
    this.following = { name, at };
    if (sync) {
      this.intensity = sync.intensity;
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
      (PLAYLISTS[name] || SONGS[name])
    ) {
      const len = trackSteps(m);
      if (len > 0 && m.step <= len) {
        m.then = { name, at };
        return;
      }
    }
    if (m?.name === name && !m.fading) this.realign();
    else this.playMusic(name);
  }

  /** The same track: back in step (another tempo there, a clock that drifted or stood still). */
  private realign() {
    const m = this.music;
    if (!m?.song) return;
    if (m.follows && m.name === this.following?.name)
      this.place(m, this.following.at, m.next - 30 / m.song.bpm(this.intensity) / 4);
    else if (!m.follows) this.emitTrack(this.trackEnded);
  }

  /** the music this device follows (followMusic), also before its sound is unlocked */
  private following: { name: string; at: Place | null } | null = null;

  /** Sets a track to where it is elsewhere: its first step not before `from` (ctx time). */
  private place(m: Music, at: Place | null, from: number) {
    const c = this.ctx;
    if (!at || !c || !m.song || m.song.drones) return;
    const d = 60 / m.song.bpm(this.intensity) / 4;
    const t = c.currentTime + at.t - performance.now() / 1000 - this.heard;
    const n = Math.max(-at.step, Math.ceil((from - t) / d - 1e-6));
    m.step = at.step + n;
    m.next = t + n * d;
  }

  /**
   * How much later than the context's clock says the speaker plays it (s): the TV's larger buffers
   * (latency). The phones that play along go by what is heard, not by what is scheduled.
   */
  private get heard(): number {
    const c = this.ctx;
    return (c && (c.outputLatency || c.baseLatency)) || 0;
  }

  /**
   * Where the music is, for the devices that follow it: `step` starts in `in` seconds, with this
   * intensity from there on (`fade`: it fades out over so many seconds).
   */
  get position(): MusicPosition | null {
    const m = this.music;
    if (!m || !this.ctx) return null;
    return {
      step: m.step,
      in: m.next - this.ctx.currentTime + this.heard,
      intensity: this.intensity,
      ...(m.fading ? { fade: m.fading } : {}),
    };
  }

  /** Fades out what the track played so far (long notes, a riser) and gives the next one a fresh bus. */
  private cutTrack() {
    const c = this.ctx;
    const old = this.musicBus;
    if (!c || !old) return;
    old.gain.setTargetAtTime(0, c.currentTime, 0.02);
    setTimeout(() => old.disconnect(), 300);
    this.newTrackBus();
  }

  schedule(m: Music) {
    const c = this.ctx;
    if (this.music !== m || !c) return;
    // the page was held up and the next step is already due: play on from now instead of
    // handing over the missed notes at once (a burst of notes, the track jumps)
    if (m.next < c.currentTime) m.next = c.currentTime + 0.02;
    const ahead = globalThis.document?.hidden ? MUSIC_AHEAD_HIDDEN : MUSIC_AHEAD;
    while (m.next < c.currentTime + ahead) {
      // the track is over, the TV says what comes next (if it doesn't, the track goes on)
      const over = m.follows && trackSteps(m) > 0 && m.step >= trackSteps(m);
      if (over && !m.then) {
        m.heldAt ??= m.next;
        if (c.currentTime < m.heldAt + 1.5) return;
      }
      if (m.then && m.step >= trackSteps(m)) {
        // the track that followMusic was waiting for: on with the next one, after a breath
        const { name, at } = m.then;
        m.then = m.heldAt = undefined;
        m.next += 0.35;
        m.name = name;
        m.list = PLAYLISTS[name] ?? null;
        m.track = undefined;
        m.song = m.list ? null : SONGS[name];
        m.step = 0;
        if (m.list) this.nextTrack(m);
        this.place(m, at, m.next - 0.3);
        this.emitTrack(true);
      }
      const bars = m.song?.bars ?? m.list?.bars ?? 0;
      if (m.list && m.list.bars > 0 && m.step >= bars * 16) {
        m.then = undefined;
        // a short breath between two tracks
        m.next += 0.35;
        this.nextTrack(m);
        this.emitTrack(true);
      }
      const song = m.song!;
      const d = 60 / song.bpm(this.intensity) / 4;
      // muted: the track runs on (the phones play along with it), without notes
      if (!this.silent) song.step(this, m.step, m.next, this.intensity, d);
      m.next += d;
      m.step++;
    }
  }

  /**
   * Stops the music and cuts what it played so far: long notes (the Nordic drones last minutes)
   * must not ring on under the music that comes next.
   */
  stopMusic(keepWanted = false) {
    const was = this.wanted;
    if (!keepWanted) this.wanted = this.following = null;
    if (!this.music) {
      if (was !== this.wanted) this.emitTrack();
      return;
    }
    this.music.stop?.();
    this.music = null;
    this.cutTrack();
    this.emitTrack();
  }

  fadeOutMusic(sec = 0.6) {
    const c = this.ctx;
    // nothing plays (yet): it isn't wanted any more either
    if (!this.music || !c) return this.stopMusic();
    const m = this.music;
    const t = c.currentTime;
    m.fading = sec;
    for (const fn of this.moodListeners) fn();
    this.musicGain.gain.setTargetAtTime(0.0001, t, sec / 4);
    setTimeout(() => {
      // stopMusic cuts the long notes: they must not come back with the volume
      if (this.music === m) this.stopMusic();
      this.musicGain.gain.cancelScheduledValues(c.currentTime);
      this.musicGain.gain.setValueAtTime(this.musicVol, c.currentTime);
    }, sec * 1000);
    this.wanted = null;
  }

  /** Turns the music down while somebody talks (the AI moderator) – and back up. */
  duck(on: boolean, level = 0.25) {
    const c = this.ctx;
    if (!c || !this.music) return;
    this.musicGain.gain.cancelScheduledValues(c.currentTime);
    this.musicGain.gain.setTargetAtTime(
      on ? this.musicVol * level : this.musicVol,
      c.currentTime,
      0.15,
    );
  }

  /** Plays speech (MP3 or WAV of the AI moderator) past the chiptune filter; the music ducks. Resolves when done. */
  async playVoice(mp3: ArrayBuffer, duck = 0.25): Promise<void> {
    const c = this.ctx;
    if (!c || c.state !== 'running') {
      // audio not unlocked yet: try a plain <audio> (may be blocked by autoplay rules)
      const el = new Audio(
        URL.createObjectURL(
          new Blob([mp3], {
            type: new TextDecoder().decode(mp3.slice(0, 4)) === 'RIFF' ? 'audio/wav' : 'audio/mpeg',
          }),
        ),
      );
      await new Promise<void>((res) => {
        el.onended = () => res();
        el.onerror = () => res();
        el.play().catch(() => res());
      });
      URL.revokeObjectURL(el.src);
      return;
    }
    const buf = await c.decodeAudioData(mp3);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = VOICE_VOL;
    src.connect(g).connect(c.destination);
    this.duck(true, duck);
    try {
      await new Promise<void>((res) => {
        src.onended = () => res();
        src.start();
      });
    } finally {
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

  setIntensity(x: number) {
    const was = this.intensity;
    this.intensity = Math.max(0, Math.min(1, x));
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
   * Calls `fn(name, args)` whenever one of the named sound effects is played (before it plays,
   * muted or not) – the TV passes them on to the phones. Only number and boolean arguments
   * are passed on (booleans as 0 / 1). Returns the function that stops it.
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
    return () => {
      for (const name of originals.keys()) delete self[name];
    };
  }

  /** Plays a sound effect another screen passed on (relaySfx) – unknown names do nothing. */
  playSfx(names: readonly string[], name: string, args: readonly number[] = []) {
    if (!names.includes(name)) return;
    const f = (this as unknown as Record<string, unknown>)[name];
    if (typeof f !== 'function') return;
    const nums = args.slice(0, 2).map((x) => (Number.isFinite(x) ? x : 0));
    (f as (...a: unknown[]) => unknown).apply(this, nums);
  }

  seq(
    notes: number[],
    {
      step = 0.07,
      wave = 'square',
      vol = 0.15,
      dur = null,
    }: { step?: number; wave?: OscillatorType | 'pulse'; vol?: number; dur?: number | null } = {},
  ) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.01;
    notes.forEach(
      (n, i) =>
        n &&
        this.tone({
          freq: midi(n),
          t: t0 + i * step,
          dur: dur || step * 1.2,
          wave: wave === 'pulse' ? this.pulse25 : wave,
          vol,
        }),
    );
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
    this.seq([72, 76, 79, 84, 88, 91, 96], { step: 0.045, wave: 'pulse', vol: 0.11 });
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

  buzzer() {
    if (!this.ctx) return;
    this.tone({ freq: 98, dur: 0.6, vol: 0.18, wave: 'sawtooth' });
    this.tone({ freq: 104, dur: 0.6, vol: 0.12, wave: 'square' });
  }

  drumroll(sec = 1.6) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let x = 0; x < sec; x += 0.045)
      this.noise({ t: t0 + x, dur: 0.04, vol: 0.04 + 0.14 * (x / sec), hp: 900 });
    this.noise({ t: t0 + sec, dur: 0.7, vol: 0.22, hp: 4000 });
    this.kick(t0 + sec, 0.7);
  }

  fanfare() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.02;
    const notes = [
      [67, 0],
      [67, 0.12],
      [67, 0.24],
      [72, 0.36],
      [0, 0],
      [76, 0.72],
      [79, 0.96],
    ];
    for (const [n, at] of notes)
      if (n) this.tone({ freq: midi(n), t: t0 + at, dur: 0.22, wave: this.pulse25, vol: 0.15 });
    for (const n of [72, 76, 79, 84])
      this.tone({
        freq: midi(n),
        t: t0 + 1.2,
        dur: 1.4,
        wave: n === 84 ? this.pulse25 : 'square',
        vol: 0.07,
        vibrato: true,
      });
    this.tone({ freq: midi(48), t: t0 + 1.2, dur: 1.4, wave: 'triangle', vol: 0.35 });
    this.noise({ t: t0 + 1.2, dur: 1, vol: 0.15, hp: 5000 });
  }

  sad() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.02;
    [67, 66, 65].forEach((n, i) =>
      this.tone({ freq: midi(n), t: t0 + i * 0.42, dur: 0.38, wave: this.pulse25, vol: 0.12 }),
    );
    this.tone({
      freq: midi(64),
      slide: midi(62),
      t: t0 + 1.26,
      dur: 1.1,
      wave: this.pulse25,
      vol: 0.12,
      vibrato: true,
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

  /** A dull, heavy thud: something soft hits the ground (a low sine drop plus a muffled bump). */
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

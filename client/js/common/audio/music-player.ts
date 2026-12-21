/**
 * The music player: the pre-rendered tracks (`npm run music`, shared/music-manifest.ts) in <audio>
 * elements – the device's media pipeline, the cheapest way to play music on a slow TV box. Chip
 * (../audio.ts) decides what plays (playlists, rounds, the TV's track on a phone); this plays it:
 *
 * - A track runs on a clock of its own (`Cur`: where in the file it is, how fast it moves), also
 *   while nothing sounds (muted, a hidden phone, the sound not unlocked yet, no files): turned on
 *   again, it plays from where it would be by now. While an element plays, the clock follows it.
 * - A loop: when the track is at `loopEnd − loopStart`, a second element starts the same file from
 *   0 (its step 0 sounds at the first one's `loopEnd`) while the first one plays out its tail. A
 *   playlist moving on does the same with the next track's file, a breath (BREATH) after `loopEnd`.
 *   The element is loaded PRELOAD seconds before; a timer (every(), which keeps pace in a
 *   background tab) and a precise timeout for the last few milliseconds start it.
 * - Intensity: playbackRate = the song's tempo at the intensity / the render's tempo, gliding (never
 *   a seek). The suspense tracks have a calm and a tense render: crossing a render's `from` switches
 *   over with a short crossfade at the same step (down again only HYSTERESIS below it).
 * - Volume: element.volume, ramped in small steps (cuts, fades and ducking never click). iOS Safari
 *   ignores element.volume (it reads back 1): only there the elements play through
 *   MediaElementAudioSourceNode → a gain in the sound effects' AudioContext.
 * - Autoplay: mobile browsers let play() only on elements started in a gesture, so a fixed pool of
 *   POOL elements is started (with a moment of silence) in unlock() and reused for every track.
 * - Without the manifest (not rendered: a plain `docker build`, `npm run music` not run) or without
 *   a track's files the music is silent, with one warning; the tracks don't end (a playlist stays on
 *   its track until the round changes or the host skips), the rest behaves as usual.
 *
 * See docs/dev/audio-performance.md.
 */
import {
  MUSIC_MANIFEST,
  MUSIC_URL,
  type MusicManifest,
  type MusicRender,
  type MusicTrack,
  type MusicVariant,
} from '../../../../shared/music-manifest.ts';
import { every } from '../every.ts';

/**
 * The tempo follows the intensity at the same pitch (true), or faster is higher, like a tape that
 * runs faster (false). Keeping the pitch costs the browser a little more and can sound phasey on a
 * big change; the suspense tracks change their tempo by up to ±30 % around a render.
 */
export const PRESERVE_PITCH = true;

/** how often the player looks (ms) */
export const TICK_MS = 25;
/** how often a volume ramp takes a step (ms) */
const RAMP_MS = 10;
/** the pause between two tracks of a playlist (seconds, as the live engine had it) */
export const BREATH = 0.35;
/** the next element loads this long before it starts (seconds) */
export const PRELOAD = 4;
/** fade of a cut (skip, stop, mute, a jump): short enough to feel instant, long enough not to click */
export const CUT = 0.06;
/** crossfade between the calm and the tense render of a track (seconds) */
export const XFADE = 0.3;
/** back to a calmer render only this far below its `from` (intensity): no flip-flopping */
export const HYSTERESIS = 0.1;
/** a phone playing the TV's track seeks only when it is further apart than this (seconds) */
export const DRIFT = 0.3;
/** a phone at the end of the TV's track waits this long for the TV's next one, then loops */
export const HOLD = 1.5;
/** the track's clock follows its element when they are further apart than this (seconds) */
const FOLLOW_EL = 0.05;
/**
 * How long an element takes from play() until its sound starts (seconds): a guess to begin with,
 * then measured on every start (MusicPlayer.lead), at most MAX_LEAD.
 */
export const START_LEAD = 0.05;
const MAX_LEAD = 0.25;
/** time constant of the tempo glide (seconds) */
const RATE_GLIDE = 0.3;
/** elements in the pool: a track, its tail, the next one loaded, a crossfade, cuts fading out */
export const POOL = 6;

/** What the player uses of an <audio> element (the tests pass fakes). */
export interface AudioEl {
  src: string;
  currentTime: number;
  volume: number;
  playbackRate: number;
  preservesPitch?: boolean;
  preload: string;
  readonly paused: boolean;
  readonly ended: boolean;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  canPlayType(type: string): string;
  addEventListener(type: 'error', fn: () => void): void;
}

/** The world the player lives in (the browser's, or the tests' fakes). */
export interface PlayerDeps {
  /** a clock in seconds */
  now(): number;
  makeElement(): AudioEl;
  /** the manifest, or null when there is none */
  loadManifest(): Promise<MusicManifest | null>;
  every(ms: number, fn: () => void): () => void;
  /** fn in `sec` seconds */
  later(sec: number, fn: () => void): void;
  warn(msg: string): void;
}

/** Where the music is: this file position of this render of the track (Chip.position). */
export interface PlayerPosition {
  track: string;
  variant: MusicVariant;
  /** seconds in the file (of `variant`) */
  pos: number;
}

/** Where another device's music is (followMusic): `pos` was measured `ago` seconds ago there. */
export interface PlayerSync extends PlayerPosition {
  intensity: number;
  ago: number;
}

/**
 * What comes after a track that doesn't loop (PlayerHost.advance): the next track, the same one
 * again ('loop'), or nothing yet ('hold': a phone waits for the TV's next track, see HOLD).
 */
export type Advance = { track: string; loops: boolean; sync?: PlayerSync | null } | 'loop' | 'hold';

/** What the player asks Chip. */
export interface PlayerHost {
  /** the track that will probably follow this one (to load it early), null: none or unknown */
  upcoming(): string | null;
  /** the track reached its end: what now? */
  advance(): Advance;
  /** it moved on to the track `advance` named */
  moved(): void;
}

/** A volume ramp: from `from` at `t0` to `to` over `dur` seconds. */
interface Ramp {
  from: number;
  to: number;
  t0: number;
  dur: number;
}
const rampAt = (r: Ramp, t: number) =>
  r.dur <= 0 || t >= r.t0 + r.dur ? r.to : r.from + ((r.to - r.from) * (t - r.t0)) / r.dur;
const rampDone = (r: Ramp, t: number) => r.dur <= 0 || t >= r.t0 + r.dur;

type VoiceState = 'free' | 'armed' | 'playing' | 'tail' | 'cut';

/** One pooled element and what it plays. */
interface Voice {
  el: AudioEl;
  /** iOS: the gain it plays through (element.volume does nothing there) */
  gain: GainNode | null;
  state: VoiceState;
  /** the file it has loaded (a name in MUSIC_URL) */
  file: string | null;
  render: MusicRender | null;
  /** its own fade (crossfade, cut, fade-in), times the music's volume */
  env: Ramp;
  /** a cut voice keeps the music's volume of the moment it was cut */
  fixed: number | null;
  /** counts its uses: a late callback of an earlier use does nothing */
  job: number;
  /** when it was started (player clock) */
  since: number;
  /** the last volume written */
  out: number;
  /** when its file position 0 should be heard (player clock), to measure the start lag */
  zero: number | null;
  /** its start was looked at (see MusicPlayer.step) */
  checked: boolean;
  /** it played in a gesture (unlock) */
  blessed: boolean;
}

/** The track that plays (or would play: muted, no files …) and its clock. */
interface Cur {
  track: string;
  info: MusicTrack | null;
  render: MusicRender | null;
  /** loops until the round ends (else: moves on, see PlayerHost.advance) */
  loops: boolean;
  /** the clock: at `at` the track is at `pos` (file seconds), moving `rate` file seconds a second */
  pos: number;
  at: number;
  rate: number;
  /** the element playing it */
  voice: Voice | null;
  /** the element loaded for the handover */
  next: Voice | null;
  /** a phone waits at the end for the TV's next track (since then) */
  heldAt: number | null;
  /** where to start once the manifest is there (a phone joining the TV's track) */
  sync: PlayerSync | null;
  /** a precise timeout for the handover is set */
  timer: boolean;
  /** the last tick (for the tempo glide) */
  ticked: number;
}

/** 0.1 s of silence: what the elements play in unlock() to be allowed to play later */
export const SILENCE = (() => {
  const n = 800;
  const bytes = new Uint8Array(44 + n);
  const v = new DataView(bytes.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => (bytes[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, n, true);
  bytes.fill(128, 44);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(bin)}`;
})();

/** An element that does nothing (no DOM: Node, the tests of other things). */
function deadElement(): AudioEl {
  return {
    src: '',
    currentTime: 0,
    volume: 1,
    playbackRate: 1,
    preload: '',
    paused: true,
    ended: false,
    play: () => Promise.reject(new Error('no audio')),
    pause() {},
    load() {},
    canPlayType: () => '',
    addEventListener() {},
  };
}

/** The browser's world. */
export function browserDeps(): PlayerDeps {
  const hasDom = typeof document !== 'undefined';
  return {
    now: () => performance.now() / 1000,
    makeElement: () => (hasDom ? document.createElement('audio') : deadElement()),
    async loadManifest() {
      if (!hasDom) return null;
      try {
        const res = await fetch(MUSIC_URL + MUSIC_MANIFEST);
        if (!res.ok) return null;
        const m = (await res.json()) as MusicManifest;
        return m?.version === 1 && m.tracks ? m : null;
      } catch {
        return null;
      }
    },
    every,
    later: (sec, fn) => void setTimeout(fn, Math.max(0, sec * 1000)),
    warn: (msg) => console.warn(msg),
  };
}

/** The song's tempo at an intensity: interpolated between the manifest's samples. */
export function bpmAt(info: MusicTrack, at: readonly number[], intensity: number): number {
  const b = info.bpm;
  if (b.length < 2 || at.length !== b.length) return b[0] ?? 120;
  const x = Math.max(at[0], Math.min(at[at.length - 1], intensity));
  let k = 0;
  while (k < at.length - 2 && x > at[k + 1]) k++;
  const f = (x - at[k]) / (at[k + 1] - at[k] || 1);
  return b[k] + (b[k + 1] - b[k]) * f;
}

/**
 * The render to play at an intensity: the last whose `from` is at most the intensity. With `now`
 * (the one playing), a calmer one only once the intensity is HYSTERESIS below the `from` of `now`.
 */
export function pickRender(
  info: MusicTrack,
  intensity: number,
  now?: MusicRender | null,
): MusicRender {
  const rs = info.renders;
  let k = 0;
  for (let i = 0; i < rs.length; i++) if (rs[i].from <= intensity) k = i;
  const cur = now ? rs.indexOf(now) : -1;
  if (cur > k && intensity >= rs[cur].from - HYSTERESIS) return rs[cur];
  return rs[k];
}

/** The position in render `b` at the same step as `pos` in render `a` (other tempo, same notes). */
export function mapPos(a: MusicRender, b: MusicRender, pos: number): number {
  if (a === b) return pos;
  return b.loopStart + ((pos - a.loopStart) * a.bpm) / b.bpm;
}

const loopLen = (r: MusicRender) => r.loopEnd - r.loopStart;

export class MusicPlayer {
  private deps: PlayerDeps;
  private host: PlayerHost;
  private pool: Voice[] = [];
  private cur: Cur | null = null;
  private manifest: MusicManifest | null = null;
  private format: 'opus' | 'aac' | null = null;
  private loading: 'no' | 'busy' | 'done' = 'no';
  private warned = new Set<string>();
  /** the music's volume (0..1, the element volume of a file at full level) */
  private master: Ramp = { from: 1, to: 1, t0: 0, dur: 0 };
  /** nothing may sound: muted, a hidden phone (elements paused, the clock runs on) */
  private silent = false;
  /** the elements were started in a gesture (unlock) */
  private unlocked = false;
  /** iOS: element.volume does nothing, the elements play through gains in this context */
  readonly volumeWorks: boolean;
  private ctx: AudioContext | null = null;
  private stopTick: (() => void) | null = null;
  private stopRamp: (() => void) | null = null;
  intensity = 0;
  /**
   * How long an element takes from play() until it sounds (seconds): elements start this much
   * early, so that a loop's or the next track's step 0 lands on time. Measured on every handover
   * (the element's position against the clock, once it runs), starting from START_LEAD.
   */
  lead = START_LEAD;
  /** a phone playing the TV's track: the TV's render, not one picked by the intensity here */
  follows = false;

  constructor(host: PlayerHost, deps: PlayerDeps = browserDeps()) {
    this.host = host;
    this.deps = deps;
    // iOS Safari: element.volume is read-only (always 1)
    const probe = deps.makeElement();
    try {
      probe.volume = 0.5;
    } catch {
      /* read-only */
    }
    this.volumeWorks = Math.abs(probe.volume - 0.5) < 0.01;
  }

  // ------------------------------------------------------------- set-up

  /**
   * Call in a user gesture (Chip.unlock): every element of the pool plays a moment of silence, so
   * the browser lets it play later without one. `ctx`: the sound effects' context (iOS: the
   * elements play through it, see volumeWorks).
   */
  unlock(ctx: AudioContext | null) {
    while (this.pool.length < POOL) this.pool.push(this.newVoice());
    if (ctx && !this.volumeWorks && this.ctx !== ctx && !this.pool[0].gain) {
      this.ctx = ctx;
      for (const v of this.pool) {
        try {
          const src = ctx.createMediaElementSource(v.el as unknown as HTMLMediaElement);
          v.gain = ctx.createGain();
          v.gain.gain.value = 0;
          src.connect(v.gain).connect(ctx.destination);
        } catch {
          v.gain = null;
        }
      }
    }
    for (const v of this.pool) {
      if (v.state !== 'free' || v.blessed) continue;
      const job = ++v.job;
      v.file = null;
      v.el.src = SILENCE;
      v.el.play().then(
        () => {
          v.blessed = true;
          if (v.job === job) v.el.pause();
        },
        () => {},
      );
    }
    this.unlocked = true;
    this.resume();
  }

  private newVoice(): Voice {
    const el = this.deps.makeElement();
    el.preload = 'auto';
    el.preservesPitch = PRESERVE_PITCH;
    // Safari before 17
    (el as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = PRESERVE_PITCH;
    const v: Voice = {
      el,
      gain: null,
      state: 'free',
      file: null,
      render: null,
      env: { from: 0, to: 0, t0: 0, dur: 0 },
      fixed: null,
      job: 0,
      since: 0,
      out: -1,
      zero: null,
      checked: true,
      blessed: false,
    };
    el.addEventListener('error', () => {
      if (v.file) this.warnOnce(v.file, `music: ${MUSIC_URL}${v.file} does not play`);
      if (v.state !== 'free' && v.state !== 'armed') this.release(v);
    });
    return v;
  }

  private warnOnce(key: string, msg: string) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.deps.warn(msg);
  }

  /** Loads the manifest once; the track that plays meanwhile starts when it is there. */
  private load() {
    if (this.loading !== 'no') return;
    this.loading = 'busy';
    void this.deps.loadManifest().then((m) => {
      this.loading = 'done';
      const probe = this.pool[0]?.el ?? this.deps.makeElement();
      const fmt = m?.formats.find((f) => probe.canPlayType(f.mime) !== '');
      if (!m || !fmt) {
        this.warnOnce(
          'manifest',
          m
            ? 'music: this browser plays none of the music formats – no music'
            : `music: no ${MUSIC_URL}${MUSIC_MANIFEST} (run npm run music) – no music`,
        );
        return;
      }
      this.manifest = m;
      this.format = fmt.id;
      const c = this.cur;
      if (!c) return;
      // the track that waited for it starts from the top (a phone that follows the TV: from where
      // the TV is)
      const synced = !!c.sync;
      this.attach(c, this.deps.now());
      if (c.render && !synced) c.pos = -this.lead * c.rate;
      this.resume();
    });
  }

  /**
   * The manifest's entry of the track and its render (none: silent, it doesn't end). Its clock
   * keeps its position – or takes the one of `c.sync`.
   */
  private attach(c: Cur, now: number) {
    const m = this.manifest;
    if (!m) return;
    c.info = m.tracks[c.track] ?? null;
    if (!c.info) {
      this.warnOnce(c.track, `music: ${c.track} is not rendered (run npm run music)`);
      return;
    }
    const s = c.sync;
    const forced = s && c.info.renders.find((r) => r.variant === s.variant);
    this.setClock(c, now, this.posAt(c, now));
    c.render = forced || pickRender(c.info, this.intensity);
    c.rate = this.rateFor(c);
    c.ticked = now;
    if (s) {
      c.pos = this.syncPos(c, s);
      c.sync = null;
    }
  }

  // ------------------------------------------------------------- the clock

  private posAt(c: Cur, t: number) {
    return c.pos + (t - c.at) * c.rate;
  }

  private setClock(c: Cur, t: number, pos: number) {
    c.pos = pos;
    c.at = t;
  }

  /** the tempo at the intensity / the render's tempo (1 without a render) */
  private rateFor(c: Cur) {
    if (!c.info || !c.render || !this.manifest) return 1;
    const bpm = bpmAt(c.info, this.manifest.bpmAt, this.intensity);
    return Math.max(0.25, Math.min(4, bpm / c.render.bpm));
  }

  /** Where another device's music is now, in render `c.render` (looping: within one loop). */
  private syncPos(c: Cur, s: PlayerSync): number {
    const r = c.render;
    if (!r || !c.info || !this.manifest) return s.pos + s.ago;
    const from = c.info.renders.find((x) => x.variant === s.variant) ?? r;
    const rate = bpmAt(c.info, this.manifest.bpmAt, s.intensity) / from.bpm;
    const there = mapPos(from, r, s.pos + Math.max(0, s.ago) * rate);
    return there >= loopLen(r) ? there % loopLen(r) : Math.max(0, there);
  }

  // ------------------------------------------------------------- what plays

  /**
   * Cuts over to `track` (what played is cut with a short fade). `loops`: it loops until the round
   * ends, else it moves on at its end (PlayerHost.advance). `sync`: start where another device is.
   */
  play(
    track: string,
    { loops = true, sync = null }: { loops?: boolean; sync?: PlayerSync | null },
  ) {
    const now = this.deps.now();
    this.cutAll(now);
    const c: Cur = {
      track,
      info: null,
      render: null,
      loops,
      pos: 0,
      at: now,
      rate: 1,
      voice: null,
      next: null,
      heldAt: null,
      sync,
      timer: false,
      ticked: now,
    };
    this.cur = c;
    this.attach(c, now);
    // the clock is what is heard: the file from its start once the element sounds
    if (!c.sync && c.pos === 0) c.pos = -this.lead * c.rate;
    this.load();
    this.run();
    this.sound(c, now, c.pos > 0.03 ? CUT : 0);
  }

  /** Stops the music: what plays is cut with a short fade (none if the volume is down already). */
  stop() {
    this.cutAll(this.deps.now());
    this.cur = null;
  }

  /** The intensity changes the tempo (gliding) and, for the suspense tracks, the render. */
  setIntensity(x: number) {
    this.intensity = x;
  }

  /** The music's volume (0..1), reached in `sec` seconds. */
  setVolume(v: number, sec = 0.05) {
    const now = this.deps.now();
    this.master = { from: rampAt(this.master, now), to: v, t0: now, dur: sec };
    this.ramp();
  }

  /** Nothing may sound (muted, a hidden phone): the elements pause, the track's clock runs on. */
  setSilent(on: boolean) {
    if (on === this.silent) return;
    this.silent = on;
    const now = this.deps.now();
    if (on) this.cutAll(now, true);
    else this.resume();
  }

  /**
   * The phone's copy of the TV's track: the TV's render, and a seek only if the two are more than
   * DRIFT apart (never for the tempo alone).
   */
  follow(s: PlayerSync) {
    const c = this.cur;
    if (!c || c.track !== s.track) return;
    this.intensity = s.intensity;
    if (!c.render || !c.info) {
      c.sync = s;
      return;
    }
    const now = this.deps.now();
    const want = c.info.renders.find((r) => r.variant === s.variant) ?? c.render;
    if (c.heldAt !== null) return;
    if (want !== c.render) {
      c.render = want;
      c.rate = this.rateFor(c);
      this.jump(c, now, this.syncPos(c, s), XFADE);
      return;
    }
    const there = this.syncPos(c, s);
    const here = this.posAt(c, now);
    const L = loopLen(c.render);
    let apart = Math.abs(here - there);
    if (c.loops || here >= L) apart = Math.min(apart, Math.abs(apart - L));
    if (apart > DRIFT) this.jump(c, now, there, CUT);
  }

  /** Where the music is (null: nothing plays). */
  where(): PlayerPosition | null {
    const c = this.cur;
    if (!c) return null;
    const pos = this.posAt(c, this.deps.now());
    return {
      track: c.track,
      variant: c.render?.variant ?? 'main',
      pos: Math.max(0, Math.round(pos * 1000) / 1000),
    };
  }

  /** The track that plays loops until the round ends. */
  get loopsNow(): boolean {
    return !!this.cur?.loops;
  }

  /** The track that doesn't loop is past its end (a phone waits for the TV's next track). */
  get pastEnd(): boolean {
    const c = this.cur;
    if (!c?.render || c.loops) return false;
    return c.heldAt !== null || this.posAt(c, this.deps.now()) >= c.render.loopEnd;
  }

  /** The elements (for the tests and the browser checks). */
  get voices(): readonly { el: AudioEl; state: string; file: string | null }[] {
    return this.pool;
  }

  // ------------------------------------------------------------- the timer

  private run() {
    this.stopTick ??= this.deps.every(TICK_MS, () => this.tick());
  }

  /** One look: tempo, render, the element's position, the loop or the next track, the tails. */
  tick() {
    const now = this.deps.now();
    const c = this.cur;
    if (c) this.step(c, now);
    for (const v of this.pool)
      if (v.state === 'tail' && (v.el.ended || v.el.paused || this.tailOver(v))) this.release(v);
    this.applyVolumes(now);
    if (!c && this.pool.every((v) => v.state === 'free' || v.state === 'armed')) {
      this.stopTick?.();
      this.stopTick = null;
    }
  }

  private tailOver(v: Voice) {
    return !!v.render && v.el.currentTime >= v.render.duration - 0.01;
  }

  private step(c: Cur, now: number) {
    // the tempo glides to the intensity's
    const target = this.rateFor(c);
    if (Math.abs(target - c.rate) > 1e-4) {
      const k = Math.min(1, (now - c.ticked) / RATE_GLIDE);
      this.setClock(c, now, this.posAt(c, now));
      c.rate = Math.abs(target - c.rate) < 0.002 ? target : c.rate + (target - c.rate) * k;
    }
    c.ticked = now;
    const v = c.voice;
    if (v && Math.abs(v.el.playbackRate - c.rate) > 0.002) v.el.playbackRate = c.rate;
    // once it runs: the clock is what the element plays (it started a little early or late), and
    // how late a loaded one started – the next ones start that much earlier
    if (v && !v.checked && !v.el.paused && now - v.since > 0.3 && v.el.currentTime > 0.1) {
      v.checked = true;
      if (v.zero !== null) {
        const late = now - v.el.currentTime / v.el.playbackRate - v.zero;
        if (Math.abs(late) < 0.5) this.lead = Math.max(0, Math.min(MAX_LEAD, this.lead + late / 2));
      }
      this.setClock(c, now, v.el.currentTime);
    }
    if (!c.render || !c.info) return;
    // a suspense track: the calm or the tense render
    if (!this.follows) {
      const want = pickRender(c.info, this.intensity, c.render);
      if (want !== c.render) {
        const from = c.render;
        c.render = want;
        c.rate = this.rateFor(c);
        this.jump(c, now, mapPos(from, want, this.posAt(c, now)), XFADE);
        return;
      }
    }
    // the clock follows the element that plays (it started late, it stalled)
    if (v && v.state === 'playing' && !v.el.paused && now - v.since > 0.5) {
      const el = v.el.currentTime;
      if (Math.abs(el - this.posAt(c, now)) > FOLLOW_EL && el < c.render.duration - 0.05)
        this.setClock(c, now, el);
    }
    const r = c.render;
    const p = this.posAt(c, now);
    if (c.heldAt !== null) {
      // the TV's next track didn't come: the track starts over
      if (now - c.heldAt >= HOLD) {
        c.heldAt = null;
        this.loopOver(c, now, 0);
      }
      return;
    }
    // (an element takes `lead` to sound: it starts that much early)
    const end = this.endOf(c) - this.lead * c.rate;
    if (p >= end) return this.handover(c, now);
    if (!c.next && !this.silent && this.unlocked && (end - p) / c.rate <= PRELOAD) this.arm(c);
    const wait = (end - p) / c.rate;
    if (!c.timer && wait < (TICK_MS / 1000) * 1.5) {
      c.timer = true;
      this.deps.later(wait, () => {
        c.timer = false;
        if (this.cur === c) this.tick();
      });
    }
  }

  /** Where the track hands over: a loop at loopEnd − loopStart, the next track a breath later. */
  private endOf(c: Cur) {
    const r = c.render!;
    return c.loops ? loopLen(r) : r.loopEnd + (BREATH - r.loopStart) * c.rate;
  }

  /** Loads the element for the handover: the same file (a loop) or the probable next track. */
  private arm(c: Cur) {
    let render: MusicRender | null = c.render;
    if (!c.loops) {
      const next = this.host.upcoming();
      const info = next ? this.manifest?.tracks[next] : null;
      render = info ? pickRender(info, this.intensity) : null;
      if (!render) return;
    }
    const v = this.grab();
    if (!v || !render) return;
    v.state = 'armed';
    this.setFile(v, render);
    v.el.load();
    c.next = v;
  }

  private handover(c: Cur, now: number) {
    const p = this.posAt(c, now);
    if (c.loops) return this.loopOver(c, now, p - loopLen(c.render!));
    const late = (p - this.endOf(c)) / c.rate;
    const a = this.host.advance();
    if (a === 'hold') {
      c.heldAt = now;
      return;
    }
    if (a === 'loop') return this.loopOver(c, now, 0);
    // the next track, after the breath: the old one plays out its tail
    const next = c.next;
    c.next = null;
    if (c.voice) c.voice.state = 'tail';
    c.voice = null;
    const n: Cur = {
      track: a.track,
      info: null,
      render: null,
      loops: a.loops,
      pos: 0,
      at: now,
      rate: 1,
      voice: null,
      next: null,
      heldAt: null,
      sync: a.sync ?? null,
      timer: false,
      ticked: now,
    };
    this.cur = n;
    this.attach(n, now);
    // (`late` is about −lead: its file starts now, it sounds the breath after loopEnd)
    if (!a.sync) this.setClock(n, now, late * n.rate);
    if (next && next.file && n.render && next.file === this.fileOf(n.render)) {
      next.state = 'free';
      this.sound(n, now, 0, next);
    } else {
      if (next) this.release(next);
      this.sound(n, now, n.pos > 0.03 ? CUT : 0);
    }
    this.host.moved();
  }

  /** The track again from `pos` (a loop): a second element starts while the first rings out. */
  private loopOver(c: Cur, now: number, pos: number) {
    const next = c.next;
    c.next = null;
    if (c.voice) c.voice.state = 'tail';
    c.voice = null;
    this.setClock(c, now, pos);
    const use = next && c.render && next.file === this.fileOf(c.render) ? next : null;
    if (next && !use) this.release(next);
    if (use) use.state = 'free';
    this.sound(c, now, c.pos > 0.03 ? CUT : 0, use ?? undefined);
  }

  /**
   * The track from `pos` on another element, crossfaded over `fade` (another render, or back in
   * step with the TV): the element that played fades out.
   */
  private jump(c: Cur, now: number, pos: number, fade: number) {
    const old = c.voice;
    c.voice = null;
    if (c.next) this.release(c.next);
    c.next = null;
    this.setClock(c, now, pos);
    if (old) this.fadeOut(old, now, fade);
    this.sound(c, now, fade);
  }

  /** Starts the track's element at its clock's position (if anything may sound). */
  private sound(c: Cur, now: number, fadeIn: number, use?: Voice) {
    if (this.silent || !this.unlocked || !c.render || !this.format) {
      if (use) this.release(use);
      return;
    }
    const v = use ?? this.grab();
    if (!v) return;
    const job = ++v.job;
    v.state = 'playing';
    v.fixed = null;
    v.since = now;
    this.setFile(v, c.render);
    v.el.playbackRate = c.rate;
    // where the clock will be when it sounds
    const pos = Math.max(0, this.posAt(c, now + this.lead));
    if (Math.abs(v.el.currentTime - pos) > 0.01) v.el.currentTime = pos;
    // (measured only on an element loaded beforehand: a cold one waits for the network too)
    v.zero = use ? now + this.lead - pos / c.rate : null;
    v.checked = false;
    v.env =
      fadeIn > 0 ? { from: 0, to: 1, t0: now, dur: fadeIn } : { from: 1, to: 1, t0: now, dur: 0 };
    v.out = -1;
    this.write(v, now);
    v.el.play().catch(() => {
      // refused (no gesture yet): the next unlock() starts it again
      if (v.job === job && c.voice === v) c.voice = null;
      if (v.job === job) this.release(v);
    });
    c.voice = v;
    this.ramp();
  }

  /** The track that should sound but doesn't (unmuted, unlocked, back from the background). */
  resume() {
    const c = this.cur;
    if (!c || this.silent || !this.unlocked) return;
    if (c.voice && !c.voice.el.paused) return;
    if (c.voice) this.release(c.voice);
    c.voice = null;
    const now = this.deps.now();
    if (c.heldAt !== null) return;
    this.sound(c, now, CUT);
  }

  // ------------------------------------------------------------- the elements

  private fileOf(r: MusicRender) {
    return this.format ? r.files[this.format].name : '';
  }

  private setFile(v: Voice, r: MusicRender) {
    const name = this.fileOf(r);
    v.render = r;
    if (v.file === name) return;
    v.file = name;
    v.el.src = MUSIC_URL + name;
  }

  /** A free element: else an armed one, else the oldest tail or fading one (cut hard). */
  private grab(): Voice | null {
    const by = (s: VoiceState) => this.pool.filter((v) => v.state === s);
    const pick =
      by('free')[0] ??
      by('armed').find((v) => v !== this.cur?.next) ??
      [...by('tail'), ...by('cut')].sort((a, b) => a.since - b.since)[0];
    if (!pick) return null;
    this.release(pick);
    return pick;
  }

  private release(v: Voice) {
    if (this.cur?.voice === v) this.cur.voice = null;
    if (this.cur?.next === v) this.cur.next = null;
    v.job++;
    v.state = 'free';
    v.fixed = null;
    if (!v.el.paused) v.el.pause();
  }

  /** Fades an element out over `sec`, then pauses it (its volume stays that of the moment). */
  private fadeOut(v: Voice, now: number, sec: number) {
    v.state = 'cut';
    v.env = { from: rampAt(v.env, now), to: 0, t0: now, dur: sec };
    this.ramp();
  }

  /** Every element out (a cut): with a short fade – at once if the music is silent anyway. */
  private cutAll(now: number, keepClock = false) {
    const c = this.cur;
    if (c) {
      if (c.next) this.release(c.next);
      c.next = null;
      c.voice = null;
    }
    const silentNow = rampAt(this.master, now) < 0.01;
    for (const v of this.pool) {
      if (v.state === 'free' || v.state === 'armed') continue;
      if (silentNow) this.release(v);
      else {
        v.fixed = rampAt(this.master, now);
        this.fadeOut(v, now, CUT);
      }
    }
    if (!keepClock && c) c.heldAt = null;
  }

  /** The volume ramps take small steps while they run. */
  private ramp() {
    this.stopRamp ??= this.deps.every(RAMP_MS, () => this.applyVolumes(this.deps.now()));
  }

  private applyVolumes(now: number) {
    let busy = !rampDone(this.master, now);
    for (const v of this.pool) {
      if (v.state !== 'playing' && v.state !== 'tail' && v.state !== 'cut') continue;
      this.write(v, now);
      if (!rampDone(v.env, now)) busy = true;
      else if (v.state === 'cut') this.release(v);
    }
    if (!busy) {
      this.stopRamp?.();
      this.stopRamp = null;
    }
  }

  private write(v: Voice, now: number) {
    const level = Math.max(
      0,
      Math.min(1, (v.fixed ?? rampAt(this.master, now)) * rampAt(v.env, now)),
    );
    if (Math.abs(level - v.out) < 0.001) return;
    v.out = level;
    if (v.gain && this.ctx) v.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.008);
    else v.el.volume = level;
  }
}

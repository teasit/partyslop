/**
 * The synth of the chiptune engine: pulse/triangle oscillators and noise, NES style (the techno
 * tracks add filtered saws and a distorted kick, the Nordic ambience of Besiedeln a long hall), the
 * track buses, the reverbs and the master chain. The songs (songs.ts) play their notes on it.
 *
 * It knows nothing about scheduling, playlists or sync: scripts/render-music.ts renders the songs
 * with it into audio files (OfflineAudioContext, `npm run music`); Chip (../audio.ts) plays the
 * sound effects live on its instruments (and builds only their part of the chain, see Chip.build).
 * Its code is part of the music's input hash: a change here renders every track again.
 */
export const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

export type Wave = OscillatorType | PeriodicWave;

export const MUSIC_VOL = 0.55;
/** how hard the drive bus clips, and its level after the clipper */
const DRIVE = 3;
const DRIVE_OUT = 0.5;
/** the hall of the Nordic tracks: reverb time (seconds) and the level of its tail */
const HALL_SEC = 3.4;
const HALL_WET = 0.55;
/** the part of its tail that is convolved, the rest is its echo (see Synth.reverb) */
const HALL_PART = 0.6;
/** the small room of the jazz, lofi and puzzle tracks */
const ROOM_SEC = 1.2;
const ROOM_WET = 0.3;
/** the echoes of the hall's tail get darker: the cutoff of what is fed back (Hz) */
const ECHO_DAMP = 3500;

/** The level of a reverb tail (1 at its start, −60 dB at its end) after the fraction `x` of it. */
const tailLevel = (x: number) => Math.exp(-6.9 * x);

/**
 * The first `part` seconds of a stereo impulse response: noise that dies away over `sec` and gets
 * darker as it does.
 */
function hallImpulse(c: BaseAudioContext, sec: number, part: number): AudioBuffer {
  const rate = c.sampleRate;
  const len = Math.floor(rate * sec);
  const n = Math.floor(rate * part);
  const buf = c.createBuffer(2, n, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const x = i / len;
      // a lowpass that closes over the tail (7 kHz → 400 Hz), -60 dB at the end, a soft onset
      lp += (0.6 - 0.55 * x) * (Math.random() * 2 - 1 - lp);
      data[i] = lp * tailLevel(x) * Math.min(1, i / (rate * 0.012));
    }
  }
  return buf;
}

export interface ToneOptions {
  freq: number;
  /** start (AudioContext time), default now */
  t?: number;
  dur: number;
  /** fade-in time in seconds (pads swell in), default a click-free 4 ms */
  attack?: number;
  wave?: Wave;
  vol?: number;
  /** glide to this frequency */
  slide?: number | null;
  bus?: AudioNode | null;
  vibrato?: boolean;
}

export interface NoiseOptions {
  t?: number;
  dur?: number;
  vol?: number;
  hp?: number;
  lp?: number | null;
  bus?: AudioNode | null;
}

/** A synth voice: oscillators through a resonant lowpass (acid lines, stabs, hoovers, bass). */
export interface SynthOptions {
  freq: number;
  t: number;
  dur: number;
  /** default sawtooth */
  wave?: Wave;
  vol?: number;
  bus?: AudioNode | null;
  /** fade-in time in seconds, default a click-free 4 ms */
  attack?: number;
  /** lowpass cutoff at the start of the note (Hz) */
  cutoff?: number;
  /** the cutoff glides to this by the end of the note (the filter envelope) */
  cutoffEnd?: number;
  /** filter resonance (high = acid squelch) */
  q?: number;
  /** two (or `voices`) oscillators detuned by ± this many cents: fat saws */
  detune?: number;
  voices?: 2 | 3;
  /** the pitch starts here and glides to freq within `glide` seconds (hoover swoop, bounce) */
  from?: number;
  glide?: number;
  /** the pitch glides to this over the whole note (sirens) */
  slide?: number;
  /** the part of the note held at full level before it fades out, default 0.6 (0: a pluck) */
  hold?: number;
  /** vibrato depth in cents: a 5 Hz wobble that comes in after the attack (bowed strings) */
  vibrato?: number;
}

/** A filtered noise sweep (the riser of a build-up), played in pieces of a beat or so. */
export interface RiserOptions {
  t: number;
  dur: number;
  /** filter frequency at the start and the end (Hz) */
  from: number;
  to: number;
  /** volume at the start and the end */
  vol: number;
  volEnd: number;
  bus?: AudioNode | null;
}

/**
 * The instruments, buses and master chain on one audio context: `ctx` is set, then build() makes
 * the nodes. Generic over the context: the renderer runs on an OfflineAudioContext, the sound
 * effects on an AudioContext.
 */
export class Synth<C extends BaseAudioContext = BaseAudioContext> {
  ctx: C | null = null;
  // the nodes below exist once build() made them on the context (every method checks ctx first)
  master!: GainNode;
  /** all music goes through it (the renderer: the music's level) */
  musicGain!: GainNode;
  /**
   * Where the songs play their notes. Its reverbs (hall, room) belong to it: a new bus gets new
   * ones.
   */
  musicBus!: GainNode;
  /** the same through a distortion: the kick and rumble of the techno tracks */
  driveBus!: AudioNode;
  private driveCurve!: Float32Array<ArrayBuffer>;
  /** the reverbs in front of a track bus (see hall and room), and the bus each belongs to */
  private verbs: Partial<Record<'hall' | 'room', { input: GainNode; of: GainNode }>> = {};
  private irs: Partial<Record<'hall' | 'room', AudioBuffer>> = {};
  sfxBus!: GainNode;
  pulse25!: PeriodicWave;
  pulse12!: PeriodicWave;
  noiseBuf!: AudioBuffer;

  /**
   * Makes the master chain, the buses, the pulse waves and the noise on `ctx`. The music bus plays
   * at MUSIC_VOL, the sound effect bus at full level (Chip sets both from its settings).
   */
  build() {
    const c = this.ctx!;
    this.master = c.createGain();
    this.master.gain.value = 0.6;
    const comp = c.createDynamicsCompressor();
    // a gentle lowpass keeps the square waves from being harsh
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9000;
    this.master.connect(lp).connect(comp).connect(c.destination);
    this.musicGain = c.createGain();
    this.musicGain.gain.value = MUSIC_VOL;
    this.musicGain.connect(this.master);
    // a soft clipper: turns the sine kick into a hard, grainy one that small speakers still play
    this.driveCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++)
      this.driveCurve[i] = Math.tanh(((i / 1023) * 2 - 1) * DRIVE) / Math.tanh(DRIVE);
    this.newTrackBus();
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.pulse25 = this.makePulse(0.25);
    this.pulse12 = this.makePulse(0.125);
    const len = c.sampleRate;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  makePulse(duty: number): PeriodicWave {
    const n = 48;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return this.ctx!.createPeriodicWave(real, imag);
  }

  tone({
    freq,
    t,
    dur,
    attack = 0.004,
    wave = 'square',
    vol = 0.2,
    slide = null,
    bus = null,
    vibrato = false,
  }: ToneOptions) {
    const c = this.ctx;
    if (!c) return;
    t = t ?? c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    if (wave instanceof PeriodicWave) o.setPeriodicWave(wave);
    else o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    if (vibrato && dur > 0.15) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 6;
      lg.gain.value = freq * 0.012;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t + 0.08);
      lfo.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    const top = Math.min(attack, dur * 0.5);
    g.gain.linearRampToValueAtTime(vol, t + top);
    g.gain.setValueAtTime(vol, t + Math.max(top, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ t, dur = 0.05, vol = 0.1, hp = 5000, lp = null, bus = null }: NoiseOptions) {
    const c = this.ctx;
    if (!c) return;
    t = t ?? c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = lp ? 'lowpass' : 'highpass';
    f.frequency.value = lp || hp;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src
      .connect(f)
      .connect(g)
      .connect(bus || this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  kick(t: number, vol = 0.5) {
    this.tone({ freq: 150, slide: 40, t, dur: 0.12, wave: 'triangle', vol, bus: this.musicBus });
  }

  /** The techno kick: a sine with a fast pitch drop through the drive, plus a click on top. */
  punch(t: number, vol = 0.5, tail = 0.3) {
    const c = this.ctx;
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    o.frequency.exponentialRampToValueAtTime(42, t + tail);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.setValueAtTime(vol, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + tail);
    o.connect(g).connect(this.driveBus);
    o.start(t);
    o.stop(t + tail + 0.05);
    this.noise({ t, dur: 0.012, vol: vol * 0.3, hp: 3000, bus: this.musicBus });
  }

  synth({
    freq,
    t,
    dur,
    wave = 'sawtooth',
    vol = 0.1,
    bus = null,
    attack = 0.004,
    cutoff = 2000,
    cutoffEnd,
    q = 1,
    detune = 0,
    voices = 2,
    from,
    glide = 0.04,
    slide,
    hold = 0.6,
    vibrato = 0,
  }: SynthOptions) {
    const c = this.ctx;
    if (!c) return;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(cutoff, t);
    if (cutoffEnd && cutoffEnd !== cutoff)
      f.frequency.exponentialRampToValueAtTime(cutoffEnd, t + dur);
    const g = c.createGain();
    const spread = !detune ? [0] : voices === 3 ? [-detune, 0, detune] : [-detune, detune];
    // detuned voices add up: keep the level of one
    const v = vol / Math.sqrt(spread.length);
    g.gain.setValueAtTime(0.0001, t);
    const top = Math.min(attack, dur * 0.5);
    g.gain.linearRampToValueAtTime(v, t + top);
    g.gain.setValueAtTime(v, t + Math.max(top, dur * hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(bus || this.sfxBus);
    let wobble: GainNode | null = null;
    if (vibrato && dur > 0.2) {
      const lfo = c.createOscillator();
      lfo.frequency.value = 5;
      wobble = c.createGain();
      wobble.gain.setValueAtTime(0, t);
      wobble.gain.linearRampToValueAtTime(vibrato, t + Math.min(0.4, dur * 0.5));
      lfo.connect(wobble);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    for (const cents of spread) {
      const o = c.createOscillator();
      if (wave instanceof PeriodicWave) o.setPeriodicWave(wave);
      else o.type = wave;
      o.detune.value = cents;
      wobble?.connect(o.detune);
      o.frequency.setValueAtTime(from ?? freq, t);
      if (from) o.frequency.exponentialRampToValueAtTime(freq, t + Math.min(glide, dur));
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  riser({ t, dur, from, to, vol, volEnd, bus = null }: RiserOptions) {
    const c = this.ctx;
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.linearRampToValueAtTime(volEnd, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    src
      .connect(f)
      .connect(g)
      .connect(bus || this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  protected newTrackBus() {
    const c = this.ctx!;
    this.musicBus = c.createGain();
    this.musicBus.connect(this.musicGain);
    const shaper = c.createWaveShaper();
    shaper.curve = this.driveCurve;
    shaper.oversample = '2x';
    const out = c.createGain();
    out.gain.value = DRIVE_OUT;
    shaper.connect(out).connect(this.musicBus);
    this.driveBus = shaper;
  }

  /**
   * The track bus with a long, dark hall behind it (the Nordic tracks): what plays here sounds dry
   * and with a reverb tail. Made on first use, one per track bus, so a skip cuts the tail as well.
   */
  get hall(): AudioNode {
    return this.reverb('hall', HALL_SEC, HALL_WET, HALL_PART);
  }

  /** The same with a small room (the jazz, lofi and puzzle tracks): a short, soft tail. */
  get room(): AudioNode {
    return this.reverb('room', ROOM_SEC, ROOM_WET);
  }

  /**
   * Convolving seconds of tail costs a slow TV PC more than all notes of a track together. So of a
   * long one only the first `part` is convolved; what comes after it is that part again – quieter,
   * darker and with the sides swapped, from a delay that feeds back. The feedback is low: no ringing
   * notes. (A short tail is convolved as a whole: there is little to save.)
   */
  private reverb(kind: 'hall' | 'room', sec: number, level: number, part = sec): AudioNode {
    const c = this.ctx!;
    const have = this.verbs[kind];
    if (have && have.of === this.musicBus) return have.input;
    const input = c.createGain();
    const verb = c.createConvolver();
    verb.buffer = this.irs[kind] ??= hallImpulse(c, sec, part);
    const fed = tailLevel(part / sec);
    const wet = c.createGain();
    // the browser levels an impulse response by its mean power: as loud as the whole tail was
    wet.gain.value = level * Math.sqrt((sec / part) * (1 - fed ** 2));
    const tail = c.createGain();
    if (part < sec) {
      const echo = c.createDelay(part);
      echo.delayTime.value = part;
      const damp = c.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = ECHO_DAMP;
      // no resonance at the cutoff (in dB)
      damp.Q.value = -3;
      const back = c.createGain();
      back.gain.value = fed;
      const sides = c.createChannelSplitter(2);
      const swapped = c.createChannelMerger(2);
      tail.connect(echo).connect(damp).connect(back).connect(sides);
      sides.connect(swapped, 0, 1);
      sides.connect(swapped, 1, 0);
      swapped.connect(tail);
    }
    input.connect(this.musicBus);
    input.connect(verb).connect(tail).connect(wet).connect(this.musicBus);
    this.verbs[kind] = { input, of: this.musicBus };
    return input;
  }
}

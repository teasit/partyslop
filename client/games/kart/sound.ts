/**
 * Vollgas – the sound of the race, made live on the page's sound effect bus: the karts near the
 * camera with their engines, screeching tyres, grass and wind, and short sounds for what happens
 * to them. The TV hears the karts it shows from its camera, a phone the own kart and the ones
 * around it.
 *
 * Cheap on purpose (old TV boxes): a kart is one oscillator with the engine's waveform and three
 * filters on a noise that all karts share (two narrow ones for the screech of its tyres, a wide one
 * for wind, grass and scrubbing rubber); the values change 20 times a second; no nodes at all while
 * the sound effects are off. What happens is read off the karts themselves (`Marks`), so
 * it works the same for the own kart and for one that comes over the network.
 */
import { AIM_R, type OrbitalLook } from '/shared/games/kart/orbital.js';
import type { Chip } from '/js/common/audio.js';
import type { Kart } from '/shared/games/kart/physics.js';
import {
  engineHz,
  FAR,
  happened,
  IDLE_HZ,
  loudness,
  marksOf,
  revHz,
  bite,
  rush,
  screech,
  SCREECH_HZ,
  type Happening,
  type Marks,
} from '/shared/games/kart/noise.js';
import type { Hazard } from '/shared/games/kart.js';
import { REV_GOOD } from '/shared/games/kart/racer.js';
import type { Heard } from './scene.js';

/** the values of the voices change this often (s) */
const STEP_S = 0.05;
/** strength of the harmonics of the engine's wave, from the half order up: a small two-stroke */
const ENGINE_WAVE = [0.5, 1, 0.5, 0.75, 0.34, 0.5, 0.24, 0.34, 0.16, 0.24, 0.12, 0.16, 0.08, 0.1];

/**
 * A screeching tyre is noise through two narrow filters: rubber that sticks and slips rings around
 * a pitch, roughly, and never holds it – a tone of its own (an oscillator) whines like a mosquito.
 * How narrow the band at the pitch is …
 */
const SCREECH_Q = 8;
/** … and a second, weaker one above it (× the pitch, off the harmonics): the harsh edge of rubber */
const SCREECH_2 = { ratio: 1.5, q: 6, vol: 0.55 };
/** the screech at its loudest */
const SCREECH_VOL = 0.62;
/** how far its pitch wanders while the tyre slides (±) */
const SCREECH_WANDER = 0.05;

/** The sounding nodes of one kart. */
interface Voice {
  engine: OscillatorNode;
  engineVol: GainNode;
  /** the screech of the tyres: both bands of it, and how long they have been sliding (s) */
  tyres: BiquadFilterNode;
  tyres2: BiquadFilterNode;
  tyresVol: GainNode;
  slide: number;
  wander: number;
  band: BiquadFilterNode;
  bandVol: GainNode;
  /** distance; the short sounds of the kart go in here too */
  mix: GainNode;
  pan: StereoPannerNode | null;
}

export interface KartSoundOptions {
  audio: Chip;
  hear(k: Kart): Heard;
  /** the phone's own kart: always heard, at full level */
  me?: string;
  /** karts heard at the same time */
  voices: number;
  /** somebody else makes this sound (asked 20 times a second) */
  silent?(): boolean;
}

/** the own kart on a phone: little speakers */
const OWN_VOL = 1.5;
/** rainbow tune: semitones over C5, one after the other */
const RAINBOW_TUNE = [0, 4, 7, 12, 7, 4, 2, 5, 9, 14, 9, 5];

export class KartSound {
  private o: KartSoundOptions;
  private audio: Chip;
  private voices = new Map<string, Voice>();
  private marks = new Map<string, Marks>();
  /** the last distances: the pitch of a kart that comes closer is higher */
  private dists = new Map<string, number>();
  private noise: AudioBufferSourceNode | null = null;
  private wave: PeriodicWave | null = null;
  private ctx: AudioContext | null = null;
  private wait = 0;
  private rainbowWait = 0;
  private rainbowNote = 0;
  private warnWait = 0;
  private on = false;

  constructor(o: KartSoundOptions) {
    this.o = o;
    this.audio = o.audio;
    document.addEventListener('visibilitychange', this.hush);
  }

  /** Every frame, with every kart (null: not there). */
  frame(dt: number, karts: Iterable<[string, Kart | null]>) {
    this.wait -= dt;
    const tick = this.wait <= 0;
    if (tick) {
      this.wait = STEP_S;
      this.on = this.audible();
      if (!this.on) this.releaseAll();
    }
    const near: { pid: string; k: Kart; dist: number; pan: number }[] = [];
    let lucky: Voice | undefined;
    for (const [pid, k] of karts) {
      if (!k) {
        this.release(pid);
        this.marks.delete(pid);
        continue;
      }
      const was = this.marks.get(pid);
      const is = marksOf(k);
      this.marks.set(pid, is);
      if (!this.on) continue;
      const v = this.voices.get(pid);
      if (was && v) for (const h of happened(was, is)) this.play(h, v, is.lvl);
      if (is.rainbow && v) lucky ??= v;
      if (tick) near.push({ pid, k, ...this.o.hear(k) });
    }
    if (lucky) this.tune(dt, lucky);
    if (!tick || !this.on) return;
    // the nearest karts sound; one that already does stays a bit longer
    const rank = (x: { pid: string; dist: number }) =>
      x.pid === this.o.me ? -1 : x.dist * (this.voices.has(x.pid) ? 0.75 : 1);
    near.sort((a, b) => rank(a) - rank(b));
    near.forEach((x, i) => {
      if (i < this.o.voices && x.dist < FAR) this.set(x.pid, x.k, x.dist, x.pan);
      else this.release(x.pid);
    });
  }

  private audible(): boolean {
    const a = this.audio;
    return a.ready && !a.sfxMuted && !document.hidden && !this.o.silent?.();
  }

  /** the page is out of sight: no frames come any more, so nothing may go on sounding */
  private hush = () => {
    if (!document.hidden) return;
    this.on = false;
    this.releaseAll();
  };

  private voice(pid: string): Voice {
    const have = this.voices.get(pid);
    if (have) return have;
    const a = this.audio;
    const c = a.ctx!;
    if (this.ctx !== c || !this.noise || !this.wave) {
      this.ctx = c;
      const wave = (harmonics: number[]) => {
        const n = harmonics.length + 1;
        const re = new Float32Array(n),
          im = new Float32Array(n);
        harmonics.forEach((x, i) => {
          // spread phases: no sharp peak in the wave
          re[i + 1] = x * Math.cos(i * i * 0.7);
          im[i + 1] = x * Math.sin(i * i * 0.7);
        });
        return c.createPeriodicWave(re, im);
      };
      this.wave = wave(ENGINE_WAVE);
      this.noise = c.createBufferSource();
      this.noise.buffer = a.noiseBuf;
      this.noise.loop = true;
      this.noise.start();
    }
    const gain = () => {
      const g = c.createGain();
      g.gain.value = 0;
      return g;
    };
    const engine = c.createOscillator();
    engine.setPeriodicWave(this.wave);
    engine.frequency.value = IDLE_HZ / 2;
    const filter = (hz: number, q: number) => {
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = hz;
      f.Q.value = q;
      return f;
    };
    const tyres2Vol = gain();
    tyres2Vol.gain.value = SCREECH_2.vol;
    const v: Voice = {
      engine,
      engineVol: gain(),
      tyres: filter(SCREECH_HZ, SCREECH_Q),
      tyres2: filter(SCREECH_HZ * SCREECH_2.ratio, SCREECH_2.q),
      tyresVol: gain(),
      slide: 0,
      wander: 0,
      band: filter(650, 0.7),
      bandVol: gain(),
      mix: gain(),
      pan: typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null,
    };
    engine.connect(v.engineVol).connect(v.mix);
    this.noise.connect(v.tyres).connect(v.tyresVol).connect(v.mix);
    this.noise.connect(v.tyres2).connect(tyres2Vol).connect(v.tyresVol);
    this.noise.connect(v.band).connect(v.bandVol).connect(v.mix);
    if (v.pan) v.mix.connect(v.pan).connect(a.sfxBus);
    else v.mix.connect(a.sfxBus);
    engine.start();
    this.voices.set(pid, v);
    return v;
  }

  private set(pid: string, k: Kart, dist: number, pan: number) {
    const v = this.voice(pid);
    const t = this.audio.ctx!.currentTime;
    const own = pid === this.o.me;
    const to = (p: AudioParam, x: number, s = 0.05) => p.setTargetAtTime(x, t, s);
    const speed = k.air ? Math.hypot(k.v[0], k.v[2]) : k.vx;
    const boost = k.boostT > 0 || k.rainbowT > 0;
    // in the air the wheels turn freely; the tone is never quite steady
    // (at the limit of the revs it stutters)
    let hz =
      (k.rev
        ? revHz(k.rev) * (k.rev > REV_GOOD[1] ? 0.9 + Math.random() * 0.12 : 1)
        : engineHz(speed, boost)) *
      (k.air ? 1.12 : 1) *
      (1 + (Math.random() - 0.5) * 0.03);
    // passing by: a bit more than the real Doppler effect
    const before = this.dists.get(pid) ?? dist;
    if (!own) hz *= 1 - Math.max(-0.16, Math.min(0.16, (dist - before) / STEP_S / 160));
    this.dists.set(pid, dist);
    // half: the wave starts at the half order
    to(v.engine.frequency, hz / 2, 0.04);
    to(v.engineVol.gain, k.fallT > 0 ? 0 : boost ? 0.13 : 0.1 + 0.03 * k.rev);
    // the tyres stick and slip: the screech bites, settles and never holds its pitch
    const q = screech(k);
    v.slide = q.vol ? v.slide + STEP_S : 0;
    v.wander = Math.max(-1, Math.min(1, v.wander + (Math.random() - 0.5) * 0.9));
    const pitch = q.hz * (1 + SCREECH_WANDER * v.wander);
    to(v.tyres.frequency, pitch, 0.09);
    to(v.tyres2.frequency, pitch * SCREECH_2.ratio, 0.09);
    to(v.tyresVol.gain, q.vol * SCREECH_VOL * bite(v.slide), 0.03);
    const r = rush(k);
    to(v.band.frequency, r.hz);
    to(v.band.Q, r.q);
    to(v.bandVol.gain, r.vol);
    to(v.mix.gain, own ? OWN_VOL : loudness(dist) * (this.o.me ? 0.7 : 1), 0.08);
    if (v.pan) to(v.pan.pan, own ? 0 : pan, 0.08);
  }

  private release(pid: string) {
    const v = this.voices.get(pid);
    this.dists.delete(pid);
    if (!v) return;
    this.voices.delete(pid);
    const t = this.ctx!.currentTime;
    v.mix.gain.cancelScheduledValues(t);
    v.mix.gain.setTargetAtTime(0, t, 0.04);
    v.engine.onended = () => {
      this.noiseOff(v);
      (v.pan ?? v.mix).disconnect();
    };
    v.engine.stop(t + 0.25);
  }

  /** The shared noise lets go of a voice (or it would keep its nodes alive). */
  private noiseOff(v: Voice) {
    for (const f of [v.band, v.tyres, v.tyres2])
      try {
        this.noise?.disconnect(f);
      } catch {
        /* from an older context */
      }
  }

  private releaseAll() {
    for (const pid of [...this.voices.keys()]) this.release(pid);
  }

  // ------------------------------------------------------------ short sounds of a kart

  private play(h: Happening, v: Voice, lvl: number) {
    const a = this.audio;
    const bus = v.mix;
    const t = a.ctx!.currentTime;
    switch (h) {
      case 'slide':
        a.tone({ freq: 260, slide: 520, t, dur: 0.09, wave: 'triangle', vol: 0.2, bus });
        break;
      case 'level':
        a.tone({ freq: 700 + 260 * lvl, t, dur: 0.05, wave: a.pulse25, vol: 0.1, bus });
        a.tone({ freq: 1050 + 390 * lvl, t: t + 0.05, dur: 0.09, wave: a.pulse25, vol: 0.1, bus });
        break;
      case 'boost':
        this.nitrous(bus, t);
        break;
      case 'boostend':
        // the valve shuts, what is left in the pipe blows off
        a.noise({ t, dur: 0.05, vol: 0.2, hp: 2600, bus });
        a.noise({ t: t + 0.05, dur: 0.22, vol: 0.16, hp: 5200, bus });
        break;
      case 'spin':
        a.tone({ freq: 1150, slide: 420, t, dur: 0.6, wave: 'triangle', vol: 0.2, bus });
        break;
      case 'tumble':
        [620, 470, 350, 240].forEach((freq, i) =>
          a.tone({
            freq,
            slide: freq * 0.7,
            t: t + i * 0.13,
            dur: 0.12,
            wave: a.pulse25,
            vol: 0.13,
            bus,
          }),
        );
        break;
      case 'trick':
        a.tone({ freq: 520, slide: 1560, t, dur: 0.2, wave: 'triangle', vol: 0.22, bus });
        a.tone({ freq: 1560, t: t + 0.18, dur: 0.1, wave: 'triangle', vol: 0.16, bus });
        break;
      case 'land':
        this.thump(bus, 0.7);
        break;
      case 'rainbow':
        this.rainbowWait = this.rainbowNote = 0;
        break;
      case 'shield':
        a.tone({ freq: 420, slide: 1260, t, dur: 0.28, wave: 'sine', vol: 0.2, bus });
        break;
      // servos: every part clanks into place, one after the other
      case 'jetout':
        a.tone({ freq: 90, slide: 420, t, dur: 0.75, wave: 'sawtooth', vol: 0.12, bus });
        [0, 0.22, 0.45, 0.68].forEach((d, i) => {
          a.tone({ freq: 210 + 90 * i, t: t + d, dur: 0.06, wave: 'square', vol: 0.16, bus });
          a.noise({ t: t + d, dur: 0.07, vol: 0.5, lp: 2600, bus });
        });
        break;
      case 'jetfire':
        a.noise({ t, dur: 0.9, vol: 1, lp: 800, bus });
        a.noise({ t, dur: 0.15, vol: 0.5, lp: 5000, bus });
        a.tone({ freq: 130, slide: 34, t, dur: 0.6, wave: 'triangle', vol: 0.7, bus });
        a.tone({ freq: 220, slide: 900, t, dur: 1.4, wave: 'sawtooth', vol: 0.1, bus });
        break;
      case 'jetin':
        a.tone({ freq: 700, slide: 80, t, dur: 0.8, wave: 'sawtooth', vol: 0.1, bus });
        [0.25, 0.55, 0.85, 1.15].forEach((d, i) => {
          a.tone({ freq: 480 - 90 * i, t: t + d, dur: 0.06, wave: 'square', vol: 0.14, bus });
          a.noise({ t: t + d, dur: 0.06, vol: 0.35, lp: 2200, bus });
        });
        break;
      case 'fall':
        a.tone({ freq: 880, slide: 90, t, dur: 0.8, wave: 'triangle', vol: 0.24, bus });
        break;
    }
  }

  /**
   * A shot of nitrous: the valve cracks open, gas under pressure hisses – high up, it climbs as the
   * bottle opens and then thins out –, the turbo whistles up and the engine gets a shove. (Noise
   * with its highs cut off, which this was before, is only a gust of wind.)
   */
  private nitrous(bus: AudioNode, t: number) {
    const a = this.audio;
    const c = a.ctx!;
    const gas = c.createBufferSource();
    gas.buffer = a.noiseBuf;
    gas.loop = true;
    const low = c.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 1800;
    const jet = c.createBiquadFilter();
    jet.type = 'peaking';
    jet.Q.value = 2.2;
    jet.gain.value = 14;
    jet.frequency.setValueAtTime(2600, t);
    jet.frequency.exponentialRampToValueAtTime(7600, t + 0.16);
    jet.frequency.exponentialRampToValueAtTime(5200, t + 1);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1);
    gas.connect(low).connect(jet).connect(g).connect(bus);
    gas.start(t, Math.random() * 0.5);
    gas.stop(t + 1.05);
    a.tone({ freq: 2200, t, dur: 0.03, wave: 'square', vol: 0.12, bus });
    a.tone({ freq: 1300, slide: 3600, t: t + 0.03, dur: 0.7, wave: 'sine', vol: 0.05, bus });
    a.tone({ freq: 120, slide: 46, t, dur: 0.2, wave: 'triangle', vol: 0.5, bus });
    a.tone({ freq: 150, slide: 430, t, dur: 0.5, wave: 'sawtooth', vol: 0.1, bus });
  }

  /** While somebody near has a rainbow. */
  private tune(dt: number, v: Voice) {
    this.rainbowWait -= dt;
    if (this.rainbowWait > 0) return;
    this.rainbowWait = 0.11;
    const a = this.audio;
    const n = RAINBOW_TUNE[this.rainbowNote++ % RAINBOW_TUNE.length];
    a.tone({ freq: 523 * 2 ** (n / 12), dur: 0.1, wave: a.pulse25, vol: 0.09, bus: v.mix });
  }

  private thump(bus: AudioNode, amount: number) {
    const a = this.audio;
    const x = Math.min(1, amount);
    a.tone({ freq: 150, slide: 48, dur: 0.14, wave: 'triangle', vol: 0.4 * x, bus });
    a.noise({ dur: 0.12, vol: 0.45 * x, lp: 750, bus });
  }

  // ------------------------------------------------------------ sounds the page asks for

  /** Is the sound of the race made here right now? */
  private get live() {
    return this.on && this.audio.ready;
  }

  /** The own kart hits a wall or another kart (`v`: m/s). */
  crash(v: number) {
    if (this.live) this.thump(this.audio.sfxBus, 0.25 + v / 9);
  }

  /** 3, 2, 1 (n) and GO (0). */
  count(n: number) {
    if (!this.live) return;
    const a = this.audio;
    a.tone({ freq: n ? 440 : 880, dur: n ? 0.16 : 0.5, wave: a.pulse25, vol: 0.18 });
  }

  /** Drove through an item box. */
  box() {
    if (this.live) this.audio.seq([79, 84, 88], { step: 0.045, wave: 'pulse', vol: 0.12 });
  }

  /** The dice in the item slot, one face further. */
  dice() {
    if (this.live) this.audio.tone({ freq: 1200, dur: 0.02, wave: 'square', vol: 0.04 });
  }

  /** The item is there. */
  item() {
    if (this.live) this.audio.seq([76, 83], { step: 0.07, wave: 'pulse', vol: 0.12 });
  }

  blocked() {
    if (this.live) this.audio.seq([91, 86, 91], { step: 0.05, wave: 'triangle', vol: 0.18 });
  }

  /** A rocket starts or oil drops, somewhere (heard from the camera). */
  shot(kind: 'rocket' | 'oil', at: Heard) {
    this.at(at, (bus) => {
      const a = this.audio;
      if (kind === 'oil')
        a.tone({ freq: 380, slide: 110, dur: 0.22, wave: 'sine', vol: 0.35, bus });
      else {
        a.noise({ dur: 0.7, vol: 0.45, lp: 2600, bus });
        a.tone({ freq: 300, slide: 1300, dur: 0.5, wave: 'sawtooth', vol: 0.12, bus });
      }
    });
  }

  /**
   * Somebody used a rocket or oil (`now`: ms since the start signal): the bazooka unfolds, and the
   * shot comes when it fires. `own`: the unfolding was already heard when the button was pressed.
   */
  launch(h: Hazard, now: number, hear: () => Heard, own = false) {
    if (h.kind === 'oil') return this.shot('oil', hear());
    if (!own) this.unfold(hear());
    setTimeout(() => this.shot('rocket', hear()), Math.max(0, h.t0 - now));
  }

  /** A shockwave: a deep thud that rolls away. */
  shock(at: Heard) {
    this.at(at, (bus) => {
      const a = this.audio;
      a.tone({ freq: 190, slide: 32, dur: 0.5, wave: 'sine', vol: 0.7, bus });
      a.noise({ dur: 0.45, vol: 0.6, lp: 1100, bus });
    });
  }

  /** an orbital strike: which one it is, how far it was, and the wait for the next beep (s) */
  private strike = { t0: NaN, charge: false, beam: false, wait: 0 };

  /**
   * An orbital strike that began at `t0`, `o` how far it is (once per frame): the lasers beep faster
   * and higher the closer they are, it charges with a whine, the beam roars.
   */
  orbital(t0: number, o: OrbitalLook, at: Heard, dt: number) {
    const a = this.audio;
    if (this.strike.t0 !== t0) this.strike = { t0, charge: false, beam: false, wait: 0 };
    const x = this.strike;
    if (o.beam !== null) {
      if (x.beam) return;
      x.beam = true;
      this.at(at, (bus) => {
        a.tone({ freq: 90, slide: 28, dur: 1.4, wave: 'sine', vol: 0.9, bus });
        a.tone({ freq: 1500, slide: 90, dur: 0.8, wave: 'sawtooth', vol: 0.16, bus });
        a.noise({ dur: 1.3, vol: 0.8, lp: 2400, bus });
      });
    } else if (o.charge > 0) {
      if (x.charge) return;
      x.charge = true;
      this.at(at, (bus) =>
        a.tone({ freq: 160, slide: 1900, dur: 1, wave: 'sawtooth', vol: 0.16, bus }),
      );
    } else {
      x.wait -= dt;
      if (x.wait > 0) return;
      const near = 1 - o.r / AIM_R;
      x.wait = 0.55 - 0.43 * near;
      this.at(at, (bus) =>
        a.tone({ freq: 620 + 700 * near, dur: 0.06, wave: 'square', vol: 0.12, bus }),
      );
    }
  }

  /** A bazooka unfolds. */
  unfold(at: Heard) {
    this.at(at, (bus) => {
      const a = this.audio;
      const t = a.ctx!.currentTime;
      [0, 0.09, 0.18].forEach((d, i) =>
        a.tone({ freq: 240 + 130 * i, t: t + d, dur: 0.05, wave: 'square', vol: 0.14, bus }),
      );
      a.noise({ t: t + 0.27, dur: 0.06, vol: 0.4, lp: 3500, bus });
    });
  }

  /** A rocket is after the own kart, `metres` away (null: none): beeps, faster and faster. */
  warn(dt: number, metres: number | null) {
    if (metres === null) {
      this.warnWait = 0;
      return;
    }
    this.warnWait -= dt;
    if (this.warnWait > 0) return;
    this.warnWait = 0.09 + Math.min(1, metres / 90) * 0.4;
    if (this.live) this.audio.tone({ freq: 1320, dur: 0.05, wave: 'square', vol: 0.12 });
  }

  /** The own rocket or oil got somebody. */
  gotcha() {
    if (this.live) this.audio.seq([72, 79, 88], { step: 0.06, wave: 'pulse', vol: 0.15 });
  }

  boom(at: Heard) {
    this.at(at, (bus) => {
      const a = this.audio;
      a.noise({ dur: 0.75, vol: 0.9, lp: 900, bus });
      a.noise({ dur: 0.12, vol: 0.4, lp: 5000, bus });
      a.tone({ freq: 120, slide: 32, dur: 0.45, wave: 'triangle', vol: 0.6, bus });
    });
  }

  /** The own lap (`last`: the final one begins). */
  lap(last: boolean) {
    if (!this.live) return;
    if (last)
      this.audio.seq([79, 79, 79, 84, 0, 79, 84], { step: 0.085, wave: 'pulse', vol: 0.15 });
    else this.audio.seq([76, 81], { step: 0.09, wave: 'pulse', vol: 0.13 });
  }

  /** Home, but not first (the winner gets the TV's win jingle). */
  finish() {
    if (this.live)
      this.audio.seq([72, 76, 79, 76, 79, 84], { step: 0.1, wave: 'pulse', vol: 0.15 });
  }

  /** A short sound from a place: its own gain and pan, gone after 2 s. */
  private at(h: Heard, make: (bus: AudioNode) => void) {
    const vol = this.live ? loudness(h.dist) : 0;
    if (vol < 0.02) return;
    const c = this.audio.ctx!;
    const g = c.createGain();
    g.gain.value = vol;
    let end: AudioNode = g;
    if (typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = h.pan;
      end = g.connect(p);
    }
    end.connect(this.audio.sfxBus);
    make(g);
    setTimeout(() => end.disconnect(), 2000);
  }

  destroy() {
    document.removeEventListener('visibilitychange', this.hush);
    this.on = false;
    this.releaseAll();
    // after the voices have faded out
    this.noise?.stop(this.ctx!.currentTime + 0.3);
  }
}

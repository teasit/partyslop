/**
 * A sound drawn sample by sample: layers of noise and tones, each with its own envelope and
 * sweeps, added up in one buffer. Plain arithmetic without WebAudio, so a sound is made once (a few
 * milliseconds) and then only played back – cheap for a slow TV even in rapid fire – and tests can
 * look at the samples in Node. The recipes are in fx.ts.
 */

/** a value, or a glide from … to over the layer's length (exponential) */
export type Glide = number | readonly [from: number, to: number];

interface Layer {
  /** start in seconds (default 0) */
  at?: number;
  /** until it has faded away (seconds) */
  dur: number;
  vol?: number;
  /** fade-in (seconds); default 1 ms */
  attack?: number;
  /** stays at full level for this part of `dur` before it fades (0..1, default 0) */
  hold?: number;
}
export interface NoiseLayer extends Layer {
  /** cutoff of the lowpass (Hz): the lower, the duller */
  lp?: Glide;
  /** cutoff of the highpass (Hz): the higher, the thinner */
  hp?: Glide;
  /** a new random value only so often per second: the crunch of an old console */
  crunch?: number;
}
export interface ToneLayer extends Layer {
  freq: Glide;
  wave?: 'sine' | 'triangle' | 'square' | 'pulse' | 'saw';
  /** wobbles by this part of the frequency (0..1), `wobbleHz` times a second */
  wobble?: number;
  wobbleHz?: number;
}

/** the glide after the fraction x */
const glide = (g: Glide, x: number) =>
  typeof g === 'number' ? g : g[0] * (g[1] / g[0]) ** Math.min(1, x);

export class Sketch {
  readonly rate: number;
  readonly data: Float32Array<ArrayBuffer>;
  private seed: number;

  constructor(sec: number, rate: number, seed = 1) {
    this.rate = rate;
    this.data = new Float32Array(Math.ceil(sec * rate));
    this.seed = seed;
  }

  /** −1..1, the same sequence for the same seed: a sound is the same on every device. */
  rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let x = this.seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return (((x ^ (x >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  }

  /** Adds `sample(x)` under the layer's envelope (x: 0..1 through the layer). */
  private layer(o: Layer, sample: (x: number) => number) {
    const { at = 0, dur, vol = 1, attack = 0.001, hold = 0 } = o;
    const start = Math.floor(at * this.rate);
    const n = Math.floor(dur * this.rate);
    for (let i = 0; i < n; i++) {
      const x = i / n;
      // −52 dB at its end
      const fade = x < hold ? 1 : Math.exp((-6 * (x - hold)) / (1 - hold));
      const v = sample(x) * vol * fade * Math.min(1, i / (attack * this.rate + 1));
      if (start + i < this.data.length) this.data[start + i] += v;
    }
  }

  noise(o: NoiseLayer): this {
    const { lp, hp, crunch } = o;
    // one-pole filters: the lowpass twice (12 dB per octave), the highpass once
    const coef = (hz: number) =>
      1 - Math.exp((-2 * Math.PI * Math.min(hz, this.rate / 2)) / this.rate);
    let a = 0,
      b = 0,
      low = 0,
      held = 0,
      next = 0,
      i = 0;
    this.layer(o, (x) => {
      if (!crunch) held = this.rand();
      else if (i++ >= next) {
        held = this.rand();
        next += this.rate / crunch;
      }
      let v = held;
      if (lp !== undefined) {
        const k = coef(glide(lp, x));
        a += k * (v - a);
        b += k * (a - b);
        // a lowpass takes energy away: give it back, so that `vol` means loudness
        v = b * Math.min(14, ((2 - k) / k) ** 0.62);
      }
      if (hp !== undefined) {
        low += coef(glide(hp, x)) * (v - low);
        v -= low;
      }
      return v * 0.6;
    });
    return this;
  }

  tone(o: ToneLayer): this {
    const { freq, wave = 'sine', wobble = 0, wobbleHz = 6 } = o;
    let phase = 0;
    this.layer(o, (x) => {
      const w = wobble ? 1 + wobble * Math.sin(2 * Math.PI * wobbleHz * x * o.dur) : 1;
      phase = (phase + (glide(freq, x) * w) / this.rate) % 1;
      switch (wave) {
        case 'sine':
          return Math.sin(2 * Math.PI * phase);
        case 'triangle':
          return 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5);
        case 'square':
          return phase < 0.5 ? 0.7 : -0.7;
        case 'pulse':
          return phase < 0.25 ? 0.9 : -0.3;
        case 'saw':
          return 1.4 * phase - 0.7;
      }
    });
    return this;
  }

  /** A mechanical click (a slide, a bolt, a magazine): a tick of noise on a short metallic tone. */
  click(at: number, freq = 2200, vol = 0.3): this {
    return this.noise({ at, dur: 0.018, vol: vol * 0.8, hp: 2500 })
      .tone({ at, dur: 0.03, vol, freq: [freq, freq * 0.8], wave: 'square' })
      .tone({ at, dur: 0.045, vol: vol * 0.5, freq: freq * 1.47, wave: 'triangle' });
  }

  /** Copies what is there so far, later, quieter and duller: the shot rolling off the houses. */
  echo(sec: number, vol: number, lp = 1500): this {
    const d = Math.floor(sec * this.rate);
    const k = 1 - Math.exp((-2 * Math.PI * lp) / this.rate);
    const src = this.data.slice();
    let a = 0;
    for (let i = d; i < this.data.length; i++) {
      a += k * (src[i - d] - a);
      this.data[i] += a * vol;
    }
    return this;
  }

  /** Overdrive: the more, the denser and harsher. */
  drive(amount: number): this {
    const { data } = this;
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i] * amount);
    return this;
  }

  /** The finished sound: its loudest sample at 1, silent at the end (no click). */
  done(): Float32Array<ArrayBuffer> {
    const { data } = this;
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    const tail = Math.min(data.length, Math.floor(0.02 * this.rate));
    for (let i = 0; i < data.length; i++) {
      const left = data.length - 1 - i;
      data[i] = (data[i] / (peak || 1)) * (left < tail ? left / tail : 1);
    }
    return data;
  }
}

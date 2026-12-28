/** The sounds of Autoscooter, for the TV (everybody's) and for a phone (its own car's). */
import type { Chip } from '/js/common/audio.js';
import { ringsGone, ringWarning } from '/shared/games/scooter.js';

type Audio = Pick<Chip, 'tone' | 'noise' | 'seq' | 'tick' | 'thud' | 'ctx'>;

export class ScooterSound {
  private a: Audio;
  private sec = -1;
  private gone = -1;

  constructor(audio: Audio) {
    this.a = audio;
  }

  /** The more chips, the longer and higher it howls. */
  boost(n: number) {
    if (!this.a.ctx) return;
    this.a.tone({
      freq: 130,
      slide: 300 + n * 170,
      dur: 0.25 + n * 0.1,
      vol: 0.14,
      wave: 'sawtooth',
    });
    this.a.noise({ dur: 0.25 + n * 0.12, vol: 0.1 + n * 0.03, hp: 700, lp: 5000 });
  }

  /** Rubber on rubber: `v` how hard (m/s). */
  hit(v: number) {
    if (!this.a.ctx) return;
    const k = Math.min(1, v / 14);
    this.a.tone({
      freq: 210 - k * 70,
      slide: 55,
      dur: 0.16 + k * 0.12,
      vol: 0.2 + k * 0.3,
      wave: 'triangle',
    });
    this.a.noise({ dur: 0.05 + k * 0.1, vol: 0.08 + k * 0.2, hp: 120, lp: 900 + k * 2600 });
  }

  chip() {
    this.a.seq([88, 93], { step: 0.05, vol: 0.1 });
  }

  /** Down it goes, as in a cartoon, and lands. */
  fall() {
    const { ctx } = this.a;
    if (!ctx) return;
    this.a.tone({ freq: 1300, slide: 240, dur: 0.6, vol: 0.13, wave: 'sine' });
    this.a.tone({
      freq: 110,
      slide: 40,
      t: ctx.currentTime + 0.62,
      dur: 0.25,
      vol: 0.4,
      wave: 'sine',
    });
  }

  /** Every frame, `t` seconds after the start: the next ring ticks, then it breaks off. */
  rings(t: number, shrink: boolean) {
    const left = ringWarning(t, shrink);
    const sec = left === null ? -1 : Math.ceil(left);
    if (sec !== this.sec && sec > 0) this.a.tick(true);
    this.sec = sec;
    const gone = ringsGone(t, shrink);
    // (not when the screen comes in later)
    if (this.gone >= 0 && gone > this.gone) {
      this.a.thud();
      this.a.noise({ dur: 0.6, vol: 0.2, hp: 60, lp: 900 });
    }
    this.gone = gone;
  }
}

/**
 * How much picture this device manages: a stage starts with everything and gives up a step at a
 * time while frames are missing – fewer pixels first, at the end every second frame (an even 30 a
 * second looks and steers better than 60 with holes). `Stage2D` and `Stage3D` do this on their own;
 * a stage with its own loop brings its steps:
 *
 *   const q = new Quality('snake', 3, (level) => stage.setLevel(level));   // levels 0 (all) … 2
 *   // every animation frame:
 *   q.frame(ms);                       // the time since the last one
 *   if (q.skip()) return;              // the last step: every second frame is left out
 *
 * `lean`: below the best level – leave out what nobody misses (half the particles …). The page gets
 * the class `lean` for it: the scanlines over the whole screen go (pixel.css), a layer that a weak
 * graphics chip blends over every picture.
 *
 * The level is remembered per stage (`key`) for a day: a Raspberry Pi does not stutter through the
 * first seconds of every round. It goes up again after a quiet while, but when that was too much, the
 * next try waits four times as long – the picture must not keep changing. Out of every second frame
 * there is no way up but a new day: how much time is left cannot be seen from there.
 */

/** ms between two frames, on average over a second: more is too slow (45 fps) … */
const SLOW_MS = 22;
/** … and less is smooth (60 fps, with a little room) */
const SMOOTH_MS = 17.8;
/** loading, shaders, the first pictures: the first moment doesn't count (ms) */
const WARM_MS = 1500;
/** so many slow seconds in a row are a slow device, one is a hiccup */
const SLOW_S = 2;
/** a smooth while before the first try to go up (s); a failed try makes it four times as long */
const QUIET_S = 10;
/** slow again this soon after going up (s): that try failed */
const FAILED_S = 8;
/** a longer pause between two frames is a hidden tab, not a slow device (ms) */
const PAUSE_MS = 500;
const KEEP_MS = 24 * 3600 * 1000;

const slot = (key: string) => `pp.quality.${key}`;

export class Quality {
  /** 0: everything … `levels`: the leanest picture, and only every second frame */
  level = 0;
  /** levels of the picture; one more leaves out every second frame */
  readonly levels: number;
  private key: string;
  private apply: (level: number) => void;
  private n = 0;
  private ms = 0;
  private warm = WARM_MS;
  private slow = 0;
  private smooth = 0;
  private quiet = QUIET_S;
  private sinceUp = Infinity;
  private odd = false;

  /** `apply(level)`: draw with this level from now on (0 … levels − 1), not called for level 0 at the start. */
  constructor(key: string, levels: number, apply: (level: number) => void) {
    this.key = key;
    this.levels = levels;
    this.apply = apply;
    this.level = Math.max(0, Math.min(levels, this.kept()));
    this.mark();
  }

  /** What to draw with: the picture's level (at half the frames: the leanest). */
  get picture(): number {
    return Math.min(this.level, this.levels - 1);
  }

  /** Fewer than all pixels or frames: leave out what nobody misses. */
  get lean(): boolean {
    return this.level > 0;
  }

  /** Every animation frame, also the skipped ones: ms since the last one. */
  frame(ms: number) {
    if (ms > PAUSE_MS) return;
    if (this.warm > 0) {
      this.warm -= ms;
      return;
    }
    this.n++;
    this.ms += ms;
    if (this.ms < 1000) return;
    const avg = this.ms / this.n;
    this.n = this.ms = 0;
    this.sinceUp++;
    this.slow = avg > SLOW_MS ? this.slow + 1 : 0;
    this.smooth = avg < SMOOTH_MS ? this.smooth + 1 : 0;
    if (this.slow >= SLOW_S && this.level < this.levels) {
      if (this.sinceUp <= FAILED_S) this.quiet *= 4;
      this.go(this.level + 1);
    } else if (this.smooth >= this.quiet && this.level > 0 && this.level < this.levels) {
      this.sinceUp = 0;
      this.go(this.level - 1);
    }
  }

  /** Leave this frame out? Ask once per animation frame. */
  skip(): boolean {
    if (this.level < this.levels) return false;
    this.odd = !this.odd;
    return this.odd;
  }

  private go(level: number) {
    const was = this.picture;
    this.level = level;
    this.slow = this.smooth = 0;
    try {
      localStorage.setItem(slot(this.key), `${level}@${Date.now()}`);
    } catch {
      /* private mode */
    }
    this.mark();
    if (this.picture !== was) this.apply(this.picture);
  }

  private mark() {
    if (typeof document !== 'undefined')
      document.documentElement.classList.toggle('lean', this.lean);
  }

  private kept(): number {
    try {
      const [level, at] = (localStorage.getItem(slot(this.key)) ?? '').split('@').map(Number);
      return Date.now() - at < KEEP_MS && level > 0 ? Math.floor(level) : 0;
    } catch {
      return 0;
    }
  }
}

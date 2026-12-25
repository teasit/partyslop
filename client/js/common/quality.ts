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
 *
 * Fewer pixels only help a device whose graphics chip is the slow part. Where the frames stay as
 * slow with the leanest picture as with all of it (a browser that saves the battery at 30 pictures a
 * second, a slow processor), the pixels were never the problem: it gets them all back and keeps them
 * for the day, at its own frame rate – a coarse picture for nothing is the worst of both.
 */

/**
 * ms between two frames, on average over a second: more is too slow (under 43 fps; a 90 Hz screen
 * that shows every second picture, 45 a second, is even and not slow) …
 */
const SLOW_MS = 23.5;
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
/** frames still this slow (× those with all pixels) with the leanest picture: fewer did not help */
const NO_HELP = 0.85;
/** the rules the kept levels were found by: what older rules found is not trusted */
const RULES = 2;
/**
 * The short side of a picture keeps this many pixels, however slow the device: fewer are mush on a
 * phone, not pixel art (the kit's small pictures are 448 × 252; a TV never gets this low).
 */
export const MIN_SIDE = 252;

/**
 * The render scale (× CSS pixels) for a picture of `w` × `h` CSS pixels that a slow device would
 * draw at `scale`: not below MIN_SIDE pixels on its short side (and never above 1 for that).
 */
export function keepSharp(scale: number, w: number, h: number): number {
  const side = Math.min(w, h);
  return side > 0 ? Math.max(scale, Math.min(1, MIN_SIDE / side)) : scale;
}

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
  /** the slow seconds in a row, added up (ms per frame) */
  private slowMs = 0;
  /** ms per frame when all pixels were too many (0: not seen by this stage) */
  private fullMs = 0;
  /** fewer pixels do not help this device: it keeps them all */
  private fixed = false;
  private smooth = 0;
  private quiet = QUIET_S;
  private sinceUp = Infinity;
  private odd = false;

  /** `apply(level)`: draw with this level from now on (0 … levels − 1), not called for level 0 at the start. */
  constructor(key: string, levels: number, apply: (level: number) => void) {
    this.key = key;
    this.levels = levels;
    this.apply = apply;
    const kept = this.kept();
    this.fixed = kept < 0;
    this.level = Math.max(0, Math.min(levels, kept));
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
    this.slowMs = this.slow ? this.slowMs + avg : 0;
    this.smooth = avg < SMOOTH_MS ? this.smooth + 1 : 0;
    if (this.slow >= SLOW_S && this.level < this.levels && !this.fixed) {
      const ms = this.slowMs / this.slow;
      const leanest = this.levels - 1;
      if (this.level === 0) this.fullMs = ms;
      // the leanest picture, and as slow as with all pixels: they were never the problem
      if (leanest > 0 && this.level === leanest && this.fullMs && ms > this.fullMs * NO_HELP) {
        this.fixed = true;
        this.go(0);
        return;
      }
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
    this.slow = this.slowMs = this.smooth = 0;
    try {
      localStorage.setItem(slot(this.key), `${this.fixed ? -1 : level}@${Date.now()}@${RULES}`);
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

  /** The level kept for today; −1: all pixels, because fewer did not help. */
  private kept(): number {
    try {
      const [level, at, rules] = (localStorage.getItem(slot(this.key)) ?? '')
        .split('@')
        .map(Number);
      if (rules !== RULES || !(Date.now() - at < KEEP_MS)) return 0;
      return level > 0 ? Math.floor(level) : level === -1 ? -1 : 0;
    } catch {
      return 0;
    }
  }
}

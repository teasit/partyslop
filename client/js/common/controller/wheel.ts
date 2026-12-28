/**
 * The phone as a steering wheel (Kart) or a balancing pole (Drahtseilakt): held sideways in both
 * hands, turned like a wheel. The angle comes from gravity (DeviceMotionEvent `accelerationIncludingGravity`) in the
 * plane of the screen, so it works whether the phone is held upright or leaning back a lot – only
 * the rotation around the axis through the screen counts.
 *
 * - level = straight ahead; `calibrate()` makes the current angle straight
 * - ±28° is full lock, with a small dead zone and a soft curve (fine control near the middle)
 * - a light low-pass (hands shake), still quick: one sensor event ≈ 16 ms
 * - some browsers report gravity with the opposite sign: the neutral angle then is 180°, which
 *   calibration handles the same way
 */
import { probeMotion, requestMotion } from '/js/common/motion.js';

const FULL = 28;
const DEAD = 1.5;

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export type WheelState = 'wait' | 'ok' | 'ask' | 'none';

export class Wheel {
  /** −1 … 1, + = right */
  steer = 0;
  /** the raw angle in degrees (for the wheel icon), + = turned right */
  angle = 0;
  state: WheelState = 'wait';
  private raw: number | null = null;
  private neutral: number | null = null;
  private smooth: number | null = null;
  private onState: (s: WheelState) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(onState: (s: WheelState) => void) {
    this.onState = onState;
    window.addEventListener('devicemotion', this.onMotion);
    probeMotion().then((s) => {
      if (this.state === 'ok') return;
      if (s === 'ask') this.set('ask');
      // no events within a moment: no sensors
      else
        this.timer = setTimeout(
          () => this.state !== 'ok' && this.set('none'),
          s === 'ok' ? 1500 : 700,
        );
    });
  }

  /** iOS: the permission (needs a tap). Denied, or allowed and still no events: no sensors. */
  async ask() {
    if ((await requestMotion()) !== 'ok' && this.state !== 'ok') this.set('none');
  }

  /** The way the phone is held now is straight ahead. */
  calibrate() {
    if (this.raw !== null) this.neutral = this.raw;
    this.smooth = 0;
  }

  private set(s: WheelState) {
    if (s === this.state) return;
    this.state = s;
    this.onState(s);
  }

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    const g = Math.hypot(a.x, a.y, a.z);
    if (g < 3 || g > 30) return;
    const ang = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
    // gravity in screen coordinates
    const up = a.y * Math.cos(ang) + a.x * Math.sin(ang);
    const right = a.x * Math.cos(ang) - a.y * Math.sin(ang);
    // phone lying flat: the angle in the screen plane means nothing – keep the last one
    if (Math.hypot(up, right) < 2.2) return;
    const raw = (Math.atan2(right, up) * 180) / Math.PI;
    this.raw = raw;
    if (this.neutral === null) this.neutral = Math.abs(raw) > 120 ? 180 : 0;
    // turning the phone clockwise (right) tilts "up" in screen coordinates to the left
    const rel = -wrap(raw - this.neutral);
    this.smooth = this.smooth === null ? rel : this.smooth + (rel - this.smooth) * 0.45;
    this.angle = this.smooth;
    const m = Math.max(0, Math.abs(this.smooth) - DEAD) / (FULL - DEAD);
    const v = Math.min(1, m);
    // soft in the middle, linear towards the lock
    this.steer = Math.sign(this.smooth) * (0.35 * v + 0.65 * v * v);
    if (this.state !== 'ok') {
      if (this.timer) clearTimeout(this.timer);
      this.set('ok');
    }
  };

  destroy() {
    window.removeEventListener('devicemotion', this.onMotion);
    if (this.timer) clearTimeout(this.timer);
  }
}

import { h } from './dom.js';
import {
  avatarEl,
  liveCanvasAvatar,
  outline,
  REACT_MS,
  type LiveEl,
  type Look,
  type Pose,
} from './pixel.js';
import { AVATAR_H, AVATAR_W, HEAD_Y, K, OX } from '../avatar/paint.js';
import { AvatarSprite } from '../avatar/sprite.js';
import type { HeadKind } from '../avatar/head.js';
import { bodyAt, isClip, project } from '/shared/avatar/rig.js';

/**
 * 🧑 A player's avatar from the waist up, showing how they feel. Made for turn-based games: the
 * player whose turn it is thinks (a question mark above their head), the others wait, and a lost
 * turn plays a short sad or angry moment. Where the bust goes is up to the game; it fits above a
 * player's row (see Schrabbelen).
 *
 *   const bust = new MoodBust(player, { mood: 'waiting', scale: 4 });
 *   box.append(bust.el);
 *   bust.set(isTurn ? 'turn' : 'waiting'); // on every state update: nothing happens if unchanged
 *   bust.flash('timeout');                 // for a moment, then back to the mood set()
 *
 * Preact: `<Bust p={player} mood={…} flash={…} flashKey={…} />` from /js/ui/components.js.
 *
 * Games that paint their own canvas use BustSprite (below): the same moods, drawn with
 * `draw(ctx, x, y)` every frame, turned towards the screen or sideways (`face('left')`), and cut
 * anywhere – HATCH_H shows the head and shoulders (a driver looking out of a tank, see tanks).
 *
 * The bust is the normal avatar (avatarEl) cut off above the hips, so it keeps everything an
 * avatar does: gear and selfies, live repaints when the player changes their look, emote
 * reactions (it acts out the emote, then returns to its mood), tears when sad, the robot head of
 * bots.
 */

/** What a turn-based game usually wants to show, as avatar poses. */
export const TURN_MOODS = {
  /** someone else's turn */
  waiting: 'idle',
  /** their turn: hand on the chin, a question mark above the head */
  turn: 'thinking',
  /** a good move (points, a word that counts) */
  scored: 'happy',
  /** lost something (a doubted word that fell, points taken away) */
  lost: 'sad',
  /** the turn ran out before they could finish */
  timeout: 'angry',
} as const satisfies Record<string, Pose>;
export type TurnMood = keyof typeof TURN_MOODS;
/** A turn mood or any avatar pose (proud, surprised, disappointed, laughing …). */
export type Mood = TurnMood | Pose;

export const moodPose = (m: Mood): Pose =>
  Object.hasOwn(TURN_MOODS, m) ? TURN_MOODS[m as TurnMood] : isClip(m) ? (m as Pose) : 'idle';

/** Height of the bust in avatar pixels (like AVATAR_W): down to just above the hips. */
export const BUST_H = HEAD_Y + 35;
export const BUST_W = AVATAR_W;
/** … down to the shoulders: the head and the collar, for someone looking out of a hatch. */
export const HATCH_H = HEAD_Y + 24;

/**
 * A scale for a bust about `vh` (0…1) of the window height tall – whole CSS pixels per avatar pixel,
 * so the pixels stay crisp (TV screens are laid out in vh, busts in pixels).
 */
export const bustScale = (vh: number) =>
  Math.max(1, Math.floor((window.innerHeight * vh) / BUST_H));

// little pixel signs above the head: w = white, r = red, Y = yellow
const MARKS: Partial<Record<Pose, { rows: string[]; color: string }>> = {
  thinking: {
    rows: ['.www.', 'ww.ww', '...ww', '..ww.', '..ww.', '.....', '..ww.'],
    color: '#ffffff',
  },
  surprised: { rows: ['ww', 'ww', 'ww', 'ww', '..', 'ww'], color: '#ffd23f' },
  angry: {
    rows: ['.w..w.', 'ww..ww', '......', '......', 'ww..ww', '.w..w.'],
    color: '#ff3355',
  },
};

/** The sign of a pose (or null), one canvas pixel per avatar pixel, outlined. */
function markCanvas(pose: Pose): HTMLCanvasElement | null {
  const mark = MARKS[pose];
  if (!mark) return null;
  const c = h(`canvas.px.bust-mark.bust-mark-${pose}`);
  c.width = mark.rows[0].length + 2;
  c.height = mark.rows.length + 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = mark.color;
  mark.rows.forEach((row, y) =>
    [...row].forEach((ch, x) => ch !== '.' && ctx.fillRect(x + 1, y + 1, 1, 1)),
  );
  outline(ctx, c.width, c.height);
  return c;
}

/**
 * Where a pose's sign goes, in avatar pixels of the avatar canvas (its top left corner): next to
 * the top of the head, on the right like in a comic. `hx`, `hy`: the head's centre in art pixels
 * of the body grid (as the view shows it).
 */
function markAt(c: HTMLCanvasElement, hx: number, hy: number): [number, number] {
  // the head is 20 avatar pixels: the sign is drawn in the same pixel size
  const right = Math.min((hx + 20) / 2 + OX, AVATAR_W - c.width + 2);
  return [right - 2, (hy - 20) / 2 + HEAD_Y - c.height + 2];
}

function markEl(pose: Pose, scale: number): HTMLCanvasElement | null {
  const c = markCanvas(pose);
  if (!c) return null;
  c.style.width = `${c.width * scale}px`;
  c.style.height = `${c.height * scale}px`;
  const [hx, hy] = bodyAt({ clip: pose, breathe: false }).head;
  const [x, y] = markAt(c, hx, hy);
  c.style.left = `${x * scale}px`;
  c.style.top = `${y * scale}px`;
  return c;
}

/**
 * The resting mood and the moods flashed over it for a moment – the part MoodBust and BustSprite
 * share. `show` gets the pose to show whenever that changes.
 */
class MoodClock {
  base: Pose;
  /** the pose of the running flash */
  flashing: Pose | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly show: (pose: Pose) => void;

  constructor(mood: Mood, show: (pose: Pose) => void) {
    this.base = moodPose(mood);
    this.show = show;
  }

  get pose(): Pose {
    return this.flashing ?? this.base;
  }

  set(mood: Mood) {
    this.base = moodPose(mood);
    if (!this.timer) this.show(this.base);
  }

  flash(mood: Mood, ms = REACT_MS) {
    if (this.timer) clearTimeout(this.timer);
    this.flashing = moodPose(mood);
    this.show(this.flashing);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flashing = null;
      this.show(this.base);
    }, ms);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.flashing = null;
  }
}

export interface BustOptions {
  /** the resting mood (default: waiting) */
  mood?: Mood;
  /** CSS pixels per avatar pixel (default 4): the bust is BUST_W × BUST_H times this */
  scale?: number;
  /** acts out emotes (default: on) */
  react?: boolean;
  /** extra resolution for photo heads */
  hd?: number;
  cls?: string;
}

export class MoodBust {
  readonly el: HTMLElement;
  private player: Look | null | undefined;
  private readonly opts: Required<Omit<BustOptions, 'mood' | 'cls'>>;
  private readonly moods: MoodClock;
  private shown: Pose | null = null;

  constructor(
    player: Look | null | undefined,
    { mood = 'waiting', scale = 4, react = true, hd = 1, cls = '' }: BustOptions = {},
  ) {
    this.player = player;
    this.opts = { scale, react, hd };
    this.el = h(`div.bust${cls ? `.${cls}` : ''}`, {
      style: {
        '--s': `${scale}px`,
        width: `${BUST_W * scale}px`,
        height: `${BUST_H * scale}px`,
      },
    });
    this.moods = new MoodClock(mood, (p) => this.show(p));
    this.show(this.moods.base);
  }

  /** The pose on screen now (a flash or the resting mood). */
  get mood(): Pose {
    return this.moods.pose;
  }

  /**
   * The resting mood. Cheap to call on every update: an unchanged mood does nothing, and while a
   * flash plays the new mood waits until it is over.
   */
  set(mood: Mood): this {
    this.moods.set(mood);
    return this;
  }

  /** Shows a mood for a moment (default REACT_MS), then the resting mood again. */
  flash(mood: Mood, ms = REACT_MS): this {
    this.moods.flash(mood, ms);
    return this;
  }

  /** Another player, or a new look of the same one. */
  setPlayer(player: Look | null | undefined) {
    this.player = player;
    const p = this.shown;
    this.shown = null;
    if (p) this.show(p);
  }

  /** Stops a running flash (when the bust leaves the screen for good). */
  destroy() {
    this.moods.stop();
  }

  private show(pose: Pose) {
    if (pose === this.shown) return;
    this.shown = pose;
    const { scale, react, hd } = this.opts;
    const av: LiveEl = avatarEl(this.player, { pose, scale, react, hd });
    // a look change (refreshPlayer) repaints the avatar; keep it for the next mood, too
    const repaint = av.ppSetPlayer;
    if (repaint)
      av.ppSetPlayer = (p) => {
        this.player = { ...this.player, ...p };
        repaint(p);
      };
    av.classList.add('bust-avatar');
    // cut the avatar itself at the waist, so a jump (happy) lifts the bust, not the legs into view
    const canvas = av.querySelector('canvas');
    if (canvas) canvas.style.clipPath = `inset(0 0 ${(AVATAR_H - BUST_H) * scale}px 0)`;
    this.el.className = this.el.className.replace(/\s*\bmood-\S+/g, '') + ` mood-${pose}`;
    this.el.replaceChildren(...[av, markEl(pose, scale)].filter((x) => !!x));
  }
}

/** Just the element of a MoodBust (for screens that never change the mood). */
export const bustEl = (player: Look | null | undefined, opts?: BustOptions) =>
  new MoodBust(player, opts).el;

// ------------------------------------------------------------------ on a game canvas

/** Which way a BustSprite looks: out of the screen, sideways (a profile) or away. */
export type Facing = 'front' | 'left' | 'right' | 'back';

export interface BustSpriteOptions {
  /** the resting mood (default: waiting) */
  mood?: Mood;
  /** the start facing (default: front) */
  facing?: Facing;
  /** avatar pixels from the top of the avatar canvas to the cut (default BUST_H; HATCH_H) */
  cut?: number;
  /** acts out emotes (default: on) */
  react?: boolean;
  /** draws the sign of a mood (the question mark of `turn` …) above the head (default: on) */
  marks?: boolean;
  /** idle breathing (default: on) */
  breathe?: boolean;
  head?: HeadKind;
}

/**
 * 🧑 A mood bust a game paints on its own canvas (a game loop) instead of a DOM element: the same
 * moods as MoodBust (`set`, `flash`), plus `face()` to turn it – out of the screen, to the left
 * or right (the side view: a profile) or away. Emote reactions and look changes reach it like
 * they reach avatar elements.
 *
 *   const bust = new BustSprite(player, { cut: HATCH_H });
 *   bust.face(driving ? (dx < 0 ? 'left' : 'right') : 'front');
 *   bust.draw(ctx, x, hatchY);   // every frame: bottom centre of the cut at (x, hatchY)
 *   bust.flash('surprised');     // hit!
 *   bust.destroy();              // when it leaves the screen
 *
 * draw() puts one art pixel on one canvas pixel (two per avatar pixel, like K), so the bust is
 * `width` × `height` canvas pixels: scale the canvas, not the bust, to keep it crisp.
 */
export class BustSprite {
  readonly sprite: AvatarSprite;
  readonly pid: string;
  /** canvas pixels (art pixels) of the drawn bust */
  readonly width: number;
  readonly height: number;
  private readonly moods: MoodClock;
  private readonly opts: { marks: boolean; breathe: boolean };
  private facing: Facing;
  private marks = new Map<Pose, HTMLCanvasElement | null>();
  private reacting = false;
  private readonly off: () => void;

  constructor(
    player: Look | null | undefined,
    {
      mood = 'waiting',
      facing = 'front',
      cut = BUST_H,
      react = true,
      marks = true,
      breathe = true,
      head = 'face',
    }: BustSpriteOptions = {},
  ) {
    this.sprite = new AvatarSprite(player, { k: K, head });
    this.pid = player?.id || '';
    this.width = AVATAR_W * K;
    this.height = Math.round(cut * K);
    this.opts = { marks, breathe };
    this.facing = facing;
    this.moods = new MoodClock(mood, () => this.paint());
    this.paint();
    this.off =
      player?.id && head !== 'mystery'
        ? liveCanvasAvatar({
            pid: player.id,
            react: react ? (pose) => this.react(pose) : undefined,
            setPlayer: (p) => this.setPlayer({ ...this.sprite.look, ...p }),
          })
        : () => {};
  }

  /** The pose on screen now (a flash or the resting mood). */
  get mood(): Pose {
    return this.moods.pose;
  }

  /** The resting mood – an unchanged mood does nothing, a flash plays on. */
  set(mood: Mood): this {
    this.moods.set(mood);
    return this;
  }

  /** Shows a mood for a moment (default REACT_MS), then the resting mood again. */
  flash(mood: Mood, ms = REACT_MS): this {
    this.reacting = false;
    this.moods.flash(mood, ms);
    return this;
  }

  /** Turns the bust: out of the screen, a profile to the left / right, or away. */
  face(facing: Facing): this {
    if (facing !== this.facing) {
      this.facing = facing;
      this.paint();
    }
    return this;
  }

  get facingNow(): Facing {
    return this.facing;
  }

  /** Another player, or a new look of the same one. */
  setPlayer(player: Look | null | undefined) {
    this.sprite.setLook(player);
    this.paint();
  }

  /**
   * Draws the bust with the bottom centre of its cut at (x, y) in canvas pixels of `ctx` (the
   * current transform applies – keep it at whole canvas pixels per art pixel).
   */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, t = performance.now() / 1000) {
    const sp = this.sprite;
    if (this.opts.breathe) sp.tick(t);
    const { width: w, height: h } = this;
    const left = Math.round(x - w / 2);
    const top = Math.round(y - h);
    if (sp.canvas.width && sp.canvas.height)
      ctx.drawImage(sp.canvas, 0, 0, w, Math.min(h, sp.canvas.height), left, top, w, h);
    if (!this.opts.marks) return;
    const pose = this.mood;
    if (!this.marks.has(pose)) this.marks.set(pose, markCanvas(pose));
    const mark = this.marks.get(pose);
    if (!mark || !sp.info) return;
    // where the head is in this view (a profile: the face looks the other way when mirrored)
    const { view, body } = sp.info;
    let [hx, hy] = project(view, body.head).p;
    // mirrored: the canvas is flipped (canvas x = art x + 2 OX, K = 2 canvas pixels per avatar pixel)
    if (sp.state.mirror) hx = AVATAR_W * K - hx - 4 * OX;
    let [mx, my] = markAt(mark, hx, hy);
    if (pose === 'thinking' && Math.floor(t / 0.8) % 2) my -= 2;
    if (pose === 'angry' && Math.floor(t / 0.25) % 2) mx -= 0.5;
    ctx.drawImage(
      mark,
      left + Math.round(mx * K),
      top + Math.round(my * K),
      mark.width * K,
      mark.height * K,
    );
  }

  /** Stops a running flash and the emote reactions (when the bust leaves the screen for good). */
  destroy() {
    this.moods.stop();
    this.off();
  }

  /** an emote: like the avatar elements, a reaction plays to its end before the next one */
  private react(pose: Pose): boolean {
    if (this.reacting) return false;
    this.moods.flash(pose, REACT_MS);
    this.reacting = true;
    setTimeout(() => (this.reacting = false), REACT_MS);
    return true;
  }

  private paint() {
    const f = this.facing;
    const pose = this.moods.pose;
    this.sprite.set({
      view: f === 'left' || f === 'right' ? 'side' : f,
      mirror: f === 'left',
      pose,
      breathe: this.opts.breathe && pose === 'idle',
      t: performance.now() / 1000,
    });
  }
}

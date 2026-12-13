import { h } from './dom.js';
import { avatarEl, outline, REACT_MS, type LiveEl, type Look, type Pose } from './pixel.js';
import { AVATAR_H, AVATAR_W, HEAD_Y, OX } from '../avatar/paint.js';
import { bodyAt, isClip } from '/shared/avatar/rig.js';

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

function markEl(pose: Pose, scale: number): HTMLCanvasElement | null {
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
  // the head is 20 avatar pixels: the sign is drawn in the same pixel size
  c.style.width = `${c.width * scale}px`;
  c.style.height = `${c.height * scale}px`;
  // next to the top of the head (where the pose puts it), on the right like in a comic
  const [hx, hy] = bodyAt({ clip: pose, breathe: false }).head;
  const right = Math.min((hx + 20) / 2 + OX, AVATAR_W - c.width + 2);
  c.style.left = `${(right - 2) * scale}px`;
  c.style.top = `${((hy - 20) / 2 + HEAD_Y - c.height + 2) * scale}px`;
  return c;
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
  private base: Pose;
  private shown: Pose | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    player: Look | null | undefined,
    { mood = 'waiting', scale = 4, react = true, hd = 1, cls = '' }: BustOptions = {},
  ) {
    this.player = player;
    this.opts = { scale, react, hd };
    this.base = moodPose(mood);
    this.el = h(`div.bust${cls ? `.${cls}` : ''}`, {
      style: {
        '--s': `${scale}px`,
        width: `${BUST_W * scale}px`,
        height: `${BUST_H * scale}px`,
      },
    });
    this.show(this.base);
  }

  /** The pose on screen now (a flash or the resting mood). */
  get mood(): Pose {
    return this.shown ?? this.base;
  }

  /**
   * The resting mood. Cheap to call on every update: an unchanged mood does nothing, and while a
   * flash plays the new mood waits until it is over.
   */
  set(mood: Mood): this {
    this.base = moodPose(mood);
    if (!this.timer) this.show(this.base);
    return this;
  }

  /** Shows a mood for a moment (default REACT_MS), then the resting mood again. */
  flash(mood: Mood, ms = REACT_MS): this {
    if (this.timer) clearTimeout(this.timer);
    this.show(moodPose(mood));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.show(this.base);
    }, ms);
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
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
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

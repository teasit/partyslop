/**
 * The host screen in a frame nobody sees (`data-hidden` on the frame, js/common/tvview.ts): the
 * owner's phone in a lobby without a TV runs it for the game's sound, a PC keeps it loaded behind a
 * game's own PC layout. Browsers draw such a frame like any other – a whole second game at 60 or
 * 120 frames per second, with its WebGL scene, next to the one the phone shows. So while it is
 * hidden:
 *
 * - its frames come REST_FPS times a second: the game goes on, and a sound that a frame starts is at
 *   most 1/REST_FPS s late;
 * - WebGL doesn't draw onto the (invisible) canvas. Textures the game prepares are still drawn:
 *   they are there when the picture is opened.
 *
 * Shown again the frame gets its size back, which makes every stage draw anew.
 */
export const REST_FPS = 20;

type Win = Pick<
  Window & typeof globalThis,
  'requestAnimationFrame' | 'cancelAnimationFrame' | 'clearTimeout' | 'performance' | 'reportError'
> & { setTimeout(fn: () => void, ms: number): number };

/**
 * Puts `win`'s animation frames behind a switch: resting they come from a timer. Returns what to
 * call when `resting()` changed.
 */
export function restFrames(win: Win, resting: () => boolean): () => void {
  const raf = win.requestAnimationFrame.bind(win);
  const caf = win.cancelAnimationFrame.bind(win);
  let ids = 0;
  let waiting = new Map<number, FrameRequestCallback>();
  /** the callbacks of the frame that runs (one can cancel another) */
  let running = new Map<number, FrameRequestCallback>();
  let timer: number | undefined;
  let frame = 0;

  const run = (now: number) => {
    timer = undefined;
    frame = 0;
    running = waiting;
    waiting = new Map();
    for (const cb of running.values()) {
      try {
        cb(now);
      } catch (e) {
        win.reportError(e);
      }
    }
  };
  const plan = () => {
    if (timer !== undefined || frame || !waiting.size) return;
    if (resting()) timer = win.setTimeout(() => run(win.performance.now()), 1000 / REST_FPS);
    else frame = raf(run);
  };
  win.requestAnimationFrame = (cb) => {
    waiting.set(++ids, cb);
    plan();
    return ids;
  };
  win.cancelAnimationFrame = (id) => {
    waiting.delete(id);
    running.delete(id);
  };
  return () => {
    win.clearTimeout(timer);
    if (frame) caf(frame);
    timer = undefined;
    frame = 0;
    plan();
  };
}

const DRAWS = [
  'drawArrays',
  'drawElements',
  'drawArraysInstanced',
  'drawElementsInstanced',
  'drawRangeElements',
  'clear',
  'blitFramebuffer',
];

/** WebGL contexts of this kind don't draw to their canvas while `resting()`, only to textures. */
export function restWebGL(proto: object | undefined, resting: () => boolean) {
  if (!proto) return;
  const gl = proto as Record<string, (this: object, ...a: unknown[]) => unknown>;
  const READ_FRAMEBUFFER = 0x8ca8;
  /** the contexts that draw into a texture right now */
  const offscreen = new WeakSet<object>();
  const bind = gl.bindFramebuffer;
  gl.bindFramebuffer = function (target, fb) {
    if (target !== READ_FRAMEBUFFER) {
      if (fb) offscreen.add(this);
      else offscreen.delete(this);
    }
    return bind.call(this, target, fb);
  };
  for (const name of DRAWS) {
    const draw = gl[name];
    if (typeof draw !== 'function') continue;
    gl[name] = function (...a) {
      if (!resting() || offscreen.has(this)) draw.apply(this, a);
    };
  }
}

/** Lets this page rest while `frame`, the one it is in, is hidden. */
export function restWhileHidden(frame: HTMLElement) {
  let hidden = false;
  const changed = restFrames(window, () => hidden);
  restWebGL(window.WebGL2RenderingContext?.prototype, () => hidden);
  restWebGL(window.WebGLRenderingContext?.prototype, () => hidden);
  const look = () => {
    hidden = frame.hasAttribute('data-hidden');
    changed();
  };
  look();
  new MutationObserver(look).observe(frame, { attributeFilter: ['data-hidden'] });
}

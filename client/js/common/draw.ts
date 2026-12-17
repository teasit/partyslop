import { h, clear } from './dom.js';
import {
  DRAW_W,
  DRAW_H,
  SIZES,
  PALETTE,
  PALETTE_PX,
  pushOp,
  paintOp,
  type DrawOp,
  type LineOp,
  type PaintOp,
} from '/shared/draw-core.js';
import type { emojiImg as EmojiImg } from './pixel.js';

export { DRAW_W, DRAW_H, PALETTE };

/** palette as pixel values (shared with the server) */
const RGBA = PALETTE_PX;

/**
 * A pixel canvas that renders drawing ops (see shared/draw-core.ts). Used for live views and replays.
 * `cls` sets the CSS class, the canvas is scaled with CSS (pixelated).
 */
export class DrawBoard {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  img: ImageData;
  /** the pixels (one 32-bit ABGR value each) */
  px: Uint32Array;
  /** the drawing so far */
  ops: PaintOp[] = [];
  dirty = false;

  constructor({ cls = 'draw-canvas' }: { cls?: string } = {}) {
    this.canvas = h(`canvas.${cls}`, { width: DRAW_W, height: DRAW_H }) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(DRAW_W, DRAW_H);
    this.px = new Uint32Array(this.img.data.buffer);
    this.reset();
  }

  reset() {
    this.px.fill(RGBA[0]);
    this.flush();
  }

  flush() {
    this.ctx.putImageData(this.img, 0, 0);
    this.dirty = false;
  }

  /** Schedules one repaint per frame. */
  paint() {
    if (this.dirty) return;
    this.dirty = true;
    requestAnimationFrame(() => this.flush());
  }

  /** Paints a line or fill op (shared with the server, see shared/draw-core.ts). */
  draw(op: DrawOp) {
    paintOp(this.px, op);
  }

  /** Applies one op (incl. undo/clear) and repaints. */
  apply(op: DrawOp) {
    if (op.t === 'u' || op.t === 'c') {
      pushOp(this.ops, op);
      this.replay(this.ops);
      return;
    }
    pushOp(this.ops, op);
    this.draw(op);
    this.paint();
  }

  /** Replaces the drawing with the given op list. */
  replay(ops: DrawOp[]) {
    this.ops = [];
    for (const op of ops) pushOp(this.ops, op);
    this.px.fill(RGBA[0]);
    for (const op of this.ops) this.draw(op);
    this.flush();
  }

  toDataURL() {
    return this.canvas.toDataURL('image/png');
  }
}

/**
 * Drawing pad for phones: board + palette, brush sizes, fill bucket, undo, redo and clear.
 * Every change is reported with onOp(op); strokes are streamed in chunks every ~60 ms.
 * Keys (a PC): Ctrl+Z undoes, Ctrl+Y and Ctrl+Shift+Z redo (Cmd on a Mac) – not in a text field,
 * not while the pad is disabled or off the page, not in the middle of a stroke.
 * Redo needs no op of its own: undo keeps the ops of the group it takes away, redo sends them
 * again under a new group number.
 */
export interface DrawPadOptions {
  onOp?: (op: DrawOp) => void;
  t?: (key: string) => string;
  emojiImg?: typeof EmojiImg | null;
  vibrate?: (ms: number) => void;
}

export interface DrawPad {
  el: HTMLElement;
  board: DrawBoard;
  ops(): PaintOp[];
  setEnabled(on: boolean): void;
  replay(ops: DrawOp[]): void;
  destroy(): void;
}

export function drawPad({
  onOp = () => {},
  t = (k) => k,
  emojiImg = null,
  vibrate = () => {},
}: DrawPadOptions = {}): DrawPad {
  const board = new DrawBoard();
  const cv = board.canvas;
  let color = 1;
  let size = 2;
  let tool: 'pen' | 'fill' = 'pen';
  let group = 0;
  let enabled = true;
  /** the stroke being drawn: its points and how many of them were sent already */
  let stroke: { g: number; pts: number[]; sent: number } | null = null;
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  /** the groups undo took away, newest last: their ops, for redo */
  let redoStack: PaintOp[][] = [];

  const emit = (op: DrawOp) => {
    board.apply(op);
    onOp(op);
    if (op.t !== 'l') updateButtons();
  };

  function undo() {
    if (!enabled || stroke || !board.ops.length) return;
    const g = board.ops[board.ops.length - 1].g;
    let i = board.ops.length;
    while (i > 0 && board.ops[i - 1].g === g) i--;
    redoStack.push(board.ops.slice(i));
    vibrate(8);
    emit({ t: 'u' });
  }
  function redo() {
    if (!enabled || stroke || !redoStack.length) return;
    const ops = redoStack.pop()!;
    group++;
    vibrate(8);
    for (const op of ops) emit({ ...op, g: group });
    updateButtons();
  }
  /** something new was drawn (or the drawing replaced): nothing to redo any more */
  function forgetRedo() {
    if (!redoStack.length) return;
    redoStack = [];
    updateButtons();
  }

  const onKey = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const isUndo = key === 'z' && !e.shiftKey;
    const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
    if (!isUndo && !isRedo) return;
    const target = e.target as HTMLElement | null;
    const typing =
      !!target &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName ?? ''));
    if (typing || !enabled || !el.isConnected) return;
    e.preventDefault();
    if (isUndo) undo();
    else redo();
  };
  window.addEventListener('keydown', onKey);

  const pos = (e: PointerEvent): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [
      Math.floor(((e.clientX - r.left) / r.width) * DRAW_W),
      Math.floor(((e.clientY - r.top) / r.height) * DRAW_H),
    ];
  };

  function flushStroke(final = false) {
    if (!stroke) return;
    const { pts } = stroke;
    // each chunk repeats the last point of the previous one so the line stays connected
    const from = Math.max(0, stroke.sent - 2);
    if (pts.length - from >= 2 && (pts.length > stroke.sent || final)) {
      const p = pts.slice(from);
      if (p.length >= 2 && (stroke.sent === 0 || p.length > 2)) {
        const op: LineOp = { t: 'l', c: color, s: size, g: stroke.g, p };
        pushLocal(op);
        onOp(op);
      }
      stroke.sent = pts.length;
    }
  }
  const pushLocal = (op: DrawOp) => board.apply(op);

  cv.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    group++;
    forgetRedo();
    if (tool === 'fill') {
      if (x >= 0 && y >= 0 && x < DRAW_W && y < DRAW_H) {
        vibrate(8);
        emit({ t: 'f', c: color, x, y, g: group });
      }
      return;
    }
    stroke = { g: group, pts: [x, y], sent: 0 };
    flushStroke();
    flushTimer = setInterval(() => flushStroke(), 60);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!stroke) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      const [x, y] = pos(ev);
      const n = stroke.pts.length;
      if (stroke.pts[n - 2] === x && stroke.pts[n - 1] === y) continue;
      stroke.pts.push(x, y);
    }
    // keep chunks small
    if (stroke.pts.length - stroke.sent > 300) flushStroke();
  });
  const end = () => {
    if (!stroke) return;
    clearInterval(flushTimer);
    flushStroke(true);
    stroke = null;
    updateButtons();
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);

  // ------------------------------------------------------------ tools
  const palette = h('div.draw-palette');
  const sizes = h('div.draw-row');
  const tools = h('div.draw-row');
  const icon = (e: string, fallback: string) => (emojiImg ? emojiImg(e, 20) : fallback);
  // undo and redo: only an icon (redo the mirrored arrow), the word in aria-label and title
  const undoBtn = h(
    'button.btn.ghost.small.draw-undo',
    { 'aria-label': t('drawing.undo'), title: t('drawing.undo'), onclick: undo },
    icon('↩️', '↶'),
  ) as HTMLButtonElement;
  const redoBtn = h(
    'button.btn.ghost.small.draw-redo',
    { 'aria-label': t('drawing.redo'), title: t('drawing.redo'), onclick: redo },
    icon('↩️', '↷'),
  ) as HTMLButtonElement;
  function updateButtons() {
    undoBtn.disabled = !board.ops.length;
    redoBtn.disabled = !redoStack.length;
  }
  function drawTools() {
    clear(palette);
    PALETTE.forEach((c, i) =>
      palette.append(
        h(`button.draw-swatch${i === color ? '.on' : ''}`, {
          style: { background: c },
          'aria-label': c,
          onclick: () => {
            color = i;
            vibrate(5);
            drawTools();
          },
        }),
      ),
    );
    clear(sizes);
    for (const s of SIZES) {
      sizes.append(
        h(
          `button.btn.ghost.small${s === size && tool === 'pen' ? '.on' : ''}`,
          {
            onclick: () => {
              size = s;
              tool = 'pen';
              drawTools();
            },
          },
          h('span.draw-size', {
            style: {
              width: `${s * 2 + 2}px`,
              height: `${s * 2 + 2}px`,
              color: PALETTE[color] === '#ffffff' ? '#ddd' : PALETTE[color],
            },
          }),
        ),
      );
    }
    sizes.append(
      h(
        `button.btn.ghost.small${tool === 'fill' ? '.on' : ''}`,
        {
          onclick: () => {
            tool = 'fill';
            drawTools();
          },
        },
        icon('🪣', '▣'),
      ),
    );
    clear(tools).append(
      undoBtn,
      redoBtn,
      h(
        'button.btn.red.small',
        {
          onclick: () => {
            if (enabled && board.ops.length) {
              vibrate(20);
              redoStack = [];
              emit({ t: 'c' });
            }
          },
        },
        icon('🗑️', '✕'),
        t('drawing.clear'),
      ),
    );
  }
  drawTools();
  updateButtons();

  const el = h('div.draw-pad', cv, h('div.draw-tools', palette, sizes, tools));
  return {
    el,
    board,
    ops: () => board.ops,
    setEnabled(on: boolean) {
      enabled = on;
      if (!on) end();
      el.classList.toggle('disabled', !on);
    },
    replay: (ops: DrawOp[]) => {
      board.replay(ops);
      redoStack = [];
      updateButtons();
    },
    destroy: () => {
      clearInterval(flushTimer);
      window.removeEventListener('keydown', onKey);
    },
  };
}

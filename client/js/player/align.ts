import { closeOnBack } from '../common/back.js';
import { h, clear } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { avatarEl, type Look } from '../common/pixel.js';
import { useCss } from '../common/ui.js';
import { faceFitOf, type FaceFit, type FitFace, type FitPoint } from '/shared/items.js';

/** the head's grid (art pixels), and what the stage shows around it */
const HEAD = 40;
const MARGIN = 2;
const EYE = '#3ee0d0';
const MOUTH = '#ff4f9a';
const INK = '#0d0820';
/** the loupe above the finger: its radius (CSS pixels) and how much it magnifies */
const LOUPE = 58;
const ZOOM = 2.4;

/** Where the marks start: about right on most selfies. */
const START: Record<'front' | 'side', FitPoint[]> = {
  front: [
    [14.5, 18],
    [25.5, 18],
    [20, 28],
  ],
  side: [
    [31, 18],
    [33, 28],
  ],
};

export interface AlignOptions {
  /** the cut-out selfie */
  picture: Blob;
  face: FitFace;
  /** the player, for the preview (wearing their things) */
  look: Look;
  start?: FaceFit | null;
}

/**
 * The second step of the selfie editor: crosses to drag onto the eyes and the mouth, with a loupe
 * above the finger and the avatar next to it. Resolves with where they are, or null when skipped.
 */
export async function alignEditor({
  picture,
  face,
  look,
  start,
}: AlignOptions): Promise<FaceFit | null> {
  useCss('/css/sticker.css');
  const url = URL.createObjectURL(picture);
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => null);

  const view = face === 'side' ? 'side' : 'front';
  /** the eyes, then the mouth */
  const marks: FitPoint[] = structuredClone(start ? [...start.eyes, start.mouth] : START[view]);
  const mouth = marks.length - 1;
  /** null while the marks make no face (an eye above the other) */
  const fitNow = (): FaceFit | null => {
    const eyes = marks.slice(0, mouth).sort((a, b) => a[0] - b[0]);
    return faceFitOf({ eyes, mouth: marks[mouth] }, face);
  };

  let drag: number | null = null;
  /** CSS pixels of the stage's side */
  let size = 0;
  const cv = h('canvas.sticker-canvas.align-canvas');
  const stage = h('div.sticker-stage', cv);
  const preview = h('div.align-preview');
  const done = h('button.btn.green', { onclick: () => finish(fitNow()) }, t('player.align.done'));

  const unit = () => size / (HEAD + 2 * MARGIN);
  const px = (v: number) => (v + MARGIN) * unit();

  function cross(g: CanvasRenderingContext2D, x: number, y: number, color: string) {
    for (const [c, w] of [
      [INK, 6],
      [color, 3],
    ] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, y, 12, 0, Math.PI * 2);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        g.moveTo(x + dx * 8, y + dy * 8);
        g.lineTo(x + dx * 18, y + dy * 18);
      }
      g.stroke();
    }
  }

  function paintStage() {
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingQuality = 'high';
    const u = unit();
    g.drawImage(img, px(0), px(0), HEAD * u, HEAD * u);
    const color = (i: number) => (i === mouth ? MOUTH : EYE);
    marks.forEach(([x, y], i) => cross(g, px(x), px(y), color(i)));
    if (drag === null) return;
    // the finger covers what it points at: show it above (or below, at the top edge)
    const [mx, my] = marks[drag];
    const lx = Math.max(LOUPE + 3, Math.min(size - LOUPE - 3, px(mx)));
    const above = px(my) - LOUPE - 45;
    const ly = above >= LOUPE + 3 ? above : px(my) + LOUPE + 45;
    g.save();
    g.beginPath();
    g.arc(lx, ly, LOUPE, 0, Math.PI * 2);
    g.fillStyle = '#2a2440';
    g.fill();
    g.clip();
    const z = u * ZOOM;
    g.drawImage(img, lx - mx * z, ly - my * z, HEAD * z, HEAD * z);
    g.restore();
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(lx, ly, LOUPE, 0, Math.PI * 2);
    g.stroke();
    cross(g, lx, ly, color(drag));
  }

  function paint() {
    paintStage();
    const fit = fitNow();
    done.disabled = !fit;
    if (!fit && preview.firstChild) return;
    const selfie: Look = {
      ...look,
      faces: {},
      ...(face === 'side' ? { views: { side: url } } : { avatar: url }),
      fits: fit ? { [face === 'side' ? 'side' : 'idle']: fit } : {},
    };
    clear(preview).append(avatarEl(selfie, { view, scale: 5, idle: false, react: false }));
  }

  const pointAt = (e: PointerEvent): FitPoint => {
    const box = cv.getBoundingClientRect();
    const on = (v: number) =>
      Math.max(0, Math.min(HEAD, Math.round((v / unit() - MARGIN) * 4) / 4));
    return [on(e.clientX - box.left), on(e.clientY - box.top)];
  };
  /** where the finger is off the mark it grabbed: the mark doesn't jump under it */
  let grab: FitPoint = [0, 0];
  const move = (e: PointerEvent) => {
    if (drag === null) return;
    const p = pointAt(e);
    const to = (v: number) => Math.max(0, Math.min(HEAD, v));
    marks[drag] = [to(p[0] - grab[0]), to(p[1] - grab[1])];
    paint();
  };
  cv.addEventListener('pointerdown', (e) => {
    if (drag !== null) return;
    cv.setPointerCapture(e.pointerId);
    const p = pointAt(e);
    const dist = (m: FitPoint) => Math.hypot(m[0] - p[0], m[1] - p[1]);
    drag = marks.reduce((best, m, i) => (dist(m) < dist(marks[best]) ? i : best), 0);
    // grabbed near the mark: keep the distance; a tap elsewhere puts the nearest one there
    const m = marks[drag];
    grab = dist(m) < 4 ? [p[0] - m[0], p[1] - m[1]] : [0, 0];
    move(e);
  });
  cv.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel'] as const)
    cv.addEventListener(type, () => {
      drag = null;
      paint();
    });

  const line = (color: string, key: string) =>
    h('div', h('i.align-key', { style: { background: color } }), t(`player.align.${key}`));
  const overlay = h(
    'div.sticker.align',
    { tabindex: '-1' },
    h('div.sticker-top', h('h3', t('player.align.title')), h('span.muted', t('player.align.step'))),
    h(
      'div.sticker-body',
      stage,
      h(
        'div.sticker-side.align-side',
        preview,
        h(
          'div.align-hints',
          line(EYE, view === 'side' ? 'eye' : 'eyes'),
          line(MOUTH, 'mouth'),
          h('div.muted', t('player.align.hint')),
        ),
      ),
    ),
    h(
      'div.row.sticker-actions',
      h('button.btn.ghost', { onclick: () => finish(null) }, t('player.align.skip')),
      h('div.grow'),
      done,
    ),
  );
  document.body.append(overlay);
  closeOnBack(overlay, () => finish(null));
  overlay.focus();

  const layout = () => {
    const box = stage.getBoundingClientRect();
    size = Math.max(160, Math.floor(Math.min(box.width, box.height)) - 6);
    cv.style.width = cv.style.height = `${size}px`;
    paintStage();
  };
  // right away (the observer only calls after the first frame): a quick finger hits the marks
  layout();
  const resize = new ResizeObserver(layout);
  resize.observe(stage);
  paint();

  let finish!: (fit: FaceFit | null) => void;
  return new Promise((resolve) => {
    finish = (fit) => {
      resize.disconnect();
      overlay.remove();
      URL.revokeObjectURL(url);
      resolve(fit);
    };
  });
}

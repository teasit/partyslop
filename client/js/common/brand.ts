import { TV_FPS, tvFavicon, tvFrame, tvRects } from '/shared/tvbuddy.js';
import { t } from './i18n.js';

const SVG = 'http://www.w3.org/2000/svg';

function tvSvg(n: number, label: string | null): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', `0 0 ${n} ${n}`);
  el.setAttribute('shape-rendering', 'crispEdges');
  if (label) {
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', label);
  } else el.setAttribute('aria-hidden', 'true');
  el.classList.add('tv-buddy');
  return el;
}

/**
 * The animated TV buddy (the app's logo) as an SVG that scales to any size. Draws a frame of
 * shared/tvbuddy.ts at TV_FPS; with reduced motion it stays on the first frame.
 */
export function tvBuddy(label: string | null = null): { el: SVGSVGElement; destroy: () => void } {
  const el = tvSvg(32, label);
  let t = 0;
  let shown = '';
  const draw = () => {
    const rects = tvRects(tvFrame(t++));
    // it stands still for most of the time: nothing to lay out and paint then
    if (rects !== shown) el.innerHTML = shown = rects;
  };
  draw();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = still ? 0 : setInterval(draw, 1000 / TV_FPS);
  return { el, destroy: () => clearInterval(timer) };
}

/** The TV buddy standing still (the favicon) – on its own, e.g. as the logo in the phone's header. */
export function tvIcon(label: string | null = null): SVGSVGElement {
  const el = tvSvg(16, label);
  el.innerHTML = tvRects(tvFavicon());
  return el;
}

/**
 * The PARTY📺SLOP wordmark: both words without a space, the TV between them. `cls` adds classes
 * ('logo', 'big-logo' …). Static TV (the favicon) unless an animated one is passed in.
 */
export function wordmark(cls: string, tv?: SVGSVGElement): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `${cls} wordmark`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', t('app.name'));
  const icon = tv ?? tvIcon();
  icon.setAttribute('aria-hidden', 'true');
  icon.removeAttribute('role');
  icon.removeAttribute('aria-label');
  const word = (s: string) => {
    const w = document.createElement('span');
    w.setAttribute('aria-hidden', 'true');
    w.textContent = s;
    return w;
  };
  el.append(word('PARTY'), icon, word('SLOP'));
  return el;
}

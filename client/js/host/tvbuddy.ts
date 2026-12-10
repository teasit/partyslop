import { TV_FPS, tvFrame, tvRects } from '/shared/tvbuddy.js';

/**
 * The animated TV buddy (the app's logo) as an SVG that scales to any size. Draws a frame of
 * shared/tvbuddy.ts at TV_FPS; with reduced motion it stays on the first frame.
 */
export function tvBuddy(label: string): { el: SVGSVGElement; destroy: () => void } {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 32 32');
  el.setAttribute('shape-rendering', 'crispEdges');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.classList.add('tv-buddy');
  let t = 0;
  const draw = () => { el.innerHTML = tvRects(tvFrame(t++)); };
  draw();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = still ? 0 : setInterval(draw, 1000 / TV_FPS);
  return { el, destroy: () => clearInterval(timer) };
}

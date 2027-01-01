/**
 * The round shape of a pad control (<pp-button>, <pp-joystick>, <pp-look>). Every control is drawn
 * in pixels of the same size, `--pad-px` (pixel.css), whatever its own size: a bigger button has
 * more pixels, not bigger ones.
 */
import { discPaths } from '/shared/pixel-shape.js';

const paths = new Map<number, ReturnType<typeof discPaths>>();

/**
 * Makes `el` a disc about `size` CSS pixels wide: a whole number of pixels of `host`. Everything in it
 * can then clip to --pad-disc, or to its two parts: --pad-ring (the outline) and --pad-face. Paint a
 * solid one as a disc in the outline's colour with the face on top, so that no line of the face's
 * colour shows around the outline where the edge falls between two pixels of the screen.
 */
export function drawDisc(host: HTMLElement, el: HTMLElement, size: number): void {
  const px = parseFloat(getComputedStyle(host).getPropertyValue('--pad-px')) || 3;
  const n = Math.max(5, Math.round(size / px));
  let p = paths.get(n);
  if (!p) paths.set(n, (p = discPaths(n)));
  el.style.width = el.style.height = `${n * px}px`;
  el.style.setProperty('--pad-disc', p.disc);
  el.style.setProperty('--pad-ring', p.ring);
  el.style.setProperty('--pad-face', p.face);
}

/**
 * The join QR code on the host screen, with the TV buddy (the favicon) in its middle.
 *
 * Error correction level H restores up to 30% of a code, so the modules under the TV can simply
 * stay white: a 9×9 square, at most 7.4% of the modules (version 4) and less in bigger codes. The
 * square sits on the module grid and every art pixel of the TV is half a module, so both stay sharp.
 */
import QRCode from 'qrcode';
import { tvFavicon, tvRects } from '../shared/tvbuddy.ts';

const DARK = '#140c1c';
const LIGHT = '#ffffff';
/** Art pixels per module: the 16×16 TV covers 8×8 modules. */
const PX = 2;
/** Quiet zone in modules (the page draws more white around the image). */
const MARGIN = 1;
/** Smaller codes would lose too much to the TV (version 4: 33×33 modules). */
const MIN_VERSION = 4;
const TV = tvFavicon();
/** The cleared square in modules: the TV plus half a module of white around it. Odd like every QR size, so it centres exactly. */
const HOLE = TV.n / PX + 1;

/** `text` as an SVG QR code with the TV in the middle. Throws for empty or too long text. */
export function qrSvg(text: string): string {
  let qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  if (qr.version < MIN_VERSION)
    qr = QRCode.create(text, { errorCorrectionLevel: 'H', version: MIN_VERSION });
  const { size: n, data } = qr.modules;
  const lo = (n - HOLE) / 2;
  const hi = lo + HOLE;
  const dark = (x: number, y: number) =>
    !!data[y * n + x] && !(x >= lo && x < hi && y >= lo && y < hi);
  // one horizontal stroke per run of dark modules
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; ) {
      if (!dark(x, y)) {
        x++;
        continue;
      }
      let e = x + 1;
      while (e < n && dark(e, y)) e++;
      d += `M${(x + MARGIN) * PX} ${(y + MARGIN) * PX + PX / 2}h${(e - x) * PX}`;
      x = e;
    }
  }
  const size = (n + 2 * MARGIN) * PX;
  const at = (lo + MARGIN) * PX + (HOLE * PX - TV.n) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="${LIGHT}"/>` +
    `<path stroke="${DARK}" stroke-width="${PX}" d="${d}"/>` +
    `${tvRects(TV, at, at)}</svg>\n`
  );
}

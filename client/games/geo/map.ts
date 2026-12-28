import { PinMap, type PinMapOptions, type PinMapView } from '/js/common/pinmap.js';
import type { MapDetail, MapInfo, XY } from '/shared/games/geo.js';

/** The shapes of the last map: the same one round after round, a few hundred KB each. */
let last: { url: string; shapes: Promise<Shapes> } | null = null;

const path = <T extends { d: string }>(s: T) => ({ ...s, path: new Path2D(s.d) });
type Shapes = Awaited<ReturnType<typeof fetchShapes>>;
async function fetchShapes(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const d: MapDetail = await res.json();
  const graticule = new Path2D(d.graticule);
  return {
    ...d,
    graticule,
    land: d.land.map(path),
    lakes: d.lakes.map(path),
    rivers: d.rivers.map(path),
  };
}
function loadShapes(url: string): Promise<Shapes> {
  if (last?.url === url) return last.shapes;
  const shapes = fetchShapes(url);
  last = { url, shapes };
  shapes.catch(() => {
    if (last?.shapes === shapes) last = null; // the next map tries again
  });
  return shapes;
}

/** Draws the part of the map in view: thin borders at every zoom, more rivers when closer. */
function drawShapes(c: CanvasRenderingContext2D, m: Shapes, v: PinMapView) {
  const k = v.full / m.width;
  c.translate(v.x, v.y);
  c.scale(k, k);
  // the shapes go on a bit beyond the map
  c.beginPath();
  c.rect(0, 0, m.width, m.height);
  c.clip();
  c.fillStyle = m.sea;
  c.fillRect(0, 0, m.width, m.height);
  c.strokeStyle = m.grid;
  c.lineWidth = 1 / k;
  c.stroke(m.graticule);
  c.lineJoin = c.lineCap = 'round';
  const [x0, y0] = [-v.x / k, -v.y / k];
  const [x1, y1] = [x0 + v.width / k, y0 + v.height / k];
  const seen = ({ box: b }: { box: MapDetail['land'][number]['box'] }) =>
    b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0;
  const land = m.land.filter(seen);
  for (const s of land) {
    c.fillStyle = s.fill;
    c.fill(s.path, 'evenodd');
  }
  c.strokeStyle = m.border;
  c.lineWidth = 1.5 / k;
  for (const s of land) c.stroke(s.path);
  c.fillStyle = c.strokeStyle = m.water;
  for (const s of m.lakes) if (s.zoom <= v.scale && seen(s)) c.fill(s.path, 'evenodd');
  for (const s of m.rivers) {
    if (s.zoom > v.scale || !seen(s)) continue;
    c.lineWidth = (s.zoom > 1 ? 1.2 : 2) / k;
    c.stroke(s.path);
  }
}

/**
 * The map of "Kartenraten": a PinMap with lines from the guesses to the target. Zoomed in, it draws
 * the outlines themselves (`MapInfo.detail`); until they are there, or without them, the picture.
 */
export class GeoMap extends PinMap {
  constructor(map: MapInfo, o: Pick<PinMapOptions, 'interactive' | 'onPin'> = {}) {
    let shapes: Shapes | null = null;
    const url = o.interactive ? map.detail : null;
    super({
      url: map.url,
      width: 1000 * map.aspect,
      height: 1000,
      cls: 'geo-map',
      ...(url && { detail: (c, v) => shapes && drawShapes(c, shapes, v) }),
      ...o,
    });
    if (url)
      loadShapes(url).then(
        (s) => {
          shapes = s;
          this.redraw();
        },
        () => {}, // the picture stays
      );
  }

  line(a: XY, b: XY, color = '#fff') {
    const { width, height } = this.over.viewBox.baseVal;
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    const at = { x1: a[0] * width, y1: a[1] * height, x2: b[0] * width, y2: b[1] * height };
    for (const [k, v] of Object.entries({ ...at, stroke: color, class: 'geo-line' }))
      l.setAttribute(k, String(v));
    this.over.append(l);
  }
}

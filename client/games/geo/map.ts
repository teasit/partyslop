import { PinMap, type PinMapOptions } from '/js/common/pinmap.js';
import type { MapInfo, XY } from '/shared/games/geo.js';

/** The map of "Kartenraten": a PinMap with lines from the guesses to the target. */
export class GeoMap extends PinMap {
  constructor(map: MapInfo, o: Pick<PinMapOptions, 'interactive' | 'onPin'> = {}) {
    super({ url: map.url, width: 1000 * map.aspect, height: 1000, cls: 'geo-map', ...o });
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

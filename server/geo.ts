import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);

export interface Region {
  lon: [number, number];
  lat: [number, number];
  /** pixel width of the map image */
  width: number;
  /** rivers and lakes up to this rank (Natural Earth: 0 = Amazon … 12 = a brook) on the whole map */
  waterRank: number;
  /** distance that halves the points */
  scoreKm: number;
  /** regional maps: this country is drawn brighter */
  focus?: string;
}
import type { MapDetail, MapInfo, RegionId } from '../shared/games/geo.ts';

export type { MapInfo, RegionId };

export interface Projection {
  aspect: number;
  width: number;
  height: number;
  toXY(lon: number, lat: number): [number, number];
  toLonLat(x: number, y: number): [number, number];
}

/** The part of a TopoJSON topology (world-atlas) we read. */
interface Topology {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: {
    countries: {
      geometries: {
        type: string;
        arcs: number[][] | number[][][];
        properties?: { name?: string };
      }[];
    };
  };
}
type LonLat = [number, number];

/**
 * Pixel maps for "Kartenraten". Country borders come from Natural Earth via the world-atlas
 * package (TopoJSON), rivers and lakes from geo-water.json (scripts/geo-water.ts). A region is a
 * lon/lat box drawn in a simple equirectangular projection (x scaled by cos(latitude) so the map is
 * not squashed). Of every map there are two files, made once and cached in <dataDir>/cache/maps:
 * a small PNG (pixel look) of the whole map, and its shapes in full detail (`MapDetail`), from
 * which a phone draws the part it has zoomed into. Both come from the same outlines, so nothing
 * moves when the one replaces the other.
 */
export const REGIONS: Record<RegionId, Region> = {
  world: { lon: [-180, 180], lat: [-58, 78], width: 720, waterRank: 3, scoreKm: 1500 },
  europe: { lon: [-25, 42], lat: [34, 72], width: 480, waterRank: 6, scoreKm: 350 },
  de: {
    lon: [5.5, 15.5],
    lat: [47.1, 55.2],
    width: 300,
    waterRank: 10,
    scoreKm: 60,
    focus: 'Germany',
  },
};

const COLORS: Record<string, string> = {
  sea: '#24306e',
  grid: '#2c3a80',
  land: '#3f9142',
  border: '#25602a',
  focus: '#5cb84a',
  dim: '#356f3a',
  water: '#4f8fe0',
};

/** Projection of a region: lon/lat → 0..1 coordinates on the map image and back. */
export function projection(region: RegionId | Region): Projection {
  const r = typeof region === 'string' ? REGIONS[region] : region;
  const [lon0, lon1] = r.lon;
  const [lat0, lat1] = r.lat;
  const k = Math.cos((((lat0 + lat1) / 2) * Math.PI) / 180);
  const w = (lon1 - lon0) * k;
  const hgt = lat1 - lat0;
  return {
    aspect: w / hgt,
    width: r.width,
    height: Math.round(r.width / (w / hgt)),
    toXY: (lon, lat) => [((lon - lon0) * k) / w, (lat1 - lat) / hgt],
    toLonLat: (x, y) => [lon0 + (x * w) / k, lat1 - y * hgt],
  };
}

/** Great circle distance in km. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 0–1000 points, halving every `scoreKm` (GeoGuessr-like falloff); within 1 % of it counts as a bullseye. */
export function geoPoints(km: number, scoreKm: number): number {
  if (km <= scoreKm * 0.01) return 1000;
  return Math.round(1000 * 0.5 ** (km / scoreKm));
}

// ------------------------------------------------------------------ topojson

/** Decodes all arcs of a topology into absolute lon/lat coordinates. */
function decodeArcs(t: Topology): LonLat[][] {
  const [sx, sy] = t.transform.scale;
  const [tx, ty] = t.transform.translate;
  return t.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]): LonLat => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });
}

function ring(arcs: LonLat[][], idx: number[]): LonLat[] {
  const out: LonLat[] = [];
  for (const i of idx) {
    const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i];
    out.push(...(out.length ? a.slice(1) : a));
  }
  return out;
}

let countryCache: WeakRef<{ name: string; rings: LonLat[][] }[]> | null = null;
/** Country polygons (1:10m): [{ name, rings: [[[lon, lat], …], …] }] */
export function countries(): { name: string; rings: LonLat[][] }[] {
  const cached = countryCache?.deref();
  if (cached) return cached;
  // not require(): the parsed file (some 50 MB) would stay in memory for good
  const file = require.resolve('world-atlas/countries-10m.json');
  const t: Topology = JSON.parse(fs.readFileSync(file, 'utf8'));
  const arcs = decodeArcs(t);
  const out = t.objects.countries.geometries.map((g) => {
    const polys = (
      g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : []
    ) as number[][][];
    return { name: g.properties?.name || '', rings: polys.flat().map((r) => ring(arcs, r)) };
  });
  countryCache = new WeakRef(out);
  return out;
}

/** geo-water.json: [rank, line, line, …], the lines in 1/1000 degree, delta coded. */
type WaterShape = [number, ...number[][]];
let water: { rivers: WaterShape[]; lakes: WaterShape[] } | null = null;
function loadWater() {
  water ??= JSON.parse(fs.readFileSync(new URL('./geo-water.json', import.meta.url), 'utf8'));
  return water!;
}
function decodeWater(line: number[]): LonLat[] {
  const out: LonLat[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < line.length; i += 2) {
    x += line[i];
    y += line[i + 1];
    out.push([x / 1000, y / 1000]);
  }
  return out;
}

// ------------------------------------------------------------------ shapes of a map

type Point = [number, number];
type Box = [x0: number, y0: number, x1: number, y1: number];

/** A ring over the date line (Russia, Fiji) in its parts, each on one side of the map. */
function splitAtDateLine(rg: LonLat[]): LonLat[][] {
  const parts: LonLat[][] = [[]];
  rg.forEach((p, i) => {
    if (i && Math.abs(p[0] - rg[i - 1][0]) > 180) parts.push([]);
    parts.at(-1)!.push(p);
  });
  // the ring began in the middle of a part
  if (parts.length > 1 && Math.abs(rg[0][0] - rg.at(-1)![0]) < 180)
    parts[0] = [...parts.pop()!, ...parts[0]];
  return parts;
}

/** Cuts a polygon down to a box (Sutherland–Hodgman): Russia doesn't go to every phone whole. */
export function clipRing(rg: Point[], box: Box): Point[] {
  let pts = rg;
  for (const [axis, at, sign] of [
    [0, box[0], 1],
    [0, box[2], -1],
    [1, box[1], 1],
    [1, box[3], -1],
  ] as const) {
    const inside = (p: Point) => (p[axis] - at) * sign >= 0;
    const out: Point[] = [];
    pts.forEach((p, i) => {
      const q = pts.at(i - 1)!;
      if (inside(p) !== inside(q)) {
        const f = (at - q[axis]) / (p[axis] - q[axis]);
        const cut: Point = [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f];
        cut[axis] = at;
        out.push(cut);
      }
      if (inside(p)) out.push(p);
    });
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}

/** The pieces of a line that touch a box. */
function clipLine(line: Point[], [x0, y0, x1, y1]: Box): Point[][] {
  const inside = ([x, y]: Point) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const out: Point[][] = [];
  let open = false;
  for (let i = 1; i < line.length; i++) {
    const touches = inside(line[i - 1]) || inside(line[i]);
    if (touches && !open) out.push([line[i - 1]]);
    if (touches) out.at(-1)!.push(line[i]);
    open = touches;
  }
  return out;
}

/** SVG path data of a line on whole units, without points that change nothing. */
function pathData(pts: Point[], close: boolean): string {
  const p: Point[] = [];
  for (const [fx, fy] of pts) {
    const [x, y] = [Math.round(fx), Math.round(fy)];
    const a = p.at(-1);
    if (a && a[0] === x && a[1] === y) continue;
    const b = p.at(-2);
    // straight on: the point between is not needed
    if (
      a &&
      b &&
      (a[0] - b[0]) * (y - a[1]) === (a[1] - b[1]) * (x - a[0]) &&
      (a[0] - b[0]) * (x - a[0]) + (a[1] - b[1]) * (y - a[1]) > 0
    )
      p.pop();
    p.push([x, y]);
  }
  if (p.length < (close ? 3 : 2)) return '';
  let d = `M${p[0][0]} ${p[0][1]}l`;
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0];
    const dy = p[i][1] - p[i - 1][1];
    d += `${i > 1 && dx >= 0 ? ' ' : ''}${dx}${dy < 0 ? '' : ' '}${dy}`;
  }
  return close ? `${d}z` : d;
}

/**
 * The shapes of a region on a grid `width` units wide. Rings smaller than `min` units are left out
 * (a dot of border colour on a small picture).
 */
export function mapDetail(regionId: RegionId, rivers: boolean, width: number, min = 0): MapDetail {
  const r = REGIONS[regionId];
  const pr = projection(r);
  const height = Math.round(width / pr.aspect);
  // a bit bigger than the map: the edges made by cutting stay out of sight
  const m = width * 0.02;
  const box: Box = [-m, -m, width + m, height + m];
  const project = (l: LonLat[]) =>
    l.map(([lon, lat]): Point => {
      const [x, y] = pr.toXY(lon, lat);
      return [x * width, y * height];
    });
  const bounds = (rings: Point[][]): Box => {
    const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const rg of rings)
      for (const [x, y] of rg) {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    return b.map(Math.round) as Box;
  };
  const big = (rg: Point[]) => {
    const [x0, y0, x1, y1] = bounds([rg]);
    return rg.length > 2 && Math.max(x1 - x0, y1 - y0) >= min;
  };
  const area = (rings: LonLat[][]) =>
    rings
      .flatMap(splitAtDateLine)
      .map((rg) => clipRing(project(rg), box))
      .filter(big);
  // regional maps: the country itself is brighter than its neighbours
  const fill = (name: string) =>
    r.focus ? (name === r.focus ? COLORS.focus : COLORS.dim) : COLORS.land;
  const detail: MapDetail = {
    width,
    height,
    sea: COLORS.sea,
    grid: COLORS.grid,
    graticule: '',
    border: COLORS.border,
    water: COLORS.water,
    land: [],
    lakes: [],
    rivers: [],
  };
  // a faint graticule every 10° (world/europe) or 2° (Germany)
  const step = regionId === 'de' ? 2 : 10;
  for (let lon = Math.ceil(r.lon[0] / step) * step; lon <= r.lon[1]; lon += step)
    detail.graticule += `M${Math.round(pr.toXY(lon, 0)[0] * width)} 0v${height}`;
  for (let lat = Math.ceil(r.lat[0] / step) * step; lat <= r.lat[1]; lat += step)
    detail.graticule += `M0 ${Math.round(pr.toXY(0, lat)[1] * height)}h${width}`;
  for (const c of countries()) {
    const rings = area(c.rings);
    const d = rings.map((rg) => pathData(rg, true)).join('');
    if (d) detail.land.push({ fill: fill(c.name), box: bounds(rings), d });
  }
  if (!rivers) return detail;
  // smaller waters show up while zooming in: with every doubling 1.5 ranks more
  const zoom = (rank: number) =>
    rank <= r.waterRank ? 1 : Math.round(2 ** ((rank - r.waterRank) / 1.5) * 10) / 10;
  const { rivers: lines, lakes } = loadWater();
  for (const [rank, ...parts] of lakes) {
    const rings = area(parts.map(decodeWater));
    const d = rings.map((rg) => pathData(rg, true)).join('');
    if (d) detail.lakes.push({ zoom: zoom(rank), box: bounds(rings), d });
  }
  for (const [rank, ...parts] of lines) {
    const pieces = parts.flatMap((l) => clipLine(project(decodeWater(l)), box));
    const d = pieces.map((l) => pathData(l, false)).join('');
    if (d) detail.rivers.push({ zoom: zoom(rank), box: bounds(pieces), d });
  }
  return detail;
}

/** SVG of a region (used to render the PNG). */
export function regionSvg(regionId: RegionId, rivers = false): string {
  const r = REGIONS[regionId];
  const pr = projection(r);
  const W = pr.width;
  const H = pr.height;
  // eighths of a pixel are fine enough for the picture; islands below two pixels would only be border
  const m = mapDetail(regionId, rivers, W * 8, 16);
  const whole = (l: { zoom: number; d: string }[]) =>
    l
      .filter((x) => x.zoom <= 1)
      .map((x) => x.d)
      .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
<rect width="${W}" height="${H}" fill="${COLORS.sea}"/>
<g transform="scale(${W / m.width} ${H / m.height})" stroke-width="8" stroke-linejoin="round" fill-rule="evenodd">
<path stroke="${COLORS.grid}" d="${m.graticule}"/>
<g stroke="${COLORS.border}">${m.land.map((c) => `<path fill="${c.fill}" d="${c.d}"/>`).join('')}</g>
<path fill="${COLORS.water}" d="${whole(m.lakes)}"/>
<path fill="none" stroke="${COLORS.water}" d="${whole(m.rivers)}"/>
</g>
</svg>`;
}

const MAP_VERSION = 4;
/** units across a map in its MapDetail: about a pixel of a big window at the biggest zoom */
const DETAIL_WIDTH = 12_000;

/** Makes a file of the cache once; a half written one never gets the name. */
async function once(file: string, make: (tmp: string) => Promise<unknown>) {
  if (fs.existsSync(file)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`;
  await make(tmp);
  fs.renameSync(tmp, file);
}

/** Map info sent to the clients; makes the files of the map when they are not there yet. */
export async function mapInfo(
  dataDir: string,
  regionId: RegionId,
  rivers = false,
): Promise<MapInfo> {
  const pr = projection(regionId);
  const id = `${regionId}${rivers ? '-rivers' : ''}-v${MAP_VERSION}`;
  const file = path.join(dataDir, 'cache', 'maps', id);
  await once(`${file}.png`, (tmp) =>
    sharp(Buffer.from(regionSvg(regionId, rivers)))
      .png({ palette: true, colors: 16 })
      .toFile(tmp),
  );
  await once(`${file}.json`, async (tmp) => {
    const json = JSON.stringify(mapDetail(regionId, rivers, DETAIL_WIDTH));
    await fs.promises.writeFile(tmp, json);
    // the compressed copy that sendFile (web.ts) looks for (it must not be the older one), made
    // beside the event loop
    await once(`${file}.json.br`, async (br) =>
      fs.promises.writeFile(
        br,
        await promisify(zlib.brotliCompress)(json, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
        }),
      ),
    );
  });
  return {
    region: regionId,
    url: `/media/maps/${id}.png`,
    detail: `/media/maps/${id}.json`,
    aspect: pr.aspect,
    width: pr.width,
    height: pr.height,
  };
}

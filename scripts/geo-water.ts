// Makes server/geo-water.json – the rivers and lakes of Kartenraten's maps – from the shapefiles of
// Natural Earth (public domain). Only needed to change what is in it; needs `unzip` and the network:
//
//   node scripts/geo-water.ts
//
// Europe (map "europe" and "de") gets every river and lake, the rest of the world the bigger ones.
// Format: { rivers, lakes }, each a list of [rank, [x, y, dx, dy, …], …] – Natural Earth's
// scalerank (0 = Amazon … 12 = a brook) and the lines (or rings) in 1/1000 degree, delta coded.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SOURCE = 'https://naturalearth.s3.amazonaws.com/10m_physical';
const OUT = path.join(import.meta.dirname, '../server/geo-water.json');
/** the box with every river, a bit bigger than the map "europe" */
const EUROPE = { lon: [-26, 44], lat: [33, 73] };
/** outside of it: up to this rank */
const WORLD_RANK = 6;
/** how far a simplified line may be off (degrees) */
const TOLERANCE = { europe: 0.004, world: 0.02 };

type LonLat = [number, number];
interface Shape {
  rank: number;
  parts: LonLat[][];
}

/** The records of a dBASE file, as far as we need them: one numeric column. */
function readColumn(b: Buffer, name: string): number[] {
  const count = b.readUInt32LE(4);
  const start = b.readUInt16LE(8);
  const size = b.readUInt16LE(10);
  let offset = 1;
  for (let p = 32; b[p] !== 0x0d; p += 32) {
    const field = b.toString('latin1', p, p + 11).replace(/\0.*$/s, '');
    const length = b[p + 16];
    if (field.toLowerCase() === name)
      return Array.from({ length: count }, (_, i) => {
        const at = start + i * size + offset;
        return Number(b.toString('latin1', at, at + length));
      });
    offset += length;
  }
  throw new Error(`no column ${name}`);
}

/** The lines or rings of every record of a shapefile (PolyLine and Polygon are laid out alike). */
function readParts(b: Buffer): LonLat[][][] {
  const out: LonLat[][][] = [];
  for (let p = 100; p < b.length; p += 8 + b.readUInt32BE(p + 4) * 2) {
    const r = p + 8;
    if (!b.readUInt32LE(r)) {
      out.push([]);
      continue;
    }
    const parts = b.readUInt32LE(r + 36);
    const points = b.readUInt32LE(r + 40);
    const first = (i: number) => (i < parts ? b.readUInt32LE(r + 44 + i * 4) : points);
    const xy = r + 44 + parts * 4;
    out.push(
      Array.from({ length: parts }, (_, i) =>
        Array.from({ length: first(i + 1) - first(i) }, (_, k): LonLat => {
          const at = xy + (first(i) + k) * 16;
          return [b.readDoubleLE(at), b.readDoubleLE(at + 8)];
        }),
      ),
    );
  }
  return out;
}

async function load(name: string): Promise<Shape[]> {
  const res = await fetch(`${SOURCE}/${name}.zip`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-water-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.zip'), Buffer.from(await res.arrayBuffer()));
    execFileSync('unzip', ['-q', 'a.zip', `${name}.shp`, `${name}.dbf`], { cwd: dir });
    const ranks = readColumn(fs.readFileSync(path.join(dir, `${name}.dbf`)), 'scalerank');
    const parts = readParts(fs.readFileSync(path.join(dir, `${name}.shp`)));
    if (ranks.length !== parts.length) throw new Error(`${name}: .shp and .dbf differ`);
    return parts.map((p, i) => ({ rank: ranks[i], parts: p }));
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

/** Douglas–Peucker: leaves out the points that are less than `tol` off the line without them. */
function simplify(pts: LonLat[], tol: number): LonLat[] {
  const keep = new Set([0, pts.length - 1]);
  const todo: [number, number][] = [[0, pts.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [ax, ay] = pts[a];
    const dx = pts[b][0] - ax;
    const dy = pts[b][1] - ay;
    const len2 = dx * dx + dy * dy;
    let far = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax;
      const py = pts[i][1] - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > far) [far, at] = [d, i];
    }
    if (at < 0) continue;
    keep.add(at);
    todo.push([a, at], [at, b]);
  }
  return pts.filter((_, i) => keep.has(i));
}

const inEurope = ([lon, lat]: LonLat) =>
  lon > EUROPE.lon[0] && lon < EUROPE.lon[1] && lat > EUROPE.lat[0] && lat < EUROPE.lat[1];

function encode(shapes: Shape[], minPoints: number) {
  const out: [number, ...number[][]][] = [];
  for (const { rank, parts } of shapes.sort((a, b) => a.rank - b.rank)) {
    const lines: number[][] = [];
    for (const part of parts) {
      const europe = part.some(inEurope);
      if (!europe && rank > WORLD_RANK) continue;
      const line: number[] = [];
      let [x, y] = [0, 0];
      const simple = simplify(part, europe ? TOLERANCE.europe : TOLERANCE.world);
      if (simple.length < minPoints) continue;
      for (const [lon, lat] of simple) {
        const [nx, ny] = [Math.round(lon * 1000), Math.round(lat * 1000)];
        line.push(nx - x, ny - y);
        [x, y] = [nx, ny];
      }
      lines.push(line);
    }
    if (lines.length) out.push([rank, ...lines]);
  }
  return out;
}

const [rivers, european, lakes] = await Promise.all(
  ['ne_10m_rivers_lake_centerlines', 'ne_10m_rivers_europe', 'ne_10m_lakes'].map(load),
);
const water = { rivers: encode([...rivers, ...european], 2), lakes: encode(lakes, 4) };
// one shape per line: a readable diff
const list = (l: unknown[]) => `[\n${l.map((x) => JSON.stringify(x)).join(',\n')}\n]`;
fs.writeFileSync(OUT, `{"rivers":${list(water.rivers)},"lakes":${list(water.lakes)}}\n`);
console.log(
  `${water.rivers.length} rivers, ${water.lakes.length} lakes, ${Math.round(fs.statSync(OUT).size / 1024)} KB`,
);

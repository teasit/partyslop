// Pixel-art PNGs for the Tretstart pitch decks. Every product draws its sprites in
// scripts/tretstart-art/<product>.ts (default export: Record<name, (kit) => Grid>), one character per
// art pixel in the UI palette of scripts/game-icons.ts ('.' = transparent). Opaque pixels get the
// same 1px dark outline as the game icons.
//
// The PNGs are written at native resolution (1 art pixel = 1 image pixel), so they stay editable
// in any pixel editor; the client scales them up with `image-rendering: pixelated`. Once written, the
// PNG is the source: this script only creates missing files, so hand edits are never overwritten.
//
//   node scripts/tretstart-art.ts            writes missing public/games/tretstart/art/<product>/<name>.png
//   node scripts/tretstart-art.ts --force    redraws all of them from the grids (drops hand edits)
//   node scripts/tretstart-art.ts ouya zano  only these products (with or without --force)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PALETTE, NO_OUTLINE } from './game-icons.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(import.meta.dirname, 'tretstart-art');
const OUT = path.join(ROOT, 'public/games/tretstart/art');

export type Grid = string[][];
/** A product's sprites: name → drawing, given the kit factory. */
export type Sprites = Record<string, (kit: (w: number, h: number) => Kit) => Grid>;

/** Drawing helpers for one sprite of w × h art pixels. */
export interface Kit {
  w: number;
  h: number;
  g: Grid;
  put(x: number, y: number, ch: string): void;
  rect(x: number, y: number, w: number, h: number, ch: string): void;
  disk(cx: number, cy: number, r: number, ch: string, shade?: string): void;
  paste(x: number, y: number, rows: string[]): void;
  /** Draws on a separate layer and rings it with an outline before laying it on top. */
  layer(draw: (k: Kit) => void): void;
}
export function kit(w: number, h: number): Kit {
  const g: Grid = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  const put = (x: number, y: number, ch: string) => {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = ch;
  };
  const rect = (x: number, y: number, rw: number, rh: number, ch: string) => {
    for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) put(xx, yy, ch);
  };
  /** Filled circle; `shade` paints the lower right rim. */
  const disk = (cx: number, cy: number, r: number, ch: string, shade?: string) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const rim = shade && dx + dy > r * 0.55;
        put(x, y, rim ? shade : ch);
      }
  };
  /** ASCII rows at (x, y); '.' keeps what is below. */
  const paste = (x: number, y: number, rows: string[]) =>
    rows.forEach((r, j) =>
      [...r].forEach((ch, i) => {
        if (ch !== '.') put(x + i, y + j, ch);
      }),
    );
  /** Draws `draw` on a separate layer and rings it with an outline before laying it on top. */
  const layer = (draw: (k: Kit) => void) => {
    const k = kit(w, h);
    draw(k);
    const top = outline(k.g);
    top.forEach((row, y) => row.forEach((ch, x) => ch !== '.' && put(x, y, ch)));
  };
  return { w, h, g, put, rect, disk, paste, layer };
}

/** 1px outline around everything opaque (4-neighbourhood). */
export function outline(g: Grid): Grid {
  const h = g.length;
  const w = g[0].length;
  const solid = (x: number, y: number) => {
    const ch = g[y]?.[x] ?? '.';
    return ch !== '.' && !NO_OUTLINE.includes(ch);
  };
  const out = g.map((r) => [...r]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (g[y][x] !== '.') continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) out[y][x] = 'k';
    }
  return out;
}

function rgba(g: Grid): Buffer {
  const h = g.length;
  const w = g[0].length;
  const buf = Buffer.alloc(w * h * 4);
  g.forEach((row, y) =>
    row.forEach((ch, x) => {
      if (ch === '.') return;
      const hex = PALETTE[ch];
      if (!hex) throw new Error(`unknown colour '${ch}'`);
      const i = (y * w + x) * 4;
      buf[i] = parseInt(hex.slice(1, 3), 16);
      buf[i + 1] = parseInt(hex.slice(3, 5), 16);
      buf[i + 2] = parseInt(hex.slice(5, 7), 16);
      buf[i + 3] = 255;
    }),
  );
  return buf;
}

async function main() {
  const force = process.argv.includes('--force');
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  // files starting with _ are shared drawing helpers, not products
  const files = fs
    .readdirSync(SRC)
    .filter((f) => f.endsWith('.ts') && !f.startsWith('_'))
    .filter((f) => !only.length || only.includes(f.replace(/\.ts$/, '')));
  for (const file of files) {
    const product = file.replace(/\.ts$/, '');
    const sprites: Sprites = (await import(path.join(SRC, file))).default;
    const dir = path.join(OUT, product);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, draw] of Object.entries(sprites)) {
      const target = path.join(dir, `${name}.png`);
      if (fs.existsSync(target) && !force) continue;
      const g = outline(draw(kit));
      await sharp(rgba(g), { raw: { width: g[0].length, height: g.length, channels: 4 } })
        .png({ compressionLevel: 9 })
        .toFile(target);
      console.log(`wrote ${path.relative(ROOT, target)} (${g[0].length}×${g.length})`);
    }
  }
}

await main();

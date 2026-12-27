/**
 * Delivery of the web app: the pages, the bundled code (dist/web, see scripts/build-web.ts), the
 * static files of public/ and the translations – compressed and cached.
 *
 * - /assets/… are the hashed build files: `Cache-Control: immutable`, served from their
 *   precompressed .br/.gz siblings. A new build has new names, so nothing is ever stale.
 * - The pages (host.html, player.html …) get the import map of the build (logical URL → hashed
 *   file), hashed stylesheets, the colours of the theme (THEME, shared/themes.ts) and
 *   <link rel="modulepreload"> for their chunks. They are
 *   revalidated on every load (ETag → 304), so a refresh picks up a new build at once.
 * - Every page carries the version it was made from (`ps-version`: build + translations + theme); every
 *   websocket connection tells the server's (server/ws.ts). A page of an older build than the
 *   running server asks for a refresh (client/js/common/update.ts).
 * - Everything else (public/img, the logical URLs of old pages) is served with an ETag and
 *   `no-cache`, compressed on the fly (memoized) when the browser accepts it. /img/… with the
 *   build's `?v=` is cached for good.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { allGames } from './games/index.ts';
import { sendAudio } from './music.ts';
import { DEFAULT_THEME, THEMES, themeCss, type Theme } from '../shared/themes.ts';
import { MUSIC_MANIFEST, MUSIC_URL } from '../shared/music-manifest.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC = path.join(ROOT, 'public');
/** The pre-rendered music (npm run music, scripts/render-music.ts), served at MUSIC_URL. */
export const MUSIC = path.join(PUBLIC, 'music');
const WEB = path.join(ROOT, 'dist', 'web');
/** The pixel fonts (bundled into the build as /assets/files/…; /fonts/<name> for older pages) and the
 *  emoji font (client/js/common/emoji-font.ts loads it by name). */
const FONT_DIRS = [
  path.join(ROOT, 'node_modules/@fontsource/press-start-2p/files'),
  path.join(ROOT, 'node_modules/@fontsource/vt323/files'),
  path.join(ROOT, 'node_modules/@fontsource/noto-color-emoji/files'),
];
const MANIFEST = path.join(WEB, 'manifest.json');

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
};

const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.mjs',
  '.map',
  '.css',
  '.json',
  '.svg',
  '.webmanifest',
]);
export const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';

/** dist/web/manifest.json (see WebManifest in scripts/build-web.ts) */
interface Manifest {
  build: string;
  files: Record<string, string>;
  prefixes: Record<string, string>;
  deps: Record<string, string[]>;
  previews: string[];
  models: string[];
}

export type Encoding = 'br' | 'gzip' | null;

/** The best encoding the browser accepts (brotli first). */
export function acceptedEncoding(req: IncomingMessage): Encoding {
  const ae = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(ae)) return 'br';
  if (/\bgzip\b/.test(ae)) return 'gzip';
  return null;
}

const etagOf = (st: fs.Stats) =>
  `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;

const notModified = (req: IncomingMessage, etag: string) => {
  const inm = req.headers['if-none-match'];
  return !!inm && inm.split(/\s*,\s*/).includes(etag);
};

/** Compressed copies of files without a precompressed sibling, by path + mtime (≈ 64 MB at most). */
class CompressCache {
  map = new Map<string, Buffer>();
  bytes = 0;
  limit = 64 * 1024 * 1024;

  get(file: string, st: fs.Stats, enc: 'br' | 'gzip'): Buffer {
    const key = `${enc}:${file}:${st.mtimeMs}:${st.size}`;
    const hit = this.map.get(key);
    if (hit) {
      // most recently used last
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const raw = fs.readFileSync(file);
    const out =
      enc === 'br'
        ? zlib.brotliCompressSync(raw, {
            params: {
              // fast enough on the fly, close to the best ratio for these small text files
              [zlib.constants.BROTLI_PARAM_QUALITY]: 9,
              [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
            },
          })
        : zlib.gzipSync(raw, { level: 9 });
    this.map.set(key, out);
    this.bytes += out.length;
    for (const [k, v] of this.map) {
      if (this.bytes <= this.limit) break;
      this.map.delete(k);
      this.bytes -= v.length;
    }
    return out;
  }
}

/** A text body built in memory (a page, the translations) with its compressed forms and ETag. */
export class Body {
  etag: string;
  raw: Buffer;
  type: string;
  #br: Buffer | null = null;
  #gz: Buffer | null = null;

  constructor(text: string, type: string) {
    this.raw = Buffer.from(text);
    this.type = type;
    this.etag = `"${crypto.createHash('sha1').update(this.raw).digest('base64url').slice(0, 16)}"`;
  }

  /**
   * The best compression of the translations takes a Raspberry Pi over a second, in which it would
   * answer nobody: the first ones get a quickly made copy, the best one is made beside the event loop.
   */
  #brotli(): Buffer {
    const quality = (q: number) => ({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: q } });
    zlib.brotliCompress(this.raw, quality(11), (e, best) => {
      if (!e) this.#br = best;
    });
    return zlib.brotliCompressSync(this.raw, quality(5));
  }

  encoded(enc: Encoding): Buffer {
    if (enc === 'br') return (this.#br ??= this.#brotli());
    if (enc === 'gzip') return (this.#gz ??= zlib.gzipSync(this.raw, { level: 9 }));
    return this.raw;
  }

  send(req: IncomingMessage, res: ServerResponse, cache = REVALIDATE) {
    const headers: Record<string, string | number> = {
      'Content-Type': this.type,
      'Cache-Control': cache,
      ETag: this.etag,
      Vary: 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff',
    };
    if (notModified(req, this.etag)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const enc = this.raw.length >= 512 ? acceptedEncoding(req) : null;
    const body = this.encoded(enc);
    if (enc) headers['Content-Encoding'] = enc;
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }
}

const cache = new CompressCache();

/**
 * Sends a file from disk: 304 when the browser has it, else the precompressed sibling
 * (<file>.br / <file>.gz) or a compressed copy, else the file itself.
 */
export function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  cacheControl = REVALIDATE,
): boolean {
  let st: fs.Stats;
  try {
    st = fs.statSync(file);
  } catch {
    return false;
  }
  if (!st.isFile()) return false;
  const ext = path.extname(file);
  const etag = etagOf(st);
  const headers: Record<string, string | number> = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };
  const compressible = COMPRESSIBLE.has(ext) && st.size >= 512;
  if (compressible) headers.Vary = 'Accept-Encoding';
  if (notModified(req, etag)) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  const head = req.method === 'HEAD';
  const enc = compressible ? acceptedEncoding(req) : null;
  if (enc) {
    const sibling = `${file}.${enc === 'br' ? 'br' : 'gz'}`;
    let sst: fs.Stats | null = null;
    try {
      sst = fs.statSync(sibling);
    } catch {
      sst = null;
    }
    if (sst && sst.mtimeMs >= st.mtimeMs) {
      headers['Content-Encoding'] = enc;
      headers['Content-Length'] = sst.size;
      res.writeHead(200, headers);
      if (head) res.end();
      else fs.createReadStream(sibling).pipe(res);
      return true;
    }
    if (st.size <= 8 * 1024 * 1024) {
      const body = cache.get(file, st, enc);
      headers['Content-Encoding'] = enc;
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(head ? undefined : body);
      return true;
    }
  }
  headers['Content-Length'] = st.size;
  res.writeHead(200, headers);
  if (head) res.end();
  else fs.createReadStream(file).pipe(res);
  return true;
}

const PAGES = ['host', 'player', 'admin', 'demo', 'preview'] as const;
export type Page = (typeof PAGES)[number];

/** The build (manifest), the pages made from it and the static files around it. */
export class WebApp {
  #manifest: Manifest | null = null;
  #manifestMtime = -1;
  #pages = new Map<string, Body>();
  #i18n: Body | null = null;
  #i18nUrl = '/i18n.json';
  #theme: Theme = THEMES[DEFAULT_THEME];
  /** a hash of the theme's colours, for `version` */
  #look = '';

  /** The look written into every page (config.theme). */
  setTheme(theme: Theme) {
    this.#theme = theme;
    this.#look = crypto.createHash('sha1').update(themeCss(theme)).digest('hex').slice(0, 8);
    this.#pages.clear();
  }

  /** The translations (constant while the server runs): served under a hashed URL. */
  setI18n(dict: unknown) {
    this.#i18n = new Body(JSON.stringify(dict), MIME['.json']);
    this.#i18nUrl = `/i18n.json?v=${this.#i18n.etag.slice(1, -1)}`;
    this.#pages.clear();
  }

  /** The current build – re-read when dist/web/manifest.json changes (npm run dev rebuilds it). */
  manifest(): Manifest | null {
    let mtime: number;
    try {
      mtime = fs.statSync(MANIFEST).mtimeMs;
    } catch {
      if (this.#manifest === null && this.#manifestMtime !== 0) {
        console.warn('[web] dist/web/manifest.json fehlt – erst bauen: npm run build');
        this.#manifestMtime = 0;
      }
      return this.#manifest;
    }
    if (mtime !== this.#manifestMtime) {
      try {
        this.#manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
        this.#manifestMtime = mtime;
        this.#pages.clear();
      } catch {
        // half written (dev rebuild): keep the old one, read again next time
      }
    }
    return this.#manifest;
  }

  /**
   * What a page load delivers right now: the build (code, stylesheets, pictures), the
   * translations and the theme. Written into every page (`ps-version`) and told on every websocket connection –
   * a page whose own differs was loaded before the server was updated (and restarted), see
   * client/js/common/update.ts. '' without a build.
   */
  version(m = this.manifest()): string {
    return m ? `${m.build}.${this.#i18n?.etag.slice(1, -1) ?? ''}.${this.#look}` : '';
  }

  /** The import map of the pages: logical URLs (and vendor prefixes) → hashed files. */
  importMap(m: Manifest) {
    return { imports: { ...m.files, ...m.prefixes } };
  }

  /** public/<page>.html with the build's import map, hashed stylesheets and module preloads. */
  page(name: Page): Body {
    const m = this.manifest();
    const file = path.join(PUBLIC, `${name}.html`);
    // the page is rebuilt when its HTML changes (dev) or a new build / translation arrives
    const key = `${name}:${fs.statSync(file).mtimeMs}`;
    const hit = this.#pages.get(key);
    if (hit) return hit;
    let html = fs.readFileSync(file, 'utf8');
    html = html
      .replace(/(<meta name="theme-color" content=")[^"]*/, `$1${this.#theme.bg}`)
      .replace(/<\/head>/, `  <style>${themeCss(this.#theme)}</style>\n  </head>`);
    if (m) {
      // the page's own import map (if any) is replaced by the build's
      html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
      html = html.replace(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g, (all, href: string) =>
        m.files[href] ? all.replace(href, m.files[href]) : all,
      );
      const head = [
        `<meta name="ps-build" content="${m.build}" />`,
        `<meta name="ps-version" content="${this.version(m)}" />`,
        `<meta name="ps-i18n" content="${this.#i18nUrl}" />`,
        `<script type="importmap">${JSON.stringify(this.importMap(m))}</script>`,
        `<link rel="preload" href="${this.#i18nUrl}" as="fetch" crossorigin />`,
      ];
      html = html.replace(/<script type="module" src="([^"]+)"><\/script>/, (all, src: string) => {
        const hashed = m.files[src];
        if (!hashed) return all;
        const seen = new Set<string>();
        const walk = (u: string) => {
          for (const d of m.deps[u] || []) {
            if (seen.has(d)) continue;
            seen.add(d);
            walk(d);
          }
        };
        walk(hashed);
        for (const d of seen) head.push(`<link rel="modulepreload" href="${d}" />`);
        return `<script type="module" src="${hashed}"></script>`;
      });
      html = html.replace(/<\/head>/, `    ${head.join('\n    ')}\n  </head>`);
    }
    const body = new Body(html, MIME['.html']);
    this.#pages.set(key, body);
    return body;
  }

  sendPage(req: IncomingMessage, res: ServerResponse, name: Page) {
    this.page(name).send(req, res);
  }

  /** /i18n.json (also with ?v=: then cached for good, the hash is in the URL). */
  sendI18n(req: IncomingMessage, res: ServerResponse, versioned: boolean) {
    if (!this.#i18n) return false;
    this.#i18n.send(req, res, versioned ? IMMUTABLE : REVALIDATE);
    return true;
  }

  /** The games with a fixtures.ts (TV preview). */
  previews(): string[] {
    return this.manifest()?.previews ?? [];
  }

  /** The model packs (the preview's gallery). */
  models(): string[] {
    return this.manifest()?.models ?? [];
  }

  /**
   * Static files: /assets/… (hashed, immutable), the logical URLs of the build (for pages
   * cached before a deploy), then public/.
   */
  serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string, search = ''): boolean {
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (rel.includes('\0')) return false;
    if (rel === '/preview/games.json') {
      // unpausable: real-time games – the preview's top bar has no Pause there, like the TV's
      const unpausable = [...allGames.values()]
        .filter((g) => g.pausable === false)
        .map((g) => g.id);
      new Body(
        JSON.stringify({ games: this.previews(), unpausable, models: this.models() }),
        MIME['.json'],
      ).send(req, res);
      return true;
    }
    if (rel === '/manifest.webmanifest') {
      const app = JSON.parse(fs.readFileSync(path.join(PUBLIC, rel), 'utf8'));
      app.background_color = app.theme_color = this.#theme.bg;
      new Body(JSON.stringify(app), MIME['.webmanifest']).send(req, res);
      return true;
    }
    if (rel.startsWith('/assets/')) {
      const file = path.normalize(path.join(WEB, rel));
      if (!file.startsWith(path.join(WEB, 'assets') + path.sep)) return false;
      if (/\.(br|gz)$/.test(file)) return false;
      return sendFile(req, res, file, IMMUTABLE);
    }
    if (rel.startsWith('/fonts/')) {
      const name = path.basename(rel);
      if (!/^[\w.-]+\.woff2?$/.test(name)) return false;
      return FONT_DIRS.some((dir) => sendFile(req, res, path.join(dir, name)));
    }
    const m = this.manifest();
    const hashed = m?.files[rel];
    if (hashed) return sendFile(req, res, path.join(WEB, hashed), REVALIDATE);
    if (m)
      for (const [prefix, target] of Object.entries(m.prefixes))
        if (rel.startsWith(prefix)) {
          const file = path.normalize(path.join(WEB, target, rel.slice(prefix.length)));
          return file.startsWith(path.join(WEB, 'assets') + path.sep) && sendFile(req, res, file);
        }
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) return false;
    if (file.endsWith('.html')) return false;
    // pictures with the build id in the query (UI icons, game icons) never change under that URL
    const versioned = rel.startsWith('/img/') && !!m && search === `?v=${m.build}`;
    return sendFile(req, res, file, versioned ? IMMUTABLE : REVALIDATE);
  }
}

/**
 * The pre-rendered music at MUSIC_URL (public/music, see shared/music-manifest.ts): the manifest is
 * revalidated on every load, the audio files carry their hash in the name and are cached for good,
 * with HTTP ranges (an <audio> element asks for them). False: no such file (not rendered).
 */
export function serveMusic(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
  const name = pathname.slice(MUSIC_URL.length);
  if (name === MUSIC_MANIFEST) {
    if (sendFile(req, res, path.join(MUSIC, name))) return true;
    // not rendered (npm run music): an answer the player takes as "no music", instead of a 404
    // that every page would log as an error
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end('{"version":0}');
    return true;
  }
  if (!/^[\w-]+(\.[\w-]+)*\.(webm|m4a)$/.test(name)) return false;
  const file = path.join(MUSIC, name);
  if (!fs.existsSync(file)) return false;
  sendAudio(req, res, file, IMMUTABLE);
  return true;
}

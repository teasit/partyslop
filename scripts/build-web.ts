// Builds the browser code with esbuild into dist/web/assets (served at /assets/…):
//
//   node scripts/build-web.ts            production: minified, precompressed (.br + .gz)
//   node scripts/build-web.ts --dev      fast, unminified, no precompression
//   node scripts/build-web.ts --watch    --dev on every change (npm run dev does this)
//
// Every page (client/js/<page>/main.ts), every game part (client/games/<id>/host|player|fixtures.ts)
// and every model pack (shared/models/packs/<id>.ts, for the preview's gallery) is an entry point; code they share goes into common chunks, so a module like ws.ts exists once
// per page. File names carry a content hash, which lets the server cache them forever
// (Cache-Control: immutable) – a new build simply has new names.
//
// dist/web/manifest.json maps the logical URLs the code uses (/js/host/main.js,
// /games/quiz/host.js, /css/pixel.css, /vendor/pixi.mjs …) to the hashed files. The server turns
// it into the import map of every page (see server/web.ts), so `import(`/games/${id}/host.js`)`
// and the vendor imports keep working without any lookup in the code. CSS and worklets go
// through `asset()` (client/js/common/assets.ts), which reads the same map.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { PHONE_CSS, tvPixels } from './tv-px.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client');
const PUBLIC = path.join(ROOT, 'public');
export const WEB = path.join(ROOT, 'dist', 'web');
export const ASSETS = path.join(WEB, 'assets');
export const MANIFEST = path.join(WEB, 'manifest.json');

/** What server/web.ts reads (dist/web/manifest.json). */
export interface WebManifest {
  /** changes with every build that changes anything (also used as ?v= for /img/…) */
  build: string;
  /** logical URL → hashed URL, e.g. "/js/host/main.js" → "/assets/js/host/main-AB12CD34.js" */
  files: Record<string, string>;
  /** import-map prefixes, e.g. "/vendor/pixi3d/" → "/assets/vendor/pixi3d-0.1.0/" */
  prefixes: Record<string, string>;
  /** hashed JS URL → the chunks it imports statically (for <link rel="modulepreload">) */
  deps: Record<string, string[]>;
  /** games with a fixtures.ts (the TV preview) */
  previews: string[];
  /** the model packs (the preview's gallery) */
  models: string[];
}

/**
 * The oldest browsers the pages are made for: Safari 16.4 is the first with import maps, Chromium 94
 * is the browser of the TVs of 2023 (webOS 23, Tizen 7) – what it lacks besides syntax is in
 * client/js/common/old-browsers.ts, docs/dev/old-tvs.md says what older TVs would need.
 */
export const TARGET = ['es2022', 'chrome94', 'firefox115', 'safari16.4'];

const PAGES = ['host', 'player', 'admin', 'demo', 'preview'];
/** Loaded by URL (AudioWorklet.addModule), not imported: their own entry points. */
const WORKLETS = ['js/common/mic-worklet', 'js/common/pcm-worklet'];
const MODEL_PACKS = 'shared/models/packs';
const GAME_PARTS = ['host', 'player', 'fixtures'];
/** only in --dev builds: the scenes of scripts/scene3d.ts */
const DEV_PARTS = ['dev3d'];

const FONT_DIRS = [
  path.join(ROOT, 'node_modules/@fontsource/press-start-2p/files'),
  path.join(ROOT, 'node_modules/@fontsource/vt323/files'),
  path.join(ROOT, 'node_modules/@fontsource/noto-color-emoji/files'),
];

const pkgVersion = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8'))
    .version as string;

/** Browser URLs → source files, the same mapping as "paths" in client/tsconfig.json. */
const urlAliases: esbuild.Plugin = {
  name: 'url-aliases',
  setup(b) {
    const ts = (dir: string, rest: string) => {
      const base = path.join(dir, rest.replace(/\.js$/, ''));
      for (const ext of ['.ts', '.tsx', '.js'])
        if (fs.existsSync(base + ext)) return { path: base + ext };
      return { errors: [{ text: `not found: ${base}.ts` }] };
    };
    b.onResolve({ filter: /^\/js\// }, (a) => ts(path.join(CLIENT, 'js'), a.path.slice(4)));
    b.onResolve({ filter: /^\/games\// }, (a) => ts(path.join(CLIENT, 'games'), a.path.slice(7)));
    b.onResolve({ filter: /^\/shared\// }, (a) => ts(path.join(ROOT, 'shared'), a.path.slice(8)));
    // the vendor files stay separate (versioned copies, mapped by the import map)
    b.onResolve({ filter: /^(\/vendor\/|pixi\.js$)/ }, (a) => ({ path: a.path, external: true }));
    // CSS: fonts come from @fontsource, pictures stay where they are (public/img, /media)
    b.onResolve({ filter: /^\/fonts\// }, (a) => {
      const name = path.basename(a.path);
      for (const dir of FONT_DIRS)
        if (fs.existsSync(path.join(dir, name))) return { path: path.join(dir, name) };
      return { errors: [{ text: `font not found: ${name}` }] };
    });
    b.onResolve({ filter: /^\/(img|media)\// }, (a) => ({ path: a.path, external: true }));
  },
};

const SONGS = path.join(CLIENT, 'js/common/audio/songs.ts');

/**
 * The pages play the music from files (`npm run music`): of the songs they need the playlists and
 * the lengths, not the notes – 5000 lines that every page would load, and run when it starts (0.1 s
 * on a Raspberry Pi 4). So here songs.ts is replaced by what it exports, without the functions that
 * play. (The music renderer bundles the real one.)
 */
const songList: esbuild.Plugin = {
  name: 'song-list',
  setup(b) {
    b.onLoad({ filter: /[\\/]common[\\/]audio[\\/]songs\.ts$/ }, async () => {
      const r = await esbuild.build({
        entryPoints: [SONGS],
        absWorkingDir: ROOT,
        bundle: true,
        write: false,
        metafile: true,
        format: 'esm',
        logLevel: 'silent',
      });
      const code = r.outputFiles[0].contents;
      const mod = await import(
        `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
      );
      return {
        contents: [
          `export const PLAYLISTS = ${JSON.stringify(mod.PLAYLISTS)};`,
          `export const GENRES = ${JSON.stringify(mod.GENRES)};`,
          `export const SONGS = ${JSON.stringify(mod.SONGS)};`,
          `export ${mod.trackSteps}`,
        ].join('\n'),
        loader: 'js',
        watchFiles: Object.keys(r.metafile.inputs).map((f) => path.join(ROOT, f)),
      };
    });
  },
};

/** The stylesheets of the TV: their pixels grow with the screen (./tv-px.ts). */
const tvCss: esbuild.Plugin = {
  name: 'tv-css',
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, ({ path: file }) =>
      PHONE_CSS.test(file)
        ? undefined
        : { contents: tvPixels(fs.readFileSync(file, 'utf8')), loader: 'css', watchFiles: [file] },
    );
  },
};

function entries(dev = false) {
  const js: Record<string, string> = {};
  for (const p of PAGES) js[`js/${p}/main`] = path.join(CLIENT, 'js', p, 'main.ts');
  for (const w of WORKLETS) js[w] = path.join(CLIENT, `${w}.ts`);
  const previews: string[] = [];
  for (const id of fs.readdirSync(path.join(CLIENT, 'games')).sort()) {
    for (const part of dev ? [...GAME_PARTS, ...DEV_PARTS] : GAME_PARTS) {
      // TypeScript or TSX (Preact components, see client/js/ui/)
      const f = ['.ts', '.tsx']
        .map((ext) => path.join(CLIENT, 'games', id, part + ext))
        .find((x) => fs.existsSync(x));
      if (!f) continue;
      js[`games/${id}/${part}`] = f;
      if (part === 'fixtures') previews.push(id);
    }
  }
  const models = fs
    .readdirSync(path.join(ROOT, MODEL_PACKS))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => f.slice(0, -3))
    .sort();
  for (const id of models) js[`${MODEL_PACKS}/${id}`] = path.join(ROOT, MODEL_PACKS, `${id}.ts`);
  const css: Record<string, string> = {};
  for (const f of fs.readdirSync(path.join(PUBLIC, 'css')))
    if (f.endsWith('.css')) css[`css/${f.slice(0, -4)}`] = path.join(PUBLIC, 'css', f);
  for (const id of fs.readdirSync(path.join(PUBLIC, 'games'))) {
    const dir = path.join(PUBLIC, 'games', id);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir))
      if (f.endsWith('.css')) css[`games/${id}/${f.slice(0, -4)}`] = path.join(dir, f);
  }
  return { js, css, previews, models };
}

export function buildOptions(dev: boolean): {
  js: esbuild.BuildOptions;
  css: esbuild.BuildOptions;
} {
  const { js, css } = entries(dev);
  const common: esbuild.BuildOptions = {
    bundle: true,
    outdir: ASSETS,
    entryNames: '[dir]/[name]-[hash]',
    assetNames: 'files/[name]-[hash]',
    // fonts referenced from CSS: absolute, so a stylesheet also works from its logical URL
    publicPath: '/assets/',
    metafile: true,
    minify: !dev,
    sourcemap: 'linked',
    sourcesContent: true,
    logLevel: 'warning',
    plugins: [urlAliases],
    target: TARGET,
    loader: { '.woff2': 'file', '.woff': 'file' },
  };
  return {
    js: {
      ...common,
      entryPoints: Object.entries(js).map(([out, inp]) => ({ in: inp, out })),
      format: 'esm',
      splitting: true,
      chunkNames: 'chunks/[name]-[hash]',
      plugins: [urlAliases, songList],
      jsx: 'automatic',
      jsxImportSource: 'preact',
      tsconfig: path.join(CLIENT, 'tsconfig.json'),
      // build id for code that wants one (debug output); the real cache busting is the file name
      define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
    },
    css: {
      ...common,
      entryPoints: Object.entries(css).map(([out, inp]) => ({ in: inp, out })),
      plugins: [urlAliases, tvCss],
    },
  };
}

/** The vendor files the pages map in their import map, copied with their version in the path. */
export function copyVendor(): { files: Record<string, string>; prefixes: Record<string, string> } {
  const pixi = `vendor/pixi-${pkgVersion('pixi.js')}.mjs`;
  const p3dDir = `vendor/pixi3d-${pkgVersion('@pixi/3d')}`;
  fs.mkdirSync(path.join(ASSETS, p3dDir), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, 'node_modules/pixi.js/dist/pixi.min.mjs'),
    path.join(ASSETS, pixi),
  );
  const p3dSrc = path.join(ROOT, 'node_modules/@pixi/3d/dist');
  for (const f of fs.readdirSync(p3dSrc))
    if (/^pixijs-3d(-[a-z]+)?\.min\.mjs$/.test(f))
      fs.copyFileSync(path.join(p3dSrc, f), path.join(ASSETS, p3dDir, f));
  return {
    files: { '/vendor/pixi.mjs': `/assets/${pixi}`, 'pixi.js': `/assets/${pixi}` },
    prefixes: { '/vendor/pixi3d/': `/assets/${p3dDir}/` },
  };
}

const urlOf = (out: string) =>
  `/${path.relative(WEB, path.resolve(ROOT, out)).split(path.sep).join('/')}`;

/** source file (relative to the repo) → the logical URL the code and pages use */
function logicalUrl(src: string): string | null {
  let m = src.match(/^client\/(js\/.+|games\/.+)\.tsx?$/);
  if (m) return `/${m[1]}.js`;
  m = src.match(/^(shared\/models\/packs\/.+)\.ts$/);
  if (m) return `/${m[1]}.js`;
  m = src.match(/^public\/(.+\.css)$/);
  if (m) return `/${m[1]}`;
  return null;
}

/** Writes dist/web/manifest.json from the two metafiles. */
export function writeManifest(
  metas: esbuild.Metafile[],
  vendor: { files: Record<string, string>; prefixes: Record<string, string> },
): WebManifest {
  const files: Record<string, string> = { ...vendor.files };
  const deps: Record<string, string[]> = {};
  for (const meta of metas) {
    for (const [out, o] of Object.entries(meta.outputs)) {
      if (out.endsWith('.map')) continue;
      if (o.entryPoint) {
        const logical = logicalUrl(o.entryPoint);
        if (logical) files[logical] = urlOf(out);
      }
      if (out.endsWith('.js'))
        deps[urlOf(out)] = o.imports
          .filter((i) => i.kind === 'import-statement' && !i.external)
          .map((i) => urlOf(i.path));
    }
  }
  const { previews, models } = entries();
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify(files));
  // pictures in public/img change without a code change: they are part of the build id
  const walk = (d: string): string[] =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(PUBLIC, 'img')).sort()) hash.update(fs.readFileSync(f));
  const manifest: WebManifest = {
    build: hash.digest('hex').slice(0, 12),
    files,
    prefixes: vendor.prefixes,
    deps,
    previews,
    models,
  };
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
  return manifest;
}

const COMPRESSIBLE = /\.(js|mjs|css|svg|json|map|txt|html)$/;

/** Writes <file>.br and <file>.gz next to every compressible file of dist/web/assets. */
export function precompress(dir = ASSETS) {
  const walk = (d: string): string[] =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  let raw = 0;
  let br = 0;
  let gz = 0;
  for (const f of walk(dir)) {
    if (!COMPRESSIBLE.test(f) || f.endsWith('.map')) continue;
    const buf = fs.readFileSync(f);
    if (buf.length < 512) continue;
    const b = zlib.brotliCompressSync(buf, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
      },
    });
    const g = zlib.gzipSync(buf, { level: 9 });
    fs.writeFileSync(`${f}.br`, b);
    fs.writeFileSync(`${f}.gz`, g);
    raw += buf.length;
    br += b.length;
    gz += g.length;
  }
  return { raw, br, gz };
}

export async function buildWeb({ dev = false } = {}) {
  const t0 = Date.now();
  fs.rmSync(ASSETS, { recursive: true, force: true });
  fs.mkdirSync(ASSETS, { recursive: true });
  const opts = buildOptions(dev);
  const [js, css] = await Promise.all([esbuild.build(opts.js), esbuild.build(opts.css)]);
  const vendor = copyVendor();
  const manifest = writeManifest([js.metafile!, css.metafile!], vendor);
  const sizes = dev ? null : precompress();
  return { manifest, ms: Date.now() - t0, sizes };
}

/**
 * Rebuilds on every change (npm run dev, the VS Code task): esbuild's incremental watch, the
 * manifest rewritten after each build – the server picks it up on the next page load. A new game
 * folder needs a restart (the entry points are collected at the start).
 */
export async function watchWeb(): Promise<() => Promise<void>> {
  fs.rmSync(ASSETS, { recursive: true, force: true });
  fs.mkdirSync(ASSETS, { recursive: true });
  const vendor = copyVendor();
  const opts = buildOptions(true);
  const metas: { js?: esbuild.Metafile; css?: esbuild.Metafile } = {};
  const done = (kind: 'js' | 'css'): esbuild.Plugin => ({
    name: `manifest-${kind}`,
    setup(b) {
      b.onEnd((r) => {
        if (r.errors.length)
          return void console.log('[build-web] errors – the last good build stays');
        if (!r.metafile) return;
        metas[kind] = r.metafile;
        if (metas.js && metas.css)
          console.log(`[build-web] build ${writeManifest([metas.js, metas.css], vendor).build}`);
      });
    },
  });
  const contexts = await Promise.all([
    esbuild.context({ ...opts.js, plugins: [...opts.js.plugins!, done('js')] }),
    esbuild.context({ ...opts.css, plugins: [...opts.css.plugins!, done('css')] }),
  ]);
  console.log('[build-web] watching client/, shared/ and public/**/*.css');
  await Promise.all(contexts.map((c) => c.watch()));
  return async () => {
    await Promise.all(contexts.map((c) => c.dispose()));
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--watch')) {
    await watchWeb();
  } else {
    const dev = process.argv.includes('--dev');
    const { manifest, ms, sizes } = await buildWeb({ dev });
    const kb = (n: number) => `${Math.round(n / 1024)} KB`;
    console.log(
      `[build-web] ${Object.keys(manifest.files).length} files in ${ms} ms (build ${manifest.build})` +
        (sizes ? ` – ${kb(sizes.raw)} → br ${kb(sizes.br)} / gz ${kb(sizes.gz)}` : ''),
    );
  }
}

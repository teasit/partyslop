// Which test files a change can affect (used by scripts/test.ts, see docs/dev/testing.md).
//
//   node scripts/test-impact.ts [--base <ref>] [changed files…]   prints the selection and why
//
// The rules, in this order, for every changed file:
//   1. build/test infrastructure (package.json, tsconfig, test/helpers.ts, i18n/, …) → every test
//   2. a test file → that test, and the test of this selection (it lists the browser tests)
//   3. a file of one game (server|client|public/games/<id>/…, shared/games/<id>.ts, its content
//      folder) → the tests of that game: test/<id>.test.ts, tests importing the game's modules,
//      tests naming it (gameId: '<id>'), plus the every-game tests limited to it (TEST_GAMES)
//   4. documentation and tooling (*.md, docs/, .vscode/ …) → nothing
//   5. other code (server/, shared/, client/ …) → every test that loads it: through its imports,
//      and through the server it starts (test/helpers.ts → server/index.ts → every game);
//      client/ also runs the tests in a browser (// test-impact: browser)
//   6. other files in public/ (CSS, pictures, pages) → the delivery tests and the browser tests
//   7. anything else → every test (better safe)
// The type check (npm run build) still covers everything – it runs before every selection.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Changes here can affect any test. */
const EVERYTHING: RegExp[] = [
  /^package(-lock)?\.json$/,
  /^tsconfig[\w.]*\.json$/,
  /^(client|test)\/tsconfig\.json$/,
  /^test\/helpers\.ts$/,
  /^test\/fixtures\//,
  /^scripts\/test(-impact)?\.ts$/,
  /^scripts\/build-web\.ts$/,
  /^\.github\/workflows\/tests\.yml$/,
  /^i18n\//,
  /^mounts\//,
  /^types\//,
];

/** No test looks at these. */
const NOTHING: RegExp[] = [
  /\.md$/,
  /^docs\/(?!partyslop\.svg$)/,
  /^\.vscode\//,
  /^\.devcontainer/,
  /^\.github\//,
  /^\.claude\//,
  /^LICENSE$/,
  /^Dockerfile$/,
  /^docker-/,
  /^\.dockerignore$/,
  /^\.gitignore$/,
  /^\.prettier/,
  /^\.?release-please/,
  /^scripts\/[\w-]+\.sh$/,
];

/** What public/ (outside the game folders) and the social preview can break – and the browser tests. */
const DELIVERY_TESTS = ['e2e', 'platform', 'ui-icons'];

/** Knows the other tests by name: a new, renamed or deleted one can break it. */
const SELECTION_TEST = 'test/test-impact.test.ts';

const CODE = /\.(ts|tsx|js|mjs)$/;

const sh = (args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Files changed against `base` (committed, staged, unstaged and new); null if git can't tell. */
export function changedFiles(base?: string): string[] | null {
  try {
    let ref = base;
    if (!ref) {
      for (const cand of ['origin/main', 'main']) {
        try {
          ref = sh(['merge-base', 'HEAD', cand]).trim();
          break;
        } catch {
          // next candidate
        }
      }
    }
    if (!ref) return null;
    const out = [
      sh(['diff', '--name-only', ref]),
      sh(['ls-files', '--others', '--exclude-standard']),
    ].join('\n');
    return [...new Set(out.split('\n').filter(Boolean))].sort();
  } catch {
    return null;
  }
}

function walk(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(rel, out);
    else if (CODE.test(e.name)) out.push(rel);
  }
  return out;
}

/** The import graph of the repository's TypeScript (static imports, literal dynamic imports). */
export class Graph {
  files: string[];
  deps = new Map<string, Set<string>>();
  games: string[];
  #src = new Map<string, string>();

  constructor() {
    this.files = ['server', 'shared', 'client', 'scripts', 'test', 'types'].flatMap((d) => walk(d));
    this.games = fs
      .readdirSync(path.join(ROOT, 'server/games'), { withFileTypes: true })
      .filter(
        (e) =>
          e.isDirectory() && fs.existsSync(path.join(ROOT, 'server/games', e.name, 'index.ts')),
      )
      .map((e) => e.name)
      .sort();
    const known = new Set(this.files);
    for (const f of this.files) {
      const src = this.source(f);
      const set = new Set<string>();
      const specs = [
        ...src.matchAll(/\bfrom\s*['"]([^'"\n]+)['"]/g),
        ...src.matchAll(/\bimport\s*['"]([^'"\n]+)['"]/g),
        ...src.matchAll(/\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g),
      ].map((m) => m[1]);
      for (const spec of specs) {
        const r = resolve(f, spec, known);
        if (r) set.add(r);
      }
      this.deps.set(f, set);
    }
    // the folder registry loads every game: server/games/index.ts → server/games/<id>/index.ts
    const reg = this.deps.get('server/games/index.ts');
    if (reg) for (const g of this.games) reg.add(`server/games/${g}/index.ts`);
  }

  source(f: string): string {
    let s = this.#src.get(f);
    if (s === undefined) {
      try {
        s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      } catch {
        s = '';
      }
      this.#src.set(f, s);
    }
    return s;
  }

  /** The game a file belongs to (null for shared code). */
  gameOf(f: string): string | null {
    const m =
      f.match(/^(?:server|client|public)\/games\/([\w-]+)\//) ||
      f.match(/^shared\/games\/([\w-]+)(?:\.tsx?|\/)/);
    return m && this.games.includes(m[1]) ? m[1] : null;
  }

  /** Everything a test loads when it runs: its imports and the server it starts. */
  runtimeClosure(test: string): Set<string> {
    const seen = new Set<string>();
    const stack = [test];
    while (stack.length) {
      const f = stack.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const d of this.deps.get(f) || []) stack.push(d);
      // the harness starts the real server as a child process
      if (f === 'test/helpers.ts') stack.push('server/index.ts');
    }
    return seen;
  }

  /**
   * The games a file uses directly: its own imports into game folders (and what those import),
   * without following shared code into the games it wires up (server/botbrain.ts → every bot).
   */
  gamesUsedBy(start: string): Set<string> {
    const out = new Set<string>();
    const seen = new Set<string>();
    const stack = [start];
    while (stack.length) {
      const f = stack.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      const g = this.gameOf(f);
      if (g) out.add(g);
      for (const d of this.deps.get(f) || []) {
        if (f !== start && !g && this.gameOf(d)) continue;
        if (f === 'server/games/index.ts') continue;
        stack.push(d);
      }
    }
    return out;
  }
}

function resolve(from: string, spec: string, known: Set<string>): string | null {
  let base: string;
  if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(from), spec);
  else if (spec.startsWith('/js/')) base = `client${spec}`;
  else if (spec.startsWith('/games/')) base = `client${spec}`;
  else if (spec.startsWith('/shared/')) base = spec.slice(1);
  else return null;
  const noExt = base.replace(/\.(js|ts|tsx|mjs)$/, '');
  for (const c of [base, `${noExt}.ts`, `${noExt}.tsx`, `${noExt}.js`, `${noExt}/index.ts`])
    if (known.has(c)) return c;
  return null;
}

export interface TestInfo {
  file: string;
  /** games this test is about (file name, imports, gameId: '<id>' in the code, a marker) */
  games: Set<string>;
  /** "// test-impact: every-game": runs for any game change, limited by TEST_GAMES */
  everyGame: boolean;
  /** "// test-impact: browser": loads the built pages – runs for any client/ or public/ change */
  browser: boolean;
}

export function testInfos(g: Graph): TestInfo[] {
  return g.files
    .filter((f) => /^test\/[\w-]+\.test\.ts$/.test(f))
    .map((file) => {
      const src = g.source(file);
      const games = g.gamesUsedBy(file);
      const own = file.match(/^test\/([\w-]+)\.test\.ts$/)![1];
      if (g.games.includes(own)) games.add(own);
      for (const line of src.split('\n')) {
        if (!/game/i.test(line)) continue;
        for (const m of line.matchAll(/['"`/]([a-z0-9]+)['"`/]/g))
          if (g.games.includes(m[1])) games.add(m[1]);
      }
      const marker = src.match(/^\/\/ test-impact:(.*)$/m)?.[1] || '';
      for (const m of marker.matchAll(/games=([\w,]+)/g))
        for (const id of m[1].split(',')) games.add(id);
      return {
        file,
        games,
        everyGame: /\bevery-game\b/.test(marker),
        browser: /\bbrowser\b/.test(marker),
      };
    });
}

export interface Selection {
  /** every test runs */
  all: boolean;
  /** why every test runs */
  allBecause: string[];
  /** test file → reasons */
  files: Map<string, Set<string>>;
  /** test file → the games to limit it to (TEST_GAMES); absent = no limit */
  limit: Map<string, Set<string>>;
  changed: string[];
}

/** The test files `changed` can affect. */
export function select(changed: string[], g = new Graph()): Selection {
  const tests = testInfos(g);
  const sel: Selection = {
    all: false,
    allBecause: [],
    files: new Map(),
    limit: new Map(),
    changed,
  };
  const add = (file: string, why: string) => {
    if (!sel.files.has(file)) sel.files.set(file, new Set());
    sel.files.get(file)!.add(why);
  };
  const unlimited = new Set<string>();
  const changedGames = new Map<string, string>();
  const contentDirs = new Map<string, string[]>();

  for (const f of changed) {
    if (EVERYTHING.some((r) => r.test(f))) {
      sel.allBecause.push(f);
      continue;
    }
    if (/^test\/[\w-]+\.test\.ts$/.test(f)) {
      add(SELECTION_TEST, f);
      unlimited.add(SELECTION_TEST);
      if (fs.existsSync(path.join(ROOT, f))) {
        add(f, 'changed');
        unlimited.add(f);
      }
      continue;
    }
    const game = g.gameOf(f);
    if (game) {
      if (!changedGames.has(game)) changedGames.set(game, f);
      continue;
    }
    const content = f.match(/^content\/[\w-]+\/([\w-]+)\//);
    if (content) {
      const folder = content[1];
      let users = contentDirs.get(folder);
      if (!users) {
        const re = new RegExp(`['"/]${folder}['"/]`);
        users = g.games.filter((id) =>
          g.files.some(
            (x) => g.gameOf(x) === id && x.startsWith('server/') && re.test(g.source(x)),
          ),
        );
        contentDirs.set(folder, users);
      }
      if (!users.length) sel.allBecause.push(f);
      for (const id of users) if (!changedGames.has(id)) changedGames.set(id, f);
      continue;
    }
    if (NOTHING.some((r) => r.test(f))) continue;
    if (CODE.test(f) && /^(server|shared|client|scripts)\//.test(f)) {
      if (!fs.existsSync(path.join(ROOT, f))) {
        sel.allBecause.push(`${f} (deleted)`);
        continue;
      }
      for (const t of tests)
        if (g.runtimeClosure(t.file).has(f)) {
          add(t.file, f);
          unlimited.add(t.file);
        }
      if (/^client\//.test(f))
        for (const t of tests)
          if (t.browser) {
            add(t.file, f);
            unlimited.add(t.file);
          }
      continue;
    }
    if (/^public\//.test(f) || f === 'docs/partyslop.svg') {
      for (const t of tests)
        if (t.browser || DELIVERY_TESTS.includes(t.file.replace(/^test\/|\.test\.ts$/g, ''))) {
          add(t.file, f);
          unlimited.add(t.file);
        }
      continue;
    }
    sel.allBecause.push(f);
  }

  // a game that imports another game's modules is affected by its changes too
  for (const id of g.games) {
    if (changedGames.has(id)) continue;
    const uses = new Set<string>();
    for (const x of g.files) if (g.gameOf(x) === id) for (const u of g.gamesUsedBy(x)) uses.add(u);
    for (const u of uses)
      if (u !== id && changedGames.has(u)) {
        changedGames.set(id, `uses ${u}`);
        break;
      }
  }

  for (const [game, why] of changedGames) {
    for (const t of tests) {
      if (t.games.has(game)) {
        add(t.file, `game ${game} (${why})`);
        unlimited.add(t.file);
      } else if (t.everyGame) {
        add(t.file, `game ${game} (${why})`);
        if (!sel.limit.has(t.file)) sel.limit.set(t.file, new Set());
        sel.limit.get(t.file)!.add(game);
      }
    }
  }
  for (const f of unlimited) sel.limit.delete(f);
  sel.all = sel.allBecause.length > 0;
  return sel;
}

export interface Plan {
  /** every test file */
  every: string[];
  /** the test files to run → why (no reasons when every test runs) */
  run: Map<string, string[]>;
  /** test file → the games to limit it to (TEST_GAMES) */
  limit: Map<string, Set<string>>;
  /** false: every test runs (--all, infrastructure changed, git can't tell …) */
  selected: boolean;
  /** what was compared and what runs, in one line */
  headline: string;
}

/**
 * The test files to run: all of them, or those the changes against `base` can affect
 * (`changed`: these changed files instead of asking git).
 */
export function plan(
  opts: { all?: boolean; base?: string; changed?: string[] } = {},
  g = new Graph(),
): Plan {
  const every = testInfos(g).map((t) => t.file);
  const everything = (headline: string): Plan => ({
    every,
    run: new Map(every.map((f) => [f, []])),
    limit: new Map(),
    selected: false,
    headline,
  });
  if (opts.all) return everything(`every test (${every.length} files)`);
  const changed = opts.changed ?? changedFiles(opts.base);
  if (!changed)
    return everything(`git cannot tell what changed → every test (${every.length} files)`);
  if (!changed.length)
    return everything(
      `no changes against ${opts.base || 'origin/main'} → every test (${every.length} files)`,
    );
  const sel = select(changed, g);
  if (sel.all) {
    const why = sel.allBecause.slice(0, 5).join(', ') + (sel.allBecause.length > 5 ? ' …' : '');
    return everything(
      `${changed.length} changed file(s) → every test (${every.length} files), because of ${why}`,
    );
  }
  return {
    every,
    run: new Map([...sel.files].sort().map(([f, why]) => [f, [...why]])),
    limit: sel.limit,
    selected: true,
    headline: `${changed.length} changed file(s) → ${sel.files.size} of ${every.length} test files`,
  };
}

/**
 * Measured seconds per test file on GitHub's runners (scripts/test-times.json). Only for planning:
 * a file that is not listed yet counts as UNKNOWN_S. Refresh: node scripts/test.ts --all --save-times
 */
export const TIMES: Record<string, number> = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'scripts/test-times.json'), 'utf8'),
);
const UNKNOWN_S = 10;

/** About how long a file takes, in seconds – less when TEST_GAMES limits it to a few games. */
export function seconds(file: string, limit?: Set<string>): number {
  const s = TIMES[file] ?? UNKNOWN_S;
  return limit ? Math.min(s, 5 + 5 * limit.size) : s;
}

/** The quick checks run every selected file up to this long … */
const QUICK_S = 20;
/** … and up to this many longer ones that are about the change itself, up to OWN_S each. */
const QUICK_OWN = 4;
const OWN_S = 75;

/**
 * Always part of the quick checks when there is anything to test: bots play every game (demo),
 * the server delivers its pages, and the rules every game has to keep.
 */
const SMOKE = ['demo', 'platform', 'games', 'channels', 'web-build', 'keys'].map(
  (n) => `test/${n}.test.ts`,
);

/**
 * The part of a plan a pull request waits for (the required check "Tests passed"): the smoke
 * tests, every short test, and the changed games' own and the changed tests even when they are
 * longer. The rest runs too, but does not hold up the merge – see docs/dev/testing.md.
 */
export function quick(p: Plan): Plan {
  if (!p.run.size) return p;
  const own = new Set(
    [...p.run]
      .filter(
        ([f, why]) =>
          why.includes('changed') ||
          why.some((w) => w.startsWith(`game ${f.replace(/^test\/|\.test\.ts$/g, '')} (`)),
      )
      .map(([f]) => f)
      .filter((f) => seconds(f, p.limit.get(f)) > QUICK_S && seconds(f) <= OWN_S)
      .slice(0, QUICK_OWN),
  );
  const run = new Map(
    [...p.run].filter(
      ([f]) => own.has(f) || SMOKE.includes(f) || seconds(f, p.limit.get(f)) <= QUICK_S,
    ),
  );
  for (const f of SMOKE) if (p.every.includes(f) && !run.has(f)) run.set(f, ['smoke test']);
  return { ...p, run, headline: `${p.headline}; quick checks: ${run.size} files` };
}

/** Part `index` (1 … count) of the files, split so that all parts take about as long. */
export function shard(p: Plan, index: number, count: number): string[] {
  const parts = Array.from({ length: count }, () => ({ s: 0, files: [] as string[] }));
  const time = (f: string) => seconds(f, p.limit.get(f));
  for (const f of [...p.run.keys()].sort((a, b) => time(b) - time(a) || (a < b ? -1 : 1))) {
    const least = parts.reduce((a, b) => (b.s < a.s ? b : a));
    least.files.push(f);
    least.s += time(f);
  }
  return parts[index - 1].files;
}

/** How many CI jobs the plan is worth: about 5 minutes of tests each, at most 8. */
export function shardCount(p: Plan): number {
  const total = [...p.run.keys()].reduce((n, f) => n + seconds(f, p.limit.get(f)), 0);
  return Math.min(8, Math.ceil(total / 300));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const bi = args.indexOf('--base');
  const base = bi >= 0 ? args.splice(bi, 2)[1] : undefined;
  const changed = args.length ? args : changedFiles(base);
  if (!changed) {
    console.log('git cannot tell what changed → every test');
    process.exit(0);
  }
  const sel = select(changed);
  console.log(`${changed.length} changed file(s)`);
  if (sel.all) console.log(`→ every test, because of: ${sel.allBecause.join(', ')}`);
  else
    for (const [f, why] of [...sel.files].sort()) {
      const lim = sel.limit.get(f);
      console.log(
        `${f}${lim ? ` [TEST_GAMES=${[...lim].join(',')}]` : ''}\n    ${[...why].join('\n    ')}`,
      );
    }
}

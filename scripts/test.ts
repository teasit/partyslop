// The test runner behind npm test (see docs/dev/testing.md):
//
//   node scripts/test.ts                 the tests the changes against origin/main can affect
//   node scripts/test.ts --all           every test
//   node scripts/test.ts --base <ref>    changes against <ref> (CI: the pull request's base)
//   node scripts/test.ts --list          only show the selection and why
//   node scripts/test.ts --quick         only the part a pull request waits for
//   node scripts/test.ts --shard 2/8     only this part of the selection (CI: one job per part)
//   node scripts/test.ts --shards        how many parts CI makes (.github/workflows/tests.yml)
//   node scripts/test.ts --all --save-times   measure again: scripts/test-times.json
//   node scripts/test.ts -j 4            at most 4 test files at once (default: CPU cores)
//   node scripts/test.ts test/quiz.test.ts …   exactly these files
//
// Every test file runs in its own process (node --test), several side by side – each starts its
// own server on free ports with its own temp folders, so they don't share anything. The slowest
// files start first (durations of the last run: node_modules/.cache/partyslop/test-times.json).
// Output of a file is shown when it fails; TEST_VERBOSE=1 shows all of it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Graph,
  plan,
  quick,
  seconds,
  shard,
  shardCount,
  TIMES as TIMES_CI,
  type Plan,
} from './test-impact.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIMES = path.join(ROOT, 'node_modules/.cache/partyslop/test-times.json');

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? (args.splice(i, 1), true) : false;
};
const option = (...names: string[]) => {
  for (const name of names) {
    const i = args.indexOf(name);
    if (i >= 0) return args.splice(i, 2)[1];
  }
  return undefined;
};
const all = flag('--all');
const listOnly = flag('--list');
const quickOnly = flag('--quick');
const ciShards = flag('--shards');
const saveTimes = flag('--save-times');
const part = option('--shard')?.match(/^(\d+)\/(\d+)$/);
const base = option('--base') ?? process.env.TEST_BASE;
const jobs = Math.max(1, Number(option('-j', '--jobs')) || os.availableParallelism());
const verbose = !!process.env.TEST_VERBOSE;
const graph = new Graph();

/**
 * --shards: the CI jobs as the output `shards` (a JSON list of numbers, to $GITHUB_OUTPUT or
 * printed), plus a table of what runs and why for the run's summary page.
 */
function writeShards(p: Plan) {
  const list = Array.from({ length: shardCount(p) }, (_, i) => i + 1);
  const line = `shards=${JSON.stringify(list)}`;
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, line + '\n');
  else console.log(line);
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  let md = `### ${p.run.size} of ${p.every.length} test files run\n\n${cell(p.headline)}\n\n`;
  if (p.selected && p.run.size) {
    md += '| test file | why |\n| --- | --- |\n';
    for (const [f, why] of p.run) {
      const lim = p.limit.get(f);
      md += `| \`${f}\`${lim ? ` (only ${[...lim].join(', ')})` : ''} | ${cell(why.join(', '))} |\n`;
    }
  }
  const skipped = p.every.filter((f) => !p.run.has(f));
  if (skipped.length)
    md += `\nNot affected, skipped: ${skipped.map((f) => f.replace(/^test\/|\.test\.ts$/g, '')).join(', ')}\n`;
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

/** test file → TEST_GAMES (only for every-game tests that run for a game change alone) */
let limits = new Map<string, Set<string>>();
let files: string[];

if (args.length) {
  files = args.map((a) => path.relative(ROOT, path.resolve(a)).split(path.sep).join('/'));
  console.log(`${files.length} test file(s) as given`);
} else {
  const whole = plan({ all, base }, graph);
  const p = quickOnly ? quick(whole) : whole;
  files = part ? shard(p, Number(part[1]), Number(part[2])) : [...p.run.keys()];
  limits = p.limit;
  console.log(p.headline + (p.selected ? ' (npm run test:all runs all of them)' : ''));
  if (part) console.log(`part ${part[0]}: ${files.join(' ')}`);
  else if (p.selected)
    for (const [f, why] of p.run) {
      const lim = limits.get(f);
      console.log(
        `  ${f}${lim ? ` [only ${[...lim].join(', ')}]` : ''} ← ${why.slice(0, 3).join(', ')}` +
          (why.length > 3 ? ` +${why.length - 3}` : ''),
      );
    }
  if (ciShards) {
    writeShards(p);
    process.exit(0);
  }
}
if (listOnly || !files.length) {
  if (!files.length) console.log('nothing to test');
  process.exit(0);
}

let times: Record<string, number> = {};
try {
  times = JSON.parse(fs.readFileSync(TIMES, 'utf8'));
} catch {
  // first run: the times measured on CI
}
const weight = (f: string) => times[f] ?? seconds(f, limits.get(f));
const queue = [...files].sort((a, b) => weight(b) - weight(a));

interface Result {
  file: string;
  ok: boolean;
  ms: number;
  out: string;
}

function run(file: string): Promise<Result> {
  const t0 = Date.now();
  const lim = limits.get(file);
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['--test', '--test-reporter=spec', file], {
      cwd: ROOT,
      env: { ...process.env, ...(lim ? { TEST_GAMES: [...lim].join(',') } : {}), FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ file, ok: code === 0, ms: Date.now() - t0, out }));
  });
}

const t0 = Date.now();
const results: Result[] = [];
const width = Math.max(...files.map((f) => f.length));
let running = 0;
await new Promise<void>((done) => {
  const next = () => {
    if (!queue.length && !running) return done();
    while (running < jobs && queue.length) {
      const f = queue.shift()!;
      running++;
      void run(f).then((r) => {
        running--;
        results.push(r);
        const secs = (r.ms / 1000).toFixed(1).padStart(6);
        console.log(`${r.ok ? '✔' : '✖'} ${r.file.padEnd(width)} ${secs} s`);
        if (!r.ok || verbose) console.log(r.out.replace(/^/gm, '    '));
        next();
      });
    }
  };
  next();
});

// remember the durations for the order of the next run
try {
  fs.mkdirSync(path.dirname(TIMES), { recursive: true });
  for (const r of results) if (r.ok) times[r.file] = r.ms / 1000;
  fs.writeFileSync(TIMES, JSON.stringify(times, null, 1));
} catch {
  // read-only node_modules: no ordering next time, that's all
}

if (saveTimes) {
  const measured = Object.fromEntries(
    results
      .filter((r) => r.ok && !limits.has(r.file))
      .map((r) => [r.file, Math.max(1, Math.round(r.ms / 1000))]),
  );
  // tests that are gone drop out
  const known = Object.entries({ ...TIMES_CI, ...measured }).filter(([f]) =>
    fs.existsSync(path.join(ROOT, f)),
  );
  fs.writeFileSync(
    path.join(ROOT, 'scripts/test-times.json'),
    JSON.stringify(Object.fromEntries(known.sort(([a], [b]) => (a < b ? -1 : 1))), null, 2) + '\n',
  );
}

const failed = results.filter((r) => !r.ok);
const count = (re: RegExp) => results.reduce((n, r) => n + Number(r.out.match(re)?.[1] ?? 0), 0);
const total = ((Date.now() - t0) / 1000).toFixed(1);
console.log(
  `\n${results.length} files, ${count(/^ℹ tests (\d+)/m)} tests: ${count(/^ℹ pass (\d+)/m)} passed, ` +
    `${count(/^ℹ fail (\d+)/m)} failed, ${count(/^ℹ skipped (\d+)/m)} skipped – ${total} s with ${jobs} at once`,
);
if (failed.length) {
  // on CI: the failed files as annotations on the run's page
  if (process.env.GITHUB_ACTIONS)
    for (const r of failed) console.log(`::error file=${r.file},title=${r.file}::failed`);
  console.log(`failed: ${failed.map((r) => r.file).join(' ')}`);
  process.exit(1);
}

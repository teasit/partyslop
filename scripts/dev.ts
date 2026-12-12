// Development: rebuilds the browser code on every change (esbuild watch → dist/web, see
// scripts/build-web.ts), type-checks it (tsc --watch, errors only) and runs the server with
// node --watch (restarts on changes; Node runs the .ts files directly). A reload in the browser
// picks up the new build – the server re-reads dist/web/manifest.json.
//   npm run dev                 → server + client watch
//   npm run dev -- --inspect    → the same with the Node debugger on port 9229
// A new game folder (client/games/<id>/) needs a restart of npm run dev (the entry points are
// collected at the start). VS Code's launch configurations do the same with breakpoints.
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchWeb } from './build-web.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TSC = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const inspect = process.argv.includes('--inspect') ? ['--inspect=0.0.0.0:9229'] : [];

const stopWeb = await watchWeb();
const children: ChildProcess[] = [
  spawn(process.execPath, [TSC, '-p', 'client', '--watch', '--preserveWatchOutput'], {
    cwd: ROOT,
    stdio: 'inherit',
  }),
  spawn(process.execPath, [...inspect, '--watch', 'server/index.ts'], {
    cwd: ROOT,
    stdio: 'inherit',
  }),
];

async function stop() {
  for (const c of children) c.kill('SIGTERM');
  await stopWeb();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children)
  c.on('exit', (code) => {
    if (code) void stop();
  });

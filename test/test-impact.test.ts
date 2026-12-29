// 🎯 The test selection of npm test (scripts/test-impact.ts): a game's change runs that game's
// tests, shared code runs everything that loads it, docs run nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph, plan, quick, select, shard, shardCount } from '../scripts/test-impact.ts';

const g = new Graph();
const pick = (...changed: string[]) => select(changed, g);
const names = (s: ReturnType<typeof select>) =>
  [...s.files.keys()].map((f) => f.replace(/^test\/|\.test\.ts$/g, ''));

test('test impact: a change in one game runs its tests, not the other games', () => {
  const s = pick('server/games/snake/index.ts', 'client/games/snake/player.ts');
  assert.equal(s.all, false);
  const n = names(s);
  assert.ok(n.includes('snake'));
  for (const other of ['quiz', 'blast', 'tanks', 'e2e', 'mutter'])
    assert.ok(!n.includes(other), `${other} is not affected: ${n}`);
  // the tests over every game run for snake only
  assert.deepEqual([...s.limit.get('test/demo.test.ts')!], ['snake']);
  for (const part of ['test/browser-previews-1.test.ts', 'test/browser-previews-2.test.ts'])
    assert.deepEqual([...s.limit.get(part)!], ['snake']);
});

test('test impact: tests that name a game (gameId: …) run for it', () => {
  const n = names(pick('server/games/taboo/index.ts'));
  assert.ok(n.includes('e2e') || n.includes('games'), String(n));
  assert.ok(!n.includes('snake'));
});

test('test impact: shared code runs every test that loads it – also through the server', () => {
  const n = names(pick('server/room.ts'));
  for (const t of ['e2e', 'snake', 'blast', 'demo', 'lobbies']) assert.ok(n.includes(t), t);
  assert.ok(!n.includes('attention'), 'a pure client unit test does not load the server');
  const base = names(pick('server/games/base.ts'));
  assert.ok(base.includes('e2e') && base.includes('snake'), 'the game base class is shared code');
});

test('test impact: client code runs the browser tests and its unit tests', () => {
  const browser = [
    'browser',
    'browser-accounts',
    'browser-achievements',
    'browser-back',
    'browser-character',
    'browser-emoji',
    'browser-geo',
    'browser-halbe',
    'browser-kanu',
    'browser-kart',
    'browser-lobby',
    'browser-models',
    'browser-music',
    'browser-owner',
    'browser-pairing',
    'browser-party',
    'browser-previews-1',
    'browser-previews-2',
    'browser-rope',
    'browser-scooter',
    'browser-selfie',
    'browser-ships',
    'browser-stages',
    'browser-tablet',
    'browser-transfer',
    'pad-menu',
  ];
  assert.deepEqual(names(pick('client/js/common/attention.ts')).sort(), ['attention', ...browser]);
  // public/ too: the pages, the stylesheets (with the delivery tests)
  const pub = names(pick('public/css/pixel.css'));
  for (const t of [...browser, 'e2e', 'platform', 'ui-icons']) assert.ok(pub.includes(t), t);
});

test('test impact: a changed, new or deleted test also runs this one, which lists them', () => {
  assert.deepEqual(names(pick('test/snake.test.ts')).sort(), ['snake', 'test-impact']);
  assert.deepEqual(names(pick('test/no-longer-there.test.ts')), ['test-impact']);
});

test('test impact: content folders belong to the games that read them', () => {
  const n = names(pick('content/de/wortverbot/de.txt'));
  assert.ok(!n.includes('snake') && !n.includes('blast'), String(n));
  assert.ok(pick('content/de/wortverbot/de.txt').limit.get('test/demo.test.ts')?.has('taboo'));
});

test('test impact: docs run nothing, infrastructure runs everything', () => {
  assert.equal(pick('docs/development.md', 'README.md', '.vscode/tasks.json').files.size, 0);
  assert.equal(pick('package.json').all, true);
  assert.equal(pick('test/helpers.ts').all, true);
  assert.equal(pick('some/new/thing.txt').all, true, 'unknown files: better safe');
  assert.equal(pick('docs/partyslop.svg').files.has('test/platform.test.ts'), true);
});

test('test impact: the CI parts run every selected test exactly once', () => {
  for (const p of [plan({ all: true }, g), plan({ changed: ['server/games/snake/index.ts'] }, g)]) {
    const n = shardCount(p);
    assert.ok(n >= 1 && n <= 8, String(n));
    const parts = Array.from({ length: n }, (_, i) => shard(p, i + 1, n));
    assert.deepEqual(parts.flat().sort(), [...p.run.keys()].sort());
    assert.ok(parts.every((files) => files.length));
  }
  assert.equal(shardCount(plan({ all: true }, g)), 8);
  assert.equal(shardCount(plan({ changed: ['README.md'] }, g)), 0, 'docs start no test job');
});

test('test impact: a pull request waits for the quick checks only', () => {
  const part = (...changed: string[]) => {
    const p = plan({ changed }, g);
    const q = quick(p);
    return { q, n: [...q.run.keys()].map((f) => f.replace(/^test\/|\.test\.ts$/g, '')) };
  };
  const smoke = ['demo', 'platform', 'games', 'channels', 'web-build', 'keys'];
  // a game: its own test although it plays a whole round, its previews, bots playing it
  const snake = part('server/games/snake/index.ts');
  for (const t of ['snake', 'browser-previews-1', ...smoke]) assert.ok(snake.n.includes(t), t);
  assert.deepEqual([...snake.q.limit.get('test/demo.test.ts')!], ['snake']);
  // shared code: the short tests of all it can affect, not the minutes-long ones
  const core = part('server/room.ts');
  for (const t of ['memory', 'reconnect', ...smoke]) assert.ok(core.n.includes(t), t);
  for (const t of ['snake', 'browser-models']) assert.ok(!core.n.includes(t), t);
  // even a changed test does not hold up the merge for minutes
  assert.ok(part('test/snake.test.ts').n.includes('snake'));
  assert.ok(!part('test/browser-models.test.ts').n.includes('browser-models'));
  // docs: nothing to wait for
  assert.equal(part('README.md').q.run.size, 0);
});

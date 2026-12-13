// 🛂 What a pull request needs before it may merge (scripts/pr-policy.ts): which PRs the Core
// review asks Claude about, which pass on their own, and which Dependabot updates auto-merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classify,
  dependabotMerge,
  type PrCommit,
  type PrFile,
  type PrInfo,
} from '../scripts/pr-policy.ts';

const mod = (filename: string): PrFile => ({ filename, status: 'modified' });
const add = (filename: string): PrFile => ({ filename, status: 'added' });
const by = (author: string, n = 1): PrCommit[] =>
  Array.from({ length: n }, () => ({ author, verified: true }));

const pr = (files: PrFile[], over: Partial<PrInfo> = {}): PrInfo => ({
  author: 'teasit',
  association: 'OWNER',
  headRef: 'feat/x',
  draft: false,
  files,
  commits: by('teasit'),
  trusted: [],
  ...over,
});

test('pr policy: a game in its own files passes without a review', () => {
  const v = classify(
    pr([
      add('server/games/kegeln/index.ts'),
      add('server/games/kegeln/i18n/de.json'),
      add('client/games/kegeln/host.tsx'),
      add('shared/games/kegeln.ts'),
      add('public/games/kegeln/kegeln.css'),
      add('public/img/games/kegeln.svg'),
      add('scripts/game-icons/kegeln.ts'),
      add('docs/games/kegeln.md'),
      add('content/de/kegeln/words.txt'),
      add('test/kegeln.test.ts'),
    ]),
  );
  assert.equal(v.mode, 'game-only');
  assert.deepEqual(v.games, ['kegeln']);
});

test('pr policy: shared code, the kit and the game registry need a review', () => {
  for (const f of [
    'client/js/ui/components.tsx',
    'client/js/common/audio.ts',
    'server/kit/loop.ts',
    'server/games/base.ts',
    'server/games/index.ts',
    'server/games/README.md',
    'shared/games/common.ts',
    'shared/protocol.ts',
    'package.json',
    '.github/workflows/tests.yml',
    'scripts/pr-policy.ts',
    'AGENTS.md',
    'README.md',
    'content/shop/hat.json',
  ]) {
    const v = classify(pr([mod('client/games/snake/host.tsx'), mod(f)]));
    assert.equal(v.mode, 'review', f);
    assert.match(v.reason, new RegExp(f.replace(/[.]/g, '\\.')));
  }
});

test('pr policy: a changed or deleted test always needs a review, a new game test does not', () => {
  assert.equal(classify(pr([mod('test/snake.test.ts')])).mode, 'review');
  assert.equal(
    classify(pr([{ filename: 'test/snake.test.ts', status: 'removed' }])).mode,
    'review',
  );
  assert.equal(classify(pr([add('test/helpers.ts')])).mode, 'review');
  assert.equal(classify(pr([add('test/kegeln.test.ts')])).mode, 'game-only');
  // moving shared code into a game folder hides it from the other games
  const moved: PrFile = {
    filename: 'client/games/snake/timer.ts',
    status: 'renamed',
    previous_filename: 'client/js/ui/time.ts',
  };
  assert.equal(classify(pr([moved])).mode, 'review');
});

test('pr policy: drafts wait, outsiders go to the owner, trusted users get Claude', () => {
  const core = [mod('client/js/ui/components.tsx')];
  assert.equal(classify(pr(core, { draft: true })).mode, 'draft');
  assert.equal(
    classify(pr([mod('client/games/snake/host.tsx')], { draft: true })).mode,
    'game-only',
  );
  const stranger = { author: 'someone', association: 'CONTRIBUTOR', commits: by('someone') };
  assert.equal(classify(pr(core, stranger)).mode, 'outsider');
  assert.equal(classify(pr(core, { ...stranger, trusted: ['Someone'] })).mode, 'review');
  assert.equal(classify(pr(core, { author: 'sim0n', association: 'COLLABORATOR' })).mode, 'review');
});

test('pr policy: the release PR passes – only with its own files and commits', () => {
  const release = {
    author: 'partyslop-release[bot]',
    association: 'NONE',
    headRef: 'release-please--branches--main',
    commits: by('partyslop-release[bot]'),
  };
  const files = [mod('CHANGELOG.md'), mod('package.json'), mod('.release-please-manifest.json')];
  assert.equal(classify(pr(files, release)).mode, 'release');
  // anything else in it, or a commit someone else pushed onto the branch: reviewed like any PR
  assert.notEqual(classify(pr([...files, mod('server/room.ts')], release)).mode, 'release');
  const pushed = { ...release, commits: [...by('partyslop-release[bot]'), ...by('teasit')] };
  assert.notEqual(classify(pr(files, pushed)).mode, 'release');
  const unsigned = { ...release, commits: [{ author: 'partyslop-release[bot]', verified: false }] };
  assert.notEqual(classify(pr(files, unsigned)).mode, 'release');
  // a branch with that name from somebody else
  assert.notEqual(
    classify(pr(files, { ...release, author: 'teasit', commits: by('teasit') })).mode,
    'release',
  );
});

test('pr policy: Dependabot updates pass – only with its own files and commits', () => {
  const bot = {
    author: 'dependabot[bot]',
    association: 'NONE',
    headRef: 'dependabot/npm_and_yarn/ws-8.18.3',
    commits: by('dependabot[bot]', 2),
  };
  assert.equal(
    classify(pr([mod('package.json'), mod('package-lock.json')], bot)).mode,
    'dependabot',
  );
  assert.equal(
    classify(
      pr([mod('.github/workflows/tests.yml')], { ...bot, headRef: 'dependabot/github_actions/x' }),
    ).mode,
    'dependabot',
  );
  assert.notEqual(
    classify(pr([mod('package.json'), mod('server/room.ts')], bot)).mode,
    'dependabot',
  );
  const pushed = { ...bot, commits: [...by('dependabot[bot]'), ...by('mallory')] };
  assert.notEqual(classify(pr([mod('package.json')], pushed)).mode, 'dependabot');
});

test('pr policy: Dependabot auto-merges patch and minor updates, never major ones', () => {
  const dep = (
    updateType: string | null,
    prevVersion: string | null,
    newVersion: string | null,
  ) => ({
    dependencyName: 'x',
    updateType,
    prevVersion,
    newVersion,
  });
  const patch = dep('version-update:semver-patch', '8.18.0', '8.18.3');
  const minor = dep('version-update:semver-minor', '8.18.0', '8.19.0');
  const major = dep('version-update:semver-major', '8.18.0', '9.0.0');
  assert.equal(dependabotMerge([patch]), true);
  assert.equal(dependabotMerge([minor]), true);
  assert.equal(dependabotMerge([major]), false);
  // below 1.0 a minor step may break: 0.1 → 0.2 waits for a maintainer, 0.1.0 → 0.1.1 doesn't
  assert.equal(dependabotMerge([dep('version-update:semver-minor', '0.1.0', '0.2.0')]), false);
  assert.equal(dependabotMerge([dep('version-update:semver-patch', '0.1.0', '0.1.1')]), true);
  // a group merges only if every update in it may
  assert.equal(dependabotMerge([patch, minor]), true);
  assert.equal(dependabotMerge([patch, major]), false);
  // unknown: a maintainer decides
  assert.equal(dependabotMerge([dep(null, null, null)]), false);
  assert.equal(dependabotMerge([]), false);
});

// What a pull request needs before it may merge (.github/workflows/core-review.yml and
// dependabot-auto-merge.yml, see docs/development.md → Core review):
//
//   classify()        does the Core review have to ask Claude, or does it pass on its own?
//   dependabotMerge() may a Dependabot update merge on its own once the tests pass?
//
//   node scripts/pr-policy.ts classify < pr.json     prints { mode, reason, games }
//
// The workflows run this file from main, never from the pull request: a pull request can't change
// how it is judged itself.

/** One changed file, as the GitHub API lists it (`pulls/N/files`). */
export interface PrFile {
  filename: string;
  status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged';
  previous_filename?: string;
}

/** One commit of the pull request (`pulls/N/commits`), reduced to what is checked here. */
export interface PrCommit {
  author: string | null; // the GitHub account GitHub matched the commit to
  verified: boolean; // signed – GitHub signs the commits of its bots
}

export interface PrInfo {
  author: string;
  /** OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, NONE … (the PR's author_association) */
  association: string;
  headRef: string;
  draft: boolean;
  files: PrFile[];
  commits: PrCommit[];
  /** logins whose pull requests Claude reviews besides owner, members and collaborators */
  trusted: string[];
}

export type Mode =
  | 'game-only' // only a game's own files: passes
  | 'release' // the release-please PR: passes
  | 'dependabot' // a dependency update: passes (merging is dependabot-auto-merge.yml's business)
  | 'draft' // waits until the PR is ready for review
  | 'outsider' // core files from someone Claude doesn't review for: the owner decides
  | 'review'; // Claude reviews it

export interface Verdict {
  mode: Mode;
  reason: string;
  /** the games whose own files changed */
  games: string[];
}

const RELEASE_BOTS = ['partyslop-release[bot]', 'github-actions[bot]'];
const RELEASE_FILES = [
  'CHANGELOG.md',
  'package.json',
  'package-lock.json',
  '.release-please-manifest.json',
];
const DEPENDABOT = 'dependabot[bot]';
const DEPENDABOT_FILE = /^(package(-lock)?\.json|\.github\/workflows\/[\w.-]+\.ya?ml)$/;

/**
 * The game a file belongs to, or null if it is shared. A game's own files are listed in
 * server/games/README.md ("A game consists of …"); content and the player docs belong to the games
 * too. A changed or deleted test is never a game's own: house rule 6 (AGENTS.md).
 */
export function gameOf(f: PrFile): string | null {
  const name = f.filename;
  if (
    f.status === 'renamed' &&
    f.previous_filename &&
    gameOf({ ...f, filename: f.previous_filename, status: 'added' }) === null
  )
    return null; // moved out of shared code
  if (/^test\//.test(name)) {
    const m = name.match(/^test\/([a-z0-9-]+)\.test\.ts$/);
    return m && f.status === 'added' ? m[1] : null;
  }
  const own = [
    /^server\/games\/([a-z0-9-]+)\//,
    /^client\/games\/([a-z0-9-]+)\//,
    /^shared\/games\/([a-z0-9-]+)\.ts$/,
    /^public\/games\/([a-z0-9-]+)\//,
    /^public\/img\/games\/([a-z0-9-]+)\.svg$/,
    /^scripts\/game-icons\/([a-z0-9-]+)\.ts$/,
  ];
  for (const re of own) {
    const m = name.match(re);
    // shared/games/common.ts and the like are shared by every game
    if (m && m[1] !== 'common') return m[1];
  }
  if (/^docs\/games\/[\w-]+\.md$/.test(name)) return 'docs';
  if (/^content\//.test(name) && !/^content\/shop\//.test(name)) return 'content';
  return null;
}

const isGameFile = (f: PrFile) => gameOf(f) !== null;

export function classify(pr: PrInfo): Verdict {
  const games = [
    ...new Set(
      pr.files
        .map(gameOf)
        .filter((g): g is string => g !== null && g !== 'docs' && g !== 'content'),
    ),
  ].sort();
  const names = pr.files.map((f) => f.filename);
  const byBot = (bot: string) =>
    pr.author === bot &&
    pr.commits.length > 0 &&
    pr.commits.every((c) => c.author === bot && c.verified);

  if (
    RELEASE_BOTS.includes(pr.author) &&
    pr.headRef.startsWith('release-please--') &&
    byBot(pr.author) &&
    names.every((n) => RELEASE_FILES.includes(n))
  )
    return { mode: 'release', reason: 'the release-please PR (version, changelog)', games };

  if (
    pr.headRef.startsWith('dependabot/') &&
    byBot(DEPENDABOT) &&
    names.every((n) => DEPENDABOT_FILE.test(n))
  )
    return { mode: 'dependabot', reason: 'a Dependabot update', games };

  const core = pr.files.filter((f) => !isGameFile(f)).map((f) => f.filename);
  if (core.length === 0)
    return { mode: 'game-only', reason: "only games' own files changed", games };

  if (pr.draft) return { mode: 'draft', reason: 'a draft: reviewed once it is ready', games };

  const known =
    ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(pr.association) ||
    pr.trusted.some((t) => t.toLowerCase() === pr.author.toLowerCase());
  const list =
    core.slice(0, 5).join(', ') + (core.length > 5 ? ` and ${core.length - 5} more` : '');
  if (!known)
    return {
      mode: 'outsider',
      reason: `shared files changed (${list}) by an outside contributor`,
      games,
    };
  return { mode: 'review', reason: `shared files changed: ${list}`, games };
}

/** One updated dependency, as dependabot/fetch-metadata lists it (`updated-dependencies-json`). */
export interface DepUpdate {
  dependencyName: string;
  updateType: string | null;
  prevVersion: string | null;
  newVersion: string | null;
}

/**
 * May a Dependabot update merge on its own (auto-merge, once the required checks pass)? Patch and
 * minor updates may; major updates wait for a maintainer. Below 1.0 a minor step can break things
 * (0.1 → 0.2), so there only patch updates may. A grouped update merges only if every one of its
 * dependencies may; one that can't be judged (no type, no versions) waits too.
 */
export function dependabotMerge(deps: DepUpdate[]): boolean {
  const major = (v: string | null) => Number((v || '').replace(/^v/, '').split('.')[0]);
  const ok = (d: DepUpdate) => {
    if (d.updateType === 'version-update:semver-patch') return true;
    if (d.updateType !== 'version-update:semver-minor') return false;
    return major(d.prevVersion) >= 1 && major(d.newVersion) >= 1;
  };
  return deps.length > 0 && deps.every(ok);
}

if (import.meta.main) {
  const cmd = process.argv[2];
  const input = () => new Response(process.stdin as never).text().then((t) => JSON.parse(t));
  if (cmd === 'classify') {
    process.stdout.write(JSON.stringify(classify((await input()) as PrInfo)) + '\n');
  } else if (cmd === 'dependabot-merge') {
    process.stdout.write(dependabotMerge((await input()) as DepUpdate[]) ? 'merge\n' : 'manual\n');
  } else {
    console.error(
      'usage: node scripts/pr-policy.ts classify < pr.json\n' +
        '       node scripts/pr-policy.ts dependabot-merge < updated-dependencies.json',
    );
    process.exit(2);
  }
}

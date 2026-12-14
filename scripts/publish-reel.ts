// Puts the README's promo GIF online: replaces the branch "media" by one new commit that holds only
// the GIF (partyslop.gif) and a note. The README shows the GIF from there, so the GIFs of earlier
// releases don't pile up in the history of main – the branch is always that one commit.
//
//   node scripts/publish-reel.ts shots/reel/readme/partyslop.gif ["what made it"]
//
// Built with git plumbing, so the checkout and its branch stay as they are; pushes to origin.
// `node scripts/demo-reel.ts --readme --publish` makes the reel and calls this, and every release
// does both in .github/workflows/promo-reel.yml. Only node and git: the release job runs it
// without npm ci.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
/** The branch the README's GIF comes from, the file name on it, and its size limit. */
export const MEDIA_BRANCH = 'media',
  MEDIA_GIF = 'partyslop.gif',
  MEDIA_LIMIT = 5 * 1024 * 1024;

const NOTE = `# media

Only the promo GIF the main README shows (\`${MEDIA_GIF}\`). \`scripts/publish-reel.ts\` replaces
this branch with a single new commit – on every release, by \`.github/workflows/promo-reel.yml\`.
Do not commit here.
`;

/** Publishes the GIF; returns the new commit. */
export function publishReel(gifFile: string, made = ''): string {
  const bytes = fs.statSync(gifFile).size;
  if (bytes > MEDIA_LIMIT)
    throw new Error(
      `${gifFile} is ${(bytes / 1024 / 1024).toFixed(1)} MB – the README's GIF stays below ` +
        `${MEDIA_LIMIT / 1024 / 1024} MB (GitHub's image proxy may not show bigger ones); try ` +
        'other moments (--at) or --gif-width 640',
    );
  const git = (args: string[], input?: string) =>
    execFileSync('git', args, { cwd: ROOT, input, encoding: 'utf8' }).trim();
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const gif = git(['hash-object', '-w', gifFile]);
  const note = git(['hash-object', '-w', '--stdin'], NOTE);
  const tree = git(
    ['mktree'],
    `100644 blob ${gif}\t${MEDIA_GIF}\n100644 blob ${note}\tREADME.md\n`,
  );
  const message = `chore(promo): README reel for ${version}${made ? `\n\n${made}` : ''}`;
  const commit = git(['commit-tree', tree, '-m', message]);
  // force: the branch is always one commit – the latest GIF
  git(['push', '--force', 'origin', `${commit}:refs/heads/${MEDIA_BRANCH}`]);
  return commit;
}

if (import.meta.main) {
  const [file, made] = process.argv.slice(2);
  if (!file || !fs.existsSync(file)) {
    console.error('usage: node scripts/publish-reel.ts <gif> ["what made it"]');
    process.exit(1);
  }
  const commit = publishReel(file, made);
  console.log(
    `published ${file} as ${MEDIA_GIF} on the branch ${MEDIA_BRANCH} (${commit.slice(0, 7)})`,
  );
}

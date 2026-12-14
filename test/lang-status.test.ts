// test-impact: every-game
// The language table in the README (scripts/lang-status.ts) and the content counts behind it
// (GameDef.countContent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { allGames } from '../server/games/index.ts';
import { hasContent } from '../server/content.ts';
import { config } from '../server/config.ts';
import { README, langStatusReadme, languages } from '../scripts/lang-status.ts';

test('content games count their content per language (GameDef.countContent)', () => {
  for (const g of allGames.values()) {
    if (g.contentDirs) assert.ok(g.countContent, `${g.id}: contentDirs without countContent`);
    if (!g.countContent) continue;
    assert.ok(g.countContent('de') > 0, `${g.id}: no German content counted`);
    assert.equal(g.countContent('xx'), 0, `${g.id}: counts content of a language without any`);
    // the same answer as the lobby's "not translated yet" for the built-in folder (GAME_LANG)
    if (g.contentDirs) {
      const builtin = g.contentDirs(config)[0];
      assert.equal(hasContent([builtin]), g.countContent(config.lang) > 0, g.id);
    }
  }
});

test('README: the language table is up to date (node scripts/lang-status.ts)', async () => {
  assert.deepEqual(languages().slice(0, 1), ['de'], 'German first: the fallback');
  assert.equal(
    fs.readFileSync(README, 'utf8'),
    await langStatusReadme(),
    'stale language table in README.md: run node scripts/lang-status.ts',
  );
});

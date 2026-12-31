import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

test('the pixels of the buttons in pixel.css are what scripts/button-css.ts draws', () => {
  // throws with the script's message when the generated part was edited or not written again
  execFileSync(process.execPath, [
    path.join(import.meta.dirname, '../scripts/button-css.ts'),
    '--check',
  ]);
});

// Where the headless Chromium of the browser tests (test/browser-kit.ts) and the music renderer
// (scripts/render-music.ts) is: CHROMIUM_PATH, else the usual places of chromium / google-chrome.
import fs from 'node:fs';

export const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
].filter(Boolean) as string[];

/** The first Chromium found, or undefined. */
export const findChromium = (): string | undefined =>
  CHROMIUM_CANDIDATES.find((p) => fs.existsSync(p));

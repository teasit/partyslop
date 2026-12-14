// 🌐 Every TV and phone preview of every game with fixtures in headless Chromium, part 1 of 2 (the
// sweep is in ./browser-kit.ts; the parts run side by side, on CI on runners of their own).
// test-impact: every-game browser (TEST_GAMES=poker,snake limits the previews to those games)
import { previewSweep } from './browser-kit.ts';

previewSweep(1, 2);

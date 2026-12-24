/**
 * What the pages use and Chromium 94 doesn't have yet: the browser of the TVs of 2023 (webOS 23,
 * Tizen 7), the oldest one the build is made for (scripts/build-web.ts, `target`). A TV's browser is
 * never updated. Imported first by the TV's and the phone's page.
 */
// 98 – only plain data is cloned here (poses, points)
globalThis.structuredClone ??= <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

// 103
if (typeof AbortSignal !== 'undefined')
  AbortSignal.timeout ??= (ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  };

// 95
globalThis.reportError ??= (e) => {
  setTimeout(() => {
    throw e;
  });
};

export {};

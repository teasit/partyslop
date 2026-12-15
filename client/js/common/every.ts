// ⏱ A repeating timer that keeps its pace in a background tab.

/**
 * Calls `fn` every `ms` milliseconds, also while the tab is hidden: browsers throttle a hidden
 * page's own timers (Chrome to once a second, after five minutes to once a minute), the timers of
 * a worker keep running. Without workers (old browsers, a strict CSP, Node in the tests) it falls
 * back to setInterval. Returns the function that stops it.
 *
 *   const stop = every(25, () => schedule());
 */
export function every(ms: number, fn: () => void): () => void {
  try {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') throw 0;
    const url = URL.createObjectURL(
      new Blob([`setInterval(() => postMessage(0), ${Number(ms)});`], { type: 'text/javascript' }),
    );
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => fn();
    return () => worker.terminate();
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}

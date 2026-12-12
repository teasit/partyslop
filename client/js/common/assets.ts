/**
 * URLs of the current build. The server writes the build's import map into every page
 * (server/web.ts): logical URLs like /games/quiz/quiz.css → the hashed file of this build.
 * Imports go through it on their own; everything else that is loaded by URL (stylesheets,
 * AudioWorklets) asks `asset()`. Without a map (a page from before the build) the logical URL is
 * served as well, just not cached for good.
 */
let imports: Record<string, string> | null = null;

function map(): Record<string, string> {
  if (imports) return imports;
  try {
    const el = document.querySelector('script[type="importmap"]');
    imports = (el?.textContent ? JSON.parse(el.textContent).imports : null) || {};
  } catch {
    imports = {};
  }
  return imports!;
}

const meta = (name: string) =>
  document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content || '';

/** The hashed URL of a logical one ('/games/quiz/quiz.css' → '/assets/games/quiz/quiz-AB12.css'). */
export function asset(url: string): string {
  return map()[url] ?? url;
}

/** The build id ('' outside a built page). */
export const buildId = () => meta('ps-build');

/** The version of this page: build + translations ('' outside a built page), see ./update.ts. */
export const pageVersion = () => meta('ps-version');

/** A picture of public/img with the build id: cached by the browser until the next build. */
export function imgUrl(url: string): string {
  const b = buildId();
  return b ? `${url}?v=${b}` : url;
}

/** The translations of this server (hashed URL: cached until they change). */
export const i18nUrl = () => meta('ps-i18n') || '/i18n.json';

/**
 * Loads a game ahead of time (the selected game in the lobby): when the game starts, its code
 * and stylesheet are already there – which matters on a slow connection. `load` imports the
 * module (the page's own cache of game modules); a failed preload is forgotten, so the real
 * start tries again.
 */
export function preloadGame<M>(
  id: string,
  cache: Map<string, Promise<M>>,
  load: (id: string) => Promise<M>,
) {
  if (!cache.has(id)) {
    const p = load(id);
    cache.set(id, p);
    p.catch(() => {
      if (cache.get(id) === p) cache.delete(id);
    });
  }
  // the game's stylesheet (games/<id>/<id>.css), if it has one
  const css = map()[`/games/${id}/${id}.css`];
  if (css && !document.querySelector(`link[href="${css}"]`)) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'style';
    link.href = css;
    document.head.append(link);
  }
}

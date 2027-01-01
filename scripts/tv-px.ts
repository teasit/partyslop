// The TV screens are designed for 1920×1080. A 4K TV has twice the pixels, so what has a size in
// CSS pixels – a name, a column, a border – would be half as big there, next to everything in vw,
// vh and rem. So the build (scripts/build-web.ts) turns the pixels of the stylesheets that the TV
// loads into pixels of that design:
//
//   padding: 8px 2vw   →   padding: calc(8 * var(--tv-px)) 2vw
//
// --tv-px is 1px (css/pixel.css), on the TV pages it grows with the screen (css/host.css). Sizes set
// in code: tvUnit() and sized() in client/js/common/pixel.ts.

/** Stylesheets that only phones and the admin page load: their pixels stay pixels. */
export const PHONE_CSS = /[\\/]css[\\/](player|shared-player|admin|sticker)\.css$/;

/**
 * Not in Chromium 94 (docs/dev/old-tvs.md). It drops such a declaration and takes the line before it
 * – but never one with a var(): that one would win and mean nothing. They stay as they are, except
 * in a custom property (--size: …), which is never dropped.
 */
const MODERN = /\d(?:[dsl]v[hw]|cq(?:w|h|i|b|min|max))\b|color-mix\(|round\(/;

/** A comment, a string, a url(), the end of a prelude or declaration – or anything else. */
const TOKEN =
  /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^'")]*\)|[{};]|[^/"'{};u]+|[/u]/g;

const px = (value: string) =>
  value.replace(/(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+))px\b/g, (all, n) =>
    Number(n) ? `calc(${n} * var(--tv-px))` : all,
  );

/** The stylesheet with its pixels as pixels of a 1920×1080 screen (not in @media, @property). */
export function tvPixels(css: string): string {
  let out = '';
  /** the prelude or declaration being read: its parts, `code` where pixels can be */
  let parts: { text: string; code: boolean }[] = [];
  /** for every open block: is it an @property (its initial-value has to be a plain length) */
  const blocks: boolean[] = [];
  const flush = (declaration: boolean) => {
    const code = parts.map((p) => (p.code ? p.text : '')).join('');
    const keep =
      !declaration ||
      blocks.at(-1) ||
      (MODERN.test(code) && !/^\s*--/.test(code)) ||
      /^\s*--tv-px\s*:/.test(code);
    out += parts.map((p) => (p.code && !keep ? px(p.text) : p.text)).join('');
    parts = [];
  };
  for (const [t] of css.matchAll(TOKEN)) {
    if (t === '{') {
      const isProperty = parts.some((p) => p.code && /@property\b/.test(p.text));
      flush(false);
      blocks.push(isProperty);
      out += t;
    } else if (t === ';' || t === '}') {
      flush(true);
      if (t === '}') blocks.pop();
      out += t;
    } else {
      const code = !/^(?:\/\*|["']|url\()/.test(t);
      const last = parts.at(-1);
      if (code && last?.code) last.text += t;
      else parts.push({ text: t, code });
    }
  }
  flush(false);
  return out;
}

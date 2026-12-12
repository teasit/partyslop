import { Emoji } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type { Bar } from '/shared/games/rap.js';

/** A piece of a line: text, the marked word (in its author's colour), the stutter emoji. */
export type Part = { text: string } | { word: string; color: string | null } | { emoji: string };

/** The setup line of a bar, with the opponent's word marked. */
export function setupParts(api: BaseApi, b: Bar): Part[] {
  const by = b.wordBy ? api.player(b.wordBy) : null;
  return [{ text: b.pre }, { word: b.word, color: by?.color ?? null }, { text: b.post }];
}

/** The punchline of a bar (or the stutter when there is none). */
export function punchParts(api: BaseApi, b: Bar): Part[] {
  return b.punch != null
    ? [{ text: b.punch }]
    : [{ text: api.t('rap.stutter') }, { text: ' ' }, { emoji: '😶' }];
}

/** Text split into words (and the spaces between them), so they can appear one by one. */
export function splitWords(parts: Part[]): Part[] {
  return parts.flatMap((p): Part[] =>
    'text' in p
      ? p.text
          .split(/(\s+)/)
          .filter(Boolean)
          .map((text) => ({ text }))
      : [p],
  );
}

/** One part as an element (`w`: a word of the lyrics on stage, hidden until it is rapped). */
export function PartEl({ p, w = false, hide = false }: { p: Part; w?: boolean; hide?: boolean }) {
  const h = hide ? ' rp-hide' : '';
  if ('word' in p)
    return (
      <span class={`rp-word${h}`} style={p.color ? { '--by': p.color } : {}}>
        {p.word}
      </span>
    );
  if ('emoji' in p) return <Emoji e={p.emoji} size={28} cls={`rp-emo${h}`} />;
  return w ? <span class={`rp-w${h}`}>{p.text}</span> : <>{p.text}</>;
}

export function SetupLine({
  api,
  b,
  cls = 'rp-line rp-setup',
}: {
  api: BaseApi;
  b: Bar;
  cls?: string;
}) {
  return (
    <div class={cls}>
      {setupParts(api, b).map((p) => (
        <PartEl p={p} />
      ))}
    </div>
  );
}

export function PunchLine({ api, b }: { api: BaseApi; b: Bar }) {
  return (
    <div class={b.punch ? 'rp-line rp-punch' : 'rp-line rp-punch stutter'}>
      {punchParts(api, b).map((p) => (
        <PartEl p={p} />
      ))}
      {b.rhymes && (
        <span class="rp-rhyme-tag">
          <Emoji e="🎯" size={22} cls="rp-emo" />
        </span>
      )}
    </div>
  );
}

export function Verse({ api, bars }: { api: BaseApi; bars: Bar[] }) {
  return (
    <div class="rp-verse">
      {bars.map((b) => (
        <>
          <SetupLine api={api} b={b} />
          <PunchLine api={api} b={b} />
        </>
      ))}
    </div>
  );
}

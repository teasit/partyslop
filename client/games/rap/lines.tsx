import { useEffect } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { Emoji } from '/js/ui/components.js';
import { serverClock } from '/js/ui/time.js';
import type { BaseApi } from '/js/common/api.js';
import type { Bar, VerseTiming } from '/shared/games/rap.js';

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

/** A line of the verse on stage: it appears at its bar, word by word. */
function LyricLine({
  api,
  parts,
  cls,
  start,
  lineMs,
  rhyme,
  onRhyme,
}: {
  api: BaseApi;
  onRhyme?: () => void;
  parts: Part[];
  cls: string;
  start: number;
  lineMs: number;
  rhyme: boolean;
}) {
  // words shown (-1: not yet), and whether it is the line being rapped – from the clock
  const shown = useComputed(() => {
    const now = serverClock.value;
    if (now < start) return -1;
    return Math.min(parts.length, Math.floor(((now - start) / (lineMs * 0.75)) * parts.length) + 1);
  });
  const current = useComputed(() => {
    const now = serverClock.value;
    return now >= start && now < start + lineMs;
  });
  const n = shown.value;
  const rhymed = rhyme && n >= parts.length;
  useEffect(() => {
    if (rhymed) onRhyme?.();
  }, [rhymed]);
  return (
    <div
      class={`${cls}${n < 0 ? ' rp-hide' : ''}${current.value ? ' now' : ''}${rhymed ? ' rhymed' : ''}`}
    >
      {parts.map((p, i) => (
        <PartEl p={p} w hide={i >= n} />
      ))}
      {rhymed && <span class="rp-rhyme pop-in">{api.t('rap.rhyme')}</span>}
    </div>
  );
}

/**
 * The verse of rapper `active` on stage (or the call-out of the battle before the first one), line
 * by line on the beat – the TV, and the phones (no TV needed).
 */
export function Lyrics({
  api,
  rappers,
  verses,
  timing,
  active,
  onRhyme,
}: {
  api: BaseApi;
  /** a punchline rhymed (the TV plays a coin) */
  onRhyme?: () => void;
  rappers: string[];
  verses: { pid: string; bars: Bar[] }[];
  timing: VerseTiming[];
  /** -1: the call-out before the first verse */
  active: number;
}) {
  const { t } = api;
  const tm = active >= 0 ? timing[active] : null;
  const gone = useComputed(() => !!tm && serverClock.value >= tm.at);
  if (active < 0 || !tm)
    return (
      <div class="rp-callout pop-in">
        {rappers.map((pid, r) => (
          <>
            {r > 0 && <span class="rp-vs">{t('rap.vs')}</span>}
            <span style={{ color: api.player(pid).color }}>{api.player(pid).name}</span>
          </>
        ))}
      </div>
    );
  const v = verses[active];
  const p = api.player(v.pid);
  return (
    <>
      <div
        class={gone.value ? 'rp-callout pop-in gone' : 'rp-callout pop-in'}
        style={{ color: p.color }}
      >
        <Emoji e="🎤" size={16} cls="inline" />
        {` ${p.name}`}
      </div>
      {v.bars.map((b, k) => (
        <>
          <LyricLine
            api={api}
            parts={splitWords(setupParts(api, b))}
            cls="rp-line rp-setup"
            start={tm.at + k * 2 * tm.lineMs}
            lineMs={tm.lineMs}
            onRhyme={onRhyme}
            rhyme={false}
          />
          <LyricLine
            api={api}
            parts={splitWords(punchParts(api, b))}
            cls={b.punch ? 'rp-line rp-punch' : 'rp-line rp-punch stutter'}
            start={tm.at + (k * 2 + 1) * tm.lineMs}
            lineMs={tm.lineMs}
            onRhyme={onRhyme}
            rhyme={b.rhymes}
          />
        </>
      ))}
    </>
  );
}

/** What the TV, the phone and the PC layout of "Blaumacher" share: the question, the sign, the buttons. */
import { locale, t } from '/js/common/i18n.js';
import { HEX, STAGES } from '/shared/games/stroop.js';
import type { Ask, ColorId, Key, Sign } from '/shared/games/stroop.js';

export const colorName = (c: ColorId) => t(`stroop.colors.${c}`);
/** 1234 ms → "1,23" */
export const secs = (ms: number) =>
  (ms / 1000).toLocaleString(locale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Letters in a colour, with an outline that keeps them readable on every other colour. */
const inkStyle = (c: ColorId) => ({
  color: HEX[c],
  '--str-line': c === 'black' ? '#ffffff' : '#0d0820',
});

/** How many letters wide a word is in capitals ("Weiß" → "WEISS"). */
const letters = (word: string) => word.toUpperCase().length;

/** What is asked: one big word, the question small below it. */
export function AskSign({ ask }: { ask: Ask }) {
  return (
    <div class={`str-ask ${ask}`}>
      <b>{t(`stroop.ask.${ask}`)}</b>
      <span>{t(`stroop.question.${ask}`)}</span>
    </div>
  );
}

/** The sign – without one yet: "get ready". */
export function SignBoard({ sign, cls = '' }: { sign: Sign | null; cls?: string }) {
  if (!sign)
    return (
      <div class={`str-sign blank ${cls}`}>
        <span class="str-wait">{t('stroop.ready')}</span>
      </div>
    );
  const word = colorName(sign.word);
  return (
    <div class={`str-sign ${cls}`} style={sign.paper ? { background: HEX[sign.paper] } : undefined}>
      <span class="str-word" style={{ ...inkStyle(sign.ink), '--n': letters(word) }}>
        {word}
      </span>
    </div>
  );
}

/**
 * The answer buttons. `onPick`: they can be pressed; `answer`: the sign is over, the right one
 * shines; `numbers`: the keys of a PC. Without `keys` they are still blank (`blanks` of them).
 */
export function Keys({
  keys,
  blanks = 0,
  mine = null,
  answer = null,
  numbers = false,
  onPick,
}: {
  keys: Key[] | null;
  blanks?: number;
  mine?: ColorId | null;
  answer?: ColorId | null;
  numbers?: boolean;
  onPick?: ((c: ColorId) => void) | null;
}) {
  const n = keys?.length ?? blanks;
  return (
    <div class={`str-keys n${n}`}>
      {keys
        ? keys.map((k, i) => {
            const cls = ['str-key'];
            if (k.color === mine) cls.push('mine');
            if (answer) cls.push(k.color === answer ? 'right' : k.color === mine ? 'wrong' : 'off');
            else if (mine && k.color !== mine) cls.push('off');
            return (
              <button
                key={k.color}
                class={cls.join(' ')}
                disabled={!onPick}
                onPointerDown={(e) => {
                  // on the way down, not up: it is a race
                  if (e.button === 0) onPick?.(k.color);
                }}
                onClick={() => onPick?.(k.color)}
              >
                {numbers && <kbd>{i + 1}</kbd>}
                <span style={k.ink ? inkStyle(k.ink) : undefined}>{colorName(k.color)}</span>
              </button>
            );
          })
        : Array.from({ length: n }, (_, i) => <span key={i} class="str-key blank" />)}
    </div>
  );
}

/** "Stufe 2 · Schild 3/8", with a lamp per stage. */
export function Progress({ stage, n, total }: { stage: number; n?: number; total?: number }) {
  return (
    <div class="str-progress">
      <span class="str-lamps" aria-hidden="true">
        {Array.from({ length: STAGES }, (_, i) => (
          <i key={i} class={i < stage ? 'on' : ''} />
        ))}
      </span>
      <span>{t('stroop.stage', { n: stage })}</span>
      {n && <span class="muted">{t('stroop.sign', { n, total: total ?? n })}</span>}
    </div>
  );
}

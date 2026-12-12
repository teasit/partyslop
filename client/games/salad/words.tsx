import type { BaseApi } from '/js/common/api.js';
import type { Word } from '/shared/games/salad.js';

const NO_SPACE_BEFORE = /^[.,!?:;)\]…“"'»%]$/;
const NO_SPACE_AFTER = /^[(\[„»]$/;

/** An answer with every word underlined in its author's color (question words plain). */
export function Words({
  api,
  words,
  cls = 'sl-words',
}: {
  api: BaseApi;
  words: Word[];
  cls?: string;
}) {
  return (
    <div class={cls}>
      {words.map((w, i) => {
        const text = i === 0 ? w.text.charAt(0).toLocaleUpperCase('de') + w.text.slice(1) : w.text;
        const gap =
          i > 0 && !NO_SPACE_BEFORE.test(w.text) && !NO_SPACE_AFTER.test(words[i - 1].text);
        return (
          <>
            {gap && ' '}
            {w.by ? (
              <span class="sl-w" style={{ '--wc': api.player(w.by).color }}>
                {text}
              </span>
            ) : (
              <span class="sl-w q">{text}</span>
            )}
          </>
        );
      })}
    </div>
  );
}

export const LETTERS = 'ABCDEFGHIJKLMNOP';

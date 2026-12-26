import { closeOnBack } from '../common/back.js';
import { h, toast } from '../common/dom.js';
import { isPc } from '../common/device.js';
import { fmt, t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';
import type { TextEntry as TextEntryWidget } from '../common/textinput.js';
import { Emoji, TextEntry } from '../ui/components.js';
import { draw } from '../ui/lobby.js';
import {
  MAX_SAY,
  SAY_MODES,
  type PlayerToServer,
  type SayMode,
  type SayResult,
} from '/shared/protocol.js';

/**
 * 🎙️ A player pays gold to have the AI moderator say something on the TV: read out word for word,
 * or as a wish it works into a comment of its own. The server takes the gold, and gives it back if
 * nothing could be said (Room.modSay). A sheet on the phone, a side panel on a PC (.sheet-bg).
 */
export interface SaySheet {
  open(): void;
  /** the room changed: the moderator may have been switched off */
  onRoom(): void;
  onResult(m: SayResult): void;
}

const ICONS: Record<SayMode, string> = { read: '🔊', wish: '🎙️' };
/** no answer for this long (the connection dropped): the text can be sent again */
const ANSWER_MS = 5000;

export function createSaySheet({
  send,
  price,
  loadGold,
  onGold,
  vibrate,
}: {
  send: (m: PlayerToServer) => void;
  /** what it costs here – null: not possible */
  price: () => number | null;
  loadGold: () => Promise<number | null>;
  /** my gold changed */
  onGold: (gold: number) => void;
  vibrate: (ms: number) => void;
}): SaySheet {
  let sheet: HTMLElement | null = null;
  let mode: SayMode = 'read';
  /** a wish: the moderator isn't told who sent it */
  let anonymous = true;
  let gold: number | null = null;
  let entry: TextEntryWidget | null = null;
  let answered: ((ok: boolean) => void) | null = null;
  const body = h('div.say-body');

  /** Escape closes it, wherever the focus is */
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };

  function close() {
    document.removeEventListener('keydown', onKey);
    draw(body, null);
    sheet?.remove();
    sheet = entry = null;
  }

  function submit(text: string): Promise<boolean> {
    return new Promise((res) => {
      const timer = setTimeout(() => answered?.(false), ANSWER_MS);
      answered = (ok) => {
        clearTimeout(timer);
        answered = null;
        res(ok);
      };
      send({ t: 'modSay', mode, text, anonymous });
    });
  }

  function render() {
    const n = price();
    if (!sheet || n === null) return;
    const poor = gold !== null && gold < n;
    draw(
      body,
      <>
        <h2>
          <Emoji e="🎙️" size={24} /> {t('moderator.say.title')}
        </h2>
        <div class="say-modes" role="group">
          {SAY_MODES.map((m) => (
            <button
              type="button"
              class={`btn small ${m === mode ? 'cyan' : 'ghost'}`}
              aria-pressed={m === mode}
              onClick={() => {
                mode = m;
                render();
              }}
            >
              <Emoji e={ICONS[m]} size={20} /> {t(`moderator.say.${m}`)}
            </button>
          ))}
        </div>
        <div class="muted">{t(`moderator.say.${mode}Hint`)}</div>
        {mode === 'wish' && (
          <label class="say-anon">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => {
                anonymous = e.currentTarget.checked;
              }}
            />
            {t('moderator.say.anonymous')}
          </label>
        )}
        <TextEntry
          multiline
          focus={isPc()}
          max={MAX_SAY}
          placeholder={t(`moderator.say.${mode}Placeholder`)}
          sendLabel={n ? t('moderator.say.send', { n: fmt(n) }) : t('moderator.say.sendFree')}
          vibrate={vibrate}
          onSubmit={submit}
          onReady={(w) => {
            entry = w;
          }}
        />
        {gold !== null && (
          <div class={poor ? 'shop-gold say-poor' : 'shop-gold'}>
            <Emoji e="🪙" size={22} /> {t('shop.gold', { n: fmt(gold) })}
            {poor && ` – ${t('moderator.say.error.gold')}`}
          </div>
        )}
      </>,
    );
    // the same field for both ways: what was typed stays
    if (entry) entry.input.placeholder = t(`moderator.say.${mode}Placeholder`);
  }

  return {
    open() {
      if (sheet || price() === null) return;
      gold = null;
      anonymous = true;
      sheet = h(
        'div.sheet-bg.say-sheet',
        {
          onclick: (e) => {
            if (e.target === sheet) close();
          },
          // typed letters are no game keys (WASD, space …)
          onkeydown: (e) => {
            e.stopPropagation();
            onKey(e);
          },
          onkeyup: (e) => e.stopPropagation(),
        },
        h(
          'div.panel.sheet',
          h('button.btn.ghost.small.sheet-close', { onclick: close }, '✕'),
          body,
        ),
      );
      document.body.append(sheet);
      closeOnBack(sheet, close);
      document.addEventListener('keydown', onKey);
      render();
      void loadGold().then((n) => {
        gold ??= n;
        render();
      });
    },
    onRoom() {
      if (sheet && price() === null) close();
    },
    onResult(m) {
      gold = m.gold;
      onGold(m.gold);
      if (!m.error) {
        answered?.(true);
        toast(t('moderator.say.sent'), { icon: emojiImg('🎙️', 24) });
        return close();
      }
      const text = t(`moderator.say.error.${m.error}`);
      // a refund comes later, when the sheet is closed (or open for the next text)
      if (m.error !== 'failed' && sheet) {
        answered?.(false);
        entry?.setError(text);
      } else toast(text, { cls: 'err', icon: emojiImg('⚠️', 24) });
      render();
    },
  };
}

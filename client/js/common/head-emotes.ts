/**
 * Emotes over the players' heads in a game's own picture (GameScreen.onEmote): a DOM layer over the
 * stage, each emote follows its player. The look: `.head-emote` in pixel.css, its size
 * `--head-emote`.
 *
 *   const heads = new HeadEmotes();
 *   heads.show(layer, pid, emote);                          // onEmote
 *   heads.update((pid) => [x * 100, y * 100]);              // every frame: % of the layer
 */
import { emoteImg } from './pixel.js';
import type { Emote } from '/shared/protocol.js';

/** how long an emote stays over a head (as long as the animation in pixel.css) */
export const HEAD_EMOTE_MS = 2600;

export class HeadEmotes {
  private list: { pid: string; el: HTMLElement; until: number }[] = [];

  /** Shows an emote; one per head: a new one replaces the old one. */
  show(layer: HTMLElement, pid: string, emote: Emote) {
    const el = document.createElement('div');
    el.className = 'head-emote';
    el.append(emoteImg(emote, 48));
    layer.append(el);
    for (const a of this.list) if (a.pid === pid) a.until = 0;
    this.list.push({ el, pid, until: performance.now() + HEAD_EMOTE_MS });
  }

  /**
   * Every frame: where a head is (% from the left and the top of the layer; `el` to keep it inside).
   * 'hidden': not in the picture right now; null: gone, the emote goes, too.
   */
  update(at: (pid: string, el: HTMLElement) => [number, number] | 'hidden' | null) {
    if (!this.list.length) return;
    const now = performance.now();
    this.list = this.list.filter(({ pid, el, until }) => {
      const p = now > until || !el.isConnected ? null : at(pid, el);
      if (!p) {
        el.remove();
        return false;
      }
      el.style.visibility = p === 'hidden' ? 'hidden' : '';
      if (p !== 'hidden') {
        el.style.left = `${p[0]}%`;
        el.style.top = `${p[1]}%`;
      }
      return true;
    });
  }

  clear() {
    for (const a of this.list) a.el.remove();
    this.list = [];
  }
}

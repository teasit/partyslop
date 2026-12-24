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

interface HeadEmote {
  pid: string;
  el: HTMLElement;
  until: number;
  /** the style as written last: only changes are written again */
  place: string;
}

export class HeadEmotes {
  private list: HeadEmote[] = [];
  /** the layer's size, measured when it changes: reading it in every frame costs a layout */
  private size = { w: 0, h: 0 };
  private measured: ResizeObserver | null = null;

  /** Shows an emote; one per head: a new one replaces the old one. */
  show(layer: HTMLElement, pid: string, emote: Emote) {
    const el = document.createElement('div');
    el.className = 'head-emote';
    el.append(emoteImg(emote, 48));
    layer.append(el);
    for (const a of this.list) if (a.pid === pid) a.until = 0;
    this.list.push({ el, pid, until: performance.now() + HEAD_EMOTE_MS, place: '' });
    const measure = () => {
      this.size = { w: layer.clientWidth, h: layer.clientHeight };
    };
    measure();
    this.measured?.disconnect();
    this.measured = new ResizeObserver(measure);
    this.measured.observe(layer);
  }

  /**
   * Every frame: where a head is (% from the left and the top of the layer; `el` to keep it inside).
   * 'hidden': not in the picture right now; null: gone, the emote goes, too.
   */
  update(at: (pid: string, el: HTMLElement) => [number, number] | 'hidden' | null) {
    if (!this.list.length) return;
    const now = performance.now();
    const { w, h } = this.size;
    this.list = this.list.filter((a) => {
      const { el } = a;
      const p = now > a.until || !el.isConnected ? null : at(a.pid, el);
      if (!p) {
        el.remove();
        return false;
      }
      // moved by a transform on whole pixels: left / top would lay the page out in every frame
      const place =
        p === 'hidden'
          ? ''
          : `translate(${Math.round((p[0] / 100) * w)}px,${Math.round((p[1] / 100) * h)}px) ` +
            'translate(-50%,-100%)';
      if (place !== a.place) {
        if (!place !== !a.place) el.style.visibility = place ? 'visible' : 'hidden';
        if (place) el.style.transform = place;
        a.place = place;
      }
      return true;
    });
    if (!this.list.length) this.stop();
  }

  private stop() {
    this.measured?.disconnect();
    this.measured = null;
  }

  clear() {
    for (const a of this.list) a.el.remove();
    this.list = [];
    this.stop();
  }
}

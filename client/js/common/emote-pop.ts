// Emotes popping up in the free space of a page: the TV (client/js/host/main.ts) and a PC's page
// while it shows a game in its own PC layout (WideFrame – the TV picture is hidden there,
// client/js/player/main.ts). Where they go: emoteSpot (./emote-space.ts).
import { h } from './dom.js';
import { emoteImg } from './pixel.js';
import { emoteSpace, emoteSpot, type EmoteScreen, type EmoteSpace } from './emote-space.js';
import type { Rect } from '/shared/emote-layout.js';
import type { Emote } from '/shared/protocol.js';

const EMOTE_POP = 180;
const EMOTE_FADE = 500;
/** still emotes (emojis, pictures – not GIFs): drift up into their spot while turning solid */
const EMOTE_RISE = 900;
/** …from this far below it (a share of the screen height) */
const EMOTE_RISE_FROM = 0.1;
/** more at once are dropped (a flood of emotes) */
const MAX_SHOWN = 80;

/** a burst of emotes looks at the screen once: finding what shows something there walks the page */
const SPACE_MS = 400;

/** animated emotes: the GIF once, a fresh object URL per emote – so it starts at its first frame */
const gifBlobs = new Map<string, Promise<Blob | null>>();
function gifBlob(url: string) {
  let p = gifBlobs.get(url);
  if (!p)
    gifBlobs.set(
      url,
      (p = fetch(url)
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null)),
    );
  return p;
}

export interface EmotePops {
  /**
   * Shows the emote in a free spot of the page (away from the ones shown); false: dropped – no
   * room (`screens` all tried) or too many at once.
   */
  show(e: Emote): boolean;
}

/**
 * Emotes on `layer` (fixed over the whole page, no pointer events; `.emote-pop` in pixel.css).
 * `screens()`: what to keep free, tried in turn until one leaves room (EmoteScreen, see
 * emote-space.ts) – e.g. first only the empty space, then also over a game board.
 */
export function createEmotePops({
  layer,
  screens,
}: {
  layer: HTMLElement;
  screens: () => EmoteScreen[];
}): EmotePops {
  /** emotes shown right now, with their spots (new ones keep away from them) */
  const shown = new Set<Rect>();
  /** the free space of each of `screens()`, measured a moment ago */
  let spaces: EmoteSpace[] = [];
  let measuredAt = -Infinity;

  async function animate(e: Emote, spot: Rect) {
    const size = e.size ?? 'S';
    let img = e;
    let objectUrl: string | null = null;
    if (e.animated && e.url) {
      const blob = await gifBlob(e.url);
      if (blob) img = { ...e, url: (objectUrl = URL.createObjectURL(blob)) };
    }
    // GIFs pop up right where they stay; still emotes rise into their spot from a bit below,
    // slowly turning solid. Both hold, then fade out.
    const rise = !e.animated;
    const el = h(
      `div.emote-pop.size-${size}`,
      {
        style: {
          left: `${spot.x}px`,
          top: `${spot.y}px`,
          '--emote-side': `${spot.w}px`,
        },
      },
      emoteImg(img, 64, '', true),
    );
    layer.append(el);
    const hold = e.hold ?? 2000;
    const enter = rise ? EMOTE_RISE : EMOTE_POP;
    const total = enter + hold + EMOTE_FADE;
    const from = `translateY(${Math.round(window.innerHeight * EMOTE_RISE_FROM)}px)`;
    const anim = el.animate(
      rise
        ? [
            { transform: from, opacity: 0, offset: 0, easing: 'cubic-bezier(.25,.6,.3,1)' },
            { transform: 'translateY(0)', opacity: 1, offset: enter / total },
            { transform: 'translateY(0)', opacity: 1, offset: (enter + hold) / total },
            { transform: 'translateY(0)', opacity: 0, offset: 1 },
          ]
        : [
            { transform: 'scale(0.3)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
            { transform: 'scale(1.08)', opacity: 1, offset: (enter * 0.7) / total },
            { transform: 'scale(1)', opacity: 1, offset: enter / total },
            { transform: 'scale(1)', opacity: 1, offset: (enter + hold) / total },
            { transform: 'scale(1)', opacity: 0, offset: 1 },
          ],
      { duration: total, fill: 'forwards' },
    );
    anim.onfinish = () => {
      el.remove();
      shown.delete(spot);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }

  return {
    show(e) {
      if (shown.size > MAX_SHOWN) return false;
      const size = e.size ?? 'S';
      let spot: Rect | null = null;
      const now = performance.now();
      if (now - measuredAt > SPACE_MS) {
        spaces = [];
        measuredAt = now;
      }
      for (const [i, screen] of screens().entries()) {
        spaces[i] ??= emoteSpace(screen);
        if ((spot = emoteSpot(spaces[i], size, [...shown]))) break;
      }
      if (!spot) return false;
      shown.add(spot);
      void animate(e, spot);
      return true;
    },
  };
}

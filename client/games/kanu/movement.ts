import { h } from '/js/common/dom.js';
import type { KanuTest } from '/shared/games/kanu.js';

/** The little animation of a stroke: the phone tips to a side, reaches forward and is pulled back. */
export const movement = (test: KanuTest) =>
  h(`div.kn-move.${test}`, { 'aria-hidden': 'true' }, h('div.kn-pose'), h('div.kn-move-water'));

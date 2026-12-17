import { h } from '/js/common/dom.js';
import type { KanuTest } from '/shared/games/kanu.js';

/** The little animation of a paddling movement: the phone dips to a side into the water and back. */
export const movement = (test: KanuTest) =>
  h(`div.kn-move.${test}`, { 'aria-hidden': 'true' }, h('div.kn-pose'), h('div.kn-move-water'));

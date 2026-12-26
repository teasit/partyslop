import { useLayoutEffect } from 'preact/hooks';
import type { RefObject } from 'preact';
import { fitAboveKeyboard } from '../common/keyboard.js';
import { claimLayout, type PageLayout } from '../common/page-layout.js';

/**
 * While the component is shown, a player page on a PC has this layout (/js/common/page-layout.ts).
 * `when` is asked after every render. WideFrame and PlayerIntro do it for you.
 */
export function usePageLayout(layout: PageLayout, when: () => boolean = () => true) {
  useLayoutEffect(() => (when() ? claimLayout(layout) : undefined));
}

/**
 * While somebody types in a field in `box`, the screen fits above the phone's keyboard instead of
 * being pushed up by it (/js/common/keyboard.ts): lay it out for that with `.kb-fit .xy-…`.
 * `key`: changes when `box` becomes another element.
 */
export function useKeyboardFit(box: RefObject<HTMLElement | null>, key?: unknown) {
  useLayoutEffect(() => (box.current ? fitAboveKeyboard(box.current) : undefined), [key]);
}

import { useLayoutEffect } from 'preact/hooks';
import { claimLayout, type PageLayout } from '../common/page-layout.js';

/**
 * While the component is shown, a player page on a PC has this layout (/js/common/page-layout.ts).
 * `when` is asked after every render. WideFrame and PlayerIntro do it for you.
 */
export function usePageLayout(layout: PageLayout, when: () => boolean = () => true) {
  useLayoutEffect(() => (when() ? claimLayout(layout) : undefined));
}

/** How many popovers are open: while any is, the page's iframes take no clicks. */
let openCount = 0;

/**
 * Closes a popover on a press anywhere outside `inside` (its button and the popover) and on
 * Escape. A press on an iframe – a PC's host screen, the TV picture – never reaches the page:
 * while the popover is open the iframes let clicks through to the page (`html.popover-open`),
 * so that press closes it too.
 *
 * Call the returned function with the popover's new state whenever it opens or closes.
 */
export function dismissOutside(inside: Node[], close: () => void): (open: boolean) => void {
  let isOpen = false;
  const onPress = (e: Event) => {
    if (!inside.some((n) => n.contains(e.target as Node))) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const setOpen = (open: boolean) => {
    if (open === isOpen) return;
    isOpen = open;
    openCount += open ? 1 : -1;
    // (only while it is open: a popover that is thrown away closed leaves nothing behind)
    const listen = open ? 'addEventListener' : 'removeEventListener';
    document[listen]('pointerdown', onPress);
    document[listen]('keydown', onKey as EventListener);
    document.documentElement.classList.toggle('popover-open', openCount > 0);
  };
  return setOpen;
}

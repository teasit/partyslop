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
  const setOpen = (open: boolean) => {
    if (open === isOpen) return;
    isOpen = open;
    openCount += open ? 1 : -1;
    document.documentElement.classList.toggle('popover-open', openCount > 0);
  };
  document.addEventListener('pointerdown', (e) => {
    if (isOpen && !inside.some((n) => n.contains(e.target as Node))) close();
  });
  document.addEventListener('keydown', (e) => {
    if (isOpen && e.key === 'Escape') close();
  });
  return setOpen;
}

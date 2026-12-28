import { h } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import type { AchievementInfo } from '/shared/protocol.js';

/** how long a line stays, and how long it takes to leave (`ach-line-out`, player.css) */
const SHOW_MS = 2000;
const OUT_MS = 250;

const waiting: AchievementInfo[] = [];
let showing = false;

/**
 * An achievement was unlocked (or earned again): one slim line in the height of the header bar –
 * icon and name, a 🎁 if it unlocks shop items – so that the game stays visible. Several at once
 * take turns in the same place.
 */
export function achievementToast(ach: AchievementInfo): void {
  waiting.push(ach);
  if (!showing) next();
}

function next() {
  const ach = waiting.shift();
  showing = !!ach;
  if (!ach) return;
  const label = [`${t(ach.first ? 'player.achUnlocked' : 'player.achAgain')} ${ach.name}`];
  if (ach.items?.length) label.push(t('shop.newItems', { items: ach.items.join(', ') }));
  const el = h(
    'div.toast.ach-line',
    { role: 'status', 'aria-label': label.join(' – ') },
    emojiImg(ach.icon, 24),
    h('span', ach.name),
    ach.items?.length ? emojiImg('🎁', 18) : null,
  );
  document.body.append(el);
  setTimeout(() => el.classList.add('out'), SHOW_MS);
  setTimeout(() => {
    el.remove();
    next();
  }, SHOW_MS + OUT_MS);
}

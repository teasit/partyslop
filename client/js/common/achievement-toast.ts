import { h, toast } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import type { AchievementInfo } from '/shared/protocol.js';

/** An achievement was unlocked (or earned again): a toast, and one for the shop items it unlocks. */
export function achievementToast(ach: AchievementInfo): void {
  toast(ach.name, { icon: emojiImg(ach.icon, 32), ms: 4000, cls: 'ach-toast' })
    .querySelector('span')
    ?.prepend(h('div.toast-kicker', t(ach.first ? 'player.achUnlocked' : 'player.achAgain')));
  if (ach.items?.length)
    toast(t('shop.newItems', { items: ach.items.join(', ') }), {
      icon: emojiImg('🎁', 28),
      ms: 6000,
    });
}

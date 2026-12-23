import { h, clear, toast } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { avatarEl, emojiImg, iconText, FACE_EMOTIONS } from '../common/pixel.js';
import { mirroredFit, pickSelfie, selfieEditor, type Selfie } from './editor.js';
import type { ApiCall } from '../common/api.js';
import type { Look } from '../common/pixel.js';
import type { PublicProfile, ShopListing } from '/shared/protocol.js';
import {
  GLASSES_Y_MAX,
  SELFIE_VIEWS,
  VIEWS,
  type FaceEmotion,
  type FitFace,
  type Gender,
  type SelfieView,
  type Slot,
  type View,
} from '/shared/items.js';

interface SectionOptions {
  call: ApiCall;
  /** the profile as it looks right now (color/build may be unsaved) */
  me: () => PublicProfile;
  onProfile: (p: PublicProfile) => void;
}

/**
 * Saves an edited selfie: the picture with its eyes and mouth, or only these when the picture
 * itself didn't change. Returns the answer, or null when nothing had to be saved.
 */
export function saveSelfie(
  call: ApiCall,
  /** which picture: `face=<emotion>`, `view=<view>` or nothing (the normal one) */
  query: string,
  face: FitFace | 'back',
  { blob, fit }: Selfie,
) {
  if (!blob) return fit ? call('POST', '/api/profile/fit', { face, fit }) : null;
  const q = [query, fit ? `fit=${encodeURIComponent(JSON.stringify(fit))}` : ''].filter(Boolean);
  return call('POST', `/api/profile/image${q.length ? `?${q.join('&')}` : ''}`, blob, true);
}

/**
 * Profile editor sections (only for existing profiles – the endpoints need one):
 *  - emotionFaces: an optional selfie or uploaded picture per emotion (happy, laughing, …); without one the avatar
 *    uses the normal selfie, and without any selfie a pixel face for the emotion
 *  - angleFaces: optional selfies from the side and from behind (the other views of the avatar)
 *  - wardrobe: the accessory shop (hats, glasses, capes, boots) and titles. Changes apply at once.
 * `call(method, url, body, raw)` is the player app's fetch helper; onProfile(profile) gets the
 * updated public profile after every change.
 */
export function emotionFaces({ call, me, onProfile }: SectionOptions): HTMLElement {
  const grid = h('div.emo-grid');
  // two inputs: `capture` opens the front camera straight away, without it the phone offers its photos
  const cameraInput = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'user',
    class: 'hidden',
  });
  const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
  let target: FaceEmotion | null = null;
  let profile = me();

  const save = async (face: FaceEmotion, selfie: Selfie) => {
    const r = await saveSelfie(call, `face=${face}`, face, selfie);
    if (!r) return;
    if (!r.ok) {
      toast(t('player.uploadFailed'), { cls: 'err' });
      return;
    }
    profile = r.profile;
    onProfile(profile);
    draw();
  };
  for (const input of [cameraInput, fileInput]) {
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f || !target) return;
      await edit(target, f);
    });
  }
  const edit = async (face: FaceEmotion, source: Blob, existing = false) => {
    const fit = existing ? profile.fits?.[face] : undefined;
    const selfie = await selfieEditor({ source, face, look: me(), existing, fit });
    if (selfie) await save(face, selfie);
  };
  /** 📷 / 📁 of an emotion: a new picture – or, if there is one, first the question which */
  const pick = (face: FaceEmotion, input: HTMLInputElement) =>
    pickSelfie(profile.faces?.[face], input === cameraInput ? 'camera' : 'gallery', {
      fresh: () => {
        target = face;
        input.click();
      },
      edit: (blob) => void edit(face, blob, true),
    });

  function draw() {
    clear(grid);
    for (const emo of FACE_EMOTIONS) {
      const own = !!profile.faces?.[emo];
      grid.append(
        h(
          `div.card.emo-cell${own ? '.own' : ''}`,
          avatarEl(profile, { pose: emo, scale: 2 }),
          h('div.emo-name', t(`emotions.${emo}`)),
          h(
            'div.row.emo-btns',
            h(
              'button.btn.small',
              {
                onclick: () => pick(emo, cameraInput),
                title: t('player.selfie'),
                'aria-label': t('player.selfie'),
              },
              emojiImg('📷', 16),
            ),
            h(
              'button.btn.small',
              {
                onclick: () => pick(emo, fileInput),
                title: t('player.uploadPicture'),
                'aria-label': t('player.uploadPicture'),
              },
              emojiImg('📁', 16),
            ),
            own
              ? h(
                  'button.btn.small.ghost',
                  {
                    title: t('player.noPicture'),
                    onclick: async () => {
                      const r = await call('DELETE', `/api/profile/image?face=${emo}`);
                      if (r.ok) {
                        profile = r.profile;
                        onProfile(profile);
                        draw();
                      }
                    },
                  },
                  '✕',
                )
              : null,
          ),
        ),
      );
    }
  }
  draw();
  return h(
    'div.col',
    h('div.muted.small-hint', t('player.emotionsHint')),
    grid,
    cameraInput,
    fileInput,
  );
}

/** A little head outline: from the side with the nose (and an arrow) pointing right, or from behind. */
function angleGuide(view: 'side' | 'back'): HTMLCanvasElement {
  const c = h('canvas', { width: 48, height: 32, class: 'angle-guide' }) as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffe14d';
  g.lineWidth = 2;
  g.beginPath();
  if (view === 'side') {
    // the head in profile, the nose to the right
    g.arc(16, 16, 11, 0, Math.PI * 2);
    g.moveTo(26, 13);
    g.lineTo(31, 18);
    g.lineTo(26, 19);
    g.stroke();
    g.fillRect(14, 12, 3, 3);
    // the arrow: look this way
    g.beginPath();
    g.moveTo(34, 16);
    g.lineTo(46, 16);
    g.moveTo(41, 11);
    g.lineTo(46, 16);
    g.lineTo(41, 21);
    g.strokeStyle = '#ffe14d';
    g.stroke();
  } else {
    // the back of the head (hair) and the shoulders
    g.arc(24, 13, 10, 0, Math.PI * 2);
    g.moveTo(10, 31);
    g.quadraticCurveTo(24, 20, 38, 31);
    g.stroke();
    g.fillRect(20, 4, 8, 3);
  }
  return c;
}

/** Turns a picture around (left ↔ right) as a PNG blob. */
async function mirrored(url: string): Promise<Blob | null> {
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => null);
  if (!img.naturalWidth) return null;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d')!;
  g.translate(c.width, 0);
  g.scale(-1, 1);
  g.drawImage(img, 0, 0);
  return new Promise((r) => c.toBlob((b) => r(b), 'image/png'));
}

/**
 * The selfies for the other views of the avatar: from the side (the head turned so that the nose
 * points to the right of the picture – the arrow shows it; ⇋ mirrors a picture taken the other way
 * round) and from behind (somebody else takes it: the back camera). Without them the avatar shows
 * its pixel head from the side / the back of the head in the player's colour.
 */
export function angleFaces({ call, me, onProfile }: SectionOptions): HTMLElement {
  const grid = h('div.emo-grid');
  const inputs = {
    side: h('input', { type: 'file', accept: 'image/*', capture: 'user', class: 'hidden' }),
    back: h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden' }),
    file: h('input', { type: 'file', accept: 'image/*', class: 'hidden' }),
  };
  let target: SelfieView = 'side';
  let profile = me();

  const save = async (view: SelfieView, selfie: Selfie) => {
    const r = await saveSelfie(call, `view=${view}`, view, selfie);
    if (!r) return;
    if (!r.ok) {
      toast(t('player.uploadFailed'), { cls: 'err' });
      return;
    }
    profile = r.profile;
    onProfile(profile);
    draw();
  };
  for (const input of Object.values(inputs)) {
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f) return;
      await edit(target, f);
    });
  }
  const edit = async (view: SelfieView, source: Blob, existing = false) => {
    const fit = existing && view === 'side' ? profile.fits?.side : undefined;
    const selfie = await selfieEditor({ source, face: view, look: me(), existing, fit });
    if (selfie) await save(view, selfie);
  };
  const pick = (view: SelfieView, input: HTMLInputElement) =>
    pickSelfie(profile.views?.[view], input === inputs.file ? 'gallery' : 'camera', {
      fresh: () => {
        target = view;
        input.click();
      },
      edit: (blob) => void edit(view, blob, true),
    });

  function draw() {
    clear(grid);
    for (const view of SELFIE_VIEWS) {
      const own = profile.views?.[view];
      grid.append(
        h(
          `div.card.emo-cell${own ? '.own' : ''}`,
          avatarEl(profile, { view, scale: 2, react: false }),
          h('div.emo-name', angleGuide(view), t(`player.view.${view}`)),
          h('div.muted.small-hint', t(`player.view.${view}Hint`)),
          h(
            'div.row.emo-btns',
            h(
              'button.btn.small',
              {
                onclick: () => pick(view, inputs[view]),
                title: t('player.selfie'),
                'aria-label': t('player.selfie'),
              },
              emojiImg('📷', 16),
            ),
            h(
              'button.btn.small',
              {
                onclick: () => pick(view, inputs.file),
                title: t('player.uploadPicture'),
                'aria-label': t('player.uploadPicture'),
              },
              emojiImg('📁', 16),
            ),
            own && view === 'side'
              ? h(
                  'button.btn.small',
                  {
                    title: t('player.view.mirror'),
                    'aria-label': t('player.view.mirror'),
                    onclick: async () => {
                      const blob = await mirrored(own);
                      const fit = profile.fits?.side;
                      if (blob) save(view, { blob, fit: fit ? mirroredFit(fit) : null });
                    },
                  },
                  '⇋',
                )
              : null,
            own
              ? h(
                  'button.btn.small.ghost',
                  {
                    title: t('player.noPicture'),
                    onclick: async () => {
                      const r = await call('DELETE', `/api/profile/image?view=${view}`);
                      if (r.ok) {
                        profile = r.profile;
                        onProfile(profile);
                        draw();
                      }
                    },
                  },
                  '✕',
                )
              : null,
          ),
        ),
      );
    }
  }
  draw();
  return h(
    'div.col',
    h('div.muted.small-hint', t('player.view.hint')),
    grid,
    ...Object.values(inputs),
  );
}

const SLOT_ICON: Record<Slot, string> = {
  hat: '🎩',
  hair: '💇',
  glasses: '🕶️',
  outfit: '👕',
  pants: '👖',
  arms: '💪',
  cape: '🦸',
  boots: '👢',
};

/** The groups of the shop's filter: items made for men, for women, and for everybody. */
type Group = Gender | 'any';
export const GROUPS: readonly Group[] = ['male', 'female', 'any'];
export const GROUP_ICON: Record<Group, string> = { male: '♂', female: '♀', any: '❓' };

/** The shop, and `refresh` for when the character changed: filters for it again. */
export function wardrobe({ call, me, onProfile }: SectionOptions): {
  el: HTMLElement;
  refresh: () => void;
} {
  const box = h('div.col.wardrobe', h('div.muted.blink', t('common.loading')));
  let shop: ShopListing | null = null;
  let slot: Slot = 'hat';
  /** the groups on show: the ones of the player's character (nobody picked yet: everything) */
  const ownGroups = () => new Set<Group>(me().gender ? [me().gender!] : GROUPS);
  let groups = ownGroups();
  /** a gold item tapped once – the second tap buys it */
  let confirm: string | null = null;

  async function load() {
    const r = await call('GET', '/api/shop');
    if (!r.ok) return;
    shop = r as unknown as ShopListing;
    draw();
  }

  async function equip(id: string | null) {
    const r = await call('POST', '/api/profile/equip', { slot, id });
    if (!r.ok) {
      toast(t('shop.locked'), { cls: 'err' });
      return;
    }
    if (shop) shop.equip = r.profile.equip;
    onProfile(r.profile);
    draw();
  }

  async function buy(id: string) {
    confirm = null;
    const r = await call('POST', '/api/shop/buy', { id });
    if (!r.ok) {
      toast(t(r.error === 'not_enough' ? 'shop.notEnough' : 'shop.locked'), { cls: 'err' });
      draw();
      return;
    }
    shop = r.shop as ShopListing;
    onProfile(r.profile);
    toast(t('shop.bought'), { icon: emojiImg('🪙', 24) });
    // put the new item on right away
    await equip(id);
  }

  /** glasses tab: a slider moves the glasses up or down on the face (saved per profile) */
  let glassesTimer: ReturnType<typeof setTimeout> | undefined;
  function glassesSlider(): HTMLElement | null {
    // glasses on a lined up selfie find the eyes by themselves
    if (slot !== 'glasses' || !shop?.equip.glasses || (me().avatar && me().fits?.idle)) return null;
    let y = me().glassesY || 0;
    const preview = h('div.glasses-preview');
    const paint = () =>
      clear(preview).append(
        avatarEl({ ...me(), glassesY: y, equip: { ...shop?.equip } }, { pose: 'idle', scale: 3 }),
      );
    const input = h('input', {
      type: 'range',
      min: String(-GLASSES_Y_MAX),
      max: String(GLASSES_Y_MAX),
      step: '1',
      value: String(y),
      'aria-label': t('shop.glassesY'),
    }) as HTMLInputElement;
    input.addEventListener('input', () => {
      y = Number(input.value);
      paint();
      clearTimeout(glassesTimer);
      glassesTimer = setTimeout(async () => {
        const r = await call('PATCH', '/api/profile', { glassesY: y });
        if (r.ok) onProfile(r.profile);
      }, 350);
    });
    paint();
    return h(
      'div.glasses-y',
      preview,
      h(
        'label.col.glasses-y-ctl',
        h('span.lbl', t('shop.glassesY')),
        h('div.row', h('span.muted', '▲'), input, h('span.muted', '▼')),
      ),
    );
  }

  async function setTitle(key: string | null) {
    const r = await call('POST', '/api/profile/title', { key });
    if (!r.ok) return;
    if (shop) shop.title = key;
    onProfile(r.profile);
    draw();
  }

  /** the view of the preview tiles (front / side / back / top) and whether they walk */
  let view: View = 'front';
  let walk = false;

  /** The player wearing the item (preview tile). */
  const tryOn = (id: string | null) => {
    const look: Look = { ...me(), equip: { ...shop?.equip, [slot]: id || undefined } };
    return avatarEl(look, { pose: 'idle', scale: 2, view, clip: walk ? 'walk' : undefined });
  };

  /** Buttons that turn the preview tiles around, and one that lets them walk. */
  const viewBar = () =>
    h(
      'div.row.wrap.shop-views',
      VIEWS.map((v) =>
        h(
          `button.btn.small${v === view ? '.selected' : '.ghost'}`,
          {
            onclick: () => {
              view = v;
              draw();
            },
          },
          t(`player.view.${v}`),
        ),
      ),
      h(
        `button.btn.small${walk ? '.selected' : '.ghost'}`,
        {
          title: t('player.view.walk'),
          'aria-label': t('player.view.walk'),
          onclick: () => {
            walk = !walk;
            draw();
          },
        },
        walk ? '⏸' : '▶',
      ),
    );

  /** Switches for the groups; the last one stays on. */
  const groupBar = () =>
    h(
      'div.row.wrap.shop-groups',
      GROUPS.map((g) =>
        h(
          `button.btn.small${groups.has(g) ? '.selected' : '.ghost'}`,
          {
            title: t(`shop.groups.${g}`),
            'aria-pressed': String(groups.has(g)),
            onclick: () => {
              if (!groups.delete(g)) groups.add(g);
              else if (!groups.size) groups.add(g);
              draw();
            },
          },
          emojiImg(GROUP_ICON[g], 18),
          t(`shop.groups.${g}`),
        ),
      ),
    );

  function draw() {
    if (!shop) return;
    const s = shop;
    clear(box);
    const tabs = h(
      'div.row.wrap.shop-tabs',
      shop.slots.map((s) =>
        h(
          `button.btn.small${s === slot ? '.selected' : '.ghost'}`,
          {
            onclick: () => {
              slot = s;
              draw();
            },
          },
          emojiImg(SLOT_ICON[s], 18),
          t(`shop.slots.${s}`),
        ),
      ),
    );
    const grid = h('div.shop-grid');
    grid.append(
      h(
        `button.card.shop-item${!s.equip[slot] ? '.on' : ''}`,
        { onclick: () => equip(null) },
        tryOn(null),
        h('div.shop-name', t('shop.none')),
      ),
    );
    // what the player wears stays on show, whatever the filter says
    const shown = s.items.filter(
      (x) => x.slot === slot && (groups.has(x.gender ?? 'any') || s.equip[slot] === x.id),
    );
    for (const it of shown) {
      // achievement rewards stay a secret until they are unlocked
      if (it.hidden) {
        grid.append(
          h(
            'div.card.shop-item.mystery',
            { title: t('shop.secretHint') },
            h('div.shop-q', '?'),
            h('div.shop-name', '???'),
            h('span.shop-tag.ach', emojiImg('🏆', 14), t('shop.secret')),
          ),
        );
        continue;
      }
      const forSale = it.kind === 'gold' && !it.owned;
      const asking = confirm === it.id;
      const tag =
        it.kind === 'achievement'
          ? h(
              'span.shop-tag.ach',
              { title: t('shop.rewardHint') },
              emojiImg('🏆', 14),
              t('shop.reward'),
            )
          : forSale
            ? h('span.shop-tag.price', emojiImg('🪙', 14), String(it.price))
            : it.kind === 'gold'
              ? h('span.shop-tag.owned', '✔ ', t('shop.owned'))
              : null;
      grid.append(
        h(
          `button.card.shop-item${s.equip[slot] === it.id ? '.on' : ''}${forSale ? '.for-sale' : ''}${asking ? '.asking' : ''}${it.tier ? `.tier-${it.tier}` : ''}`,
          {
            title: it.tier ? `${it.name} · ${t(`shop.tiers.${it.tier}`)}` : it.name,
            onclick: () => {
              if (!forSale) return equip(it.id);
              if (asking) return buy(it.id);
              confirm = it.id;
              draw();
              return undefined;
            },
          },
          tryOn(it.id),
          h(
            'div.shop-name',
            asking
              ? s.gold >= it.price
                ? t('shop.buyConfirm', { n: it.price })
                : t('shop.notEnough')
              : it.name,
          ),
          tag,
          !it.builtin ? h('span.chip.custom', t('lobby.custom')) : null,
        ),
      );
    }
    const titles = h(
      'div.title-list',
      h(
        `button.card.title-item${!s.title ? '.on' : ''}`,
        { onclick: () => setTitle(null) },
        t('shop.noTitle'),
      ),
      s.titles.map((x) =>
        h(
          `button.card.title-item${s.title === x.key ? '.on' : ''}`,
          { onclick: () => setTitle(x.key) },
          emojiImg(x.icon, 18),
          h('span', x.text),
        ),
      ),
    );
    box.append(
      h('div.shop-gold', emojiImg('🪙', 20), h('b', t('shop.gold', { n: s.gold }))),
      h('div.muted.small-hint', ...iconText(t('shop.legend'))),
      groupBar(),
      tabs,
      viewBar(),
    );
    const slider = glassesSlider();
    if (slider) box.append(slider);
    box.append(
      grid,
      ...(shown.length ? [] : [h('div.muted.small-hint', ...iconText(t('shop.noneInGroup')))]),
      h('label.lbl', t('shop.titles')),
      s.titles.length ? titles : h('div.muted', t('shop.noTitles')),
    );
  }
  load();
  return {
    el: box,
    refresh: () => {
      groups = ownGroups();
      draw();
    },
  };
}

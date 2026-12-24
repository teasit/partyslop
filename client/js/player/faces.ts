import { h, clear, toast } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { avatarEl, emojiImg, FACE_EMOTIONS } from '../common/pixel.js';
import { mirroredFit, pickSelfie, selfieEditor, type Selfie } from './editor.js';
import type { ApiCall } from '../common/api.js';
import type { PublicProfile } from '/shared/protocol.js';
import { SELFIE_VIEWS, type FaceEmotion, type FitFace, type SelfieView } from '/shared/items.js';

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
 * Changes apply at once. The shop is a page of its own (./shop.tsx).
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

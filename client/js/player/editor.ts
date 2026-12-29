import { closeOnBack } from '../common/back.js';
import { closeBtn } from '../common/ui.js';
import { h, toast } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';
import type { Look } from '../common/pixel.js';
import type { FaceFit, FitFace, FitPoint } from '/shared/items.js';
import { alignEditor } from './align.js';

/** An edited selfie. */
export interface Selfie {
  /** a 256×256 PNG cut down to the face (transparent around it); null: the picture didn't change */
  blob: Blob | null;
  /** where the eyes and the mouth are on it (null: not lined up) */
  fit: FaceFit | null;
}

export interface SelfieOptions {
  source: Blob;
  /** which selfie it is: lined up from the front and the side, not from behind */
  face: FitFace | 'back';
  /** whose it is: the preview shows them with what they wear */
  look: Look;
  /** the picture is the player's current one: cut out already (`fit`: its eyes and mouth) */
  existing?: boolean;
  fit?: FaceFit | null;
}

/**
 * The selfie editor in two steps: cut the face out (the shared sticker editor,
 * client/js/common/sticker-editor.ts, starting with the oval), then – optional – mark the eyes and
 * the mouth so that glasses, hair and hats sit right (align.ts). Null if cancelled.
 */
export async function selfieEditor({
  source,
  face,
  look,
  existing = false,
  fit = null,
}: SelfieOptions): Promise<Selfie | null> {
  // (only loaded for somebody who takes a selfie)
  const { stickerEditor } = await import('../common/sticker-editor.js');
  const r = await stickerEditor({
    source,
    title: t('editor.title'),
    outSize: 256,
    // the head of an avatar is 40 art pixels
    previewSize: 40,
    // an existing picture is cut out already
    tool: existing ? 'move' : 'oval',
    trim: true,
  });
  if (!r) return null;
  const blob = existing && !r.changed ? null : r.blob;
  if (face === 'back') return { blob, fit: null };
  const aligned = await alignEditor({ picture: blob ?? source, face, look, start: fit });
  // skipped: the old marks only still fit the old picture
  return { blob, fit: aligned ?? (blob ? null : fit) };
}

/** The fit of a picture that was turned around (left ↔ right). */
export function mirroredFit({ eyes, mouth }: FaceFit): FaceFit {
  const flip = ([x, y]: FitPoint): FitPoint => [40 - x, y];
  return {
    eyes: eyes.length === 2 ? [flip(eyes[1]), flip(eyes[0])] : [flip(eyes[0])],
    mouth: flip(mouth),
  };
}

/**
 * A tap on 📷 / 📁. Without a picture so far: `fresh` (opens the camera or the gallery). With one it
 * asks first: edit it (`edit` gets the picture) or take a new one.
 */
export function pickSelfie(
  url: string | null | undefined,
  from: 'camera' | 'gallery',
  { fresh, edit }: { fresh: () => void; edit: (picture: Blob) => void },
) {
  if (!url) return fresh();
  const close = () => bg.remove();
  const bg = h(
    'div.sheet-bg',
    {
      onclick: (e) => {
        if (e.target === bg) close();
      },
    },
    h(
      'div.panel.sheet.picture-choice',
      closeBtn(close, { cls: 'sheet-close' }),
      h(
        'div.sheet-body',
        h('h2', t('player.pictureChoice.title')),
        h('img.picture-choice-img', { src: url, alt: '' }),
        h('div', t('player.pictureChoice.text')),
        h(
          'button.btn.block.yellow',
          {
            onclick: async () => {
              close();
              const blob = await fetch(url)
                .then((r) => (r.ok ? r.blob() : null))
                .catch(() => null);
              if (blob) edit(blob);
              else toast(t('errors.generic'), { cls: 'err' });
            },
          },
          emojiImg('🖍', 20),
          t('player.pictureChoice.edit'),
        ),
        h(
          'button.btn.ghost.block',
          {
            onclick: () => {
              close();
              // right in the tap: browsers only open the camera or the gallery from there
              fresh();
            },
          },
          emojiImg(from === 'camera' ? '📷' : '📁', 20),
          t(`player.pictureChoice.${from}`),
        ),
      ),
    ),
  );
  document.body.append(bg);
  closeOnBack(bg, close);
}

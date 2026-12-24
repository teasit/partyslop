/**
 * Avatars on the graphics chip: one texture per painted picture (AvatarSprite.frame), shared by
 * everybody who shows it. A walk cycle is uploaded once and then only switched, where one canvas
 * per avatar would be uploaded again with every step – and in several views of one scene for
 * every side they show.
 *
 *   avatar.set({ clip: 'walk', t });             // every frame
 *   sprite.texture = avatarTexture(avatar);      // … and look its texture up again
 *
 * The textures belong to this module: never destroy them. `crop`: only the top part of the figure
 * (0.62: from the waist up).
 */
import { Rectangle, Texture } from '/vendor/pixi.mjs';
import { onFrameDrop, type AvatarSprite } from '../avatar/sprite.js';

interface Kept {
  full: Texture;
  crops: Map<number, Texture>;
}

const kept = new Map<HTMLCanvasElement, Kept>();
/** pictures that are not kept (a prop in the hand …): a texture per avatar, uploaded when it changed */
const own = new WeakMap<AvatarSprite, Kept & { version: number }>();

onFrameDrop((c) => {
  // somebody may still show it: only the chip's copy goes, it would come back by itself
  kept.get(c)?.full.source?.unload();
  kept.delete(c);
});

const make = (c: HTMLCanvasElement): Kept => {
  const full = Texture.from(c, true);
  full.source.scaleMode = 'nearest';
  return { full, crops: new Map() };
};

/** a stage that ends takes the textures of its sprites with it */
const gone = (t: Texture) => t.destroyed || !t.source || t.source.destroyed;

/** The texture of the avatar's picture as it is now. */
export function avatarTexture(avatar: AvatarSprite, crop = 1): Texture {
  const frame = avatar.frame;
  let k: Kept | undefined;
  if (frame) {
    k = kept.get(frame);
    if (!k || gone(k.full)) kept.set(frame, (k = make(frame)));
  } else {
    let mine = own.get(avatar);
    if (!mine || gone(mine.full)) own.set(avatar, (mine = { ...make(avatar.canvas), version: -1 }));
    if (mine.version !== avatar.version) {
      mine.full.source.update();
      mine.version = avatar.version;
    }
    k = mine;
  }
  if (crop >= 1) return k.full;
  const { width, height } = k.full;
  const h = Math.max(1, Math.round(height * crop));
  const c = k.crops.get(crop);
  if (c && !gone(c) && c.frame.width === width && c.frame.height === h) return c;
  const cut = new Texture({ source: k.full.source, frame: new Rectangle(0, 0, width, h) });
  k.crops.set(crop, cut);
  return cut;
}

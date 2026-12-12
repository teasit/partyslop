import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { EmoteLibrary } from './emotelib.ts';
import {
  FACE_EMOTIONS,
  SLOTS,
  SLOT_FOLDERS,
  SLOT_MAX,
  customItemId,
  type FaceEmotion,
  type Item,
} from '../shared/items.ts';
import { itemFileMeta, itemPrice } from '../shared/itemfiles.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Config } from './config.ts';
import type { Store } from './store.ts';
import type { Profile } from './types.ts';

const IMG_EXT = /\.(png|jpe?g|webp|gif|avif|tiff?)$/i;
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
const SAFE_ID = /^[\w-]{1,80}$/;

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (IMG_EXT.test(e.name)) out.push(p);
  }
  return out.sort();
}

function slug(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'img'
  );
}

/**
 * Handles all images: avatar uploads, custom emote images (see EmoteLibrary) and shop items.
 * Custom pictures are downscaled once on startup into <dataDir>/cache.
 */
export class Media {
  config: Config;
  store: Store;
  avatarDir: string;
  cacheDir: string;
  /** emoji + image emotes (EMOTES_DIR, e.g. a NAS share), editable on the admin page */
  emoteLib: EmoteLibrary;
  /** custom shop items (see prepareItems) */
  items: Item[] = [];

  constructor(config: Config, store: Store) {
    this.config = config;
    this.store = store;
    this.avatarDir = path.join(config.dataDir, 'avatars');
    this.cacheDir = path.join(config.dataDir, 'cache');
    fs.mkdirSync(this.avatarDir, { recursive: true });
    this.emoteLib = new EmoteLibrary({
      dir: config.emotesDir,
      cacheDir: this.cacheDir,
      legacyEmojis: config.legacyEmotes,
    });
  }

  /** What phones and TVs show in the emote bar (changes when the admin edits emotes). */
  get emotes() {
    return this.emoteLib.list;
  }

  async prepare() {
    const t0 = Date.now();
    await this.prepareItems();
    await this.emoteLib.load();
    console.log(`[media] Bilder vorbereitet (${Date.now() - t0} ms)`);
  }

  /** Picture file of a profile: the normal face, or the selfie for an emotion (see FACE_EMOTIONS). */
  avatarPath(profileId: string, emotion: FaceEmotion | null = null): string {
    return path.join(this.avatarDir, `${profileId}${emotion ? `-${emotion}` : ''}.png`);
  }

  /**
   * New picture version (the ?v= of its URL). Never reuses a value – removing a picture resets
   * the counter to 0, so a plain +1 would hand out ?v=1 again and browsers (max-age, plus the
   * client's in-memory image cache) would keep showing the old picture.
   */
  bump(profile: Profile, emotion: FaceEmotion | null) {
    const next = (prev = 0) => Math.max(Date.now(), prev + 1);
    if (emotion) {
      profile.faces ??= {};
      profile.faces[emotion] = next(profile.faces[emotion]);
    } else profile.image = next(profile.image);
    this.store.save();
  }

  async saveAvatar(profile: Profile, buffer: Buffer, emotion: FaceEmotion | null = null) {
    await sharp(buffer, { limitInputPixels: 40e6 })
      .rotate()
      .resize(128, 128, { fit: 'contain', background: TRANSPARENT })
      .png()
      .toFile(this.avatarPath(profile.id, emotion || null));
    this.bump(profile, emotion || null);
  }

  /** Removes one picture (emotion) or – with all = true – every picture of the profile. */
  removeAvatar(profile: Profile, emotion: FaceEmotion | null = null, { all = false } = {}) {
    if (all || !emotion) {
      fs.rmSync(this.avatarPath(profile.id), { force: true });
      profile.image = 0;
    }
    if (all) {
      for (const e of FACE_EMOTIONS) fs.rmSync(this.avatarPath(profile.id, e), { force: true });
      profile.faces = {};
    } else if (emotion) {
      fs.rmSync(this.avatarPath(profile.id, emotion), { force: true });
      if (profile.faces) delete profile.faces[emotion];
    }
    this.store.save();
  }

  /**
   * Custom shop items: PNG/JPG files in <content>/shop/<hut|brille|umhang|schuhe>/ are scaled
   * down (nearest neighbour, pixel look) to the slot's maximum size and cached in cache/items.
   * Files in a sub folder "ab18" (or "nsfw") are adult items: hidden in SFW lobbies.
   * An optional "<name>.json" next to the picture sets name, price, reward and placement
   * (shared/itemfiles.ts); the placement is served as /media/items/<id>.json for the avatars.
   * Returns [{ id, slot, name, url, price, unlock, … }].
   */
  async prepareItems() {
    const dest = path.join(this.cacheDir, 'items');
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    const items: Item[] = [];
    for (const slot of SLOTS) {
      const dir = path.join(this.config.contentDir, 'shop', SLOT_FOLDERS[slot]);
      const files = walk(dir);
      // "<name>.back.png" is the back side of "<name>.png" (seen from behind, see shared/items.ts)
      const isBack = (f: string) => /\.back$/i.test(path.basename(f).replace(/\.[^.]+$/, ''));
      for (const file of files.filter((f) => !isBack(f))) {
        const name = path.basename(file).replace(/\.[^.]+$/, '');
        const id = customItemId(slot, slug(name).toLowerCase());
        if (items.some((x) => x.id === id)) continue;
        const [mw, mh] = SLOT_MAX[slot];
        const scaled = (src: string) =>
          sharp(src, { animated: false, limitInputPixels: 20e6 })
            .trim({ threshold: 0 })
            .resize(mw, mh, { fit: 'inside', kernel: 'nearest', withoutEnlargement: true });
        try {
          await scaled(file)
            .png()
            .toFile(path.join(dest, `${id}.png`));
          // the back side: its own picture, else the mirrored front (glasses: not visible from behind)
          const backFile = files.find(
            (f) =>
              isBack(f) &&
              path
                .basename(f)
                .replace(/\.[^.]+$/, '')
                .slice(0, -5)
                .toLowerCase() === name.toLowerCase(),
          );
          const backPath = path.join(dest, `${id}--back.png`);
          if (backFile) await scaled(backFile).png().toFile(backPath);
          else if (slot === 'glasses')
            await sharp({
              create: {
                width: 1,
                height: 1,
                channels: 4,
                background: { r: 0, g: 0, b: 0, alpha: 0 },
              },
            })
              .png()
              .toFile(backPath);
          else await scaled(file).flop().png().toFile(backPath);
          // a sub folder "ab18" / "nsfw" marks adult items (hidden in SFW lobbies)
          const adultFolder = path
            .relative(dir, path.dirname(file))
            .split(path.sep)
            .some((d) => /^(ab ?18|nsfw|18\+?)$/i.test(d));
          const { meta, problems } = this.itemMeta(file, slot);
          if (problems.length)
            console.warn(
              `[media] ${path.basename(file, path.extname(file))}.json: ${problems.join('; ')}`,
            );
          const nsfw = meta.nsfw ?? adultFolder;
          // the placement for the avatars (always written: no 404 for items without a JSON)
          fs.writeFileSync(path.join(dest, `${id}.json`), JSON.stringify(meta.anchors));
          items.push({
            ...meta.anchors,
            id,
            slot,
            name: meta.name ?? name.replace(/[_-]+/g, ' '),
            url: `/media/items/${id}.png`,
            price: itemPrice(meta),
            unlock: meta.unlock ?? null,
            custom: true,
            ...(meta.tier ? { tier: meta.tier } : {}),
            ...(nsfw ? { nsfw: true } : {}),
          });
        } catch (e) {
          console.warn(`[media] Shop-Bild übersprungen: ${file} (${(e as Error).message})`);
        }
      }
    }
    this.items = items;
    if (items.length) console.log(`[media] ${items.length} eigene Shop-Artikel vorbereitet`);
    return items;
  }

  /** The settings of a custom item: "<name>.json" next to its picture (shared/itemfiles.ts). */
  private itemMeta(file: string, slot: (typeof SLOTS)[number]) {
    const json = file.replace(/\.[^.]+$/, '.json');
    let raw: unknown = {};
    if (fs.existsSync(json))
      try {
        raw = JSON.parse(fs.readFileSync(json, 'utf8'));
      } catch (e) {
        return {
          meta: { anchors: {} },
          problems: [`not valid JSON (${(e as Error).message})`],
        };
      }
    return itemFileMeta(raw, slot, this.config.lang);
  }

  /** Serves /media/{avatars|emotes|faces|…}/<id>.png (faces: "Wer bin ich?"; emotes: also .gif) */
  serve(res: ServerResponse, pathname: string, req?: IncomingMessage): boolean {
    // custom items: picture and placement may change with the files – revalidated on every use
    const item = pathname.match(/^\/media\/items\/([\w-]+)\.(png|json)$/);
    if (item && SAFE_ID.test(item[1]))
      return this.sendFresh(
        res,
        path.join(this.cacheDir, 'items', `${item[1]}.${item[2]}`),
        item[2] === 'png' ? 'image/png' : 'application/json',
        req,
      );
    const gif = pathname.match(/^\/media\/emotes\/([\w-]+)\.gif$/);
    if (gif)
      return (
        SAFE_ID.test(gif[1]) && this.send(res, this.emoteLib.cached(gif[1], 'gif'), 'image/gif')
      );
    const m = pathname.match(
      /^\/media\/(avatars|emotes|faces|maps|photos|items|wimmel)\/([\w-]+)\.png$/,
    );
    if (!m || !SAFE_ID.test(m[2])) return false;
    const file =
      m[1] === 'avatars'
        ? this.avatarPath(m[2])
        : m[1] === 'emotes'
          ? this.emoteLib.cached(m[2], 'png')
          : path.join(this.cacheDir, m[1], `${m[2]}.png`);
    return this.send(res, file, 'image/png');
  }

  /** no-cache + Last-Modified: the browser keeps it, but asks (304) whether it changed. */
  private sendFresh(
    res: ServerResponse,
    file: string,
    type: string,
    req?: IncomingMessage,
  ): boolean {
    let mtime: Date;
    try {
      mtime = fs.statSync(file).mtime;
    } catch {
      return false;
    }
    const modified = mtime.toUTCString();
    const since = req?.headers['if-modified-since'];
    if (since && Date.parse(since) >= Math.floor(mtime.getTime() / 1000) * 1000) {
      res.writeHead(304, { 'Cache-Control': 'no-cache', 'Last-Modified': modified });
      res.end();
      return true;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      'Last-Modified': modified,
    });
    fs.createReadStream(file).pipe(res);
    return true;
  }

  private send(res: ServerResponse, file: string | null, type: string): boolean {
    if (!file || !fs.existsSync(file)) return false;
    res.writeHead(200, {
      'Content-Type': type,
      // avatar and emote URLs carry a ?v= version, so they can be cached
      'Cache-Control': 'public, max-age=86400',
    });
    fs.createReadStream(file).pipe(res);
    return true;
  }
}

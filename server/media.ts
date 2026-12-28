import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { EmoteLibrary } from './emotelib.ts';
import {
  FACE_EMOTIONS,
  isSelfieView,
  SELFIE_VIEWS,
  type FaceEmotion,
  type FaceFit,
  type SelfieView,
} from '../shared/items.ts';
import { prepareItems, type ItemDef } from './items.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendFile } from './web.ts';
import type { Config } from './config.ts';
import type { Store } from './store.ts';
import type { Profile } from './types.ts';

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
const SAFE_ID = /^[\w-]{1,80}$/;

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
  /** the item catalog: built-in and custom items (server/items.ts) */
  items: ItemDef[] = [];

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

  /** the emote pictures are ready (they load in the background, see prepare) */
  emotesReady: Promise<void> = Promise.resolve();

  /**
   * On startup: the shop items (quick – the avatars need them), then the emote pictures in the
   * background. Those can take long (animated GIFs from a NAS): the server is open meanwhile and
   * each emote joins the bar as soon as it is ready.
   */
  async prepare() {
    const t0 = Date.now();
    await this.prepareItems();
    console.log(`[media] Shop-Artikel bereit (${Date.now() - t0} ms), Emotes laden im Hintergrund`);
    this.emotesReady = this.emoteLib.load().catch((e) => {
      console.error('[emotes] Laden fehlgeschlagen:', e);
    });
  }

  /**
   * Picture file of a profile: the normal face, the selfie for an emotion (see FACE_EMOTIONS) or
   * for a view (side / back, see SELFIE_VIEWS).
   */
  avatarPath(profileId: string, emotion: FaceEmotion | SelfieView | null = null): string {
    return path.join(this.avatarDir, `${profileId}${emotion ? `-${emotion}` : ''}.png`);
  }

  /**
   * New picture version (the ?v= of its URL). Never reuses a value – removing a picture resets
   * the counter to 0, so a plain +1 would hand out ?v=1 again and browsers (max-age, plus the
   * client's in-memory image cache) would keep showing the old picture.
   */
  bump(profile: Profile, emotion: FaceEmotion | SelfieView | null) {
    const next = (prev = 0) => Math.max(Date.now(), prev + 1);
    if (isSelfieView(emotion)) {
      profile.views ??= {};
      profile.views[emotion] = next(profile.views[emotion]);
    } else if (emotion) {
      profile.faces ??= {};
      profile.faces[emotion] = next(profile.faces[emotion]);
    } else profile.image = next(profile.image);
    this.store.save();
  }

  /** Saves a picture; `fit`: where the eyes and the mouth are on it (the old one's are gone). */
  async saveAvatar(
    profile: Profile,
    buffer: Buffer,
    emotion: FaceEmotion | SelfieView | null = null,
    fit: FaceFit | null = null,
  ) {
    await sharp(buffer, { limitInputPixels: 40e6 })
      .rotate()
      .resize(128, 128, { fit: 'contain', background: TRANSPARENT })
      .png()
      .toFile(this.avatarPath(profile.id, emotion || null));
    this.setFit(profile, emotion, fit);
    this.bump(profile, emotion || null);
  }

  /** Where the eyes and the mouth are on a picture of the profile (null: not lined up). */
  setFit(profile: Profile, emotion: FaceEmotion | SelfieView | null, fit: FaceFit | null) {
    if (emotion === 'back') return;
    const face = emotion ?? 'idle';
    if (fit) (profile.fits ??= {})[face] = fit;
    else if (profile.fits) delete profile.fits[face];
    this.store.save();
  }

  /** Removes one picture (emotion / view) or – with all = true – every picture of the profile. */
  removeAvatar(
    profile: Profile,
    emotion: FaceEmotion | SelfieView | null = null,
    { all = false } = {},
  ) {
    if (all) delete profile.fits;
    else this.setFit(profile, emotion, null);
    if (isSelfieView(emotion) && !all) {
      fs.rmSync(this.avatarPath(profile.id, emotion), { force: true });
      if (profile.views) delete profile.views[emotion];
      this.store.save();
      return;
    }
    if (all || !emotion) {
      fs.rmSync(this.avatarPath(profile.id), { force: true });
      profile.image = 0;
    }
    if (all) {
      for (const e of [...FACE_EMOTIONS, ...SELFIE_VIEWS])
        fs.rmSync(this.avatarPath(profile.id, e), { force: true });
      profile.faces = {};
      profile.views = {};
    } else if (emotion && !isSelfieView(emotion)) {
      fs.rmSync(this.avatarPath(profile.id, emotion), { force: true });
      if (profile.faces) delete profile.faces[emotion];
    }
    this.store.save();
  }

  /** Reads the shop items (built-in + custom) into the catalog (server/items.ts). */
  async prepareItems() {
    const dest = path.join(this.cacheDir, 'items');
    this.items = await prepareItems({
      customDir: path.join(this.config.contentDir, 'shop'),
      dest,
      lang: this.config.lang,
    });
    // the catalog for the avatars (no prices: those are the shop's business)
    fs.writeFileSync(
      path.join(dest, 'items.json'),
      JSON.stringify(this.items.map(({ price, ...it }) => it)),
    );
    const custom = this.items.filter((it) => !it.builtin).length;
    if (custom) console.log(`[media] ${custom} eigene Shop-Artikel vorbereitet`);
    return this.items;
  }

  /** Serves /media/{avatars|emotes|faces|…}/<id>.png (faces: "Wer bin ich?"; emotes: also .gif) */
  serve(res: ServerResponse, pathname: string, req?: IncomingMessage): boolean {
    // the item catalog: changes with the files – revalidated on every use; its picture URLs
    // carry a content hash (?v=), so the pictures themselves are cached for good
    if (pathname === '/media/items.json')
      return this.sendFresh(
        res,
        path.join(this.cacheDir, 'items', 'items.json'),
        'application/json',
        req,
      );
    const item = pathname.match(/^\/media\/items\/([\w-]+)\.png$/);
    if (item)
      return (
        SAFE_ID.test(item[1]) &&
        this.send(res, path.join(this.cacheDir, 'items', `${item[1]}.png`), 'image/png', true)
      );
    const gif = pathname.match(/^\/media\/emotes\/([\w-]+)\.gif$/);
    if (gif)
      return (
        SAFE_ID.test(gif[1]) && this.send(res, this.emoteLib.cached(gif[1], 'gif'), 'image/gif')
      );
    // the shapes of a map (server/geo.ts): some hundred KB of text, sent compressed; the name
    // carries a version
    const shapes = pathname.match(/^\/media\/maps\/([\w-]+\.json)$/);
    if (shapes && req)
      return sendFile(
        req,
        res,
        path.join(this.cacheDir, 'maps', shapes[1]),
        'public, max-age=86400',
      );
    const m = pathname.match(/^\/media\/(avatars|emotes|faces|maps|photos|wimmel)\/([\w-]+)\.png$/);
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

  private send(res: ServerResponse, file: string | null, type: string, immutable = false): boolean {
    if (!file || !fs.existsSync(file)) return false;
    res.writeHead(200, {
      'Content-Type': type,
      // avatar and emote URLs carry a ?v= version, so they can be cached
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
    });
    fs.createReadStream(file).pipe(res);
    return true;
  }
}

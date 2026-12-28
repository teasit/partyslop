/**
 * One character on several servers: a phone fetches it from the server it played on before (docs:
 * features.md, "A character on several servers").
 *
 *   1. This server hands the phone a one-time number (start) and the phone opens /transfer on the
 *      other server in a window.
 *   2. The other server knows the phone by its cookie. After a tap there it signs the character for
 *      exactly this address and number (give); the window passes it on to the page that opened it.
 *   3. This server checks all of it (take): a new profile, or progress for one that is linked.
 *
 * The servers never talk to each other. The signature proves which server the data is from – not that
 * it is honest: whoever runs a server can sign anything. So gold, items, achievements and stats only
 * count from servers the admin trusts; everybody else's character only brings its looks. VIP status,
 * PINs and the limits of a VIP never travel.
 *
 * What can be added up (gold, games, wins …) is kept per server (Profile.imports), so nothing counts
 * twice, however often and in whichever direction a character is fetched.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Config } from './config.ts';
import type { Media } from './media.ts';
import type { Store } from './store.ts';
import type { GameStats, Profile, ProgressPart, TrustedServer } from './types.ts';
import { ARCADE_GAMES } from './arcade.ts';
import { cleanName, randomId } from './util.ts';
import {
  FACE_EMOTIONS,
  SELFIE_VIEWS,
  faceFitOf,
  glassesYOf,
  isFitFace,
  isGender,
  isSelfieView,
  isSlot,
  type FaceEmotion,
  type SelfieView,
} from '../shared/items.ts';

/** The window on the other server may stay open this long. */
const NONCE_MS = 15 * 60_000;
const MAX_NONCES = 5000;
/** What a phone may send in `take`: up to ten pictures of 128 × 128 pixels. */
export const TAKE_LIMIT = 2 * 1024 * 1024;
const MAX_IMAGE = 200 * 1024;
const FETCH_MS = 8000;
const CONTEXT = 'partyslop-transfer:1\n';

const KEY_RE = /^[\w-]{43}$/;
/** a profile on a server: "<public key>:<profile id>" */
const LINK_RE = /^[\w-]{43}:[\w-]{1,40}$/;
const NAME_RE = /^[\w-]{1,40}$/;
const ACH_RE = /^[\w-]{1,40}:[\w-]{1,60}$/;
/** Stats that are records: the better one counts, they are not added up. */
const isRecordStat = (key: string) => /^(best|biggest)/.test(key);

type Picture = 'idle' | FaceEmotion | SelfieView;
const PICTURES: Picture[] = ['idle', ...FACE_EMOTIONS, ...SELFIE_VIEWS];

/** What one server signs for another one. */
interface Passport {
  /** the address and the one-time number it is for */
  to: string;
  nonce: string;
  /** the character: "<key>:<id>" */
  id: string;
  look: Pick<Profile, 'name' | 'color' | 'gender' | 'glassesY' | 'fits' | 'equip' | 'title'>;
  /** base64 PNGs */
  images: Partial<Record<Picture, string>>;
  /** what it earned on each server */
  parts: Record<string, ProgressPart>;
  records: Record<string, Record<string, number>>;
  achievements: Profile['achievements'];
  owned: string[];
  arcade: Record<string, number>;
}

export interface Signed {
  data: string;
  sig: string;
  key: string;
}

/** A passport whose signature is right, and whether this server believes its progress. */
export interface Checked {
  passport: Passport;
  trusted: boolean;
}

const obj = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
/** A whole number from another server, dates included (0 for anything else). */
const int = (x: unknown): number =>
  Number.isSafeInteger(x) && Math.abs(x as number) <= 1e13 ? (x as number) : 0;
const count = (x: unknown): number => Math.max(0, int(x));
/** The entries of an object with valid keys – never `__proto__` and the like. */
const entries = (x: unknown, key: RegExp, max: number): [string, unknown][] =>
  Object.entries(obj(x))
    .filter(([k]) => key.test(k) && !(k in Object.prototype))
    .slice(0, max);

const emptyPart = (at = 0): ProgressPart => ({
  at,
  gold: 0,
  played: 0,
  won: 0,
  parties: 0,
  games: {},
});

/** `a` + `sign` × `b`, without the date. */
function add(a: ProgressPart, b: ProgressPart, sign: 1 | -1) {
  a.gold += sign * b.gold;
  a.played += sign * b.played;
  a.won += sign * b.won;
  a.parties += sign * b.parties;
  for (const [game, stats] of Object.entries(b.games)) {
    const g = (a.games[game] ??= {});
    for (const [k, n] of Object.entries(stats)) g[k] = (g[k] ?? 0) + sign * n;
  }
}

/** Everything of a profile that adds up. */
function totals(p: Profile): ProgressPart {
  const games: ProgressPart['games'] = {};
  for (const [id, stats] of Object.entries(p.stats.games))
    games[id] = Object.fromEntries(Object.entries(stats).filter(([k]) => !isRecordStat(k)));
  return {
    at: 0,
    gold: p.gold ?? 0,
    played: p.stats.gamesPlayed,
    won: p.stats.gamesWon,
    parties: p.stats.partiesWon ?? 0,
    games,
  };
}

/** What a profile earned on this server: everything but what it brought along. */
export function ownPart(p: Profile, at = Date.now()): ProgressPart {
  const own = totals(p);
  for (const part of Object.values(p.imports ?? {})) add(own, part, -1);
  return { ...own, at };
}

function partOf(x: unknown): ProgressPart {
  const o = obj(x);
  return {
    // (a clock that runs ahead must not block what comes later)
    at: Math.min(count(o.at), Date.now()),
    // gold can be below 0: spent here, earned there
    gold: int(o.gold),
    played: count(o.played),
    won: count(o.won),
    parties: count(o.parties),
    games: Object.fromEntries(
      entries(o.games, NAME_RE, 200).map(([id, stats]) => [
        id,
        Object.fromEntries(
          entries(stats, NAME_RE, 60)
            .filter(([k]) => !isRecordStat(k))
            .map(([k, n]) => [k, int(n)]),
        ),
      ]),
    ),
  };
}

/** Adds what a trusted server says to a profile. `skip`: characters that count elsewhere here. */
export function mergeProgress(p: Profile, pass: Passport, skip: (link: string) => boolean) {
  const imports = (p.imports ??= {});
  const game = (id: string): GameStats => (p.stats.games[id] ??= { played: 0, won: 0 });
  for (const [link, raw] of entries(pass.parts, LINK_RE, 50)) {
    if (skip(link)) continue;
    const part = partOf(raw);
    const known = imports[link] ?? emptyPart();
    if (part.at <= known.at) continue;
    const diff = structuredClone(part);
    add(diff, known, -1);
    p.gold = (p.gold ?? 0) + diff.gold;
    p.stats.gamesPlayed += diff.played;
    p.stats.gamesWon += diff.won;
    if (diff.parties) p.stats.partiesWon = (p.stats.partiesWon ?? 0) + diff.parties;
    for (const [id, stats] of Object.entries(diff.games))
      for (const [k, n] of Object.entries(stats)) if (n) game(id)[k] = (game(id)[k] ?? 0) + n;
    imports[link] = part;
  }
  for (const [id, stats] of entries(pass.records, NAME_RE, 200))
    for (const [k, n] of entries(stats, NAME_RE, 60))
      if (isRecordStat(k) && int(n) > (p.stats.games[id]?.[k] ?? 0)) game(id)[k] = int(n);
  for (const [key, raw] of entries(pass.achievements, ACH_RE, 2000)) {
    const a = obj(raw);
    const at = Math.min(count(a.at) || Date.now(), Date.now());
    const mine = p.achievements[key];
    p.achievements[key] = {
      at: Math.min(mine?.at ?? at, at),
      count: Math.max(mine?.count ?? 0, count(a.count), 1),
    };
  }
  const owned = (Array.isArray(pass.owned) ? pass.owned : [])
    .filter((id): id is string => typeof id === 'string' && NAME_RE.test(id))
    .slice(0, 2000);
  if (owned.length) p.owned = [...new Set([...(p.owned ?? []), ...owned])];
  const arcade = obj(pass.arcade);
  for (const { id, max } of ARCADE_GAMES) {
    const n = Math.min(count(arcade[id]), max);
    if (n > (p.arcade?.[id] ?? 0)) (p.arcade ??= {})[id] = n;
  }
}

export class Transfer {
  #store: Store;
  #media: Media;
  #config: Config;
  #private: crypto.KeyObject;
  /** this server's public key (Ed25519, base64url): what others trust */
  readonly key: string;
  /** one-time number → the device it was made for */
  #nonces = new Map<string, { hash: string; until: number }>();

  constructor(config: Config, store: Store, media: Media) {
    this.#config = config;
    this.#store = store;
    this.#media = media;
    const file = path.join(config.dataDir, 'transfer.key');
    if (fs.existsSync(file)) this.#private = crypto.createPrivateKey(fs.readFileSync(file));
    else {
      this.#private = crypto.generateKeyPairSync('ed25519').privateKey;
      const pem = this.#private.export({ type: 'pkcs8', format: 'pem' });
      fs.writeFileSync(file, pem, { mode: 0o600 });
    }
    this.key = String(crypto.createPublicKey(this.#private).export({ format: 'jwk' }).x);
  }

  // ------------------------------------------------------------------ trusted servers (admin)

  trusted(): TrustedServer[] {
    return Object.values(this.#store.data.trustedServers ?? {});
  }

  /** Trusts the server at this address from now on: asks it for its key. */
  async trust(input: unknown): Promise<'ok' | 'bad_url' | 'unreachable' | 'no_server' | 'self'> {
    const url = originOf(input);
    if (!url) return 'bad_url';
    let info: Record<string, unknown>;
    try {
      const res = await fetch(`${url}/api/transfer/key`, {
        signal: AbortSignal.timeout(FETCH_MS),
        redirect: 'error',
      });
      if (!res.ok) return 'no_server';
      info = obj(await res.json());
    } catch (e) {
      return e instanceof SyntaxError ? 'no_server' : 'unreachable';
    }
    const { key } = info;
    if (typeof key !== 'string' || !KEY_RE.test(key)) return 'no_server';
    if (key === this.key) return 'self';
    // the address phones use, when the server knows it (the admin may have typed one in the LAN)
    const address = originOf(info.url) ?? url;
    (this.#store.data.trustedServers ??= {})[key] = { key, url: address, at: Date.now() };
    this.#store.save();
    return 'ok';
  }

  distrust(key: string): boolean {
    const all = this.#store.data.trustedServers;
    if (!all || !Object.hasOwn(all, key)) return false;
    delete all[key];
    this.#store.save();
    return true;
  }

  // ------------------------------------------------------------------ giving a character away

  /** The character of this profile, signed for the server at `to`. */
  give(p: Profile, to: string, nonce: string): Signed {
    const id = `${this.key}:${p.id}`;
    const images: Passport['images'] = {};
    for (const pic of PICTURES) {
      const has = pic === 'idle' ? p.image : isSelfieView(pic) ? p.views?.[pic] : p.faces?.[pic];
      if (!has) continue;
      try {
        const file = this.#media.avatarPath(p.id, pic === 'idle' ? null : pic);
        images[pic] = fs.readFileSync(file).toString('base64');
      } catch {
        /* the file is gone: without this picture */
      }
    }
    const records: Passport['records'] = {};
    for (const [game, stats] of Object.entries(p.stats.games)) {
      const best = Object.entries(stats).filter(([k]) => isRecordStat(k));
      if (best.length) records[game] = Object.fromEntries(best);
    }
    const { name, color, gender, glassesY, fits, equip, title } = p;
    const pass: Passport = {
      to,
      nonce,
      id,
      look: { name, color, gender, glassesY, fits, equip, title },
      images,
      parts: { ...p.imports, [id]: ownPart(p) },
      records,
      achievements: p.achievements,
      owned: p.owned ?? [],
      arcade: Object.fromEntries(Object.entries(p.arcade ?? {}).map(([k, n]) => [k, n ?? 0])),
    };
    const data = JSON.stringify(pass);
    const sig = crypto.sign(null, Buffer.from(CONTEXT + data), this.#private).toString('base64url');
    return { data, sig, key: this.key };
  }

  // ------------------------------------------------------------------ taking one in

  /**
   * The phone is on the address the server is known by (PUBLIC_URL, else the one it asked for): the
   * other server signs for exactly this one.
   */
  isHere(req: IncomingMessage, origin: unknown): boolean {
    const o = originOf(origin);
    const here = this.#config.publicUrl
      ? new URL(this.#config.publicUrl).host
      : String(req.headers.host ?? '').toLowerCase();
    return !!o && new URL(o).host === here;
  }

  /** A one-time number for this device. */
  start(hash: string): string {
    const now = Date.now();
    for (const [n, v] of this.#nonces) if (v.until < now) this.#nonces.delete(n);
    while (this.#nonces.size >= MAX_NONCES) this.#nonces.delete(this.#nonces.keys().next().value!);
    const nonce = randomId(24);
    this.#nonces.set(nonce, { hash, until: now + NONCE_MS });
    return nonce;
  }

  /** The number was used. */
  done(nonce: string) {
    this.#nonces.delete(nonce);
  }

  /** Checks signature, address and number of what a phone brought along (null: refused). */
  check(req: IncomingMessage, hash: string, body: unknown): Checked | null {
    const { data, sig, key } = obj(body);
    if (typeof data !== 'string' || typeof sig !== 'string' || typeof key !== 'string') return null;
    if (!KEY_RE.test(key) || key === this.key) return null;
    let pass: Passport;
    try {
      const pub = crypto.createPublicKey({
        key: { kty: 'OKP', crv: 'Ed25519', x: key },
        format: 'jwk',
      });
      if (!crypto.verify(null, Buffer.from(CONTEXT + data), pub, Buffer.from(sig, 'base64url')))
        return null;
      pass = obj(JSON.parse(data)) as unknown as Passport;
    } catch {
      return null;
    }
    const nonce = typeof pass.nonce === 'string' ? this.#nonces.get(pass.nonce) : undefined;
    if (!nonce || nonce.hash !== hash || nonce.until < Date.now()) return null;
    if (!this.isHere(req, pass.to)) return null;
    // a server only speaks for its own characters
    if (typeof pass.id !== 'string' || !LINK_RE.test(pass.id) || !pass.id.startsWith(`${key}:`))
      return null;
    return { passport: pass, trusted: Object.hasOwn(this.#store.data.trustedServers ?? {}, key) };
  }

  /** The profile here that is this character already: fetched before, or once made here. */
  linked({ passport }: Checked): Profile | null {
    const { id } = passport;
    const here = Object.keys(obj(passport.parts))
      .filter((l) => l.startsWith(`${this.key}:`))
      .map((l) => this.#store.profile(l.slice(this.key.length + 1)));
    const imported = this.#store.profiles().find((p) => p.imports && Object.hasOwn(p.imports, id));
    return imported ?? here.find((p) => p && !p.guest) ?? null;
  }

  /** Links the profile with the character; its progress counts when the server is trusted. */
  link(p: Profile, { passport, trusted }: Checked) {
    (p.imports ??= {})[passport.id] ??= emptyPart();
    if (trusted)
      mergeProgress(p, passport, (link) => {
        // what was earned here is here already – and nothing counts for two profiles
        if (link.startsWith(`${this.key}:`))
          return !!this.#store.profile(link.slice(this.key.length + 1));
        return this.#store
          .profiles()
          .some((o) => o !== p && !!o.imports && Object.hasOwn(o.imports, link));
      });
    this.#store.save();
  }

  /** Name, colour … of the character, checked like a phone's (`palette`: the colours there are). */
  basics({ passport }: Checked, palette: string[]) {
    const look = obj(passport.look);
    return {
      name: cleanName(look.name),
      color: palette.includes(look.color as string) ? (look.color as string) : palette[0],
      gender: isGender(look.gender) ? look.gender : undefined,
    };
  }

  /** Dresses a new profile like the character: pictures, glasses, outfit, title. */
  async dress(p: Profile, { passport }: Checked) {
    const look = obj(passport.look);
    const y = glassesYOf(look.glassesY);
    if (y) p.glassesY = y;
    // (what it may not wear here isn't shown: Shop.equipOf, titleOf)
    for (const [slot, id] of Object.entries(obj(look.equip)))
      if (isSlot(slot) && typeof id === 'string' && NAME_RE.test(id)) (p.equip ??= {})[slot] = id;
    if (typeof look.title === 'string' && ACH_RE.test(look.title)) p.title = look.title;
    const images = obj(passport.images);
    const fits = obj(look.fits);
    for (const pic of PICTURES) {
      const b64 = images[pic];
      if (typeof b64 !== 'string' || b64.length > MAX_IMAGE) continue;
      const fit = isFitFace(pic) ? faceFitOf(fits[pic], pic) : null;
      try {
        // the same way as an upload: decoded, scaled and written again
        await this.#media.saveAvatar(
          p,
          Buffer.from(b64, 'base64'),
          pic === 'idle' ? null : pic,
          fit,
        );
      } catch {
        /* no picture: the pixel face */
      }
    }
    this.#store.save();
  }
}

/** The origin of an http(s) address, or null. */
export function originOf(x: unknown): string | null {
  if (typeof x !== 'string' || x.length > 300) return null;
  try {
    const u = new URL(x);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
}

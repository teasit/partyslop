// Accounts (config.accounts): a guest or a profile gets an e-mail address and a password and can then
// be opened on any phone. Nobody is asked for one before playing. The address is not verified; it is
// the name of the login and the way back in after a forgotten password. Without a mail account
// (server/mail.ts) the admin sets a new password.
import crypto from 'node:crypto';
import type { PasswordHash, Profile } from './types.ts';
import type { Config } from './config.ts';
import type { Store } from './store.ts';
import type { AccountsMode } from '../shared/protocol.ts';
import { PASSWORD_MAX, PASSWORD_MIN } from '../shared/protocol.ts';
import { genCode, LOCK_RULES, type Auth } from './auth.ts';
import { randomId, sha256 } from './util.ts';
import { Mailer } from './mail.ts';

/** scrypt as OWASP recommends it for passwords with 32 MB: N = 2^15, r = 8, p = 3. */
const COST = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LEN = 32;

/** How long the link of a mail works. */
export const RESET_MS = 60 * 60_000;

/** An address as it is stored and compared – null: not one. (Nothing a mail header could stumble over.) */
export function emailOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().normalize('NFKC').toLowerCase();
  return s.length <= 254 &&
    /^[^\s@<>()[\]\\,;:"\p{C}]{1,64}@[^\s@<>()[\]\\,;:"\p{C}]+\.[^\s@<>()[\]\\,;:".\p{C}]{2,}$/u.test(
      s,
    )
    ? s
    : null;
}

/** A password somebody may set (the same characters, however the keyboard composes them) – or null. */
export function passwordOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > PASSWORD_MAX * 4) return null;
  const s = v.normalize('NFKC');
  const n = [...s].length;
  return n >= PASSWORD_MIN && n <= PASSWORD_MAX ? s : null;
}

function scrypt(password: string, salt: string, { N, r, p }: typeof COST): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, KEY_LEN, { N, r, p, maxmem: 256 * N * r }, (e, key) =>
      e ? reject(e) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = crypto.randomBytes(16).toString('hex');
  return { ...COST, salt, hash: (await scrypt(password, salt, COST)).toString('hex') };
}

export async function verifyPassword(password: string, rec: PasswordHash): Promise<boolean> {
  const a = await scrypt(password, rec.salt, rec);
  const b = Buffer.from(rec.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Refused: locked for `wait` ms after too many wrong ones, or just wrong. */
export type LoginResult = { ok: true; profile: Profile } | { ok: false; wait: number };

export class Accounts {
  readonly #config: Config;
  readonly #store: Store;
  readonly #auth: Auth;
  readonly #mailer: Mailer;
  /** sha256 of a mail's token → whose password it sets (gone with a restart: ask for a new mail) */
  readonly #resets = new Map<string, { id: string; until: number }>();
  /** hashing takes a while and 32 MB: one after the other – so parallel tries can't get past the limits */
  #queue: Promise<unknown> = Promise.resolve();
  /** an unknown address takes as long as a wrong password */
  readonly #dummy = hashPassword(randomId());

  constructor(config: Config, store: Store, auth: Auth, mailer = new Mailer(config)) {
    this.#config = config;
    this.#store = store;
    this.#auth = auth;
    this.#mailer = mailer;
  }

  /** `mail`: a forgotten password is reset by mail (the link needs PUBLIC_URL), `admin`: by the admin. */
  get mode(): AccountsMode {
    if (!this.#config.accounts) return 'off';
    return this.#mailer.enabled && this.#config.publicUrl ? 'mail' : 'admin';
  }

  byEmail(email: string): Profile | null {
    return this.#store.profiles().find((p) => p.account?.email === email) ?? null;
  }

  #serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(work);
    this.#queue = run.catch(() => {});
    return run;
  }

  hash(password: string): Promise<PasswordHash> {
    return this.#serial(() => hashPassword(password));
  }

  /** Checks a login. Wrong ones count for the address (from anywhere) and for the IP. */
  login(email: string | null, password: unknown, ip: string): Promise<LoginResult> {
    const keys = [`login:${email}`, `login-ip:${ip}`];
    return this.#serial(async () => {
      const wait = Math.max(...keys.map((k) => this.#auth.lockedFor(k)));
      if (wait) return { ok: false, wait };
      const profile = email ? this.byEmail(email) : null;
      const given = passwordOf(password);
      const right = await verifyPassword(
        given ?? '',
        profile?.account?.pass ?? (await this.#dummy),
      );
      if (profile?.account && given && right) {
        this.#auth.clearFailures(keys[0]);
        return { ok: true, profile };
      }
      this.#auth.fail(keys[0], LOCK_RULES.login);
      this.#auth.fail(keys[1], LOCK_RULES.loginIp);
      return { ok: false, wait: 0 };
    });
  }

  /** Sends the link for a new password, if there is such an account (the caller never says so). */
  forgot(email: string, subject: string, text: (url: string) => string) {
    const key = `forgot:${email}`;
    const profile = this.byEmail(email);
    if (this.mode !== 'mail' || !profile || this.#auth.lockedFor(key)) return;
    this.#auth.fail(key, LOCK_RULES.forgot);
    const now = Date.now();
    for (const [k, r] of this.#resets) if (r.until < now) this.#resets.delete(k);
    const token = randomId(32);
    this.#resets.set(sha256(token), { id: profile.id, until: now + RESET_MS });
    // behind the #: it reaches neither a log nor another site
    this.#mailer
      .send(email, subject, text(`${this.#config.publicUrl}/#reset=${token}`))
      .catch((e: Error) => console.error('[mail] Mail nicht verschickt:', e.message));
  }

  /** The links sent so far no longer work (another address or password). */
  dropResets(p: Profile) {
    for (const [k, r] of this.#resets) if (r.id === p.id) this.#resets.delete(k);
  }

  /** The profile a mail's link belongs to; the link works once. */
  takeReset(token: unknown): Profile | null {
    const key = sha256(String(token ?? ''));
    const r = this.#resets.get(key);
    this.#resets.delete(key);
    const p = r && r.until >= Date.now() ? this.#store.profile(r.id) : null;
    return p?.account ? p : null;
  }

  /**
   * A new password after a forgotten one. Whoever had the profile until now is signed out: all its
   * phones, a VIP's host logins, every other link (RoomManager.resetPassword closes the connections).
   */
  async reset(p: Profile, password: string) {
    const pass = await this.hash(password);
    if (!p.account) return;
    p.account.pass = pass;
    this.dropResets(p);
    this.#auth.clearFailures(`login:${p.account.email}`);
    this.#store.release(p);
    this.#auth.revokeHostSessions(p.id);
  }
}

/** A password the admin reads out: 12 letters nobody mixes up. */
export const madePassword = () =>
  Array.from({ length: 3 }, () => genCode(4).toLowerCase()).join('-');

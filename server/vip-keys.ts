/**
 * A VIP's own API keys: with them the AI moderator and Street View work in the lobbies this VIP hosts
 * when the server itself has no key (ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_MAPS_KEY). A key of
 * the server counts for everybody and comes first; the VIP's own one then isn't used.
 *
 * `depsFor(vip, deps)` is what a lobby of that VIP works with: the same services, but its own
 * moderator (model, voice, limit, usage) and its own Google key in the config. When another VIP
 * takes the lobby over, it gets theirs (Room.d).
 *
 * The keys are in <DATA_DIR>/vip-keys.json, encrypted (AES-256-GCM) with VIP_KEYS_SECRET or a secret
 * made once in <DATA_DIR>/vip-keys.secret. They never go back to a browser – only their last four
 * characters do; the exception is the Google key, which Google's script needs in the browsers.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { moderatorConfig, type Config } from './config.ts';
import { ModeratorService } from './moderator/index.ts';
import { clearQuotaAccount, quotaState } from './kit/quota.ts';
import type { Store } from './store.ts';
import type { Deps } from './types.ts';
import {
  OWN_KEYS,
  OWN_LIMITS,
  OWN_MODELS,
  type OwnKey,
  type OwnKeysInfo,
  type OwnLimit,
} from '../shared/protocol.ts';

interface Entry {
  /** encrypted, base64url: iv.tag.data */
  keys: Partial<Record<OwnKey, string>>;
  model?: string;
  limits?: Partial<Record<OwnLimit, number>>;
}

/** What the provider says about a key. */
export type KeyCheck = 'ok' | 'rejected' | 'unreachable';

const FORMAT: Record<OwnKey, RegExp> = {
  // API keys only: the token of a Claude subscription must not be used by other apps
  anthropic: /^sk-ant-api[\w-]{10,300}$/,
  openai: /^sk-(?!ant-)[\w-]{10,300}$/,
  google: /^[\w.-]{20,200}$/,
};
const CHECK_MS = 10_000;

/** Asks the provider whether the key is valid: lists the models, which costs nothing. */
export async function checkKey(which: OwnKey, key: string): Promise<KeyCheck> {
  // a Google key only works on the website it is restricted to – the server can't try it
  if (which === 'google') return 'ok';
  let status: number | undefined;
  try {
    if (which === 'anthropic')
      await new Anthropic({
        apiKey: key,
        authToken: null,
        maxRetries: 0,
        timeout: CHECK_MS,
      }).models.list({ limit: 1 });
    else {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(CHECK_MS),
      });
      status = res.status;
    }
  } catch (e) {
    status = (e as { status?: number }).status;
    if (status === undefined) return 'unreachable';
  }
  if (status === 401) return 'rejected';
  // (403: a key with limited rights may not list the models)
  return status !== undefined && status >= 500 ? 'unreachable' : 'ok';
}

export class VipKeys {
  config: Config;
  store: Store;
  env: NodeJS.ProcessEnv;
  check: typeof checkKey;
  file: string;
  private entries: Record<string, Entry> = {};
  private secret: Buffer | null = null;
  /** what the lobbies of a VIP work with (made on first use, thrown away when the keys change) */
  private made = new Map<string, Deps>();

  constructor(
    config: Config,
    store: Store,
    {
      env = process.env,
      check = checkKey,
    }: { env?: NodeJS.ProcessEnv; check?: typeof checkKey } = {},
  ) {
    this.config = config;
    this.store = store;
    this.env = env;
    this.check = check;
    this.file = path.join(config.dataDir, 'vip-keys.json');
    try {
      this.entries = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      // (no file: nobody has a key yet)
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }

  // ------------------------------------------------------------------ storage

  private key(): Buffer {
    if (this.secret) return this.secret;
    let s = (this.env.VIP_KEYS_SECRET || '').trim();
    if (!s) {
      const file = path.join(this.config.dataDir, 'vip-keys.secret');
      if (!fs.existsSync(file))
        fs.writeFileSync(file, crypto.randomBytes(32).toString('base64url'), { mode: 0o600 });
      s = fs.readFileSync(file, 'utf8').trim();
    }
    return (this.secret = crypto.scryptSync(s, 'partyslop-vip-keys', 32));
  }

  private seal(vip: string, which: OwnKey, text: string): string {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key(), iv);
    // bound to its place: an entry copied to another VIP can't be opened
    c.setAAD(Buffer.from(`${vip}:${which}`));
    const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
  }

  /** The key in plain text ('': none, or the secret is another one now). */
  private open(vip: string, which: OwnKey): string {
    const sealed = this.entries[vip]?.keys[which];
    if (!sealed) return '';
    try {
      const [iv, tag, data] = sealed.split('.').map((s) => Buffer.from(s, 'base64url'));
      const d = crypto.createDecipheriv('aes-256-gcm', this.key(), iv, { authTagLength: 16 });
      d.setAAD(Buffer.from(`${vip}:${which}`));
      d.setAuthTag(tag);
      return Buffer.concat([d.update(data), d.final()]).toString('utf8');
    } catch {
      console.warn(`[keys] Ein API-Key ist nicht lesbar (VIP_KEYS_SECRET geändert?): ${which}`);
      return '';
    }
  }

  private save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.entries, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  // ------------------------------------------------------------------ what a lobby gets

  /** The server has no moderator of its own, and MODERATOR=0 doesn't forbid it. */
  get wantsAi(): boolean {
    return !this.config.moderator.enabled && !this.config.moderator.off;
  }

  get wantsGoogle(): boolean {
    return !this.config.googleMapsKey;
  }

  private limit(vip: string, which: OwnLimit): number {
    return this.entries[vip]?.limits?.[which] ?? OWN_LIMITS[which].default;
  }

  /** The services for the lobbies of this VIP: `deps` itself without an own key that is needed. */
  depsFor(vip: string | null, deps: Deps): Deps {
    if (!vip || !this.entries[vip]) return deps;
    const known = this.made.get(vip);
    if (known) return known;
    const made = this.make(vip, deps);
    this.made.set(vip, made);
    return made;
  }

  private make(vip: string, deps: Deps): Deps {
    const own: Partial<Deps> = {};
    const google = this.wantsGoogle ? this.open(vip, 'google') : '';
    if (google)
      own.config = {
        ...deps.config,
        googleMapsKey: google,
        googleMapsLimit: this.limit(vip, 'panoramas'),
        googleMapsAccount: vip,
      };
    const anthropic = this.wantsAi ? this.open(vip, 'anthropic') : '';
    const openai = this.wantsAi ? this.open(vip, 'openai') : '';
    if (anthropic || openai) {
      const cfg = moderatorConfig({
        ...this.env,
        ANTHROPIC_API_KEY: anthropic,
        OPENAI_API_KEY: openai,
        // these belong to a key of the server
        MODERATOR_API_KEY: '',
        MODERATOR_PROVIDER: '',
        MODERATOR_PRICE_IN: '',
        MODERATOR_PRICE_OUT: '',
        MODERATOR_MODEL: anthropic ? (this.entries[vip].model ?? OWN_MODELS[0]) : '',
        MODERATOR_MAX_PER_HOUR: String(this.limit(vip, 'perHour')),
        MODERATOR_MAX_PER_DAY: String(this.limit(vip, 'perDay')),
      });
      own.moderator = new ModeratorService(cfg, this.store, {
        voices: deps.moderator?.speaker,
        account: vip,
      });
    }
    if (!own.config && !own.moderator) return deps;
    // (inherits the rest: some services are added to `deps` later)
    return Object.assign(Object.create(deps), own);
  }

  // ------------------------------------------------------------------ the VIP's settings

  info(vip: string, deps: Deps): OwnKeysInfo {
    const e = this.entries[vip];
    const mine = this.depsFor(vip, deps);
    const needed = (k: OwnKey) => (k === 'google' ? this.wantsGoogle : this.wantsAi);
    const keys = {} as OwnKeysInfo['keys'];
    for (const k of OWN_KEYS) {
      const key = this.open(vip, k);
      keys[k] = { needed: needed(k), hint: key ? `…${key.slice(-4)}` : null };
    }
    const usage = mine.moderator !== deps.moderator ? mine.moderator!.usage : null;
    const maps = [...deps.games.values()].find((g) => g.quota?.account);
    return {
      keys,
      model: e?.model ?? OWN_MODELS[0],
      limits: {
        perHour: this.limit(vip, 'perHour'),
        perDay: this.limit(vip, 'perDay'),
        panoramas: this.limit(vip, 'panoramas'),
      },
      used: {
        today: usage?.data().dayCount ?? 0,
        costUsd30: usage?.lastDays(30).costUsd ?? 0,
        panoramas:
          maps && mine.config.googleMapsAccount
            ? quotaState(this.store.gameData(maps.id), maps.quota!, mine.config).used
            : 0,
      },
      lastError: usage?.lastError?.message ?? null,
    };
  }

  /** Stores a key after asking its provider. */
  async set(vip: string, which: OwnKey, raw: unknown): Promise<KeyCheck | 'format'> {
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!FORMAT[which].test(key)) return 'format';
    const answer = await this.check(which, key);
    if (answer !== 'ok') return answer;
    // (the profile may be gone meanwhile)
    if (!this.store.profile(vip)?.vip) return 'rejected';
    (this.entries[vip] ??= { keys: {} }).keys[which] = this.seal(vip, which, key);
    this.changed(vip);
    return 'ok';
  }

  /** The model and the limits; false when a value isn't allowed (then nothing changes). */
  setOptions(vip: string, body: { model?: unknown; limits?: unknown }): boolean {
    const model = body.model;
    if (model !== undefined && !OWN_MODELS.some((m) => m === model)) return false;
    const limits: Entry['limits'] = {};
    if (body.limits !== undefined) {
      if (!body.limits || typeof body.limits !== 'object') return false;
      for (const [k, v] of Object.entries(body.limits)) {
        if (!Object.hasOwn(OWN_LIMITS, k)) return false;
        const { max } = OWN_LIMITS[k as OwnLimit];
        if (!Number.isInteger(v) || v < 1 || v > max) return false;
        limits[k as OwnLimit] = v;
      }
    }
    const e = (this.entries[vip] ??= { keys: {} });
    if (model !== undefined) e.model = model as string;
    e.limits = { ...e.limits, ...limits };
    this.changed(vip);
    return true;
  }

  /** Takes a key away – or everything of a deleted profile. */
  remove(vip: string, which?: OwnKey) {
    if (!which) {
      if (this.store.data.moderatorUsageOf) delete this.store.data.moderatorUsageOf[vip];
      for (const data of Object.values(this.store.data.gameData)) clearQuotaAccount(data, vip);
      this.store.save();
    }
    const e = this.entries[vip];
    if (!e) return;
    if (which) delete e.keys[which];
    else delete this.entries[vip];
    this.changed(vip);
  }

  private changed(vip: string) {
    this.save();
    this.made.delete(vip);
  }
}

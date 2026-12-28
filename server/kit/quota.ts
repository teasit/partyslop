/**
 * How often a game may use a paid web service in a month: counted before every use, stopped at the
 * limit. A game with one sets `GameDef.quota`; the admin page then shows what was used and changes
 * the limit. Everything is kept in the game's own storage (`ctx.data()`, the caller saves it).
 *
 *   if (!takeQuota(ctx.data(), QUOTA, ctx.config)) return;   // the month's limit is reached
 *   ctx.save();
 */
import type { Config } from '../config.ts';

export interface GameQuota {
  /** the service, as the admin page names it */
  service: string;
  /** the environment variable of the limit (shown on the admin page) */
  env: string;
  /** the service is set up (its key is there) */
  configured(config: Config): boolean;
  /** uses per month as long as the admin page sets no other limit; 0: no limit */
  limit(config: Config): number;
  /** where the service's month begins at midnight, e.g. 'America/Los_Angeles' */
  timeZone: string;
  /** whose account pays: '' the server's, otherwise a VIP's id – each is counted on its own */
  account?(config: Config): string;
}

interface Stored {
  /** 'YYYY-MM' → uses */
  months: Record<string, number>;
  /** the limit set on the admin page */
  limit?: number;
}

export interface QuotaState {
  /** the current month, 'YYYY-MM' */
  month: string;
  used: number;
  /** 0: no limit */
  limit: number;
  /** the limit without the one of the admin page */
  defaultLimit: number;
  /** the limit was set on the admin page */
  own: boolean;
  reached: boolean;
  /** the months before with their uses, newest first */
  before: { month: string; used: number }[];
}

const KEEP_MONTHS = 12;
export const MAX_LIMIT = 10_000_000;

const stored = (data: Record<string, any>, account = ''): Stored =>
  account ? ((data.quotaOf ??= {})[account] ??= { months: {} }) : (data.quota ??= { months: {} });

/** Forgets the uses of a VIP's account (the profile was deleted). */
export function clearQuotaAccount(data: Record<string, any>, account: string) {
  if (data.quotaOf) delete data.quotaOf[account];
}

/** 'YYYY-MM' in the time zone. */
export function monthIn(timeZone: string, now = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}`;
}

export function quotaState(
  data: Record<string, any>,
  quota: GameQuota,
  config: Config,
  now = Date.now(),
): QuotaState {
  const s = stored(data, quota.account?.(config));
  const month = monthIn(quota.timeZone, now);
  const used = s.months[month] ?? 0;
  const defaultLimit = quota.limit(config);
  const limit = s.limit ?? defaultLimit;
  return {
    month,
    used,
    limit,
    defaultLimit,
    own: s.limit !== undefined,
    reached: limit > 0 && used >= limit,
    before: Object.keys(s.months)
      .filter((m) => m !== month)
      .sort()
      .reverse()
      .map((m) => ({ month: m, used: s.months[m] })),
  };
}

/** Counts one use; false (and nothing counted) when the month's limit is reached. */
export function takeQuota(
  data: Record<string, any>,
  quota: GameQuota,
  config: Config,
  now = Date.now(),
): boolean {
  const { reached, month } = quotaState(data, quota, config, now);
  if (reached) return false;
  const { months } = stored(data, quota.account?.(config));
  months[month] = (months[month] ?? 0) + 1;
  for (const m of Object.keys(months).sort().slice(0, -KEEP_MONTHS)) delete months[m];
  return true;
}

/** The admin page's limit (0: none; null: the default again); false when it is no valid limit. */
export function setQuotaLimit(data: Record<string, any>, limit: unknown): boolean {
  if (limit === null) {
    delete stored(data).limit;
    return true;
  }
  if (!Number.isInteger(limit) || (limit as number) < 0 || (limit as number) > MAX_LIMIT)
    return false;
  stored(data).limit = limit as number;
  return true;
}

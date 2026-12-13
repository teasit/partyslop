/**
 * The Tretstart products: one JSON file per product in content/<lang>/tretstart/, its pixel-art
 * PNGs in public/games/tretstart/art/<id>/ (drawn by scripts/tretstart-art.ts, editable by hand).
 *
 * Every number on a slide or in the reveal comes from `facts`, and every fact names its source –
 * the slides themselves never show sources (they would give the real company away).
 */
import fs from 'node:fs';
import path from 'node:path';
import { builtinDir, freshFirst } from '../../content.ts';
import type { ContentTrack } from '../../tracking.ts';
import {
  TIERS,
  type TsArt,
  type TsDeck,
  type TsSlide,
  type TsTier,
} from '../../../shared/games/tretstart.ts';

const ART_DIR = path.resolve(import.meta.dirname, '../../../public/games/tretstart/art');

export interface TsSource {
  title: string;
  url: string;
}

export interface TsFact {
  value: string;
  claim: string;
  /** key of `sources`, or "calc" for a sum made from other facts */
  source: string;
  /** what the source itself cites, or the calculation */
  via: string;
}

export interface TsProduct {
  /** = file name */
  id: string;
  key: string;
  name: string;
  tagline: string;
  /** when the pitch takes place (YYYY-MM) */
  pitchDate: string;
  origin: 'tv' | 'vc' | 'crowd' | 'ipo';
  tier: TsTier;
  sources: Record<string, TsSource>;
  facts: TsFact[];
  slides: TsSlide[];
  reveal: {
    basis: string;
    headline: string;
    timeline: { date: string; text: string }[];
    summary: string;
    art: TsArt;
  };
}

const LAYOUTS = [
  'title',
  'art-left',
  'art-right',
  'steps',
  'model',
  'bullets',
  'timeline',
  'chart',
];

/** Every picture a slide refers to. */
export function slideArt(s: TsSlide): TsArt[] {
  if (s.layout === 'steps') return s.steps.map((x) => x.art);
  if ('art' in s) return s.art;
  return [];
}

const artFile = (id: string, art: TsArt) =>
  art.startsWith('common/')
    ? path.join(ART_DIR, `${art}.png`)
    : path.join(ART_DIR, id, `${art}.png`);

/** Problems of a product file ([] = fine). */
export function checkProduct(p: TsProduct): string[] {
  const err: string[] = [];
  const str = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  for (const f of ['name', 'tagline', 'pitchDate'] as const) if (!str(p[f])) err.push(`${f} fehlt`);
  if (!['tv', 'vc', 'crowd', 'ipo'].includes(p.origin)) err.push(`origin "${p.origin}"`);
  if (!(TIERS as readonly number[]).includes(p.tier?.multiplier)) err.push('tier.multiplier');
  if (!str(p.tier?.label)) err.push('tier.label fehlt');
  const sources = p.sources || {};
  if (!Object.keys(sources).length) err.push('keine Quellen');
  for (const [k, s] of Object.entries(sources))
    if (!str(s.title) || !/^https:\/\//.test(s.url)) err.push(`Quelle ${k} unvollständig`);
  if (!Array.isArray(p.facts) || !p.facts.length) err.push('keine Fakten');
  for (const f of p.facts || [])
    if (
      !str(f.value) ||
      !str(f.claim) ||
      !str(f.via) ||
      !(f.source === 'calc' || sources[f.source])
    )
      err.push(`Fakt "${f.value}" ohne gültige Quelle`);
  if (!Array.isArray(p.slides) || p.slides.length < 6 || p.slides.length > 12)
    err.push('6–12 Folien');
  for (const [i, s] of (p.slides || []).entries()) {
    if (!LAYOUTS.includes(s.layout)) err.push(`Folie ${i + 1}: Layout "${s.layout}"`);
    if (!str(s.title)) err.push(`Folie ${i + 1}: Titel fehlt`);
    if (!Array.isArray(s.notes) || !s.notes.length) err.push(`Folie ${i + 1}: Sprechhilfe fehlt`);
    for (const a of slideArt(s))
      if (!fs.existsSync(artFile(p.id, a))) err.push(`Folie ${i + 1}: Bild ${a} fehlt`);
  }
  const r = p.reveal;
  if (!r || !str(r.basis) || !str(r.headline) || !str(r.summary))
    err.push('Auflösung unvollständig');
  else {
    if (!r.timeline?.length) err.push('Auflösung ohne Zeitleiste');
    if (!fs.existsSync(artFile(p.id, r.art))) err.push(`Auflösung: Bild ${r.art} fehlt`);
  }
  return err;
}

/** All products of a language (with their problems: a product with problems is not dealt). */
export function loadProducts(lang?: string): (TsProduct & { errors: string[] })[] {
  const dir = builtinDir('tretstart', lang);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const id = f.replace(/\.json$/, '');
      let p: TsProduct;
      try {
        p = { ...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), id, key: `ts-${id}` };
      } catch (e) {
        return { id, key: `ts-${id}`, errors: [`JSON: ${(e as Error).message}`] } as TsProduct & {
          errors: string[];
        };
      }
      return { ...p, errors: checkProduct(p) };
    });
}

export const isLoser = (p: TsProduct) => p.tier.multiplier < 1;
export const isWinner = (p: TsProduct) => p.tier.multiplier >= 5;

/**
 * `n` products for a game: unused ones first, and balanced – at least one big winner, and (with 3+
 * players) at least one loser, so that keeping your money can win, but never more than half losers.
 */
export function dealProducts(all: TsProduct[], n: number, track: ContentTrack): TsProduct[] {
  const pool = freshFirst(all, track);
  const out: TsProduct[] = [];
  const take = (p: TsProduct | undefined) => p && !out.includes(p) && out.push(p);
  take(pool.find(isWinner));
  if (n >= 3) take(pool.find(isLoser));
  const maxLosers = Math.ceil(n / 2);
  for (const p of pool) {
    if (out.length >= n) break;
    if (out.includes(p)) continue;
    if (isLoser(p) && out.filter(isLoser).length >= maxLosers) continue;
    out.push(p);
  }
  // not enough winners left over to keep the limit: fill up anyway
  for (const p of pool) if (out.length < n && !out.includes(p)) out.push(p);
  return out.slice(0, n).sort(() => Math.random() - 0.5);
}

/** What the phones and the TV get of a product during the game. */
export const deckOf = (p: TsProduct): TsDeck => ({
  id: p.id,
  name: p.name,
  tagline: p.tagline,
  slides: p.slides,
});

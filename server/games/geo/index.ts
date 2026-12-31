import { RoundGame } from '../base.ts';
import {
  countEntries,
  builtinDir,
  loadTextSets,
  parseLineFile,
  pickFresh,
  setsField,
  gameError,
  contentKey,
  type LineFile,
  type Picked,
} from '../../content.ts';
import { REGIONS, projection, distanceKm, geoPoints, mapInfo, type Projection } from '../../geo.ts';
import { TEAM_PLAY } from '../../kit/teamplay.ts';
import type { GameDef } from '../../types.ts';
import type { HostMsg } from '../../../shared/protocol.ts';
import type { ContentReport } from '../../report.ts';
import type { GeoSettings, GeoTypes, MapInfo, RegionId, XY } from '../../../shared/games/geo.ts';
import { quotaState, takeQuota, type GameQuota } from '../../kit/quota.ts';
import { geoBot } from './bot.ts';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  info: string;
  region: RegionId;
  key: string;
}
type PlaceFile = LineFile<Place> & { region: RegionId; places: Place[] };

const isRegion = (r: string | undefined): r is RegionId => !!r && r in REGIONS;
/** The map of a place file: `@karte` (German) or `@map`, world by default. */
const regionOf = (meta: Record<string, string | undefined>): RegionId => {
  const map = meta.karte || meta.map;
  return isRegion(map) ? map : 'world';
};

const BUILTIN_DIR = builtinDir('kartenraten');
const INTRO_MS = 14_000;
const REVEAL_MS = 10_000;
const SCORES_MS = 6_000;
/** Street View mode: so many more places, for those Google has no panorama of */
const SPARES = 10;
/** pages that may open a panorama in one game (reloads …): per phone, and all TV pictures together */
const PHONE_PAGES = 3;
const TV_PAGES = 12;
/** Google bills every panorama object a page makes ("Dynamic Street View") */
const QUOTA: GameQuota = {
  service: 'Google Street View',
  env: 'GOOGLE_MAPS_LIMIT',
  configured: (config) => !!config.googleMapsKey,
  limit: (config) => config.googleMapsLimit,
  account: (config) => config.googleMapsAccount,
  timeZone: 'America/Los_Angeles',
};

/**
 * Place file: Ort | Breite | Länge | Info (optional)
 * Header: @karte (or @map): world | europe | de
 */
export function parsePlaceFile(text: string, fallbackTitle = 'Orte'): PlaceFile {
  const r = parseLineFile(text, fallbackTitle, (parts, meta): Place | string => {
    const [name, la, lo, info = ''] = parts;
    const lat = Number(String(la).replace(',', '.'));
    const lon = Number(String(lo).replace(',', '.'));
    if (!name) return 'Ort fehlt';
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      return `Koordinaten "${la} | ${lo}" ungültig`;
    const region = regionOf(meta);
    const reg = REGIONS[region];
    if (lat < reg.lat[0] || lat > reg.lat[1] || lon < reg.lon[0] || lon > reg.lon[1])
      return `${name} liegt nicht auf der Karte "${region}"`;
    return { name, lat, lon, info, region, key: contentKey(`${name}|${lat}|${lon}`) };
  });
  return { ...r, region: regionOf(r.meta), places: r.items };
}

export const loadPlaceSets = (customDir: string | null, lang?: string) =>
  loadTextSets(builtinDir('kartenraten', lang), customDir, parsePlaceFile, {
    field: 'places',
    tag: 'kartenraten',
  });

/**
 * "Kartenraten": where is that place (or: where does this Street View stand)? Everybody drops a pin
 * on the map on their phone. The closer, the more points (up to 1000 per round).
 */
class Geo extends RoundGame<GeoTypes, GeoSettings> {
  places: Picked<Place>[];
  rounds: number;
  round = 0;
  /** pid → rounds with at least 500 points */
  good = new Map<string, number>();
  maps: Partial<Record<RegionId, MapInfo>> = {};
  mapsReady: Promise<unknown>;
  /** Street View mode: the key for the browsers ('': the places are named) */
  streetKey: string;
  /** the pages that got the key, by phone ('': the TV pictures) */
  pages = new Map<string, Set<string>>();
  /** more places, for those without a panorama */
  spares: Picked<Place>[];
  swaps = 0;
  /** this question's place is named: there is no panorama to show */
  named = false;
  /** the phones without a panorama of this question: they see the name */
  blind = new Set<string>();
  place!: Picked<Place>;
  map!: MapInfo;
  proj!: Projection;
  guesses = new Map<string, { xy: XY; lat: number; lon: number; at: number }>();
  startedAt = 0;
  endsAt = 0;

  constructor(ctx: Geo['ctx'], s: GeoSettings) {
    super(ctx, s);
    const sets = loadPlaceSets(ctx.config.placesDir).filter((x) => s.sets.includes(x.id));
    const street = s.mode === 'street' || s.mode === 'mixed';
    this.streetKey =
      street && !quotaState(ctx.data(), QUOTA, ctx.config).reached ? ctx.config.googleMapsKey : '';
    const all = pickFresh<Place>(sets, s.rounds + (this.streetKey ? SPARES : 0), ctx.content(), {
      field: 'places',
    });
    if (!all.length) throw gameError('geo.errors.noPlaces');
    this.places = all.slice(0, s.rounds);
    this.spares = all.slice(s.rounds);
    this.rounds = this.places.length;
    const regions = [...new Set(all.map((p) => p.region))];
    this.mapsReady = Promise.all(
      regions.map(async (r) => {
        this.maps[r] = await mapInfo(ctx.config.dataDir, r, s.rivers);
      }),
    );
  }

  override start() {
    this.initScores();
    this.phase = 'intro';
    const info = {
      rounds: this.rounds,
      time: this.s.guessTime,
      mode: this.streetKey ? this.s.mode : 'name',
    } as const;
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt: Date.now() + INTRO_MS, ...info });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', ...info }));
    this.after(INTRO_MS, () => this.question());
  }

  async question(): Promise<void> {
    if (this.round >= this.rounds) return this.finish();
    await this.mapsReady;
    if (this.ctx.disposed) return;
    this.round++;
    this.ask();
  }

  /** Asks for this round's place. */
  ask() {
    this.place = this.places[this.round - 1];
    this.map = this.maps[this.place.region]!;
    this.proj = projection(this.place.region);
    this.named = !this.streetKey || (this.s.mode === 'mixed' && this.round % 2 === 0);
    this.blind = new Set();
    this.phase = 'guess';
    this.guesses = new Map();
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + this.s.guessTime * 1000;
    this.broadcast();
    // pins on their way count when they were set in time (fair timing, server/kit/timing.ts)
    this.after(this.s.guessTime * 1000 + this.ctx.grace(), () => this.reveal());
    this.waitFor(
      (p) => this.guesses.has(p),
      800,
      () => this.reveal(),
    );
  }

  questionKey() {
    return `q${this.round}${this.swaps ? `.${this.swaps}` : ''}`;
  }

  /** `named`: with the name of the place instead of its Street View. */
  base(named: boolean) {
    const { name, lat, lon } = this.place;
    return {
      key: this.questionKey(),
      round: this.round,
      rounds: this.rounds,
      map: this.map,
      name: named ? name : null,
      street: named ? null : { lat, lon },
      endsAt: this.endsAt,
    };
  }

  broadcast() {
    this.ctx.host({
      screen: 'guess',
      ...this.base(this.named),
      done: [...this.guesses.keys()],
      players: this.ctx.participants(),
    });
    this.ctx.allPlayers((pid) => ({
      screen: 'guess',
      ...this.base(this.named || this.blind.has(pid)),
      pin: this.guesses.get(pid)?.xy || null,
    }));
  }

  /**
   * Google has no panorama of this place: another one, while there are spares and nobody has
   * guessed yet – otherwise its name is shown.
   */
  noPanorama() {
    const spare = this.guesses.size ? undefined : this.spares.shift();
    if (spare) {
      this.places[this.round - 1] = spare;
      this.swaps++;
      this.ask();
    } else {
      this.named = true;
      this.broadcast();
    }
  }

  /**
   * The key for a page that opens its first panorama, counted against the month's limit. The same
   * page asking again (a lost answer) counts once. null: no more; undefined: no valid request.
   */
  keyFor(who: string, page: unknown): string | null | undefined {
    if (!this.streetKey || typeof page !== 'string' || !/^[\w-]{8,40}$/.test(page)) return;
    // another host with another Google account took the lobby over: this one's key isn't handed out
    if (this.ctx.config.googleMapsKey !== this.streetKey) return null;
    let pages = this.pages.get(who);
    if (!pages) this.pages.set(who, (pages = new Set()));
    if (pages.has(page)) return this.streetKey;
    if (pages.size >= (who ? PHONE_PAGES : TV_PAGES)) return null;
    if (!takeQuota(this.ctx.data(), QUOTA, this.ctx.config)) return null;
    pages.add(page);
    this.ctx.save();
    return this.streetKey;
  }

  override onHost(msg: HostMsg<GeoTypes>) {
    if (msg.a === 'sync') {
      const apiKey = this.keyFor('', msg.page);
      if (apiKey !== undefined) this.ctx.hostEvent({ e: 'key', page: msg.page, apiKey });
      return;
    }
    if (msg.a !== 'nostreet') return super.onHost(msg);
    if (this.phase !== 'guess' || this.named || msg.key !== this.questionKey()) return;
    if (msg.why === 'none') return this.noPanorama();
    this.named = true;
    this.broadcast();
  }

  onPlayer(pid: string, msg: GeoTypes['playerMsg']) {
    if (msg.a === 'sync') {
      const apiKey = this.keyFor(this.ctx.actor(pid), msg.page);
      if (apiKey !== undefined) this.ctx.playerEvent(pid, { e: 'key', page: msg.page, apiKey });
      return;
    }
    if (msg.a === 'nostreet') {
      if (this.phase !== 'guess' || this.named || msg.key !== this.questionKey()) return;
      if (this.blind.has(pid)) return;
      // one phone alone only gets the name for itself; the place changes when no phone sees it
      this.blind.add(pid);
      if (msg.why === 'none' && this.ctx.everyOnline((p) => this.blind.has(p)))
        return this.noPanorama();
      return this.broadcast();
    }
    if (msg.a !== 'pin' || this.phase !== 'guess' || this.guesses.has(pid)) return;
    const x = Number(msg.x);
    const y = Number(msg.y);
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return;
    const [lon, lat] = this.proj.toLonLat(x, y);
    this.guesses.set(pid, { xy: [x, y], lat, lon, at: this.ctx.elapsed(pid, this.startedAt) });
    this.ctx.hostEvent({ e: 'done', pid });
    this.broadcast();
  }

  reveal() {
    if (this.phase !== 'guess') return;
    this.phase = 'reveal';
    const { ctx, place } = this;
    const scoreKm = REGIONS[place.region].scoreKm;
    const results = [...this.guesses]
      .map(([pid, g]) => {
        const km = distanceKm(place.lat, place.lon, g.lat, g.lon);
        return { pid, xy: g.xy, km: Math.round(km * 10) / 10, points: geoPoints(km, scoreKm) };
      })
      .sort((a, b) => a.km - b.km);
    for (const r of results) {
      this.addScore(r.pid, r.points);
      ctx.stat(r.pid, 'guesses');
      if (r.points === 1000) ctx.unlock(r.pid, 'bullseye');
      if (place.region === 'de' && r.km < 10) ctx.unlock(r.pid, 'navi');
      if (r.km > Math.max(scoreKm * 5, 2000)) ctx.unlock(r.pid, 'lost');
      if (r.points >= 500) this.good.set(r.pid, (this.good.get(r.pid) || 0) + 1);
    }
    const target = this.proj.toXY(place.lon, place.lat);
    const view: GeoTypes['host'] = {
      screen: 'reveal',
      key: `r${this.round}`,
      round: this.round,
      rounds: this.rounds,
      map: this.map,
      name: place.name,
      info: place.info,
      target,
      results,
      missing: ctx.participants().filter((p) => !this.guesses.has(p)),
    };
    ctx.host(view);
    const by = new Map(results.map((r) => [r.pid, r]));
    ctx.allPlayers((pid) => ({
      screen: 'reveal',
      key: `r${this.round}`,
      name: place.name,
      info: place.info,
      map: this.map,
      target,
      mine: by.get(pid) || null,
      results,
    }));
    const round = this.round;
    const name = (pid: string) => ctx.profile(pid)?.name || '?';
    ctx.moderate({
      kind: 'reveal',
      what: results.length
        ? 'Der gesuchte Ort wird auf der Karte aufgedeckt. Greif das Auffälligste heraus – den besten Treffer oder den schlimmsten Ausreißer (Entfernungen in km).'
        : 'Der gesuchte Ort wird aufgedeckt – aber niemand hat einen Pin gesetzt.',
      facts: {
        ort: place.name,
        info: place.info || undefined,
        tipps: results.map((r) => ({ name: name(r.pid), km: Math.round(r.km), punkte: r.points })),
        keinTipp: view.missing.map(name),
      },
      weight: 0.9,
      stale: () => this.round !== round,
    });
    this.after(REVEAL_MS + results.length * 400, () =>
      this.scoresView(Object.fromEntries(results.map((r) => [r.pid, r.points]))),
    );
  }

  scoresView(deltas: Record<string, number>) {
    this.sendStandings(`s${this.round}`, this.round >= this.rounds, deltas);
    this.after(SCORES_MS, () => this.question());
  }

  finish() {
    if (this.rounds >= 5)
      for (const [pid, n] of this.good) if (n === this.rounds) this.ctx.unlock(pid, 'cartographer');
    this.ctx.content().markUsed(this.places.map((p) => p.key));
    this.finishRanked('globetrotter');
  }

  report() {
    const p = this.place;
    if (!p) return null;
    return {
      set: p.setTitle,
      custom: p.setCustom,
      lines: [
        ['Ort', p.name],
        ['Koordinaten', `${p.lat}, ${p.lon}`],
        ['Karte', p.region],
        ['Info', p.info],
      ] as ContentReport['lines'],
    };
  }
}

const geo: GameDef<GeoSettings, GeoTypes> = {
  id: 'geo',
  bot: geoBot,
  order: 90,
  public: true,
  demo: { rounds: 3, guessTime: 10, mode: 'name' },
  moderator: {
    talk: 0.85,
    about:
      'Kartenraten: Ein Ort wird genannt (oder in Google Street View gezeigt), alle setzen einen Pin auf der Karte. Je näher, desto mehr Punkte.',
  },
  contentDirs: (config) => [BUILTIN_DIR, config.placesDir],
  countContent: (lang) => countEntries(loadPlaceSets(null, lang), 'places'),
  quota: QUOTA,
  icon: '🗺️',
  minPlayers: 1,
  maxPlayers: 24,
  minutes: 6,
  difficulty: 1,
  teams: TEAM_PLAY,
  screen: 'own',
  party: { rounds: 5 },
  achievements: [
    { id: 'bullseye', icon: '🎯' },
    { id: 'navi', icon: '🧭' },
    { id: 'lost', icon: '🙃' },
    { id: 'cartographer', icon: '📜' },
    { id: 'globetrotter', icon: '🌍' },
  ],
  stats: ['guesses'],

  async settingsSchema({ config, i18n, store }) {
    const sets = loadPlaceSets(config.placesDir);
    const t = i18n.t;
    const street = !!config.googleMapsKey;
    const paused = street && quotaState(store.gameData('geo'), QUOTA, config).reached;
    return [
      { key: 'rounds', type: 'number', min: 1, max: 30, step: 1, default: 8 },
      { key: 'guessTime', type: 'number', min: 10, max: 120, step: 5, default: 30, unit: 's' },
      // Street View needs a Google key, the server's (GOOGLE_MAPS_KEY) or the host's own: without it no choice
      ...(paused
        ? [
            {
              key: 'streetPaused',
              type: 'info' as const,
              icon: '⚠️',
              text: t('geo.streetPaused'),
              warn: true,
            },
          ]
        : []),
      ...(street && !paused
        ? [
            {
              key: 'mode',
              type: 'select' as const,
              options: [
                { value: 'name', label: t('geo.mode.name'), icon: '🔤' },
                {
                  value: 'street',
                  label: t('geo.mode.street'),
                  icon: '👀',
                  desc: t('geo.mode.streetDesc'),
                },
                {
                  value: 'mixed',
                  label: t('geo.mode.mixed'),
                  icon: '🔀',
                  desc: t('geo.mode.mixedDesc'),
                },
              ],
              default: 'name',
            },
          ]
        : []),
      { key: 'rivers', type: 'bool', default: false },
      setsField(sets, { field: 'places' }),
    ];
  },

  create(ctx, settings) {
    return new Geo(ctx, settings);
  },
};
export default geo;

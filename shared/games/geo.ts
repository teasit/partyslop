/** Kartenraten: drop a pin where a place (or a Street View panorama) is. */
import type { Standing } from './common.ts';

export type RegionId = 'world' | 'europe' | 'de';
/** `mixed`: in turns – Street View in the odd rounds, the name in the even ones */
export type GeoMode = 'name' | 'street' | 'mixed';

export interface GeoSettings {
  rounds: number;
  guessTime: number;
  mode: GeoMode;
  /** rivers and lakes on the map */
  rivers: boolean;
  sets: string[];
}

/** The map image of a region. */
export interface MapInfo {
  region: RegionId;
  url: string;
  /** URL of its `MapDetail`: what a phone draws while zoomed in (null: only the picture) */
  detail: string | null;
  aspect: number;
  width: number;
  height: number;
}

/** A shape of a map: SVG path data in the map's units, and the box around it. */
interface MapShape {
  box: [x0: number, y0: number, x1: number, y1: number];
  d: string;
}
/** A river or lake: shown from this zoom on. */
type MapWater = MapShape & { zoom: number };

/** The shapes of a map in full detail, with their colours. */
export interface MapDetail {
  /** size of the map in units */
  width: number;
  height: number;
  sea: string;
  /** the lines of latitude and longitude (path data) and their colour */
  graticule: string;
  grid: string;
  border: string;
  water: string;
  land: (MapShape & { fill: string })[];
  lakes: MapWater[];
  rivers: MapWater[];
}

/** Map position: 0..1 of width and height. */
export type XY = [number, number];

export interface GeoResult {
  pid: string;
  xy: XY;
  km: number;
  points: number;
}

/** Where a device opens Google Street View. */
export interface StreetSpot {
  lat: number;
  lon: number;
}

/**
 * A device can't show the panorama of the question `key`: Google has none there (`none`) or Street
 * View doesn't load on it (`error`: offline, blocked, wrong key).
 */
export interface NoStreet {
  a: 'nostreet';
  key: string;
  why: 'none' | 'error';
}

/**
 * A page wants to open its first panorama (`page`: its own random id): the server counts it against
 * the month's limit and answers with a KeyEvent. The name `sync` gets through from read-only TV
 * views, too (server/ws.ts).
 */
export interface KeyRequest {
  a: 'sync';
  page: string;
}
/** The Google Maps JavaScript API key for that page; null: the limit is reached. */
export interface KeyEvent {
  e: 'key';
  page: string;
  apiKey: string | null;
}

interface GuessBase {
  key: string;
  round: number;
  rounds: number;
  map: MapInfo;
  /** null while `street` is shown (secret until the reveal) */
  name: string | null;
  /** Street View mode: what the device shows instead of the name */
  street: StreetSpot | null;
  endsAt: number;
}

interface Intro {
  screen: 'intro';
  key: string;
  rounds: number;
  time: number;
  mode: GeoMode;
}

type Scores = { screen: 'scores'; key: string };

export type GeoHostView =
  | (Intro & { endsAt: number })
  | (GuessBase & { screen: 'guess'; done: string[]; players: string[] })
  | {
      screen: 'reveal';
      key: string;
      round: number;
      rounds: number;
      map: MapInfo;
      name: string;
      info: string;
      target: XY;
      results: GeoResult[];
      missing: string[];
    }
  | (Scores & { standings: (Standing & { delta: number })[]; last: boolean });

export type GeoPlayerView =
  | Intro
  | { screen: 'wait'; key: string }
  | (GuessBase & { screen: 'guess'; pin: XY | null })
  | {
      screen: 'reveal';
      key: string;
      name: string;
      info: string;
      map: MapInfo;
      target: XY;
      mine: GeoResult | null;
      /** everybody's pins, closest first (as on the TV – no TV needed) */
      results: GeoResult[];
    }
  | (Scores & Partial<Standing> & { delta?: number; players: number });

export type GeoTypes = {
  host: GeoHostView;
  player: GeoPlayerView;
  hostEvent: { e: 'done'; pid: string } | KeyEvent;
  playerEvent: KeyEvent;
  hostMsg: NoStreet | KeyRequest;
  playerMsg: { a: 'pin'; x: number; y: number } | NoStreet | KeyRequest;
};

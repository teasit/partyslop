/** "Wer bin ich?": a mystery figure is described hint by hint, then its name appears letter by letter. */
import type { Gender } from '../items.ts';
import type { Standing } from './common.ts';

export interface WhoAmISettings {
  figures: number;
  hintTime: number;
  letterTime: number;
  sets: string[];
}

/**
 * The kinds of people the TV can dress the revealed figure as (client/games/whoami/costumes.ts):
 * id → the German word. A figure file names one of them, in either language (`typ: Barock`).
 */
export const ARCHETYPES = {
  // music
  singer: 'Sänger',
  rocker: 'Rocker',
  rapper: 'Rapper',
  dj: 'DJ',
  composer: 'Komponist',
  // stage and screen
  actor: 'Schauspieler',
  director: 'Regisseur',
  host: 'Showmaster',
  comedian: 'Komiker',
  model: 'Model',
  influencer: 'Influencer',
  // power
  politician: 'Politiker',
  boss: 'Unternehmer',
  monarch: 'König',
  general: 'Feldherr',
  activist: 'Aktivist',
  // thinkers and artists
  ancient: 'Antike',
  renaissance: 'Renaissance',
  baroque: 'Barock',
  rococo: 'Rokoko',
  scholar: 'Gelehrter',
  scientist: 'Forscher',
  writer: 'Autor',
  painter: 'Maler',
  cleric: 'Geistlicher',
  // out and about
  astronaut: 'Astronaut',
  pilot: 'Pilot',
  adventurer: 'Abenteurer',
  // sport
  footballer: 'Fußballer',
  keeper: 'Torwart',
  tennis: 'Tennis',
  basketball: 'Basketball',
  racer: 'Rennfahrer',
  boxer: 'Boxer',
  swimmer: 'Schwimmer',
  winter: 'Wintersport',
  champion: 'Champion',
  fighter: 'Kampfkunst',
  // fiction
  wizard: 'Zauberer',
  superhero: 'Superheld',
  detective: 'Detektiv',
  agent: 'Agent',
  pirate: 'Pirat',
  cowboy: 'Cowboy',
  knight: 'Ritter',
  viking: 'Wikinger',
  princess: 'Prinzessin',
  outlaw: 'Räuber',
  spacefarer: 'Sternenkrieger',
  vampire: 'Vampir',
  monster: 'Monster',
  villain: 'Schurke',
  robot: 'Roboter',
  animal: 'Tier',
  kid: 'Kind',
  handyman: 'Handwerker',
  chef: 'Koch',
} as const;
export type Archetype = keyof typeof ARCHETYPES;

/** How the revealed figure looks: a generic person of its kind, never a portrait. */
export interface FigureLook {
  type: Archetype;
  gender?: Gender;
}

export type WhoAmIPhase = 'init' | 'intro' | 'hint' | 'letters' | 'reveal' | 'done';

/** A guess in the feed (correct ones are shown without text on the TV). */
export interface Guess {
  pid: string;
  text: string | null;
  ok: boolean;
  step: number;
}

export interface Solved {
  step: number;
  points: number;
  /** 0 = quickest */
  order: number;
}

export type WhoAmIHostView =
  | { screen: 'intro'; key: string; endsAt: number; figures: number; hintTime: number }
  | {
      screen: 'play';
      key: string;
      figure: number;
      figures: number;
      set: { title: string; icon: string };
      phase: WhoAmIPhase;
      step: number;
      hintCount: number;
      hints: string[];
      /** letters round: null = still hidden */
      mask: (string | null)[] | null;
      lettersLeft: number;
      points: number;
      stepAt: number;
      endsAt: number | null;
      feed: Guess[];
      tried: string[];
      solved: (Solved & { pid: string })[];
      players: string[];
    }
  | {
      screen: 'reveal';
      key: string;
      figure: number;
      figures: number;
      name: string;
      /** an own picture next to the figure file */
      face: string | null;
      look: FigureLook | null;
      color: string;
      hints: string[];
      hintCount: number;
      solvers: (Solved & { pid: string })[];
      winner: string | null;
      standings: Standing[] | null;
      last: boolean;
    };

export type WhoAmIPlayerView =
  | { screen: 'intro'; key: string; figures: number; hintTime: number }
  | { screen: 'wait'; key: string }
  | {
      screen: 'play';
      key: string;
      figure: number;
      figures: number;
      phase: WhoAmIPhase;
      step: number;
      hintCount: number;
      hints: string[];
      mask: (string | null)[] | null;
      points: number;
      endsAt: number | null;
      tried: boolean;
      solved: Solved | null;
      solvedCount: number;
      mine: Omit<Guess, 'pid'>[];
    }
  | {
      screen: 'reveal';
      key: string;
      name: string;
      /** an own picture next to the figure file */
      face: string | null;
      look: FigureLook | null;
      color: string;
      winner: string | null;
      won: boolean;
      first: boolean;
      points: number;
      solvers: number;
      score: number;
      figures: number;
    };

export type WhoAmIHostEvent =
  | { e: 'hint'; step: number }
  | { e: 'letters' }
  | { e: 'letter'; i: number | undefined }
  | { e: 'wrong'; pid: string; text: string }
  | { e: 'solved'; pid: string; order: number };

export type WhoAmITypes = {
  host: WhoAmIHostView;
  player: WhoAmIPlayerView;
  hostEvent: WhoAmIHostEvent;
  playerMsg: { a: 'guess'; text: string };
};

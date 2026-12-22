/** Song Quiz: place songs in your timeline (or guess the year), name title and artist. */
import type { Team, TeamRef } from '../protocol.ts';

export type SongMode = 'timeline' | 'year';

export interface SongSettings {
  mode: SongMode;
  rounds: number;
  /** timeline mode: cards needed to win */
  target: number;
  clipTime: number;
  startAt: 'auto' | 'start' | 'random';
  /** teams, timeline mode: the other teams may steal a misplaced card for a coin (Hitster) */
  steal: boolean;
  sets: string[];
}

/** A song card in a timeline. */
export interface SongCard {
  key: string;
  artist: string;
  title: string;
  year: number;
}

export interface Named {
  title: boolean;
  artist: boolean;
  typedTitle: string;
  typedArtist: string;
}

/** A player's (or team's) result of one round. */
export interface SongResult {
  correct: boolean;
  points: number;
  /** got a token for naming the song */
  token: boolean;
  named: Named | null;
  bought: boolean;
  /** another team's turn: bet a coin on another gap – true: got the card */
  steal?: boolean;
  /** timeline: where the card was placed and the years around it */
  slot?: number;
  between?: [number | null, number | null];
  /** year mode */
  guess?: number;
  diff?: number;
}

/** Where the TV plays the song from. */
export type SongSource =
  | { type: 'file'; url: string; duration: number | null }
  | { type: 'youtube'; videoId: string; duration: number | null };

/** The next clip: the TV loads it during the intro / reveal, so it plays right away. */
export interface SongCue {
  source: SongSource;
  startAt: number | null;
}

/** A player, or a team in team mode. */
export interface SongPlayerInfo {
  /** the player's id, in team mode the team's key (`SongTurn.pid`) */
  pid: string;
  team: Team | null;
  cards: number;
  timeline: number[];
  tokens: number;
  points: number;
  answered: boolean;
  named: boolean;
  result: SongResult | null;
}

/** Team mode: whose song it is, as the TV shows it. */
export interface SongTurn {
  pid: string;
  team: Team;
  /** the years of the team's timeline before this song */
  timeline: number[];
  placed: number | null;
  bought: boolean;
  /** the team has answered: last chance for the others to name (or steal) the song */
  closing: boolean;
  steals: { team: TeamRef; slot: number }[];
}

interface SongBase {
  mode: SongMode;
  round: number;
  rounds: number;
  target: number;
}

export type SongHostView =
  | (SongBase & {
      screen: 'intro';
      key: string;
      endsAt: number;
      next: SongCue | null;
      teams: Team[];
      steal: boolean;
    })
  | (SongBase & {
      screen: 'listen';
      key: string;
      players: SongPlayerInfo[];
      list: { title: string; icon: string };
      source: SongSource | null;
      startAt: number | null;
      clip: number;
      /** null: everybody plays for themselves */
      turn: SongTurn | null;
      /** null while the TV starts the clip: the countdown begins once it plays (`playing`) */
      endsAt: number | null;
    })
  | (SongBase & {
      screen: 'reveal';
      key: string;
      players: SongPlayerInfo[];
      list: { title: string; icon: string };
      song: SongCard;
      winners: string[];
      /** team mode: `pid` of the team whose song it was */
      turn: string | null;
      next: SongCue | null;
    });

interface SongPlayerBase extends SongBase {
  tokens: number;
  timeline: SongCard[];
  points: number;
  /** team mode: my team and the team whose song it is */
  teams: { mine: TeamRef; turn: TeamRef } | null;
}

/** Team mode: what both the team at turn and the others see while the song plays. */
interface SongClosing {
  /** the team at turn has answered: last chance to name (or steal) the song */
  closing: boolean;
  /** my team needs no more time */
  passed: boolean;
}

/** While the song plays: place it (timeline) or guess the year. */
interface SongAnswer extends SongPlayerBase, SongClosing {
  key: string;
  endsAt: number;
  placed: number | null;
  guess: number | null;
  bought: boolean;
  decade: number | null;
  named: boolean;
  costs: { buy: number; decade: number; skip: number };
  /** team mode: another song can be had for a coin */
  canSkip: boolean;
}

/** Team mode, another team's song: name it for a coin, steal the card if they misplace it. */
interface SongRival extends SongPlayerBase, SongClosing {
  key: string;
  endsAt: number;
  named: boolean;
  /** the timeline of the team at turn, and where it put the song */
  theirs: SongCard[];
  placed: number | null;
  /** null: no stealing (setting, year mode, the card was bought) */
  steal: { cost: number; mine: number | null; taken: number[] } | null;
}

export type SongPlayerView =
  | { screen: 'wait'; key: string }
  | {
      screen: 'intro';
      key: string;
      mode: SongMode;
      target: number;
      timeline: SongCard[];
      tokens: number;
      team: TeamRef | null;
      steal: boolean;
    }
  | (SongAnswer & { screen: 'place' })
  | (SongAnswer & { screen: 'year' })
  | (SongRival & { screen: 'rival' })
  | (SongPlayerBase & {
      screen: 'reveal';
      key: string;
      song: SongCard;
      result: SongResult | null;
      /** another team's song: how that team did */
      turnResult: SongResult | null;
    });

export type SongMsg =
  | { a: 'place'; slot: number }
  | { a: 'year'; value: number }
  | { a: 'name'; title: string; artist: string }
  | { a: 'buy' }
  | { a: 'decade' }
  /** team mode: another song (team at turn), bet a coin on another gap, no more time needed */
  | { a: 'skip' }
  | { a: 'steal'; slot: number }
  | { a: 'pass' };

/** The TV: the clip of round `round` is audible now (starts the countdown). */
export type SongHostMsg = { a: 'playing'; round: number };

export type SongTypes = {
  host: SongHostView;
  player: SongPlayerView;
  hostEvent: { e: SongMsg['a']; pid: string };
  playerMsg: SongMsg;
  hostMsg: SongHostMsg;
};

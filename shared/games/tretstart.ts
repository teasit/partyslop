/**
 * Tretstart: every player pitches a made-up product (abstracted from a real startup) with a fixed
 * slide deck; the others invest secretly. What the money became is only revealed at the end.
 */

export interface TsSettings {
  /** seconds per pitch */
  pitchTime: number;
  /** seconds to decide how much to invest */
  investTime: number;
  /** seconds to read your own deck before the first pitch */
  prepTime: number;
  /** name the real company behind each product in the reveal */
  realNames: boolean;
}

/** Start money of every player (Taler). */
export const START_CASH = 1_000_000;
/** Most a player may put into one product: share of the start money. */
export const DEAL_CAP = 0.4;
/** Investment steps (Taler). */
export const STEP = 10_000;
/** Founder bonus: share of the money raised, paid at the end of the game. */
export const FOUNDER_CUT = 0.1;
/** The return multipliers a product can have – real outcomes squashed into a few steps. */
export const TIERS = [0, 0.1, 1, 2, 3, 5, 8, 10] as const;
export type TsMultiplier = (typeof TIERS)[number];

/** A picture of a product: `<name>` in its own art folder, or `common/<name>`. */
export type TsArt = string;

export type TsSlide =
  | { layout: 'title'; title: string; text: string; kicker: string; art: TsArt[]; notes: string[] }
  | {
      layout: 'art-left' | 'art-right';
      title: string;
      text?: string;
      bullets?: string[];
      art: TsArt[];
      notes: string[];
    }
  | { layout: 'steps'; title: string; steps: { art: TsArt; text: string }[]; notes: string[] }
  | {
      layout: 'model';
      title: string;
      cards: { value: string; label: string }[];
      text: string;
      notes: string[];
    }
  | { layout: 'bullets'; title: string; bullets: string[]; notes: string[] }
  | { layout: 'timeline'; title: string; items: { date: string; text: string }[]; notes: string[] }
  | {
      layout: 'chart';
      title: string;
      bars: { label: string; value: number; text: string }[];
      footnote: string;
      notes: string[];
    };

/** A product as the presenter's phone and the TV see it during the game (no outcome). */
export interface TsDeck {
  id: string;
  name: string;
  tagline: string;
  slides: TsSlide[];
}

/** What really happened – shown at the end. */
export interface TsReveal {
  headline: string;
  timeline: { date: string; text: string }[];
  summary: string;
  art: TsArt;
  /** the real company, only with the setting `realNames` */
  basis: string | null;
  /** where the facts come from (titles of the sources) */
  sources: string[];
}

export interface TsTier {
  multiplier: TsMultiplier;
  label: string;
}

/** One investment, revealed at the end. */
export interface TsStake {
  pid: string;
  amount: number;
  back: number;
}

export interface TsFinalRow {
  pid: string;
  cash: number;
  returns: number;
  bonus: number;
  total: number;
  invested: number;
}

interface TsBase {
  /** pitch number (1-based) and how many there are */
  round: number;
  rounds: number;
}

export type TsHostView =
  | (TsBase & { screen: 'intro'; key: string; endsAt: number; order: string[] })
  | (TsBase & { screen: 'prep'; key: string; endsAt: number; order: string[]; ready: string[] })
  | (TsBase & {
      screen: 'pitch';
      key: string;
      presenter: string;
      deck: { id: string; name: string };
      slide: TsSlide;
      index: number;
      count: number;
      endsAt: number;
      /** ms of the whole pitch (for the time bar) */
      total: number;
    })
  | (TsBase & {
      screen: 'invest';
      key: string;
      presenter: string;
      deck: { id: string; name: string };
      endsAt: number;
      investors: string[];
      done: string[];
      /** slides shown in the pitch / in the deck, titles never shown */
      shown: number;
      count: number;
      missed: string[];
    })
  | (TsBase & {
      screen: 'raised';
      key: string;
      presenter: string;
      deck: { id: string; name: string };
      raised: number;
      investors: number;
    })
  | (TsBase & {
      screen: 'reveal';
      key: string;
      /** position in the reveal (1-based) and how many */
      n: number;
      of: number;
      presenter: string;
      deck: { id: string; name: string; tagline: string };
      reveal: TsReveal;
      tier: TsTier;
      stakes: TsStake[];
      raised: number;
      bonus: number;
    })
  | (TsBase & { screen: 'final'; key: string; rows: TsFinalRow[] });

export type TsPlayerView =
  | { screen: 'wait'; key: string }
  | { screen: 'intro'; key: string; order: number; players: number }
  | { screen: 'prep'; key: string; endsAt: number; deck: TsDeck; ready: boolean; order: number }
  | {
      screen: 'present';
      key: string;
      deck: TsDeck;
      index: number;
      seen: number;
      endsAt: number;
      total: number;
    }
  | {
      screen: 'watch';
      key: string;
      presenter: string;
      deck: string;
      name: string;
      slide: TsSlide;
      index: number;
      count: number;
      endsAt: number;
    }
  | {
      screen: 'invest';
      key: string;
      presenter: string;
      name: string;
      endsAt: number;
      cash: number;
      max: number;
      /** sent amount (null: not decided yet) */
      amount: number | null;
    }
  | { screen: 'pitched'; key: string; name: string; endsAt: number }
  | {
      screen: 'raised';
      key: string;
      name: string;
      raised: number;
      mine: number | null;
      isPresenter: boolean;
      cash: number;
    }
  | {
      screen: 'reveal';
      key: string;
      name: string;
      tier: TsTier;
      mine: TsStake | null;
      bonus: number | null;
      /** what the TV shows (no TV needed): what became of it, who pitched, everybody's stakes */
      deck: string;
      presenter: string;
      reveal: TsReveal;
      stakes: TsStake[];
    }
  | { screen: 'final'; key: string; row: TsFinalRow; rank: number };

export type TsMsg =
  { a: 'ready' } | { a: 'slide'; i: number } | { a: 'end' } | { a: 'invest'; amount: number };

export type TsTypes = {
  host: TsHostView;
  player: TsPlayerView;
  hostEvent: { e: 'slide' | 'invest' | 'ready'; pid: string };
  playerMsg: TsMsg;
};

/** Most a player can invest into one product with `cash` left. */
export const maxStake = (cash: number) =>
  Math.max(0, Math.floor(Math.min(cash, START_CASH * DEAL_CAP) / STEP) * STEP);

/** Art reference → URL of its PNG. */
export const artUrl = (deck: string, art: TsArt) =>
  art.startsWith('common/')
    ? `/games/tretstart/art/${art}.png`
    : `/games/tretstart/art/${deck}/${art}.png`;

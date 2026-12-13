/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 *
 * Drawing: of the words on offer it takes one from its sketchbook (sketches.ts) and draws it
 * stroke by stroke over about half the drawing time – random scribbles only when none of them is
 * in there. Everybody guessed before it was done: it takes "Let me Paint!" and finishes.
 *
 * Guessing: like a player who knows the word lists. It keeps the words of the chosen sets that
 * fit the letters shown (`_ _ e _`), crosses out every wrong guess in the feed and the words drawn
 * before, and guesses among the rest – rarely while many are left, quickly once a new letter
 * narrows them down or the others start getting it. Every bot has its own skill (how soon it
 * dares a guess) and its own fat fingers (typos; after "knapp daneben!" it types the word again).
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { DrawAudienceView, DrawPlayerView, DrawTypes } from '../../../shared/games/draw.ts';
import {
  DRAW_W,
  DRAW_H,
  PALETTE_PX,
  paintFill,
  paintOp,
  type DrawOp,
  type FillOp,
} from '../../../shared/draw-core.ts';
import { config } from '../../config.ts';
import { closeAnswer, sameAnswer } from '../../text.ts';
import { ANSWER_MATCH, loadWordSets } from './words.ts';
import { place, sketchFor, type Step } from './sketches.ts';

/** Last resort when no word list can be read (scripts/bots.ts against a server elsewhere). */
const WORDS = [
  'Haus',
  'Katze',
  'Auto',
  'Baum',
  'Pizza',
  'Sonne',
  'Hund',
  'Rakete',
  'Giraffe',
  'Banane',
];

const LETTER = /[\p{L}\p{N}]/u;
/** a guessing bot thinks once per tick (ms, scaled by the bot's speed) */
const TICK = 1000;
/** ticks before the first guess: there is hardly anything on the picture yet */
const WARMUP = 3;
/** points per line op while drawing – a finger sends short pieces too */
const CHUNK = 8;
/** chance per tick that an overlooked word comes to mind */
const RECALL = 0.015;
/** a fill that would colour more than this share of the picture leaked: left out */
const MAX_FILL = 0.4;

type Turn = Extract<DrawPlayerView | DrawAudienceView, { screen: 'turn' }>;
type Drawer = Extract<Turn, { role: 'drawer' }>;

/** A word the bot knows. */
export interface Known {
  word: string;
  /** lower-case characters, compared with the mask */
  chars: string[];
  /** the word and its alternatives */
  forms: string[];
}

let cache: { at: number; sets: ReturnType<typeof loadWordSets> } | null = null;
/** The word lists, read at most once a minute (all bots of a lobby start a game at once). */
function wordSets() {
  if (!cache || Date.now() - cache.at > 60_000)
    cache = { at: Date.now(), sets: loadWordSets(config.wordsDir) };
  return cache.sets;
}

/**
 * The words a bot knows: those of the chosen sets – or, not knowing them, of every set but the
 * 18+ ones – each once.
 */
export function dictionary(ids: string[] | null, sets = wordSets()): Known[] {
  let use = ids?.length ? sets.filter((s) => ids.includes(s.id)) : [];
  if (!use.length) use = sets.filter((s) => !s.nsfw);
  const seen = new Set<string>();
  const out: Known[] = [];
  for (const s of use)
    for (const w of s.words) {
      const low = w.word.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      out.push({
        word: w.word,
        chars: [...w.word].map((ch) => ch.toLowerCase()),
        forms: [w.word, ...w.alt],
      });
    }
  return out;
}

/** Fits the mask of the view (null: a hidden letter or digit, anything else as shown)? */
export function fitsMask(k: Known, mask: (string | null)[]): boolean {
  if (k.chars.length !== mask.length) return false;
  return mask.every((m, i) =>
    m === null ? LETTER.test(k.chars[i]) : m.toLowerCase() === k.chars[i],
  );
}

/** A wrong guess rules out every word it would have matched (the game's own check). */
export const ruledOut = (k: Known, guess: string) =>
  k.forms.some((f) => sameAnswer(guess, f, ANSWER_MATCH));

/**
 * How likely a bot dares a guess this tick with `n` words in mind: hardly while many fit, often
 * once only a few do; more after a new letter (`alert`), when others got it already, near the
 * end. `elapsed`: share of the drawing time gone – early on there is hardly a picture, so even a
 * word that alone fits the gaps (a long saying) has to wait a while. Without a single letter
 * (`letters`) the length is all it has: it guesses half as often.
 */
export function odds(
  n: number,
  skill: number,
  { elapsed = 1, letters = 1, alert = false, others = false, late = false } = {},
): number {
  const base = n <= 1 ? 0.45 : n <= 3 ? 0.28 : n <= 8 ? 0.14 : n <= 20 ? 0.06 : 0.03;
  const ripe = Math.min(1, Math.max(0, elapsed) / 0.35) ** 2;
  return Math.min(
    0.85,
    base *
      ripe *
      (letters ? 1 : 0.5) *
      (0.5 + skill) *
      (alert ? 1.5 : 1) *
      (others ? 1.3 : 1) *
      (late ? 1.5 : 1),
  );
}

/**
 * The word with one slip of the finger: a letter doubled or missing, in long words also two
 * swapped. It goes into the longest word (a short one may be an article the game ignores), and
 * it is always what the game calls "knapp daneben!" (or still right) – else no slip at all.
 */
export function typo(word: string, rnd = Math.random): string {
  const ch = [...word];
  let [s, e] = [0, 0];
  for (let i = 0, from = 0; i <= ch.length; i++) {
    if (i < ch.length && LETTER.test(ch[i])) continue;
    if (i - from > e - s) [s, e] = [from, i];
    from = i + 1;
  }
  if (e - s < 4) return word;
  for (let tries = 0; tries < 5; tries++) {
    const out = ch.slice();
    // never the first or last letter: s+1 … e-2 (a swap takes the next one too)
    const at = s + 1 + Math.floor(rnd() * (e - s - 2));
    const kind = Math.floor(rnd() * (e - s >= 8 ? 3 : 2));
    if (kind === 2) [out[at], out[at + 1]] = [out[at + 1], out[at]];
    else if (kind === 1) out.splice(at, 0, out[at]);
    else out.splice(at, 1);
    const text = out.join('');
    if (closeAnswer(text, word) || sameAnswer(text, word, ANSWER_MATCH)) return text;
  }
  return word;
}

/**
 * The ops of a drawing in the order the bot sends them: lines in short pieces (stroke group g0 +
 * step), and after every stroke a short pause (null) – the finger is lifted.
 */
export function strokes(steps: Step[], g0: number, rnd = Math.random): (DrawOp | null)[] {
  const out: (DrawOp | null)[] = [];
  steps.forEach((st, i) => {
    const g = g0 + i;
    if ('p' in st) {
      const n = st.p.length / 2;
      if (n === 1) out.push({ t: 'l', c: st.c, s: st.s, g, p: st.p });
      for (let j = 0; j < n - 1; j += CHUNK - 1)
        out.push({ t: 'l', c: st.c, s: st.s, g, p: st.p.slice(j * 2, (j + CHUNK) * 2) });
    } else out.push({ t: 'f', c: st.c, x: st.x, y: st.y, g });
    out.push(null);
    if (rnd() < 0.5) out.push(null);
  });
  return out;
}

/** Random scribbles (a word without a sketch, or painting on after everybody guessed). */
function scribbles(n: number): Step[] {
  return Array.from({ length: n }, () => {
    const p: number[] = [];
    let x = 20 + Math.floor(Math.random() * 150);
    let y = 20 + Math.floor(Math.random() * 100);
    for (let i = 0; i < 8; i++) {
      x = Math.max(0, Math.min(DRAW_W - 1, x + Math.floor(Math.random() * 21) - 10));
      y = Math.max(0, Math.min(DRAW_H - 1, y + Math.floor(Math.random() * 21) - 10));
      p.push(x, y);
    }
    return {
      c: 1 + Math.floor(Math.random() * 15),
      s: [1, 2, 4][Math.floor(Math.random() * 3)],
      p,
    };
  });
}

/** Does the fill stay inside its outline (seed on white, not most of the picture)? */
export function fillStays(px: Uint32Array, op: FillOp): boolean {
  if (op.x < 0 || op.y < 0 || op.x >= DRAW_W || op.y >= DRAW_H) return false;
  if (px[op.y * DRAW_W + op.x] !== PALETTE_PX[0]) return false;
  const copy = px.slice();
  paintFill(copy, op.x, op.y, PALETTE_PX[op.c]);
  let n = 0;
  for (let i = 0; i < copy.length; i++) if (copy[i] !== px[i]) n++;
  return n <= MAX_FILL * px.length;
}

/** One turn as a guesser sees it. */
interface Guessing {
  key: string;
  audience: boolean;
  /** the words that still fit (null until the first view with a mask) */
  cands: Known[] | null;
  /** fitting words it doesn't think of (yet) */
  overlooked: Set<Known>;
  /** letters shown so far */
  shown: number;
  /** wrong guesses already crossed out */
  wrong: Set<string>;
  /** players who got it */
  solvers: Set<string>;
  endsAt: number;
  ticks: number;
  /** tick of the last guess */
  last: number;
  guesses: number;
  /** ticks of extra attention left (a new letter, somebody got it) */
  alert: number;
  /** "knapp daneben!" for this guess */
  near: string | null;
  /** guess right away (after "knapp daneben!") */
  urgent: boolean;
  done: boolean;
}

export function drawBot(kit: BotKit): GameBot {
  /** how soon it dares a guess (0–1) */
  const skill = 0.25 + Math.random() * 0.65;
  /** how often its finger slips */
  const slips = 0.03 + Math.random() * 0.1;
  /** at most this many guesses per turn */
  const budget = 6 + Math.round(skill * 6);
  /** at least this many ticks between two guesses */
  const gap = 2 + Math.round((1 - skill) * 3);
  /** share of the fitting words it doesn't think of in a turn – each comes to mind later, or never */
  const blind = 0.2 + 0.4 * (1 - skill);

  /** the chosen word sets (from the intro) */
  let sets: string[] | null = null;
  let words: Known[] | null = null;
  let drawTime = 80_000;
  /** words drawn in this game – the game never takes a word twice */
  const drawn = new Set<string>();
  /** what it did once per turn (choose, draw, paint on) */
  const did = new Set<string>();
  let latest: Turn | null = null;
  let guessing: Guessing | null = null;
  /** the drawing of the turn: what is still to come, and the picture so far */
  let drawing: { key: string; queue: (DrawOp | null)[]; px: Uint32Array } | null = null;

  const once = (key: string) => !did.has(key) && !!did.add(key);
  const known = (): Known[] => {
    if (!words) {
      try {
        words = dictionary(sets);
      } catch (e) {
        console.warn('[draw bot] no word lists:', (e as Error).message);
        words = [];
      }
    }
    return words;
  };

  /** Sends `queue` op by op, spread over `share` of the time left; stops when the turn moves on. */
  function stream(d: Drawer, queue: (DrawOp | null)[], share: number, px: Uint32Array) {
    const key = d.key;
    const extra = d.extra;
    drawing = { key, queue, px };
    const ms = Math.max(40, Math.min(400, ((d.endsAt - Date.now()) * share) / (queue.length || 1)));
    kit.every(
      () => {
        const now = latest;
        if (!now || now.key !== key || now.phase !== 'draw' || now.extra !== extra) return false;
        const op = queue.shift();
        if (op === undefined) return false;
        if (op === null) return true;
        if (op.t === 'f' && !fillStays(px, op)) return true;
        paintOp(px, op);
        kit.send({ a: 'draw', ops: [op] });
        return true;
      },
      ms,
      { realtime: true },
    );
  }

  function drawer(d: Drawer) {
    if (d.phase === 'choose' && d.choices && once(`c${d.key}`)) {
      const choices = d.choices;
      const drawable = choices.filter((c) => sketchFor(c.word));
      kit.later(
        () => kit.send({ a: 'choose', key: kit.pick(drawable.length ? drawable : choices).key }),
        1500,
        4000,
      );
    }
    if (d.phase !== 'draw') return;
    if (!d.extra && once(`d${d.key}`)) {
      const sketch = d.word ? sketchFor(d.word) : null;
      const steps = sketch ? place(sketch) : scribbles(13);
      const px = new Uint32Array(DRAW_W * DRAW_H).fill(PALETTE_PX[0]);
      stream(d, strokes(steps, 0), 0.4 + Math.random() * 0.2, px);
    }
    const mine = drawing?.key === d.key ? drawing : null;
    // everybody guessed: paint on – always while the drawing is unfinished, else half the time
    if (d.extra === 'offer' && once(`o${d.key}`)) {
      if (mine?.queue.some(Boolean) || Math.random() < 0.5)
        kit.later(() => kit.send({ a: 'paintOn' }), 800, 2500);
    }
    if (d.extra === 'paint' && once(`p${d.key}`)) {
      const px = mine?.px ?? new Uint32Array(DRAW_W * DRAW_H).fill(PALETTE_PX[0]);
      const rest = mine?.queue.some(Boolean) ? mine.queue : strokes(scribbles(6), 100);
      stream(d, rest, 0.8, px);
    }
  }

  /** Takes in what the view shows: the mask, wrong guesses, who got it. */
  function learn(t: Guessing, d: Turn) {
    const mask = d.mask!;
    const shown = mask.filter((m) => m !== null && LETTER.test(m)).length;
    if (!t.cands) {
      const fit = known().filter((k) => fitsMask(k, mask));
      const fresh = fit.filter((k) => !drawn.has(k.word.toLowerCase()));
      t.cands = fresh.length ? fresh : fit;
      for (const k of t.cands) if (Math.random() < blind) t.overlooked.add(k);
    } else if (shown > t.shown) {
      t.cands = t.cands.filter((k) => fitsMask(k, mask));
      t.alert = 3;
    }
    t.shown = shown;
    for (const f of d.feed) {
      if (f.ok) {
        if (!f.audience && !t.solvers.has(f.pid)) {
          t.solvers.add(f.pid);
          t.alert = 3;
        }
      } else if (f.text && !t.wrong.has(f.text)) {
        const text = f.text;
        t.wrong.add(text);
        t.cands = t.cands.filter((k) => !ruledOut(k, text));
      }
    }
    t.endsAt = d.endsAt;
  }

  function say(t: Guessing, word: string, slip: boolean) {
    let text = slip ? typo(word) : word;
    if (Math.random() < 0.35) text = text.toLowerCase();
    t.guesses++;
    t.last = t.ticks;
    t.urgent = false;
    kit.send({ a: 'guess', text });
  }

  /** One tick of a guesser: maybe a guess. False ends the turn's ticking. */
  function think(t: Guessing): boolean {
    if (t !== guessing || t.done) return false;
    t.ticks++;
    const alert = t.alert > 0;
    if (alert) t.alert--;
    if (t.near) {
      const near = t.near;
      const close = (t.cands ?? []).filter((k) => k.forms.some((f) => closeAnswer(near, f)));
      if (close.length) {
        t.cands = close;
        t.urgent = true;
        for (const k of close) t.overlooked.delete(k);
      }
      t.near = null;
    }
    for (const k of t.overlooked) if (Math.random() < RECALL) t.overlooked.delete(k);
    if (t.guesses >= budget || (t.ticks <= WARMUP && !t.urgent)) return true;
    if (!t.urgent && t.ticks - t.last < gap) return true;
    if (!known().length) {
      if (Math.random() < 0.08) say(t, kit.pick(kit.list('WORDS', WORDS)), false);
      return true;
    }
    const pool = (t.cands ?? []).filter((k) => !t.overlooked.has(k));
    if (!pool.length) return true;
    const left = t.endsAt - Date.now();
    const p = t.urgent
      ? 0.9
      : odds(pool.length, skill, {
          elapsed: 1 - left / drawTime,
          letters: t.shown,
          alert,
          others: t.solvers.size > 0,
          late: left < 0.2 * drawTime,
        });
    if (Math.random() >= p) return true;
    const k = kit.pick(pool);
    say(t, k.word, !t.urgent && Math.random() < slips);
    // in the audience it never hears whether it was right: one word left was surely it
    if (t.audience && pool.length === 1) t.done = true;
    return true;
  }

  function guesser(d: Turn, audience: boolean) {
    if (d.phase !== 'draw' || !d.mask) return;
    let t = guessing;
    if (!t || t.key !== d.key) {
      const turn: Guessing = {
        key: d.key,
        audience,
        cands: null,
        overlooked: new Set(),
        shown: 0,
        wrong: new Set(),
        solvers: new Set(),
        endsAt: d.endsAt,
        ticks: 0,
        last: -99,
        guesses: 0,
        alert: 0,
        near: null,
        urgent: false,
        done: false,
      };
      t = guessing = turn;
      kit.every(() => think(turn), TICK);
    }
    if (d.extra || ('solved' in d && d.solved)) {
      t.done = true;
      return;
    }
    learn(t, d);
  }

  return {
    view(d: DrawPlayerView | DrawAudienceView, audience: boolean) {
      if (d.screen === 'intro') {
        sets = d.sets ?? null;
        drawTime = d.drawTime * 1000;
        words = null;
        drawn.clear();
        did.clear();
        latest = guessing = drawing = null;
        return;
      }
      if (d.screen === 'end') {
        if (d.word) drawn.add(d.word.toLowerCase());
        if (guessing) guessing.done = true;
        latest = null;
        return;
      }
      if (d.screen !== 'turn') return;
      latest = d;
      if (d.role === 'drawer') drawer(d);
      else guesser(d, audience);
    },
    event(e: DrawTypes['playerEvent']) {
      if (e.e === 'close' && guessing && !guessing.done) guessing.near = e.text;
    },
  };
}

/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Schrabbelen: lays the best play it finds with the words of its small list (words/<lang>.txt),
 * otherwise swaps or passes. It rarely doubts a word it doesn't know and votes with the AI.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { BotKit, GameBot } from '../../types.ts';
import {
  analyze,
  CENTER,
  SIZE,
  idx,
  inside,
  type Cell,
  type Placed,
  type SchrabbelenPlayerView,
  type Tile,
} from '../../../shared/games/schrabbelen.ts';

const DIR = path.join(import.meta.dirname, 'words');
const lists = new Map<string, string[]>();

/** The bot's words for a letter set ([] without a list). */
export function botWords(code: string): string[] {
  if (!lists.has(code)) {
    let words: string[] = [];
    try {
      words = fs
        .readFileSync(path.join(DIR, `${code}.txt`), 'utf8')
        .split('\n')
        .filter((l) => !l.startsWith('#'))
        .flatMap((l) => l.split(/\s+/))
        .map((w) => w.trim().toUpperCase())
        .filter((w) => w.length >= 2 && w.length <= SIZE);
    } catch {}
    lists.set(code, [...new Set(words)]);
  }
  return lists.get(code)!;
}

export interface BotPlay {
  tiles: { id: number; x: number; y: number; l?: string }[];
  score: number;
  words: string[];
}

/**
 * Every play of the rack that only forms words of `list` (letters are single characters), best
 * first. `avoid`: words not to lay (they were thrown out this turn).
 */
export function findPlays(
  board: (Cell | null)[],
  rack: Tile[],
  list: string[],
  avoid: Set<string> = new Set(),
): BotPlay[] {
  const dict = new Set(list);
  const empty = board.every((c) => !c);
  const blanks = rack.filter((t) => !t.l).length;
  const have = new Map<string, number>();
  for (const t of rack) if (t.l) have.set(t.l, (have.get(t.l) || 0) + 1);
  const anchors = empty ? [] : board.flatMap((c, i) => (c ? [i] : []));
  const seen = new Set<string>();
  const out: BotPlay[] = [];

  const tryAt = (w: string, sx: number, sy: number, dx: number, dy: number) => {
    const key = `${w}|${sx}|${sy}|${dx}`;
    if (seen.has(key)) return;
    seen.add(key);
    const ex = sx + dx * (w.length - 1);
    const ey = sy + dy * (w.length - 1);
    if (!inside(sx, sy) || !inside(ex, ey)) return;
    // the word must not run on into other tiles
    if (inside(sx - dx, sy - dy) && board[idx(sx - dx, sy - dy)]) return;
    if (inside(ex + dx, ey + dy) && board[idx(ex + dx, ey + dy)]) return;
    const pool = [...rack];
    const placed: Placed[] = [];
    const tiles: BotPlay['tiles'] = [];
    for (let k = 0; k < w.length; k++) {
      const x = sx + dx * k;
      const y = sy + dy * k;
      const c = board[idx(x, y)];
      if (c) {
        if (c.l !== w[k]) return;
        continue;
      }
      let i = pool.findIndex((t) => t.l === w[k]);
      if (i < 0) i = pool.findIndex((t) => !t.l);
      if (i < 0) return;
      const t = pool.splice(i, 1)[0];
      placed.push(t.l ? { x, y, l: t.l, v: t.v } : { x, y, l: w[k], v: 0, b: true });
      tiles.push(t.l ? { id: t.id, x, y } : { id: t.id, x, y, l: w[k] });
    }
    if (!placed.length) return;
    const a = analyze(board, placed);
    if (!a.ok) return;
    const words = a.words.map((x) => x.w);
    if (!words.every((x) => dict.has(x) && !avoid.has(x))) return;
    out.push({ tiles, score: a.score, words });
  };

  for (const w of list) {
    if (avoid.has(w)) continue;
    // quick check: the rack (and a letter or two on the board) can spell it
    const need = new Map<string, number>();
    for (const ch of w) need.set(ch, (need.get(ch) || 0) + 1);
    let missing = 0;
    for (const [ch, n] of need) missing += Math.max(0, n - (have.get(ch) || 0));
    if (missing > blanks + (empty ? 0 : 2)) continue;
    if (empty) {
      for (let s = CENTER - w.length + 1; s <= CENTER; s++) tryAt(w, s, CENTER, 1, 0);
      continue;
    }
    for (const a of anchors) {
      const ax = a % SIZE;
      const ay = Math.floor(a / SIZE);
      const l = board[a]!.l;
      for (let i = 0; i < w.length; i++) {
        if (w[i] !== l) continue;
        tryAt(w, ax - i, ay, 1, 0);
        tryAt(w, ax, ay - i, 0, 1);
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export function schrabbelenBot(kit: BotKit): GameBot {
  /** words thrown out in the current turn (don't try them again) */
  let avoid = new Set<string>();
  let turnKey = '';
  return {
    view(d: SchrabbelenPlayerView) {
      if (d.screen !== 'play' || d.final) return;
      const list = botWords(d.letters);
      const r = d.review;
      if (r && r.voters.includes(d.me) && !d.voted) {
        const key = `${r.pid}|${r.tiles.map((t) => `${t.x},${t.y}`).join()}|${r.stage}|${d.log[0]?.n}`;
        if (r.stage === 'doubt')
          kit.once(
            key,
            () => {
              const known = new Set(list);
              const words = r.words.flatMap((w, i) =>
                list.length && !known.has(w.w) && w.w.length > 2 && Math.random() < 0.25 ? [i] : [],
              );
              kit.send({ a: 'doubt', words });
            },
            800,
            2500,
          );
        else if (r.stage === 'vote')
          kit.once(
            key,
            () =>
              kit.send({
                a: 'vote',
                invalid: r.words.flatMap((w, i) => (w.ai && !w.ai.valid ? [i] : [])),
              }),
            800,
            2500,
          );
        return;
      }
      if (d.turn !== d.me || r) return;
      const turn = `${d.log[0]?.n ?? 0}`;
      if (turn !== turnKey) {
        turnKey = turn;
        avoid = new Set();
      }
      // words the last player had thrown out are risky too
      if (d.log[0]?.rejected) for (const w of d.log[0].rejected) avoid.add(w);
      kit.once(
        `${turn}|${d.turnEndsAt}`,
        () => {
          const plays = findPlays(d.board, d.rack, list, avoid);
          if (plays.length) {
            const p = kit.pick(plays.slice(0, 3));
            for (const w of p.words) avoid.add(w);
            return kit.send({ a: 'play', tiles: p.tiles });
          }
          if (d.canSwap) {
            const ids = d.rack.filter((t) => t.v >= 3 || !list.length).map((t) => t.id);
            return kit.send({ a: 'swap', ids: ids.length ? ids : d.rack.map((t) => t.id) });
          }
          kit.send({ a: 'pass' });
        },
        1500,
        4000,
      );
    },
  };
}

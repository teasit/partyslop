import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { flagEmoji } from '../../../shared/ui-icons.ts';
import { SchrabbelnEngine, type CheckResult } from './engine.ts';
import { schrabbelnBot } from './bot.ts';
import type { GameDef } from '../../types.ts';
import {
  idx,
  inside,
  LANG_FLAG,
  LANGS,
  LETTER_SETS,
  RACK,
  rackValue,
  setSize,
  type FinalRow,
  type LogEntry,
  type Review,
  type SchrabbelnMsg,
  type SchrabbelnSettings,
  type SchrabbelnTypes,
  type Table,
} from '../../../shared/games/schrabbeln.ts';

const INTRO_MS = 15_000;
/** the decision on doubted words stays on screen this long */
const RESULT_MS = 3_500;
const END_MS = 8_000;
/** a player who is offline passes after this long */
const OFFLINE_MS = 4_000;
/** after a rejected play at least this much of the turn is left (the clock is not reset) */
export const MIN_RETRY_MS = 5_000;
/** the AI gets this long to check words, then the players' doubts decide */
export const AI_MS = 20_000;
/** the game ends after this many scoreless turns in a row per player */
const SCORELESS_ROUNDS = 2;
const LOG_LEN = 8;
/** plays at least this big unlock "Wortgewaltig" */
const BIG_PLAY = 60;

type Play = Extract<CheckResult, { ok: true }>;

/** English name of a language code (for the AI). */
const langName = (code: string) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
};

const AI_SYSTEM = (lang: string, uiLang: string) =>
  [
    `You are the referee of a word tile game (like a crossword board game) played in ${lang}.`,
    `Players doubt some of the words a player laid. Decide for each word whether it is a real ${lang} word that a standard word game dictionary of ${lang} would accept.`,
    'Accept inflected forms (plurals, cases, conjugated verbs, comparatives) and compound words that are in common use. Reject proper names, abbreviations, words that need a hyphen or apostrophe, and made-up words.',
    'The words are written in capital letters without spaces.',
    `Answer only with JSON, no other text: {"words":[{"word":"…","valid":true,"note":"…"}]} – one entry per word, in the given order. "note" is a very short reason or meaning in ${uiLang} (at most 8 words).`,
  ].join('\n');

/** Reads the AI's answer: word → verdict (null: nothing usable). */
export function parseVerdicts(
  text: string | null,
  words: string[],
): Map<string, { valid: boolean; note: string }> | null {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let data: any;
  try {
    data = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const list = Array.isArray(data?.words) ? data.words : null;
  if (!list) return null;
  const out = new Map<string, { valid: boolean; note: string }>();
  list.forEach((x: any, i: number) => {
    if (!x || typeof x.valid !== 'boolean') return;
    const w = typeof x.word === 'string' ? x.word.toUpperCase().replace(/\s+/g, '') : words[i];
    const key = words.includes(w) ? w : words[i];
    if (!key || out.has(key)) return;
    out.set(key, { valid: x.valid, note: String(x.note ?? '').slice(0, 80) });
  });
  return out.size ? out : null;
}

/**
 * Schrabbeln: a word tile game, one player after the other. There is no dictionary: after every
 * play the others may doubt words – a majority throws them out and the player tries again on
 * the clock that is left. With an AI the host may let it check doubted words (and the players
 * may overrule it).
 */
class Schrabbeln extends RoundGame<SchrabbelnTypes, SchrabbelnSettings> {
  order: string[];
  g: SchrabbelnEngine;
  turnI = 0;
  round = 1;
  rounds: number;
  /** moves made (log numbers) */
  n = 0;
  turnEndsAt = 0;
  turnLeft = 0;
  turnCancel: (() => void) | null = null;
  review: Review | null = null;
  play: Play | null = null;
  /** doubt stage: pid → word indexes; vote stage: pid → word indexes they find invalid */
  verdicts = new Map<string, number[]>();
  stageCancel: (() => void) | null = null;
  /** counts reviews, so a late AI answer for an old one is ignored */
  reviewNo = 0;
  /** words thrown out during this turn */
  rejected: string[] = [];
  scoreless = 0;
  log: LogEntry[] = [];
  last: number[] = [];
  final: FinalRow[] | null = null;
  ai: { check: boolean; overrule: boolean };

  constructor(ctx: Schrabbeln['ctx'], s: SchrabbelnSettings) {
    super(ctx, s);
    this.order = shuffle(ctx.participants());
    const code = LETTER_SETS[s.letters] ? s.letters : 'de';
    this.g = new SchrabbelnEngine(code, this.order);
    this.rounds = Math.max(0, Math.round(Number(s.rounds) || 0));
    const check = !!s.aiCheck && ctx.canAsk();
    this.ai = { check, overrule: check && !!s.aiOverrule };
    this.initScores();
  }

  get turn() {
    return this.order[this.turnI];
  }

  override start() {
    this.phase = 'intro';
    const intro = {
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      order: this.order,
      letters: this.g.letters,
      rounds: this.rounds,
      ai: this.ai,
    };
    this.ctx.host({ screen: 'intro', ...intro });
    this.ctx.allPlayers(() => ({ screen: 'intro', ...intro }));
    this.after(INTRO_MS, () => this.beginTurn());
  }

  // ------------------------------------------------------------------ turns

  beginTurn() {
    this.phase = 'play';
    this.review = null;
    this.play = null;
    this.rejected = [];
    const pid = this.turn;
    this.armTurn(this.ctx.isOnline(pid) ? this.s.turnTime * 1000 : OFFLINE_MS);
    this.ctx.hostEvent({ e: 'turn', pid });
    this.ctx.broadcastEvent({ e: 'turn', pid });
    this.broadcast();
  }

  /** (Re)starts the clock of the player on turn with `ms` left. */
  armTurn(ms: number) {
    this.turnCancel?.();
    this.turnEndsAt = Date.now() + ms;
    this.turnLeft = ms;
    this.turnCancel = this.ctx.timer(ms, () => {
      this.turnCancel = null;
      if (this.phase === 'play' && !this.review) this.pass(this.turn, true);
    });
  }

  /** Stops the clock while the others look at a play; `turnLeft` keeps what is left. */
  freezeTurn() {
    this.turnLeft = Math.max(0, this.turnEndsAt - Date.now());
    this.turnEndsAt = 0;
    this.turnCancel?.();
    this.turnCancel = null;
  }

  endTurn() {
    if (this.phase === 'over') return;
    this.turnCancel?.();
    this.turnCancel = null;
    this.turnI = (this.turnI + 1) % this.order.length;
    if (this.turnI === 0) this.round++;
    if (this.rounds && this.round > this.rounds) return this.endGame();
    if (this.scoreless >= SCORELESS_ROUNDS * this.order.length) return this.endGame();
    this.beginTurn();
  }

  addLog(e: Omit<LogEntry, 'n'>) {
    this.log = [{ n: ++this.n, ...e }, ...this.log].slice(0, LOG_LEN);
  }

  pass(pid: string, timeout: boolean) {
    this.addLog({
      pid,
      kind: timeout ? 'timeout' : 'pass',
      words: [],
      score: 0,
      ...(this.rejected.length ? { rejected: this.rejected } : {}),
    });
    this.scoreless++;
    this.ctx.hostEvent({ e: 'pass', pid, timeout });
    this.endTurn();
  }

  // ------------------------------------------------------------------ review

  /** A valid play: the others may doubt its words before it counts. */
  startReview(pid: string, play: Play) {
    this.freezeTurn();
    this.play = play;
    const voters = this.order.filter((p) => p !== pid && this.ctx.isOnline(p));
    this.reviewNo++;
    this.review = {
      pid,
      stage: 'doubt',
      tiles: play.placed,
      words: play.a.words.map((w) => ({ ...w, flags: 0, ai: null, ok: null })),
      score: play.a.score,
      bingo: play.a.bingo,
      voters,
      done: [],
      endsAt: 0,
      accepted: null,
    };
    if (!voters.length) return this.accept();
    this.ctx.hostEvent({ e: 'review', pid });
    this.ctx.broadcastEvent({ e: 'review', pid });
    this.stage('doubt', () => this.endDoubt());
  }

  /** Starts a stage where the voters send their verdicts (doubt or vote). */
  stage(stage: 'doubt' | 'vote', then: () => void) {
    const r = this.review!;
    this.phase = stage;
    r.stage = stage;
    r.done = [];
    this.verdicts.clear();
    const ms = this.s.reviewTime * 1000;
    r.endsAt = Date.now() + ms;
    this.stageCancel?.();
    this.stageCancel = this.ctx.timer(ms + this.ctx.grace(), then);
    this.waitFor(
      (p) => this.verdicts.has(p),
      400,
      then,
      () => r.voters,
    );
    this.broadcast();
  }

  endDoubt() {
    const r = this.review;
    if (!r || r.stage !== 'doubt') return;
    this.stageCancel?.();
    r.words.forEach((w, i) => {
      w.flags = [...this.verdicts.values()].filter((v) => v.includes(i)).length;
    });
    const doubted = r.words.flatMap((w, i) => (w.flags ? [i] : []));
    if (!doubted.length) return this.accept();
    if (!this.ai.check || !this.ctx.canAsk()) return this.decide(this.byMajority(doubted), 'vote');
    this.askAi(doubted);
  }

  /** Doubted words thrown out by a majority of the voters. */
  byMajority(doubted: number[]) {
    const r = this.review!;
    return new Set(doubted.filter((i) => r.words[i].flags > r.voters.length / 2));
  }

  async askAi(doubted: number[]) {
    const r = this.review!;
    const no = this.reviewNo;
    this.phase = 'ai';
    r.stage = 'ai';
    r.endsAt = Date.now() + AI_MS;
    this.broadcast();
    const words = [...new Set(doubted.map((i) => r.words[i].w))];
    const ask = this.ctx.ask({
      system: AI_SYSTEM(langName(this.g.letters), langName(this.ctx.config.lang)),
      user: `Language: ${langName(this.g.letters)}\nWords:\n${words.join('\n')}`,
      kind: 'words',
    });
    const stop: { fn?: () => void } = {};
    const late = new Promise<null>((res) => (stop.fn = this.ctx.timer(AI_MS, () => res(null))));
    const text = await Promise.race([ask, late]).catch(() => null);
    stop.fn?.();
    if (this.ctx.disposed || this.reviewNo !== no || this.review?.stage !== 'ai') return;
    const verdicts = parseVerdicts(text, words);
    if (!verdicts) return this.decide(this.byMajority(doubted), 'vote');
    for (const i of doubted) r.words[i].ai = verdicts.get(r.words[i].w) ?? null;
    if (this.ai.overrule) return this.stage('vote', () => this.endVote(doubted));
    // the AI decides; a word it skipped is decided by the doubts
    const majority = this.byMajority(doubted);
    const out = new Set(
      doubted.filter((i) => {
        const v = r.words[i].ai;
        return v ? !v.valid : majority.has(i);
      }),
    );
    this.decide(out, 'ai');
  }

  /** Overrule vote: who doesn't vote goes with the AI. */
  endVote(doubted: number[]) {
    const r = this.review;
    if (!r || r.stage !== 'vote') return;
    this.stageCancel?.();
    const out = new Set<number>();
    for (const i of doubted) {
      const w = r.words[i];
      const aiSays = w.ai ? !w.ai.valid : w.flags > 0;
      const against = r.voters.filter((p) => {
        const v = this.verdicts.get(p);
        return v ? v.includes(i) : aiSays;
      }).length;
      if (against > r.voters.length / 2) out.add(i);
    }
    // the players went against the AI and kept a word: a little triumph for the player
    if (doubted.some((i) => r.words[i].ai?.valid === false && !out.has(i)))
      this.ctx.unlock(r.pid, 'overruled');
    this.decide(out, 'vote');
  }

  /** Shows which doubted words stay, then the play counts or the player tries again. */
  decide(out: Set<number>, by: 'vote' | 'ai') {
    const r = this.review!;
    const no = this.reviewNo;
    r.words.forEach((w, i) => (w.ok = w.flags || w.ai ? !out.has(i) : null));
    r.accepted = out.size === 0;
    r.stage = 'result';
    r.endsAt = Date.now() + RESULT_MS;
    this.phase = 'result';
    this.broadcast();
    if (r.accepted && r.words.some((w) => w.flags)) this.ctx.unlock(r.pid, 'survivor');
    const outWords = [...out].map((i) => r.words[i].w);
    this.after(RESULT_MS, () => {
      if (this.reviewNo !== no) return;
      if (r.accepted) this.accept();
      else this.reject(outWords, by);
    });
  }

  accept() {
    const r = this.review!;
    const p = this.play!;
    const pid = r.pid;
    const { ctx } = this;
    this.g.apply(pid, p.placed, p.ids);
    this.addScore(pid, p.a.score);
    this.last = p.placed.map((t) => idx(t.x, t.y));
    const words = p.a.words.map((w) => w.w);
    this.addLog({
      pid,
      kind: 'play',
      words,
      score: p.a.score,
      ...(p.a.bingo ? { bingo: true } : {}),
      ...(this.rejected.length ? { rejected: this.rejected } : {}),
    });
    this.scoreless = 0;
    ctx.stat(pid, 'words', words.length);
    if (p.a.bingo) {
      ctx.stat(pid, 'bingos');
      ctx.unlock(pid, 'bingo');
    }
    if (p.a.score >= BIG_PLAY) ctx.unlock(pid, 'big');
    const ev = { e: 'played' as const, pid, score: p.a.score, bingo: p.a.bingo, words };
    ctx.hostEvent(ev);
    ctx.broadcastEvent(ev);
    ctx.moderate({
      kind: 'play',
      what: `${this.pname(pid)} legt ${words.map((w) => `„${w}“`).join(', ')} für ${p.a.score} Punkte${p.a.bingo ? ' und hat dabei alle sieben Steine gelegt' : ''}.`,
      weight: p.a.bingo || p.a.score >= 40 ? 0.7 : 0.2,
      stale: () => this.turn !== pid,
    });
    this.review = null;
    this.play = null;
    if (!this.g.rack(pid).length && !this.g.bag.length) return this.endGame();
    this.endTurn();
  }

  reject(words: string[], by: 'vote' | 'ai') {
    const r = this.review!;
    const pid = r.pid;
    this.rejected = [...this.rejected, ...words];
    this.ctx.stat(pid, 'rejected', words.length);
    const ev = { e: 'rejected' as const, pid, words, by };
    this.ctx.hostEvent(ev);
    this.ctx.broadcastEvent(ev);
    this.ctx.moderate({
      kind: 'rejected',
      what: `${by === 'ai' ? 'Die KI' : 'Die Mitspieler'} lassen ${words.map((w) => `„${w}“`).join(', ')} von ${this.pname(pid)} nicht gelten – nochmal versuchen.`,
      weight: 0.5,
      stale: () => this.turn !== pid || !!this.review,
    });
    this.review = null;
    this.play = null;
    this.phase = 'play';
    // the clock goes on where it stopped – it is not reset
    this.armTurn(Math.max(this.turnLeft, MIN_RETRY_MS));
    this.broadcast();
  }

  // ------------------------------------------------------------------ end

  endGame() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.turnCancel?.();
    this.stageCancel?.();
    this.review = null;
    const left = new Map(this.order.map((p) => [p, rackValue(this.g.rack(p))]));
    const out = this.g.bag.length ? null : this.order.find((p) => !this.g.rack(p).length);
    const pool = [...left.values()].reduce((a, b) => a + b, 0);
    this.final = this.order.map((pid) => {
      const bonus = pid === out ? pool : 0;
      const l = left.get(pid)!;
      this.addScore(pid, bonus - l);
      return { pid, left: l, bonus, score: this.scores.get(pid) ?? 0 };
    });
    this.ctx.hostEvent({ e: 'over' });
    this.broadcast();
    this.after(END_MS, () => this.ctx.finish(this.ranking()));
  }

  ranking() {
    return this.order.map((pid) => {
      const score = this.scores.get(pid) ?? 0;
      return { id: pid, score, label: this.ctx.t('schrabbeln.label', { n: score }) };
    });
  }

  // ------------------------------------------------------------------ views

  table(): Table {
    return {
      board: [...this.g.board],
      letters: this.g.letters,
      order: this.order,
      scores: Object.fromEntries(this.scores),
      racks: Object.fromEntries(this.order.map((p) => [p, this.g.rack(p).length])),
      turn: this.turn,
      turnEndsAt: this.turnEndsAt,
      turnLeft: this.turnLeft,
      round: Math.min(this.round, this.rounds || this.round),
      rounds: this.rounds,
      bag: this.g.bag.length,
      review: this.review
        ? { ...this.review, words: this.review.words.map((w) => ({ ...w })) }
        : null,
      last: this.last,
      log: this.log,
      ai: this.ai,
      final: this.final,
    };
  }

  broadcast() {
    const t = this.table();
    this.ctx.host({ screen: 'play', key: 'play', ...t });
    this.ctx.allPlayers((pid) => ({
      screen: 'play',
      key: 'play',
      ...t,
      me: pid,
      rack: [...this.g.rack(pid)],
      canSwap: this.g.canSwap(),
      voted: !!this.review?.done.includes(pid),
    }));
  }

  // --------------------------------------------------------------- messages

  onPlayer(pid: string, msg: SchrabbelnMsg) {
    if (!msg || typeof msg !== 'object') return;
    const err = (error: string) => this.ctx.playerEvent(pid, { e: 'error', error });
    if (msg.a === 'doubt' || msg.a === 'vote') return this.verdict(pid, msg);
    if (this.phase !== 'play' || this.review) return;
    if (pid !== this.turn) return err('not_your_turn');
    if (msg.a === 'draft') return this.draft(pid, msg.tiles);
    if (msg.a === 'pass') return this.pass(pid, false);
    if (msg.a === 'swap') {
      const n = this.g.swap(pid, msg.ids);
      if (!n) return err('swap');
      this.addLog({ pid, kind: 'swap', words: [], score: 0, swapped: n });
      this.scoreless++;
      this.ctx.hostEvent({ e: 'swap', pid, n });
      return this.endTurn();
    }
    if (msg.a === 'play') {
      const r = this.g.check(pid, msg.tiles);
      if (!r.ok) return err(r.error);
      return this.startReview(pid, r);
    }
  }

  verdict(pid: string, msg: Extract<SchrabbelnMsg, { a: 'doubt' | 'vote' }>) {
    const r = this.review;
    if (!r || r.stage !== (msg.a === 'doubt' ? 'doubt' : 'vote') || !r.voters.includes(pid)) return;
    if (this.verdicts.has(pid)) return;
    const raw = msg.a === 'doubt' ? msg.words : msg.invalid;
    const list = Array.isArray(raw)
      ? [...new Set(raw.map(Number))].filter((i) => Number.isInteger(i) && r.words[i])
      : [];
    this.verdicts.set(pid, list);
    r.done = [...r.done, pid];
    if (msg.a === 'doubt' && list.length) {
      this.ctx.hostEvent({ e: 'doubt', pid });
      this.ctx.stat(pid, 'doubts');
    }
    this.broadcast();
  }

  /** What the player on turn is laying out, for the TV (and the others). */
  draft(pid: string, raw: unknown) {
    if (!Array.isArray(raw)) return;
    const tiles = raw
      .slice(0, RACK)
      .map((t) => ({ x: Number(t?.x), y: Number(t?.y), l: String(t?.l ?? '').slice(0, 3) }))
      .filter(
        (t) =>
          Number.isInteger(t.x) &&
          Number.isInteger(t.y) &&
          inside(t.x, t.y) &&
          !this.g.board[idx(t.x, t.y)],
      );
    const ev = { e: 'draft' as const, pid, tiles };
    this.ctx.hostEvent(ev);
    for (const p of this.order) if (p !== pid) this.ctx.playerEvent(p, ev);
  }

  onLeave(pid: string) {
    // the player on turn is gone: their turn ends soon
    if (pid === this.turn && this.phase === 'play' && !this.review && this.turnCancel)
      this.armTurn(Math.min(Math.max(0, this.turnEndsAt - Date.now()), OFFLINE_MS));
  }

  override dispose() {
    super.dispose();
    this.turnCancel?.();
    this.stageCancel?.();
  }
}

const schrabbeln: GameDef<SchrabbelnSettings, SchrabbelnTypes> = {
  id: 'schrabbeln',
  bot: schrabbelnBot,
  order: 135,
  beta: true,
  demo: { rounds: '5', turnTime: 30, reviewTime: 5 },
  moderator: {
    talk: 0.3,
    about:
      'Schrabbeln: Ein Wortlegespiel mit Buchstabensteinen auf einem Brett, reihum. Es gibt kein Wörterbuch – die Mitspieler stimmen ab, ob ein Wort echt ist; wird es abgelehnt, muss der Spieler es nochmal versuchen.',
  },
  icon: '🔤',
  minPlayers: 2,
  maxPlayers: 6,
  minutes: 40,
  difficulty: 2,
  screen: 'own',
  achievements: [
    { id: 'bingo', icon: '🎰' },
    { id: 'big', icon: '💥' },
    { id: 'survivor', icon: '🛡️' },
    { id: 'overruled', icon: '🤖' },
  ],
  stats: ['words', 'bingos', 'rejected', 'doubts'],

  async settingsSchema({ config, i18n, moderator }) {
    const t = i18n.t;
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([config.lang], { type: 'language' });
    } catch {}
    const name = (c: string) => {
      const n = names?.of(c) || c;
      return n.charAt(0).toUpperCase() + n.slice(1);
    };
    return [
      {
        key: 'letters',
        type: 'select',
        default: LETTER_SETS[config.lang] ? config.lang : 'en',
        // picked by flag – the language's name is the tooltip
        iconOnly: true,
        options: LANGS.map((c) => ({
          value: c,
          label: name(c),
          icon: flagEmoji(LANG_FLAG[c]),
          desc: t('schrabbeln.settings.tiles', { n: setSize(c) }),
        })),
      },
      {
        key: 'rounds',
        type: 'select',
        default: '0',
        options: ['0', '5', '8', '12'].map((v) => ({
          value: v,
          label:
            v === '0'
              ? t('schrabbeln.settings.roundsAll')
              : t('schrabbeln.settings.roundsN', { n: v }),
        })),
      },
      { key: 'turnTime', type: 'number', min: 30, max: 300, step: 15, default: 60, unit: 's' },
      { key: 'reviewTime', type: 'number', min: 3, max: 30, step: 1, default: 5, unit: 's' },
      ...(moderator?.llm
        ? [
            { key: 'aiCheck', type: 'bool' as const, default: false },
            { key: 'aiOverrule', type: 'bool' as const, default: false },
          ]
        : [
            {
              key: 'aiInfo',
              type: 'info' as const,
              icon: '🤖',
              text: t('schrabbeln.settings.noAi'),
            },
          ]),
    ];
  },

  create(ctx, settings) {
    return new Schrabbeln(ctx, settings);
  },
};
export default schrabbeln;

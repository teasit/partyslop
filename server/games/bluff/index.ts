import { RoundGame } from '../base.ts';
import { Ballot } from '../../kit/ballot.ts';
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
import type { GameDef, HostMsg } from '../../types.ts';
import type { ContentReport } from '../../report.ts';
import type {
  BluffAudienceView,
  BluffHostView,
  BluffPlayerView,
  BluffSettings,
  BluffTypes,
} from '../../../shared/games/bluff.ts';
import { REVEAL_STEP } from '../../../shared/games/bluff.ts';

export interface BluffQuestion {
  q: string;
  /** the truth */
  a: string;
  /** other accepted spellings of the truth */
  alt: string[];
  info: string;
  key: string;
}

/** An answer to vote for: the truth or a (merged) lie. */
export interface BluffOption {
  id: number;
  text: string;
  truth: boolean;
  authors: string[];
}

type BluffMsg = BluffTypes['playerMsg'];
import { playerText, sameAnswer, norm } from '../../text.ts';
import { shuffle } from '../../util.ts';
import { bluffBot } from './bot.ts';

const BUILTIN_DIR = builtinDir('luegenbaron');
const INTRO_MS = 14_000;
const SCORES_MS = 7_000;
const MAX_LIE = 60;
export const POINTS = { truth: 3, fooled: 2 };

/**
 * File format: Frage | Wahrheit | weitere richtige Schreibweisen (mit Komma getrennt) | Info
 */
export function parseBluffFile(
  text: string,
  fallbackTitle = 'Fragen',
): LineFile<BluffQuestion> & { questions: BluffQuestion[] } {
  const r = parseLineFile(text, fallbackTitle, (parts): BluffQuestion | string => {
    const [q, a, alt = '', info = ''] = parts;
    if (!q || !a) return 'Frage oder Antwort fehlt';
    return {
      q,
      a,
      alt: alt
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      info,
      key: contentKey(q),
    };
  });
  return { ...r, questions: r.items };
}

export const loadBluffSets = (customDir: string | null, lang?: string) =>
  loadTextSets(builtinDir('luegenbaron', lang), customDir, parseBluffFile, {
    field: 'questions',
    tag: 'bluff',
  });

export const isTruth = (text: string, q: Pick<BluffQuestion, 'a' | 'alt'>) =>
  [q.a, ...q.alt].some((a) => sameAnswer(text, a, 0.85));

/**
 * Scores a round. options: [{ id, truth, authors: [pid] }], votes: Map pid -> option id.
 * Returns Map pid -> { points, foundTruth, fooled: [pid] }. Exported for tests.
 */
export function scoreBluff(
  options: Omit<BluffOption, 'text'>[],
  votes: Map<string, number>,
  mult = 1,
) {
  const res = new Map<string, { points: number; foundTruth: boolean; fooled: string[] }>();
  const get = (pid: string) => {
    if (!res.has(pid)) res.set(pid, { points: 0, foundTruth: false, fooled: [] });
    return res.get(pid)!;
  };
  const byId = new Map(options.map((o) => [o.id, o]));
  for (const [pid, oid] of votes) {
    const o = byId.get(oid);
    if (!o) continue;
    if (o.truth) {
      const r = get(pid);
      r.foundTruth = true;
      r.points += POINTS.truth * mult;
    } else {
      for (const a of o.authors) {
        if (a === pid) continue;
        const r = get(a);
        r.fooled.push(pid);
        r.points += POINTS.fooled * mult;
      }
    }
  }
  return res;
}

/**
 * "Lügenbaron": an obscure question with a surprising true answer. Everyone invents a
 * believable lie, then everyone has to find the truth among all answers. Points for finding
 * the truth and for every player who falls for your lie. The audience votes along.
 */
class Bluff extends RoundGame<BluffTypes, BluffSettings> {
  questions: Picked<BluffQuestion>[];
  rounds: number;
  round = 0;
  truthCount = new Map<string, number>();
  gullible = new Map<string, number>();
  q!: Picked<BluffQuestion>;
  /** pid → lie */
  lies = new Map<string, string>();
  /** pid → option id */
  ballot = new Ballot(() => this.ctx.participants());
  options: BluffOption[] = [];
  endsAt = 0;

  constructor(ctx: Bluff['ctx'], s: BluffSettings) {
    super(ctx, s);
    const sets = loadBluffSets(ctx.config.bluffDir).filter((x) => s.sets.includes(x.id));
    this.questions = pickFresh<BluffQuestion>(sets, s.rounds, ctx.content(), {
      field: 'questions',
    });
    if (!this.questions.length) throw gameError('bluff.errors.noQuestions');
    this.rounds = this.questions.length;
  }

  override start() {
    this.initScores();
    this.phase = 'intro';
    const info = { rounds: this.rounds, points: POINTS };
    this.ctx.host({ screen: 'intro', key: 'intro', endsAt: Date.now() + INTRO_MS, ...info });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', ...info }));
    this.ctx.audience({ screen: 'intro', key: 'intro', ...info });
    this.after(INTRO_MS, () => this.write());
  }

  get mult() {
    return this.s.doubleLast && this.round === this.rounds && this.rounds > 2 ? 2 : 1;
  }

  // ------------------------------------------------------------------ write

  write(): void {
    if (this.round >= this.rounds) return this.finish();
    this.q = this.questions[this.round++];
    this.phase = 'write';
    this.lies = new Map();
    this.ballot.open([]);
    this.endsAt = Date.now() + this.s.writeTime * 1000;
    this.broadcast();
    this.after(this.s.writeTime * 1000 + 300, () => this.vote());
    this.waitFor(
      (p) => this.lies.has(p),
      800,
      () => this.vote(),
    );
    const round = this.round;
    this.ctx.moderate({
      kind: 'question',
      what: 'Neue Frage: Alle erfinden jetzt eine glaubwürdige falsche Antwort. Kommentiere kurz die Frage – ohne die echte Antwort zu raten oder anzudeuten.',
      facts: { frage: this.q.q },
      hidden: [this.q.a],
      weight: 0.3,
      stale: () => this.round !== round || this.phase !== 'write',
    });
  }

  base() {
    return {
      round: this.round,
      rounds: this.rounds,
      q: this.q.q,
      mult: this.mult,
      endsAt: this.endsAt,
    };
  }

  hostView(): BluffHostView {
    const b = {
      ...this.base(),
      key: `${this.phase}${this.round}`,
      players: this.ctx.participants(),
    };
    if (this.phase === 'write') return { ...b, screen: 'write', done: [...this.lies.keys()] };
    return {
      ...b,
      screen: 'vote',
      options: this.options.map((o) => ({
        id: o.id,
        text: o.text,
        censored: this.ballot.censored.has(o.id),
      })),
      done: [...this.ballot.votes.keys()],
      audience: this.ballot.audience.size,
    };
  }

  playerView(pid: string): BluffPlayerView {
    const b = { ...this.base(), key: `${this.phase}${this.round}` };
    if (this.phase === 'write')
      return { ...b, screen: 'write', lie: this.lies.get(pid) ?? null, max: MAX_LIE };
    const mine = this.options.find((o) => o.authors.includes(pid));
    return {
      ...b,
      screen: 'vote',
      options: this.visibleOptions().map((o) => ({ id: o.id, text: o.text, mine: o === mine })),
      vote: this.ballot.votes.get(pid) ?? null,
    };
  }

  audienceView(pid: string | null = null): BluffAudienceView {
    const b = { ...this.base(), key: `${this.phase}${this.round}` };
    if (this.phase === 'write') return { ...b, screen: 'write' };
    return {
      ...b,
      screen: 'vote',
      options: this.visibleOptions().map((o) => ({ id: o.id, text: o.text })),
      vote: pid ? (this.ballot.audience.get(pid) ?? null) : null,
    };
  }

  visibleOptions() {
    return this.options.filter((o) => !this.ballot.censored.has(o.id));
  }

  broadcast() {
    this.ctx.host(this.hostView());
    this.ctx.allPlayers((pid) => this.playerView(pid));
    this.ctx.audience(this.audienceView());
  }

  onPlayer(pid: string, msg: BluffMsg) {
    if (msg.a === 'lie' && this.phase === 'write') return this.onLie(pid, msg);
    if (msg.a === 'vote' && this.phase === 'vote') return this.onVote(pid, msg);
    return undefined;
  }

  onLie(pid: string, msg: Extract<BluffMsg, { a: 'lie' }>) {
    if (this.lies.has(pid)) return;
    const text = playerText(msg.text, MAX_LIE, this.ctx.sfw);
    if (!text) return;
    if (isTruth(text, this.q)) {
      // you can't lie with the truth – but you know it, which deserves a badge
      this.ctx.unlock(pid, 'honest');
      this.ctx.playerEvent(pid, { e: 'truth' });
      return;
    }
    this.lies.set(pid, text);
    this.ctx.stat(pid, 'lies');
    this.ctx.hostEvent({ e: 'done', pid });
    this.ctx.player(pid, this.playerView(pid));
    this.ctx.host(this.hostView());
  }

  // ------------------------------------------------------------------- vote

  vote() {
    if (this.phase !== 'write') return;
    this.phase = 'vote';
    // identical lies are merged (both authors share the fooled players)
    const groups = new Map<string, { text: string; truth: boolean; authors: string[] }>();
    for (const [pid, text] of this.lies) {
      const k = norm(text);
      if (groups.has(k)) groups.get(k)!.authors.push(pid);
      else groups.set(k, { text, truth: false, authors: [pid] });
    }
    const opts = [{ text: this.q.a, truth: true, authors: [] as string[] }, ...groups.values()];
    this.options = shuffle(opts).map((o, i) => ({ ...o, id: i }));
    this.ballot.open(this.options);
    this.endsAt = Date.now() + this.s.voteTime * 1000;
    this.broadcast();
    this.after(this.s.voteTime * 1000 + 300, () => this.reveal());
    this.waitFor(
      (p) => this.ballot.votes.has(p),
      900,
      () => this.reveal(),
    );
  }

  onVote(pid: string, msg: Extract<BluffMsg, { a: 'vote' }>) {
    if (!this.ballot.cast(pid, msg.id)) return;
    this.ctx.hostEvent({ e: 'done', pid });
    this.ctx.player(pid, this.playerView(pid));
    this.ctx.host(this.hostView());
  }

  onAudience(pid: string, msg: BluffMsg) {
    if (msg.a !== 'vote' || this.phase !== 'vote' || !this.ballot.cast(pid, msg.id, true)) return;
    this.ctx.playerEvent(pid, { e: 'voted', id: msg.id });
    this.ctx.host(this.hostView());
  }

  override onHost(msg: HostMsg<BluffTypes>) {
    if (msg.a === 'next') return this.skip();
    // the host can censor an answer during the vote: it disappears, its votes are void
    if (msg.a === 'censor' && this.phase === 'vote' && !this.options[Number(msg.id)]?.truth) {
      if (this.ballot.censor(msg.id)) this.broadcast();
    }
    return undefined;
  }

  // ----------------------------------------------------------------- reveal

  reveal() {
    if (this.phase !== 'vote') return;
    this.phase = 'reveal';
    const { ctx } = this;
    const opts = this.visibleOptions();
    const res = scoreBluff(opts, this.ballot.votes, this.mult);
    const players = ctx.participants();
    for (const [pid, r] of res) {
      this.addScore(pid, r.points);
      if (r.fooled.length) ctx.stat(pid, 'fooled', r.fooled.length);
      const others = players.filter((p) => p !== pid && this.ballot.votes.has(p));
      if (others.length >= 2 && r.fooled.length === others.length) ctx.unlock(pid, 'pinocchio');
    }
    for (const [pid, id] of this.ballot.votes) {
      const o = opts.find((x) => x.id === id);
      if (o?.truth) {
        ctx.stat(pid, 'truths');
        this.truthCount.set(pid, (this.truthCount.get(pid) || 0) + 1);
      } else {
        const g = (this.gullible.get(pid) || 0) + 1;
        this.gullible.set(pid, g);
        if (g === 3) ctx.unlock(pid, 'gullible');
      }
    }
    // lies first (least convincing first), the truth last
    const order = [...opts].sort(
      (a, b) =>
        Number(a.truth) - Number(b.truth) ||
        this.ballot.votersOf(a.id).length - this.ballot.votersOf(b.id).length,
    );
    const reveal = order.map((o) => ({
      id: o.id,
      text: o.text,
      truth: o.truth,
      authors: o.authors,
      voters: this.ballot.votersOf(o.id),
      audience: this.ballot.audienceOf(o.id),
      points: o.truth ? POINTS.truth * this.mult : POINTS.fooled * this.mult,
    }));
    const deltas = Object.fromEntries([...res].map(([pid, r]) => [pid, r.points]));
    const view: BluffHostView = {
      screen: 'reveal',
      key: `reveal${this.round}`,
      round: this.round,
      rounds: this.rounds,
      q: this.q.q,
      info: this.q.info,
      truth: this.q.a,
      reveal,
      deltas,
      startedAt: Date.now(),
    };
    ctx.host(view);
    ctx.allPlayers((pid) => {
      const r = res.get(pid);
      const voted = this.ballot.votes.get(pid);
      const o = opts.find((x) => x.id === voted);
      return {
        screen: 'reveal',
        key: `reveal${this.round}`,
        truth: this.q.a,
        info: this.q.info,
        points: r?.points || 0,
        foundTruth: !!r?.foundTruth,
        fooled: r?.fooled || [],
        votedFor: o ? { text: o.text, authors: o.authors } : null,
        reveal,
      };
    });
    ctx.audience({
      screen: 'reveal',
      key: `reveal${this.round}`,
      truth: this.q.a,
      info: this.q.info,
      reveal,
    });
    this.after(4_000 + reveal.length * REVEAL_STEP, () => this.showScores(deltas));
    // commented on the scores screen – during the reveal it would give the truth away early
    this.modReveal = {
      frage: this.q.q,
      wahrheit: this.q.a,
      luegen: reveal
        .filter((o) => !o.truth)
        .map((o) => ({
          von: o.authors.map((p) => this.pname(p)),
          text: o.text,
          reingefallen: o.voters.map((p) => this.pname(p)),
        })),
      wahrheitErkannt: reveal.find((o) => o.truth)?.voters.map((p) => this.pname(p)) || [],
    };
  }

  modReveal: Record<string, unknown> | null = null;

  showScores(deltas: Record<string, number>) {
    this.sendStandings(`scores${this.round}`, this.round >= this.rounds, deltas);
    this.after(SCORES_MS, () => this.write());
    if (this.modReveal) {
      const round = this.round;
      this.ctx.moderate({
        kind: 'reveal',
        what: 'Die Auflösung ist durch. Greif das Highlight heraus – die Lüge, auf die die meisten reingefallen sind, wer die Wahrheit erkannt hat oder wer auf alles hereinfällt.',
        facts: this.modReveal,
        weight: 0.85,
        stale: () => this.round !== round || this.phase !== 'scores',
      });
      this.modReveal = null;
    }
  }

  finish() {
    if (this.rounds >= 3)
      for (const [pid, n] of this.truthCount)
        if (n === this.rounds) this.ctx.unlock(pid, 'detector');
    this.ctx.content().markUsed(this.questions.map((q) => q.key));
    this.finishRanked('baron');
  }

  // ---------------------------------------------------------------- plumbing

  report() {
    if (!this.q) return null;
    return {
      set: this.q.setTitle,
      custom: this.q.setCustom,
      lines: [
        ['Frage', this.q.q],
        ['Wahrheit', this.q.a],
        ['Info', this.q.info],
      ] as ContentReport['lines'],
    };
  }
}

const bluff: GameDef<BluffSettings, BluffTypes> = {
  id: 'bluff',
  bot: bluffBot,
  order: 50,
  public: true,
  demo: { rounds: 1, writeTime: 20, voteTime: 10, doubleLast: false },
  moderator: {
    talk: 0.5,
    about:
      'Lügenbaron: Zu einer kuriosen Frage erfinden alle eine falsche Antwort, dann muss man die echte unter den Lügen finden.',
  },
  contentDirs: (config) => [BUILTIN_DIR, config.bluffDir],
  countContent: (lang) => countEntries(loadBluffSets(null, lang), 'questions'),
  icon: '🤥',
  minPlayers: 2,
  maxPlayers: 12,
  minutes: 12,
  difficulty: 1,
  screen: 'own',
  party: { rounds: 3 },
  audience: true,
  achievements: [
    { id: 'pinocchio', icon: '🤥' },
    { id: 'detector', icon: '🔎' },
    { id: 'honest', icon: '😇' },
    { id: 'gullible', icon: '🐑' },
    { id: 'baron', icon: '🎩' },
  ],
  stats: ['fooled', 'truths', 'lies'],

  async settingsSchema({ config }) {
    const sets = loadBluffSets(config.bluffDir);
    return [
      { key: 'rounds', type: 'number', min: 1, max: 20, step: 1, default: 6 },
      { key: 'writeTime', type: 'number', min: 20, max: 180, step: 10, default: 60, unit: 's' },
      { key: 'voteTime', type: 'number', min: 10, max: 90, step: 5, default: 30, unit: 's' },
      { key: 'doubleLast', type: 'bool', default: true },
      setsField(sets, { field: 'questions' }),
    ];
  },

  create(ctx, settings) {
    return new Bluff(ctx, settings);
  },
};
export default bluff;

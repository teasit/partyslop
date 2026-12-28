import { RoundGame, rankScores } from '../base.ts';
import { countEntries, gameError, pickFresh, setsField, type Picked } from '../../content.ts';
import { playerText } from '../../text.ts';
import type { GameDef } from '../../types.ts';
import type { ContentReport } from '../../report.ts';
import type { RankingInput, Team } from '../../../shared/protocol.ts';
import {
  CLUE_MAX,
  HILLS,
  POINTS,
  type BuddelSettings,
  type BuddelTypes,
  type BuddelWord,
  type EndReason,
  type Field,
  type RoundResult,
  type TeamScore,
  type Turn,
  type Under,
} from '../../../shared/games/buddel.ts';
import { checkClue, drawMap } from './field.ts';
import { contentDirs, customDir, loadBuddelSets } from './words.ts';
import { buddelBot } from './bot.ts';

const INTRO_MS = 16_000;
const OVER_MS = 14_000;
/** a player whose phone is away this long no longer counts (a screen that sleeps comes back) */
const AWAY_MS = 25_000;

/**
 * "Buddelfunk": two crews of moles, 24 hills with a word each. A crew's navigator sees the
 * treasure map and radios one word and a number; the diggers point at hills and dig them up.
 * A stone or a treasure of the others ends the turn, the badger the round.
 */
class Buddel extends RoundGame<BuddelTypes, BuddelSettings> {
  deck: Picked<BuddelWord>[];
  /** keys of the words that were on a field */
  used = new Set<string>();
  crews: Team[];
  teamScore = new Map<number, number>();
  /** who has been away for longer than AWAY_MS */
  gone = new Set<string>();
  /** how often somebody was the navigator (least often goes next) */
  navigated = new Map<string, number>();
  round = 0;
  words: Picked<BuddelWord>[] = [];
  map: Under[] = [];
  open: boolean[] = [];
  navigators: Record<number, string> = {};
  /** index into crews: who starts the first round (chance) */
  first = Math.random() < 0.5 ? 0 : 1;
  /** index into crews: whose turn it is */
  at = 0;
  digs = 0;
  marks = new Map<string, number>();
  turns: Turn[] = [];
  points: Record<number, number> = {};
  result: RoundResult | null = null;
  endsAt = 0;

  constructor(ctx: Buddel['ctx'], s: BuddelSettings) {
    super(ctx, s);
    const sets = loadBuddelSets(customDir(ctx.config)).filter((x) => s.sets.includes(x.id));
    this.deck = pickFresh<BuddelWord>(sets, HILLS * s.rounds, ctx.content(), { field: 'words' });
    if (this.deck.length < HILLS) throw gameError('buddel.errors.noWords');
    this.crews = ctx.teams();
    if (this.crews.length !== 2 || this.crews.some((c) => c.members.length < 2))
      throw gameError('buddel.errors.teams');
  }

  override start() {
    for (const c of this.crews) this.teamScore.set(c.id, 0);
    this.phase = 'intro';
    const intro = {
      screen: 'intro' as const,
      key: 'intro',
      rounds: this.s.rounds,
      teams: this.teamInfo(),
    };
    this.ctx.host({ ...intro, endsAt: Date.now() + INTRO_MS });
    this.ctx.allPlayers((pid) => ({ ...intro, myTeam: this.ctx.teamOf(pid) }));
    this.after(INTRO_MS, () => this.nextRound());
  }

  teamInfo(): TeamScore[] {
    return this.crews.map(({ id, name, color, members }) => ({
      id,
      name,
      color,
      members,
      score: this.teamScore.get(id) || 0,
    }));
  }

  get crew(): Team {
    return this.crews[this.at];
  }

  /** The crew's members that still play. */
  crewOf(c: Team): string[] {
    return c.members.filter((p) => !this.gone.has(p));
  }

  /** Who leads the crew next: whoever did so least often – somebody whose phone is on, if possible. */
  pickNavigator(c: Team): string {
    const here = this.crewOf(c);
    const online = here.filter((p) => this.ctx.isOnline(p));
    const n = (p: string) => this.navigated.get(p) || 0;
    const pid = [...(online.length ? online : here)].sort((a, b) => n(a) - n(b))[0];
    this.navigated.set(pid, n(pid) + 1);
    return pid;
  }

  left(team: number): number {
    return this.map.filter((u, i) => u === team && !this.open[i]).length;
  }

  // ------------------------------------------------------------------ rounds

  nextRound() {
    if (this.round >= this.s.rounds || this.crews.some((c) => this.crewOf(c).length < 2))
      return this.finish();
    // the crews take turns at starting (it means one treasure more)
    this.at = (this.first + this.round) % 2;
    this.round++;
    // few words (a small set of one's own): the used ones come again
    if (this.deck.length < HILLS) this.deck.push(...this.words.slice(0, HILLS - this.deck.length));
    this.words = this.deck.splice(0, HILLS);
    for (const w of this.words) this.used.add(w.key);
    this.map = drawMap(this.crew.id, this.crews[1 - this.at].id);
    this.open = Array<boolean>(HILLS).fill(false);
    this.navigators = {};
    this.points = {};
    for (const c of this.crews) {
      this.navigators[c.id] = this.pickNavigator(c);
      this.points[c.id] = 0;
    }
    this.turns = [];
    this.result = null;
    this.startTurn();
    const { round } = this;
    this.ctx.moderate({
      kind: 'round',
      what: `Runde ${round} beginnt: Die Lotsen lesen die Schatzkarte. Ganz kurz anfeuern oder sticheln.`,
      facts: {
        lotsen: this.crews.map((c) => ({
          team: c.name,
          lotse: this.pname(this.navigators[c.id]),
        })),
      },
      weight: 0.4,
      stale: () => this.round !== round || this.phase !== 'clue',
    });
  }

  startTurn() {
    this.phase = 'clue';
    this.marks.clear();
    this.digs = 0;
    this.turns.push({ team: this.crew.id, clue: null, dug: [] });
    this.deadline(this.s.clueTime, () => this.pass());
    this.broadcast();
  }

  /** The time of this phase; answers sent in time but still on their way count (ctx.grace). */
  deadline(seconds: number, then: () => void) {
    this.endsAt = Date.now() + seconds * 1000;
    this.after(seconds * 1000 + this.ctx.grace(), then);
  }

  get turn(): Turn {
    return this.turns[this.turns.length - 1];
  }

  /** The turn is over: the other crew goes on. */
  pass() {
    if (this.phase !== 'clue' && this.phase !== 'dig') return;
    this.ctx.hostEvent({ e: 'pass' });
    this.at = 1 - this.at;
    this.startTurn();
  }

  clue(pid: string, word: unknown, n: unknown) {
    const team = this.crew.id;
    const open = this.words.filter((_, i) => !this.open[i]).map((w) => w.word);
    const r = checkClue(word, n, open, this.left(team));
    if (!r.ok) return this.ctx.playerEvent(pid, { e: 'error', error: r.error });
    this.turn.clue = { word: playerText(r.word, CLUE_MAX, this.ctx.sfw), n: r.n };
    // one more than announced: to make up for a hill missed in an earlier turn
    this.digs = r.n + 1;
    this.phase = 'dig';
    this.ctx.stat(pid, 'clues');
    this.ctx.hostEvent({ e: 'clue' });
    this.deadline(this.s.digTime, () => this.pass());
    this.broadcast();
  }

  dig(pid: string, i: number) {
    const team = this.crew.id;
    const under = this.map[i];
    this.open[i] = true;
    this.digs--;
    for (const [p, m] of this.marks) if (m === i) this.marks.delete(p);
    this.turn.dug.push({ word: this.words[i].word, under });
    const own = under === team;
    this.ctx.hostEvent({
      e: 'dig',
      i,
      pid,
      what: own ? 'own' : typeof under === 'number' ? 'other' : under,
    });
    this.ctx.playerEvent(this.crew.members, { e: 'dig', good: own });
    if (typeof under === 'number') this.score(under, POINTS.treasure);
    if (own) this.ctx.stat(pid, 'treasures');
    if (under === 'badger') {
      this.ctx.unlock(pid, 'badger');
      this.score(team, POINTS.badger);
      return this.endRound('badger', team);
    }
    if (typeof under === 'number' && !this.left(under)) {
      this.score(under, POINTS.clear);
      return this.endRound('clear', under);
    }
    if (own) {
      const hits = this.turn.dug.length;
      if (hits === 4) this.ctx.unlock(this.navigators[team], 'clear_channel');
      if (this.digs > 0) return this.broadcast();
    }
    return this.pass();
  }

  score(team: number, n: number) {
    this.points[team] += n;
    this.teamScore.set(team, (this.teamScore.get(team) || 0) + n);
  }

  endRound(reason: EndReason, team: number) {
    this.phase = 'over';
    this.marks.clear();
    this.result = { reason, team, points: this.points };
    if (reason === 'clear') {
      // nothing but treasures of their own, the whole round
      const turns = this.turns.filter((x) => x.team === team);
      if (turns.every((x) => x.dug.every((d) => d.under === team)))
        for (const p of this.crewOf(this.crews.find((c) => c.id === team)!))
          this.ctx.unlock(p, 'fine_nose');
    }
    this.endsAt = Date.now() + OVER_MS;
    this.after(OVER_MS, () => this.nextRound());
    this.broadcast();
    if (reason === 'left') return;
    const { round } = this;
    const name = this.crews.find((c) => c.id === team)!.name;
    const last = this.turn;
    this.ctx.moderate({
      kind: 'summary',
      what:
        reason === 'badger'
          ? `Team ${name} hat den Dachs geweckt – die Runde ist sofort vorbei. Kommentiere das kurz.`
          : `Team ${name} hat alle Schätze gefunden. Kommentiere die Runde kurz.`,
      facts: {
        letzterHinweis: last.clue,
        ausgegraben: last.dug.map((d) => d.word),
        lotse: this.pname(this.navigators[last.team]),
        stand: this.teamInfo().map((x) => ({ team: x.name, punkte: x.score })),
      },
      weight: 0.85,
      stale: () => this.round !== round || this.phase !== 'over',
    });
  }

  // ------------------------------------------------------------------ views

  /** What everybody may see: the map only hill by hill as it is dug up, all of it at the end. */
  field(): Field {
    const over = this.phase === 'over';
    return {
      key: `r${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      phase: this.phase as Field['phase'],
      team: this.crew.id,
      navigators: this.navigators,
      teams: this.teamInfo(),
      left: Object.fromEntries(this.crews.map((c) => [c.id, this.left(c.id)])),
      hills: this.words.map((w, i) => ({
        word: w.word,
        under: over || this.open[i] ? this.map[i] : null,
      })),
      marks: Object.fromEntries(this.marks),
      turns: this.turns,
      digs: this.digs,
      endsAt: this.endsAt,
      result: this.result,
    };
  }

  broadcast() {
    const f = this.field();
    this.ctx.host({ screen: 'field', ...f });
    this.ctx.allPlayers((pid) => ({
      screen: 'field',
      ...f,
      myTeam: this.ctx.teamOf(pid),
      map: Object.values(this.navigators).includes(pid) ? this.map : null,
    }));
  }

  // ------------------------------------------------------------------ messages

  onPlayer(pid: string, msg: BuddelTypes['playerMsg']) {
    if (this.phase !== 'clue' && this.phase !== 'dig') return;
    if (this.ctx.teamOf(pid) !== this.crew.id || this.ctx.actedAt(pid) > this.endsAt) return;
    const navigator = this.navigators[this.crew.id] === pid;
    if (this.phase === 'clue') {
      if (msg.a === 'clue' && navigator) this.clue(pid, msg.word, msg.n);
      return;
    }
    // the navigator has said enough
    if (navigator) return;
    if (msg.a === 'pass') {
      // at least one hill per clue
      if (this.turn.dug.length) this.pass();
      return;
    }
    if (msg.a !== 'mark' && msg.a !== 'dig') return;
    if (msg.a === 'mark' && msg.i === null) {
      if (this.marks.delete(pid)) this.broadcast();
      return;
    }
    const i = msg.i;
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= HILLS || this.open[i])
      return;
    if (msg.a === 'mark') {
      if (this.marks.get(pid) === i) return;
      this.marks.set(pid, i);
      this.broadcast();
      // only the hill one points at: two diggers at once can't dig up a second one by accident
    } else if (this.marks.get(pid) === i) this.dig(pid, i);
  }

  onLeave(pid: string) {
    this.ctx.timer(AWAY_MS, () => {
      if (!this.ctx.isOnline(pid)) this.lost(pid);
    });
  }

  /** Somebody stays away: another navigator, or the end of the round if the crew is too small. */
  lost(pid: string) {
    this.gone.add(pid);
    if (this.phase !== 'clue' && this.phase !== 'dig') return;
    const c = this.crews.find((x) => x.members.includes(pid));
    if (!c) return;
    this.marks.delete(pid);
    // a navigator and a digger are the least a crew needs
    if (this.crewOf(c).length < 2) return this.endRound('left', c.id);
    if (this.navigators[c.id] === pid) this.navigators[c.id] = this.pickNavigator(c);
    this.broadcast();
  }

  override onReconnect(pid: string) {
    this.gone.delete(pid);
  }

  report() {
    if (!this.words.length) return null;
    return {
      set: [...new Set(this.words.map((w) => w.setTitle))].join(', '),
      custom: this.words.some((w) => w.setCustom),
      lines: [['Wörter', this.words.map((w) => w.word).join(', ')]] as ContentReport['lines'],
    };
  }

  finish() {
    this.phase = 'done';
    const { ctx } = this;
    const teams = this.teamInfo();
    const best = rankScores(teams.map((x) => ({ pid: x.id, score: x.score }))).filter(
      (r) => r.rank === 1,
    );
    if (best.length === 1)
      for (const pid of teams.find((x) => x.id === best[0].pid)!.members)
        ctx.unlock(pid, 'team_win');
    ctx.content().markUsed([...this.used]);
    ctx.save();
    const ranking: RankingInput[] = teams.flatMap((x) =>
      x.members.map((pid) => ({ id: pid, score: x.score, label: `${x.name}: ${x.score}` })),
    );
    ctx.finish(ranking, { teams: teams.map((x) => ({ id: x.id, score: x.score })) });
  }
}

const buddel: GameDef<BuddelSettings, BuddelTypes> = {
  id: 'buddel',
  bot: buddelBot,
  order: 85,
  beta: true,
  demo: { rounds: 1, clueTime: 30, digTime: 30 },
  moderator: {
    talk: 0.35,
    about:
      'Buddelfunk: Zwei Maulwurf-Teams suchen Schätze unter Hügeln mit Wörtern. Der Lotse kennt die Schatzkarte und funkt nur ein Wort und eine Zahl; wer den Dachs weckt, beendet die Runde.',
  },
  contentDirs,
  countContent: (lang) => countEntries(loadBuddelSets(null, lang), 'words'),
  icon: '⛏️',
  minPlayers: 4,
  maxPlayers: 16,
  minutes: 15,
  difficulty: 2,
  screen: 'own',
  party: { rounds: 1 },
  teams: { min: 2, max: 2, minPerTeam: 2 },
  achievements: [
    { id: 'clear_channel', icon: '📻' },
    { id: 'fine_nose', icon: '👃' },
    { id: 'badger', icon: '🦡' },
    { id: 'team_win', icon: '🏆' },
  ],
  stats: ['clues', 'treasures'],

  async settingsSchema({ config }) {
    return [
      { key: 'rounds', type: 'number', min: 1, max: 6, step: 1, default: 2 },
      { key: 'clueTime', type: 'number', min: 30, max: 240, step: 15, default: 90, unit: 's' },
      { key: 'digTime', type: 'number', min: 30, max: 240, step: 15, default: 90, unit: 's' },
      setsField(loadBuddelSets(customDir(config)), { field: 'words' }),
    ];
  },

  create(ctx, settings) {
    return new Buddel(ctx, settings);
  },
};
export default buddel;

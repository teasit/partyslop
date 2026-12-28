import { RoundGame } from '../base.ts';
import type { GameDef } from '../../types.ts';
import {
  PALETTES,
  STAGES,
  type Ask,
  type ColorId,
  type Key,
  type Row,
  type Sign,
  type StroopPlayerView,
  type StroopSettings,
  type StroopTypes,
} from '../../../shared/games/stroop.ts';
import { answerOf, drawAsks, drawKeys, drawSign, fellFor, limitOf, pointsOf } from './signs.ts';
import { stroopBot } from './bot.ts';

const INTRO_MS = 14_000;
const STAGE_MS = 9_000;
/** "get ready" before a sign: at least this long, and up to READY_MORE_MS more – nobody can count along */
const READY_MS = 1_300;
const READY_MORE_MS = 900;
const REVEAL_MS = 2_600;
const SCORES_MS = 7_000;
/** the achievement for a quick right answer once the signs try to confuse (stage 2 on) */
const LIGHTNING_MS = 900;
const TRAPS = 3;

/**
 * "Blaumacher": a sign shows the name of a colour in another colour, later on a third one, and
 * everybody taps the colour that is asked for – the quicker, the more points (the Stroop effect).
 */
class Stroop extends RoundGame<StroopTypes, StroopSettings> {
  colors: readonly ColorId[] = PALETTES[this.s.colors];
  stage = 0;
  /** the sign's number in this stage, from 1 */
  n = 0;
  /** … and in the whole game */
  no = 0;
  asks: Ask[] = [];
  sign: Sign | null = null;
  keys: Key[] = [];
  startedAt = 0;
  endsAt = 0;
  picks = new Map<string, { color: ColorId; ms: number }>();
  /** the points of this sign, once it is over */
  won = new Map<string, number>();
  fastest: string | null = null;
  /** pid → right answers in a row */
  streak = new Map<string, number>();
  /** pid → points and right answers of this stage */
  stagePoints: Record<string, number> = {};
  stageRight = new Map<string, number>();
  /** pid → how often they tapped another colour of the sign */
  traps = new Map<string, number>();
  /** achievement → who earned it in this game */
  earned = new Map<string, Set<string>>();
  /** … and still has to be told: after the stage, as the message would cover the next question */
  news: [pid: string, id: string][] = [];

  override start() {
    this.initScores();
    this.phase = 'intro';
    const intro = { screen: 'intro' as const, key: 'intro', signs: this.s.signs };
    this.ctx.host({ ...intro, endsAt: Date.now() + INTRO_MS });
    this.ctx.allPlayers(() => intro);
    this.after(INTRO_MS, () => this.nextStage());
  }

  nextStage() {
    this.stage++;
    this.phase = 'stage';
    this.n = 0;
    this.sign = null;
    this.asks = drawAsks(this.stage, this.s.signs);
    this.stagePoints = {};
    this.stageRight.clear();
    const view = {
      screen: 'stage' as const,
      key: `st${this.stage}`,
      stage: this.stage,
      ask: 'ink' as const,
      example: drawSign(this.stage, this.colors),
      keys: drawKeys(this.stage, this.colors),
      endsAt: Date.now() + STAGE_MS,
    };
    // the example shows a trap, not a sign whose word happens to be right
    while (view.example.word === view.example.ink) view.example = drawSign(this.stage, this.colors);
    this.ctx.host(view);
    this.ctx.allPlayers(() => view);
    this.after(STAGE_MS, () => this.ready());
  }

  // --------------------------------------------------------------------- signs

  /** The question alone – the sign comes a moment later, for everybody at once. */
  ready() {
    this.phase = 'ready';
    this.n++;
    this.no++;
    this.picks.clear();
    this.won.clear();
    this.fastest = null;
    const view = {
      screen: 'ready' as const,
      ...this.head('r'),
      buttons: this.colors.length,
    };
    this.ctx.host(view);
    this.ctx.allPlayers(() => view);
    this.after(READY_MS + Math.random() * READY_MORE_MS, () => this.show());
  }

  show() {
    this.phase = 'show';
    this.sign = drawSign(this.stage, this.colors, this.sign);
    this.keys = drawKeys(this.stage, this.colors);
    const limit = limitOf(this.s.answerTime, this.n - 1, this.s.signs);
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + limit;
    this.broadcast();
    // answers on their way count when they were given in time
    this.after(limit + this.ctx.grace(), () => this.reveal());
    this.waitFor(
      (p) => this.picks.has(p),
      350,
      () => this.reveal(),
    );
  }

  get ask(): Ask {
    return this.asks[this.n - 1];
  }

  head(prefix: string) {
    return {
      key: `${prefix}${this.no}`,
      stage: this.stage,
      n: this.n,
      total: this.s.signs,
      ask: this.ask,
      rows: this.rows(),
    };
  }

  rows(): Row[] {
    const over = this.phase === 'reveal';
    const answer = this.sign && answerOf(this.sign, this.ask);
    return this.ctx.participants().map((pid) => {
      const p = this.picks.get(pid);
      return {
        pid,
        score: this.scores.get(pid) || 0,
        done: !!p,
        right: over && p ? p.color === answer : null,
        ms: over && p ? p.ms : null,
        points: this.won.get(pid) || 0,
      };
    });
  }

  view() {
    return {
      screen: 'sign' as const,
      ...this.head('s'),
      sign: this.sign!,
      keys: this.keys,
      endsAt: this.endsAt,
      answer: this.phase === 'reveal' ? answerOf(this.sign!, this.ask) : null,
      fastest: this.fastest,
    };
  }

  playerView(pid: string, view = this.view()): StroopPlayerView {
    return {
      ...view,
      no: this.no,
      mine: this.picks.get(pid)?.color ?? null,
      streak: this.streak.get(pid) || 0,
    };
  }

  broadcast() {
    const view = this.view();
    this.ctx.host(view);
    this.ctx.allPlayers((pid) => this.playerView(pid, view));
  }

  onPlayer(pid: string, msg: StroopTypes['playerMsg']) {
    // `no`: a tap that was meant for the sign before doesn't count for this one
    if (msg.a !== 'pick' || this.phase !== 'show' || msg.no !== this.no) return;
    if (this.picks.has(pid) || !this.colors.includes(msg.color)) return;
    if (this.ctx.actedAt(pid) > this.endsAt) return;
    this.picks.set(pid, { color: msg.color, ms: this.ctx.elapsed(pid, this.startedAt) });
    this.ctx.player(pid, this.playerView(pid));
    this.ctx.host(this.view());
    this.ctx.hostEvent({ e: 'picked', pid });
  }

  reveal() {
    if (this.phase !== 'show') return;
    this.phase = 'reveal';
    const { ctx, sign, ask } = this;
    const answer = answerOf(sign!, ask);
    const limit = this.endsAt - this.startedAt;
    let best = Infinity;
    for (const pid of ctx.participants()) {
      const p = this.picks.get(pid);
      if (p?.color !== answer) {
        this.streak.set(pid, 0);
        if (p && fellFor(sign!, ask, p.color)) {
          const n = (this.traps.get(pid) || 0) + 1;
          this.traps.set(pid, n);
          if (n === TRAPS) this.earn(pid, 'trapped');
        }
        continue;
      }
      const streak = (this.streak.get(pid) || 0) + 1;
      this.streak.set(pid, streak);
      const points = pointsOf(p.ms, limit, streak);
      this.won.set(pid, points);
      this.addScore(pid, points);
      this.stagePoints[pid] = (this.stagePoints[pid] || 0) + points;
      this.stageRight.set(pid, (this.stageRight.get(pid) || 0) + 1);
      ctx.stat(pid, 'right');
      if (this.stage > 1 && p.ms < LIGHTNING_MS) this.earn(pid, 'lightning');
      if (p.ms < best) {
        best = p.ms;
        this.fastest = pid;
      }
    }
    if (this.fastest) ctx.stat(this.fastest, 'fastest');
    this.broadcast();
    this.comment();
    this.after(REVEAL_MS, () => (this.n < this.s.signs ? this.ready() : this.endStage()));
  }

  /** Nobody got it although several tried: worth a word of the moderator. */
  comment() {
    if (this.picks.size < 2 || this.fastest) return;
    const { no } = this;
    this.ctx.moderate({
      kind: 'sign',
      what: 'Ein Farbschild hat alle hereingelegt: Niemand hat die richtige Farbe gedrückt. Spotte ganz kurz.',
      weight: 0.5,
      stale: () => this.no !== no,
    });
  }

  /** An achievement, once per game, shown with the standings. */
  earn(pid: string, id: string) {
    const who = this.earned.get(id) ?? new Set();
    if (who.has(pid)) return;
    this.earned.set(id, who.add(pid));
    this.news.push([pid, id]);
  }

  endStage() {
    for (const [pid, right] of this.stageRight)
      if (right === this.s.signs) this.earn(pid, 'flawless');
    const last = this.stage >= STAGES;
    this.sendStandings(`z${this.stage}`, last, this.stagePoints);
    for (const [pid, id] of this.news.splice(0)) this.ctx.unlock(pid, id);
    this.modStandings(this.stage, STAGES, this.stagePoints);
    this.after(SCORES_MS, () => (last ? this.finishRanked('champion') : this.nextStage()));
  }
}

const stroop: GameDef<StroopSettings, StroopTypes> = {
  id: 'stroop',
  bot: stroopBot,
  order: 205,
  beta: true,
  demo: { signs: 4 },
  moderator: {
    talk: 0.4,
    about:
      'Blaumacher: Auf einem Schild steht der Name einer Farbe in einer anderen Farbe (Stroop-Effekt). Alle drücken so schnell wie möglich die gefragte Farbe: Schrift, Wort oder Hintergrund.',
  },
  icon: '🎨',
  minPlayers: 1,
  maxPlayers: 16,
  minutes: 4,
  difficulty: 1,
  screen: 'own',
  achievements: [
    { id: 'flawless', icon: '🎯' },
    { id: 'lightning', icon: '⚡' },
    { id: 'trapped', icon: '🪤' },
    { id: 'champion', icon: '🏆' },
  ],
  stats: ['right', 'fastest'],

  settingsSchema({ i18n: { t } }) {
    return [
      { key: 'signs', type: 'number', min: 4, max: 16, step: 1, default: 8 },
      { key: 'answerTime', type: 'number', min: 2, max: 8, step: 1, default: 4, unit: 's' },
      {
        key: 'colors',
        type: 'select',
        options: (['four', 'six', 'clear'] as const).map((v) => ({
          value: v,
          label: t(`stroop.palettes.${v}`),
          desc: t(`stroop.palettes.${v}Desc`),
        })),
        default: 'four',
      },
    ];
  },

  create(ctx, settings) {
    return new Stroop(ctx, settings);
  },
};
export default stroop;

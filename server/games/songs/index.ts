import { matches } from './match.ts';
import { RoundGame } from '../base.ts';
import { countEntries, builtinDir, gameError, freshFirst, loadTextSets } from '../../content.ts';
import { parseSongFile, type MusicLibrary, type Song } from '../../music.ts';
import type { GameDef, HostMsg } from '../../types.ts';
import type { ContentReport } from '../../report.ts';
import type { SchemaField, SettingOption, Team } from '../../../shared/protocol.ts';
import type {
  Named,
  SongCard,
  SongCue,
  SongHostView,
  SongPlayerView,
  SongResult,
  SongSettings,
  SongSource,
  SongTurn,
  SongTypes,
} from '../../../shared/games/songs.ts';
import { songsBot } from './bot.ts';

type DeckSong = Song & { listTitle: string; listIcon: string; listCustom: boolean };

/** A player's state during the game – in team mode a team's: they share timeline, coins and points. */
interface SongPlayer {
  /** null: a single player */
  team: Team | null;
  timeline: SongCard[];
  tokens: number;
  points: number;
  /** correct placements in a row */
  streak: number;
  answer: { slot?: number; year?: number; at: number; bought?: boolean } | null;
  named: Named | null;
  /** who typed it */
  namedBy: string | null;
  decade: number | null;
  bought: boolean;
  /** team mode, another team's song: the gap the coin is on */
  steal: number | null;
  /** team mode: no more time needed */
  passed: boolean;
  result?: SongResult | null;
}

const INTRO_MS = 14_000;
const REVEAL_MS = 9_000;
/**
 * The countdown starts when the TV says the clip plays – at the latest after this long (autoplay
 * blocked, YouTube ad, a slow line, no host screen …).
 */
export const CUE_MAX_MS = 10_000;
const MAX_TOKENS = 5;
const START_TOKENS = 2;
const BUY_COST = 3;
const DECADE_COST = 1;
const SKIP_COST = 1;
const STEAL_COST = 1;
/** Team mode: after the team at turn has answered, the others have this long to name or steal. */
const CLOSING_MS = 12_000;

/** Is `year` correct between the neighbours of `slot` in a sorted timeline? */
export function slotCorrect(timeline: { year: number }[], slot: number, year: number): boolean {
  const before = timeline[slot - 1];
  const after = timeline[slot];
  return (!before || before.year <= year) && (!after || year <= after.year);
}

export function yearPoints(diff: number): number {
  if (diff === 0) return 5;
  if (diff <= 1) return 3;
  if (diff <= 3) return 2;
  if (diff <= 5) return 1;
  return 0;
}

const sameSource = (a: SongSource, b: SongSource) =>
  a.type === 'file'
    ? b.type === 'file' && a.url === b.url
    : b.type === 'youtube' && a.videoId === b.videoId;

const card = (s: SongCard): SongCard => ({
  key: s.key,
  artist: s.artist,
  title: s.title,
  year: s.year,
});

class SongQuiz extends RoundGame<SongTypes, SongSettings> {
  music: MusicLibrary;
  deck: DeckSong[];
  round = 0;
  /** keys of the songs played */
  played: string[] = [];
  /** by player id, in team mode by team key (`unitId`) */
  players = new Map<string, SongPlayer>();
  /** the teams, empty: everybody plays for themselves */
  teams: Team[];
  /** team mode: the key of the team whose song it is */
  turn: string | null = null;
  /** team mode: the team at turn has answered (CLOSING_MS runs) */
  closing = false;
  /** team mode: who bet on which gap, first come first served */
  steals: { id: string; slot: number }[] = [];
  song!: DeckSong;
  source: SongSource | null = null;
  startAt: number | null = null;
  /** the song of the next round, drawn early so the TV can load it during the intro / reveal */
  next: { song: DeckSong; source: SongSource | null; startAt: number | null } | null = null;
  /** listen: the TV is starting the clip, the countdown has not begun */
  cueing = false;
  introEndsAt = 0;
  startedAt = 0;
  endsAt = 0;

  constructor(ctx: SongQuiz['ctx'], s: SongSettings, music: MusicLibrary) {
    super(ctx, s);
    this.music = music;
    this.teams = ctx.teams();
    const lists = music.loadLists().filter((l) => s.sets.includes(l.id));
    const seen = new Set<string>();
    // downloaded songs first: streaming depends on the TV's line and on YouTube (ads without Premium)
    const files: DeckSong[] = [];
    const streams: DeckSong[] = [];
    for (const l of lists) {
      for (const song of l.songs) {
        const source = seen.has(song.key) ? null : music.playable(song);
        if (!source) continue;
        seen.add(song.key);
        (source.type === 'file' ? files : streams).push({
          ...song,
          listTitle: l.title,
          listIcon: l.icon,
          listCustom: l.custom,
        });
      }
    }
    const players = this.teams.length || ctx.participants().length;
    const needed = s.mode === 'timeline' ? players + 3 : 3;
    if (files.length + streams.length < needed) {
      // kick off downloads for the selected lists so the next attempt works
      const missing = lists.flatMap((l) => l.songs);
      if (music.version) music.ensure(missing);
      throw gameError(
        music.version && music.info().queued
          ? 'songs.errors.downloading'
          : 'songs.errors.notEnough',
        'not enough songs',
      );
    }
    // within both, songs this VIP has not heard yet first
    this.deck = [...freshFirst(files, ctx.content()), ...freshFirst(streams, ctx.content())];
  }

  draw(): DeckSong | null {
    // starting cards and round songs come from the same deck
    return this.deck.shift() || null;
  }

  /** Who a phone plays for: the player, or their team. */
  unitId(pid: string): string {
    return this.teams.length ? `team${this.ctx.teamOf(pid)}` : pid;
  }

  /** The people behind an entry of `players`. */
  members(id: string): string[] {
    return this.players.get(id)?.team?.members ?? [id];
  }

  online(id: string): boolean {
    return this.members(id).some((pid) => this.ctx.isOnline(pid));
  }

  unitName(id: string): string {
    return this.players.get(id)?.team?.name ?? this.pname(id);
  }

  addPlayer(id: string, team: Team | null = null) {
    const st: SongPlayer = {
      team,
      timeline: [],
      tokens: START_TOKENS,
      points: 0,
      streak: 0,
      answer: null,
      named: null,
      namedBy: null,
      decade: null,
      bought: false,
      steal: null,
      passed: false,
    };
    if (this.s.mode === 'timeline') {
      const c = this.draw();
      if (c) st.timeline.push(card(c));
    }
    this.players.set(id, st);
  }

  override start() {
    if (this.teams.length) for (const tm of this.teams) this.addPlayer(`team${tm.id}`, tm);
    else for (const pid of this.ctx.participants()) this.addPlayer(pid);
    this.phase = 'intro';
    this.introEndsAt = Date.now() + INTRO_MS;
    this.queueNext();
    this.pushViews();
    this.after(INTRO_MS, () => this.nextRound());
  }

  /** The most songs of a game – with teams a round is one song for each of them. */
  maxSongs(): number {
    return this.s.rounds * (this.teams.length || 1);
  }

  rounds(): number {
    return Math.min(this.maxSongs(), this.round + this.deck.length + (this.next ? 1 : 0));
  }

  /** Is the game over after this round? */
  over(): boolean {
    return this.round >= this.maxSongs() || this.winners().length > 0;
  }

  /**
   * Draws the next round's song now (late joiners' starting cards can't take it any more): the
   * host view of the intro / reveal names it, so the TV loads it in the background.
   */
  queueNext() {
    this.next = null;
    if (this.over()) return;
    this.prepareNext();
  }

  prepareNext() {
    const song = this.draw();
    if (!song) return;
    const source = this.music.playable(song);
    this.next = { song, source, startAt: this.startOffset(song, source) };
  }

  cue(): SongCue | null {
    const n = this.next;
    return n?.source ? { source: n.source, startAt: n.startAt } : null;
  }

  /** The team after the current one; teams without anybody online are skipped. */
  nextTurn(): string | null {
    if (!this.teams.length) return null;
    const ids = [...this.players.keys()];
    const from = this.turn === null ? 0 : ids.indexOf(this.turn) + 1;
    const order = ids.map((_, i) => ids[(from + i) % ids.length]);
    return order.find((id) => this.online(id)) ?? order[0];
  }

  /** The keys of those who have enough cards. */
  winners(): string[] {
    if (this.s.mode !== 'timeline') return [];
    return [...this.players]
      .filter(([, st]) => st.timeline.length >= this.s.target)
      .map(([pid]) => pid);
  }

  nextRound(turn = this.nextTurn()): void {
    const next = this.next;
    if (this.over() || !next) return this.finish();
    this.next = null;
    this.turn = turn;
    this.closing = false;
    this.steals = [];
    this.song = next.song;
    this.round++;
    this.played.push(this.song.key);
    // the source again: a download may have finished since
    this.source = this.music.playable(this.song);
    this.startAt =
      next.source && this.source && sameSource(next.source, this.source)
        ? next.startAt
        : this.startOffset(this.song, this.source);
    this.phase = 'listen';
    for (const st of this.players.values())
      Object.assign(st, {
        answer: null,
        named: null,
        namedBy: null,
        decade: null,
        bought: false,
        steal: null,
        passed: false,
        result: null,
      } satisfies Partial<SongPlayer>);
    // the TV starts the clip; the phones stay on the last screen until it plays
    this.cueing = true;
    this.ctx.host(this.hostView());
    if (!this.source) return this.startClock();
    this.after(CUE_MAX_MS, () => this.startClock());
  }

  /** The clip plays on the TV (or we waited long enough): the countdown starts. */
  startClock() {
    if (this.phase !== 'listen' || !this.cueing) return;
    this.cueing = false;
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + this.s.clipTime * 1000;
    this.pushViews();
    this.after(this.s.clipTime * 1000 + 300, () => this.reveal());
  }

  override onHost(msg: HostMsg<SongTypes>) {
    if (msg.a === 'playing') {
      if (Number(msg.round) === this.round) this.startClock();
    } else super.onHost(msg);
  }

  startOffset(s: Song, source: SongSource | null): number | null {
    if (s.start != null) return s.start;
    if (this.s.startAt === 'start') return 0;
    const dur = source?.duration;
    if (this.s.startAt === 'random' && dur)
      return Math.floor(15 + Math.random() * Math.max(0, dur - this.s.clipTime - 30));
    // auto: roughly a third into the song – usually the chorus is there
    return dur ? Math.round(Math.min(Math.max(dur * 0.3, 20), 75)) : null;
  }

  /** Team mode: the team at turn pays for another song, it stays their turn. */
  skipSong() {
    this.round--;
    this.prepareNext();
    this.nextRound(this.turn);
    // the clip was not loaded ahead: nobody should look at the old song's screen meanwhile
    this.pushViews();
  }

  canSkip(id: string): boolean {
    const st = this.players.get(id);
    return !!st && id === this.turn && !st.answer && st.tokens >= SKIP_COST && this.deck.length > 0;
  }

  /** Team mode: the song may be stolen now (by a team other than the one at turn). */
  stealable(): boolean {
    const turn = this.turn === null ? null : this.players.get(this.turn);
    return this.s.steal && this.s.mode === 'timeline' && !!turn && !turn.bought;
  }

  /** The team at turn has answered: the others get a last chance to name or steal the song. */
  startClosing() {
    this.closing = true;
    this.endsAt = Date.now() + CLOSING_MS;
    this.after(CLOSING_MS + 300, () => this.reveal());
  }

  checkAllDone() {
    if (this.teams.length) {
      if (!this.closing) return;
      const canBet = this.stealable();
      const open = [...this.players].some(
        ([id, st]) =>
          this.online(id) &&
          !st.passed &&
          !(
            st.named &&
            (id === this.turn || !canBet || st.steal !== null || st.tokens < STEAL_COST)
          ),
      );
      if (!open) this.after(1500, () => this.reveal());
      return;
    }
    const open = this.ctx
      .onlineParticipants()
      .filter((pid) => this.players.get(pid)?.answer == null);
    if (!open.length) this.after(1500, () => this.reveal());
  }

  onPlayer(pid: string, msg: SongTypes['playerMsg']) {
    const id = this.unitId(pid);
    const st = this.players.get(id);
    if (!st || this.phase !== 'listen' || this.cueing) return;
    // another team's song: name it, bet on another gap, or wait
    const rival = this.turn !== null && id !== this.turn;
    if (rival && !['name', 'steal', 'pass'].includes(msg.a)) return;
    if (msg.a === 'skip') {
      if (!this.canSkip(id)) return;
      st.tokens -= SKIP_COST;
      this.ctx.hostEvent({ e: 'skip', pid });
      return this.skipSong();
    }
    if (msg.a === 'pass') {
      if (!this.closing || st.passed) return;
      st.passed = true;
    } else if (msg.a === 'steal') {
      const turn = this.turn === null ? null : this.players.get(this.turn)!;
      const slot = Math.floor(Number(msg.slot));
      if (!rival || !turn || !this.closing || !this.stealable()) return;
      if (st.steal !== null || st.passed || st.tokens < STEAL_COST) return;
      if (!(slot >= 0 && slot <= turn.timeline.length) || slot === turn.answer?.slot) return;
      if (this.steals.some((x) => x.slot === slot)) return;
      st.tokens -= STEAL_COST;
      st.steal = slot;
      this.steals.push({ id, slot });
    } else if (msg.a === 'place' && this.s.mode === 'timeline' && st.answer == null) {
      const slot = Math.floor(Number(msg.slot));
      if (!(slot >= 0 && slot <= st.timeline.length)) return;
      st.answer = { slot, at: this.ctx.elapsed(pid, this.startedAt) };
    } else if (msg.a === 'year' && this.s.mode === 'year' && st.answer == null) {
      const y = Math.round(Number(msg.value));
      if (!(y >= 1000 && y <= 2100)) return;
      st.answer = { year: y, at: this.ctx.elapsed(pid, this.startedAt) };
    } else if (msg.a === 'name' && st.named == null) {
      const title = matches(msg.title, this.song.title);
      const artist = matches(msg.artist, this.song.artist, true);
      st.named = {
        title,
        artist,
        typedTitle: String(msg.title || '').slice(0, 60),
        typedArtist: String(msg.artist || '').slice(0, 60),
      };
      st.namedBy = pid;
    } else if (
      msg.a === 'buy' &&
      this.s.mode === 'timeline' &&
      st.answer == null &&
      st.tokens >= BUY_COST
    ) {
      st.tokens -= BUY_COST;
      st.bought = true;
      const slot = st.timeline.findIndex((c) => c.year > this.song.year);
      st.answer = {
        slot: slot < 0 ? st.timeline.length : slot,
        at: this.ctx.elapsed(pid, this.startedAt),
        bought: true,
      };
      this.ctx.unlock(pid, 'buyer');
    } else if (
      msg.a === 'decade' &&
      st.decade == null &&
      st.tokens >= DECADE_COST &&
      st.answer == null
    ) {
      st.tokens -= DECADE_COST;
      st.decade = Math.floor(this.song.year / 10) * 10;
    } else return;
    if (id === this.turn && st.answer && !this.closing) this.startClosing();
    // teammates share the screen's state, the others see where the song was put
    if (this.teams.length) this.pushViews();
    else {
      this.ctx.player(pid, this.playerView(pid));
      this.ctx.host(this.hostView());
    }
    this.ctx.hostEvent({ e: msg.a, pid });
    this.checkAllDone();
  }

  reveal() {
    if (this.phase !== 'listen') return;
    this.phase = 'reveal';
    const { ctx, song } = this;
    // before the timelines change: who found the right gap if the team at turn did not
    const turn = this.turn === null ? null : this.players.get(this.turn)!;
    const missed =
      turn?.answer?.slot !== undefined && !slotCorrect(turn.timeline, turn.answer.slot, song.year);
    const thief = missed
      ? this.steals.find((x) => slotCorrect(turn!.timeline, x.slot, song.year))?.id
      : undefined;
    for (const [id, st] of this.players) {
      const members = this.members(id);
      const rival = turn !== null && st !== turn;
      const r: SongResult = {
        correct: false,
        points: 0,
        token: false,
        named: st.named,
        bought: st.bought,
      };
      if (rival) {
        if (st.steal !== null) r.correct = r.steal = id === thief;
        if (r.steal) {
          const slot = st.timeline.findIndex((c) => c.year > song.year);
          st.timeline.splice(slot < 0 ? st.timeline.length : slot, 0, card(song));
        }
      } else if (this.s.mode === 'timeline') {
        if (st.answer?.slot !== undefined) {
          const slot = st.answer.slot;
          r.slot = slot;
          r.correct = slotCorrect(st.timeline, slot, song.year);
          r.between = [st.timeline[slot - 1]?.year ?? null, st.timeline[slot]?.year ?? null];
          if (r.correct) {
            st.timeline.splice(slot, 0, card(song));
            if (!st.bought) {
              st.streak++;
              for (const pid of members) {
                ctx.stat(pid, 'placed');
                if (st.streak === 5) ctx.unlock(pid, 'streak5');
                if (song.year < 1970) ctx.unlock(pid, 'oldie');
              }
            }
          } else st.streak = 0;
        } else st.streak = 0;
      } else {
        if (st.answer?.year !== undefined) {
          r.guess = st.answer.year;
          r.diff = Math.abs(st.answer.year - song.year);
          r.points = yearPoints(r.diff);
          r.correct = r.diff === 0;
          if (r.correct) for (const pid of members) ctx.unlock(pid, 'perfect_year');
        }
        if (st.named?.title) r.points += 1;
        if (st.named?.artist) r.points += 1;
        st.points += r.points;
      }
      if (st.named?.title && st.named?.artist) {
        // year mode: naming gives points, but only to those whose song it is
        if ((rival || this.s.mode === 'timeline') && st.tokens < MAX_TOKENS) {
          st.tokens++;
          r.token = true;
        }
        ctx.unlock(st.namedBy!, 'name_that_tune');
        ctx.stat(st.namedBy!, 'named');
      }
      st.result = r;
    }
    this.queueNext();
    this.pushViews();
    this.after(REVEAL_MS + (this.winners().length ? 2000 : 0), () => this.nextRound());
    // only at the reveal – while the clip plays everybody listens
    const round = this.round;
    const timeline = this.s.mode === 'timeline';
    ctx.moderate({
      kind: 'reveal',
      what: 'Der Song wird aufgelöst. Greif das Highlight heraus – wer ihn erkannt hat, wer beim Jahr weit daneben lag, oder ein kurzer Spruch zum Song.',
      facts: {
        song: `${song.artist} – ${song.title}`,
        jahr: song.year,
        tipps: [...this.players]
          // team mode: only the team at turn has a guess
          .filter(([id, st]) => st.result && (this.turn === null || id === this.turn))
          .map(([id, st]) => {
            const r = st.result!;
            return timeline
              ? {
                  name: this.unitName(id),
                  richtigEinsortiert: r.correct,
                  titelUndInterpret: !!(r.named?.title && r.named?.artist) || undefined,
                }
              : {
                  name: this.unitName(id),
                  jahr: r.guess,
                  abweichung: r.diff,
                  titel: !!r.named?.title || undefined,
                  interpret: !!r.named?.artist || undefined,
                };
          }),
        geklautVon: thief && this.unitName(thief),
      },
      weight: 0.8,
      stale: () => this.round !== round,
    });
  }

  finish() {
    const { ctx } = this;
    this.phase = 'done';
    const timeline = this.s.mode === 'timeline';
    const score = (st: SongPlayer) => (timeline ? st.timeline.length * 10 + st.tokens : st.points);
    const ranking = [...this.players].map(([id, st]) => ({
      id,
      score: score(st),
      label: timeline
        ? ctx.t('songs.cardsLabel', { n: st.timeline.length })
        : ctx.t('common.points', { n: st.points }),
    }));
    ranking.sort((a, b) => b.score - a.score);
    const best = ranking[0];
    if (best && ranking.filter((r) => r.score === best.score).length === 1) {
      const members = this.members(best.id);
      const people = ranking.reduce((n, r) => n + this.members(r.id).length, 0);
      for (const pid of members) {
        if (people - members.length >= 2) ctx.unlock(pid, 'song_champ');
        if (timeline && this.players.get(best.id)!.timeline.length >= this.s.target)
          ctx.unlock(pid, 'historian');
      }
    }
    ctx.content().markUsed(this.played);
    ctx.save();
    if (!this.teams.length) return ctx.finish(ranking);
    ctx.finish(
      ranking.flatMap((r) => this.members(r.id).map((id) => ({ ...r, id }))),
      {
        teams: [...this.players.values()].map((st) => ({ id: st.team!.id, score: score(st) })),
      },
    );
  }

  report() {
    const s = this.song;
    if (!s) return null;
    return {
      set: s.listTitle,
      custom: s.listCustom,
      lines: [
        ['Song', `${s.artist} – ${s.title}`],
        ['Jahr', s.year],
        ['Quelle', s.source],
      ] as ContentReport['lines'],
    };
  }

  onLeave() {
    if (this.phase === 'listen' && !this.cueing) this.checkAllDone();
  }

  // ------------------------------------------------------------------ views

  pushViews() {
    this.ctx.host(this.hostView());
    for (const pid of this.ctx.participants()) this.ctx.player(pid, this.playerView(pid));
  }

  hostTurn(): SongTurn | null {
    if (this.turn === null) return null;
    const st = this.players.get(this.turn)!;
    return {
      pid: this.turn,
      team: st.team!,
      timeline: st.timeline.map((c) => c.year),
      placed: st.answer?.slot ?? null,
      bought: st.bought,
      closing: this.closing,
      steals: this.steals.map((x) => ({ team: this.players.get(x.id)!.team!, slot: x.slot })),
    };
  }

  hostView(): SongHostView {
    const base = {
      mode: this.s.mode,
      round: this.round,
      rounds: this.rounds(),
      target: this.s.target,
    };
    if (this.phase === 'intro')
      return {
        ...base,
        screen: 'intro',
        key: 'intro',
        endsAt: this.introEndsAt,
        next: this.cue(),
        teams: this.teams,
        steal: this.s.steal,
      };
    const players = [...this.players].map(([pid, st]) => ({
      pid,
      team: st.team,
      cards: st.timeline.length,
      timeline: st.timeline.map((c) => c.year),
      tokens: st.tokens,
      points: st.points,
      answered: st.answer != null,
      named: st.named != null,
      result: this.phase === 'reveal' ? (st.result ?? null) : null,
    }));
    const shared = {
      ...base,
      // a skipped song has the same round
      key: `${this.phase}${this.played.length}`,
      players,
      list: { title: this.song.listTitle, icon: this.song.listIcon },
    };
    if (this.phase === 'listen') {
      return {
        ...shared,
        screen: 'listen',
        source: this.source,
        startAt: this.startAt,
        clip: this.s.clipTime,
        turn: this.hostTurn(),
        endsAt: this.cueing ? null : this.endsAt,
      };
    }
    return {
      ...shared,
      screen: 'reveal',
      song: card(this.song),
      winners: this.winners(),
      turn: this.turn,
      next: this.cue(),
    };
  }

  playerView(pid: string): SongPlayerView {
    const id = this.unitId(pid);
    const st = this.players.get(id);
    if (!st) return { screen: 'wait', key: 'wait' };
    if (this.phase === 'intro')
      return {
        screen: 'intro',
        key: 'intro',
        mode: this.s.mode,
        target: this.s.target,
        timeline: st.timeline,
        tokens: st.tokens,
        team: st.team,
        steal: this.s.steal,
      };
    const turn = this.turn === null ? null : this.players.get(this.turn)!;
    const rival = turn !== null && st !== turn;
    const base = {
      round: this.round,
      rounds: this.rounds(),
      tokens: st.tokens,
      timeline: st.timeline,
      points: st.points,
      target: this.s.target,
      mode: this.s.mode,
      teams: turn && { mine: st.team!, turn: turn.team! },
    };
    // a late joiner while the TV starts the clip
    if (this.phase === 'listen' && this.cueing) return { screen: 'wait', key: 'wait' };
    if (this.phase === 'listen' && rival) {
      return {
        ...base,
        screen: 'rival',
        key: `l${this.played.length}`,
        endsAt: this.endsAt,
        closing: this.closing,
        passed: st.passed,
        named: st.named != null,
        theirs: turn.timeline,
        placed: turn.answer?.slot ?? null,
        steal: this.stealable()
          ? { cost: STEAL_COST, mine: st.steal, taken: this.steals.map((x) => x.slot) }
          : null,
      };
    }
    if (this.phase === 'listen') {
      return {
        ...base,
        screen: this.s.mode === 'timeline' ? 'place' : 'year',
        key: `l${this.played.length}`,
        closing: this.closing,
        passed: st.passed,
        endsAt: this.endsAt,
        placed: st.answer?.slot ?? null,
        guess: st.answer?.year ?? null,
        bought: st.bought,
        decade: st.decade,
        named: st.named != null,
        costs: { buy: BUY_COST, decade: DECADE_COST, skip: SKIP_COST },
        canSkip: this.canSkip(id),
      };
    }
    return {
      ...base,
      screen: 'reveal',
      key: `r${this.round}`,
      song: card(this.song),
      result: st.result ?? null,
      turnResult: rival ? (turn.result ?? null) : null,
    };
  }
}

const songs: GameDef<SongSettings, SongTypes> = {
  id: 'songs',
  bot: songsBot,
  order: 30,
  moderator: {
    talk: 0.4,
    about:
      'Song Quiz: Ein Song läuft, alle schätzen das Erscheinungsjahr (oder sortieren ihn in ihren Zeitstrahl ein); Titel und Interpret bringen Extrapunkte.',
  },
  contentDirs: (config) => [builtinDir('songs'), config.songsDir],
  countContent: (lang) =>
    countEntries(
      loadTextSets(builtinDir('songs', lang), null, parseSongFile, {
        field: 'songs',
        tag: 'songs',
      }),
      'songs',
    ),
  icon: '🎵',
  minPlayers: 1,
  maxPlayers: 16,
  minutes: 15,
  difficulty: 2,
  // everybody for themselves by default; the lobby can switch to teams that take turns
  teams: { min: 2, max: 4, minPerTeam: 1, optional: true },
  screen: 'shared',
  party: { rounds: 8, target: 5 },
  achievements: [
    { id: 'name_that_tune', icon: '🎤' },
    { id: 'perfect_year', icon: '📅' },
    { id: 'streak5', icon: '🎶' },
    { id: 'oldie', icon: '📻' },
    { id: 'buyer', icon: '🪙' },
    { id: 'historian', icon: '📜' },
    { id: 'song_champ', icon: '💿' },
  ],
  stats: ['placed', 'named'],

  async settingsSchema({ music: lib, i18n }) {
    const t = i18n.t;
    const music = lib!;
    const lists = music.loadLists();
    // with preloading enabled, opening the lobby keeps the library complete
    if (music.config.musicPreload) music.ensure(lists.flatMap((l) => l.songs));
    const info = music.info();
    const all = music.summary(lists.flatMap((l) => l.songs));
    let text: string;
    if (!info.version) text = t('songs.lib.noYtdlp');
    else
      text =
        t('songs.lib.status', {
          version: info.version,
          ready: all.ready,
          total: all.total,
          mode: t(`songs.lib.modes.${info.mode}`),
        }) +
        (info.queued ? ` ${t('songs.lib.loading', { n: info.queued })}` : '') +
        (all.failed ? ` ${t('songs.lib.failed', { n: all.failed })}` : '') +
        (info.cookies ? ` ${t('songs.lib.cookies')}` : '');
    return [
      {
        key: 'mode',
        type: 'select',
        default: 'timeline',
        options: [
          {
            value: 'timeline',
            label: t('songs.modes.timeline'),
            icon: '📏',
            desc: t('songs.modes.timelineDesc'),
          },
          {
            value: 'year',
            label: t('songs.modes.year'),
            icon: '📅',
            desc: t('songs.modes.yearDesc'),
          },
        ],
      },
      { key: 'rounds', type: 'number', min: 3, max: 60, step: 1, default: 15 },
      { key: 'target', type: 'number', min: 3, max: 20, step: 1, default: 8 },
      { key: 'clipTime', type: 'number', min: 10, max: 90, step: 5, default: 30, unit: 's' },
      {
        key: 'startAt',
        type: 'select',
        default: 'auto',
        options: [
          { value: 'auto', label: t('songs.startAt.auto') },
          { value: 'start', label: t('songs.startAt.start') },
          { value: 'random', label: t('songs.startAt.random') },
        ],
      },
      { key: 'steal', type: 'bool', default: false },
      {
        key: 'library',
        type: 'info',
        icon: info.version ? '💿' : '⚠️',
        text,
        warn: !info.version || all.ready < 5,
      },
      {
        key: 'sets',
        type: 'multi',
        options: lists.map((l): SettingOption => {
          const sum = music.summary(l.songs);
          return {
            value: l.id,
            label: l.title,
            icon: l.icon,
            desc: l.description,
            custom: l.custom,
            errors: l.errors.length,
            badge: `${sum.ready}/${sum.total}`,
            badgeTitle: t('songs.lib.badge'),
          };
        }),
        default: lists.filter((l) => !l.custom).map((l) => l.id),
      },
    ] satisfies SchemaField[];
  },

  create(ctx, settings) {
    return new SongQuiz(ctx, settings, ctx.music!);
  },
};
export default songs;

/**
 * One vote on a handful of options (the answers of a duel, lies, rap verses): who may vote, who
 * voted for what, the audience's votes apart, and answers the host takes out (`censor`). It checks
 * what the phones send; the game decides what it shows and what a vote is worth.
 *
 *   ballot = new Ballot(() => this.voters());
 *   this.ballot.open(this.options.map((o) => ({ authors: [o.pid], empty: !o.text })));
 *   if (this.ballot.cast(pid, msg.id)) this.broadcastVote();          // onPlayer
 *   if (this.ballot.cast(pid, msg.id, true)) …                        // onAudience
 *   if (this.ballot.censor(msg.id)) this.broadcastVote();             // onHost
 */
export interface BallotOption {
  /** who wrote it – nobody votes for their own answer */
  authors: string[];
  /** nothing to vote for (no answer came) */
  empty?: boolean;
}

export class Ballot {
  /** voter → index of the option */
  votes = new Map<string, number>();
  audience = new Map<string, number>();
  censored = new Set<number>();
  private options: BallotOption[] = [];
  private who: () => string[];

  constructor(voters: () => string[]) {
    this.who = voters;
  }

  /** A new vote: everything of the last one is gone. */
  open(options: BallotOption[]) {
    this.options = options;
    this.votes = new Map();
    this.audience = new Map();
    this.censored = new Set();
  }

  voters(): string[] {
    return this.who();
  }

  has(pid: string): boolean {
    return this.votes.has(pid);
  }

  /** Can this option (still) get votes? */
  stands(id: number): boolean {
    const o = this.options[id];
    return !!o && !o.empty && !this.censored.has(id);
  }

  /** A vote from a phone (`id`: as it came). False: not allowed, or this device voted already. */
  cast(pid: string, id: unknown, audience = false): boolean {
    if (typeof id !== 'number' || !this.stands(id) || this.options[id].authors.includes(pid))
      return false;
    const votes = audience ? this.audience : this.votes;
    if (votes.has(pid) || (!audience && !this.who().includes(pid))) return false;
    votes.set(pid, id);
    return true;
  }

  /** The host takes an option out: its votes are void, their voters can vote again. */
  censor(id: unknown): id is number {
    if (typeof id !== 'number' || !this.options[id] || this.censored.has(id)) return false;
    this.censored.add(id);
    for (const votes of [this.votes, this.audience])
      for (const [pid, v] of votes) if (v === id) votes.delete(pid);
    return true;
  }

  votersOf(id: number): string[] {
    return [...this.votes].filter(([, v]) => v === id).map(([pid]) => pid);
  }

  audienceOf(id: number): number {
    return [...this.audience.values()].filter((v) => v === id).length;
  }

  /** voter → author of the option (the first one), for scoring. */
  byAuthor(): Map<string, string> {
    return new Map([...this.votes].map(([pid, id]) => [pid, this.options[id].authors[0]]));
  }

  /** What the TV shows below the options. */
  hostView() {
    return { voters: this.who(), done: [...this.votes.keys()], audience: this.audience.size };
  }

  /** What one phone needs to vote (`null`: the audience, all its phones get the same view). */
  phoneView(pid: string | null) {
    return {
      mine: pid ? this.options.findIndex((o) => o.authors.includes(pid)) : -1,
      canVote: !pid || this.who().includes(pid),
      vote: pid ? (this.votes.get(pid) ?? null) : null,
    };
  }
}

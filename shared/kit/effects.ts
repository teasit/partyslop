/**
 * What somebody is under: slowed, burning, frozen, shielded, giant … with a duration, stacks and
 * what it does to the numbers of the game. A game takes the common ones (`EFFECTS`), changes them
 * or adds its own.
 *
 *   const fx = new Effects(EFFECTS);               // one per player / monster
 *   fx.add('burn', now, { by: shooter.pid });      // false: a shield took it
 *   const speed = SPEED * fx.mod('speed', now);    // 0 while frozen
 *   if (fx.has('invisible', now)) …
 *   for (const e of fx.step(now))                  // once per tick
 *     if (e.kind === 'burn' && e.e === 'pulse') hurt(me, 4 * e.stacks, e.by);
 *
 * Times are the server's ms. `pack` / `unpack` send them to the screens, which can then show the
 * time that is left without another message.
 */

/** the numbers effects may change; 1 = as always, several effects multiply */
export type Mod = 'speed' | 'size' | 'damage' | 'taken' | 'points' | 'reach' | 'rate';

export interface EffectDef {
  /** how long it lasts */
  ms: number;
  /**
   * What a second one does: `refresh` starts the time again (default), `extend` adds the time,
   * `stack` counts up (to `max`) and starts the time again, `keep` changes nothing.
   */
  again?: 'refresh' | 'extend' | 'stack' | 'keep';
  /** the most stacks (`stack`), or the longest time in ms (`extend`); default: 3 / three times */
  max?: number;
  /** factors, per stack */
  mods?: Partial<Record<Mod, number>>;
  /** `step` reports a pulse this often (ms): burning, healing */
  every?: number;
  /** a bad one: a shield takes it, `cleanse` removes it */
  bad?: boolean;
  /** it takes this many bad ones and is then gone (the shield) */
  guards?: number;
  /** it ends these when it begins: fire melts ice */
  ends?: readonly string[];
}

/** The common ones. `{ ...EFFECTS, slow: { ...EFFECTS.slow, ms: 5000 } }` changes one. */
export const EFFECTS = {
  slow: { ms: 3000, mods: { speed: 0.55 }, bad: true },
  freeze: { ms: 1500, again: 'keep', mods: { speed: 0 }, bad: true, ends: ['burn'] },
  burn: { ms: 3000, again: 'stack', max: 3, every: 500, bad: true, ends: ['freeze'] },
  /** the controls are upside down: the game turns the stick round */
  dizzy: { ms: 4000, bad: true },
  tiny: { ms: 6000, mods: { size: 0.55, damage: 0.6 }, bad: true, ends: ['giant'] },
  haste: { ms: 5000, again: 'extend', mods: { speed: 1.45 } },
  giant: { ms: 7000, mods: { size: 1.7, speed: 0.9, damage: 1.5, taken: 0.6 }, ends: ['tiny'] },
  power: { ms: 8000, mods: { damage: 2 } },
  rapid: { ms: 6000, mods: { rate: 1.8 } },
  invisible: { ms: 5000 },
  magnet: { ms: 10_000, mods: { reach: 4 } },
  double: { ms: 10_000, again: 'extend', mods: { points: 2 } },
  heal: { ms: 4000, every: 500 },
  shield: { ms: 12_000, guards: 1 },
  /** nothing can happen to them: right after a respawn */
  safe: { ms: 2000, mods: { taken: 0 }, guards: Infinity },
} satisfies Record<string, EffectDef>;
export type EffectKind = keyof typeof EFFECTS;

export interface EffectEvent<K> {
  /** `pulse`: `every` ms passed; `end`: the time is over; `guard`: a shield took something */
  e: 'pulse' | 'end' | 'guard';
  kind: K;
  stacks: number;
  by: string | null;
}

interface Active {
  until: number;
  stacks: number;
  /** when the next pulse is due */
  next: number;
  guards: number;
  by: string | null;
}

/** one effect on the wire: [index in the definitions, until (ms), stacks] */
export type EffectRow = [number, number, number];

export class Effects<K extends string> {
  readonly defs: Readonly<Record<K, EffectDef>>;
  #kinds: K[];
  #on = new Map<K, Active>();
  #news: EffectEvent<K>[] = [];

  constructor(defs: Readonly<Record<K, EffectDef>>) {
    this.defs = defs;
    this.#kinds = Object.keys(defs) as K[];
  }

  /**
   * Begins an effect (or adds to it, see `again`). `ms` instead of the usual time, `by`: who did it
   * (they get the points for what it does). false: a shield took it, or it changed nothing.
   */
  add(kind: K, now: number, o: { ms?: number; by?: string | null } = {}): boolean {
    const def = this.defs[kind];
    const ms = o.ms ?? def.ms;
    if (def.bad && this.#guard(now)) return false;
    for (const k of def.ends ?? []) this.end(k as K);
    const old = this.#on.get(kind);
    if (!old || old.until <= now) {
      this.#on.set(kind, {
        until: now + ms,
        stacks: 1,
        next: now + (def.every ?? Infinity),
        guards: def.guards ?? 0,
        by: o.by ?? null,
      });
      return true;
    }
    const again = def.again ?? 'refresh';
    if (again === 'keep') return false;
    if (again === 'extend') old.until = Math.min(old.until + ms, now + (def.max ?? 3 * def.ms));
    else old.until = Math.max(old.until, now + ms);
    if (again === 'stack') old.stacks = Math.min(def.max ?? 3, old.stacks + 1);
    old.guards = def.guards ?? 0;
    old.by = o.by ?? old.by;
    return true;
  }

  has(kind: K, now: number): boolean {
    return this.left(kind, now) > 0;
  }

  /** How long it still lasts (ms, 0: not on). */
  left(kind: K, now: number): number {
    return Math.max(0, (this.#on.get(kind)?.until ?? 0) - now);
  }

  stacks(kind: K, now: number): number {
    return this.has(kind, now) ? this.#on.get(kind)!.stacks : 0;
  }

  /** The product of all factors for one number of the game: 1 when nothing changes it. */
  mod(m: Mod, now: number): number {
    let f = 1;
    for (const [k, a] of this.#on) {
      const v = this.defs[k].mods?.[m];
      if (v !== undefined && a.until > now) f *= Math.pow(v, a.stacks);
    }
    return f;
  }

  /** What happened since the last call: pulses (also missed ones), ends, shields that took one. */
  step(now: number): EffectEvent<K>[] {
    const out = this.#news;
    this.#news = [];
    for (const [kind, a] of this.#on) {
      const def = this.defs[kind];
      const row = { kind, stacks: a.stacks, by: a.by };
      while (def.every && a.next <= Math.min(now, a.until)) {
        out.push({ e: 'pulse', ...row });
        a.next += def.every;
      }
      if (a.until > now) continue;
      this.#on.delete(kind);
      out.push({ e: 'end', ...row });
    }
    return out;
  }

  /** Ends one now (no event). */
  end(kind: K): boolean {
    return this.#on.delete(kind);
  }

  /** Ends all bad ones: a med kit, a fountain. */
  cleanse() {
    for (const k of [...this.#on.keys()]) if (this.defs[k].bad) this.#on.delete(k);
  }

  clear() {
    this.#on.clear();
    this.#news = [];
  }

  pack(now: number): EffectRow[] {
    return [...this.#on]
      .filter(([, a]) => a.until > now)
      .map(([k, a]) => [this.#kinds.indexOf(k), Math.round(a.until), a.stacks]);
  }

  /** Takes over what `pack` sent (a screen, a phone that predicts). */
  unpack(rows: readonly EffectRow[]): this {
    this.clear();
    for (const [i, until, stacks] of rows) {
      const k = this.#kinds[i];
      if (k)
        this.#on.set(k, {
          until,
          stacks,
          next: Infinity,
          guards: this.defs[k].guards ?? 0,
          by: null,
        });
    }
    return this;
  }

  /** Does something stand guard against bad effects? It is used up by it. */
  #guard(now: number): boolean {
    for (const [kind, a] of this.#on) {
      if (a.until <= now || a.guards <= 0) continue;
      this.#news.push({ e: 'guard', kind, stacks: a.stacks, by: a.by });
      if (--a.guards <= 0) this.#on.delete(kind);
      return true;
    }
    return false;
  }

  /** Lets a shield take a hit that is no effect (a bullet). true: it did. */
  absorb(now: number): boolean {
    return this.#guard(now);
  }
}

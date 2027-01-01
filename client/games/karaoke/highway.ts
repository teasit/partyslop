/**
 * Karaoke display parts shared by TV and phone: the note highway (notes scroll from right to left,
 * the singers' pitch is drawn where they sing) and the lyrics line with a syllable wipe.
 */
import { h, clear } from '/js/common/dom.js';
import { tvUnitPx } from '/js/common/pixel.js';
import { foldToOctave, pitchDistance } from '/shared/pitch.js';
import type { KLine, KNote } from '/shared/games/karaoke.js';

/** A singer's pitch line: flat [song ms, MIDI × 10] pairs. */
export interface Trail {
  part: number;
  color: string;
  frames: number[];
}

interface Lane {
  part: number;
  notes: KNote[];
  lo: number;
  hi: number;
}

const GOLD = '#ffd23f';
/** the look of a note by its kind: free (not judged), rap; golden ones have their colour */
const NOTE_CLS: Record<string, string> = { f: 'free', r: 'rap', R: 'rap' };

/** First note index ending after t. */
function noteIndex(notes: KNote[], t: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (notes[m].t + notes[m].d < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * The notes are elements on a strip that is moved past the "now" line: scrolling only sets a
 * transform (the compositor's work), a note is painted again when it is over – not the whole picture
 * with every frame. What the singers sing is drawn left of the line, on a canvas of that size that is
 * only there while somebody sings.
 */
export class Highway {
  el: HTMLElement;
  lanes: Lane[];
  colors: string[];
  ahead: number;
  tol: number;
  #strip = h('div.kh-strip');
  #back = h('div.kh-back');
  #nowEl = h('div.kh-now');
  #sung = h('canvas.kh-sung.hidden');
  #g = this.#sung.getContext('2d')!;
  /** CSS px (ResizeObserver: no layout reads in frames): the size, the "now" line, one ms */
  #w = 0;
  #h = 0;
  #nowX = 0;
  #pxPerMs = 0;
  /** CSS pixels per pixel of the screen's design (a 4K TV: 2) */
  #unit = 1;
  /** the notes' elements per lane, and how many of them are over */
  #notes: HTMLElement[][] = [];
  #over: number[] = [];
  #moved = '';

  /** parts: lines per part; lanes: which parts get a lane (top to bottom) */
  constructor(
    parts: KLine[][],
    {
      lanes = [0],
      colors = ['#3ee8d0', '#ff5fa2'],
      ahead = 4200,
      tol = 1,
    }: {
      lanes?: number[];
      colors?: string[];
      ahead?: number;
      tol?: number;
    } = {},
  ) {
    this.el = h('div.kh-box', this.#back, this.#strip, this.#sung, this.#nowEl);
    this.colors = colors;
    this.ahead = ahead;
    this.tol = tol;
    this.lanes = lanes.map((part) => {
      const notes = (parts[part] || []).flatMap((l) => l.n).sort((a, b) => a.t - b.t);
      const ps = notes.map((n) => n.p);
      let lo = ps.length ? Math.min(...ps) - 2 : 55;
      let hi = ps.length ? Math.max(...ps) + 2 : 70;
      if (hi - lo < 12) {
        const mid = (hi + lo) / 2;
        lo = mid - 6;
        hi = mid + 6;
      }
      return { part, notes, lo, hi };
    });
    new ResizeObserver(() => this.#fit()).observe(this.el);
  }

  /** Where a lane's pitches are (CSS px). */
  #lane(li: number) {
    const lane = this.lanes[li];
    const laneH = this.#h / this.lanes.length;
    const lh = laneH * 0.84;
    const semitone = lh / (lane.hi - lane.lo);
    return {
      y: (p: number) => li * laneH + laneH * 0.08 + (lane.hi - p) * semitone,
      noteH: Math.max(6, Math.min(22 * this.#unit, semitone * 0.9)),
    };
  }

  /** Takes over the size of the element and lays out the notes. */
  #fit() {
    const { clientWidth: w, clientHeight: ht } = this.el;
    if (!w || !ht || (w === this.#w && ht === this.#h)) return;
    this.#w = w;
    this.#h = ht;
    this.#unit = tvUnitPx();
    this.#nowX = Math.round(w * 0.22);
    this.#pxPerMs = (w - this.#nowX) / this.ahead;
    this.#nowEl.style.left = `${this.#nowX - 1}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // (a block sung just now reaches 3 px over the line)
    this.#sung.width = Math.round((this.#nowX + 3) * dpr);
    this.#sung.height = Math.round(ht * dpr);
    this.#sung.style.width = `${this.#nowX + 3}px`;
    this.#g.scale(dpr, dpr);
    clear(this.#back);
    clear(this.#strip);
    this.#over = this.lanes.map(() => 0);
    this.#notes = this.lanes.map((lane, li) => {
      const { y, noteH } = this.#lane(li);
      // lane background lines (every 2 semitones), a line between two lanes
      for (let p = Math.ceil(lane.lo); p <= lane.hi; p += 2)
        this.#back.append(h('i', { style: { top: `${Math.round(y(p))}px` } }));
      if (li)
        this.#back.append(h('i.lane', { style: { top: `${(li * ht) / this.lanes.length}px` } }));
      return lane.notes.map((n) => {
        const el = h(`i.kh-note.${NOTE_CLS[n.k] ?? 'sing'}`);
        const color = n.k === 'g' || n.k === 'R' ? GOLD : this.colors[lane.part] || this.colors[0];
        // the colour (#rrggbb) at 55 %, when it is over 25 % (karaoke.css picks)
        el.style.cssText =
          `left:${n.t * this.#pxPerMs}px;width:${Math.max(3, n.d * this.#pxPerMs - 2)}px;` +
          `top:${y(n.p) - noteH / 2}px;height:${noteH}px;--full:${color}8c;--pale:${color}40`;
        this.#strip.append(el);
        return el;
      });
    });
  }

  /** Shows the moment `now` (song ms). */
  render(now: number, trails: Trail[]) {
    if (!this.#w) this.#fit();
    if (!this.#w) return;
    // whole screen pixels: the notes stay sharp while they move
    const ratio = window.devicePixelRatio || 1;
    const x = Math.round((this.#nowX - now * this.#pxPerMs) * ratio) / ratio;
    const move = `translateX(${x}px)`;
    if (move !== this.#moved) this.#strip.style.transform = this.#moved = move;
    // notes that are over turn pale
    this.lanes.forEach((lane, li) => {
      const over = noteIndex(lane.notes, now);
      for (; this.#over[li] < over; this.#over[li]++)
        this.#notes[li][this.#over[li]].classList.add('over');
      for (; this.#over[li] > over; this.#over[li]--)
        this.#notes[li][this.#over[li] - 1].classList.remove('over');
    });
    this.#drawSung(now, trails);
  }

  /** What the singers sing: blocks folded into the octave of the notes, bright where they hit. */
  #drawSung(now: number, trails: Trail[]) {
    const g = this.#g;
    const pxPerMs = this.#pxPerMs;
    const from = now - (this.#nowX + 3) / pxPerMs;
    let drawn = false;
    for (const tr of trails) {
      const li = this.lanes.findIndex((l) => l.part === tr.part);
      if (li < 0) continue;
      const lane = this.lanes[li];
      const { y, noteH } = this.#lane(li);
      const f = tr.frames;
      let lo = 0;
      let hi = f.length / 2;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (f[m * 2] < from) lo = m + 1;
        else hi = m;
      }
      for (let i = lo; i * 2 < f.length; i++) {
        const t = f[i * 2];
        if (t > now) break;
        const m = f[i * 2 + 1] / 10;
        if (!m) continue;
        if (!drawn) g.clearRect(0, 0, this.#nowX + 3, this.#h);
        drawn = true;
        const ni = noteIndex(lane.notes, t);
        const note = lane.notes[ni] && lane.notes[ni].t <= t ? lane.notes[ni] : null;
        const ref = note
          ? note.p
          : (lane.notes[Math.min(ni, lane.notes.length - 1)]?.p ?? (lane.lo + lane.hi) / 2);
        const p = foldToOctave(m, ref);
        const hit =
          note &&
          note.k !== 'f' &&
          (note.k === 'r' || note.k === 'R' || pitchDistance(m, note.p) <= this.tol);
        const x = this.#nowX + (t - now) * pxPerMs;
        g.fillStyle = tr.color;
        g.globalAlpha = hit ? 1 : 0.45;
        const s = hit ? noteH * 0.7 : noteH * 0.4;
        g.fillRect(x - 2, y(p) - s / 2, 1 + 4 * this.#unit, s);
        g.globalAlpha = 1;
        if (hit) {
          g.fillStyle = 'rgba(255,255,255,0.8)';
          g.fillRect(x - 1, y(p) - 1, 2, 2);
        }
      }
    }
    this.#sung.classList.toggle('hidden', !drawn);
  }
}

/** The text of a syllable ("~" = held from the syllable before). */
export const syllable = (s: string) => s.replace(/~/g, '');

/** Lyrics: the current line with a wipe over the sung syllables, and the next line. */
export class Lyrics {
  el: HTMLElement;
  lines: KLine[];
  cur = -2;
  curEl: HTMLElement;
  nextEl: HTMLElement;
  spans: { el: HTMLElement; t: number; d: number; p: number }[] = [];

  constructor(lines: KLine[], cls = 'kl') {
    this.lines = lines;
    this.curEl = h('div.kl-cur');
    this.nextEl = h('div.kl-next');
    this.el = h(`div.${cls}`, this.curEl, this.nextEl);
  }

  /** index of the line to show: the one being sung, or the next one shortly before it */
  lineAt(now: number): number {
    for (let i = 0; i < this.lines.length; i++) if (now < this.lines[i].e + 300) return i;
    return this.lines.length;
  }

  render(now: number) {
    const i = this.lineAt(now);
    if (i !== this.cur) {
      this.cur = i;
      const line = this.lines[i];
      clear(this.curEl);
      this.spans = [];
      if (line) {
        for (const n of line.n) {
          const el = h('span.kl-syl', syllable(n.s));
          if (n.k === 'g' || n.k === 'R') el.classList.add('gold');
          this.spans.push({ el, t: n.t, d: n.d, p: 0 });
          this.curEl.append(el);
        }
      }
      const next = this.lines[i + 1];
      this.nextEl.textContent = next ? next.n.map((n) => syllable(n.s)).join('') : '';
      this.curEl.classList.toggle('soon', !!line && now < line.t);
    }
    if (this.lines[i] && now >= this.lines[i].t) this.curEl.classList.remove('soon');
    for (const s of this.spans) {
      const p = Math.round(Math.max(0, Math.min(1, (now - s.t) / s.d)) * 100);
      if (p !== s.p) s.el.style.setProperty('--p', `${(s.p = p)}%`);
    }
  }
}

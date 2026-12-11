/**
 * Flattermaus – a bat flutters through a cave. Gravity pulls it down, every tap is a wing beat
 * up. Rock pillars (a stalactite from the ceiling, a stalagmite from the floor) scroll in from the
 * right with a gap to squeeze through; each pillar passed is a point. The further you get, the
 * faster the cave scrolls, the narrower the gaps, and from 15 points some gaps drift up and down.
 * Touching rock, the floor or the ceiling ends the run.
 */
import { t } from '../../common/i18n.js';
import {
  W,
  H,
  clamp,
  disc,
  rand,
  text,
  textBlock,
  type ArcadeHooks,
  type MiniGame,
} from './engine.js';

const G = 760;
/** upward speed of a wing beat */
const FLAP = 235;
/** the bat's x (it stays put, the cave moves) and its hitbox radius */
const BX = 52;
const R = 5;
/** rocky bands at the top and bottom of the screen */
const CEIL = 16;
const FLOOR = H - 22;
/** width of a pillar and the distance between two */
const PW = 28;
const SPACING = 104;

type Pillar = {
  x: number;
  /** center of the gap */
  y: number;
  gap: number;
  /** drifting gaps: amplitude and phase */
  amp: number;
  ph: number;
  passed: boolean;
  /** jagged rock edge, one offset per 6-pixel row */
  edge: number[];
};

type Bit = { x: number; y: number; vx: number; vy: number; life: number; c: string };

export function bat(hooks: ArcadeHooks): MiniGame {
  let state: 'ready' | 'play' | 'dying' | 'over' = 'ready';
  let y = H / 2;
  let vy = 0;
  let score = 0;
  let pillars: Pillar[] = [];
  let bits: Bit[] = [];
  let scroll = 0;
  let wing = 0;
  let clock = 0;
  let overT = 0;
  let record = false;
  let flash = 0;
  // parallax: glowing crystals far back, a silhouette of rock in the middle
  const crystals = Array.from({ length: 26 }, () => ({
    x: rand(0, W),
    y: rand(CEIL + 6, FLOOR - 6),
    c: Math.random() < 0.5 ? '#3ee0d0' : '#b36bff',
    tw: rand(0, Math.PI * 2),
  }));
  const back = Array.from({ length: 24 }, (_, i) => ({
    top: rand(6, 30),
    bottom: rand(6, 30),
    i,
  }));
  const drops: { x: number; y: number; vy: number }[] = [];

  /** 0 at the start, 1 from 60 points */
  const difficulty = () => clamp(score / 60, 0, 1);
  const speed = () => 72 + 38 * difficulty();

  function pillar(x: number): Pillar {
    const d = difficulty();
    const gap = rand(96 - 22 * d, 104 - 20 * d);
    const margin = gap / 2 + 18;
    return {
      x,
      y: rand(CEIL + margin, FLOOR - margin),
      gap,
      amp: score >= 15 && Math.random() < 0.25 + 0.35 * d ? rand(10, 14 + 14 * d) : 0,
      ph: rand(0, Math.PI * 2),
      passed: false,
      edge: Array.from({ length: Math.ceil(H / 6) }, () => Math.floor(rand(0, 4))),
    };
  }

  /** the gap's center right now (drifting ones swing around their base) */
  const gapY = (p: Pillar) => {
    const half = p.gap / 2 + 10;
    return clamp(p.y + Math.sin(clock * 1.6 + p.ph) * p.amp, CEIL + half, FLOOR - half);
  };

  function reset() {
    y = H / 2 - 10;
    vy = 0;
    score = 0;
    record = false;
    bits = [];
    pillars = [pillar(W + 40)];
  }

  function flap() {
    vy = -FLAP;
    wing = 0;
    for (let i = 0; i < 3; i++)
      bits.push({
        x: BX - 4,
        y: y + 3,
        vx: rand(-40, -15),
        vy: rand(10, 40),
        life: 0.35,
        c: '#52408f',
      });
  }

  function start() {
    reset();
    state = 'play';
    flap();
  }

  function crash() {
    if (state !== 'play') return;
    state = 'dying';
    flash = 1;
    hooks.vibrate([80, 40, 80]);
    for (let i = 0; i < 14; i++)
      bits.push({
        x: BX,
        y,
        vx: rand(-90, 90),
        vy: rand(-140, 20),
        life: rand(0.4, 0.8),
        c: Math.random() < 0.5 ? '#8a7cc0' : '#c9bfe8',
      });
    vy = Math.min(vy, -120);
  }

  function gameOver() {
    state = 'over';
    overT = 0;
    record = score > hooks.best();
    if (score > 0) hooks.report(score);
  }

  /** does the bat touch this pillar? Checked against the drawn shape, tapered tips included. */
  function hits(p: Pillar) {
    const g = gapY(p);
    const top = g - p.gap / 2;
    const bottom = g + p.gap / 2;
    // [inset from the sides, from y, to y]: the shaft, then two narrower steps towards each tip
    const parts: [number, number, number][] = [
      [2, CEIL - 10, top - 12],
      [4, top - 12, top - 6],
      [8, top - 6, top],
      [8, bottom, bottom + 6],
      [4, bottom + 6, bottom + 12],
      [2, bottom + 12, FLOOR + 10],
    ];
    return parts.some(([inset, y0, y1]) => {
      const cx = clamp(BX, p.x + inset, p.x + PW - inset);
      const cy = clamp(y, y0, y1);
      return (cx - BX) ** 2 + (cy - y) ** 2 < R * R;
    });
  }

  function tap() {
    if (state === 'ready') start();
    else if (state === 'play') flap();
    else if (state === 'over' && overT >= 0.7) start();
  }

  reset();

  return {
    score: () => score,

    update(dt) {
      clock += dt;
      wing += dt;
      flash = Math.max(0, flash - dt * 4);
      for (const b of bits) {
        b.vy += G * 0.5 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
      }
      bits = bits.filter((b) => b.life > 0);
      // water drips from the ceiling now and then
      if (Math.random() < dt * 1.2) drops.push({ x: rand(0, W), y: CEIL, vy: 0 });
      for (const d of drops) {
        d.vy += G * 0.6 * dt;
        d.y += d.vy * dt;
      }
      for (let i = drops.length - 1; i >= 0; i--) if (drops[i].y > FLOOR) drops.splice(i, 1);

      if (state === 'over') {
        overT += dt;
        return;
      }
      if (state === 'ready') {
        // hovering until the first tap
        y = H / 2 - 10 + Math.sin(clock * 3) * 6;
        scroll += 30 * dt;
        return;
      }
      vy = Math.min(vy + G * dt, 420);
      y += vy * dt;
      if (state === 'dying') {
        if (y > FLOOR - R) {
          y = FLOOR - R;
          gameOver();
        }
        return;
      }
      const v = speed();
      scroll += v * dt;
      for (const p of pillars) {
        p.x -= v * dt;
        if (!p.passed && p.x + PW < BX - R) {
          p.passed = true;
          score++;
          hooks.vibrate(8);
        }
      }
      const last = pillars[pillars.length - 1];
      if (last.x < W - SPACING) pillars.push(pillar(last.x + SPACING));
      pillars = pillars.filter((p) => p.x > -PW - 4);
      if (y - R < CEIL || y + R > FLOOR || pillars.some(hits)) crash();
    },

    draw(ctx) {
      ctx.fillStyle = '#140c1c';
      ctx.fillRect(0, 0, W, H);
      // crystals in the far back
      for (const c of crystals) {
        const x = (((c.x - scroll * 0.15) % W) + W) % W;
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(clock * 2 + c.tw);
        ctx.fillStyle = c.c;
        ctx.fillRect(Math.round(x), Math.round(c.y), 1, 2);
        ctx.globalAlpha = 1;
      }
      // rock silhouette in the middle distance
      ctx.fillStyle = '#2a1d4f';
      const bw = 12;
      const off = (scroll * 0.4) % bw;
      for (let i = 0; i < W / bw + 2; i++) {
        const b = back[(i + Math.floor((scroll * 0.4) / bw)) % back.length];
        const x = Math.round(i * bw - off);
        ctx.fillRect(x, CEIL, bw, b.top);
        ctx.fillRect(x, FLOOR - b.bottom, bw, b.bottom);
      }
      // drips
      ctx.fillStyle = '#4a8cff';
      for (const d of drops) ctx.fillRect(Math.round(d.x), Math.round(d.y), 1, 2);

      for (const p of pillars) drawPillar(ctx, p);

      // ceiling and floor
      drawBand(ctx, 0, CEIL, true);
      drawBand(ctx, FLOOR, H - FLOOR, false);

      for (const b of bits) {
        ctx.fillStyle = b.c;
        ctx.fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
      }
      drawBat(ctx);

      if (flash > 0) {
        ctx.fillStyle = `rgba(244, 240, 255, ${flash * 0.5})`;
        ctx.fillRect(0, 0, W, H);
      }
      if (state === 'ready') {
        text(ctx, t('arcade.bat.name'), W / 2, 90, { size: 12, color: '#b36bff' });
        textBlock(ctx, t('arcade.bat.help'), W / 2, 220, { size: 8 });
        if (Math.sin(clock * 5) > -0.3) text(ctx, '▲', BX, H / 2 - 34, { size: 8 });
      }
      if (state === 'over') {
        ctx.fillStyle = 'rgba(13, 8, 32, .7)';
        ctx.fillRect(0, 100, W, 110);
        text(ctx, t('arcade.gameOver'), W / 2, 122, { size: 12, color: '#ff4057' });
        text(ctx, String(score), W / 2, 150, { size: 16, color: '#ffd23f' });
        if (record) text(ctx, t('arcade.newRecord'), W / 2, 174, { size: 8, color: '#3ee0d0' });
        if (overT > 0.7) text(ctx, `▶ ${t('arcade.again')}`, W / 2, 196, { size: 8 });
      }
    },

    down: tap,
    key(key, down) {
      if (down && [' ', 'ArrowUp', 'w', 'W', 'Enter'].includes(key)) tap();
    },
    leave() {
      // a run that is cut short still counts
      if ((state === 'play' || state === 'dying') && score > hooks.best()) hooks.report(score);
    },
  };

  /** a stalactite down to the gap and a stalagmite up from it, with a jagged edge and a tip */
  function drawPillar(ctx: CanvasRenderingContext2D, p: Pillar) {
    const x = Math.round(p.x);
    if (x > W || x < -PW - 4) return;
    const g = gapY(p);
    const top = Math.round(g - p.gap / 2);
    const bottom = Math.round(g + p.gap / 2);
    const rows = (from: number, to: number, tipDown: boolean) => {
      for (let ry = from; ry < to; ry += 6) {
        const h = Math.min(6, to - ry);
        // the last rows taper towards the tip
        const dist = tipDown ? to - ry : ry + h - from;
        const taper = dist <= 6 ? 8 : dist <= 12 ? 4 : 0;
        const e = p.edge[Math.floor(Math.abs(ry) / 6) % p.edge.length];
        const l = x + taper + (taper ? 0 : e - 1);
        const w = PW - 2 * taper - (taper ? 0 : e - 2);
        ctx.fillStyle = '#0d0820';
        ctx.fillRect(l - 1, ry, w + 2, h);
        ctx.fillStyle = '#5a4a8a';
        ctx.fillRect(l, ry, w, h);
        ctx.fillStyle = '#7a6ab0';
        ctx.fillRect(l + 2, ry, 3, h);
        ctx.fillStyle = '#3e2d72';
        ctx.fillRect(l + w - 4, ry, 4, h);
      }
    };
    rows(CEIL, top, true);
    rows(bottom, FLOOR, false);
    // a glowing crystal near each tip
    ctx.fillStyle = '#3ee0d0';
    ctx.fillRect(x + PW / 2 - 1, top - 4, 2, 3);
    ctx.fillStyle = '#b36bff';
    ctx.fillRect(x + PW / 2 - 1, bottom + 1, 2, 3);
  }

  function drawBand(ctx: CanvasRenderingContext2D, by: number, bh: number, ceiling: boolean) {
    ctx.fillStyle = '#3e2d72';
    ctx.fillRect(0, by, W, bh);
    ctx.fillStyle = '#5a4a8a';
    const off = Math.floor(scroll) % 10;
    for (let x = -off; x < W; x += 10) {
      if (ceiling) ctx.fillRect(x, by + bh, 6, 3);
      else ctx.fillRect(x + 3, by - 2, 5, 2);
    }
    ctx.fillStyle = ceiling ? '#2a1d4f' : '#5a4a8a';
    ctx.fillRect(0, ceiling ? by + bh - 2 : by, W, 2);
  }

  function drawBat(ctx: CanvasRenderingContext2D) {
    const x = BX;
    const by = Math.round(y);
    const dead = state === 'dying' || state === 'over';
    // wings: up right after a beat, then gliding, then down
    const up = !dead && wing < 0.12;
    const down = dead || wing > 0.35;
    // body
    disc(ctx, x, by, 5, '#0d0820');
    disc(ctx, x, by, 4, '#52408f');
    ctx.fillStyle = '#8a7cc0';
    ctx.fillRect(x - 2, by + 1, 4, 2);
    // ears
    ctx.fillStyle = '#52408f';
    ctx.fillRect(x - 3, by - 6, 2, 3);
    ctx.fillRect(x + 1, by - 6, 2, 3);
    // wings, one each side
    ctx.fillStyle = '#3e2d72';
    for (const s of [-1, 1]) {
      const wx = s < 0 ? x - 12 : x + 4;
      if (up) {
        ctx.fillRect(wx, by - 6, 8, 3);
        ctx.fillRect(s < 0 ? wx : wx + 4, by - 9, 4, 3);
        ctx.fillRect(s < 0 ? wx + 4 : wx, by - 3, 4, 2);
      } else if (down) {
        ctx.fillRect(wx, by, 8, 3);
        ctx.fillRect(s < 0 ? wx : wx + 4, by + 3, 4, 3);
      } else {
        ctx.fillRect(wx, by - 2, 8, 3);
        ctx.fillRect(s < 0 ? wx - 2 : wx + 8, by - 1, 2, 2);
      }
    }
    // eyes (crosses after a crash) and fangs
    if (dead) {
      ctx.fillStyle = '#f4f0ff';
      ctx.fillRect(x - 3, by - 2, 2, 2);
      ctx.fillRect(x + 1, by - 2, 2, 2);
    } else {
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(x - 2, by - 2, 1, 1);
      ctx.fillRect(x + 2, by - 2, 1, 1);
      ctx.fillStyle = '#f4f0ff';
      ctx.fillRect(x - 1, by + 2, 1, 1);
      ctx.fillRect(x + 1, by + 2, 1, 1);
    }
  }
}

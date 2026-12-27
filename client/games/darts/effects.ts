/**
 * The pixel celebrations of Darts (180, game shot, big fish, bust, bullseye, treble 20, three in a
 * bed, ton, bull, treble, double, miss), drawn into the low-resolution stage. Each one returns a
 * step function `(t) => alive` (t = seconds since the start). `at` is where the dart landed (stage
 * pixels) – some effects start there.
 */
import { Container, Graphics, Text } from '/vendor/pixi.mjs';
import type { DartsEffect } from '/shared/games/darts.js';

export const W = 480;
export const H = 270;

export const NEON = {
  pink: 0xff3fa4,
  cyan: 0x3ef2ff,
  yellow: 0xffe14d,
  gold: 0xffc23d,
  purple: 0xa45cff,
  green: 0x5dff7a,
  orange: 0xff8a3d,
  red: 0xff3b4f,
  white: 0xffffff,
  ink: 0x120726,
};
export const RAINBOW = [NEON.pink, NEON.orange, NEON.yellow, NEON.green, NEON.cyan, NEON.purple];

export type Step = (t: number) => boolean;

/** Pixel text (Press Start 2P) with a hard shadow. */
export function pixelText(
  s: string,
  size: number,
  color: number,
  shadow: number = NEON.ink,
): Container {
  const c = new Container();
  const style = {
    fontFamily: 'PressStart',
    fontSize: size,
    fill: shadow,
    align: 'center' as const,
  };
  const back = new Text({ text: s, style, resolution: 1 });
  const front = new Text({ text: s, style: { ...style, fill: color }, resolution: 1 });
  for (const tx of [back, front]) {
    tx.anchor.set(0.5);
    tx.roundPixels = true;
  }
  back.position.set(Math.max(1, size / 8), Math.max(1, size / 8));
  c.addChild(back, front);
  return c;
}

/** One text per letter (for waves and shatters); the line is fitted into `maxW` pixels. */
function letters(s: string, size: number, color: number, maxW = W - 24) {
  const sz = Math.min(size, Math.floor(maxW / Math.max(1, s.length)));
  const c = new Container();
  const parts = [...s].map((ch, i) => {
    const p = pixelText(ch, sz, color);
    p.x = (i - (s.length - 1) / 2) * sz;
    c.addChild(p);
    return p;
  });
  return { c, parts, size: sz };
}

const fill = (p: Container, color: number) => ((p.children[1] as Text).style.fill = color);
export const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const back = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
};

interface Particle {
  g: Graphics;
  vx: number;
  vy: number;
  life: number;
  spin: number;
}

/** A burst of pixel particles (confetti, sparks). Returns the step that moves them. */
export function particles(
  layer: Container,
  n: number,
  x: number,
  y: number,
  colors: number[],
  { speed = 160, size = 3, gravity = 260, up = 0.4, w = 0 } = {},
) {
  const ps: Particle[] = [];
  for (let i = 0; i < n; i++) {
    const g = new Graphics();
    const col = colors[i % colors.length];
    g.rect(-size / 2, -size / 2, w || size, size).fill(col);
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    g.position.set(x, y);
    layer.addChild(g);
    ps.push({
      g,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - speed * up,
      life: 1 + Math.random(),
      spin: (Math.random() - 0.5) * 12,
    });
  }
  let last = 0;
  return (t: number) => {
    const dt = Math.min(0.05, Math.max(0, t - last));
    last = t;
    for (const p of ps) {
      p.vy += gravity * dt;
      p.g.x += p.vx * dt;
      p.g.y += p.vy * dt;
      p.g.rotation += p.spin * dt;
      p.g.alpha = Math.max(0, 1 - t / (p.life * 1.6));
    }
  };
}

/** Confetti raining from the top for a while. */
function confettiRain(layer: Container, n: number, colors: number[]) {
  const ps = Array.from({ length: n }, (_, i) => {
    const g = new Graphics().rect(-1, -2, 3, 4).fill(colors[i % colors.length]);
    g.position.set(Math.random() * W, -10 - Math.random() * H);
    layer.addChild(g);
    return { g, v: 40 + Math.random() * 60, sway: Math.random() * 6, ph: Math.random() * 6 };
  });
  let last = 0;
  return (t: number) => {
    const dt = Math.min(0.05, Math.max(0, t - last));
    last = t;
    for (const p of ps) {
      p.g.y += p.v * dt;
      p.g.x += Math.sin(t * 4 + p.ph) * p.sway * dt * 6;
      p.g.rotation = Math.sin(t * 6 + p.ph);
      p.g.scale.x = Math.cos(t * 8 + p.ph);
    }
  };
}

/** Rays turning behind a title. */
function rays(layer: Container, x: number, y: number, colors: number[], n = 18) {
  const g = new Graphics();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = a0 + Math.PI / n;
    g.poly([
      0,
      0,
      Math.cos(a0) * 420,
      Math.sin(a0) * 420,
      Math.cos(a1) * 420,
      Math.sin(a1) * 420,
    ]).fill({ color: colors[i % colors.length], alpha: 0.3 });
  }
  g.position.set(x, y);
  layer.addChild(g);
  return g;
}

/** A rocket that rises and bursts (fireworks). */
function rockets(layer: Container, n: number, delay = 0.22) {
  return Array.from({ length: n }, (_, i) => {
    const x = 40 + ((i * 97) % (W - 80));
    const g = new Graphics().rect(-1, -3, 2, 6).fill(NEON.white);
    g.position.set(x, H + 10);
    layer.addChild(g);
    let boom: ((t: number) => void) | null = null;
    const top = 30 + ((i * 53) % 70);
    const at = i * delay;
    return (t: number) => {
      const lt = t - at;
      if (lt < 0) return;
      if (lt < 0.6) g.y = H + 10 - (H + 10 - top) * ease(lt / 0.6);
      else if (!boom) {
        g.visible = false;
        boom = particles(layer, 30, x, top, [RAINBOW[i % RAINBOW.length], NEON.white], {
          speed: 120,
          gravity: 60,
          size: 2,
          up: 0,
        });
      }
      boom?.(lt - 0.6);
    };
  });
}

/** A screen-wide flash that fades. */
function flash(layer: Container, color: number, alpha = 0.6) {
  const g = new Graphics().rect(0, 0, W, H).fill(color);
  g.alpha = alpha;
  layer.addChild(g);
  return (t: number) => {
    g.alpha = Math.max(0, alpha * (1 - t * 3));
  };
}

/** A pixel fish (the "big fish" – 170, the highest checkout). */
function fish(): Graphics {
  const g = new Graphics();
  const p = (x: number, y: number, w: number, h: number, c: number) =>
    g.rect(x * 3, y * 3, w * 3, h * 3).fill(c);
  p(-6, -3, 9, 6, NEON.cyan);
  p(-5, -4, 7, 1, NEON.cyan);
  p(-5, 3, 7, 1, NEON.cyan);
  p(-4, -1, 6, 3, 0x9ff8ff);
  p(3, -2, 1, 4, NEON.cyan);
  p(4, -4, 2, 3, NEON.purple);
  p(4, 1, 2, 3, NEON.purple);
  p(-5, -2, 1, 1, NEON.ink);
  p(-7, 0, 1, 1, NEON.pink);
  return g;
}

/** A score popping up at the dart (every dart): "T20", "5", "BULL". */
export function scorePop(layer: Container, text: string, x: number, y: number, color: number) {
  const tx = pixelText(text, 10, color);
  tx.position.set(x, y - 10);
  layer.addChild(tx);
  return (t: number) => {
    tx.y = y - 10 - ease(t / 0.5) * 14;
    tx.scale.set(t < 0.15 ? 0.5 + (t / 0.15) * 0.8 : Math.max(1, 1.3 - (t - 0.15) * 2));
    tx.alpha = t > 1.1 ? Math.max(0, 1 - (t - 1.1) * 3) : 1;
    if (t > 1.5) {
      tx.destroy({ children: true });
      return false;
    }
    return true;
  };
}

/** Starts an effect in `layer`. */
export function playEffect(
  layer: Container,
  kind: DartsEffect,
  label: string,
  at: [number, number],
  /** the camera is close on the dart: titles go to the lower third, out of its way */
  zoomed = false,
): Step {
  const cx = W / 2;
  const cy = zoomed ? H - 74 : H / 2 - 16;
  const root = new Container();
  layer.addChild(root);
  const done = (t: number, end: number) => {
    if (t < end) return true;
    root.destroy({ children: true });
    return false;
  };
  const fadeOut = (t: number, from: number) => (t > from ? Math.max(0, 1 - (t - from) * 2.5) : 1);

  switch (kind) {
    case 'oneEighty': {
      const r = rays(root, cx, cy, [NEON.yellow, NEON.pink, NEON.cyan]);
      const big = pixelText('180', 64, NEON.yellow, NEON.pink);
      big.position.set(cx, cy - 6);
      const { c, parts } = letters(label, 14, NEON.white);
      c.position.set(cx, Math.min(H - 14, cy + 50));
      root.addChild(big, c);
      const fl = flash(root, NEON.white, 0.8);
      const burst = particles(root, 60, cx, cy, RAINBOW, { speed: 260, size: 3 });
      const rain = confettiRain(root, 70, RAINBOW);
      return (t) => {
        fl(t);
        r.rotation = t * 0.7;
        r.alpha = Math.min(1, t * 3) * fadeOut(t, 3);
        big.scale.set(t < 0.35 ? 4 - back(t / 0.35) * 3 : 1 + Math.sin(t * 10) * 0.05);
        big.rotation = t < 0.35 ? (1 - t / 0.35) * -0.6 : Math.sin(t * 3) * 0.04;
        fill(big, RAINBOW[Math.floor(t * 10) % RAINBOW.length]);
        root.x = t < 0.6 ? Math.round((Math.random() - 0.5) * 8 * (1 - t / 0.6)) : 0;
        parts.forEach((p, i) => {
          const lt = t - 0.4 - i * 0.04;
          p.visible = lt > 0;
          p.y = lt > 0 ? Math.sin(t * 7 + i * 0.5) * 5 - Math.max(0, 0.2 - lt) * 60 : 0;
          fill(p, RAINBOW[(i + Math.floor(t * 8)) % RAINBOW.length]);
        });
        burst(t);
        rain(t);
        root.alpha = fadeOut(t, 3.1);
        return done(t, 3.5);
      };
    }
    case 'checkout':
    case 'bigFish': {
      const txt = pixelText(label, kind === 'bigFish' ? 22 : 30, NEON.gold, NEON.pink);
      txt.position.set(cx, cy);
      root.addChild(txt);
      const rs = rockets(root, 7);
      const rain = confettiRain(root, 50, [NEON.gold, NEON.yellow, NEON.white]);
      const f = kind === 'bigFish' ? fish() : null;
      if (f) {
        f.position.set(-40, cy + 50);
        root.addChild(f);
      }
      return (t) => {
        for (const r of rs) r(t);
        rain(t);
        txt.scale.set(t < 0.3 ? back(t / 0.3) : 1 + Math.sin(t * 6) * 0.04);
        if (f) {
          f.x = -40 + t * 170;
          f.y = cy + 50 + Math.sin(t * 7) * 10;
          f.rotation = Math.cos(t * 7) * 0.25;
        }
        root.alpha = fadeOut(t, 3.1);
        return done(t, 3.5);
      };
    }
    case 'bust': {
      const fl = flash(root, NEON.red, 0.55);
      const { c, parts, size } = letters(label, 40, NEON.red);
      c.position.set(cx, cy);
      root.addChild(c);
      const vel = parts.map(() => [(Math.random() - 0.5) * 120, -60 - Math.random() * 80]);
      return (t) => {
        fl(t);
        c.x = cx + (t < 0.7 ? Math.sin(t * 50) * 6 * (1 - t / 0.7) : 0);
        // the letters crack and fall apart
        parts.forEach((p, i) => {
          const lt = t - 1;
          const x0 = (i - (parts.length - 1) / 2) * size;
          if (lt <= 0) {
            p.position.set(x0, 0);
            return;
          }
          p.x = x0 + vel[i][0] * lt;
          p.y = vel[i][1] * lt + 300 * lt * lt;
          p.rotation = vel[i][0] * lt * 0.03;
        });
        return done(t, 2.4);
      };
    }
    case 'bullseye': {
      const rings = new Graphics();
      const txt = pixelText(label, 30, NEON.red, NEON.ink);
      txt.position.set(cx, cy + 10);
      root.addChild(rings, txt);
      const burst = particles(root, 40, at[0], at[1], [NEON.red, NEON.green, NEON.white], {
        speed: 200,
      });
      return (t) => {
        rings.clear();
        for (let i = 0; i < 4; i++) {
          const lt = t - i * 0.18;
          if (lt < 0) continue;
          const r = lt * 240;
          rings
            .circle(at[0], at[1], r)
            .stroke({ width: 3, color: i % 2 ? NEON.green : NEON.red, alpha: Math.max(0, 1 - lt) });
        }
        fill(txt, Math.floor(t * 8) % 2 ? NEON.red : NEON.green);
        txt.scale.set(t < 0.3 ? back(t / 0.3) : 1 + Math.sin(t * 8) * 0.05);
        burst(t);
        root.alpha = fadeOut(t, 3);
        return done(t, 3.4);
      };
    }
    case 'triple20': {
      const txt = pixelText(label, 28, NEON.orange, NEON.red);
      txt.position.set(cx, cy);
      root.addChild(txt);
      // flames rising from the dart
      const flames = Array.from({ length: 36 }, (_, i) => {
        const g = new Graphics().rect(-1, -1, 3, 3).fill(i % 3 ? NEON.orange : NEON.yellow);
        root.addChild(g);
        return { g, ph: Math.random(), dx: (Math.random() - 0.5) * 30 };
      });
      const burst = particles(root, 24, at[0], at[1], [NEON.yellow, NEON.orange], { speed: 150 });
      return (t) => {
        for (const f of flames) {
          const k = (t * 1.4 + f.ph) % 1;
          f.g.position.set(at[0] + f.dx * k, at[1] - k * 50);
          f.g.alpha = (1 - k) * fadeOut(t, 2.6);
        }
        burst(t);
        txt.scale.set(t < 0.3 ? back(t / 0.3) : 1);
        txt.y = cy + Math.sin(t * 6) * 3;
        root.alpha = fadeOut(t, 3);
        return done(t, 3.4);
      };
    }
    case 'bed': {
      const { c, parts } = letters(label, 20, NEON.cyan);
      c.position.set(cx, cy);
      root.addChild(c);
      const zs = Array.from({ length: 6 }, (_, i) => {
        const z = pixelText('z', 8 + (i % 3) * 3, NEON.white);
        root.addChild(z);
        return { z, ph: i / 6 };
      });
      return (t) => {
        parts.forEach((p, i) => {
          p.y = Math.sin(t * 5 + i * 0.4) * 6;
          fill(p, RAINBOW[(i + Math.floor(t * 6)) % RAINBOW.length]);
        });
        for (const { z, ph } of zs) {
          const k = (t * 0.6 + ph) % 1;
          z.position.set(at[0] + 8 + Math.sin(k * 6) * 6, at[1] - 6 - k * 40);
          z.alpha = 1 - k;
        }
        root.alpha = fadeOut(t, 3);
        return done(t, 3.4);
      };
    }
    case 'ton': {
      const txt = pixelText(label, 34, NEON.yellow, NEON.purple);
      txt.position.set(cx, cy);
      root.addChild(txt);
      const burst = particles(root, 40, cx, cy, [NEON.yellow, NEON.white, NEON.purple], {
        speed: 220,
      });
      return (t) => {
        txt.scale.set(t < 0.3 ? 3 - back(t / 0.3) * 2 : 1 + Math.sin(t * 9) * 0.04);
        burst(t);
        root.alpha = fadeOut(t, 2.8);
        return done(t, 3.2);
      };
    }
    case 'bull':
    case 'triple':
    case 'double': {
      const col = kind === 'triple' ? NEON.orange : kind === 'double' ? NEON.cyan : NEON.green;
      const txt = pixelText(label, 18, col, NEON.ink);
      const y = Math.max(30, at[1] - 34);
      root.addChild(txt);
      const burst = particles(root, 14, at[0], at[1], [col, NEON.white], { speed: 110, size: 2 });
      return (t) => {
        txt.position.set(Math.max(90, Math.min(W - 90, at[0])), y - ease(t / 0.4) * 6);
        txt.scale.set(t < 0.2 ? back(t / 0.2) : 1);
        burst(t);
        root.alpha = fadeOut(t, 1.2);
        return done(t, 1.6);
      };
    }
    case 'miss': {
      const txt = pixelText(label, 22, NEON.red, NEON.ink);
      txt.position.set(cx, cy);
      const puff = particles(root, 12, at[0], at[1], [0x8a7f9e, 0x5a5070], {
        speed: 60,
        gravity: -20,
        size: 4,
      });
      root.addChild(txt);
      return (t) => {
        txt.x = cx + (t < 0.8 ? Math.sin(t * 40) * 6 * (1 - t / 0.8) : 0);
        puff(t);
        root.alpha = fadeOut(t, 1.2);
        return done(t, 1.6);
      };
    }
    default:
      root.destroy();
      return () => false;
  }
}

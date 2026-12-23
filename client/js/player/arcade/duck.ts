/**
 * Tauchente – a duck with diving goggles races down a canal at night, seen from behind. Swipe left
 * or right to change between the three lanes, up to flutter over logs, down to dive under laundry;
 * barges only leave the way around them. Arrow keys on a keyboard.
 *
 * Every metre is a point, every firefly FIREFLY more. A bubble around the duck takes one crash.
 * What lies in the canal, and the timing it has to allow, is in duck-track.ts.
 */
import { t } from '../../common/i18n.js';
import {
  AGAIN_AFTER,
  W,
  H,
  clamp,
  disc,
  font,
  gameOverCard,
  rand,
  text,
  textBlock,
  type ArcadeHooks,
  type MiniGame,
} from './engine.js';
import {
  DIVE_TIME,
  FLUTTER_TIME,
  LANES,
  LANE_TIME,
  clears,
  createTrack,
  flutterHeight,
  speedAt,
  type Obstacle,
  type Pickup,
} from './duck-track.js';

/** points per firefly */
const FIREFLY = 5;

// the view: a point `z` metres ahead of the duck is drawn at scale FOCUS / (FOCUS + z)
const FOCUS = 7;
const HORIZON = 92;
/** where the water is on the screen at the duck (z = 0) */
const WATER = 268;
/** at the duck: pixels per lane, per metre of height, and from the middle to the quay */
const LANE_W = 50;
const UP_PX = 27;
const QUAY = 82;
const FAR = 85;
/** the nearest an object is drawn (closer it is behind the camera) */
const NEAR = -2.6;

/** pixels a finger moves until it is a swipe */
const SWIPE = 13;
/** a swipe up in the air still counts when the duck lands within this time */
const BUFFER = 0.18;
/** half the duck's length in metres, and how close (in lanes) it may get to an obstacle */
const DUCK_LEN = 0.3;
const TOUCH = 0.6;
/** seconds without crashes after the bubble burst */
const SAFE_TIME = 1.2;

type Dir = 'left' | 'right' | 'up' | 'down';
type Bit = { x: number; y: number; vx: number; vy: number; life: number; c: string };

const KEYS: Record<string, Dir> = {
  ArrowLeft: 'left',
  a: 'left',
  ArrowRight: 'right',
  d: 'right',
  ArrowUp: 'up',
  w: 'up',
  ' ': 'up',
  ArrowDown: 'down',
  s: 'down',
};

const scaleAt = (z: number) => FOCUS / (FOCUS + z);
const screenX = (lane: number, s: number) => W / 2 + (lane - 1) * LANE_W * s;
const screenY = (up: number, s: number) => HORIZON + (WATER - HORIZON) * s - up * UP_PX * s;

export function duck(hooks: ArcadeHooks): MiniGame {
  let state: 'ready' | 'play' | 'dying' | 'over' = 'ready';
  let track = createTrack();
  let obstacles: Obstacle[] = [];
  let pickups: Pickup[] = [];
  let bits: Bit[] = [];
  let dist = 0;
  let flies = 0;
  /** the lane the duck wants to be in, and where it is on the way there */
  let lane = 1;
  let x = 1;
  /** seconds into a flutter / left of a dive (0: neither) */
  let flutter = 0;
  let dive = 0;
  /** a dive from the air: falling, then diving */
  let dropping = false;
  let up = 0;
  /** how deep the duck is drawn, 0–1 */
  let depth = 0;
  let again = 0;
  let bubble = false;
  let safe = 0;
  let clock = 0;
  let overT = 0;
  let record = false;
  const stars = Array.from({ length: 34 }, () => ({
    x: rand(0, W),
    y: rand(0, HORIZON - 26),
    tw: rand(0, Math.PI * 2),
  }));
  // the old town at the end of the canal: roofs with a lit window here and there
  const roofs: { x: number; w: number; h: number; gable: boolean; lit: number }[] = [];
  for (let rx = -4; rx < W;) {
    const w = Math.round(rand(11, 20));
    roofs.push({ x: rx, w, h: rand(10, 25), gable: Math.random() < 0.6, lit: rand(0, 1) });
    rx += w;
  }

  const score = () => Math.floor(dist) + flies * FIREFLY;

  function reset() {
    track = createTrack();
    obstacles = [];
    pickups = [];
    bits = [];
    dist = flies = flutter = dive = up = depth = again = safe = 0;
    lane = x = 1;
    dropping = bubble = record = false;
    lay();
  }

  /** the canal up to the horizon, without what is behind the duck */
  function lay() {
    while (track.nextAt() < dist + FAR) {
      const r = track.row();
      obstacles.push(...r.obstacles);
      pickups.push(...r.pickups);
    }
    obstacles = obstacles.filter((o) => o.at + o.len > dist + NEAR);
    pickups = pickups.filter((p) => !p.taken && p.at > dist + NEAR);
  }

  function splash(n: number, colors: string[], power = 70) {
    const s = scaleAt(0);
    for (let i = 0; i < n; i++)
      bits.push({
        x: screenX(x, s) + rand(-8, 8),
        y: screenY(up, s) - 4,
        vx: rand(-power, power),
        vy: rand(-power * 1.6, -power * 0.3),
        life: rand(0.25, 0.6),
        c: colors[i % colors.length],
      });
  }
  const WET = ['#bdeef0', '#3ee0d0', '#f4f0ff'];

  function startFlutter() {
    flutter = 0.001;
    dive = again = 0;
    dropping = false;
    splash(6, WET);
  }

  function startDive() {
    dive = DIVE_TIME;
    dropping = false;
    splash(8, WET);
  }

  function act(dir: Dir) {
    if (state !== 'play') return;
    if (dir === 'left') lane = Math.max(0, lane - 1);
    else if (dir === 'right') lane = Math.min(LANES - 1, lane + 1);
    else if (dir === 'up') {
      if (up > 0) again = BUFFER;
      else startFlutter();
    } else if (up > 0) {
      dropping = true;
      flutter = again = 0;
    } else startDive();
  }

  /** a tap or key while no run is going: true if it started one */
  function begin(): boolean {
    if (state === 'over' && overT >= AGAIN_AFTER) reset();
    else if (state !== 'ready') return false;
    state = 'play';
    return true;
  }

  function crash() {
    if (safe > 0) return;
    if (bubble) {
      bubble = false;
      safe = SAFE_TIME;
      hooks.vibrate(40);
      splash(16, WET, 110);
      return;
    }
    state = 'dying';
    overT = 0;
    hooks.vibrate([80, 40, 80]);
    splash(18, ['#f4f0ff', '#c9bfe8', '#ffd23f'], 100);
  }

  function gameOver() {
    state = 'over';
    overT = 0;
    record = score() > hooks.best();
    if (score() > 0) hooks.report(score());
  }

  function moveDuck(dt: number) {
    const step = dt / LANE_TIME;
    x += clamp(lane - x, -step, step);
    if (flutter) {
      flutter += dt;
      up = flutterHeight(flutter);
      if (flutter >= FLUTTER_TIME) {
        flutter = up = 0;
        if (again > 0) startFlutter();
        else splash(6, WET, 50);
      }
    } else if (dropping) {
      up = Math.max(0, up - 15 * dt);
      if (!up) startDive();
    }
    again = Math.max(0, again - dt);
    dive = Math.max(0, dive - dt);
    safe = Math.max(0, safe - dt);
    depth = clamp(depth + (dive > 0.08 ? 9 : -9) * dt, 0, 1);
  }

  function collect() {
    for (const p of pickups) {
      if (p.taken || Math.abs(p.at - dist) > 0.8 || Math.abs(p.lane - x) > 0.5) continue;
      if (Math.abs(p.up - up) > 0.9) continue;
      p.taken = true;
      if (p.kind === 'firefly') {
        flies++;
        splash(3, ['#ffd23f', '#e6ff8a'], 40);
      } else {
        bubble = true;
        hooks.vibrate(20);
        splash(10, WET);
      }
    }
  }

  reset();

  let swipe: { id: number; x: number; y: number; done: Dir | null } | null = null;

  return {
    score,

    update(dt) {
      clock += dt;
      for (const b of bits) {
        b.vy += 320 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
      }
      bits = bits.filter((b) => b.life > 0);
      if (state === 'dying' || state === 'over') {
        overT += dt;
        if (state === 'dying' && overT > 0.6) gameOver();
        return;
      }
      if (state !== 'play') return;
      dist += speedAt(dist) * dt;
      moveDuck(dt);
      collect();
      const hit = obstacles.some(
        (o) =>
          o.at - dist < DUCK_LEN &&
          o.at + o.len - dist > -DUCK_LEN &&
          Math.abs(o.lane - x) < TOUCH &&
          !clears(o.kind, up, dive > 0),
      );
      if (hit) crash();
      lay();
    },

    draw(ctx) {
      drawSky(ctx);
      drawCanal(ctx);
      // from the horizon to the camera; the duck comes after everything that isn't past it yet
      const things: { z: number; past: boolean; draw: () => void }[] = [];
      for (const o of obstacles) {
        const z = o.at - dist;
        if (z < FAR) things.push({ z, past: z + o.len < 0, draw: () => drawObstacle(ctx, o, z) });
      }
      for (const p of pickups) {
        const z = p.at - dist;
        if (!p.taken && z < FAR) things.push({ z, past: z < 0, draw: () => drawPickup(ctx, p, z) });
      }
      for (let i = Math.ceil((dist + NEAR) / 7); i * 7 < dist + FAR; i++) {
        const z = i * 7 - dist;
        things.push({ z, past: false, draw: () => drawShore(ctx, i, z) });
      }
      things.sort((a, b) => b.z - a.z);
      for (const it of things) if (!it.past) it.draw();
      drawDuck(ctx);
      for (const it of things) if (it.past) it.draw();

      for (const b of bits) {
        ctx.fillStyle = b.c;
        ctx.fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
      }

      if (state === 'ready') {
        ctx.fillStyle = 'rgba(13, 8, 32, .7)';
        ctx.fillRect(0, 92, W, 118);
        text(ctx, t('arcade.duck.name'), W / 2, 108, { size: 12, color: '#3ee0d0' });
        textBlock(ctx, t('arcade.duck.help'), W / 2, 162, { size: 8 });
      } else if (state === 'over') gameOverCard(ctx, { score: score(), record, since: overT });
      else {
        drawFly(ctx, 10, 12, 1);
        ctx.font = font();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText(String(flies), 18, 13);
      }
    },

    down(px, py, id) {
      // the finger that starts the run may go straight on into a swipe
      begin();
      swipe = { id, x: px, y: py, done: null };
    },
    move(px, py, id) {
      if (!swipe || swipe.id !== id) return;
      const dx = px - swipe.x;
      const dy = py - swipe.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      const dir: Dir =
        Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      // one long swipe is one move; the same finger turning another way is the next
      if (dir !== swipe.done) act(dir);
      swipe = { id, x: px, y: py, done: dir };
    },
    up(_x, _y, id) {
      if (swipe?.id === id) swipe = null;
    },
    key(key, down) {
      const dir = KEYS[key.length === 1 ? key.toLowerCase() : key];
      if (!down || (!dir && key !== 'Enter')) return;
      if (!begin() && dir) act(dir);
    },
    leave() {
      // a run that is cut short still counts
      if ((state === 'play' || state === 'dying') && score() > hooks.best()) hooks.report(score());
    },
  };

  // ------------------------------------------------------------------ the canal

  function drawSky(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#1b1238';
    ctx.fillRect(0, 0, W, HORIZON);
    ctx.fillStyle = '#2e1d55';
    ctx.fillRect(0, 42, W, HORIZON - 42);
    ctx.fillStyle = '#4a2a68';
    ctx.fillRect(0, 68, W, HORIZON - 68);
    for (const s of stars) {
      ctx.fillStyle = Math.sin(clock * 2 + s.tw) > -0.4 ? '#c9bfe8' : '#52408f';
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    disc(ctx, 142, 28, 11, '#ffe9b0');
    disc(ctx, 138, 25, 3, '#f0cf88');
    disc(ctx, 146, 32, 2, '#f0cf88');
    for (const r of roofs) {
      const y = Math.round(HORIZON - r.h);
      ctx.fillStyle = '#20143f';
      ctx.fillRect(r.x, y, r.w, HORIZON - y);
      if (r.gable) for (let i = 1; i * 2 < r.w; i++) ctx.fillRect(r.x + i, y - i, r.w - 2 * i, 1);
      if (r.lit > 0.4) {
        ctx.fillStyle = '#ffb84a';
        ctx.fillRect(r.x + 3 + Math.floor(r.lit * 4), y + 4, 2, 3);
      }
    }
  }

  /** line by line from the horizon down: grass, quay wall and water with waves that come closer */
  function drawCanal(ctx: CanvasRenderingContext2D) {
    for (let y = HORIZON; y < H; y++) {
      const s = Math.max((y - HORIZON + 0.5) / (WATER - HORIZON), 0.004);
      const at = dist + FOCUS / s - FOCUS;
      const near = s > 0.07;
      const half = Math.round(QUAY * s);
      const rim = Math.max(1, Math.round(9 * s));
      ctx.fillStyle = near && Math.floor(at / 4) % 2 ? '#1d4a3a' : '#1a4234';
      ctx.fillRect(0, y, W, 1);
      ctx.fillStyle = near && Math.floor(at / 2) % 2 ? '#8a7cc0' : '#7566ab';
      ctx.fillRect(W / 2 - half - rim, y, 2 * (half + rim), 1);
      ctx.fillStyle = near && Math.floor(at / 3) % 2 ? '#14606c' : '#115462';
      ctx.fillRect(W / 2 - half, y, 2 * half, 1);
      // glints between the lanes
      if (near && Math.floor(at / 1.5) % 3 === 0) {
        ctx.fillStyle = '#2a8d94';
        const w = Math.max(1, Math.round(3 * s));
        for (const l of [0.5, 1.5]) ctx.fillRect(Math.round(screenX(l, s) - w / 2), y, w, 1);
      }
    }
    // the moon on the water
    ctx.fillStyle = 'rgba(255, 233, 176, .28)';
    for (let i = 0; i < 9; i++) {
      const w = 5 + ((i * 5) % 7);
      const sway = Math.sin(clock * 2 + i) * 2;
      ctx.fillRect(Math.round(W / 2 + 2 - w / 2 + sway), HORIZON + 8 + i * 7, w, 1);
    }
  }

  /** what stands on the banks: lamps, reeds and little trees, the same at the same place */
  function drawShore(ctx: CanvasRenderingContext2D, i: number, z: number) {
    const s = scaleAt(z);
    const y = screenY(0, s);
    const box = boxAt(ctx, s, y);
    for (const side of [-1, 1]) {
      const kind = (((i * 7 + side * 3) % 5) + 5) % 5;
      const cx = W / 2 + side * (QUAY + 20) * s;
      if (kind === 0) {
        box(cx, 0, 3, 62, '#0d0820');
        box(cx - side * 5, 58, 12, 3, '#0d0820');
        box(cx - side * 9, 48, 8, 10, '#ffd98a');
      } else if (kind === 1 || kind === 3) {
        for (let k = -2; k <= 2; k++) {
          const h = 15 + ((k * k * 5) % 9);
          box(cx + k * 5 * s, 0, 2, h, '#3f9e2c');
          box(cx + k * 5 * s, h, 3, 6, '#6b3f22');
        }
      } else if (kind === 2) {
        box(cx + side * 12 * s, 0, 6, 22, '#4a2c1a');
        box(cx + side * 12 * s, 18, 38, 24, '#17503a');
        box(cx + side * 12 * s, 38, 26, 14, '#20694a');
      }
    }
  }

  /** draws boxes standing at one depth: x on the screen, the rest in pixels at the duck */
  function boxAt(ctx: CanvasRenderingContext2D, s: number, ground: number) {
    return (cx: number, from: number, w: number, h: number, color: string) => {
      const top = Math.round(ground - (from + h) * s);
      const left = Math.round(cx - (w * s) / 2);
      ctx.fillStyle = color;
      ctx.fillRect(
        left,
        top,
        Math.max(1, Math.round(cx + (w * s) / 2) - left),
        Math.max(1, Math.round(ground - from * s) - top),
      );
    };
  }

  // ------------------------------------------------------------------ obstacles and pickups

  function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, z: number) {
    const s = scaleAt(Math.max(z, NEAR));
    const cx = screenX(o.lane, s);
    const box = boxAt(ctx, s, screenY(0, s));
    if (o.kind === 'log') {
      box(cx, -3, 48, 3, '#2a8d94');
      box(cx, 0, 46, 15, '#2a1208');
      box(cx, 1, 44, 13, '#a0663a');
      box(cx, 10, 44, 3, '#c98a52');
      box(cx - 6 * s, 5, 18, 2, '#6b3f22');
      for (const side of [-1, 1]) {
        box(cx + side * 19 * s, 1, 8, 13, '#e8c08a');
        box(cx + side * 19 * s, 5, 4, 5, '#a0663a');
      }
    } else if (o.kind === 'laundry') {
      for (const side of [-1, 1]) box(cx + side * 23 * s, 0, 3, 66, '#c9bfe8');
      box(cx, 61, 46, 2, '#f4f0ff');
      const colors = ['#ff4f9a', '#ffd23f', '#f4f0ff', '#ff9a3c', '#b36bff'];
      const c = colors[Math.floor(o.at + o.lane) % colors.length];
      const sway = Math.sin(clock * 3 + o.at) * 1.5 * s;
      // a shirt and a pair of long johns
      box(cx - 11 * s + sway, 20, 15, 41, c);
      box(cx - 11 * s + sway, 47, 21, 12, c);
      box(cx - 11 * s + sway, 20, 15, 3, 'rgba(13, 8, 32, .3)');
      const d = colors[Math.floor(o.at + o.lane + 2) % colors.length];
      box(cx + 11 * s + sway, 42, 17, 19, d);
      box(cx + 6 * s + sway, 18, 7, 25, d);
      box(cx + 16 * s + sway, 18, 7, 25, d);
    } else drawBarge(ctx, o, z);
  }

  /** a round-bellied barge full of pumpkins, from its stern to its bow far ahead */
  function drawBarge(ctx: CanvasRenderingContext2D, o: Obstacle, z: number) {
    const HULL = 24;
    const at = (metres: number) => scaleAt(Math.max(z + metres, NEAR));
    const point = (side: number, half: number, height: number, s: number): [number, number] => [
      screenX(o.lane, s) + side * half * s,
      screenY(0, s) - height * s,
    ];
    const shape = (color: string, pts: [number, number][]) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [px, py] of pts) ctx.lineTo(Math.round(px), Math.round(py));
      ctx.fill();
    };
    const stern = at(0);
    const bow = at(o.len);
    // the hull bulges from the water line to the rail, and the rails meet at the bow
    for (const side of [-1, 1])
      shape('#1d3f8a', [
        point(side, 15, 0, stern),
        point(side, 22, HULL, stern),
        point(side, 5, HULL + 4, bow),
        point(side, 3, 0, bow),
      ]);
    shape('#6b3f22', [
      point(-1, 22, HULL, stern),
      point(1, 22, HULL, stern),
      point(1, 5, HULL + 4, bow),
      point(-1, 5, HULL + 4, bow),
    ]);
    // the load, from the bow to the stern
    for (let m = o.len - 1.5; m > 0; m -= 1.5) {
      if (z + m < NEAR) break;
      const s = at(m);
      const wide = m > o.len / 2 ? [0] : [-9, 9, 0];
      for (const dx of wide) {
        const px = screenX(o.lane, s) + dx * s;
        const py = screenY(0, s) - (HULL + (dx ? 4 : 11)) * s;
        disc(ctx, px, py, 8.5 * s, '#8a3f10');
        disc(ctx, px, py, 7.5 * s, '#ff9a3c');
        ctx.fillStyle = '#c96a1c';
        ctx.fillRect(Math.round(px - 3 * s), Math.round(py - 5 * s), Math.ceil(s), 10 * s);
        ctx.fillRect(Math.round(px + 2 * s), Math.round(py - 5 * s), Math.ceil(s), 10 * s);
        ctx.fillStyle = '#3f9e2c';
        ctx.fillRect(Math.round(px - s), Math.round(py - 10 * s), Math.ceil(2 * s), 3 * s);
      }
    }
    // the stern with its white rail, a life ring and a lantern on a pole
    const belly = (grow: number, color: string) =>
      shape(color, [
        point(-1, 11 + grow, -grow, stern),
        point(-1, 19 + grow, 9, stern),
        point(-1, 22 + grow, HULL + grow, stern),
        point(1, 22 + grow, HULL + grow, stern),
        point(1, 19 + grow, 9, stern),
        point(1, 11 + grow, -grow, stern),
      ]);
    belly(1, '#0d0820');
    belly(0, '#4a8cff');
    const cx = screenX(o.lane, stern);
    const ground = screenY(0, stern);
    const box = boxAt(ctx, stern, ground);
    box(cx, HULL - 3, 44, 4, '#f4f0ff');
    disc(ctx, cx, ground - 11 * stern, 7.5 * stern, '#f4f0ff');
    disc(ctx, cx, ground - 11 * stern, 6 * stern, '#ff4f9a');
    disc(ctx, cx, ground - 11 * stern, 3 * stern, '#1d3f8a');
    box(cx + 17 * stern, HULL, 2, 26, '#0d0820');
    box(cx + 17 * stern, HULL + 20, 7, 8, '#ffd98a');
    box(cx, -2, 34, 3, '#bdeef0');
  }

  function drawPickup(ctx: CanvasRenderingContext2D, p: Pickup, z: number) {
    const s = scaleAt(Math.max(z, NEAR));
    const px = screenX(p.lane, s);
    const py = screenY(p.up + 0.45, s) + Math.sin(clock * 5 + p.at) * 2 * s;
    if (p.kind === 'firefly') drawFly(ctx, px, py, s);
    else drawBubble(ctx, px, py - 4 * s, 11 * s);
  }

  function drawFly(ctx: CanvasRenderingContext2D, px: number, py: number, s: number) {
    disc(ctx, px, py, 6 * s, 'rgba(230, 255, 138, .25)');
    disc(ctx, px, py, Math.max(0.8, 3.2 * s), '#ffd23f');
    if (s > 0.35) disc(ctx, px, py, 1.6 * s, '#fffbd0');
  }

  function drawBubble(ctx: CanvasRenderingContext2D, px: number, py: number, r: number) {
    disc(ctx, px, py, r, 'rgba(189, 238, 240, .22)');
    ctx.strokeStyle = '#bdeef0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(Math.round(px), Math.round(py), r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f4f0ff';
    ctx.fillRect(Math.round(px - r * 0.5), Math.round(py - r * 0.6), 2, 2);
  }

  // ------------------------------------------------------------------ the duck

  /** seen from behind: tail, back, green head with the strap of its goggles, wings in the air */
  function drawDuck(ctx: CanvasRenderingContext2D) {
    if (state === 'over' || (safe > 0 && Math.floor(clock * 14) % 2)) return;
    const cx = Math.round(screenX(x, 1));
    const water = WATER;
    // a shadow on the water shows where the duck comes down
    if (up > 0.1) {
      ctx.fillStyle = 'rgba(13, 8, 32, .35)';
      ctx.fillRect(cx - 9, water - 2, 18, 4);
    }
    const bob = up > 0 || state === 'dying' ? 0 : Math.round(Math.sin(clock * 6));
    const y = Math.round(water - up * UP_PX + depth * 26) + bob;
    const lean = clamp(Math.round((lane - x) * 6), -4, 4);
    const px = (dx: number, dy: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(cx + dx, y + dy, w, h);
    };
    ctx.save();
    if (up <= 0) {
      // only what is above the water line is seen
      ctx.beginPath();
      ctx.rect(0, 0, W, water + 1);
      ctx.clip();
    }
    if (state === 'dying') {
      ctx.translate(cx, y - 10);
      ctx.rotate(overT * 9);
      ctx.translate(-cx, -(y - 10));
    }
    if (up > 0) {
      // flapping wings and the feet
      const high = Math.floor(clock * 16) % 2 === 0;
      for (const side of [-1, 1]) {
        const wx = side < 0 ? -23 : 11;
        px(wx - 1, high ? -22 : -9, 14, 7, '#0d0820');
        px(wx, high ? -21 : -8, 12, 5, '#c9bfe8');
        px(side < 0 ? -5 : 2, 1, 3, 4, '#ff9a3c');
      }
    }
    // body with an outline, folded wings and the tail
    px(-12, -13, 24, 13, '#0d0820');
    px(-10, -15, 20, 16, '#0d0820');
    px(-11, -12, 22, 11, '#f4f0ff');
    px(-9, -14, 18, 14, '#f4f0ff');
    px(-11, -10, 5, 8, '#c9bfe8');
    px(6, -10, 5, 8, '#c9bfe8');
    px(-3, -9, 6, 5, '#c9bfe8');
    px(-2, -11, 4, 3, '#8a7cc0');
    // head, neck ring and the strap of the goggles
    px(-6 + lean, -29, 12, 16, '#0d0820');
    px(-5 + lean, -28, 10, 13, '#3f9e2c');
    px(-4 + lean, -28, 5, 2, '#6fdc4a');
    px(-5 + lean, -15, 10, 2, '#f4f0ff');
    px(-6 + lean, -24, 12, 3, '#ff4f9a');
    px(-1 + lean, -25, 3, 5, '#ffd23f');
    if (lean) px(lean < 0 ? lean - 9 : lean + 5, -21, 4, 3, '#ff9a3c');
    ctx.restore();

    if (bubble) drawBubble(ctx, cx, y - 13, 21);
    if (up <= 0) {
      // the wake; over a dive only rings and air bubbles
      ctx.fillStyle = '#bdeef0';
      const w = 13 + (Math.floor(clock * 8) % 3);
      ctx.fillRect(cx - w, water, w * 2, 1);
      ctx.fillRect(cx - w - 4, water + 4, 7, 1);
      ctx.fillRect(cx + w - 3, water + 4, 7, 1);
      if (depth > 0.6)
        for (let i = 0; i < 3; i++) {
          const k = (clock * 3 + i / 3) % 1;
          ctx.fillRect(cx - 6 + i * 5, Math.round(water - 2 - k * 9), 2, 2);
        }
    }
  }
}

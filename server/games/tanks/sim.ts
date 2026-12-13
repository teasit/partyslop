/**
 * Panzerschlacht: the simulation of one volley. Every shot of the turn starts at the same moment;
 * the projectiles fly together (60 steps per second), explode in the order they land, carve the
 * ground, hurt tanks and open crates. Plain state in, a Volley (paths + timed events) out – no
 * timers, no I/O. The TV replays the volley from the paths and events.
 */
import {
  addDirt,
  carve,
  damageAt,
  launch,
  gunSide,
  muzzle,
  surfAt,
  tankY,
  BOUNCES,
  CLUSTER,
  CRATE_R,
  FRAME_EVERY,
  GRAVITY,
  H,
  MAX_HP,
  MAX_VOLLEY_MS,
  REPAIR_HP,
  ROLL_MS,
  ROLL_SPEED,
  SIM_DT,
  SPECIALS,
  TANK_CY,
  TANK_R,
  TRIPLE_SPREAD,
  W,
  WEAPON,
  WIND_ACC,
  type Gift,
  type Special,
  type Shot,
  type Volley,
  type VolleyEvent,
  type WeaponId,
} from '../../../shared/games/tanks.ts';

export interface SimTank {
  pid: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  team: number | null;
  ammo: Record<WeaponId, number>;
}

export interface SimCrate {
  id: number;
  x: number;
  y: number;
}

export interface Fire {
  pid: string;
  w: WeaponId;
  angle: number;
  power: number;
}

/** What one explosion did (for achievements and points). */
export interface BoomInfo {
  pid: string;
  shot: number;
  x: number;
  y: number;
  /** pid → damage */
  hits: Map<string, number>;
  kills: string[];
  direct: string | null;
}

export interface SimResult {
  volley: Volley;
  booms: BoomInfo[];
}

interface Proj {
  id: number;
  pid: string;
  w: WeaponId | 'bomblet';
  x: number;
  y: number;
  vx: number;
  vy: number;
  step0: number;
  shot: Shot;
  bounces: number;
  /** roller: rolling along the ground (direction) */
  roll: number;
  rollUntil: number;
  done: boolean;
}

/** own shells can't hit their own tank during the first steps (they leave the barrel) */
const ARM_STEPS = 8;

/**
 * Fires all shots at once. Mutates `surf`, the tanks (x/y settle, hp, alive) and `crates`
 * (picked up ones are removed); `gifts` decides what a crate holds.
 */
export function simulate(
  surf: Int16Array,
  tanks: SimTank[],
  crates: SimCrate[],
  wind: number,
  fires: Fire[],
  { id = 1, gift = (() => 'repair') as () => Gift } = {},
): SimResult {
  const events: VolleyEvent[] = [];
  const shots: Shot[] = [];
  const booms: BoomInfo[] = [];
  const projs: Proj[] = [];
  let nextId = 1;
  const byPid = new Map(tanks.map((t) => [t.pid, t]));

  const spawn = (
    pid: string,
    w: Proj['w'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    step: number,
  ) => {
    const shot: Shot = {
      id: nextId++,
      pid,
      w,
      t0: Math.round(step * SIM_DT * 1000),
      pts: [Math.round(x * 10), Math.round(y * 10)],
    };
    shots.push(shot);
    projs.push({
      id: shot.id,
      pid,
      w,
      x,
      y,
      vx,
      vy,
      step0: step,
      shot,
      bounces: 0,
      roll: 0,
      rollUntil: 0,
      done: false,
    });
  };

  for (const f of fires) {
    const t = byPid.get(f.pid);
    if (!t || !t.alive) continue;
    const angles =
      f.w === 'triple' ? [f.angle - TRIPLE_SPREAD, f.angle, f.angle + TRIPLE_SPREAD] : [f.angle];
    // the fanned shells of a triple leave the same barrel (the side of the aimed angle)
    const side = gunSide(f.angle);
    for (const a of angles) {
      const [mx, my] = muzzle(t.x, t.y, a, side);
      const [vx, vy] = launch(a, f.power);
      spawn(f.pid, f.w, mx, my, vx, vy, 0);
    }
  }

  const ms = (step: number) => Math.round(step * SIM_DT * 1000);

  /** tanks land on the ground again after it changed */
  const settle = () => {
    for (const t of tanks) if (t.alive) t.y = tankY(surf, t.x);
  };

  const explode = (p: Proj, step: number, direct: string | null) => {
    p.done = true;
    const def = WEAPON[p.w];
    const t = ms(step);
    const x = Math.round(p.x * 10) / 10,
      y = Math.round(p.y * 10) / 10;
    if (p.w === 'dirt') {
      events.push({ t, e: 'boom', shot: p.id, pid: p.pid, w: p.w, x, y, r: def.r, dirt: true });
      addDirt(surf, p.x, p.y, def.r);
      settle();
      return;
    }
    events.push({ t, e: 'boom', shot: p.id, pid: p.pid, w: p.w, x, y, r: def.r });
    const info: BoomInfo = {
      pid: p.pid,
      shot: p.id,
      x: p.x,
      y: p.y,
      hits: new Map(),
      kills: [],
      direct,
    };
    for (const tk of tanks) {
      if (!tk.alive) continue;
      const d = direct === tk.pid ? 0 : Math.hypot(tk.x - p.x, tk.y - TANK_CY - p.y);
      let dmg = damageAt(def, d);
      if (direct === tk.pid) dmg += 6;
      if (!dmg) continue;
      dmg = Math.min(dmg, tk.hp);
      tk.hp -= dmg;
      info.hits.set(tk.pid, dmg);
      events.push({
        t,
        e: 'hit',
        pid: tk.pid,
        by: p.pid,
        dmg,
        hp: tk.hp,
        direct: direct === tk.pid,
      });
      if (tk.hp <= 0) {
        tk.alive = false;
        info.kills.push(tk.pid);
        events.push({ t, e: 'die', pid: tk.pid, by: p.pid });
      }
    }
    for (let i = crates.length - 1; i >= 0; i--) {
      const c = crates[i];
      if (Math.hypot(c.x - p.x, c.y - 4 - p.y) > def.r + CRATE_R) continue;
      crates.splice(i, 1);
      const g = gift();
      const owner = byPid.get(p.pid);
      if (owner) {
        if (g === 'repair') {
          if (owner.alive) owner.hp = Math.min(MAX_HP, owner.hp + REPAIR_HP);
        } else owner.ammo[g] = Math.max(0, owner.ammo[g]) + 1;
      }
      events.push({ t, e: 'crate', id: c.id, pid: p.pid, gift: g });
    }
    carve(surf, p.x, p.y, def.r);
    settle();
    for (const c of crates) c.y = surfAt(surf, c.x);
    booms.push(info);
  };

  /** the tank a projectile at (x, y) touches (not its own one while it leaves the barrel) */
  const touching = (p: Proj, step: number, extra = 0): string | null => {
    for (const tk of tanks) {
      if (!tk.alive) continue;
      if (tk.pid === p.pid && step - p.step0 < ARM_STEPS && p.w !== 'bomblet') continue;
      if (Math.hypot(tk.x - p.x, tk.y - TANK_CY - p.y) <= TANK_R + extra) return tk.pid;
    }
    return null;
  };

  const maxSteps = Math.ceil(MAX_VOLLEY_MS / 1000 / SIM_DT);
  let step = 0;
  let lastStep = 0;
  for (step = 1; step <= maxSteps; step++) {
    let active = false;
    // a projectile spawned in this step (bomblets) moves from the next one on
    for (const p of [...projs]) {
      if (p.done || p.step0 >= step) {
        if (!p.done) active = true;
        continue;
      }
      active = true;
      if (p.roll) {
        // rolling: along the surface, down slopes freely, up only gentle ones
        const nx = p.x + p.roll * ROLL_SPEED * SIM_DT;
        const ny = surfAt(surf, nx) - 2;
        if (nx < 0 || nx >= W || ny < p.y - 3 || step >= p.rollUntil) {
          explode(p, step, null);
        } else {
          p.x = nx;
          p.y = ny;
          const hit = touching(p, step, 2);
          if (hit) explode(p, step, hit);
        }
      } else {
        const vy0 = p.vy;
        p.vx += wind * WIND_ACC * SIM_DT;
        p.vy += GRAVITY * SIM_DT;
        p.x += p.vx * SIM_DT;
        p.y += p.vy * SIM_DT;
        if (p.x < 0 || p.x >= W || p.y >= H) {
          p.done = true;
        } else {
          const hit = touching(p, step);
          if (hit) explode(p, step, hit);
          else if (p.y >= surfAt(surf, p.x)) {
            if (p.w === 'bouncer' && p.bounces < BOUNCES) {
              // bounce off the slope, losing some speed
              const xi = Math.floor(p.x);
              const dy = surfAt(surf, xi + 2) - surfAt(surf, xi - 2);
              const len = Math.hypot(4, dy);
              const nx = dy / len,
                ny = -4 / len;
              const dot = p.vx * nx + p.vy * ny;
              p.vx = (p.vx - 2 * dot * nx) * 0.7;
              p.vy = (p.vy - 2 * dot * ny) * 0.6;
              p.y = surfAt(surf, p.x) - 1;
              p.bounces++;
              events.push({ t: ms(step), e: 'bounce', x: Math.round(p.x), y: Math.round(p.y) });
            } else if (p.w === 'roller') {
              p.roll = p.vx < 0 ? -1 : 1;
              p.rollUntil = step + Math.ceil(ROLL_MS / 1000 / SIM_DT);
              p.y = surfAt(surf, p.x) - 2;
            } else explode(p, step, null);
          } else if (p.w === 'cluster' && vy0 < 0 && p.vy >= 0) {
            // the top of the arc: split into bomblets
            p.done = true;
            events.push({ t: ms(step), e: 'split', x: Math.round(p.x), y: Math.round(p.y) });
            for (let k = 0; k < CLUSTER; k++) {
              const spread = (k - (CLUSTER - 1) / 2) * 28;
              spawn(p.pid, 'bomblet', p.x, p.y, p.vx + spread, -20 - Math.abs(spread) * 0.3, step);
            }
          }
        }
      }
      if ((step - p.step0) % FRAME_EVERY === 0 || p.done)
        p.shot.pts.push(Math.round(p.x * 10), Math.round(p.y * 10));
      if (p.done) lastStep = Math.max(lastStep, step);
    }
    if (!active) break;
  }
  // anything still flying when the time is up just vanishes
  for (const p of projs)
    if (!p.done) {
      p.done = true;
      lastStep = step;
    }
  events.sort((a, b) => a.t - b.t);
  return { volley: { id, dur: ms(lastStep), shots, events }, booms };
}

/** What a crate holds: a random enabled special (or a repair). */
export function crateGift(enabled: readonly Special[], r: () => number): Gift {
  const pool: Gift[] = [
    ...SPECIALS.filter((k) => enabled.includes(k) && k !== 'nuke'),
    'repair',
    'repair',
  ];
  if (enabled.includes('nuke') && r() < 0.12) return 'nuke';
  return pool[Math.floor(r() * pool.length)];
}

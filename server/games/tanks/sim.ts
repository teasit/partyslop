/**
 * Panzerschlacht: the simulation of one volley. Every shot of the turn starts at the same moment;
 * the projectiles fly together (60 steps per second), explode in the order they land, carve the
 * ground, let the fluids flow, hurt tanks and open crates; fuel and ammunition nearby go off, too. The strikes from above (bombers, the
 * Sonnenauge laser, the glass dome), the teleport and the hook happen on the same clock. Plain
 * state in, a Volley (paths + timed events) out – no timers, no I/O. The TV replays the volley
 * from the paths and events (applying the same changes to its copy of the ground).
 */
import {
  addDirt,
  bomberRun,
  BOMBS,
  BOMB_GAP,
  carve,
  cellAt,
  boomOf,
  crateFall,
  explosivesIn,
  removeThing,
  thingMiddle,
  damageAt,
  dropAt,
  gunSide,
  placeDome,
  settleWorld,
  settleTank,
  shotFrom,
  solidAt,
  stand,
  tankCenter,
  touchesCrate,
  upAt,
  BEAM_MS,
  BOUNCES,
  BUNKER_PEN,
  BUNKER_RX,
  CLUSTER,
  CRATE_R,
  DOME_DRIFT,
  DOME_MS,
  FLUID,
  FRAME_EVERY,
  FRAME_MS,
  GRAVITY,
  MAX_VOLLEY_MS,
  PLANE_V,
  PLANE_Y,
  PULL_SPEED,
  REPAIR_HP,
  ROCK,
  ROLL_MS,
  ROLL_SPEED,
  SIM_DT,
  TANK_R,
  TELE_MS,
  TRIPLE_SPREAD,
  WEAPON,
  WIND_ACC,
  type Gift,
  type ProjKind,
  type Shot,
  type Special,
  type Volley,
  type VolleyEvent,
  type WeaponId,
  type World,
} from '../../../shared/games/tanks.ts';

export interface SimTank {
  pid: string;
  x: number;
  y: number;
  rot: number;
  hp: number;
  /** its armour at the start of the round (a repair fills it up to here) */
  maxHp: number;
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
  /** the marked spot (strikes from above, teleport) and the bomber's direction */
  tx?: number;
  ty?: number;
  dir?: number;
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
  /** tanks lost to a fluid or the void (pid → who caused it, if anybody) */
  lost: Map<string, string | null>;
}

interface Proj {
  id: number;
  pid: string;
  w: ProjKind;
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
  /** bunker buster: drilled so far (px), and where it entered the ground */
  drilled: number;
  entry: [number, number] | null;
  done: boolean;
}

/** something that happens at a step of the volley (bomb release, laser strike, dome landing …) */
interface Action {
  step: number;
  run: () => void;
}

/** own shells can't hit their own tank during the first steps (they leave the barrel) */
const ARM_STEPS = 8;
/** a thing that an explosion touched goes off after this many steps */
const FUSE_STEPS = 14;

export interface SimOptions {
  id?: number;
  gift?: () => Gift;
}

/**
 * Fires all shots at once. Mutates the world (ground and fluids), the tanks (pose, hp, alive) and
 * `crates` (picked up or lost ones are removed); `gift` decides what a crate holds.
 */
export function simulate(
  world: World,
  tanks: SimTank[],
  crates: SimCrate[],
  wind: number,
  fires: Fire[],
  { id = 1, gift = () => 'repair' }: SimOptions = {},
): SimResult {
  const events: VolleyEvent[] = [];
  const shots: Shot[] = [];
  const booms: BoomInfo[] = [];
  const projs: Proj[] = [];
  const actions: Action[] = [];
  const lost = new Map<string, string | null>();
  let nextId = 1;
  const byPid = new Map(tanks.map((t) => [t.pid, t]));
  const radial = world.planets.length > 0;
  const ms = (step: number) => Math.round(step * SIM_DT * 1000);
  const stepOf = (msT: number) => Math.max(1, Math.round(msT / 1000 / SIM_DT));
  let lastStep = 0;
  const busyUntil = (step: number) => (lastStep = Math.max(lastStep, step));

  const spawn = (
    pid: string,
    w: ProjKind,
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
      t0: ms(step),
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
      drilled: 0,
      entry: null,
      done: false,
    });
  };

  /** who caused the latest change of the ground (a tank lost to it is theirs) */
  let culprit: string | null = null;

  /** tanks and crates after the ground changed: they fall, sink or fall out of the field */
  const settle = (step: number) => {
    const t = ms(step);
    for (const tk of tanks) {
      if (!tk.alive) continue;
      const s = settleTank(world, tk);
      const moved = Math.abs(s.x - tk.x) > 0.05 || Math.abs(s.y - tk.y) > 0.05 || s.rot !== tk.rot;
      tk.x = s.x;
      tk.y = s.y;
      tk.rot = s.rot;
      if (moved)
        events.push({
          t,
          e: 'move',
          pid: tk.pid,
          x: Math.round(tk.x * 10) / 10,
          y: Math.round(tk.y * 10) / 10,
          rot: tk.rot,
        });
      if (s.dead) {
        tk.alive = false;
        tk.hp = 0;
        lost.set(tk.pid, culprit);
        events.push({ t, e: 'die', pid: tk.pid, by: culprit ?? tk.pid, how: s.dead });
      }
    }
    for (let i = crates.length - 1; i >= 0; i--) {
      const y = crateFall(world, crates[i].x, crates[i].y);
      if (y === null) crates.splice(i, 1);
      else crates[i].y = y;
    }
    // landed on a crate (fell, teleported, pulled there, or the crate fell onto it): it's theirs
    for (const tk of tanks) {
      if (!tk.alive) continue;
      for (const c of pickUp(tk, crates)) {
        const g = gift();
        openCrate(tk, g);
        events.push({ t, e: 'crate', id: c.id, pid: tk.pid, gift: g });
      }
    }
  };

  /** the ground changed: things fall, fluids flow, tanks and crates follow */
  const changed = (step: number) => {
    settleWorld(world);
    settle(step);
  };

  /** things about to go off */
  const fused = new Set<number>();
  const goOff = (index: number, pid: string, now: number) => {
    const boom = boomOf(world.things[index].k);
    const at = thingMiddle(world, index);
    if (!boom || !at || fused.has(index)) return;
    fused.add(index);
    const step = now + FUSE_STEPS;
    busyUntil(step);
    actions.push({
      step,
      run: () => {
        const [x, y] = thingMiddle(world, index) ?? at;
        explode({ id: nextId++, pid, w: 'blast', x, y }, step, null, undefined, { index, ...boom });
      },
    });
  };

  const explode = (
    p: { id: number; pid: string; w: ProjKind; x: number; y: number },
    step: number,
    direct: string | null,
    shape?: { cx: number; cy: number; ry: number },
    thing?: { index: number; r: number; dmg: number },
  ) => {
    const def = thing ? { ...WEAPON.blast, ...thing } : WEAPON[p.w];
    const t = ms(step);
    const x = Math.round(p.x * 10) / 10,
      y = Math.round(p.y * 10) / 10;
    culprit = p.pid;
    if (p.w === 'dirt') {
      events.push({ t, e: 'boom', shot: p.id, pid: p.pid, w: p.w, x, y, r: def.r, dirt: true });
      addDirt(world, p.x, p.y, def.r);
      changed(step);
      return;
    }
    if (shape)
      events.push({
        t,
        e: 'boom',
        shot: p.id,
        pid: p.pid,
        w: p.w,
        x: Math.round(shape.cx * 10) / 10,
        y: Math.round(shape.cy * 10) / 10,
        r: BUNKER_RX,
        ry: shape.ry,
      });
    else
      events.push({
        t,
        e: 'boom',
        shot: p.id,
        pid: p.pid,
        w: p.w,
        x,
        y,
        r: def.r,
        ...(thing && { thing: thing.index }),
      });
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
      const [cx, cy] = tankCenter(tk.x, tk.y, tk.rot);
      const d = direct === tk.pid ? 0 : Math.hypot(cx - p.x, cy - p.y);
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
    const reach = shape ? Math.max(def.r, shape.ry) : def.r;
    for (let i = crates.length - 1; i >= 0; i--) {
      const c = crates[i];
      if (Math.hypot(c.x - p.x, c.y - 4 - p.y) > reach + CRATE_R) continue;
      crates.splice(i, 1);
      const g = gift();
      const owner = byPid.get(p.pid);
      if (owner) openCrate(owner, g);
      events.push({ t, e: 'crate', id: c.id, pid: p.pid, gift: g });
    }
    if (thing) removeThing(world, thing.index);
    const hole = shape
      ? ([shape.cx, shape.cy, BUNKER_RX, shape.ry] as const)
      : ([p.x, p.y, def.r, def.r] as const);
    // fuel and ammunition it touches go off a moment later – the shot's owner gets the credit
    for (const index of explosivesIn(world, ...hole)) goOff(index, p.pid, step);
    carve(world, ...hole);
    booms.push(info);
    changed(step);
  };

  /** the tank a point touches (not the shooter's own one while its shot leaves the barrel) */
  const touching = (p: Proj, step: number, extra = 0): string | null => {
    for (const tk of tanks) {
      if (!tk.alive) continue;
      if (tk.pid === p.pid && step - p.step0 < ARM_STEPS && p.w !== 'bomblet') continue;
      const [cx, cy] = tankCenter(tk.x, tk.y, tk.rot);
      if (Math.hypot(cx - p.x, cy - p.y) <= TANK_R + extra) return tk.pid;
    }
    return null;
  };
  const hitsGround = (x: number, y: number) =>
    solidAt(world, x, y) || cellAt(world, x, y) === FLUID;

  // ---------------------------------------------------------------- the shots
  for (const f of fires) {
    const t = byPid.get(f.pid);
    if (!t || !t.alive) continue;
    const tx = Math.max(0, Math.min(world.w - 1, f.tx ?? t.x));
    const ty = Math.max(PLANE_Y + 10, Math.min(world.h - 1, f.ty ?? t.y));
    const dir = (f.dir ?? 1) < 0 ? -1 : 1;
    switch (f.w) {
      case 'airstrike':
      case 'fatman': {
        // the bomber: in from the side, the bomb falls onto the mark (without wind and ground)
        const run = bomberRun(tx, ty, dir, world.w);
        events.push({
          t: 0,
          e: 'plane',
          pid: f.pid,
          kind: f.w,
          x0: Math.round(run.x0),
          x1: Math.round(run.x1),
          drop: Math.round(run.drop),
          dur: Math.round(run.dur),
        });
        busyUntil(stepOf(run.dur));
        // the air strike: a row of bunker busters along the flight, the middle one on the mark
        const n = f.w === 'airstrike' ? BOMBS : 1;
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * BOMB_GAP;
          const at = run.drop + (off / PLANE_V) * 1000;
          actions.push({
            step: stepOf(at),
            run: () =>
              spawn(
                f.pid,
                f.w === 'airstrike' ? 'bunker' : 'fatman',
                run.dropX + dir * off,
                PLANE_Y + 3,
                dir * PLANE_V,
                0,
                stepOf(at),
              ),
          });
        }
        break;
      }
      case 'sunEye': {
        // Sonnenauge: straight down at the mark – onto the first thing in the way
        const aimY = (() => {
          for (let y = 0; y < world.h; y++) {
            if (hitsGround(tx, y)) return y;
            if (touching({ x: tx, y, pid: '', step0: -99, w: 'sunEye' } as Proj, 0) !== null)
              return y;
          }
          return world.h;
        })();
        events.push({ t: 0, e: 'beam', pid: f.pid, x: Math.round(tx), y: aimY });
        const step = stepOf(BEAM_MS);
        busyUntil(step + stepOf(400));
        actions.push({
          step,
          run: () => {
            let y = 0,
              direct: string | null = null;
            for (; y < world.h; y++) {
              if (hitsGround(tx, y)) break;
              direct = touching({ x: tx, y, pid: '', step0: -99, w: 'sunEye' } as Proj, step);
              if (direct) break;
            }
            explode({ id: nextId++, pid: f.pid, w: 'sunEye', x: tx, y }, step, direct);
          },
        });
        break;
      }
      case 'dome': {
        // floats down on parachutes, carried by the wind, and lands on the ground there
        const r = Math.round(world.w / 4);
        const x = Math.round(Math.max(0, Math.min(world.w - 1, tx + wind * DOME_DRIFT)));
        const step = stepOf(DOME_MS);
        const land = dropAt(world, x);
        events.push({
          t: 0,
          e: 'dome',
          pid: f.pid,
          x0: Math.round(tx),
          x,
          y: land ?? world.h + r,
          r,
        });
        busyUntil(step + stepOf(300));
        actions.push({
          step,
          run: () => {
            const y = dropAt(world, x);
            if (y === null) return;
            culprit = f.pid;
            // no glass inside a tank (the TV gets the same spots)
            const free = tanks
              .filter((tk) => tk.alive)
              .map((tk) => {
                const [cx, cy] = tankCenter(tk.x, tk.y, tk.rot);
                return [Math.round(cx), Math.round(cy), TANK_R - 2] as [number, number, number];
              });
            placeDome(world, x, y, r, free);
            events.push({ t: ms(step), e: 'domeLand', x, y, r, free });
            changed(step);
          },
        });
        break;
      }
      case 'teleport': {
        // gone – and there again at the mark (out of the ground, onto what's below)
        let y = ty;
        while (y > 0 && (solidAt(world, tx, y) || solidAt(world, tx, y - 8))) y--;
        events.push({
          t: 0,
          e: 'tele',
          pid: f.pid,
          x0: Math.round(t.x),
          y0: Math.round(t.y),
          x: Math.round(tx),
          y: Math.round(y),
        });
        const step = stepOf(TELE_MS);
        busyUntil(step + stepOf(300));
        actions.push({
          step,
          run: () => {
            if (!t.alive) return;
            t.x = tx;
            t.y = y;
            culprit = null;
            settle(step);
          },
        });
        break;
      }
      default: {
        const angles =
          f.w === 'triple'
            ? [f.angle - TRIPLE_SPREAD, f.angle, f.angle + TRIPLE_SPREAD]
            : [f.angle];
        // the fanned shells of a triple leave the same barrel (the side of the aimed angle)
        const side = gunSide(f.angle);
        for (const a of angles) {
          const s = shotFrom(t, a, f.power, radial, side);
          spawn(f.pid, f.w, s.x, s.y, s.vx, s.vy, 0);
        }
      }
    }
  }

  /** the hook stuck at (hx, hy): the tank is pulled there (until it bumps into something) */
  const pull = (p: Proj, step: number) => {
    const tk = byPid.get(p.pid);
    if (!tk || !tk.alive) return;
    const hx = p.x,
      hy = p.y;
    let [cx, cy] = tankCenter(tk.x, tk.y, tk.rot);
    const pts: number[] = [Math.round(tk.x * 10), Math.round(tk.y * 10)];
    const per = (PULL_SPEED * FRAME_MS) / 1000;
    let since = 0;
    const free = (x: number, y: number) => {
      for (let dy = -7; dy <= 7; dy += 2)
        for (let dx = -7; dx <= 7; dx += 2)
          if (dx * dx + dy * dy <= 49 && solidAt(world, x + dx, y + dy)) return false;
      return true;
    };
    let travelled = 0;
    for (let i = 0; i < 2000; i++) {
      const dx = hx - cx,
        dy = hy - cy;
      const d = Math.hypot(dx, dy);
      if (d <= TANK_R) break;
      const nx = cx + dx / d,
        ny = cy + dy / d;
      if (!free(nx, ny)) break;
      cx = nx;
      cy = ny;
      travelled++;
      if (++since >= per) {
        since = 0;
        const [ux, uy] = upAt(world, cx, cy);
        pts.push(Math.round((cx - ux * 10) * 10), Math.round((cy - uy * 10) * 10));
      }
    }
    // let go: onto the ledge next to the hook if there is one, otherwise down
    const [ux, uy] = upAt(world, cx, cy);
    let fx = cx - ux * 10,
      fy = cy - uy * 10;
    for (let d = 0; d <= 24; d += 2) {
      const s = stand(world, hx + ux * d, hy + uy * d, tk.rot);
      if (s.ok && !s.blocked && Math.hypot(s.x - fx, s.y - fy) < 30) {
        fx = s.x;
        fy = s.y;
        break;
      }
    }
    pts.push(Math.round(fx * 10), Math.round(fy * 10));
    events.push({
      t: ms(step),
      e: 'pull',
      pid: tk.pid,
      hx: Math.round(hx * 10) / 10,
      hy: Math.round(hy * 10) / 10,
      pts,
    });
    const after = step + Math.ceil(((travelled / PULL_SPEED) * 1000) / 1000 / SIM_DT) + 1;
    busyUntil(after);
    actions.push({
      step: after,
      run: () => {
        if (!tk.alive) return;
        tk.x = fx;
        tk.y = fy;
        culprit = null;
        settle(after);
      },
    });
  };

  // ---------------------------------------------------------------- the clock
  const maxSteps = Math.ceil(MAX_VOLLEY_MS / 1000 / SIM_DT);
  let step = 0;
  for (step = 1; step <= maxSteps; step++) {
    for (const a of actions) if (a.step === step) a.run();
    let active = actions.some((a) => a.step > step);
    // a projectile spawned in this step (bomblets, bombs) moves from the next one on
    for (const p of [...projs]) {
      if (p.done || p.step0 >= step) {
        if (!p.done) active = true;
        continue;
      }
      active = true;
      if (p.roll) {
        // rolling: along the surface, down slopes freely, up only gentle ones; off a ledge it falls
        const nx = p.x + p.roll * ROLL_SPEED * SIM_DT;
        let ny: number | null = null;
        for (let dy = -3; dy <= 6; dy++)
          if (solidAt(world, nx, p.y + dy)) {
            ny = p.y + dy - 1;
            break;
          }
        if (nx < 0 || nx >= world.w || step >= p.rollUntil || solidAt(world, nx, p.y - 4)) {
          explode(p, step, null);
          p.done = true;
        } else if (ny === null) {
          p.vx = p.roll * ROLL_SPEED;
          p.vy = 0;
          p.roll = 0;
          p.x = nx;
        } else {
          p.x = nx;
          p.y = ny;
          if (cellAt(world, p.x, p.y + 1) === FLUID) {
            explode(p, step, null);
            p.done = true;
          }
          const hit = !p.done && touching(p, step, 2);
          if (hit) {
            explode(p, step, hit);
            p.done = true;
          }
        }
      } else if (p.entry) {
        // the bunker buster drills on through the ground, then goes off: a tall crater
        const v = Math.hypot(p.vx, p.vy) || 1;
        const n = Math.max(1, Math.ceil(v * SIM_DT));
        for (let j = 0; j < n && !p.done; j++) {
          p.x += (p.vx * SIM_DT) / n;
          p.y += (p.vy * SIM_DT) / n;
          p.drilled += (v * SIM_DT) / n;
          const hit = touching(p, step);
          const rock = cellAt(world, p.x, p.y) === ROCK;
          if (hit || rock || p.drilled >= BUNKER_PEN || p.y >= world.h - 1) {
            const half = (p.y - p.entry[1]) / 2 + 12;
            explode(p, step, hit, { cx: p.x, cy: (p.y + p.entry[1]) / 2, ry: Math.max(16, half) });
            p.done = true;
          }
        }
      } else {
        const vy0 = p.vy;
        p.vx += wind * WIND_ACC * SIM_DT;
        p.vy += GRAVITY * SIM_DT;
        // in small steps: thin walls (glass) stop it too
        const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy) * SIM_DT));
        for (let j = 0; j < n && !p.done; j++) {
          p.x += (p.vx * SIM_DT) / n;
          p.y += (p.vy * SIM_DT) / n;
          // beside the field it's gone once it flies away (a bomb dropped there flies in)
          if ((p.x < 0 && p.vx <= 0) || (p.x >= world.w && p.vx >= 0) || p.y >= world.h) {
            p.done = true;
            break;
          }
          const hit = touching(p, step);
          if (hit) {
            if (p.w === 'hook') {
              p.done = true;
              pull(p, step);
            } else {
              explode(p, step, hit);
              p.done = true;
            }
            break;
          }
          if (!hitsGround(p.x, p.y)) continue;
          const wet = cellAt(world, p.x, p.y) === FLUID;
          if (p.w === 'hook') {
            p.done = true;
            if (!wet) pull(p, step);
            break;
          }
          if (p.w === 'bunker' && !wet) {
            // it drills straight down from where it went in
            p.entry = [p.x, p.y];
            p.vy = Math.max(60, Math.hypot(p.vx, p.vy));
            p.vx = 0;
            break;
          }
          if (p.w === 'bouncer' && p.bounces < BOUNCES && !wet) {
            // bounce off the slope (the normal from the ground around), losing some speed
            let nx = 0,
              ny = 0;
            for (let dy = -3; dy <= 3; dy++)
              for (let dx = -3; dx <= 3; dx++)
                if (solidAt(world, p.x + dx, p.y + dy)) {
                  nx -= dx;
                  ny -= dy;
                }
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny = ny ? ny / len : -1;
            const dot = p.vx * nx + p.vy * ny;
            p.vx = (p.vx - 2 * dot * nx) * 0.7;
            p.vy = (p.vy - 2 * dot * ny) * 0.6;
            for (let k = 0; k < 8 && solidAt(world, p.x, p.y); k++) {
              p.x += nx;
              p.y += ny;
            }
            p.bounces++;
            events.push({ t: ms(step), e: 'bounce', x: Math.round(p.x), y: Math.round(p.y) });
            break;
          }
          if (p.w === 'roller' && !wet) {
            p.roll = p.vx < 0 ? -1 : 1;
            if (!p.rollUntil) p.rollUntil = step + Math.ceil(ROLL_MS / 1000 / SIM_DT);
            while (solidAt(world, p.x, p.y)) p.y--;
            break;
          }
          explode(p, step, null);
          p.done = true;
          break;
        }
        if (!p.done && p.w === 'cluster' && vy0 < 0 && p.vy >= 0) {
          // the top of the arc: split into bomblets
          p.done = true;
          events.push({ t: ms(step), e: 'split', x: Math.round(p.x), y: Math.round(p.y) });
          for (let k = 0; k < CLUSTER; k++) {
            const spread = (k - (CLUSTER - 1) / 2) * 28;
            spawn(p.pid, 'bomblet', p.x, p.y, p.vx + spread, -20 - Math.abs(spread) * 0.3, step);
          }
        }
      }
      if ((step - p.step0) % FRAME_EVERY === 0 || p.done)
        p.shot.pts.push(Math.round(p.x * 10), Math.round(p.y * 10));
      if (p.done) busyUntil(step);
    }
    if (!active) break;
  }
  // anything still flying when the time is up just vanishes
  for (const p of projs)
    if (!p.done) {
      p.done = true;
      busyUntil(step);
    }
  events.sort((a, b) => a.t - b.t);
  return { volley: { id, dur: ms(lastStep), shots, events }, booms, lost };
}

/** A tank gets what was in a crate: a special more, or a repair (while it still drives). */
export function openCrate(t: SimTank, g: Gift) {
  if (g === 'repair') {
    if (t.alive) t.hp = Math.min(t.maxHp, t.hp + REPAIR_HP);
  } else t.ammo[g] = Math.max(0, t.ammo[g]) + 1;
}

/** Takes the crates the tank stands on (or drives over) out of `crates` and returns them. */
export function pickUp(t: SimTank, crates: SimCrate[]): SimCrate[] {
  const got: SimCrate[] = [];
  for (let i = crates.length - 1; i >= 0; i--)
    if (touchesCrate(t, crates[i].x, crates[i].y)) got.push(...crates.splice(i, 1));
  return got;
}

/** What a crate holds: one of the specials allowed in crates (the big bomb rarely), or a repair. */
export function crateGift(enabled: readonly Special[], r: () => number): Gift {
  const pool: Gift[] = [
    ...enabled.filter((k) => k !== 'fatman' && k !== 'sunEye'),
    'repair',
    'repair',
  ];
  if (enabled.includes('fatman') && r() < 0.1) return 'fatman';
  if (enabled.includes('sunEye') && r() < 0.12) return 'sunEye';
  return pool[Math.floor(r() * pool.length)];
}

/**
 * Panzerschlacht bot: picks the nearest enemy, searches angle and power with the shared flight
 * (gravity, wind and the ground) for the shot that lands closest to it, then misses a little –
 * less from turn to turn while it keeps shooting at the same target, like a player correcting.
 * Now and then it calls a strike from above onto the target instead.
 */
import {
  flight,
  fromView,
  shotFrom,
  tankCenter,
  type TankInfo,
  type TanksPlayerView,
  VEHICLES,
  type WeaponId,
  type World,
} from '../../../shared/games/tanks.ts';
import type { BotKit, GameBot } from '../../types.ts';

export interface BotAim {
  angle: number;
  power: number;
  w: WeaponId;
  /** the target (null: nobody left to shoot at) */
  target: string | null;
  /** for a strike from above: the spot and the bomber's direction */
  spot: { x: number; y: number; dir: number } | null;
}

export interface BotInput {
  me: string;
  world: World;
  tanks: TankInfo[];
  wind: number;
  ammo: Record<WeaponId, number>;
  /** 0 … 1: how far off the bot shoots at this target (0 = perfect) */
  error: number | ((target: string) => number);
  r?: () => number;
}

export function botAim({ me, world, tanks, wind, ammo, error, r = Math.random }: BotInput): BotAim {
  const self = tanks.find((t) => t.pid === me);
  const foes = tanks.filter(
    (t) => t.alive && t.pid !== me && (self?.team == null || t.team !== self.team),
  );
  if (!self || !foes.length) return { angle: 90, power: 50, w: 'shell', target: null, spot: null };
  const target = foes.reduce((a, b) =>
    Math.hypot(b.x - self.x, b.y - self.y) < Math.hypot(a.x - self.x, a.y - self.y) ? b : a,
  );
  const radial = world.planets.length > 0;
  const [tx, ty] = tankCenter(target.x, target.y, target.rot);
  const err = typeof error === 'function' ? error(target.pid) : error;
  const jitter = (n: number) => (r() * 2 - 1) * n * err;

  // a strike from above now and then (the laser always hits; the bombers mind the wind)
  const strikes = (['sunEye', 'fatman', 'airstrike'] as const).filter((k) => ammo[k] > 0);
  if (strikes.length && r() < 0.35) {
    const w = strikes[0];
    return {
      angle: self.angle,
      power: self.power,
      w,
      target: target.pid,
      spot: {
        x: Math.round(target.x + (w === 'sunEye' ? 0 : jitter(20))),
        y: Math.round(target.y - 2),
        dir: target.x >= self.x ? 1 : -1,
      },
    };
  }

  const miss = (angle: number, power: number) => {
    const s = shotFrom(self, angle, power, radial);
    const { end } = flight(world, world.w, world.h, s.x, s.y, s.vx, s.vy, wind);
    return Math.hypot(end[0] - tx, end[1] - ty);
  };
  const right = target.x >= self.x;
  let best = { angle: right ? 45 : 135, power: 60, miss: Infinity };
  // on a planet any direction may be the right one
  const angles: number[] = [];
  if (radial) for (let a = 0; a <= 180; a += 5) angles.push(a);
  else for (let a = 20; a <= 80; a += 4) angles.push(right ? a : 180 - a);
  for (const angle of angles)
    for (let power = 20; power <= 100; power += 4) {
      const m = miss(angle, power);
      if (m < best.miss) best = { angle, power, miss: m };
    }
  // fine search around the best
  const coarse = best;
  for (let da = -3; da <= 3; da++)
    for (let dp = -3; dp <= 3; dp++) {
      const angle = Math.max(0, Math.min(180, coarse.angle + da)),
        power = Math.max(5, Math.min(100, coarse.power + dp));
      const m = miss(angle, power);
      if (m < best.miss) best = { angle, power, miss: m };
    }
  const angle = Math.max(0, Math.min(180, Math.round(best.angle + jitter(6))));
  const power = Math.max(5, Math.min(100, Math.round(best.power + jitter(10))));
  // now and then a special (never the dirt, the hook, the dome or the teleport: no building, no
  // flying around)
  const specials = (Object.keys(ammo) as WeaponId[]).filter(
    (k) => ['triple', 'bouncer', 'cluster', 'roller'].includes(k) && ammo[k] > 0,
  );
  const w: WeaponId =
    specials.length && r() < 0.4 ? specials[Math.floor(r() * specials.length)] : 'shell';
  return { angle, power, w, target: target.pid, spot: null };
}

/**
 * The bot player (GameDef.bot): once per turn (turns mode: when its shot comes) it aims at the
 * nearest enemy (botAim) – a bit off at first, better with every shot at the same target – then
 * locks in.
 */
export function tanksBot({ send, later }: BotKit): GameBot {
  const tk = { key: '', round: '', shots: new Map<string, number>() };
  return {
    view(d: TanksPlayerView) {
      // before every round another vehicle, any of them
      if (d.screen !== 'play') {
        if (!d.vehicle || tk.key === d.key) return;
        tk.key = d.key;
        const v = VEHICLES[Math.floor(Math.random() * VEHICLES.length)];
        later(() => send({ a: 'vehicle', v }), 800, 4000);
        return;
      }
      if (d.phase !== 'aim') return;
      // turns mode: only when it is my shot
      if (d.active && d.active !== d.me) return;
      const me = d.tanks.find((t) => t.pid === d.me);
      if (!me || !me.alive || me.ready) return;
      const key = `${d.key}|${d.turn}`;
      if (key === tk.key) return;
      tk.key = key;
      if (tk.round !== d.key) {
        tk.round = d.key;
        tk.shots.clear();
      }
      const error = (target: string) => Math.max(0.15, 1 - (tk.shots.get(target) || 0) * 0.3);
      const aim = botAim({
        me: d.me,
        world: fromView(d.world),
        tanks: d.tanks,
        wind: d.wind,
        ammo: d.ammo,
        error,
      });
      if (aim.target) tk.shots.set(aim.target, (tk.shots.get(aim.target) || 0) + 1);
      later(
        () => {
          send({ a: 'weapon', w: aim.w });
          if (aim.spot) send({ a: 'target', ...aim.spot });
          else send({ a: 'aim', angle: aim.angle, power: aim.power });
          later(() => send({ a: 'fire' }), 300, 1200);
        },
        1200,
        4000,
      );
    },
  };
}

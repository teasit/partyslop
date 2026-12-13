/**
 * Panzerschlacht bot: picks the nearest enemy, searches angle and power with the shared flight
 * (gravity, wind and the ground) for the shot that lands closest to it, then misses a little –
 * less from turn to turn while it keeps shooting at the same target, like a player correcting.
 */
import {
  decodeSurf,
  trajectory,
  TANK_CY,
  type TankInfo,
  type TanksPlayerView,
  type WeaponId,
} from '../../../shared/games/tanks.ts';
import type { BotKit, GameBot } from '../../types.ts';

export interface BotAim {
  angle: number;
  power: number;
  w: WeaponId;
  /** the target (null: nobody left to shoot at) */
  target: string | null;
}

export interface BotInput {
  me: string;
  surf: ArrayLike<number>;
  tanks: TankInfo[];
  wind: number;
  ammo: Record<WeaponId, number>;
  /** 0 … 1: how far off the bot shoots at this target (0 = perfect) */
  error: number | ((target: string) => number);
  r?: () => number;
}

export function botAim({ me, surf, tanks, wind, ammo, error, r = Math.random }: BotInput): BotAim {
  const self = tanks.find((t) => t.pid === me);
  const foes = tanks.filter(
    (t) => t.alive && t.pid !== me && (self?.team == null || t.team !== self.team),
  );
  if (!self || !foes.length) return { angle: 90, power: 50, w: 'shell', target: null };
  const target = foes.reduce((a, b) => (Math.abs(b.x - self.x) < Math.abs(a.x - self.x) ? b : a));
  const right = target.x >= self.x;
  const tx = target.x,
    ty = target.y - TANK_CY;
  let best = { angle: right ? 45 : 135, power: 60, miss: Infinity };
  for (let a = 20; a <= 80; a += 4) {
    const angle = right ? a : 180 - a;
    for (let power = 20; power <= 100; power += 4) {
      const { end } = trajectory(self.x, self.y, angle, power, wind, surf);
      const miss = Math.hypot(end[0] - tx, end[1] - ty);
      if (miss < best.miss) best = { angle, power, miss };
    }
  }
  // fine search around the best
  const coarse = best;
  for (let da = -3; da <= 3; da++) {
    for (let dp = -3; dp <= 3; dp++) {
      const angle = coarse.angle + da,
        power = Math.max(5, Math.min(100, coarse.power + dp));
      const { end } = trajectory(self.x, self.y, angle, power, wind, surf);
      const miss = Math.hypot(end[0] - tx, end[1] - ty);
      if (miss < best.miss) best = { angle, power, miss };
    }
  }
  const err = typeof error === 'function' ? error(target.pid) : error;
  const jitter = (n: number) => (r() * 2 - 1) * n * err;
  const angle = Math.max(0, Math.min(180, Math.round(best.angle + jitter(6))));
  const power = Math.max(5, Math.min(100, Math.round(best.power + jitter(10))));
  // now and then a special (never the dirt: bots don't build walls)
  const specials = (Object.keys(ammo) as WeaponId[]).filter(
    (k) => k !== 'shell' && k !== 'dirt' && ammo[k] > 0,
  );
  const w: WeaponId =
    specials.length && r() < 0.4 ? specials[Math.floor(r() * specials.length)] : 'shell';
  return { angle, power, w, target: target.pid };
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
      if (d.screen !== 'play' || d.phase !== 'aim') return;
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
        surf: decodeSurf(d.surf),
        tanks: d.tanks,
        wind: d.wind,
        ammo: d.ammo,
        error,
      });
      if (aim.target) tk.shots.set(aim.target, (tk.shots.get(aim.target) || 0) + 1);
      later(
        () => {
          send({ a: 'weapon', w: aim.w });
          send({ a: 'aim', angle: aim.angle, power: aim.power });
          later(() => send({ a: 'fire' }), 300, 1200);
        },
        1200,
        4000,
      );
    },
  };
}

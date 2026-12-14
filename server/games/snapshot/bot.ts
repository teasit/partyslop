/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Schnappschuss: runs laps on a fixed loop round the manor (route.ts – one way or the other), and
 * keeps an eye on what is ahead: somebody it has no photo of yet within PERIPHERAL degrees of where
 * it walks, in range and not hidden → it stops, turns and tilts towards them (not quite exactly),
 * holds the shutter for a moment and snaps. Then on along the loop. Bots have no screen: they see
 * through the positions of the ticks.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  buildMap,
  heightAt,
  sight,
  statusOf,
  BODY,
  EYE,
  FOV_H,
  TINY_SCALE,
  type SnapMap,
  type SnapPlayerEvent,
  type SnapPlayerView,
  type Target,
  type TickRow,
} from '../../../shared/games/snapshot.ts';
import { botRoute, RouteWalker } from './route.ts';

/** how wide a bot looks around while walking (degrees, centred on the way ahead) */
export const PERIPHERAL = 135;
/** turned and holding the shutter this long before the photo (the TV shows the camera view) */
const AIM_MS = 450;
/** gives up a target after this long */
const AIM_MAX_MS = 1500;

/** The heading and pitch from the eye of `me` to the middle of somebody at (x, y). */
function towards(
  map: SnapMap,
  me: TickRow,
  x: number,
  y: number,
  scale: number,
): { h: number; p: number } {
  const dx = x - me[0],
    dy = y - me[1];
  const rise = heightAt(x, y, map.seed) + BODY * scale - heightAt(me[0], me[1], map.seed) - EYE;
  return {
    h: (Math.atan2(dy, dx) * 180) / Math.PI,
    p: (Math.atan2(rise, Math.hypot(dx, dy)) * 180) / Math.PI,
  };
}

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export function snapshotBot(kit: BotKit): GameBot {
  const snap = {
    running: false,
    readyAt: 0,
    done: false,
    item: null as string | null,
    me: '',
    order: [] as string[],
    album: new Set<string>(),
    map: null as SnapMap | null,
    rows: null as TickRow[] | null,
    walker: null as RouteWalker | null,
    /** aiming at somebody: who, since when, the heading and pitch towards them */
    aim: null as { pid: string; since: number; h: number; p: number } | null,
    /** how far off this aim is (chosen once per target: a steady hand, just not perfect) */
    aimErr: { h: 0, p: 0 },
    /** how sloppy this bot is (degrees) */
    sloppy: 2 + Math.random() * 5,
  };

  /** Somebody new ahead (within PERIPHERAL of the way it walks), the closest first. */
  function spot(me: TickRow, ahead: number): Target | null {
    const eye = { x: me[0], y: me[1], yaw: ahead, pitch: 0, moving: true };
    let best: Target | null = null;
    let bestD = Infinity;
    snap.order.forEach((pid, j) => {
      const r = snap.rows![j];
      if (pid === snap.me || !r || snap.album.has(pid)) return;
      const st = statusOf(r[7]);
      if (st === 'cloak' || st === 'down') return;
      const t: Target = {
        pid,
        x: r[0],
        y: r[1],
        yaw: r[2],
        pitch: r[3],
        moving: r[4] === 1,
        scale: st === 'tiny' ? TINY_SCALE : 1,
      };
      // sight() measures sideways in half fields of view: PERIPHERAL / 2 degrees off the way ahead
      const s = sight(snap.map!, eye, t, PERIPHERAL / FOV_H);
      if (!s || !s.clear || s.dist >= bestD) return;
      best = t;
      bestD = s.dist;
    });
    return best;
  }

  function loop(): boolean {
    if (snap.done) {
      kit.send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
      snap.running = false;
      return false;
    }
    const me = snap.rows?.[snap.order.indexOf(snap.me)];
    const map = snap.map;
    if (!me || !map) return true;
    const now = Date.now();
    const status = statusOf(me[7]);
    if (status === 'down') {
      // knocked out: wait for the respawn, then start again from there
      snap.walker = null;
      snap.aim = null;
      kit.send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
      return true;
    }
    if (!snap.walker) {
      // the start (and after a respawn): from the closest waypoint, one way or the other
      snap.walker = new RouteWalker(map, botRoute(map), me[0], me[1], Math.random() < 0.5 ? 1 : -1);
      snap.aim = null;
    }
    const ahead = snap.walker.heading(me[0], me[1], now / 1000);

    if (snap.aim) {
      // aiming: towards where the target is now; after a moment the photo
      const r = snap.rows![snap.order.indexOf(snap.aim.pid)];
      const st = r ? statusOf(r[7]) : 'down';
      if (!r || st === 'cloak' || st === 'down' || now - snap.aim.since > AIM_MAX_MS)
        snap.aim = null;
      else {
        Object.assign(snap.aim, towards(map, me, r[0], r[1], st === 'tiny' ? TINY_SCALE : 1));
        if (now - snap.aim.since >= AIM_MS && now >= snap.readyAt) {
          kit.send({ a: 'shoot' });
          snap.readyAt = now + 1500;
          snap.album.add(snap.aim.pid);
          snap.aim = null;
        }
      }
    } else if (now >= snap.readyAt && me[5] === 1 && status == null) {
      const t = spot(me, ahead);
      if (t) {
        const off = () => (Math.random() * 2 - 1) * snap.sloppy;
        snap.aim = { pid: t.pid, since: now, ...towards(map, me, t.x, t.y, t.scale ?? 1) };
        snap.aimErr = { h: off(), p: off() * 0.5 };
      }
    }

    // now and then: the item (a grenade towards whoever it aims at, otherwise anywhere)
    if (snap.item && Math.random() < (snap.aim ? 0.08 : 0.01)) {
      kit.send({ a: 'use', power: Math.round(Math.random() * 100) / 100 });
      snap.item = null;
    }

    const a = snap.aim;
    kit.send({
      a: 'pad',
      x: 0,
      // standing still while aiming (the shutter held: the TV shows its camera), else on the loop
      y: a ? 0 : -1,
      p: a ? Math.round(Math.max(-45, Math.min(45, a.p + snap.aimErr.p))) : 0,
      b: a ? 1 : 0,
      h: Math.round(wrap(a ? a.h + snap.aimErr.h : ahead)),
    });
    return true;
  }

  return {
    view(d: SnapPlayerView) {
      if (d.screen !== 'play') {
        snap.done = true;
        return;
      }
      if (!snap.map || snap.map.seed !== d.seed) {
        snap.map = buildMap(d.seed);
        snap.walker = null;
      }
      snap.me = d.me;
      snap.order = d.order;
      snap.readyAt = Math.max(snap.readyAt, d.readyAt);
      snap.done = d.done;
      snap.item = d.item;
      snap.album = new Set(d.album);
      if (snap.running || d.done) return;
      snap.running = true;
      kit.every(loop, 250);
    },
    event(e: SnapPlayerEvent) {
      if (e.e === 'tick') snap.rows = e.s;
    },
  };
}

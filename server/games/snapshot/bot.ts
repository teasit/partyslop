/**
 * The bot of this game (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts).
 * Schnappschuss: wanders through the forest (a new direction now and then), and when somebody
 * shows up in the viewfinder, turns and tilts towards them and presses the shutter. Bots have no
 * screen: they work out their viewfinder from the positions (every 2nd tick).
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  buildMap,
  statusOf,
  viewRows,
  FOV_H,
  FOV_V,
  TINY_SCALE,
  type SnapMap,
  type SnapPlayerEvent,
  type SnapPlayerView,
} from '../../../shared/games/snapshot.ts';

export function snapshotBot(kit: BotKit): GameBot {
  const snap = {
    running: false,
    dir: Math.random() * 360,
    pitch: 0,
    readyAt: 0,
    done: false,
    item: null as string | null,
    vf: [] as [string, number, number, number, number][],
    vfAt: 0,
    turnAt: 0,
    tickN: 0,
    me: '',
    order: [] as string[],
    map: null as SnapMap | null,
  };
  return {
    view(d: SnapPlayerView) {
      if (d.screen !== 'play') {
        snap.done = true;
        return;
      }
      if (!snap.map || snap.map.seed !== d.seed) snap.map = buildMap(d.seed);
      snap.me = d.me;
      snap.order = d.order;
      snap.readyAt = d.readyAt;
      snap.done = d.done;
      snap.item = d.item;
      if (snap.running || d.done) return;
      snap.running = true;
      const aim = 0.55 + Math.random() * 0.35;
      kit.every(() => {
        if (snap.done) {
          kit.send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
          snap.running = false;
          return false;
        }
        const now = Date.now();
        // the closest player in the viewfinder (fresh data only)
        const seen =
          now - snap.vfAt < 600 ? [...snap.vf].sort((a, b) => a[3] - b[3])[0] : undefined;
        let push = 1;
        if (seen) {
          const [, hx, vy] = seen;
          snap.dir += hx * (FOV_H / 2) * 0.6;
          snap.pitch = Math.max(-40, Math.min(40, snap.pitch + vy * (FOV_V / 2) * 0.7));
          // close to the middle: stop walking and take the photo
          if (Math.abs(hx) < 0.35) push = 0;
          if (
            Math.abs(hx) < aim &&
            Math.abs(vy) < aim &&
            now >= snap.readyAt &&
            Math.random() < 0.6
          ) {
            snap.readyAt = now + 1500;
            kit.send({ a: 'shoot' });
          }
        } else {
          if (now > snap.turnAt) {
            snap.turnAt = now + 1500 + Math.random() * 3000;
            snap.dir += (Math.random() - 0.5) * 160;
          }
          snap.pitch *= 0.9;
        }
        // now and then: use the item (a grenade towards whoever is in view, otherwise anywhere)
        if (snap.item && Math.random() < (seen ? 0.08 : 0.015)) {
          kit.send({ a: 'use', power: Math.round(Math.random() * 100) / 100 });
          snap.item = null;
        }
        // like a phone: the heading it wants, the stick forward
        snap.dir = ((((snap.dir + 180) % 360) + 360) % 360) - 180;
        kit.send({
          a: 'pad',
          x: 0,
          y: -Math.round(push * 100) / 100,
          p: Math.round(snap.pitch),
          b: 0,
          h: Math.round(snap.dir),
        });
        return true;
      }, 250);
    },
    event(e: SnapPlayerEvent) {
      if (e.e !== 'tick' || !snap.map || snap.tickN++ % 2) return;
      const i = snap.order.indexOf(snap.me);
      const row = e.s[i];
      if (!row) return;
      const me = {
        x: row[0],
        y: row[1],
        yaw: row[2],
        pitch: row[3],
        moving: false,
        zoom: row[6] / 10,
      };
      const others = snap.order.flatMap((pid, j) => {
        const r = e.s[j];
        const st = statusOf(r?.[7] ?? 0);
        if (j === i || !r || st === 'cloak' || st === 'down') return [];
        return [
          {
            pid,
            x: r[0],
            y: r[1],
            yaw: r[2],
            pitch: r[3],
            moving: false,
            scale: statusOf(r[7]) === 'tiny' ? TINY_SCALE : 1,
          },
        ];
      });
      snap.vf = viewRows(snap.map, me, others);
      snap.vfAt = Date.now();
    },
  };
}

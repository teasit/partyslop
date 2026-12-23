/**
 * The bot of Vollgas (demo mode, lobby bots, scripts/bots.ts): a virtual phone. It drives its own
 * kart with exactly the code a phone runs (shared/games/kart/racer.ts: physics, item boxes,
 * hits, bumps) and a driver instead of a thumb (shared/games/kart/driver.ts), stepping every
 * 50 ms. It uses its items like a quick player: a rocket when somebody is close ahead, oil when
 * somebody is close behind, a boost on a straight, a shield or a star at once.
 */
import type { BotKit, GameBot } from '../../types.ts';
import type { KartPlayerEvent, KartPlayerView } from '../../../shared/games/kart.ts';
import { Driver } from '../../../shared/games/kart/driver.ts';
import { Racer } from '../../../shared/games/kart/racer.ts';
import { getTrack } from '../../../shared/games/kart/tracks.ts';
import { NO_INPUT } from '../../../shared/games/kart/physics.ts';

type RaceView = Extract<KartPlayerView, { screen: 'race' }>;

export function kartBot(kit: BotKit): GameBot {
  let racer: Racer | null = null;
  let goAt = 0;
  let key = '';
  let last = 0;
  let itemAt = 0;
  const driver = new Driver({
    skill: 0.86 + Math.random() * 0.12,
    line: (Math.random() - 0.5) * 2,
    drifts: Math.random() < 0.7,
  });

  const useItem = (now: number) => {
    const r = racer;
    if (!r || !r.item) return;
    if (itemAt === 0) itemAt = now + 600 + Math.random() * 1500;
    if (now < itemAt) return;
    const t = r.track,
      k = r.k;
    let ahead = Infinity,
      behind = Infinity;
    for (const o of r.others.values()) {
      if (!o.has) continue;
      const d = t.delta(k.s, o.shown.s);
      if (d > 0) ahead = Math.min(ahead, d);
      else behind = Math.min(behind, -d);
    }
    const it = r.item;
    const go =
      it === 'shield' ||
      it === 'star' ||
      ((it === 'boost' || it === 'boost3') && !k.air) ||
      (it === 'rocket' && ahead < 45) ||
      (it === 'oil' && behind < 25) ||
      now > itemAt + 12_000;
    if (go) {
      r.useItem(now);
      itemAt = r.item ? now + 900 : 0;
    }
  };

  const start = (v: RaceView) => {
    goAt = v.goAt;
    last = Date.now();
    itemAt = 0;
    racer = new Racer({
      track: getTrack(v.track),
      me: v.me,
      order: v.order,
      laps: v.laps,
      items: v.items,
      boxes: v.boxes,
      hazards: v.hazards,
      send: (msg) => kit.send(msg),
    });
    const mine = racer;
    kit.every(() => {
      if (racer !== mine) return false;
      const t = Date.now();
      const dt = (t - last) / 1000;
      last = t;
      const now = t - goAt;
      const input = now < 0 ? NO_INPUT : driver.drive(mine.track, mine.k, dt);
      mine.frame(now, dt, input);
      mine.ev = 0;
      useItem(now);
      return true;
    }, 50);
  };

  return {
    view(v: KartPlayerView) {
      if (v.screen !== 'race') {
        racer = null;
        return;
      }
      if (v.key === key) return;
      key = v.key;
      start(v);
    },
    event(e: KartPlayerEvent) {
      racer?.onEvent(e, Date.now() - goAt);
    },
  };
}

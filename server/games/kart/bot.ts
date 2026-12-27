/**
 * The bot of Vollgas (demo mode, lobby bots, scripts/bots.ts): a virtual phone. It drives its own
 * kart with exactly the code a phone runs (shared/games/kart/racer.ts: physics, item boxes,
 * hits, bumps) and a driver instead of a thumb (shared/games/kart/driver.ts), stepping every
 * 50 ms. It uses its items like a quick player: a rocket when somebody is ahead, oil when somebody
 * is close behind, a shockwave when a rocket comes or somebody is beside it, a boost on a straight – or in the mud of a shortcut, which it only takes with a
 * boost in hand –, a shield, a rainbow or the afterburner at once.
 */
import type { BotKit, GameBot } from '../../types.ts';
import {
  DEFAULT_CAR,
  type KartPlayerEvent,
  type KartPlayerView,
} from '../../../shared/games/kart.ts';
import { Driver } from '../../../shared/games/kart/driver.ts';
import { Racer } from '../../../shared/games/kart/racer.ts';
import { getTrack } from '../../../shared/games/kart/tracks.ts';
import { NO_INPUT } from '../../../shared/games/kart/physics.ts';

/** how often a bot takes a secret shortcut */
const SECRET_WAY = 0.15;

type RaceView = Extract<KartPlayerView, { screen: 'race' }>;

export function kartBot(kit: BotKit): GameBot {
  let racer: Racer | null = null;
  let goAt = 0;
  let key = '';
  let last = 0;
  let itemAt = 0;
  /** decided about the next fork */
  let chosen = false;
  const driver = new Driver({
    skill: 0.86 + Math.random() * 0.12,
    line: (Math.random() - 0.5) * 2,
    drifts: Math.random() < 0.7,
  });

  /** the good ones take the fast kart, if they may */
  const cls = driver.style.skill > 0.92 ? 'fast' : 'easy';

  const useItem = (now: number) => {
    const r = racer;
    if (!r || !r.item) return;
    if (itemAt === 0) itemAt = now + 600 + Math.random() * 1500;
    if (now < itemAt) return;
    const t = r.track,
      k = r.k;
    // a boost for the mud is saved until it is in there
    const boost = r.item === 'boost' || r.item === 'boost3';
    if (boost && t.cutOf(k.s)?.mud && k.boostT < 0.2) return r.useItem(now);
    if (boost && driver.cut !== null && t.cuts[driver.cut].mud) return;
    let ahead = Infinity,
      behind = Infinity;
    for (const [pid, o] of r.others) {
      // (teammates are neither targets nor in danger)
      if (!o.has || r.mates.has(pid)) continue;
      const d = t.delta(k.s, o.shown.s);
      if (d > 0) ahead = Math.min(ahead, d);
      else behind = Math.min(behind, -d);
    }
    const it = r.item;
    const danger = r.threat(now);
    const go =
      (it === 'shield' && k.shieldT <= 0) ||
      (it === 'rainbow' && k.rainbowT <= 0) ||
      it === 'jet' ||
      it === 'orbital' ||
      (boost && !k.air) ||
      (it === 'rocket' && ahead < 110) ||
      (it === 'oil' && behind < 25) ||
      (it === 'shock' && ((danger !== null && danger < 25) || Math.min(ahead, behind) < 9)) ||
      now > itemAt + 12_000;
    if (go) {
      r.useItem(now);
      itemAt = r.item ? now + 900 : 0;
    }
  };

  /** Before every fork: this way or that? */
  const chooseWay = (r: Racer) => {
    const { track: t, k, item } = r;
    if (t.cutOf(k.s)) return;
    const c = t.cuts.find((x) => {
      const d = t.delta(k.s, x.s0);
      return d > 0 && d < 60;
    });
    if (!c) {
      // past the fork it is too late
      if (driver.cut !== null && t.delta(t.cuts[driver.cut].s0, k.s) > 70) driver.cut = null;
      chosen = false;
    } else if (!chosen) {
      chosen = true;
      const fast = item === 'boost' || item === 'boost3' || item === 'rainbow';
      // (they rarely give a secret one away)
      const dare = c.secret ? SECRET_WAY : 0.5;
      driver.cut = (c.mud ? fast : Math.random() < dare) ? c.i : null;
    }
  };

  const start = (v: RaceView) => {
    driver.cut = null;
    chosen = false;
    goAt = v.goAt;
    last = Date.now();
    itemAt = 0;
    // (most of them get the rocket start right)
    const gasAt = -900 - Math.random() * 1200;
    racer = new Racer({
      track: getTrack(v.track),
      me: v.me,
      order: v.order,
      laps: v.laps,
      items: v.items,
      boxes: v.boxes,
      hazards: v.hazards,
      strike: v.strike,
      fast: v.fast,
      mates: v.teams.find((tm) => tm.members.includes(v.me))?.members,
      send: (msg) => kit.send(msg),
    });
    const mine = racer;
    kit.every(() => {
      if (racer !== mine) return false;
      const t = Date.now();
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const now = t - goAt;
      chooseWay(mine);
      const input =
        now < 0 ? { ...NO_INPUT, gas: now > gasAt ? 1 : 0 } : driver.drive(mine.track, mine.k, dt);
      mine.frame(now, dt, input);
      mine.ev = 0;
      useItem(now);
      return true;
    }, 50);
  };

  return {
    view(v: KartPlayerView) {
      if (v.screen === 'garage' && v.key !== key) {
        key = v.key;
        kit.send({ a: 'car', car: { ...DEFAULT_CAR, cls } });
        // (it looks around a bit)
        kit.later(() => kit.send({ a: 'ready', on: true }), 800, 2500);
      }
      if (v.screen !== 'race') {
        racer = null;
        return;
      }
      if (v.key === key) {
        // (after a pause the clock has moved)
        goAt = v.goAt;
        return;
      }
      key = v.key;
      start(v);
    },
    event(e: KartPlayerEvent) {
      racer?.onEvent(e, Date.now() - goAt);
    },
  };
}

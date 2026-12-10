/**
 * The bot of Zombie Überleben (server/botbrain.ts, demo mode, tests): it helps teammates up,
 * fights what comes close, picks up loot and otherwise stays with the group. Paths are a
 * breadth-first search over the tiles. `botPad` steers; `botAction` eats, heals and equips.
 */
import {
  itemAt, solid, BTN_ATTACK, BTN_USE, ITEM_DEFS, P_ALIVE, P_DOWN,
  buildWorld, type ZombiePlayerEvent, type ZombiePlayerView,
  type InvSlot, type ItemKind, type LootRow, type PlayerRow, type ZombieRow,
} from '../../../shared/games/zombie.ts';
import type { BotKit, GameBot } from '../../types.ts';

export interface ZombieBotState {
  w: number;
  h: number;
  tiles: Uint8Array;
  me: number;
  rows: PlayerRow[];
  zombies: ZombieRow[];
  loot: LootRow[];
  inv: InvSlot[];
  hand: number;
  /** a spot to wander to when nothing else is going on */
  roam: [number, number] | null;
}

/** The first step (a direction) of the shortest path from (x, y) to the tile (tx, ty) – null: no way (or there). */
export function pathDir(s: ZombieBotState, x: number, y: number, tx: number, ty: number, max = 4000): [number, number] | null {
  const { w, h, tiles } = s;
  const from = Math.floor(y) * w + Math.floor(x), to = ty * w + tx;
  if (from === to) return null;
  const prev = new Int32Array(w * h).fill(-1);
  prev[from] = from;
  const q = [from];
  for (let k = 0; k < q.length && k < max; k++) {
    const i = q[k];
    if (i === to) break;
    const ix = i % w, iy = (i - ix) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = ix + dx, ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (prev[j] >= 0 || (solid(tiles[j]) && j !== to)) continue;
      prev[j] = i;
      q.push(j);
    }
  }
  if (prev[to] < 0) return null;
  let step = to;
  while (prev[step] !== from) step = prev[step];
  const sx = (step % w) + 0.5, sy = Math.floor(step / w) + 0.5;
  const dx = sx - x, dy = sy - y;
  const m = Math.hypot(dx, dy) || 1;
  return [dx / m, dy / m];
}

const pos = (r: PlayerRow | ZombieRow | LootRow, o = 0): [number, number] => [r[o] / 100, r[o + 1] / 100];

/** Stick and buttons for this moment. */
export function botPad(s: ZombieBotState, rnd = Math.random): { x: number; y: number; b: number } {
  const me = s.rows[s.me];
  if (!me || !(me[3] & P_ALIVE)) return { x: 0, y: 0, b: 0 };
  const [x, y] = pos(me);
  const toward = (tx: number, ty: number): { x: number; y: number } => {
    const d = pathDir(s, x, y, Math.floor(tx), Math.floor(ty));
    if (d) return { x: d[0], y: d[1] };
    const m = Math.hypot(tx - x, ty - y) || 1;
    return { x: (tx - x) / m, y: (ty - y) / m };
  };
  // 1. a teammate is down: go there and hold "use"
  for (let j = 0; j < s.rows.length; j++) {
    const r = s.rows[j];
    if (j === s.me || !(r[3] & P_DOWN)) continue;
    const [px, py] = pos(r);
    const d = Math.hypot(px - x, py - y);
    if (d > 14) continue;
    if (d < 1.0) return { x: 0, y: 0, b: BTN_USE };
    return { ...toward(px, py), b: 0 };
  }
  // 2. zombies close by: fight (guns from further away)
  const hand = itemAt(me[7]);
  const gun = (hand === 'pistol' || hand === 'shotgun') && me[8] > 0;
  let near: ZombieRow | null = null, nd = Infinity;
  for (const z of s.zombies) {
    const [zx, zy] = pos(z, 1);
    const d = Math.hypot(zx - x, zy - y);
    if (d < nd) {
      nd = d;
      near = z;
    }
  }
  if (near && nd < (gun ? 7 : 4)) {
    const [zx, zy] = pos(near, 1);
    const m = nd || 1;
    // face it: a gun keeps its distance, a bat closes in
    const dx = (zx - x) / m, dy = (zy - y) / m;
    if (gun) return { x: nd < 2.5 ? -dx : dx * 0.3, y: nd < 2.5 ? -dy : dy * 0.3, b: BTN_ATTACK };
    return { x: dx, y: dy, b: nd < 1.6 ? BTN_ATTACK : 0 };
  }
  // 3. loot nearby
  let best: LootRow | null = null, bd = 14;
  for (const l of s.loot) {
    const [lx, ly] = pos(l, 1);
    const d = Math.hypot(lx - x, ly - y);
    if (d < bd) {
      bd = d;
      best = l;
    }
  }
  if (best && s.inv.some((it) => !it)) {
    const [lx, ly] = pos(best, 1);
    return { ...toward(lx, ly), b: 0 };
  }
  // 4. stay with the group (not too close), or roam
  const mates = s.rows.filter((r, j) => j !== s.me && r[3] & P_ALIVE).map((r) => pos(r));
  const far = mates.find(([mx, my]) => Math.hypot(mx - x, my - y) > 8);
  if (far) return { ...toward(far[0], far[1]), b: 0 };
  if (!s.roam || Math.hypot(s.roam[0] - x, s.roam[1] - y) < 1.5 || rnd() < 0.01) {
    for (let k = 0; k < 20; k++) {
      const rx = Math.floor(x + (rnd() - 0.5) * 24), ry = Math.floor(y + (rnd() - 0.5) * 24);
      if (rx > 2 && ry > 2 && rx < s.w - 3 && ry < s.h - 3 && !solid(s.tiles[ry * s.w + rx])) {
        s.roam = [rx + 0.5, ry + 0.5];
        break;
      }
    }
  }
  return s.roam ? { ...toward(s.roam[0], s.roam[1]), b: 0 } : { x: 0, y: 0, b: 0 };
}

/** Something to tap in the inventory: eat, drink, heal when low; the best weapon in hand. Null: nothing. */
export function botAction(s: ZombieBotState): { a: 'use'; slot: number } | null {
  const me = s.rows[s.me];
  if (!me || !(me[3] & P_ALIVE)) return null;
  const [hp, food, water] = [me[4], me[5], me[6]];
  const slotOf = (pred: (k: ItemKind) => boolean) => s.inv.findIndex((it) => !!it && pred(it.kind));
  if (hp < 50) {
    const i = slotOf((k) => !!ITEM_DEFS[k].hp);
    if (i >= 0) return { a: 'use', slot: i };
  }
  if (food < 45) {
    const i = slotOf((k) => !!ITEM_DEFS[k].food && ITEM_DEFS[k].food! >= 15);
    if (i >= 0) return { a: 'use', slot: i };
  }
  if (water < 45) {
    const i = slotOf((k) => !!ITEM_DEFS[k].water && ITEM_DEFS[k].water! >= 25);
    if (i >= 0) return { a: 'use', slot: i };
  }
  // the best weapon: a gun with ammo, else the axe or the bat
  const ammo = s.inv.reduce((a, it) => a + (it?.kind === 'ammo' ? it.n : 0), 0);
  const rank: Partial<Record<ItemKind, number>> = { shotgun: ammo ? 4 : 0, pistol: ammo ? 3 : 0, axe: 2, bat: 2 };
  let bi = -1, br = 0;
  s.inv.forEach((it, i) => {
    const r = it ? rank[it.kind] ?? 0 : 0;
    if (r > br) {
      br = r;
      bi = i;
    }
  });
  const cur = s.inv[s.hand];
  const curRank = cur ? rank[cur.kind] ?? 0 : 0;
  if (bi >= 0 && bi !== s.hand && br > curRank) return { a: 'use', slot: bi };
  return null;
}

/**
 * The bot player (GameDef.bot): builds the world from the seed of the view, keeps it up to date
 * with the ticks and asks botPad for a pad ten times a second (real time, not scaled by the bot's
 * speed); once a second it may tap the inventory (eat, heal, equip).
 */
export function zombieBot({ send, stopped }: BotKit): GameBot {
  const zb = { running: false, seed: -1, state: null as ZombieBotState | null, n: 0 };
  return {
    view(d: ZombiePlayerView) {
      if (d.screen !== 'play') {
        zb.state = null;
        return;
      }
      if (d.seed !== zb.seed || !zb.state) {
        const m = buildWorld(d.seed);
        zb.seed = d.seed;
        zb.state = { w: m.w, h: m.h, tiles: m.tiles, me: d.slot, rows: [], zombies: [], loot: [], inv: d.inv, hand: d.hand, roam: null };
      }
      zb.state.me = d.slot;
      zb.state.inv = d.inv;
      zb.state.hand = d.hand;
      if (zb.running) return;
      zb.running = true;
      // stops itself on the next tick once the bot is stopped (and never sends after that)
      const h = setInterval(() => {
        if (stopped() || !zb.state) {
          clearInterval(h);
          zb.running = false;
          if (!stopped()) send({ a: 'pad', x: 0, y: 0, p: 0, b: 0 });
          return;
        }
        const pad = botPad(zb.state);
        // the attack button is held, "use" too (reviving takes a while)
        send({ a: 'pad', x: pad.x, y: pad.y, p: 0, b: pad.b });
        if (++zb.n % 10 === 0) {
          const act = botAction(zb.state);
          if (act) send(act);
        }
      }, 100);
    },
    event(e: ZombiePlayerEvent) {
      const s = zb.state;
      if (e.e !== 'tick' || !s) return;
      if (e.full) s.tiles = Uint8Array.from(e.full, (ch) => ch.charCodeAt(0) - 48);
      else for (const [i, c] of e.d) s.tiles[i] = c;
      s.rows = e.p;
      s.zombies = e.z;
      if (e.l) s.loot = e.l;
    },
  };
}

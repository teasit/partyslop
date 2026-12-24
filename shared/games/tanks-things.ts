/**
 * Panzerschlacht – what stands on the battlefield: sandbags, bunkers, ruins, parked vehicles and
 * things that blow up. Each is a model of the kit (shared/models/packs/battlefield.ts) as a picture
 * from the side, and every pixel of the picture is a cell of the world (THING + its index): cover
 * that is shot to pieces pixel by pixel. What the cells do – solid, breakable, falling – is in
 * tanks-world.ts; this file has the models, so the screens load it on demand (for the colours) and
 * only the server puts things on a map.
 */
import { bakeSprite, type Picture } from '../models/bake.ts';
import { FACE_RIGHT, PACK } from '../models/packs/battlefield.ts';
import { rng } from '../rng.ts';
import type { Cover, Vehicle } from './tanks.ts';
import {
  AIR,
  DIRT,
  MAX_THINGS,
  THING,
  cellAt,
  pieces,
  topAt,
  STONE,
  FLUID,
  type Pose,
  type Theme,
  type ThingKind,
  type World,
} from './tanks-world.ts';

/** field pixels per metre: a tank (3.5 m) is about as long as the players' ones */
const SCALE = 10;

interface ThingDef {
  model: string;
  variant?: number;
  /** seen from the side: vehicles and guns, which look towards the viewer otherwise */
  side?: boolean;
  tint?: number;
}

const DEFS: Record<ThingKind, ThingDef> = {
  sandbags: { model: 'sandbags' },
  sandwall: { model: 'sandbags', variant: 2 },
  hedgehog: { model: 'tank-trap' },
  teeth: { model: 'tank-trap', variant: 1 },
  palisade: { model: 'tank-trap', variant: 2 },
  wire: { model: 'barbed-wire' },
  bunker: { model: 'bunker' },
  tent: { model: 'command-tent' },
  watchtower: { model: 'watchtower' },
  house: { model: 'ruined-house' },
  gable: { model: 'ruined-house', variant: 1 },
  chimney: { model: 'ruined-house', variant: 2 },
  tower: { model: 'ruined-tower' },
  wall: { model: 'ruined-tower', variant: 1 },
  rampart: { model: 'castle-wall' },
  breach: { model: 'castle-wall', variant: 2 },
  windmill: { model: 'windmill' },
  silo: { model: 'silo' },
  tank: { model: 'tank', side: true },
  heavy: { model: 'tank', variant: 1, side: true },
  wreck: { model: 'tank', side: true, tint: 0x5a5058 },
  jeep: { model: 'jeep', side: true },
  truck: { model: 'army-truck', side: true },
  halftrack: { model: 'half-track', side: true },
  fieldgun: { model: 'field-gun', side: true },
  cannon: { model: 'old-cannon', side: true },
  radar: { model: 'radar', side: true },
  plane: { model: 'prop-plane', side: true },
  helicopter: { model: 'army-helicopter', side: true },
  boat: { model: 'landing-craft', side: true },
  excavator: { model: 'excavator', side: true },
  bulldozer: { model: 'bulldozer', side: true },
  oilpump: { model: 'oil-pump' },
  watertower: { model: 'water-tank' },
  // these go off (BOOMS)
  fueltank: { model: 'water-tank', variant: 2, tint: 0xe23b3b },
  gasball: { model: 'water-tank', variant: 1 },
  rocket: { model: 'missile' },
  launcher: { model: 'army-truck', variant: 1, side: true },
  bomb: { model: 'air-bomb', variant: 2 },
  shells: { model: 'ammo-shells' },
};
export const THING_KINDS = Object.keys(DEFS) as ThingKind[];

/** What stands where, and how often compared with the others. */
type Mix = Partial<Record<ThingKind, number>>;
const FIELDWORKS: Mix = { sandbags: 2, sandwall: 3, hedgehog: 2, bunker: 2, shells: 1, bomb: 1 };
export const MIXES: Record<Theme, Mix> = {
  meadow: { ...FIELDWORKS, windmill: 2, silo: 2, tank: 2, truck: 3, jeep: 2, fueltank: 2 },
  desert: { ...FIELDWORKS, oilpump: 3, wall: 2, tower: 2, jeep: 3, helicopter: 2, fueltank: 3 },
  snow: { ...FIELDWORKS, teeth: 2, palisade: 2, halftrack: 4, tent: 2, watchtower: 2, rocket: 2 },
  night: { ...FIELDWORKS, radar: 3, watchtower: 2, plane: 2, launcher: 3, rocket: 2, heavy: 3 },
  lava: {
    hedgehog: 3,
    teeth: 2,
    excavator: 3,
    bulldozer: 3,
    gasball: 2,
    fueltank: 2,
    wall: 2,
    bomb: 1,
    shells: 1,
  },
  island: { ...FIELDWORKS, rampart: 2, breach: 2, cannon: 4, boat: 3, tent: 2, fueltank: 2 },
  warzone: {
    ...FIELDWORKS,
    wreck: 6,
    house: 3,
    gable: 3,
    chimney: 3,
    wire: 2,
    plane: 2,
    fieldgun: 3,
    launcher: 2,
    fueltank: 1,
  },
  // a planet has no level ground
  space: {},
  city: { sandbags: 3, sandwall: 2, watertower: 2, radar: 2, gasball: 1, bomb: 1, shells: 1 },
};

const pictures = new Map<string, Picture>();
/** A thing from the side, looking right (`f` −1: left). Baked once, about 2 ms. */
export function thingPicture(k: ThingKind, f = 1): Picture {
  const key = `${k}${f}`;
  let pic = pictures.get(key);
  if (!pic) {
    if (f < 0) pic = mirrored(thingPicture(k));
    else {
      pic = fromSide(DEFS[k]);
    }
    pictures.set(key, pic);
  }
  return pic;
}

/** a model from the side, looking right, without the empty space around it */
function fromSide(d: ThingDef, scale = SCALE): Picture {
  const m = PACK.models.find((o) => o.id === d.model);
  if (!m) throw new Error(`tanks: no model ${d.model}`);
  const { variant, tint } = d;
  return trimmed(bakeSprite(m, { view: 'side', scale, variant, tint, ...(d.side && FACE_RIGHT) }));
}

/** what the players drive (the plain tank is drawn by hand): each about as wide as that one */
const HULLS: Record<Exclude<Vehicle, 'tank'>, ThingDef & { scale: number }> = {
  jeep: { model: 'jeep', side: true, scale: 10 },
  halftrack: { model: 'half-track', side: true, scale: 7.5 },
  heavy: { model: 'tank-base', variant: 1, side: true, scale: 11 },
};
/** A player's vehicle in their colour, looking right; not kept (the screens keep their canvas). */
export const vehiclePicture = (v: Exclude<Vehicle, 'tank'>, tint: number): Picture =>
  fromSide({ ...HULLS[v], tint }, HULLS[v].scale);

/** without the empty rows and columns around it: its last row stands on the ground */
function trimmed(p: Picture): Picture {
  let [x0, y0, x1, y1] = [p.w, p.h, -1, -1];
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!inPicture(p, x, y)) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = y;
    }
  const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * p.w + x0) * 4;
    data.set(p.data.subarray(from, from + w * 4), y * w * 4);
  }
  return { w, h, data };
}

function mirrored({ w, h, data }: Picture): Picture {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out.set(data.subarray(i, i + 4), (y * w + w - 1 - x) * 4);
    }
  return { w, h, data: out };
}

/** Is there something at (x, y) of the picture? */
export const inPicture = (p: Picture, x: number, y: number) =>
  x >= 0 && y >= 0 && x < p.w && y < p.h && p.data[(y * p.w + x) * 4 + 3] > 127;

/**
 * the earth may differ this much under a thing of this width: it is levelled, half cut away, half
 * filled up. Concrete isn't cut (much)
 */
const uneven = (w: number, stone: boolean) => (stone ? 4 : 6 + w * 0.45);
/** things stay this far from a tank's start: it can roll a little and see over them */
const FREE = 27;
/** … and this far from each other */
const GAP = 6;

/**
 * Puts a thing down with its middle at x: on the ground there, which is levelled under it. False
 * where it doesn't fit (a slope, water, the edge, no room).
 */
export function placeThing(wd: World, k: ThingKind, x: number, f = 1): boolean {
  if (wd.things.length >= MAX_THINGS) return false;
  const pic = thingPicture(k, f);
  const x0 = Math.round(x - pic.w / 2);
  if (x0 < 2 || x0 + pic.w > wd.w - 2) return false;
  // the ground under it
  const tops: number[] = [];
  let stone = false;
  for (let i = 0; i < pic.w; i++) {
    const y = topAt(wd, x0 + i);
    const c = cellAt(wd, x0 + i, y);
    if (y >= wd.h || c === FLUID || c >= THING) return false;
    tops.push(y);
    stone ||= c === STONE;
  }
  const sorted = [...tops].sort((a, b) => a - b);
  if (sorted[sorted.length - 1] - sorted[0] > uneven(pic.w, stone)) return false;
  const foot = sorted[Math.floor(sorted.length / 2)];
  const y0 = foot - pic.h;
  if (y0 < 4) return false;
  const code = THING + wd.things.length;
  for (let i = 0; i < pic.w; i++) {
    const cx = x0 + i;
    const under = cellAt(wd, cx, tops[i]) === STONE ? STONE : DIRT;
    for (let y = foot; y < tops[i]; y++) wd.cells[y * wd.w + cx] = under;
    for (let y = tops[i]; y < foot; y++) wd.cells[y * wd.w + cx] = AIR;
    for (let j = 0; j < pic.h; j++) {
      const at = (y0 + j) * wd.w + cx;
      if (inPicture(pic, i, j) && wd.cells[at] === AIR) wd.cells[at] = code;
    }
  }
  wd.things.push({ k, x: x0, y: y0, f });
  // loose pixels beside the big piece would fall down at the first shot
  const [, ...loose] = pieces(wd, code).sort((a, b) => b.length - a.length);
  for (const p of loose) for (const i of p) wd.cells[i] = AIR;
  return true;
}

/** how many things: per tank, and some more */
const AMOUNT: Record<Cover, [number, number]> = {
  none: [0, 0],
  few: [0.5, 1],
  normal: [1, 3],
  lots: [2, 5],
};

/**
 * Puts cover on a map: first one thing beside every tank (on the side of the field's middle, where
 * the shots come from), then the rest anywhere. The same for the same seed.
 */
export function furnish(wd: World, spawns: readonly Pose[], cover: Cover, seed: number) {
  const r = rng(seed ^ 0x7a9c);
  const mix = Object.entries(MIXES[wd.theme]) as [ThingKind, number][];
  if (!mix.length) return;
  const total = mix.reduce((a, [, n]) => a + n, 0);
  const pick = () => {
    let x = r() * total;
    for (const [k, n] of mix) if ((x -= n) < 0) return k;
    return mix[0][0];
  };
  const [per, more] = AMOUNT[cover];
  const want = Math.round(per * spawns.length + more * (wd.w / 640));
  const half = (k: ThingKind) => thingPicture(k).w / 2;
  const free = (k: ThingKind, x: number) =>
    spawns.every((s) => Math.abs(s.x - x) >= half(k) + FREE) &&
    wd.things.every((t) => Math.abs(t.x + half(t.k) - x) >= half(t.k) + half(k) + GAP);
  // every tank is the first now and then
  const hosts = spawns
    .map((s) => ({ s, at: r() }))
    .sort((a, b) => a.at - b.at)
    .map((o) => o.s);
  let last: ThingKind | null = null;
  for (let i = 0; i < want; i++) {
    const host = hosts[i];
    // a kind first, then a place for it: otherwise only the small ones would find one
    search: for (let kinds = 0; kinds < 8; kinds++) {
      const k = pick();
      if (k === last) continue;
      for (let tries = 0; tries < 24; tries++) {
        // in the first tries beside the tank (rather towards the middle), then anywhere
        const side = host && host.x < wd.w / 2 === tries < 6 ? 1 : -1;
        const x =
          host && tries < 12 ? host.x + side * (half(k) + FREE + r() * 24) : 20 + r() * (wd.w - 40);
        // it looks towards the middle more often than not
        const f = x < wd.w / 2 === r() < 0.75 ? 1 : -1;
        if (!free(k, x) || !placeThing(wd, k, x, f)) continue;
        last = k;
        break search;
      }
    }
  }
}

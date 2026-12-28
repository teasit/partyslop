/**
 * Where Autoscooter is played: a round platform on a stand – its outer rings fall one by one – and
 * the fair around it at night. The same for the TV (from straight above) and the phones.
 */
import {
  Container3D,
  FlatMaterial,
  Geo,
  Mesh3D,
  asWritten,
  rgbOf,
  shade,
  type ModelKit,
  type RGB,
} from '/js/common/3d/index.js';
import { RINGS, RING_S, RING_W, SHRINK_AT, ringWarning } from '/shared/games/scooter.js';
import { hotdogStand } from '/shared/models/packs/city.js';
import {
  bigTop,
  carousel,
  fairStall,
  ferrisWheel,
  ticketBooth,
} from '/shared/models/packs/fairground.js';
import { leafyTree } from '/shared/models/packs/nature.js';
import { popcornMachine } from '/shared/models/packs/retro.js';
import { bouncyCastle, lanternGarland } from '/shared/models/packs/seasons.js';
import type { Placed } from '/shared/models/model.js';
import { rng } from '/shared/rng.js';

const TAU = Math.PI * 2;
/** the fair lies so far below the platform (m) */
export const GROUND_Y = -3;
const THICK = 0.45;
const SIDES = 48;
/** a ring that falls is gone after this (s) */
const DROP_S = 1.4;
/** the plates of the floor, light and dark */
const PLATES = [0x332c68, 0x29235a];
/** the lamps along the edge of every ring, from the outside in */
const EDGES = [0xff4f9a, 0xffd23f, 0x3ef2ff, 0x6fdc4a, 0xff9a3c];

const ring = (r: number, y: number, i: number) => {
  const a = (i / SIDES) * TAU;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
};

/** A piece of the floor from r0 to r1, lit from the middle, with its lamps on the outer edge. */
function ringMesh(r0: number, r1: number, edge: RGB) {
  const solid = new Geo(),
    glow = new Geo();
  const floor = r1 - 0.2;
  const steps = Math.max(1, Math.round((floor - r0) / 1.4));
  for (let k = 0; k < steps; k++) {
    const [a, b] = [r0 + ((floor - r0) * k) / steps, r0 + ((floor - r0) * (k + 1)) / steps];
    for (let i = 0; i < SIDES; i++) {
      const c = rgbOf(PLATES[((i >> 1) + k) % 2]);
      if (a < 0.01) solid.poly([[0, 0, 0], ring(b, 0, i + 1), ring(b, 0, i)], c);
      else solid.poly([ring(a, 0, i), ring(a, 0, i + 1), ring(b, 0, i + 1), ring(b, 0, i)], c);
    }
  }
  const rim = rgbOf(0x2a2350);
  for (let i = 0; i < SIDES; i++) {
    solid.poly([ring(floor, 0, i), ring(floor, 0, i + 1), ring(r1, 0, i + 1), ring(r1, 0, i)], rim);
    solid.poly(
      [ring(r1, 0, i), ring(r1, 0, i + 1), ring(r1, -THICK, i + 1), ring(r1, -THICK, i)],
      rim,
    );
    // (what is left when the next ring is gone)
    if (r0 > 0.01)
      solid.poly(
        [ring(r0, -THICK, i), ring(r0, -THICK, i + 1), ring(r0, 0, i + 1), ring(r0, 0, i)],
        rim,
      );
    // a band of light round the side, lamps on top
    glow.poly(
      [
        ring(r1 + 0.02, -0.12, i),
        ring(r1 + 0.02, -0.12, i + 1),
        ring(r1 + 0.02, -0.3, i + 1),
        ring(r1 + 0.02, -0.3, i),
      ],
      edge,
    );
    const [u, v] = [ring(r1 - 0.15, 0.02, i + 0.2), ring(r1 - 0.15, 0.02, i + 0.8)];
    const [w, x] = [ring(r1 - 0.05, 0.02, i + 0.8), ring(r1 - 0.05, 0.02, i + 0.2)];
    glow.poly([u, v, w, x], i % 2 ? edge : shade(edge, 0.55));
  }
  return { solid: solid.build(), glow: glow.build() };
}

/** The red light over a ring that is about to fall. */
function alarmMesh(r0: number, r1: number) {
  const g = new Geo();
  for (let i = 0; i < SIDES; i++)
    g.poly(
      [ring(r0, 0.03, i), ring(r0, 0.03, i + 1), ring(r1, 0.03, i + 1), ring(r1, 0.03, i)],
      rgbOf(i % 4 < 2 ? 0xff4057 : 0xffd23f),
    );
  return g.build();
}

interface Ring {
  node: Container3D;
  alarm: Mesh3D | null;
}

export class Platform {
  /** the outermost first, the piece in the middle last */
  private rings: Ring[] = [];

  constructor(parent: Container3D, kit: ModelKit, r0: number) {
    const at = (k: number) => r0 * (1 - RING_W * k);
    for (let k = 0; k <= RINGS; k++) {
      const node = new Container3D();
      const inner = k < RINGS ? at(k + 1) : 0;
      const g = ringMesh(inner, at(k), rgbOf(EDGES[k]));
      node.addChild(
        new Mesh3D({ geometry: g.solid, material: kit.solid }),
        new Mesh3D({ geometry: g.glow, material: kit.glow }),
      );
      let alarm: Mesh3D | null = null;
      if (k < RINGS) {
        alarm = new Mesh3D({
          geometry: alarmMesh(inner, at(k)),
          material: new FlatMaterial({
            baseColor: 0xffffff,
            alphaMode: 'blend',
            alpha: 0.6,
            extraBits: [asWritten],
          }),
        });
        alarm.visible = false;
        node.addChild(alarm);
      }
      parent.addChild(node);
      this.rings.push({ node, alarm });
    }
    // what it stands on
    const g = new Geo();
    const c = rgbOf(0x2f2858);
    const foot = r0 * (1 - RING_W * RINGS) * 0.8;
    g.cone(0, GROUND_Y, 0, foot * 1.15, foot, -GROUND_Y - 0.02, 12, c);
    parent.addChild(new Mesh3D({ geometry: g.build(), material: kit.solid }));
  }

  /** `t`: seconds since the start of the round. */
  update(t: number, shrink: boolean) {
    const warn = ringWarning(t, shrink);
    this.rings.forEach(({ node, alarm }, k) => {
      const since = shrink && k < RINGS ? t - (SHRINK_AT + k * RING_S) : -1;
      node.visible = since < DROP_S;
      if (!node.visible) return;
      const fall = Math.max(0, since);
      node.position.set(0, -5 * fall * fall, 0);
      node.rotation.set(fall * 0.12, 0, fall * 0.08);
      if (!alarm) return;
      // it blinks faster and faster
      const next = warn !== null && since < 0 && since >= -warn - 0.001;
      alarm.visible = next && (warn! * (warn! < 1 ? 6 : 3)) % 1 < 0.55;
    });
  }
}

/** What stands around a platform of this radius: seen from above, and from the cars. */
function stands(R: number): Placed[] {
  const y = GROUND_Y;
  const rnd = rng(11);
  /** its front looks to the platform */
  const facing = (x: number, z: number) => Math.atan2(-x, -z);
  const put = (model: Placed['model'], x: number, z: number, o: Partial<Placed> = {}): Placed => ({
    model,
    x,
    z,
    y,
    turn: facing(x, z),
    ...o,
  });
  const list = [
    put(carousel, -(R + 6), -R * 0.42),
    put(bigTop, -(R + 6.5), R * 0.72 + 1, { tint: 0x4a8cff }),
    put(ferrisWheel, R + 8.5, R * 0.62 + 1, { turn: -0.25 }),
    put(bouncyCastle, R + 6.5, -R * 0.55, { scale: 1.2 }),
    put(ticketBooth, R + 2.6, -0.6),
    put(popcornMachine, -(R + 2.3), R * 0.2, { scale: 1.2 }),
    put(hotdogStand, -(R * 0.78), R + 1),
    put(fairStall, 0, -(R + 3.2)),
    put(fairStall, R * 0.55, -(R + 2.4), { variant: 1 }),
    put(fairStall, -R * 0.55, -(R + 2.4), { variant: 2 }),
    put(fairStall, R * 0.4, R + 2.8, { variant: 2 }),
    put(fairStall, -R * 0.2, R + 3.2, { variant: 1 }),
  ];
  // further out, for whoever sits in a car: more tents and stalls, then trees
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * TAU;
    const d = R + 17 + rnd() * 4;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    if (i % 5 === 2) list.push(put(bigTop, x, z, { tint: [0x6fdc4a, 0xff9a3c, 0x8a5cff][i % 3] }));
    else list.push(put(fairStall, x, z, { variant: i % 3, seed: i, scale: 1.25 }));
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rnd() * 0.1;
    const d = R + 26 + rnd() * 10;
    list.push(
      put(leafyTree, Math.cos(a) * d, Math.sin(a) * d, { seed: i % 4, scale: 1.1 + rnd() * 0.7 }),
    );
  }
  return list;
}

/** Strings of lanterns round the platform. */
const lanterns = (R: number): Placed[] =>
  [0.12, 0.38, 0.62, 0.88].flatMap((k) =>
    [0, Math.PI].map((half) => {
      const a = half + k * Math.PI;
      const d = R + 1.7;
      return {
        model: lanternGarland,
        variant: 1,
        x: Math.cos(a) * d,
        y: GROUND_Y,
        z: Math.sin(a) * d,
        turn: Math.atan2(-Math.cos(a), -Math.sin(a)),
      };
    }),
  );

/** The ground: a square of plates with warm light around everything that shines. */
function plaza(lights: Placed[], R: number) {
  const g = new Geo();
  const S = 1.5;
  const N = Math.ceil((R + 24) / S);
  const [stone, grass] = [rgbOf(0x3a3166), rgbOf(0x1f4a48)];
  const warm = rgbOf(0xffa860);
  for (let i = -N; i < N; i++)
    for (let j = -N; j < N; j++) {
      const [x, z] = [(i + 0.5) * S, (j + 0.5) * S];
      const d = Math.hypot(x, z);
      if (d > R + 24) continue;
      const base = d > R + 12.5 + ((i * 7 + j * 13) % 5) * 0.5 ? grass : stone;
      let k = 0;
      for (const l of lights) {
        const q = Math.hypot(x - l.x, z - l.z);
        if (q < 9) k += (1 - q / 9) ** 2;
      }
      k = Math.min(0.75, k * 0.6);
      const tint = 0.92 + ((i + j) & 1) * 0.12;
      const c = base.map((v, n) => (v + (warm[n] - v) * k * 0.6) * tint) as RGB;
      const [x0, z0, y] = [i * S, j * S, GROUND_Y];
      g.poly(
        [
          [x0, y, z0],
          [x0, y, z0 + S],
          [x0 + S, y, z0 + S],
          [x0 + S, y, z0],
        ],
        c,
      );
    }
  // … and dark meadow to the horizon
  const far = rgbOf(0x1a3f44);
  for (let i = 0; i < 24; i++) {
    const p = (r: number, q: number) => [
      Math.cos((q / 24) * TAU) * r,
      GROUND_Y - 0.05,
      Math.sin((q / 24) * TAU) * r,
    ];
    g.poly([p(R + 21, i), p(R + 21, i + 1), p(300, i + 1), p(300, i)], far);
  }
  return g.build();
}

/** Builds the fair. `lean`: a weak device – nothing in it moves. */
export function buildFair(parent: Container3D, kit: ModelKit, R: number, lean: boolean) {
  const list = stands(R);
  const lit = list.filter((p) => p.model !== leafyTree);
  parent.addChild(
    new Mesh3D({
      geometry: plaza(lit, R),
      material: new FlatMaterial({
        baseColor: 0xffffff,
        extraBits: [asWritten],
      }),
    }),
  );
  // (only the rides move: every moving part is a draw call of its own)
  const rides = [carousel, ferrisWheel];
  const moves = (p: Placed) => !lean && rides.includes(p.model);
  kit.scenery(
    [...list, ...lanterns(R)].filter((p) => !moves(p)),
    { still: true },
  );
  kit.scenery(list.filter(moves));
}

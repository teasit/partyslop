/**
 * A furnished map of Hordenalarm on the TV (shared/games/horde-levels.ts): the level of the pixel
 * kit, the things and small things as pictures of their models, the gates and holes that glow when
 * zombies come, and at night a torch for every player.
 *
 *   prepareArena(map);                     // the intro: paints it while the rules are on the screen
 *   const arena = await takeArena(map);    // the stage: the prepared one, or a new one
 */
import { Particle, ParticleContainer, Sprite, Texture } from '/vendor/pixi.mjs';
import { Atlas } from '/js/common/atlas.js';
import { modelSprite } from '/js/common/model-sprites.js';
import { coneCanvas, lightCanvas } from '/js/common/pixel-art.js';
import { FxPlayer, LevelView } from '/js/common/pixel-stage.js';
import {
  furnished,
  mapRows,
  MAP_H,
  MAP_W,
  type FurnishedId,
  type MapId,
} from '/shared/games/horde.js';
import { FURNISHED } from '/shared/games/horde-maps.js';
import {
  footOf,
  levelOf,
  LOOKS,
  type HordeDeco,
  type HordeLook,
  type HordePack,
} from '/shared/games/horde-levels.js';
import type { Model, ModelPack } from '/shared/models/model.js';
import type { PlacedDecal } from '/shared/pixels/level.js';
import { themeOf } from '/shared/pixels/themes.js';
import { TILE } from '/shared/pixels/tiles.js';

const PACKS: Record<HordePack, () => Promise<{ PACK: ModelPack }>> = {
  basics: () => import('/shared/models/packs/basics.js'),
  battlefield: () => import('/shared/models/packs/battlefield.js'),
  city: () => import('/shared/models/packs/city.js'),
  nature: () => import('/shared/models/packs/nature.js'),
  pickups: () => import('/shared/models/packs/pickups.js'),
  retro: () => import('/shared/models/packs/retro.js'),
  seasons: () => import('/shared/models/packs/seasons.js'),
  space: () => import('/shared/models/packs/space.js'),
};

/** pixels per metre of a model: a car is three tiles long */
const SCALE = 24;
/** from this night on the players carry torches */
const DARK = 0.2;
const DANGER = 0xff4030;

/** A gate: the middle of its first tile, its size in tiles, or a hole in the floor. */
interface Gate {
  x: number;
  y: number;
  w: number;
  h: number;
  hole: boolean;
}

/** Something tall: it turns see-through while a player stands behind it. */
interface Tall {
  sprite: Sprite;
  left: number;
  right: number;
  top: number;
  foot: number;
}

export class Arena {
  level: LevelView;
  look: HordeLook;
  /** things among the figures (sorted by zIndex) */
  objects: Sprite[] = [];
  /** over the dark: the torches, and the effects of the map */
  torches = new ParticleContainer({
    blendMode: 'add',
    dynamicProperties: { position: true, rotation: true },
  });
  fx = new FxPlayer();
  dark: boolean;
  private talls: Tall[] = [];
  private glows: Sprite[] = [];
  private holes = new Set<number>();
  private lit: Particle[] = [];
  private textures = new Map<HTMLCanvasElement, Texture>();
  private pictures = new Map<Sprite, HTMLCanvasElement>();
  private things: Atlas;
  private time = 0;

  constructor(id: FurnishedId, models: Map<string, Model>) {
    const look = (this.look = LOOKS[id]);
    const theme = themeOf(look.theme);
    this.dark = theme.night >= DARK;
    const def = levelOf(id, theme.lamp);
    // what lies on the floor goes into the picture of the floor: no sprites for it
    const floor: PlacedDecal[] = [...(def.decals ?? [])];
    const gates: Gate[] = [];
    mapRows(id).forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== 'Z' && ch !== 'G') return;
        const at = { x: x + 0.5, y: y + 0.5 };
        if (ch === 'G') {
          this.holes.add(y * MAP_W + x);
          gates.push({ ...at, w: 1, h: 1, hole: true });
          if ('decal' in look.hole)
            floor.push({ ...at, id: look.hole.decal, size: look.hole.size });
          else this.addThing({ model: look.hole.model, ...at }, models, floor);
          return;
        }
        const side = x === 0 || x === MAP_W - 1;
        if (look.stripes) floor.push({ ...at, id: 'hazard', turn: side ? 1 : 0 });
        // the tiles of one gate glow as one
        const g = gates.find((o) => !o.hole && (side ? o.x === at.x : o.y === at.y));
        if (!g) gates.push({ ...at, w: 1, h: 1, hole: false });
        else if (side) g.h++;
        else g.w++;
      }),
    );
    for (const t of FURNISHED[id].things)
      this.talls.push(this.addThing({ ...t, ...footOf(t) }, models, floor));
    for (const d of look.deco) this.addThing(d, models, floor);
    this.things = new Atlas(this.pictures.values());
    for (const [s, c] of this.pictures) s.texture = this.things.of(c);
    this.level = new LevelView({ ...def, decals: floor });
    if (look.walls !== undefined) for (const w of this.level.walls) w.tint = look.walls;
    for (const g of gates) {
      const glow = this.sprite(lightCanvas(g.hole ? 26 : 34, { color: DANGER, squash: 0.7 }));
      glow.anchor.set(0.5);
      glow.position.set((g.x + (g.w - 1) / 2) * TILE, (g.y + (g.h - 1) / 2) * TILE);
      glow.scale.set((g.w + 1) / 2, (g.h + 1) / 2);
      glow.blendMode = 'add';
      this.level.light.addChild(glow);
      this.glows.push(glow);
    }
  }

  /** A thing among the figures; its shadow goes to the `floor`. */
  private addThing(d: HordeDeco, models: Map<string, Model>, floor: PlacedDecal[]): Tall {
    const m = models.get(d.model);
    if (!m) throw new Error(`horde: no model ${d.model}`);
    const { turn, variant, tint } = d;
    const seed = Math.round(d.x * 7 + d.y * 13);
    const scale = SCALE * (d.scale ?? 1);
    const pic = modelSprite(m, { turn, variant, tint, seed, view: 'field', scale });
    const [x, y] = [Math.round(d.x * TILE), Math.round(d.y * TILE)];
    if (m.solid) {
      const wide = 'r' in m.solid ? m.solid.r * 2 : Math.max(m.solid.w, m.solid.d);
      const size = Math.min(110, Math.round(wide * 34 * (d.scale ?? 1) + 8));
      floor.push({ id: 'shadow', x: d.x, y: d.y, size });
    }
    const sprite = new Sprite();
    this.pictures.set(sprite, pic.canvas);
    sprite.pivot.set(pic.ax, pic.ay);
    sprite.position.set(x, y);
    sprite.zIndex = y;
    this.objects.push(sprite);
    const left = x - pic.ax;
    return { sprite, left, right: left + pic.canvas.width, top: y - pic.ay, foot: y };
  }

  private textureOf(c: HTMLCanvasElement): Texture {
    let t = this.textures.get(c);
    if (!t) this.textures.set(c, (t = Texture.from(c, true)));
    return t;
  }

  private sprite(c: HTMLCanvasElement): Sprite {
    return new Sprite(this.textureOf(c));
  }

  /** Is there a hole at this place (tiles)? */
  holeAt(x: number, y: number): boolean {
    return this.holes.has(Math.floor(y) * MAP_W + Math.floor(x));
  }

  /** Somebody comes out of the hole at (x, y), tiles. */
  rise(x: number, y: number) {
    this.fx.play(this.look.rise, x * TILE, y * TILE);
  }

  /** The torches of the players standing: where (px) and in which direction. */
  shine(at: { x: number; y: number; aim: number }[]) {
    if (!this.dark) return;
    while (this.lit.length < at.length) {
      const texture = this.textureOf(coneCanvas(190, 0.95));
      this.lit.push(new Particle({ texture, anchorY: 0.5, alpha: 0.22 }));
    }
    const { particleChildren: shown } = this.torches;
    if (shown.length !== at.length) {
      shown.splice(0, shown.length, ...this.lit.slice(0, at.length));
      this.torches.update();
    }
    at.forEach((p, i) => {
      const cone = this.lit[i];
      // it starts in front of the player: four lamps on one avatar would bleach it
      cone.x = p.x + Math.cos(p.aim) * 16;
      cone.y = p.y + Math.sin(p.aim) * 16;
      cone.rotation = p.aim;
    });
  }

  /** `behind`: the feet of the players, px. */
  update(dt: number, behind: [number, number][]) {
    this.time += dt;
    this.level.update(dt);
    this.fx.update(dt);
    this.glows.forEach((g, i) => (g.alpha = 0.45 + Math.sin(this.time * 2.4 + i * 0.9) * 0.2));
    for (const t of this.talls) {
      const hides = behind.some(
        // only what covers most of a figure, not just its feet
        ([x, y]) => x > t.left + 4 && x < t.right - 4 && y < t.foot && y - 26 > t.top,
      );
      const goal = hides ? 0.45 : 1;
      t.sprite.alpha += (goal - t.sprite.alpha) * Math.min(1, dt * 8);
    }
  }

  destroy() {
    this.level.destroy();
    this.fx.destroy();
    this.torches.destroy({ children: true });
    for (const s of this.objects) if (!s.destroyed) s.destroy();
    this.things.destroy();
    for (const t of this.textures.values()) t.destroy(true);
  }
}

async function build(id: FurnishedId): Promise<Arena> {
  const packs = await Promise.all(LOOKS[id].packs.map((p) => PACKS[p]()));
  return new Arena(id, new Map(packs.flatMap((p) => p.PACK.models).map((m) => [m.id, m])));
}

let ready: { id: MapId; arena: Promise<Arena> } | null = null;

/** Paints a map ahead of the game (it takes a moment on a slow TV); halls need nothing. */
export function prepareArena(id: MapId) {
  if (!furnished(id) || ready?.id === id) return;
  dropArena();
  ready = { id, arena: build(id as FurnishedId) };
  // the stage asks again, and shows what went wrong
  ready.arena.catch(() => {});
}

/** The prepared map, or a new one; null: a hall. It belongs to the caller. */
export async function takeArena(id: MapId): Promise<Arena | null> {
  if (!furnished(id)) return null;
  prepareArena(id);
  const { arena } = ready!;
  ready = null;
  return arena;
}

/** The game went away before it needed the map. */
export function dropArena() {
  ready?.arena.then((a) => a.destroy()).catch(() => {});
  ready = null;
}

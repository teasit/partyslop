/**
 * The pixel-art kit on a PixiJS stage (./stage2d.ts): a level with moving liquids and blinking
 * walls, and a player for effects. One stage unit is one pixel of the avatars, 32 are a cell.
 *
 *   const level = new LevelView({ theme: 'sewer', rows, seed: 3 });
 *   world.addChild(level.floor, objects);          // objects.sortableChildren = true
 *   objects.addChild(...level.walls);              // sorted by zIndex = the line they stand on
 *   world.addChild(level.light);                   // last: night, fog and lamps lie over everything
 *   const fx = new FxPlayer();
 *   world.addChild(fx);
 *   fx.play('explosion', x, y);
 *   const shield = fx.play('shield', x, y);        // loops until shield.stop()
 *
 *   frame(dt) { level.update(dt); fx.update(dt); }
 *   destroy() { level.destroy(); fx.destroy(); super.destroy(); }       // they own their textures
 */
import { BufferImageSource, Container, Sprite, Texture, TilingSprite } from '/vendor/pixi.mjs';
import type { FxId, FxOptions } from '/shared/pixels/fx.js';
import { buildLevel, liquidAreas, type Level, type LevelDef } from '/shared/pixels/level.js';
import {
  darkness,
  flicker,
  fogTile,
  lampLight,
  nightWithLamps,
  vignette,
} from '/shared/pixels/light.js';
import { Raster, SHADE } from '/shared/pixels/paint.js';
import { themeOf } from '/shared/pixels/themes.js';
import { LIQUID_FRAMES, TILE, isLiquid } from '/shared/pixels/tiles.js';
import { WALL_FRAMES, WALL_UP, wallOf, wallPieces, type WallPiece } from '/shared/pixels/walls.js';
import { Atlas } from './atlas.js';
import { fxFrames, tileCanvas } from './pixel-art.js';
import { Picture } from './picture.js';
import { rasterCanvas } from './raster-canvas.js';

/** frames per second of the liquids and of what blinks on walls */
const LIQUID_FPS = 6;
const WALL_FPS = 3;
/** a rounded shore opens the ground so far beside its cell at most (px) */
const SHORE = 8;

export class LevelView {
  level: Level;
  /** the floor: liquids below, the picture of the ground above them */
  floor = new Container();
  /** one sprite per run of blocks side by side, its zIndex is their foot line */
  walls: Sprite[] = [];
  /** over everything: the fog and the dark of the theme, its lamps (they flicker, `steady` ones don't), dark corners */
  light = new Container();
  private lamps: Sprite[] = [];
  private pools: TilingSprite[] = [];
  private liquids: Texture[] = [];
  private blocks: Atlas;
  private rows: { sprite: Sprite; frames: Texture[] }[] = [];
  private owned: Texture[] = [];
  private time = 0;

  constructor(def: LevelDef) {
    this.level = buildLevel(def, { holes: true });
    const { w, h, ground } = this.level;
    const t = themeOf(def.theme);
    if (isLiquid(t.liquid) && def.rows.some((r) => r.includes('~'))) {
      this.liquids = Array.from({ length: LIQUID_FRAMES }, (_, frame) =>
        this.own(tileCanvas(t.liquid, { frame, size: 2, neon: t.neon })),
      );
      for (const a of liquidAreas(this.level)) {
        const x = Math.max(0, a.x * TILE - SHORE);
        const y = Math.max(0, a.y * TILE - SHORE);
        const pool = new TilingSprite({
          texture: this.liquids[0],
          width: Math.min(w * TILE, (a.x + a.w) * TILE + SHORE) - x,
          height: Math.min(h * TILE, (a.y + a.h) * TILE + SHORE) - y,
        });
        pool.position.set(x, y);
        // the waves go on from one area to the next
        pool.tilePosition.set(-x, -y);
        this.pools.push(pool);
        this.floor.addChild(pool);
      }
    }
    this.floor.addChild(new Picture(this.own(rasterCanvas(ground))));
    const blinks = this.level.walls.some((p) => wallOf(p.id).blinks);
    const films = [this.level.walls];
    for (let frame = 1; blinks && frame < WALL_FRAMES; frame++)
      films.push(wallPieces(w, h, this.level.wall, def.seed ?? 1, { neon: t.neon, frame }));
    // neighbours in a row are one sprite: no wide pictures that are mostly air
    const runs: { cy: number; x: number; pics: HTMLCanvasElement[] }[] = [];
    this.level.walls.forEach((p, i) => {
      const before = this.level.walls[i - 1];
      if (before?.cy === p.cy && before.cx === p.cx - 1) return;
      let n = 1;
      while (this.level.walls[i + n]?.cy === p.cy && this.level.walls[i + n].cx === p.cx + n) n++;
      const moves = this.level.walls.slice(i, i + n).some((q) => wallOf(q.id).blinks);
      const pics = (moves ? films : films.slice(0, 1)).map((f) => this.strip(f.slice(i, i + n)));
      runs.push({ cy: p.cy, x: p.x, pics });
    });
    this.blocks = new Atlas(runs.flatMap((r) => r.pics));
    for (const { cy, x, pics } of runs) {
      const frames = pics.map((c) => this.blocks.of(c));
      const sprite = new Sprite(frames[0]);
      sprite.position.set(x, cy * TILE - WALL_UP);
      sprite.zIndex = (cy + 1) * TILE;
      this.walls.push(sprite);
      if (pics.length > 1) this.rows.push({ sprite, frames });
    }
    this.lightUp();
  }

  /** The same light as in `drawLevel`, as layers. */
  private lightUp() {
    const { w, h, lamps, def } = this.level;
    const t = themeOf(def.theme);
    const [pw, ph] = [w * TILE, h * TILE];
    const over = new Raster(pw, ph);
    if (t.fog !== undefined) over.lay(fogTile(pw, ph, { color: t.fog, seed: 5, a: 0.26 }), 0, 0);
    if (t.night) over.lay(darkness(pw, ph, lamps, { a: t.night, color: t.dark }), 0, 0);
    over.lay(
      vignette(pw, ph, t.night ? { color: t.dark, a: 0.6 } : { color: SHADE, a: 0.4 }),
      0,
      0,
    );
    const night = new Texture({
      source: new BufferImageSource({
        resource: nightWithLamps(
          over,
          lamps.filter((l) => l.steady),
        ),
        width: pw,
        height: ph,
        alphaMode: 'premultiplied-alpha',
      }),
    });
    this.owned.push(night);
    this.light.addChild(new Picture(night));
    for (const l of lamps) {
      if (l.color === undefined || l.steady) continue;
      const { pic, x, y } = lampLight(l);
      const sprite = new Sprite(this.own(rasterCanvas(pic)));
      sprite.position.set(x, y);
      sprite.blendMode = 'add';
      this.light.addChild(sprite);
      this.lamps.push(sprite);
    }
  }

  private own(c: HTMLCanvasElement): Texture {
    const t = Texture.from(c, true);
    this.owned.push(t);
    return t;
  }

  /** blocks side by side in one picture */
  private strip(pieces: WallPiece[]): HTMLCanvasElement {
    const r = new Raster(pieces.length * TILE, TILE + WALL_UP);
    for (const p of pieces) r.lay(p.pic, p.x - pieces[0].x, 0);
    return rasterCanvas(r);
  }

  update(dt: number) {
    this.time += dt;
    const wave = this.liquids[Math.floor(this.time * LIQUID_FPS) % LIQUID_FRAMES];
    for (const p of this.pools) p.texture = wave;
    this.lamps.forEach((l, i) => (l.alpha = flicker(this.time, i + 1)));
    const f = Math.floor(this.time * WALL_FPS);
    for (const r of this.rows) r.sprite.texture = r.frames[f % r.frames.length];
  }

  destroy() {
    this.floor.destroy({ children: true });
    this.light.destroy({ children: true });
    for (const s of this.walls) s.destroy();
    this.blocks.destroy();
    for (const t of this.owned) t.destroy(true);
    this.owned = [];
  }
}

export interface PlayOptions extends FxOptions {
  /** rad, for effects with a direction (muzzle, slash, laser, arc) */
  turn?: number;
  scale?: number;
  /** times its usual speed */
  speed?: number;
  /** where it goes instead of the player itself; in a sorted layer it stands at its `y` */
  into?: Container;
  /** calls once it is over */
  then?: () => void;
}

export interface Playing {
  sprite: Sprite;
  /** ends it now (loops never end by themselves) */
  stop(): void;
}

interface Run extends Playing {
  frames: Texture[];
  fps: number;
  loop: boolean;
  age: number;
  over: boolean;
  then?: () => void;
}

/** Plays effects of shared/pixels/fx.ts; a container you put where they should be drawn. */
export class FxPlayer extends Container {
  private films = new Map<string, Texture[]>();
  private runs: Run[] = [];

  play(id: FxId, x: number, y: number, o: PlayOptions = {}): Playing {
    // three different ones are enough: two explosions side by side don't look the same
    const seed = o.seed ?? 1 + Math.floor(Math.random() * 3);
    const look = o.color === undefined ? { seed } : { seed, color: o.color };
    const film = fxFrames(id, look);
    const key = `${id}|${seed}|${o.color}`;
    let frames = this.films.get(key);
    if (!frames) this.films.set(key, (frames = film.frames.map((c) => Texture.from(c, true))));
    const sprite = new Sprite(frames[0]);
    sprite.pivot.set(film.ax, film.ay);
    sprite.position.set(x, y);
    sprite.zIndex = y;
    sprite.rotation = o.turn ?? 0;
    sprite.scale.set(o.scale ?? 1);
    if (film.add) sprite.blendMode = 'add';
    (o.into ?? this).addChild(sprite);
    const run: Run = {
      sprite,
      frames,
      fps: film.fps * (o.speed ?? 1),
      loop: film.loop,
      age: 0,
      over: false,
      then: o.then,
      stop: () => {
        run.over = true;
        sprite.visible = false;
      },
    };
    this.runs.push(run);
    return run;
  }

  /** Every frame, with the seconds since the last one. */
  update(dt: number) {
    for (const r of this.runs) {
      if (r.over || r.sprite.destroyed) continue;
      r.age += dt;
      const i = Math.floor(r.age * r.fps);
      if (r.loop || i < r.frames.length) r.sprite.texture = r.frames[i % r.frames.length];
      else r.stop();
    }
    const done = this.runs.filter((r) => r.over || r.sprite.destroyed);
    if (!done.length) return;
    this.runs = this.runs.filter((r) => !done.includes(r));
    for (const r of done) {
      if (!r.sprite.destroyed) r.sprite.destroy();
      r.then?.();
    }
  }

  /** Ends everything (a new round). */
  clear() {
    for (const r of this.runs) if (!r.sprite.destroyed) r.sprite.destroy();
    this.runs = [];
  }

  override destroy() {
    this.clear();
    for (const f of this.films.values()) for (const t of f) t.destroy(true);
    this.films.clear();
    super.destroy({ children: true });
  }
}

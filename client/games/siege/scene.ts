/**
 * The battlefield of Turmsturm (PixiJS, 640 × 360 art pixels) – the same on the TV and on every
 * phone, so nobody needs a TV: the floor with its open paths, the castle, towers, monsters and
 * soldiers (smoothed between the ticks), shots, puffs and explosions.
 */
import { Container, Graphics, Sprite, Texture } from '/vendor/pixi.mjs';
import { Atlas } from '/js/common/atlas.js';
import { Picture } from '/js/common/picture.js';
import { FxPlayer } from '/js/common/pixel-stage.js';
import { Quads } from '/js/common/quads.js';
import { Shake } from '/js/common/shake.js';
import { Stage2D } from '/js/common/stage2d.js';
import type { ModelSprite } from '/js/common/model-sprites.js';
import {
  H,
  MAPS,
  px,
  rangeOf,
  SOLDIER,
  UNIT,
  UNITS,
  W,
  type FieldInfo,
  type Row,
  type SiegeTick,
  type TowerId,
} from '/shared/games/siege.js';
import {
  boulderPic,
  castlePic,
  floorCanvas,
  propsOf,
  STEPS,
  towerPic,
  walkFrames,
} from './sprites.js';

interface Walk {
  atlas: Atlas;
  frames: { tex: Texture; ax: number; ay: number }[][];
}

interface Shown {
  sprite: Sprite;
  kind: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  hp: number;
  turn: number;
  mirror: boolean;
  fight: boolean;
  seen: number;
  /** its picture's height, for the health bar */
  h: number;
}

interface Flight {
  tower: TowerId;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  color: number;
}

/** how high what flies is over its shadow */
const FLY = 20;
/** where a shot leaves its tower, above the middle of the site */
const MUZZLE: Record<TowerId, number> = { archer: 30, mage: 42, cannon: 18, barracks: 0 };
const PUFF: Record<number, number> = { 0: 0x5fd86a, 3: 0xffffff, 6: 0xff8a3a };

export class SiegeStage extends Stage2D {
  world = new Container();
  floor: Picture | null = null;
  /** everything that stands on the floor, sorted by its foot */
  things = new Container({ sortableChildren: true });
  marks = new Graphics();
  shadows = new Quads();
  bars = new Quads();
  fx = new Quads();
  films = new FxPlayer();
  shake = new Shake();
  walks = new Map<number, Walk>();
  shown = new Map<number, Shown>();
  towers = new Map<number, { key: string; sprite: Sprite; tower: TowerId }>();
  made = new Map<HTMLCanvasElement, Texture>();
  boulders: Sprite[] = [];
  flights: Flight[] = [];
  puffs: Puff[] = [];
  field: FieldInfo;
  open = 0;
  tickN = 0;
  time = 0;
  ok = false;
  selected: { site: number; range: number } | null = null;
  /** runs before every frame (the ticks that are due) */
  before: (() => void) | null = null;

  constructor(parent: HTMLElement, field: FieldInfo) {
    super(parent, { width: W, height: H, cls: 'siege-canvas', resolution: 2 });
    this.field = field;
  }

  /** the colour of the defending / the attacking team */
  color(attack: boolean): string {
    const f = this.field;
    return f.teams[attack ? 1 - f.defend : f.defend]?.color ?? '#4a8cff';
  }

  tex(c: HTMLCanvasElement): Texture {
    let t = this.made.get(c);
    if (!t) {
      t = Texture.from(c, true);
      this.made.set(c, t);
      this.owned.push(t);
    }
    return t;
  }

  put(pic: ModelSprite, x: number, y: number): Sprite {
    const s = new Sprite(this.tex(pic.canvas));
    s.pivot.set(pic.ax, pic.ay);
    s.position.set(Math.round(x), Math.round(y));
    s.zIndex = y;
    this.things.addChild(s);
    return s;
  }

  override start() {
    const map = MAPS[this.field.map];
    this.app.stage.addChild(this.world);
    this.world.addChild(this.marks, this.shadows, this.things, this.bars, this.fx, this.films);
    for (const p of propsOf(this.field.map)) this.put(p.pic, p.x, p.y);
    const [cx, cy] = px(map.castle);
    this.put(castlePic(this.color(false)), cx, cy + 8);
    this.boulders = map.routes.map((route) => {
      const [x, y] = px(route[0]);
      // on the edge of the picture
      return this.put(
        boulderPic(),
        Math.max(22, Math.min(W - 22, x)),
        Math.max(40, Math.min(H - 8, y)),
      );
    });
    this.ok = true;
    this.setField(this.field);
    this.mark();
  }

  /** The towers and paths follow the view. */
  setField(f: FieldInfo) {
    this.field = f;
    if (!this.ok) return;
    if (f.open !== this.open) {
      const burst = this.open > 0;
      for (let i = 0; i < f.open; i++) {
        const b = this.boulders[i];
        if (burst && b.visible) {
          this.films.play('explosion', b.x, b.y - 10);
          this.shake.add(0.6);
        }
        b.visible = false;
      }
      this.open = f.open;
      this.floor?.destroy();
      this.floor = new Picture(this.tex(floorCanvas(f.map, f.open)));
      this.world.addChildAt(this.floor, 0);
    }
    const left = new Set(this.towers.keys());
    for (const t of f.towers) {
      left.delete(t.site);
      const key = `${t.tower}|${t.level}`;
      const old = this.towers.get(t.site);
      if (old?.key === key) continue;
      old?.sprite.destroy();
      const [x, y] = px(MAPS[f.map].sites[t.site]);
      const sprite = this.put(towerPic(t.tower, t.level, this.color(false)), x, y + 5);
      this.towers.set(t.site, { key, sprite, tower: t.tower });
      this.burst(x, y, 0xd8d0e4, 14);
    }
    for (const site of left) {
      const t = this.towers.get(site)!;
      this.burst(t.sprite.x, t.sprite.y - 10, 0xaaa0bc, 16);
      t.sprite.destroy();
      this.towers.delete(site);
    }
  }

  /** The chosen site and how far its tower shoots (or would). */
  select(site: number | null, tower?: TowerId, level = 1) {
    this.selected = site === null ? null : { site, range: tower ? rangeOf(tower, level) : 0 };
    if (this.ok) this.mark();
  }

  mark() {
    const g = this.marks;
    g.clear();
    if (!this.selected) return;
    const [x, y] = px(MAPS[this.field.map].sites[this.selected.site]);
    const { range } = this.selected;
    if (range)
      g.circle(x, y, range)
        .fill({ color: 0xffffff, alpha: 0.14 })
        .stroke({ color: 0xffffff, width: 1.5, alpha: 0.7 });
    g.ellipse(x, y + 1, 22, 14).stroke({ color: 0xffd23f, width: 3 });
  }

  walk(kind: number): Walk {
    let w = this.walks.get(kind);
    if (!w) {
      const pics = walkFrames(kind, this.color(kind !== SOLDIER));
      const atlas = new Atlas(pics.flat().map((p) => p.canvas));
      w = {
        atlas,
        frames: pics.map((list) =>
          list.map((p) => ({ tex: atlas.of(p.canvas), ax: p.ax, ay: p.ay })),
        ),
      };
      this.walks.set(kind, w);
    }
    return w;
  }

  push(t: SiegeTick) {
    if (!this.ok) return;
    const n = ++this.tickN;
    for (const row of t.u) this.place(row, n);
    for (const [id, s] of this.shown) {
      if (s.seen === n) continue;
      this.burst(s.x, s.y - 8, PUFF[s.kind] ?? 0xd8d0e4, s.kind >= 5 && s.kind < SOLDIER ? 26 : 8);
      s.sprite.destroy();
      this.shown.delete(id);
    }
    for (const [site, x1, y1] of t.s) {
      const tower = this.towers.get(site)?.tower;
      if (!tower) continue;
      const [x0, y] = px(MAPS[this.field.map].sites[site]);
      const y0 = y - MUZZLE[tower];
      const dur = Math.hypot(x1 - x0, y1 - y0) / (tower === 'cannon' ? 260 : 420);
      this.flights.push({ tower, x0, y0, x1, y1: y1 - 6, t: 0, dur: Math.max(0.08, dur) });
    }
  }

  place([id, kind, x, y, hp, flags]: Row, n: number) {
    let s = this.shown.get(id);
    if (!s) {
      const f = this.walk(kind).frames[0][0];
      const sprite = new Sprite(f.tex);
      this.things.addChild(sprite);
      s = {
        sprite,
        kind,
        x,
        y,
        tx: x,
        ty: y,
        hp,
        turn: 0,
        mirror: false,
        fight: false,
        seen: n,
        h: f.ay,
      };
      this.shown.set(id, s);
    }
    const [dx, dy] = [x - s.tx, y - s.ty];
    // (rounded places: a step sideways of a pixel is no turn)
    if (Math.abs(dx) > Math.abs(dy)) [s.turn, s.mirror] = [1, dx < 0];
    else if (Math.abs(dy) > 1 || (dy && !dx)) s.turn = dy < 0 ? 2 : 0;
    Object.assign(s, { tx: x, ty: y, hp, fight: (flags & 1) !== 0, seen: n });
  }

  burst(x: number, y: number, color: number, n: number) {
    for (let i = 0; i < n; i++)
      this.puffs.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 70,
        vy: -Math.random() * 60,
        t: 0,
        life: 0.3 + Math.random() * 0.35,
        color,
      });
  }

  /** The castle is hit. */
  hit(hearts: number) {
    const [x, y] = px(MAPS[this.field.map].castle);
    this.burst(x, y - 14, 0xff4057, 10 + hearts * 4);
    this.shake.add(0.2 + hearts * 0.1);
  }

  /** The castle falls. */
  fall() {
    const [x, y] = px(MAPS[this.field.map].castle);
    for (let i = 0; i < 6; i++)
      this.films.play('explosion', x + (i % 3) * 22 - 22, y - 8 - Math.floor(i / 2) * 18, {
        speed: 0.6 + i * 0.12,
      });
    this.shake.add(1);
  }

  override frame(dt: number) {
    this.before?.();
    this.time += dt;
    const k = Math.min(1, dt * 11);
    this.shadows.begin();
    this.bars.begin();
    this.fx.begin();
    for (const [id, s] of this.shown) {
      s.x += (s.tx - s.x) * k;
      s.y += (s.ty - s.y) * k;
      const unit = s.kind === SOLDIER ? null : UNIT[UNITS[s.kind]];
      const moves = unit?.fly || unit?.slips || Math.hypot(s.tx - s.x, s.ty - s.y) > 0.5;
      const f = this.walk(s.kind).frames[s.turn];
      const pic = f[moves ? Math.floor(this.time * 7 + id) % STEPS : 0];
      const lunge = s.fight ? Math.max(0, Math.sin(this.time * 9 + id)) * 3 : 0;
      const up = unit?.fly ? FLY + Math.sin(this.time * 4 + id) * 2 : 0;
      const mirror = s.turn === 1 && s.mirror;
      s.sprite.texture = pic.tex;
      s.sprite.pivot.set(pic.ax, pic.ay);
      s.sprite.scale.x = mirror ? -1 : 1;
      s.sprite.position.set(s.x + (mirror ? -lunge : lunge), s.y - up);
      s.sprite.zIndex = s.y + (unit?.fly ? 60 : 0);
      if (unit?.slips) s.sprite.alpha = 0.8;
      const wide = s.kind >= 5 && s.kind < SOLDIER ? 20 : 10;
      this.shadows.rect(s.x - wide / 2, s.y - 1, wide, 3, 0x140c1c, 0.3);
      if (s.hp < 100) {
        const top = s.y - up - s.h - 4;
        this.bars.rect(s.x - wide / 2 - 1, top - 1, wide + 2, 4, 0x140c1c);
        const color = s.kind === SOLDIER ? 0x54c8ff : s.hp > 45 ? 0x6fdc4a : 0xff6a3a;
        this.bars.rect(s.x - wide / 2, top, Math.max(1, (wide * s.hp) / 100), 2, color);
      }
    }
    this.fly(dt);
    this.shadows.end();
    this.bars.end();
    this.fx.end();
    this.films.update(dt);
    const { x, y } = this.shake.update(dt);
    this.world.position.set(Math.round(x * 5), Math.round(y * 5));
  }

  fly(dt: number) {
    this.flights = this.flights.filter((f) => {
      f.t += dt / f.dur;
      const p = Math.min(1, f.t);
      const arc = f.tower === 'cannon' ? 26 : f.tower === 'archer' ? 8 : 0;
      const at = (q: number): [number, number] => [
        f.x0 + (f.x1 - f.x0) * q,
        f.y0 + (f.y1 - f.y0) * q - Math.sin(q * Math.PI) * arc,
      ];
      const [x, y] = at(p);
      if (f.tower === 'archer') {
        const [bx, by] = at(Math.max(0, p - 0.12));
        this.fx.line(bx, by, x, y, 1.5, 0xfff0c8);
      } else if (f.tower === 'mage') {
        for (let i = 3; i >= 0; i--) {
          const [bx, by] = at(Math.max(0, p - i * 0.07));
          const r = 5 - i;
          this.fx.rect(bx - r / 2, by - r / 2, r, r, i ? 0xb06cff : 0xf0d8ff, 1 - i * 0.2);
        }
      } else this.fx.rect(x - 2.5, y - 2.5, 5, 5, 0x201828);
      if (p < 1) return true;
      if (f.tower === 'cannon') this.films.play('explosionSmall', f.x1, f.y1);
      else this.burst(f.x1, f.y1, f.tower === 'mage' ? 0xc890ff : 0xfff0c8, 3);
      return false;
    });
    this.puffs = this.puffs.filter((q) => {
      q.t += dt;
      if (q.t >= q.life) return false;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 130 * dt;
      this.fx.rect(q.x, q.y, 2, 2, q.color, 1 - q.t / q.life);
      return true;
    });
  }

  override destroy() {
    if (this.destroyed) return;
    super.destroy();
    this.ready.then(() => {
      for (const w of this.walks.values()) w.atlas.destroy();
    });
  }
}

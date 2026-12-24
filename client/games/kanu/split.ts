/**
 * The split screen of the race: one canvas under all cells, one view in the rectangle of each cell.
 *
 * One stage per cell would be a WebGL context each: every shape, texture and shader up to four
 * times on the graphics chip, four loops, four canvases to put on the screen. Here the views share
 * all of that, and `Stage3D` picks one resolution for the whole picture.
 */
import { Stage3D, Tags, DirectionalLight, View3D } from '/js/common/3d/index.js';
import { riverStage } from './scene.js';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class SplitStage {
  stage: Stage3D;
  /** resolves to the views, in the order of the cells */
  ready: Promise<View3D[]>;
  private cells: HTMLElement[];
  private views: View3D[] = [];
  private rects: Rect[] = [];
  private tags: Tags[] = [];
  /** half the width and the height of a name tag at scale 1 */
  private tagSize = new Map<string, { w: number; h: number }>();
  private size = '';

  /** `parent` lies under the cells and is as big as the box they are laid out in. */
  constructor(parent: HTMLElement, cells: HTMLElement[]) {
    this.cells = cells;
    const o = riverStage({ parent, scale: 'auto' });
    this.stage = new Stage3D(o);
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return [];
      const { app, view: first } = this.stage;
      cells.forEach((_, i) => {
        const view = i ? new View3D({ environment: first.environment, fog: first.fog! }) : first;
        if (i) {
          const cam = view.camera;
          cam.near = first.camera.near;
          cam.far = first.camera.far;
          const sun = new DirectionalLight({ color: o.sun!.color, intensity: o.sun!.intensity });
          sun.position.copyFrom(o.sun!.from);
          view.root.addChild(sun);
          sun.lookAt(o.sun!.to);
          app.stage.addChild(view);
        }
        this.views.push(view);
        // the kit's name tags, over this view
        const tags = new Tags({ app, view });
        this.tags.push(tags);
      });
      app.stage.addChild(...this.tags.map((t) => t.layer));
      this.layout();
      return this.views;
    });
  }

  get destroyed() {
    return this.stage.destroyed;
  }

  /** Puts the views into their cells – again when the stage has another size. */
  layout() {
    const { width, height } = this.stage.app.screen;
    const size = `${width}x${height}`;
    if (size === this.size) return;
    this.size = size;
    this.rects = this.cells.map((el) => ({
      x: el.offsetLeft,
      y: el.offsetTop,
      w: el.offsetWidth,
      h: el.offsetHeight,
    }));
    this.rects.forEach((r, i) => {
      this.views[i].position.set(r.x, r.y);
      this.views[i].setSize(Math.max(1, r.w), Math.max(1, r.h));
    });
  }

  addTag(cell: number, id: string, text: string, color: number) {
    const tags = this.tags[cell];
    tags.add(id, text, { color });
    const { width, height } = tags.map.get(id)!;
    this.tagSize.set(id, { w: width / 2, h: height });
  }

  /** A name tag over a world point in the view of a cell: it stays inside, the next cell is not its. */
  placeTag(cell: number, id: string, at: { x: number; y: number; z: number }, dist: number) {
    const tags = this.tags[cell];
    tags.place(id, at, dist);
    const tag = tags.map.get(id)!;
    if (!tag.visible) return;
    const r = this.rects[cell];
    const { x, y } = tag.position;
    tag.visible = x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    const half = this.tagSize.get(id)!.w * tag.scale.x;
    tag.position.x = Math.round(Math.max(r.x + half, Math.min(r.x + r.w - half, x)));
    // (the name stands above the point, the arrow below)
    tag.position.y = Math.max(r.y + this.tagSize.get(id)!.h * tag.scale.y, y);
  }

  destroy() {
    this.stage.destroy();
  }
}

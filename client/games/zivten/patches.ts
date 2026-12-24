/**
 * Moving things as small canvases of their own over the map: the browser's compositor moves them
 * (a transform), and only what changed its look is painted again. Without it the phone painted the
 * whole screen sixty times a second, which is what a weak phone has no time for.
 *
 *   patches.put('p3', { x, y, z: 10, box: [20, 60, 20, 10], key: 'left', paint });   // every frame
 *   patches.end();                                     // hides what was not put since the last end()
 */
type G = CanvasRenderingContext2D;

export interface Put {
  /** where the anchor is (canvas pixels, see `scale`) */
  x: number;
  y: number;
  /** what is on top */
  z: number;
  /** how far the picture reaches from the anchor: to the left, up, to the right, down */
  box: readonly [number, number, number, number];
  /** painted again when this changed; null: in every frame */
  key: string | null;
  /** the anchor is at (0, 0) */
  paint: (g: G) => void;
  /** turned around the anchor (radians) and then moved along by `ahead` */
  turn?: number;
  ahead?: number;
  opacity?: number;
}

interface Patch {
  el: HTMLCanvasElement;
  g: G;
  /** what the picture shows, null: nothing to rely on */
  key: string | null;
  round: number;
  shown: boolean;
  z: number;
  transform: string;
  opacity: number;
}

export class Patches {
  #box: HTMLElement;
  #all = new Map<string, Patch>();
  #round = 0;
  #scale = 1;

  constructor(box: HTMLElement) {
    this.#box = box;
  }

  /** Canvas pixels per CSS pixel. A new one paints everything again. */
  set scale(k: number) {
    if (k === this.#scale) return;
    this.#scale = k;
    this.repaint();
  }

  /** Everything is painted again when it is put the next time. */
  repaint() {
    for (const p of this.#all.values()) {
      p.key = null;
      p.el.width = 0;
    }
  }

  put(id: string, o: Put) {
    let p = this.#all.get(id);
    if (!p) {
      const el = document.createElement('canvas');
      p = {
        el,
        g: el.getContext('2d')!,
        key: null,
        round: 0,
        shown: true,
        z: 0,
        transform: '',
        opacity: 1,
      };
      el.width = 0;
      this.#all.set(id, p);
      this.#box.append(el);
    }
    p.round = this.#round;
    const { el, g } = p;
    const k = this.#scale;
    const [l, t, r, b] = o.box.map(Math.ceil);
    if (el.width !== l + r || el.height !== t + b) {
      el.width = l + r;
      el.height = t + b;
      el.style.width = `${(l + r) / k}px`;
      el.style.height = `${(t + b) / k}px`;
      p.key = null;
    }
    if (o.key === null || o.key !== p.key) {
      p.key = o.key;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, el.width, el.height);
      g.translate(l, t);
      g.imageSmoothingEnabled = false;
      o.paint(g);
    }
    const transform =
      o.turn === undefined
        ? `translate3d(${(o.x - l) / k}px,${(o.y - t) / k}px,0)`
        : `translate3d(${o.x / k}px,${o.y / k}px,0) rotate(${o.turn}rad) ` +
          `translate(${((o.ahead ?? 0) - l) / k}px,${-t / k}px)`;
    if (transform !== p.transform) el.style.transform = p.transform = transform;
    if (o.z !== p.z) el.style.zIndex = String((p.z = o.z));
    const opacity = o.opacity ?? 1;
    if (opacity !== p.opacity) el.style.opacity = String((p.opacity = opacity));
    if (!p.shown) {
      p.shown = true;
      el.style.display = '';
    }
  }

  end() {
    for (const p of this.#all.values())
      if (p.shown && p.round !== this.#round) {
        p.shown = false;
        p.el.style.display = 'none';
      }
    this.#round++;
  }
}

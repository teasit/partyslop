/**
 * The gallery of the 2D kit, drawn with PixiJS as a game does it:
 *
 *   /preview.html?level=graveyard   a level theme of the pixel-art kit (shared/pixels/): liquids,
 *                                   lamps, effects and the models that stand in its sample
 *   /preview.html?fx=               every effect, again and again
 *   /preview.html?backdrop=meadow   a parallax backdrop (shared/backdrops/), the camera moves
 *   …&still                         the clock stands: the same picture on every load
 *   …&bare                          the picture alone, without the list
 */
import { Container, Sprite, Texture } from '/vendor/pixi.mjs';
import { h } from '../common/dom.js';
import { Backdrop } from '../common/backdrop.js';
import { BackdropView } from '../common/backdrop-pixi.js';
import { modelSprite } from '../common/model-sprites.js';
import { decalCanvas } from '../common/pixel-art.js';
import { FxPlayer, LevelView } from '../common/pixel-stage.js';
import { Stage2D } from '../common/stage2d.js';
import { BACKDROPS } from '/shared/backdrops/themes/index.js';
import type { BackdropTheme } from '/shared/backdrops/backdrop.js';
import type { Model, ModelPack } from '/shared/models/model.js';
import { FX_IDS, effectOf, type FxId } from '/shared/pixels/fx.js';
import { SAMPLES } from '/shared/pixels/samples.js';
import { THEMES, THEME_IDS, themeOf, type ThemeId } from '/shared/pixels/themes.js';
import { TILE } from '/shared/pixels/tiles.js';

const [W, H] = [640, 360];
/** with &still: so much time has passed */
const STILL_AT = 1.5;

abstract class Gallery extends Stage2D {
  protected still: boolean;
  constructor(parent: HTMLElement, still: boolean, width = W, height = H) {
    super(parent, { width, height, cls: 'preview-pixels' });
    this.still = still;
  }
  frame(dt: number) {
    if (!this.still) this.tick(dt);
  }
  /** Some time in small steps, for a still picture with something going on in it. */
  protected settle() {
    if (this.still) for (let t = 0; t < STILL_AT; t += 0.05) this.tick(0.05);
  }
  protected abstract tick(dt: number): void;
}

class LevelStage extends Gallery {
  private id: ThemeId;
  private models: Model[];
  private level!: LevelView;
  private fx = new FxPlayer();

  constructor(parent: HTMLElement, still: boolean, id: ThemeId, models: Model[]) {
    super(parent, still);
    this.id = id;
    this.models = models;
  }

  start() {
    const s = SAMPLES[this.id];
    this.level = new LevelView(s);
    const world = new Container();
    const objects = new Container();
    objects.sortableChildren = true;
    world.y = -12;
    world.addChild(this.level.floor, objects, this.level.light, this.fx);
    objects.addChild(...this.level.walls);
    for (const p of s.props) {
      const m = p.model.split('|').flatMap((q) => this.models.find((k) => k.id === q) ?? [])[0];
      if (!m) continue;
      const pic = modelSprite(m, { ...p, view: 'field', scale: 24 * (p.scale ?? 1) });
      const [x, y] = [p.x * TILE, p.y * TILE];
      if (m.solid) {
        const wide = 'r' in m.solid ? m.solid.r * 2 : Math.max(m.solid.w, m.solid.d);
        const shadow = this.sprite(decalCanvas('shadow', { size: Math.min(90, wide * 34 + 8) }));
        shadow.anchor.set(0.5);
        shadow.position.set(x, y);
        this.level.floor.addChild(shadow);
      }
      const sprite = this.sprite(pic.canvas);
      sprite.pivot.set(pic.ax, pic.ay);
      sprite.position.set(x, y);
      sprite.zIndex = y;
      objects.addChild(sprite);
    }
    for (const f of s.fx) {
      const again = () => {
        this.fx.play(f.id, f.x * TILE, f.y * TILE, { color: f.color, then: again });
      };
      again();
    }
    this.app.stage.addChild(world);
    this.settle();
  }

  private sprite(c: HTMLCanvasElement) {
    const t = Texture.from(c, true);
    this.owned.push(t);
    return new Sprite(t);
  }

  protected tick(dt: number) {
    this.level.update(dt);
    this.fx.update(dt);
  }

  override destroy() {
    if (this.destroyed) return;
    this.ready.then(() => {
      this.level?.destroy();
      this.fx.destroy();
    });
    super.destroy();
  }
}

/** All effects in rows, on a dark floor. */
class FxStage extends Gallery {
  private fx = new FxPlayer();

  start() {
    this.app.stage.addChild(this.fx);
    FX_IDS.forEach((id: FxId, i) => {
      const at = [64 + (i % 6) * 102, 62 + Math.floor(i / 6) * 70];
      const again = () => {
        this.fx.play(id, at[0], at[1], { seed: 2, then: again });
      };
      again();
    });
    if (this.still) this.tick(0.2);
  }

  protected tick(dt: number) {
    this.fx.update(dt);
  }

  override destroy() {
    if (this.destroyed) return;
    this.ready.then(() => this.fx.destroy());
    super.destroy();
  }
}

class BackdropStage extends Gallery {
  private theme: BackdropTheme;
  private view!: BackdropView;
  private t = 0;

  constructor(parent: HTMLElement, still: boolean, theme: BackdropTheme) {
    super(parent, still);
    this.theme = theme;
  }

  start() {
    this.view = new BackdropView(new Backdrop(this.theme, { w: W, h: H }));
    this.app.stage.addChild(this.view);
    this.settle();
  }

  protected tick(dt: number) {
    this.t += dt;
    this.view.update({ x: this.t * 60, t: this.t });
  }

  override destroy() {
    if (this.destroyed) return;
    this.ready.then(() => this.view?.destroy());
    super.destroy();
  }
}

/** What `?key=` asks for, or an error that says what there is. */
function pick<T extends string>(what: string, id: string | null, all: readonly T[]): T {
  if (!id) return all[0];
  if (!all.includes(id as T)) throw new Error(`no ${what} "${id}" (has: ${all.join(', ')})`);
  return id as T;
}

export async function pixels(app: HTMLElement, q: URLSearchParams, packs: string[]) {
  const [still, bare] = [q.has('still'), q.has('bare')];
  const box = h('div', { style: { position: 'fixed', inset: bare ? '0' : '0 0 0 250px' } });
  app.append(box);
  document.body.classList.remove('scanlines');
  let title: string;
  let stage: Gallery;
  if (q.has('level')) {
    const id = pick('level theme', q.get('level'), THEME_IDS);
    const loaded = await Promise.all(
      packs.map((p) => import(`/shared/models/packs/${p}.js`) as Promise<{ PACK: ModelPack }>),
    );
    title = themeOf(id).title;
    stage = new LevelStage(
      box,
      still,
      id,
      loaded.flatMap((p) => p.PACK.models),
    );
  } else if (q.has('backdrop')) {
    const id = pick('backdrop', q.get('backdrop'), Object.keys(BACKDROPS));
    title = BACKDROPS[id].title;
    stage = new BackdropStage(box, still, BACKDROPS[id]);
  } else {
    title = 'Effects';
    stage = new FxStage(box, still);
  }
  await stage.ready;
  Object.assign(stage.app.canvas.style, {
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    imageRendering: 'pixelated',
  });
  document.title = `${title} – Preview`;
  if (!bare) app.append(list(title));
}

/** The list on the left: everything there is. */
function list(title: string) {
  const a = (key: string, id: string, text = id) =>
    h('a', { href: `?${key}=${id}`, style: { color: '#ff9a3c' } }, text);
  return h(
    'div',
    {
      style: {
        position: 'fixed',
        left: '0',
        top: '0',
        bottom: '0',
        width: '250px',
        overflowY: 'auto',
        padding: '10px',
        background: 'rgba(20,12,28,.82)',
        font: '17px VT323, monospace',
        color: '#f4f0ff',
      },
    },
    h('h3', { style: { color: '#ffd23f', margin: '0 0 8px' } }, title),
    h('div', '🗺 Levels'),
    THEME_IDS.map((id) => h('div', a('level', id), ' ', THEMES[id].title)),
    h('div', { style: { marginTop: '8px' } }, '✨ ', a('fx', '', 'Effects')),
    FX_IDS.map((id) => h('div', { title: effectOf(id).about }, id)),
    h('div', { style: { marginTop: '8px' } }, '🌄 Backdrops'),
    Object.values(BACKDROPS).map((t) => h('div', a('backdrop', t.id), ' ', t.title)),
  );
}

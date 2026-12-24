/**
 * The gallery of the model packs (/preview.html?models=<pack>): every model of a pack in 3D with its
 * moving parts, its sprites for 2D games and the line that imports it.
 *
 *   ?models=island                 all of them; drag turns, the wheel zooms, a click in the list flies there
 *   ?models=island&model=palm      one model
 *   ?models=island&scene=bay       a scene of the pack
 *   …&night&variant=1&still        by night; another variant; the camera and the parts stand still
 */
import { h } from '../common/dom.js';
import {
  Geo,
  Mesh3D,
  ModelKit,
  Stage3D,
  modelGeometry,
  rgbOf,
  type ModelNode,
} from '../common/3d/index.js';
import { modelSprite } from '../common/model-sprites.js';
import {
  boundsOf,
  buildModel,
  stillOf,
  type Model,
  type ModelPack,
  type SceneDef,
} from '/shared/models/model.js';
import { FIELD_RISE } from '/shared/models/bake.js';

const NIGHT = { sky: 0x140c3c, ground: 0x2a2140, light: 0x7a70c0, sun: 0.45 };
const DAY = { sky: 0x8ac8e8, ground: 0x4a4068, light: 0xffffff, sun: 1.2 };

interface Spot {
  model: Model;
  x: number;
  z: number;
  /** how big it is: the radius of the ball around it, and the height of its middle */
  r: number;
  mid: number;
  node: ModelNode;
}

const link = (q: URLSearchParams, set: Record<string, string | null>) => {
  const n = new URLSearchParams(q);
  for (const [k, v] of Object.entries(set))
    if (v === null) n.delete(k);
    else n.set(k, v);
  return `?${n}`;
};

export async function gallery(app: HTMLElement, q: URLSearchParams, packs: string[]) {
  const id = q.get('models') || packs[0];
  if (!packs.includes(id)) throw new Error(`no model pack "${id}" (has: ${packs.join(', ')})`);
  const { PACK: pack } = (await import(`/shared/models/packs/${id}.js`)) as { PACK: ModelPack };
  const sceneDef = pack.scenes?.find((s) => s.id === q.get('scene'));
  const night = q.has('night') || !!sceneDef?.night;
  const look = night ? NIGHT : DAY;
  const still = q.has('still');
  document.title = `${pack.title} – Models`;

  const box = h('div', { style: { position: 'fixed', inset: '0 0 0 250px' } });
  app.append(box);
  // the colours as they are
  document.body.classList.remove('scanlines');
  const sky = sceneDef?.sky ?? look.sky;
  const stage = new Stage3D({
    parent: box,
    scale: 1,
    background: sky,
    sky: look.light,
    groundLight: night ? 0x3a3060 : 0x8a80a0,
    sun: { intensity: look.sun, from: { x: -20, y: 36, z: 26 }, to: { x: 0, y: 0, z: 0 } },
    fov: 36,
    far: 400,
  });
  await stage.ready;
  const kit = new ModelKit(stage.view.root);
  const cam = { x: 0, y: 1, z: 0, dist: 12, yaw: 0.6, pitch: 0.42 };
  const spots = sceneDef
    ? showScene(kit, sceneDef)
    : showGrid(kit, pack, Number(q.get('variant')) || 0);
  if (sceneDef)
    Object.assign(cam, { y: 0.6, dist: sceneDef.view?.dist ?? sceneDef.size * 2.6 }, sceneDef.view);
  const one = spots.find((s) => s.model.id === q.get('model'));
  const frame = (list: Spot[]) => {
    const xs = list.flatMap((s) => [s.x - s.r, s.x + s.r]),
      zs = list.flatMap((s) => [s.z - s.r, s.z + s.r]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    cam.x = (x0 + x1) / 2;
    cam.z = (z0 + z1) / 2;
    cam.y = list.length === 1 ? list[0].mid : 0.5;
    cam.dist = list.length === 1 ? list[0].r * 4.2 : Math.max(x1 - x0, (z1 - z0) * 1.5) * 1.05;
  };
  if (one) frame([one]);
  else if (spots.length) {
    cam.yaw = 0;
    cam.pitch = 0.75;
    frame(spots);
  }

  const place = () => {
    const c = stage.view.camera;
    const r = Math.cos(cam.pitch) * cam.dist;
    c.position.set(
      cam.x + Math.sin(cam.yaw) * r,
      cam.y + Math.sin(cam.pitch) * cam.dist,
      cam.z + Math.cos(cam.yaw) * r,
    );
    c.lookAt({ x: cam.x, y: cam.y, z: cam.z });
  };
  place();
  /** &still: the clock stands, so nothing is drawn unless we ask for it */
  const redraw = () => {
    if (!still) return;
    place();
    stage.app.render();
  };
  stage.onFrame((dt) => {
    kit.update(dt);
    place();
  });
  box.addEventListener('pointerdown', (e) => box.setPointerCapture(e.pointerId));
  box.addEventListener('pointermove', (e) => {
    if (!box.hasPointerCapture(e.pointerId)) return;
    if (e.shiftKey || e.buttons === 2) {
      const k = cam.dist / 900;
      cam.x -= (Math.cos(cam.yaw) * e.movementX + Math.sin(cam.yaw) * e.movementY) * k;
      cam.z -= (Math.cos(cam.yaw) * e.movementY - Math.sin(cam.yaw) * e.movementX) * k;
    } else {
      cam.yaw -= e.movementX / 200;
      cam.pitch = Math.max(-0.2, Math.min(1.5, cam.pitch + e.movementY / 200));
    }
    redraw();
  });
  box.addEventListener('contextmenu', (e) => e.preventDefault());
  box.addEventListener('wheel', (e) => {
    cam.dist = Math.max(0.5, Math.min(200, cam.dist * Math.exp(e.deltaY / 800)));
    redraw();
  });

  // the list on the left: packs, scenes, models; the chosen model with its sprites
  const info = h('div');
  const choose = (s: Spot) => {
    frame([s]);
    cam.yaw = 0.6;
    cam.pitch = 0.42;
    info.replaceChildren(card(pack, s.model, Number(q.get('variant')) || 0));
    redraw();
  };
  if (one) choose(one);
  const a = (text: string, set: Record<string, string | null>) =>
    h('a', { href: link(q, set), style: { color: '#ff9a3c' } }, text);
  const none = { scene: null, model: null };
  app.append(
    h(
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
      h(
        'div',
        packs.map((p) => [a(p, { ...none, models: p }), ' ']),
      ),
      h('h3', { style: { color: '#ffd23f', margin: '8px 0 2px' } }, pack.title),
      h('div', pack.about),
      h(
        'div',
        { style: { margin: '6px 0' } },
        a(night ? '☀ Day' : '☾ Night', { night: night ? null : '' }),
        ' · ',
        a('All models', none),
      ),
      pack.scenes?.map((s) => h('div', '▶ ', a(s.title, { ...none, scene: s.id }))),
      info,
      spots.map((s) =>
        h(
          'div',
          { style: { cursor: 'pointer', color: '#3ef2ff' }, onclick: () => choose(s) },
          s.model.id,
        ),
      ),
    ),
  );
  redraw();
}

/** All models of a pack in rows, big ones in the back. */
function showGrid(kit: ModelKit, pack: ModelPack, variant: number): Spot[] {
  const list = pack.models
    .map((m) => {
      const { solid, glow } = stillOf(m, { variant });
      const b = boundsOf(solid, glow);
      const [w, , d] = b.max.map((v, i) => v - b.min[i]);
      const r = Math.hypot(...b.max.map((v, i) => v - b.min[i])) / 2;
      return { m, r, wide: Math.max(w, d), mid: (b.min[1] + b.max[1]) / 2 };
    })
    .sort((p, q) => q.wide - p.wide);
  const width = Math.max(12, Math.sqrt(list.reduce((s, p) => s + (p.wide + 1.2) ** 2, 0)) * 1.5);
  const spots: Spot[] = [];
  let [x, z, deep] = [0, 0, 0];
  for (const { m, r, wide, mid } of list) {
    const room = wide + 1.2;
    if (x && x + room > width) {
      z += deep;
      x = deep = 0;
    }
    deep = Math.max(deep, room);
    const at = { x: x + room / 2, z: z + room / 2 };
    spots.push({ model: m, ...at, r, mid, node: kit.add(m, { ...at, variant }) });
    x += room;
  }
  const g = new Geo();
  g.box(-2, -0.3, -2, width + 2, -0.01, z + deep + 2, rgbOf(NIGHT.ground), rgbOf(DAY.ground));
  kit.parent.addChild(new Mesh3D({ geometry: modelGeometry(g), material: kit.solid }));
  return spots;
}

function showScene(kit: ModelKit, s: SceneDef): Spot[] {
  const g = new Geo();
  g.box(-s.size, -0.4, -s.size, s.size, 0, s.size, rgbOf(s.ground));
  kit.parent.addChild(new Mesh3D({ geometry: modelGeometry(g), material: kit.solid }));
  kit.scenery(s.items);
  return [];
}

/** What a game needs to know about a model, and its sprites. */
function card(pack: ModelPack, m: Model, variant: number): HTMLElement {
  const b = buildModel(m, { variant });
  const tris = [b, ...b.parts].reduce(
    (n, p) => n + (p.solid.idx.length + p.glow.idx.length) / 3,
    0,
  );
  const name = m.id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  const s = m.solid;
  return h(
    'div',
    { style: { margin: '8px 0', padding: '6px', border: '1px solid #8a7cc0' } },
    h('b', m.id),
    h('div', m.tags.join(', ')),
    h(
      'div',
      [
        `${tris} △`,
        `${m.variants ?? 1} variant(s)`,
        m.tint !== undefined && 'tintable',
        m.parts?.length && 'moves',
        s && ('r' in s ? `solid ⌀ ${2 * s.r} m` : `solid ${s.w} × ${s.d} m`),
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    h(
      'code',
      { style: { userSelect: 'all', fontSize: '13px' } },
      `import { ${name} } from '/shared/models/packs/${pack.id}.js';`,
    ),
    h(
      'div',
      { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'end' } },
      (['field', 'side', 'icon'] as const).map((view) => {
        const c = document.createElement('canvas');
        const { canvas } = modelSprite(m, { view, variant });
        c.width = canvas.width;
        c.height = canvas.height;
        c.getContext('2d')!.drawImage(canvas, 0, 0);
        c.className = 'px';
        c.title = view === 'field' ? `field (heights × ${FIELD_RISE})` : view;
        c.style.width = `${Math.min(220, c.width * 2)}px`;
        return c;
      }),
    ),
  );
}

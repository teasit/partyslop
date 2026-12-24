/**
 * The gallery of the model packs (/preview.html?models=<pack>): every model of a pack in 3D with its
 * moving parts, its sprites for 2D games and the line that imports it.
 *
 *   ?models=island                 all of them; drag turns, the wheel zooms, a click in the list flies there
 *   ?models=island&model=palm      one model
 *   ?models=island&scene=bay       a scene of the pack
 *   ?models=island&mood=sunset     a scene (the first one, or &scene=) in a mood of the 3D kit: sky,
 *                                  ground, water, weather; &seed=2 another land,
 *                                  &yaw=90 (degrees) another side
 *   …&fx=portal                    an effect of the kit (fx.ts), again and again; &at=0.5: once, and
 *                                  the clock stops after half a second
 *   …&night&variant=1&still        by night; another variant; the camera and the parts stand still
 *   …&bare                         the picture alone, without the list
 */
import { Ticker } from '/vendor/pixi.mjs';
import { h } from '../common/dom.js';
import {
  Effects,
  Environment,
  Geo,
  MOODS,
  MOOD_NAMES,
  Mesh3D,
  ModelKit,
  Stage3D,
  modelGeometry,
  moodStage,
  type MoodName,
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
  const mood = q.get('mood') as MoodName | null;
  if (mood && !MOODS[mood]) throw new Error(`no mood "${mood}" (has: ${MOOD_NAMES.join(', ')})`);
  const sceneDef =
    pack.scenes?.find((s) => s.id === q.get('scene')) ??
    (mood && !q.has('model') ? pack.scenes?.[0] : undefined);
  const night = q.has('night') || !!(mood ? MOODS[mood].night : sceneDef?.night);
  const look = night ? NIGHT : DAY;
  const still = q.has('still'),
    bare = q.has('bare');
  document.title = `${pack.title} – Models`;

  const box = h('div', { style: { position: 'fixed', inset: bare ? '0' : '0 0 0 250px' } });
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
    fov: mood ? 50 : 36,
    far: 400,
    ...(mood ? moodStage(mood) : {}),
  });
  await stage.ready;
  const kit = new ModelKit(stage.view.root);
  const cam = { x: 0, y: 1, z: 0, dist: 12, yaw: 0.6, pitch: 0.42 };
  const wide = sceneDef?.size ?? 10;
  const env =
    mood &&
    new Environment(stage, mood, {
      seed: Number(q.get('seed')) || 1,
      flat: wide * 2.4,
      size: wide * 2.6 + 14,
    });
  const spots = sceneDef
    ? showScene(kit, sceneDef, env)
    : showGrid(kit, pack, Number(q.get('variant')) || 0);
  if (sceneDef)
    Object.assign(cam, { y: 0.6, dist: sceneDef.view?.dist ?? sceneDef.size * 2.6 }, sceneDef.view);
  if (env && sceneDef) {
    // low, with a lot of sky
    const y = env.height(0, 0);
    Object.assign(cam, { y: y + wide * 0.62, dist: wide * 2.5, pitch: 0.03 });
    cam.yaw = ((Number(q.get('yaw')) || 0) * Math.PI) / 180;
    if (still) {
      // the clock stands, but some time has passed
      env.sky.update(3);
      env.water?.update(3);
    }
  }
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
  const fx = q.get('fx');
  if (fx) playEffect(stage, fx, env?.height(0, wide * 0.6) ?? 0, wide * 0.6, Number(q.get('at')));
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
  const none = { scene: null, model: null, mood: null };
  if (!bare)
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
        pack.scenes?.map((s) => h('div', '▶ ', a(s.title, { model: null, scene: s.id }))),
        h('details', { open: !!mood }, [
          h('summary', '🌅 Moods'),
          MOOD_NAMES.map((m) => [a(m, { model: null, mood: m }), ' ']),
        ]),
        h('details', { open: !!fx }, [
          h('summary', '✨ Effects'),
          EFFECTS.map((e) => [a(e, { fx: e }), ' ']),
        ]),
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

const EFFECTS = [
  'explode',
  'puff',
  'stars',
  'splash',
  'sparkle',
  'confetti',
  'muzzle',
  'beam',
  'electric',
  'freeze',
  'heal',
  'portal',
  'trail',
];

/** One effect of fx.ts every two seconds; `at`: once, and the clock stops there (s). */
function playEffect(stage: Stage3D, name: string, y: number, z: number, at: number) {
  const fx = new Effects(stage.view.root);
  const [a, b] = [
    { x: -3, y: y + 1.2, z },
    { x: 3, y: y + 1.6, z },
  ];
  const play: Record<string, () => void> = {
    explode: () => fx.explode(0, y, z),
    puff: () => fx.puff(0, y, z),
    stars: () => fx.stars(0, y + 1.8, z),
    splash: () => fx.splash(0, y, z),
    sparkle: () => fx.sparkle(0, y + 1, z),
    confetti: () => fx.confetti(0, y, z),
    muzzle: () => fx.muzzle(a, { x: 1, y: 0.1, z: 0.4 }),
    beam: () => fx.beam(a, b),
    electric: () => fx.electric(a, b),
    freeze: () => fx.freeze(0, y, z),
    heal: () => fx.heal(0, y, z),
    portal: () => fx.portal(0, y + 1.3, z, { life: 1.9 }),
  };
  if (name === 'trail') {
    const list = (['smoke', 'fire', 'magic', 'pixels'] as const).map((kind, i) =>
      fx.trail({ kind, color: [0xf4f0ff, 0xffd23f, 0x3ef2ff, 0xff4f9a][i] }),
    );
    let t = 0;
    stage.onFrame((dt) => {
      t += dt * 2.6;
      list.forEach((q, i) =>
        q.at(Math.cos(t + i) * 3, y + 0.7 + i * 0.6, z + Math.sin(t + i) * 1.4),
      );
    });
  } else if (!play[name]) throw new Error(`no effect "${name}" (has: ${EFFECTS.join(', ')})`);
  let due = 0,
    past = 0;
  stage.onFrame((dt) => {
    due -= dt;
    past += dt;
    if (at && past > at) {
      stage.app.ticker.stop();
      Ticker.shared.stop();
    }
    if (due <= 0 && play[name]) {
      play[name]();
      due = 2;
    }
    fx.update(dt);
  });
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

function showScene(kit: ModelKit, s: SceneDef, env?: Environment | null): Spot[] {
  if (env) {
    kit.scenery(s.items.map((p) => ({ ...p, y: (p.y ?? 0) + env.height(p.x, p.z) })));
    return [];
  }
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

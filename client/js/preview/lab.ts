/**
 * The avatar lab (/preview.html?lab): one avatar in all four views at once, every clip with a time
 * scrubber, hand targets to drag (IK), an item picker per slot and the golfer – a place to look at the rig and at new item pictures without starting a game.
 *
 * Items without an own side / top picture are listed: their pictures are made from the front one.
 */
import { h, clear } from '../common/dom.js';
import { itemCatalog } from '../avatar/core.js';
import { AvatarSprite, animateSprite } from '../avatar/sprite.js';
import { BustSprite, MoodBust, TURN_MOODS, type Facing, type Mood } from '../common/bust.js';
import { Golfer } from '/games/golf/golfer.js';
import { CLIPS, GRID_W, type Clip, type Side, type V2 } from '/shared/avatar/rig.js';
import { GENDERS, SLOTS, VIEWS, isGender, type Slot } from '/shared/items.js';
import type { Look } from '../avatar/core.js';

const SCALE = 3;

export async function lab(root: HTMLElement) {
  const catalog = await itemCatalog();
  const look: Look = { id: 'lab', color: '#3a8aff', equip: {} };
  let clip: Clip = 'idle';
  let t = 0;
  let play = true;
  let speed = 1;
  const hands: Partial<Record<Side, V2>> = {};

  const sprites = VIEWS.map((view) => {
    const sp = new AvatarSprite(look);
    sp.set({ view });
    return { view, sp };
  });
  const golfer = new Golfer(look);

  // the stage: the four views side by side (front view: drag the hands)
  const stage = h('div.lab-stage');
  for (const { view, sp } of sprites) {
    sp.canvas.style.width = `${sp.canvas.width * SCALE}px`;
    sp.canvas.style.imageRendering = 'pixelated';
    stage.append(h('div.lab-view', h('div.lab-label', view), sp.canvas));
  }
  golfer.canvas.style.width = `${golfer.canvas.width * 2}px`;
  golfer.canvas.style.imageRendering = 'pixelated';
  stage.append(h('div.lab-view', h('div.lab-label', 'golf'), golfer.canvas));

  // the busts of turn-based games (MoodBust): every turn mood, the other poses, and a flash
  const moods: Mood[] = [
    ...(Object.keys(TURN_MOODS) as Mood[]),
    'surprised',
    'proud',
    'laughing',
    'disappointed',
  ];
  const busts = moods.map((mood) => ({ mood, bust: new MoodBust(look, { mood, scale: SCALE }) }));
  const flashBust = new MoodBust(look, { mood: 'turn', scale: SCALE });
  const bustRow = h(
    'div.lab-stage.lab-busts',
    busts.map(({ mood, bust }) => h('div.lab-view', bust.el, h('div.lab-label', mood))),
    h(
      'div.lab-view',
      flashBust.el,
      h(
        'div.row',
        (['lost', 'timeout', 'scored'] as Mood[]).map((m) =>
          h('button.btn.small.ghost', { onclick: () => flashBust.flash(m) }, m),
        ),
      ),
    ),
  );

  // canvas busts for game loops (BustSprite): every facing (tanks seats them in the hull); a canvas
  // per facing, painted every frame like a game does
  const facings: Facing[] = ['front', 'left', 'right', 'back'];
  const seats = facings.map((facing) => {
    const bust = new BustSprite(look, { facing, mood: 'turn' });
    const c = h('canvas.px.lab-sprite', { 'data-facing': facing });
    c.width = bust.width;
    // room above for the sign of the mood (it bobs up)
    c.height = bust.height + 12;
    c.style.width = `${(c.width * SCALE) / 2}px`;
    c.style.height = `${(c.height * SCALE) / 2}px`;
    return { facing, bust, c };
  });
  const seatRow = h(
    'div.lab-stage.lab-sprites',
    seats.map(({ facing, c }) => h('div.lab-view', c, h('div.lab-label', facing))),
    h(
      'div.row',
      (['surprised', 'scored', 'lost', 'timeout'] as Mood[]).map((m) =>
        h(
          'button.btn.small.ghost',
          { onclick: () => seats.forEach(({ bust }) => bust.flash(m)) },
          m,
        ),
      ),
    ),
  );
  const paintSeats = (t: number) => {
    for (const { bust, c } of seats) {
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      bust.draw(ctx, c.width / 2, c.height, t);
    }
  };

  // dragging in the front view moves the nearer hand there (the painter reaches with IK)
  const front = sprites[0].sp.canvas;
  let dragging: Side | null = null;
  const toGrid = (e: PointerEvent): V2 => {
    const r = front.getBoundingClientRect();
    // canvas px = art px; the body grid starts 6 art px right, 16 down
    const x = ((e.clientX - r.left) / r.width) * front.width - 6;
    const y = ((e.clientY - r.top) / r.height) * front.height - 16;
    return [Math.round(x * 2) / 2, Math.round(y * 2) / 2];
  };
  front.addEventListener('pointerdown', (e) => {
    const p = toGrid(e);
    dragging = p[0] < GRID_W / 2 ? 'R' : 'L';
    hands[dragging] = p;
    front.setPointerCapture(e.pointerId);
  });
  front.addEventListener('pointermove', (e) => {
    if (dragging) hands[dragging] = toGrid(e);
  });
  front.addEventListener('pointerup', () => (dragging = null));

  // controls
  const clipSel = h(
    'select.input',
    CLIPS.map((c) => h('option', { value: c }, c)),
  ) as HTMLSelectElement;
  clipSel.addEventListener('change', () => {
    clip = clipSel.value as Clip;
    t = 0;
  });
  const scrub = h('input', { type: 'range', min: '0', max: '400', value: '0' }) as HTMLInputElement;
  scrub.addEventListener('input', () => {
    play = false;
    t = Number(scrub.value) / 100;
  });
  const playBtn = h('button.btn.ghost.small', { onclick: () => (play = !play) }, '▶ / ⏸');
  const speedSel = h(
    'select.input',
    ['1', '1.5', '2'].map((s) => h('option', { value: s }, `speed ${s}`)),
  ) as HTMLSelectElement;
  speedSel.addEventListener('change', () => (speed = Number(speedSel.value)));
  const resetHands = h(
    'button.btn.small.ghost',
    { onclick: () => (delete hands.L, delete hands.R) },
    'hands: reset',
  );
  const colorIn = h('input', { type: 'color', value: look.color }) as HTMLInputElement;

  const pickers = h('div.lab-pickers');
  const relook = () => {
    for (const { sp } of sprites) sp.setLook({ ...look });
    golfer.sprite.setLook({ ...look });
    for (const { bust } of busts) bust.setPlayer({ ...look });
    flashBust.setPlayer({ ...look });
    for (const { bust } of seats) bust.setPlayer({ ...look });
  };
  colorIn.addEventListener('input', () => {
    look.color = colorIn.value;
    golfer.look = look;
    relook();
  });
  const genderSel = h(
    'select.input',
    h('option', { value: '' }, 'character: –'),
    GENDERS.map((g) => h('option', { value: g }, g)),
  ) as HTMLSelectElement;
  genderSel.addEventListener('change', () => {
    look.gender = isGender(genderSel.value) ? genderSel.value : undefined;
    golfer.look = look;
    relook();
  });
  pickers.append(genderSel);
  for (const slot of SLOTS) {
    const items = [...catalog.values()].filter((it) => it.slot === slot);
    const sel = h(
      'select.input',
      h('option', { value: '' }, `${slot}: –`),
      items.map((it) => h('option', { value: it.id }, it.id)),
    ) as HTMLSelectElement;
    sel.addEventListener('change', () => {
      look.equip = { ...look.equip, [slot as Slot]: sel.value || undefined };
      relook();
    });
    pickers.append(sel);
  }

  // which items make their side / top pictures from the front one
  const missing = (view: 'side' | 'top') =>
    [...catalog.values()].filter((it) => it[view] === undefined).map((it) => it.id);
  const fallbacks = h(
    'details.lab-fallbacks',
    h('summary', `fallback pictures: side ${missing('side').length}, top ${missing('top').length}`),
    h('div.small', 'side: ', missing('side').join(', ') || '–'),
    h('div.small', 'top: ', missing('top').join(', ') || '–'),
  );

  // compact rows (the inputs of the app are full width by default)
  const style = h(
    'style',
    `.lab .input{width:auto;min-width:0;padding:4px 8px;font-size:14px}
     .lab-pickers,.lab-stage{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:8px 0}
     .lab-view{display:flex;flex-direction:column;align-items:center;gap:4px}
     .lab-label{font-size:12px;opacity:.7}
     .lab{overflow:auto}
     .lab-busts{gap:24px;padding-top:32px}`,
  );
  clear(root).append(
    style,
    h(
      'div.screen.lab',
      h('h2', 'Avatar lab'),
      h('div.row.wrap', clipSel, playBtn, scrub, speedSel, resetHands, colorIn),
      pickers,
      stage,
      h('h3', 'Busts (MoodBust)'),
      bustRow,
      h('h3', 'Busts on a game canvas (BustSprite, every facing)'),
      seatRow,
      fallbacks,
    ),
  );

  let last = performance.now();
  const frame = (now: number) => {
    if (!root.isConnected) return;
    const dt = (now - last) / 1000;
    last = now;
    if (play) {
      t = (t + dt) % (clip === 'swing' ? 4 : 4);
      scrub.value = String(Math.round(t * 100));
    }
    // the swing clip takes the club angle as its time: −210° … 215° over the scrubber
    const ct = clip === 'swing' ? 215 - (t / 4) * 425 : t;
    for (const { view, sp } of sprites)
      sp.set({ view, clip, t: ct, speed, hands: { ...hands }, breathe: clip === 'idle' });
    golfer.paint(215 - (t / 4) * 425);
    paintSeats(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  for (const { sp } of sprites) animateSprite(sp, false);
}

/**
 * TV of the training mode: the tester's boat on its spot in the river (the camera stays, the boat
 * turns with the strokes), with a panel that shows how to move the phone.
 */
import { clear, h } from '/js/common/dom.js';
import { Stage3D } from '/js/common/3d/index.js';
import type { HostApi } from '/js/common/api.js';
import {
  trainingSpot,
  type KanuHostEvent,
  type KanuHostView,
  type KanuTypes,
} from '/shared/games/kanu.js';
import { movement } from './movement.js';
import { BoatPoses } from './poses.js';
import { BoatCam, RiverWorld, riverStage } from './scene.js';

type View = Extract<KanuHostView, { screen: 'training' }>;

export function training(root: HTMLElement, d: View, api: HostApi<KanuTypes>) {
  const { t } = api;
  let view = d;
  const spot = trainingSpot();
  const poses = new BoatPoses([d.row]);
  const [pid] = d.boat.crew;
  const stageEl = h('div.kn-stage');
  const panel = h('div.kn-train.panel');
  const clock = h('div.kn-train-clock');
  root.append(h('div.kn-race-tv', stageEl, panel));

  const stage = new Stage3D(riverStage({ parent: stageEl, scale: 'auto' }));
  const cam = new BoatCam();
  let world: RiverWorld | null = null;
  stage.ready.then(() => {
    if (stage.destroyed) return;
    world = new RiverWorld(spot.course, stage.view);
    const boat = world.addBoat(d.boat, new Map([[pid, api.player(pid)]]));
    stage.onFrame((dt) => {
      const eye = cam.update(stage.view, { x: spot.x, y: spot.y, h: spot.h, v: 0 }, 1, dt);
      const pose = poses.at(d.boat.team, performance.now());
      if (pose) boat.set(pose, eye, dt, world!.clock);
      world!.update(dt);
    });
  });
  // the avatar is painted late: refresh its texture a few times
  let refreshes = 0;
  const refresher = setInterval(() => {
    for (const b of world?.boats.values() ?? []) b.refresh();
    if (++refreshes >= 6) clearInterval(refresher);
  }, 1000);

  const draw = () => {
    const { step, test, n, total, saved } = view;
    panel.className = `kn-train panel ${step}`;
    clear(panel);
    if (step === 'done') {
      panel.append(
        h('h2', t('kanu.training.roundDone')),
        h('p', t('kanu.training.saved', { n: saved })),
        h('p.muted', t('kanu.training.onPhone')),
      );
      return;
    }
    panel.append(h('div.muted', t('kanu.training.test', { n, total })));
    if (step === 'review')
      panel.append(
        h('h2', t('kanu.training.reviewTitle')),
        h('p', t('kanu.training.reviewOnPhone')),
      );
    else panel.append(movement(test), h('h2', t(`kanu.training.do.${test}`)), clock);
  };
  draw();

  let went = false;
  const timer = setInterval(tick, 100);
  function tick() {
    if (view.step !== 'test') return;
    const now = api.serverNow();
    const wait = Math.ceil((view.goAt - now) / 1000);
    const go = wait <= 0;
    if (go && !went) api.audio.fanfare();
    went = go;
    const left = Math.max(0, Math.ceil((view.endsAt - now) / 1000));
    clock.textContent = go
      ? t('kanu.training.now', { n: left })
      : t('kanu.training.startsIn', { n: wait });
    clock.classList.toggle('go', go);
  }
  tick();

  return {
    update(nd: View) {
      view = nd;
      draw();
      tick();
    },
    onEvent(e: KanuHostEvent) {
      if (e.e !== 'tick') return;
      poses.push(e.b);
      for (const b of world?.boats.values() ?? []) {
        for (const [who, v] of e.l) b.setLean(who, v / 100);
        for (const [who, side] of e.s) {
          const at = b.stroke(who, side);
          if (at) world!.splash(at.x, at.y, at.z);
        }
      }
    },
    destroy() {
      clearInterval(timer);
      clearInterval(refresher);
      stage.destroy();
    },
  };
}

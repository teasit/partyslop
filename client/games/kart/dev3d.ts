/**
 * Dev scenes of Vollgas for scripts/scene3d.ts: the tracks with a few karts doing different things
 * and named camera poses. Not used by the game.
 *
 * Any other place: `<track>@<s>`, with more numbers after commas for back, high (m) and around (rad),
 * e.g. `tempel@350` or `riff@420,30,12,0.6`; s from 10000 on is a shortcut. `<track>@map` looks down
 * on the whole track, `<track>@fly0.3` is the flight before the race.
 */
import { KartScene } from './scene.js';
import { getTrack, TRACK_IDS } from '/shared/games/kart/tracks.js';
import type { Hazard } from '/shared/games/kart.js';
import { JET_S } from '/shared/games/kart/jet.js';
import { Kart, placeKart, ride, zap } from '/shared/games/kart/physics.js';

const COLORS = ['#ff4f9a', '#3ef2ff', '#ffd23f', '#6fdc4a'];

interface Pose {
  track: string;
  s: number;
  d?: number;
  back?: number;
  high?: number;
  /** the camera from the side or the front: turned around the kart (rad) */
  around?: number;
  set?: (k: Kart) => void;
  /** so many frames (1/60 s) with the karts driving on (default: 20, standing) */
  drive?: number;
  /** a rocket from the first kart at the second: its age at the end (s, < 0: in the bazooka) */
  rocket?: number;
  /** oil in front of the camera: its age at the end (s) */
  oil?: number;
  /** the first driver sends an emote, so many seconds before the end */
  emote?: number;
  /** the first kart has the afterburner on: its age at the end (s) */
  jet?: number;
  /** the first kart sends out a shockwave: its age at the end (s) */
  wave?: number;
  /** an orbital strike on the first kart: its age at the end (s) */
  strike?: number;
  /** the look back */
  rear?: boolean;
}

let shots = 0;
const drift = (lvl: number) => (k: Kart) => {
  k.drift = 1;
  k.driftLvl = lvl;
  k.vy = -8;
  k.r = 0.7;
};

const revving = (k: Kart) => {
  k.vx = 0;
  k.rev = 0.9;
};

const zapped = (k: Kart) => void zap(k);

const POSES: Record<string, Pose> = {
  kart: { track: 'sonnenring', s: 30, back: 3, high: 1.3 },
  side: { track: 'sonnenring', s: 30, back: 2.8, high: 0.9, around: 1.3 },
  front: { track: 'sonnenring', s: 30, back: 3, high: 1.1, around: 2.6 },
  drift: { track: 'sonnenring', s: 80, set: drift(2) },
  brake: { track: 'sonnenring', s: 30, back: 3, high: 1.3, set: (k) => (k.brake = true) },
  brakenight: { track: 'neon', s: 236, set: (k) => (k.brake = true) },
  crates: { track: 'sonnenring', s: 129, back: 2.4, high: 1.6 },
  cratesfar: { track: 'sonnenring', s: 116 },
  cratesnight: { track: 'neon', s: 172 },
  pad: { track: 'sonnenring', s: 216, set: (k) => (k.boostT = 1) },
  padnight: { track: 'neon', s: 246 },
  rainbow: { track: 'sonnenring', s: 30, set: (k) => (k.rainbowT = 3) },
  start: { track: 'neon', s: 715 },
  rev: { track: 'sonnenring', s: 30, set: revving, drive: 90 },
  revside: { track: 'sonnenring', s: 30, back: 3, high: 1.1, around: 1, set: revving, drive: 90 },
  neon: { track: 'neon', s: 236 },
  bridge: { track: 'neon', s: 345 },
  loop: { track: 'looping', s: 205 },
  skid: { track: 'sonnenring', s: 60, high: 3, back: 7, set: drift(2), drive: 90 },
  trail: { track: 'neon', s: 220, high: 3, back: 7, set: (k) => (k.rainbowT = 9), drive: 90 },
  bazooka: { track: 'sonnenring', s: 30, back: 3, high: 1.3, rocket: -0.1, drive: 30 },
  bazside: { track: 'sonnenring', s: 30, back: 3, high: 1.1, around: 1.2, rocket: -0.1, drive: 30 },
  fire: { track: 'sonnenring', s: 30, back: 4, high: 1.6, rocket: 0.06, drive: 60 },
  rocket: { track: 'sonnenring', s: 30, back: 5, high: 2, rocket: 0.45, drive: 90 },
  oil: { track: 'sonnenring', s: 30, back: 4, high: 2.4, oil: 2 },
  oilnight: { track: 'neon', s: 236, back: 4, high: 2.4, oil: 2 },
  rear: { track: 'sonnenring', s: 48, rear: true, drive: 60 },
  rearloop: { track: 'looping', s: 255, rear: true, drive: 60 },
  rearjet: { track: 'sonnenring', s: 20, jet: 2, rear: true },
  strike1: { track: 'sonnenring', s: 30, strike: 1.2 },
  strike2: { track: 'neon', s: 236, strike: 3.8 },
  strikecharge: { track: 'sonnenring', s: 30, strike: 5.8 },
  strikebeam: { track: 'sonnenring', s: 30, strike: 6.25 },
  strikefar: { track: 'neon', s: 236, back: 40, high: 12, strike: 6.25 },
  strikeend: { track: 'sonnenring', s: 30, strike: 6.7 },
  bones: { track: 'sonnenring', s: 30, back: 3, high: 1.4, around: 2.5, set: zapped, drive: 100 },
  bonesback: { track: 'sonnenring', s: 30, set: zapped, drive: 100 },
  shock1: { track: 'sonnenring', s: 30, wave: 0.12, drive: 60 },
  shock2: { track: 'sonnenring', s: 30, back: 9, high: 6, wave: 0.28, drive: 60 },
  shocknight: { track: 'neon', s: 236, wave: 0.2, drive: 60 },
  emote: { track: 'sonnenring', s: 30, back: 3, high: 1.3, emote: 1, drive: 90 },
  emoteturn: { track: 'sonnenring', s: 30, back: 3, high: 1.3, emote: 0.2, drive: 90 },
  jetside: { track: 'sonnenring', s: 20, back: 7, high: 2, around: 1.25, jet: 0.8 },
  jetfold1: { track: 'sonnenring', s: 20, back: 6, high: 2, around: 1.0, jet: 0.22 },
  jetfold2: { track: 'sonnenring', s: 20, back: 6, high: 2, around: 1.0, jet: 0.42 },
  jetfold3: { track: 'sonnenring', s: 20, back: 6, high: 2, around: 1.0, jet: 0.6 },
  jetburn: { track: 'sonnenring', s: 20, back: 10, high: 3, around: 1.0, jet: 1.6 },
  jetfront: { track: 'sonnenring', s: 20, back: 7, high: 2, around: 2.6, jet: 1.6 },
  jetback: { track: 'sonnenring', s: 20, jet: 0.35 },
  jet: { track: 'sonnenring', s: 20, jet: 2.2 },
  jetneon: { track: 'neon', s: 500, jet: 2 },
  jetloop1: { track: 'looping', s: 264, jet: 2 },
  jetloop2: { track: 'looping', s: 280, jet: 2 },
  jetloop3: { track: 'looping', s: 295, jet: 2 },
  jetloop4: { track: 'looping', s: 315, jet: 2 },
  jettrail: { track: 'sonnenring', s: 20, back: 34, high: 9, around: 0.6, jet: 2.2 },
  jetgear1: { track: 'sonnenring', s: 20, back: 5, high: 3.4, around: 2.5, jet: 0.66 },
  jetgear2: { track: 'sonnenring', s: 20, back: 5, high: 3.4, around: 2.5, jet: 0.78 },
  jetwings: { track: 'sonnenring', s: 20, back: 6, high: 5, around: 2.6, jet: 1.6 },
  jetland: { track: 'sonnenring', s: 20, back: 5, high: 2, around: 2.5, jet: JET_S - 0.8 },
  jetover: { track: 'sonnenring', s: 20, back: 9, high: 1.5, around: 1.5, jet: 1.05 },
  jetbridge: { track: 'neon', s: 0, jet: 1.6 },
  jetgate: { track: 'sonnenring', s: 531, jet: 2 },
  jetin: { track: 'sonnenring', s: 20, jet: JET_S - 0.7 },
  bay: { track: 'palmen', s: 155, back: 7, high: 3 },
  baycut: { track: 'palmen', s: 10_060, back: 7, high: 3 },
  baymerge: { track: 'palmen', s: 10_180, back: 7, high: 3 },
  beach: { track: 'palmen', s: 20, back: 7, high: 4, around: -0.7 },
  crater: { track: 'vulkan', s: 300, back: 7, high: 3 },
  jumpfork: { track: 'vulkan', s: 494, back: 7, high: 3 },
  jump: { track: 'vulkan', s: 10_070, back: 7, high: 3 },
  volcano: { track: 'vulkan', s: 240, back: 7, high: 4 },
};

/** `<track>@<s>[,back,high,around]` */
function freePose(name: string): Pose & { map?: boolean; fly?: number } {
  const [track, at] = name.split('@');
  if (!TRACK_IDS.includes(track) || !at) throw new Error(`no pose ${name}`);
  if (at === 'map') return { track, s: 0, map: true };
  if (at.startsWith('fly')) return { track, s: 0, fly: Number(at.slice(3)) };
  const [s, back = 7, high = 3, around] = at.split(',').map(Number);
  return { track, s, back, high, around };
}

export async function setup(parent: HTMLElement) {
  const scenes = new Map<string, KartScene>();
  const boxes = new Map<string, HTMLElement>();
  const drivers = COLORS.map((c, i) => ({
    pid: `p${i}`,
    name: ['Du', 'Chip', 'Bit', 'Pixel'][i],
    color: parseInt(c.slice(1), 16),
    look: { id: `p${i}`, color: c },
  }));
  /** the scene of a track, made when the first pose needs it */
  const sceneOf = async (track: string) => {
    const old = scenes.get(track);
    if (old) return old;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0';
    parent.append(box);
    const scene = new KartScene({
      parent: box,
      track: getTrack(track),
      drivers,
      me: 'p0',
      scale: 1,
    });
    await scene.ready;
    scenes.set(track, scene);
    boxes.set(track, box);
    return scene;
  };
  const out = {
    stage: (await sceneOf('sonnenring')).stage,
    poses: Object.keys(POSES),
    async pose(name: string) {
      const p: ReturnType<typeof freePose> = POSES[name] ?? freePose(name);
      const scene = await sceneOf(p.track);
      for (const [id, box] of boxes) box.style.display = id === p.track ? '' : 'none';
      out.stage = scene.stage;
      const t = scene.track;
      const frames = p.jet ? Math.round(p.jet * 60) : (p.drive ?? 20);
      const karts = drivers.map((_, i) => {
        const k = new Kart();
        placeKart(k, t.wrap(p.s + i * (p.rear ? -6 : 6)), (p.d ?? 0) + (i ? ((i % 3) - 1) * 3 : 0));
        k.vx = 22;
        if (i === 0) p.set?.(k);
        if (i === 0 && p.jet) k.jetT = JET_S;
        return k;
      });
      scene.cam.init = false;
      scene.strike(null, 0);
      const hazards: Hazard[] = [];
      const base = { owner: 'p0', d: karts[0].d };
      const end = (frames * 1000) / 60;
      if (p.rocket !== undefined) {
        const t0 = end - p.rocket * 1000;
        const s0 = t.wrap(p.s + (22 * t0) / 1000 + 2.5);
        hazards.push({
          ...base,
          id: ++shots,
          kind: 'rocket',
          s: s0,
          v: 46,
          t0,
          life: 8000,
          to: 'p1',
        });
      }
      if (p.oil !== undefined)
        hazards.push({
          ...base,
          id: ++shots,
          kind: 'oil',
          s: p.s + 5,
          v: 0,
          t0: end - p.oil * 1000,
          life: 9e4,
        });
      const emoteAt = p.emote === undefined ? -1 : frames - Math.round(p.emote * 60);
      const waveAt = p.wave === undefined ? -1 : frames - Math.round(p.wave * 60);
      // some frames: smoke, sparks and tracks need a moment
      for (let f = 0; f < frames; f++) {
        const dt = 1 / 60;
        scene.tick(dt);
        if (f === emoteAt)
          scene.emote(boxes.get(p.track)!, 'p0', {
            id: 'x',
            type: 'emoji',
            value: '😂',
            emotion: 'laughing',
          });
        if (f === waveAt) scene.wave('p0');
        karts.forEach((k, i) => {
          if (k.jetT > 0) ride(t, k, dt);
          else if (k.zap) k.vx = 0;
          else if (p.drive || p.jet) k.s = t.wrap(k.s + k.vx * dt);
          scene.setKart(`p${i}`, k, dt);
        });
        const now = (f * 1000) / 60;
        scene.setHazards(
          p.oil === undefined ? hazards.filter((h) => now > h.t0 - 550) : hazards,
          now,
        );
        // (the end of it, whatever the pose drove)
        if (p.strike) scene.strike(karts[0], p.strike - (frames - 1 - f) / 60);
        scene.chase(karts[0], dt, { back: p.back, high: p.high, around: p.around, rear: p.rear });
      }
      scene.tick(0);
      scene.setBoxes({}, 0, 0.016);
      if (p.fly !== undefined) scene.flyover(p.fly);
      if (p.map) {
        const { x0, x1, z0, z1 } = t.box;
        const { camera } = scene.stage.view;
        const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
        const up = Math.max((x1 - x0) * 0.42, z1 - z0) + 40;
        camera.far = up * 3;
        camera.position.set(x, up, z + up * 0.35);
        camera.lookAt({ x, y: 0, z }, { x: 0, y: 1, z: 0 });
        // (the sky comes along)
        scene.tick(0);
        scene.stage.view.fog = null;
      }
      return { s: p.s };
    },
  };
  return out;
}

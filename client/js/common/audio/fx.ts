/**
 * The sound library: guns, explosions, hits, creatures … for every game – `audio.fx('ak')`.
 * Each sound is a recipe on a Sketch (sketch.ts), rendered the first time it is needed and then
 * played back. Listen to them all: /preview.html?sounds
 *
 * A new sound: its name in shared/fx.ts, its recipe here. `vol` is its level next to the others
 * (test/fx.test.ts checks the limits); a game turns it up or down with audio.fx(name, { vol }).
 */
import type { FxName } from '../../../../shared/fx.ts';
import { Sketch } from './sketch.ts';

/** samples per second: the engine cuts everything above 9 kHz anyway */
export const FX_RATE = 24_000;

export type FxGroup =
  'guns' | 'handling' | 'explosions' | 'impacts' | 'elements' | 'creatures' | 'signals';

export interface FxDef {
  group: FxGroup;
  /** what it is, and what it is good for (shown on the soundboard) */
  text: string;
  /** length in seconds */
  sec: number;
  /** level (0..1) */
  vol: number;
  /** the same sound again within so many ms is left out (default 60) */
  gap?: number;
  /** plays often and says little: the TV passes on only some of them to the phones */
  small?: true;
  make: (s: Sketch) => Sketch;
}

/**
 * What every gunshot is made of: the crack (the bullet), the body (the muzzle blast, getting
 * duller) and the thump (the pressure).
 */
interface Shot {
  /** brightness of the crack and its level */
  crack?: number;
  /** the muzzle blast: length and lowpass from … to */
  body: number;
  lp: readonly [number, number];
  /** the thump: frequency from … to, length, level */
  thump: readonly [number, number];
  thumpDur?: number;
  thumpVol?: number;
  drive?: number;
}
const shot = (s: Sketch, o: Shot) =>
  s
    .noise({ dur: 0.012, vol: o.crack ?? 0.9, hp: 3000 })
    .noise({ dur: o.body, vol: 0.9, lp: o.lp, crunch: 14_000 })
    .tone({ dur: o.thumpDur ?? 0.09, vol: o.thumpVol ?? 0.8, freq: o.thump })
    .drive(o.drive ?? 1.8);

/** An explosion: the bang, the fireball (duller and duller) and the ground shaking. */
interface Bang {
  bang?: number;
  dur: number;
  lp: readonly [number, number];
  rumble: readonly [number, number];
  rumbleVol?: number;
  drive?: number;
}
const bang = (s: Sketch, o: Bang) =>
  s
    .noise({ dur: 0.05, vol: o.bang ?? 0.8, lp: 7000 })
    .noise({ dur: o.dur, vol: 1, lp: o.lp, hold: 0.06, crunch: 11_000 })
    .tone({ dur: o.dur * 0.75, vol: o.rumbleVol ?? 0.9, freq: o.rumble, hold: 0.08 })
    .drive(o.drive ?? 1.7);

export const FX: Record<FxName, FxDef> = {
  // ------------------------------------------------------------------ guns
  pistol: {
    group: 'guns',
    text: 'Modern 9 mm pistol (like a Glock): short and snappy, the slide clacks',
    sec: 0.28,
    vol: 0.34,
    small: true,
    make: (s) =>
      shot(s, { body: 0.13, lp: [5200, 900], thump: [210, 70] })
        .click(0.06, 2600, 0.12)
        .noise({ at: 0.03, dur: 0.22, vol: 0.12, lp: [1800, 500] }),
  },
  revolver: {
    group: 'guns',
    text: 'Big revolver (.44): deep and heavy, a long roll – no slide',
    sec: 0.6,
    vol: 0.34,
    make: (s) =>
      shot(s, {
        body: 0.24,
        lp: [4200, 420],
        thump: [170, 42],
        thumpDur: 0.18,
        thumpVol: 1,
        drive: 2.4,
      }).echo(0.11, 0.3, 1200),
  },
  smg: {
    group: 'guns',
    text: 'Submachine gun (like an MP5): light and tight, made for rapid fire',
    sec: 0.13,
    vol: 0.24,
    small: true,
    make: (s) =>
      shot(s, {
        crack: 0.7,
        body: 0.075,
        lp: [5500, 1500],
        thump: [260, 110],
        thumpVol: 0.5,
      }).click(0.035, 3000, 0.1),
  },
  ak: {
    group: 'guns',
    text: 'AK-47: a rough bark with a loud metal clack of the bolt',
    sec: 0.32,
    vol: 0.36,
    small: true,
    make: (s) =>
      shot(s, {
        body: 0.16,
        lp: [3600, 700],
        thump: [190, 58],
        thumpDur: 0.12,
        thumpVol: 1,
        drive: 2.8,
      })
        // the wooden, hollow middle that makes it an AK
        .tone({ dur: 0.07, vol: 0.35, freq: [620, 380], wave: 'triangle' })
        .click(0.045, 1500, 0.24)
        .click(0.075, 1150, 0.14)
        .noise({ at: 0.04, dur: 0.26, vol: 0.13, lp: [1500, 400] }),
  },
  rifle: {
    group: 'guns',
    text: 'Assault rifle (like an M4): sharper and brighter than the AK',
    sec: 0.26,
    vol: 0.32,
    small: true,
    make: (s) =>
      shot(s, { crack: 1.2, body: 0.12, lp: [7500, 1300], thump: [230, 85], drive: 2.2 })
        .click(0.05, 2400, 0.12)
        .noise({ at: 0.03, dur: 0.21, vol: 0.12, lp: [2600, 700] }),
  },
  sniper: {
    group: 'guns',
    text: 'Sniper rifle: one huge crack that comes back from far away',
    sec: 1.25,
    vol: 0.32,
    gap: 90,
    make: (s) =>
      shot(s, {
        crack: 1.4,
        body: 0.3,
        lp: [7000, 380],
        thump: [160, 36],
        thumpDur: 0.24,
        thumpVol: 1.1,
        drive: 2.8,
      })
        .echo(0.19, 0.32, 1300)
        .echo(0.37, 0.24, 800),
  },
  shotgun: {
    group: 'guns',
    text: 'Shotgun: wide and fat – add pumpAction 0.35 s later for a pump gun',
    sec: 0.55,
    vol: 0.36,
    gap: 80,
    make: (s) =>
      shot(s, {
        body: 0.3,
        lp: [3400, 350],
        thump: [130, 38],
        thumpDur: 0.2,
        thumpVol: 1.1,
        drive: 2.6,
      })
        .noise({ at: 0.008, dur: 0.1, vol: 0.4, lp: 5000 })
        .noise({ at: 0.05, dur: 0.45, vol: 0.12, lp: [1100, 300] }),
  },
  minigun: {
    group: 'guns',
    text: 'One round of a minigun: very short, call it every 60–80 ms',
    sec: 0.1,
    vol: 0.24,
    gap: 45,
    small: true,
    make: (s) =>
      shot(s, { crack: 0.6, body: 0.07, lp: [3800, 1100], thump: [180, 90], drive: 2.4 }).tone({
        dur: 0.09,
        vol: 0.12,
        freq: 310,
        wave: 'saw',
      }),
  },
  silenced: {
    group: 'guns',
    text: 'Pistol with a silencer: a soft "pfft" and the click of the slide',
    sec: 0.16,
    vol: 0.24,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.09, vol: 0.8, lp: [2600, 700], hp: 300, attack: 0.004 })
        .tone({ dur: 0.05, vol: 0.4, freq: [190, 90] })
        .click(0.045, 2100, 0.22),
  },
  musket: {
    group: 'guns',
    text: 'Musket: the flint sparks, then a deep, smoky bang',
    sec: 0.85,
    vol: 0.34,
    make: (s) =>
      s
        .noise({ dur: 0.05, vol: 0.25, hp: 3500 })
        .noise({ at: 0.07, dur: 0.4, vol: 1, lp: [2400, 260], crunch: 9000 })
        .tone({ at: 0.07, dur: 0.24, vol: 1, freq: [140, 40] })
        .drive(2)
        .echo(0.16, 0.28, 900),
  },
  bow: {
    group: 'guns',
    text: 'Bow or crossbow: the string twangs, the arrow is off',
    sec: 0.4,
    vol: 0.24,
    small: true,
    make: (s) =>
      s
        .tone({
          dur: 0.2,
          vol: 0.9,
          freq: [240, 150],
          wave: 'triangle',
          wobble: 0.05,
          wobbleHz: 34,
        })
        .noise({ dur: 0.02, vol: 0.5, lp: 3000 })
        .noise({ at: 0.03, dur: 0.32, vol: 0.4, hp: [1800, 4200], attack: 0.05 }),
  },
  laser: {
    group: 'guns',
    text: 'Laser blaster: the classic "pew"',
    sec: 0.26,
    vol: 0.2,
    small: true,
    make: (s) =>
      s
        .tone({ dur: 0.24, vol: 0.7, freq: [2400, 180], wave: 'pulse' })
        .tone({ dur: 0.2, vol: 0.4, freq: [3300, 260], wave: 'triangle' }),
  },
  railgun: {
    group: 'guns',
    text: 'Railgun or plasma cannon: charges for 0.3 s, then tears the air',
    sec: 1.1,
    vol: 0.3,
    gap: 120,
    make: (s) =>
      s
        .tone({ dur: 0.34, vol: 0.4, freq: [180, 1900], wave: 'saw', attack: 0.2, hold: 0.9 })
        .noise({ at: 0.32, dur: 0.4, vol: 1, lp: [8000, 500] })
        .tone({ at: 0.32, dur: 0.6, vol: 0.8, freq: [1500, 60], wave: 'saw' })
        .tone({ at: 0.32, dur: 0.3, vol: 0.9, freq: [150, 40] })
        .drive(1.8),
  },
  launcher: {
    group: 'guns',
    text: 'Grenade launcher: a hollow "toonk"',
    sec: 0.32,
    vol: 0.4,
    make: (s) =>
      s
        .tone({ dur: 0.2, vol: 1, freq: [330, 120], wave: 'triangle' })
        .tone({ dur: 0.12, vol: 0.7, freq: [160, 60] })
        .noise({ dur: 0.1, vol: 0.45, lp: [1800, 500] })
        .click(0.14, 1300, 0.12),
  },
  rocket: {
    group: 'guns',
    text: 'A rocket takes off: ignition and a hissing trail',
    sec: 1,
    vol: 0.36,
    gap: 90,
    make: (s) =>
      s
        .noise({ dur: 0.1, vol: 0.9, lp: [4000, 900] })
        .tone({ dur: 0.18, vol: 0.8, freq: [170, 60] })
        .noise({ at: 0.04, dur: 0.92, vol: 0.75, lp: [1400, 4600], hold: 0.25, attack: 0.05 })
        .tone({ at: 0.04, dur: 0.8, vol: 0.16, freq: [260, 900], wave: 'saw', attack: 0.05 })
        .drive(1.4),
  },
  cannon: {
    group: 'guns',
    text: 'A tank fires: dry, heavy, with a long low tail',
    sec: 0.95,
    vol: 0.32,
    gap: 90,
    make: (s) =>
      shot(s, {
        crack: 0.7,
        body: 0.4,
        lp: [2600, 200],
        thump: [125, 32],
        thumpDur: 0.42,
        thumpVol: 1.3,
        drive: 2.6,
      }).echo(0.2, 0.22, 600),
  },

  // -------------------------------------------------------------- handling
  dryFire: {
    group: 'handling',
    text: 'Click – out of ammo',
    sec: 0.08,
    vol: 0.16,
    small: true,
    make: (s) => s.click(0, 1700, 0.7).click(0.03, 1200, 0.3),
  },
  reload: {
    group: 'handling',
    text: 'Magazine out, magazine in, slide forward',
    sec: 0.75,
    vol: 0.36,
    make: (s) =>
      s
        .click(0, 1300, 0.5)
        .noise({ at: 0.03, dur: 0.1, vol: 0.2, hp: 1800 })
        .click(0.32, 900, 0.7)
        .tone({ at: 0.32, dur: 0.06, vol: 0.5, freq: [220, 120] })
        .click(0.56, 1700, 0.6)
        .click(0.61, 2300, 0.8),
  },
  pumpAction: {
    group: 'handling',
    text: 'Pumping a shotgun: "ch-chk"',
    sec: 0.36,
    vol: 0.56,
    make: (s) =>
      s
        .noise({ dur: 0.09, vol: 0.7, lp: [2600, 4200], hp: 700, attack: 0.02 })
        .click(0.07, 1000, 0.6)
        .noise({ at: 0.17, dur: 0.09, vol: 0.7, lp: [4200, 2400], hp: 700, attack: 0.02 })
        .click(0.24, 1350, 0.9)
        .tone({ at: 0.24, dur: 0.07, vol: 0.5, freq: [200, 110] }),
  },
  shellCasing: {
    group: 'handling',
    text: 'An empty case tinkles on the floor',
    sec: 0.42,
    vol: 0.09,
    small: true,
    make: (s) => {
      for (const [at, vol] of [
        [0, 1],
        [0.13, 0.55],
        [0.21, 0.32],
        [0.26, 0.18],
      ])
        s.tone({ at, dur: 0.14, vol, freq: 4100, wave: 'triangle' }).tone({
          at,
          dur: 0.1,
          vol: vol * 0.6,
          freq: 6350,
        });
      return s;
    },
  },

  // ------------------------------------------------------------ explosions
  firecracker: {
    group: 'explosions',
    text: 'A firecracker or a small charge',
    sec: 0.3,
    vol: 0.34,
    make: (s) =>
      bang(s, { bang: 1, dur: 0.24, lp: [5000, 700], rumble: [190, 70], rumbleVol: 0.6 }),
  },
  grenade: {
    group: 'explosions',
    text: 'A hand grenade: hard bang, short fireball, splinters',
    sec: 0.75,
    vol: 0.32,
    gap: 70,
    make: (s) =>
      bang(s, { bang: 1.1, dur: 0.55, lp: [3600, 260], rumble: [130, 38], drive: 2.2 }).noise({
        at: 0.08,
        dur: 0.45,
        vol: 0.1,
        hp: 3500,
        crunch: 5000,
      }),
  },
  explosion: {
    group: 'explosions',
    text: 'The bomb for everything: round and full, short enough for a chain',
    sec: 0.8,
    vol: 0.33,
    gap: 70,
    make: (s) => bang(s, { dur: 0.75, lp: [2200, 170], rumble: [105, 30], drive: 2 }),
  },
  bigExplosion: {
    group: 'explosions',
    text: 'A house, a tank, a boss: a second blast and a long rumble',
    sec: 1.9,
    vol: 0.5,
    gap: 100,
    make: (s) =>
      bang(s, { bang: 1, dur: 1.7, lp: [2400, 110], rumble: [90, 24], rumbleVol: 1.2, drive: 2.4 })
        .noise({ at: 0.13, dur: 0.6, vol: 0.45, lp: [1500, 200], crunch: 8000 })
        .noise({ at: 0.3, dur: 1.4, vol: 0.1, hp: 1500, crunch: 2600 }),
  },
  nuke: {
    group: 'explosions',
    text: 'The end of the world: the flash, a breath, then the shock wave rolls over you',
    sec: 3.6,
    vol: 0.66,
    gap: 400,
    make: (s) =>
      s
        .noise({ dur: 0.12, vol: 0.9, lp: 8000 })
        .noise({
          at: 0.14,
          dur: 3.3,
          vol: 1,
          lp: [1500, 75],
          hold: 0.16,
          attack: 0.08,
          crunch: 8000,
        })
        .tone({
          at: 0.1,
          dur: 3.2,
          vol: 1.2,
          freq: [72, 21],
          hold: 0.2,
          attack: 0.05,
          wobble: 0.08,
          wobbleHz: 7,
        })
        .noise({ at: 0.5, dur: 2.6, vol: 0.4, lp: [700, 130], attack: 0.5, crunch: 5000 })
        .drive(2.2),
  },
  dirtBurst: {
    group: 'explosions',
    text: 'A shell buries itself: earth flies up and patters down',
    sec: 0.8,
    vol: 0.4,
    gap: 70,
    make: (s) => {
      bang(s, { bang: 0.3, dur: 0.36, lp: [900, 160], rumble: [100, 42] });
      for (let k = 0; k < 14; k++)
        s.noise({
          at: 0.18 + k * 0.035 + 0.02 * s.rand(),
          dur: 0.03,
          vol: 0.16 * (1 - k / 16),
          lp: 1500,
        });
      return s;
    },
  },
  depthCharge: {
    group: 'explosions',
    text: 'An explosion under water: all bass, then bubbles',
    sec: 1.4,
    vol: 0.44,
    gap: 90,
    make: (s) => {
      s.noise({ dur: 0.9, vol: 1, lp: [420, 90], attack: 0.01 }).tone({
        dur: 0.8,
        vol: 1.2,
        freq: [85, 28],
      });
      for (let k = 0; k < 9; k++) {
        const f = 260 + 160 * Math.abs(s.rand());
        s.tone({ at: 0.35 + k * 0.1, dur: 0.07, vol: 0.2, freq: [f, f * 1.9] });
      }
      return s.drive(1.5);
    },
  },
  debris: {
    group: 'explosions',
    text: 'Stones and splinters rain down – after an explosion or a wall that falls',
    sec: 1,
    vol: 0.46,
    make: (s) => {
      for (let k = 0; k < 26; k++) {
        const x = k / 26;
        const f = 260 + 380 * Math.abs(s.rand());
        s.noise({
          at: 0.9 * x ** 1.3,
          dur: 0.05,
          vol: 0.6 * (1 - 0.7 * x),
          lp: 900 + 2200 * Math.abs(s.rand()),
        }).tone({ at: 0.9 * x ** 1.3, dur: 0.04, vol: 0.3 * (1 - 0.7 * x), freq: [f, f * 0.6] });
      }
      return s;
    },
  },

  // --------------------------------------------------------------- impacts
  bombWhistle: {
    group: 'impacts',
    text: 'A bomb falls (1 s) – the explosion is up to you',
    sec: 1.05,
    vol: 0.16,
    make: (s) =>
      s
        .tone({ dur: 1.04, vol: 0.8, freq: [1900, 420], attack: 0.1, hold: 0.9 })
        .tone({ dur: 1.04, vol: 0.2, freq: [3800, 840], attack: 0.2, hold: 0.9, wave: 'triangle' }),
  },
  flyby: {
    group: 'impacts',
    text: 'A jet or a big shell passes overhead',
    sec: 1.4,
    vol: 0.3,
    make: (s) =>
      s
        .noise({ dur: 0.6, vol: 0.6, lp: [500, 3800], attack: 0.55, hold: 0.98 })
        .noise({ at: 0.59, dur: 0.8, vol: 0.6, lp: [3800, 260], attack: 0.01 })
        .tone({ dur: 0.6, vol: 0.2, freq: [320, 300], wave: 'saw', attack: 0.55, hold: 0.98 })
        .tone({ at: 0.59, dur: 0.75, vol: 0.2, freq: [250, 150], wave: 'saw' }),
  },
  ricochet: {
    group: 'impacts',
    text: 'A bullet bounces off a stone: "piuuu"',
    sec: 0.5,
    vol: 0.16,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.02, vol: 0.8, hp: 2500 })
        .tone({ at: 0.005, dur: 0.46, vol: 0.7, freq: [3300, 850], wobble: 0.03, wobbleHz: 38 })
        .tone({ at: 0.005, dur: 0.3, vol: 0.25, freq: [4900, 1400], wave: 'triangle' }),
  },
  bulletHit: {
    group: 'impacts',
    text: 'A bullet hits wood or earth',
    sec: 0.12,
    vol: 0.46,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.05, vol: 0.9, lp: [3200, 700] })
        .tone({ dur: 0.08, vol: 0.8, freq: [260, 90], wave: 'triangle' }),
  },
  metalHit: {
    group: 'impacts',
    text: 'Clank – armour, a helmet, a dome of steel',
    sec: 0.6,
    vol: 0.24,
    make: (s) =>
      s
        .noise({ dur: 0.025, vol: 0.8, hp: 1800 })
        .tone({ dur: 0.5, vol: 0.55, freq: 523, wave: 'triangle' })
        .tone({ dur: 0.4, vol: 0.45, freq: 1237, wave: 'triangle' })
        .tone({ dur: 0.26, vol: 0.35, freq: 2089 })
        .tone({ dur: 0.08, vol: 0.7, freq: [180, 90] }),
  },
  shieldHit: {
    group: 'impacts',
    text: 'An energy shield takes the hit',
    sec: 0.5,
    vol: 0.24,
    make: (s) =>
      s
        .tone({ dur: 0.46, vol: 0.7, freq: [420, 900], wobble: 0.12, wobbleHz: 28 })
        .tone({ dur: 0.3, vol: 0.4, freq: [1260, 1900], wave: 'triangle' })
        .noise({ dur: 0.06, vol: 0.5, lp: 4000 }),
  },
  bounce: {
    group: 'impacts',
    text: 'Boing: a ball, a bouncing shell',
    sec: 0.2,
    vol: 0.24,
    small: true,
    make: (s) =>
      s
        .tone({ dur: 0.18, vol: 1, freq: [190, 420], wave: 'triangle' })
        .noise({ dur: 0.015, vol: 0.4, lp: 1800 }),
  },
  fistHit: {
    group: 'impacts',
    text: 'A fist, a kick, a shove',
    sec: 0.2,
    vol: 0.36,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.07, vol: 0.9, lp: [1900, 350] })
        .tone({ dur: 0.15, vol: 1, freq: [170, 50] })
        .drive(1.9),
  },

  // -------------------------------------------------------------- elements
  flame: {
    group: 'elements',
    text: 'A burst of a flamethrower; every 0.4 s it burns on',
    sec: 0.75,
    vol: 0.28,
    gap: 200,
    make: (s) =>
      s
        .noise({ dur: 0.72, vol: 0.9, lp: [700, 1900], attack: 0.07, hold: 0.5 })
        .noise({ dur: 0.7, vol: 0.4, lp: 260, attack: 0.05, hold: 0.5 })
        .noise({ at: 0.05, dur: 0.6, vol: 0.16, hp: 2500, crunch: 900, hold: 0.5 }),
  },
  sizzle: {
    group: 'elements',
    text: 'Something falls into lava or acid',
    sec: 0.9,
    vol: 0.2,
    make: (s) =>
      s
        .noise({ dur: 0.88, vol: 0.8, hp: [1800, 4500], attack: 0.015, hold: 0.2 })
        .noise({ dur: 0.7, vol: 0.5, hp: 2000, crunch: 1500, hold: 0.3 })
        .tone({ dur: 0.12, vol: 0.4, freq: [240, 90] }),
  },
  splash: {
    group: 'elements',
    text: 'Into the water',
    sec: 0.7,
    vol: 0.26,
    make: (s) => {
      s.noise({ dur: 0.5, vol: 0.9, lp: [3800, 900], hp: 350, attack: 0.008 }).tone({
        dur: 0.12,
        vol: 0.5,
        freq: [320, 120],
      });
      for (const [at, f] of [
        [0.22, 620],
        [0.32, 880],
        [0.43, 740],
        [0.52, 1050],
      ])
        s.tone({ at, dur: 0.06, vol: 0.2, freq: [f, f * 1.6] });
      return s;
    },
  },
  zap: {
    group: 'elements',
    text: 'Electric shock, tesla coil',
    sec: 0.4,
    vol: 0.2,
    small: true,
    make: (s) =>
      s
        .tone({
          dur: 0.36,
          vol: 0.6,
          freq: [130, 95],
          wave: 'saw',
          wobble: 0.5,
          wobbleHz: 47,
          hold: 0.4,
        })
        .noise({ dur: 0.36, vol: 0.7, hp: 2200, crunch: 3200, hold: 0.4 })
        .drive(2),
  },
  freeze: {
    group: 'elements',
    text: 'Ice grows: a glittering run upwards',
    sec: 0.85,
    vol: 0.15,
    make: (s) => {
      for (let k = 0; k < 9; k++)
        s.tone({
          at: k * 0.05,
          dur: 0.32,
          vol: 0.5,
          freq: 1400 * 2 ** ([0, 3, 7, 10, 12, 15, 19, 22, 24][k] / 12),
          wave: 'triangle',
        });
      return s.noise({ dur: 0.7, vol: 0.2, hp: 4500, crunch: 7000, attack: 0.2 });
    },
  },
  glassBreak: {
    group: 'elements',
    text: 'A window breaks and the pieces fall',
    sec: 0.8,
    vol: 0.22,
    make: (s) => {
      s.noise({ dur: 0.12, vol: 1, hp: 2600 });
      for (let k = 0; k < 16; k++)
        s.tone({
          at: 0.015 + 0.04 * k * Math.abs(s.rand()),
          dur: 0.13,
          vol: 0.36 * (1 - k / 20),
          freq: 2300 + 3600 * Math.abs(s.rand()),
          wave: 'triangle',
        });
      return s;
    },
  },

  // ------------------------------------------------------------- creatures
  zombieGroan: {
    group: 'creatures',
    text: 'A zombie groans',
    sec: 1.05,
    vol: 0.2,
    gap: 250,
    make: (s) =>
      s
        .tone({
          dur: 1,
          vol: 0.6,
          freq: [118, 74],
          wave: 'saw',
          attack: 0.18,
          hold: 0.55,
          wobble: 0.09,
          wobbleHz: 5,
        })
        .tone({
          dur: 1,
          vol: 0.35,
          freq: [360, 250],
          wave: 'triangle',
          attack: 0.22,
          hold: 0.5,
          wobble: 0.12,
          wobbleHz: 21,
        })
        .noise({ dur: 1, vol: 0.3, lp: [900, 450], attack: 0.25, hold: 0.5 }),
  },
  monsterRoar: {
    group: 'creatures',
    text: 'A boss roars',
    sec: 1.5,
    vol: 0.28,
    gap: 400,
    make: (s) =>
      s
        .tone({
          dur: 1.45,
          vol: 0.9,
          freq: [105, 48],
          wave: 'saw',
          attack: 0.08,
          hold: 0.45,
          wobble: 0.2,
          wobbleHz: 26,
        })
        .noise({ dur: 1.4, vol: 0.9, lp: [1500, 320], attack: 0.1, hold: 0.4, crunch: 6000 })
        .tone({ dur: 1.4, vol: 0.5, freq: [62, 34], attack: 0.05, hold: 0.4 })
        .drive(2.4),
  },
  bite: {
    group: 'creatures',
    text: 'Chomp: somebody is bitten',
    sec: 0.2,
    vol: 0.26,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.04, vol: 0.9, lp: [2600, 900] })
        .tone({ dur: 0.05, vol: 0.7, freq: [260, 130], wave: 'square' })
        .noise({ at: 0.065, dur: 0.1, vol: 0.8, lp: [1500, 350], crunch: 5000 })
        .tone({ at: 0.065, dur: 0.1, vol: 0.8, freq: [150, 60] }),
  },
  splat: {
    group: 'creatures',
    text: 'Slime, a tomato, a zombie comes apart',
    sec: 0.28,
    vol: 0.26,
    small: true,
    make: (s) =>
      s
        .noise({ dur: 0.16, vol: 1, lp: [1300, 300], attack: 0.003 })
        .tone({ dur: 0.12, vol: 0.7, freq: [210, 70] })
        .noise({ at: 0.09, dur: 0.05, vol: 0.4, lp: 1100 })
        .noise({ at: 0.17, dur: 0.05, vol: 0.25, lp: 1400 }),
  },

  // --------------------------------------------------------------- signals
  gong: {
    group: 'signals',
    text: 'A big gong: a match begins',
    sec: 2.6,
    vol: 0.34,
    gap: 400,
    make: (s) =>
      s
        .noise({ dur: 0.05, vol: 0.4, lp: 1200 })
        .tone({ dur: 2.5, vol: 0.8, freq: 98, wobble: 0.004, wobbleHz: 3 })
        .tone({ dur: 2.2, vol: 0.5, freq: 163, attack: 0.02 })
        .tone({ dur: 1.7, vol: 0.4, freq: 271, attack: 0.05 })
        .tone({ dur: 1.3, vol: 0.25, freq: 437, attack: 0.09 })
        .noise({ dur: 1.4, vol: 0.12, lp: [2600, 700], attack: 0.12 }),
  },
  boxingBell: {
    group: 'signals',
    text: 'Ding ding ding: a round of a fight begins or ends',
    sec: 1.3,
    vol: 0.24,
    gap: 400,
    make: (s) => {
      for (const at of [0, 0.2, 0.4])
        s.tone({ at, dur: 0.85, vol: 0.6, freq: 1175 })
          .tone({ at, dur: 0.5, vol: 0.4, freq: 2790, wave: 'triangle' })
          .noise({ at, dur: 0.012, vol: 0.5, hp: 3000 });
      return s;
    },
  },
  siren: {
    group: 'signals',
    text: 'An air-raid siren swells and sinks (2.6 s)',
    sec: 2.6,
    vol: 0.18,
    gap: 1000,
    make: (s) =>
      s
        .tone({ dur: 1.4, vol: 0.6, freq: [210, 590], wave: 'saw', attack: 0.3, hold: 0.99 })
        .tone({ at: 1.39, dur: 1.2, vol: 0.6, freq: [590, 230], wave: 'saw', hold: 0.6 })
        .noise({ dur: 2.4, vol: 0.06, lp: 900, attack: 0.4, hold: 0.7 }),
  },
  powerUp: {
    group: 'signals',
    text: 'Stronger, faster, bigger: a quick run upwards',
    sec: 0.6,
    vol: 0.16,
    make: (s) => {
      [0, 4, 7, 12, 16, 19, 24].forEach((n, k) =>
        s.tone({ at: k * 0.055, dur: 0.16, vol: 0.6, freq: 392 * 2 ** (n / 12), wave: 'pulse' }),
      );
      return s;
    },
  },
  heal: {
    group: 'signals',
    text: 'Healed, revived: two warm chords',
    sec: 0.9,
    vol: 0.2,
    make: (s) => {
      for (const [at, notes] of [
        [0, [0, 4, 7]],
        [0.16, [5, 9, 12]],
      ] as const)
        for (const n of notes)
          s.tone({
            at,
            dur: 0.7,
            vol: 0.35,
            freq: 523 * 2 ** (n / 12),
            wave: 'triangle',
            attack: 0.02,
          });
      return s;
    },
  },
  teleport: {
    group: 'signals',
    text: 'Gone – and there again somewhere else',
    sec: 0.6,
    vol: 0.18,
    make: (s) =>
      s
        .tone({ dur: 0.28, vol: 0.7, freq: [280, 2100], wobble: 0.1, wobbleHz: 32 })
        .tone({ at: 0.28, dur: 0.3, vol: 0.7, freq: [2100, 520], wobble: 0.1, wobbleHz: 32 })
        .noise({ dur: 0.5, vol: 0.12, hp: 3500, attack: 0.15 }),
  },
};

const rendered = new Map<FxName, Float32Array<ArrayBuffer>>();

/** The samples of a sound (−1..1, FX_RATE), made on the first call. */
export function fxSamples(name: FxName): Float32Array<ArrayBuffer> {
  let data = rendered.get(name);
  if (!data) {
    const def = FX[name];
    // a seed of its own, so that two sounds don't share the same noise
    const seed = [...name].reduce((n, ch) => Math.imul(n, 31) + ch.charCodeAt(0), 7) >>> 0;
    data = def.make(new Sketch(def.sec, FX_RATE, seed)).done();
    rendered.set(name, data);
  }
  return data;
}

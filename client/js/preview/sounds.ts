import { h } from '../common/dom.js';
import { audio } from '../common/audio.js';
import { FX, fxSamples, type FxGroup } from '../common/audio/fx.js';
import { FX_NAMES, type FxName } from '/shared/fx.js';
import { SFX_NAMES } from '/shared/protocol.js';

/**
 * The soundboard (/preview.html?sounds): every sound of the library with its waveform, how sounds
 * go together (a burst, a pump gun, a bomb that falls), and the engine's named effects. For finding
 * the right sound for a game, and for listening to a new one.
 */

const CSS = `
.snd { overflow-y: auto; }
.snd h2 { color: var(--yellow); margin: 2vh 0 1vh; }
.snd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; }
.snd button { display: block; width: 100%; padding: 8px 10px; text-align: left; cursor: pointer;
  color: inherit; font: inherit; background: #ffffff12; border: 2px solid #ffffff30; }
.snd button:hover, .snd button:focus-visible { border-color: var(--cyan); }
.snd b { color: var(--cyan); }
.snd small { display: block; opacity: 0.75; }
.snd canvas { display: block; width: 100%; height: 34px; margin: 4px 0; }
`;

const GROUPS: Record<FxGroup, string> = {
  guns: 'Guns',
  handling: 'Handling a gun',
  explosions: 'Explosions',
  impacts: 'What flies and hits',
  elements: 'Elements',
  creatures: 'Creatures',
  signals: 'Signals and magic',
};

const burst = (name: FxName, n: number, ms: number) => () => {
  for (let k = 0; k < n; k++) setTimeout(() => audio.fx(name), k * ms);
};

/** Sounds put together: how a game would play them. */
const SCENES: [title: string, code: string, play: () => void][] = [
  ['AK burst', "fx('ak') every 100 ms", burst('ak', 8, 100)],
  ['Submachine gun', "fx('smg') every 75 ms", burst('smg', 14, 75)],
  ['Minigun', "fx('minigun') every 50 ms", burst('minigun', 30, 50)],
  [
    'Pump gun',
    "fx('shotgun'); fx('pumpAction', { wait: 0.35 })",
    () => {
      audio.fx('shotgun');
      audio.fx('pumpAction', { wait: 0.35 });
    },
  ],
  [
    'Sniper hits armour',
    "fx('sniper'); fx('metalHit', { wait: 0.18 })",
    () => {
      audio.fx('sniper');
      audio.fx('metalHit', { wait: 0.18 });
    },
  ],
  [
    'Bomb falls',
    "fx('bombWhistle'); fx('bigExplosion', { wait: 1 }); fx('debris', { wait: 1.4 })",
    () => {
      audio.fx('bombWhistle');
      audio.fx('bigExplosion', { wait: 1 });
      audio.fx('debris', { wait: 1.4 });
    },
  ],
  [
    'Tank duel',
    "fx('cannon'); fx('explosion', { wait: 0.8 })",
    () => {
      audio.fx('cannon');
      audio.fx('explosion', { wait: 0.8 });
    },
  ],
];

/** The loudest sample per column, mirrored: how the sound swells and fades. */
function wave(name: FxName): HTMLCanvasElement {
  const c = h('canvas') as HTMLCanvasElement;
  c.width = 240;
  c.height = 34;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6fdc4a';
  const data = fxSamples(name);
  const step = data.length / c.width;
  for (let x = 0; x < c.width; x++) {
    let peak = 0;
    for (let i = Math.floor(x * step); i < (x + 1) * step && i < data.length; i++)
      peak = Math.max(peak, Math.abs(data[i]));
    const tall = Math.max(1, Math.round(peak * c.height));
    g.fillRect(x, (c.height - tall) / 2, 1, tall);
  }
  return c;
}

export function soundboard(root: HTMLElement) {
  document.head.append(h('style', CSS));
  const tile = (title: string, play: () => void, ...more: (Node | string)[]) =>
    h(
      'button',
      {
        onclick: () => {
          audio.unlock();
          play();
        },
      },
      h('b', title),
      ...more,
    );
  root.append(
    h(
      'div.screen.snd',
      h('h1', 'Sounds'),
      h(
        'div.muted',
        "audio.fx('name', { vol, rate, wait }) – recipes: client/js/common/audio/fx.ts",
      ),
      h('h2', 'Put together'),
      h(
        'div.snd-grid',
        SCENES.map(([title, code, play]) => tile(title, play, h('small', code))),
      ),
      ...(Object.keys(GROUPS) as FxGroup[]).flatMap((group) => [
        h('h2', GROUPS[group]),
        h(
          'div.snd-grid',
          FX_NAMES.filter((name) => FX[name].group === group).map((name) =>
            tile(name, () => audio.fx(name), wave(name), h('small', FX[name].text)),
          ),
        ),
      ]),
      h('h2', 'Named effects: audio.name()'),
      h(
        'div.snd-grid',
        SFX_NAMES.map((name) => tile(name, () => audio.playSfx(SFX_NAMES, name))),
      ),
    ),
  );
}

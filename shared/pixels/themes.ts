/**
 * Level themes: which floors, walls, colours, decals, light and props belong together. Pick one,
 * draw a map as text, and `buildLevel` (./level.ts) makes the level:
 *
 *   const level = buildLevel({ theme: 'graveyard', rows: ['####', '#..#', …], seed: 7 });
 */
import { C } from '../models/palette.ts';
import type { DecalId } from './decals.ts';
import type { Color } from './paint.ts';
import type { MaterialId } from './tiles.ts';
import type { WallId } from './walls.ts';

export interface LevelTheme {
  /** for the players, in German (as the scenes of the model packs) */
  title: string;
  /** the floor: `.` in a map */
  floor: MaterialId;
  /** patches of something else: `,` */
  second: MaterialId;
  /** ways: `:` */
  path: MaterialId;
  /** what nobody walks on: `~` */
  liquid: MaterialId;
  /** walls: `#` */
  wall: WallId;
  /** other blocks, for cover and shelves: `=` */
  cover: WallId;
  /** the accent colours: neon, screens, HUD */
  neon: [Color, Color];
  /** the light of its lamps */
  lamp: Color;
  /** how dark it is without them, 0 (day) … 0.7, and the colour of the dark */
  night: number;
  dark: Color;
  /** fog or haze, if there is any */
  fog?: Color;
  /** what lies around */
  decals: DecalId[];
  /** ids of models that fit (packs of shared/models/packs/), and tags to find more of them */
  props: string[];
  tags: string[];
}

const ids = (s: string) => s.trim().split(/\s+/);

export const THEMES = {
  arcade: {
    title: 'Spielhalle',
    floor: 'carpet',
    second: 'chess',
    path: 'neonGrid',
    liquid: 'slime',
    wall: 'neonBlock',
    cover: 'serverRack',
    neon: [C.pink, C.cyan],
    lamp: 0xff7ac8,
    night: 0.3,
    dark: 0x12062e,
    decals: ['confetti', 'papers', 'cable'],
    props: ids(`arcade-cabinet arcade-racer cocktail-cabinet pinball-table claw-machine air-hockey
      jukebox dance-machine prize-counter token-machine arcade-stool neon-sign disco-ball
      speaker-tower popcorn-machine bean-bag`),
    tags: ['arcade', 'neon', 'retro'],
  },
  graveyard: {
    title: 'Friedhof',
    floor: 'grass',
    second: 'dirt',
    path: 'cobble',
    liquid: 'slime',
    wall: 'castle',
    cover: 'hedge',
    neon: [0x7dffb0, C.violet],
    lamp: 0xffc870,
    night: 0.55,
    dark: 0x0e0a34,
    fog: 0xb8c8f0,
    decals: ['leaves', 'bones', 'crack', 'leaves', 'footprints'],
    props: ids(`gravestone crypt grave-tree open-grave coffin church-ruin zombie-hand old-tree
      pumpkin lantern skeleton ghost`),
    tags: ['graveyard', 'spooky', 'halloween'],
  },
  lab: {
    title: 'Labor',
    floor: 'lab',
    second: 'metal',
    path: 'pavement',
    liquid: 'slime',
    wall: 'scifi',
    cover: 'serverRack',
    neon: [0x5cff8a, C.cyan],
    lamp: 0x9affd0,
    night: 0.14,
    dark: 0x10203c,
    decals: ['slime', 'papers', 'crack', 'cable', 'puddle'],
    props: ids(`slime-tank lab-desk computer-rack hospital-bed locker-row power-generator
      slime-puddle control-console holo-table robot-arm barrel`),
    tags: ['lab', 'science', 'computer'],
  },
  mall: {
    title: 'Einkaufszentrum',
    floor: 'marble',
    second: 'planks',
    path: 'chess',
    liquid: 'water',
    wall: 'shopfront',
    cover: 'hedge',
    neon: [C.pink, C.teal],
    lamp: 0xffe6b0,
    night: 0,
    dark: 0x24143c,
    decals: ['papers', 'confetti', 'footprints', 'puddle'],
    props: ids(`snack-machine shopping-cart city-bench trash-can phone-booth hotdog-stand gift
      balloon popcorn-machine`),
    tags: ['shop', 'city', 'food'],
  },
  street: {
    title: 'Straße bei Nacht',
    floor: 'asphalt',
    second: 'pavement',
    path: 'cobble',
    liquid: 'water',
    wall: 'brick',
    cover: 'concrete',
    neon: [C.orange, C.cyan],
    lamp: 0xffcc78,
    night: 0.5,
    dark: 0x0c0830,
    decals: ['puddle', 'oil', 'skid', 'papers', 'crack', 'manhole'],
    props: ids(`car van bus motorbike street-lamp traffic-light hydrant dumpster trash-bags mailbox
      phone-booth road-cone road-barrier bus-stop fire-barrel billboard`),
    tags: ['city', 'street', 'car'],
  },
  station: {
    title: 'Raumstation',
    floor: 'metal',
    second: 'lab',
    path: 'neonGrid',
    liquid: 'slime',
    wall: 'hull',
    cover: 'scifi',
    neon: [C.cyan, C.orange],
    lamp: 0x9fe8ff,
    night: 0.26,
    dark: 0x0a1038,
    decals: ['cable', 'scorch', 'oil', 'crack', 'papers'],
    props: ids(`control-console holo-table cargo-container oxygen-bottles plasma-generator
      shield-generator teleporter robot-arm service-droid warning-beacon space-barrier space-lamp
      ray-gun-rack astronaut`),
    tags: ['space', 'sci-fi', 'station'],
  },
  beach: {
    title: 'Inselstrand',
    floor: 'sand',
    second: 'grass',
    path: 'planks',
    liquid: 'water',
    wall: 'sandstone',
    cover: 'palisade',
    neon: [C.coral, C.teal],
    lamp: 0xffd890,
    night: 0,
    dark: 0x2a1650,
    decals: ['footprints', 'paws', 'petals'],
    props: ids(`palm palm-bush hut tiki-bar tiki-statue tiki-torch parasol deck-chair beach-towel
      surfboard sandcastle beach-ball rowboat chest starfish beach-rocks`),
    tags: ['island', 'beach', 'pirate', 'tropical'],
  },
  castle: {
    title: 'Burg',
    floor: 'flagstone',
    second: 'cobble',
    path: 'planks',
    liquid: 'water',
    wall: 'castle',
    cover: 'bookshelf',
    neon: [C.gold, 0xb03a5a],
    lamp: 0xffa850,
    night: 0.4,
    dark: 0x140a34,
    decals: ['crack', 'rubble', 'bones', 'papers', 'crack'],
    props: ids(`chest barrel castle-gate castle-tower catapult ballista old-cannon cannonballs
      royal-crown hand-shield spike-trap skeleton`),
    tags: ['castle', 'medieval', 'treasure', 'dungeon'],
  },
  snow: {
    title: 'Schneedorf',
    floor: 'snow',
    second: 'planks',
    path: 'cobble',
    liquid: 'ice',
    wall: 'palisade',
    cover: 'iceBlock',
    neon: [0x8ad8ff, C.red],
    lamp: 0xffc060,
    night: 0.24,
    dark: 0x1a1a5c,
    decals: ['footprints', 'paws', 'footprints'],
    props: ids(`fir-tree forest-cabin log-pile snowman igloo lantern penguin gift
      forest-campfire crate`),
    tags: ['snow', 'winter', 'christmas'],
  },
  volcano: {
    title: 'Vulkan',
    floor: 'basalt',
    second: 'dirt',
    path: 'cobble',
    liquid: 'lava',
    wall: 'rock',
    cover: 'rock',
    neon: [C.lava, C.yellow],
    lamp: 0xff8a3a,
    night: 0.34,
    dark: 0x1c0626,
    decals: ['crack', 'scorch', 'rubble', 'bones'],
    props: ids(`crystal-rock big-boulder field-rock steam-geyser skull-rock rope-bridge pickaxe gem
      barrel`),
    tags: ['volcano', 'rock', 'cave'],
  },
  sewer: {
    title: 'Kanalisation',
    floor: 'cobble',
    second: 'metal',
    path: 'pavement',
    liquid: 'slime',
    wall: 'concrete',
    cover: 'brick',
    neon: [0x8aff4a, C.orange],
    lamp: 0xa8ff70,
    night: 0.48,
    dark: 0x0a1428,
    fog: 0x6fae6a,
    decals: ['puddle', 'slime', 'grate', 'papers', 'bones', 'paws'],
    props: ids(`trash-bags barrel crate slime-puddle zombie-walker tyre-stack bat frog oil-can`),
    tags: ['sewer', 'trash', 'pipe'],
  },
  neon: {
    title: 'Neonraster',
    floor: 'neonGrid',
    second: 'metal',
    path: 'carpet',
    liquid: 'water',
    wall: 'neonBlock',
    cover: 'serverRack',
    neon: [C.cyan, C.pink],
    lamp: 0x9a7aff,
    night: 0.12,
    dark: 0x0b0430,
    decals: ['glow', 'confetti', 'cable'],
    props: ids(`neon-palm retro-sun neon-arch synth-column synth-bust neon-triangle neon-symbol
      laser-barrier jump-pad boost-pad teleport-pad spawn-pad light-bridge`),
    tags: ['neon', 'synthwave', 'arena'],
  },
} satisfies Record<string, LevelTheme>;

export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const themeOf = (id: ThemeId): LevelTheme => THEMES[id];

/** The models of `list` that fit a theme: those it names first, then the ones with its tags. */
export function propsFor<M extends { id: string; tags: string[] }>(
  id: ThemeId,
  list: readonly M[],
): M[] {
  const t = themeOf(id);
  const named = t.props.flatMap((p) => list.find((m) => m.id === p) ?? []);
  const more = list.filter((m) => !named.includes(m) && m.tags.some((q) => t.tags.includes(q)));
  return [...named, ...more];
}

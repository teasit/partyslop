/**
 * What the revealed figure wears: one costume per archetype (shared/games/whoami.ts), put together
 * from shop items (content/shop/) and the game's own pieces (costume-art.ts).
 */
import type { Skin, Slot } from '../../../shared/items.ts';
import type { Archetype } from '../../../shared/games/whoami.ts';

type Costume = Partial<Record<Slot, string>> & {
  /** what a woman wears instead (null: nothing in that slot) */
  woman?: Partial<Record<Slot, string | null>>;
  /** the figure's colour, where it belongs to the costume */
  color?: string;
  skin?: Skin;
};

const GOWN = 'outfit-ballgown';
export const COSTUMES: Record<Archetype, Costume> = {
  singer: { outfit: 'glitter', arms: 'mic', woman: { outfit: 'outfit-glamsequins' } },
  rocker: { hair: 'hair-lockdown', outfit: 'leather', arms: 'arms-eguitar' },
  rapper: {
    hat: 'hat-snapback',
    glasses: 'glasses-sun',
    outfit: 'outfit-tracksuit',
    arms: 'arms-goldmic',
  },
  dj: { hat: 'headphones', glasses: 'glasses-shutters', outfit: 'outfit-rgbhoodie' },
  composer: { hair: 'wild-dark', outfit: 'tails', arms: 'baton', woman: { hair: 'hair-bun' } },

  actor: {
    glasses: 'glasses-sun',
    outfit: 'tails',
    arms: 'trophy',
    woman: { outfit: 'outfit-littleblack' },
  },
  director: { hat: 'hat-beret', glasses: 'glasses-nerd', outfit: 'turtleneck', arms: 'clapper' },
  host: { hair: 'hair-quiff', outfit: 'showsuit', arms: 'cards', woman: { hair: null } },
  comedian: { hat: 'bowler', glasses: 'glasses-groucho', outfit: 'comic', arms: 'cane' },
  model: {
    glasses: 'glasses-sun',
    outfit: 'spysuit',
    cape: 'cape-boa',
    woman: { hair: 'hair-hollywood', outfit: 'outfit-littleblack', boots: 'boots-heels' },
  },
  influencer: { hat: 'headset', outfit: 'outfit-rgbhoodie', arms: 'arms-phone' },

  politician: { hair: 'hair-sidepart', outfit: 'suit', arms: 'speech', woman: { hair: null } },
  boss: { glasses: 'glasses-nerd', outfit: 'turtleneck', arms: 'arms-phone' },
  monarch: {
    hat: 'hat-crown',
    outfit: 'kingrobe',
    cape: 'cape-royal',
    woman: { outfit: GOWN, arms: 'arms-fan' },
  },
  general: { hat: 'bicorne', outfit: 'uniform', arms: 'sabre' },
  activist: { hat: 'hat-beret', outfit: 'khaki', arms: 'megaphone' },

  ancient: { hat: 'laurel', outfit: 'toga', arms: 'scroll', woman: { outfit: 'outfit-goddess' } },
  renaissance: { hat: 'barett', outfit: 'doublet', arms: 'scroll' },
  baroque: { hair: 'wig-brown', outfit: 'frockcoat', arms: 'quill' },
  rococo: {
    hair: 'wig-powdered',
    outfit: 'courtcoat',
    arms: 'quill',
    woman: { outfit: GOWN, arms: 'arms-fan' },
  },
  scholar: { hat: 'hat-top', hair: 'beard-grey', outfit: 'victorian', arms: 'book' },
  scientist: {
    hair: 'wild-white',
    glasses: 'glasses-nerd',
    outfit: 'labcoat',
    arms: 'flask',
    woman: { hair: 'hair-bun' },
  },
  writer: { glasses: 'glasses-nerd', outfit: 'tweed', arms: 'quill' },
  painter: { hat: 'hat-beret', outfit: 'smock', arms: 'palette' },
  cleric: { hat: 'mitre', outfit: 'vestment', woman: { hat: 'veil', outfit: 'nun' } },

  astronaut: { hat: 'bubble', outfit: 'outfit-astronaut' },
  pilot: { hat: 'aviator', outfit: 'flight' },
  adventurer: { hat: 'fedora', outfit: 'khaki', arms: 'bag' },

  footballer: { outfit: 'jersey', arms: 'football', boots: 'boots-sneaker' },
  keeper: { outfit: 'keeper', arms: 'football', boots: 'boots-sneaker' },
  tennis: { hat: 'sweatband', outfit: 'polo', arms: 'racket', boots: 'boots-sneaker' },
  basketball: { hat: 'sweatband', outfit: 'tank', arms: 'basketball', boots: 'boots-sneaker' },
  racer: { hat: 'helmet', outfit: 'racing' },
  boxer: { outfit: 'trunks', arms: 'arms-boxing', woman: { outfit: 'tank' } },
  swimmer: {
    glasses: 'glasses-swimgoggles',
    outfit: 'swimsuit',
    woman: { outfit: 'medal' },
  },
  winter: { glasses: 'glasses-skigoggles', outfit: 'medal', boots: 'boots-skiboots' },
  champion: { hat: 'laurel', outfit: 'medal', arms: 'trophy', boots: 'boots-sneaker' },
  fighter: { hat: 'kungfu', outfit: 'gi' },

  wizard: {
    hat: 'hat-wizard',
    hair: 'beard-white',
    outfit: 'robe',
    arms: 'arms-magicwand',
    woman: { hair: 'hair-long', outfit: 'outfit-witch' },
  },
  superhero: {
    glasses: 'eyemask',
    outfit: 'hero',
    cape: 'cape-hero',
    woman: { outfit: 'outfit-heroine' },
  },
  detective: { hat: 'deerstalker', outfit: 'capecoat', arms: 'magnifier' },
  agent: { hair: 'hair-sidepart', glasses: 'glasses-sun', outfit: 'spysuit', arms: 'bag' },
  pirate: { hat: 'tricorne', glasses: 'glasses-eyepatch', outfit: 'piratecoat', arms: 'sabre' },
  cowboy: { hat: 'hat-cowboy', outfit: 'vest', boots: 'boots-cowboy' },
  knight: { hat: 'hat-knight', outfit: 'outfit-knight', arms: 'sword' },
  viking: { hat: 'hat-viking', hair: 'beard-brown', outfit: 'tunic', arms: 'axe' },
  princess: { hat: 'hat-tiara', hair: 'hair-long', outfit: GOWN, arms: 'arms-magicwand' },
  outlaw: { hat: 'slouch', glasses: 'eyemask', outfit: 'tunic', arms: 'goldbag' },
  spacefarer: { outfit: 'tunic', cape: 'cape-vampire', arms: 'arms-saberblue' },
  vampire: { glasses: 'glasses-fangs', outfit: 'tails', cape: 'cape-vampire', color: '#b9a8e8' },
  monster: { hair: 'hair-bowl', glasses: 'scars', outfit: 'rags', color: '#5fae3c' },
  villain: {
    hat: 'hat-devil',
    glasses: 'glasses-monocle',
    outfit: 'spysuit',
    cape: 'cape-vampire',
    color: '#b36bff',
  },
  robot: { outfit: 'leather', skin: 'robot' },
  animal: { hat: 'hat-catears', glasses: 'snout', outfit: 'fur', color: '#e09048' },
  kid: { hat: 'hat-propeller', outfit: 'tee', arms: 'lolly', cape: 'cape-schoolbag' },
  handyman: { hat: 'hardhat', outfit: 'dungarees', arms: 'wrench' },
  chef: { hat: 'hat-chef', outfit: 'chefcoat', arms: 'spoon' },
};

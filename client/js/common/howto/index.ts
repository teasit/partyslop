/**
 * How-to animations: a phone in 3D, held and moved the way a game is played. See README.md next
 * to this file; the Preact player is `<HowTo>` in /js/ui/howto.tsx.
 *
 * Only the scripts: the phone and the hands (`rig.js`) bring PixiJS and the 3D kit along, which the
 * player loads by itself when it needs them. A game's page must not load them just for its script.
 */
export * from './script.js';

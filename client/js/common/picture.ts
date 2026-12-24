/**
 * One big picture, like the floor of a level. A `Sprite` shares a shader with all others that looks
 * for the right one of 16 textures at every pixel; over the whole screen that costs a weak graphics
 * card more than twice the time of this one, which knows a single texture.
 */
import { Particle, ParticleContainer, type Texture } from '/vendor/pixi.mjs';

export class Picture extends ParticleContainer {
  constructor(texture: Texture) {
    super({
      texture,
      dynamicProperties: { position: false },
    });
    this.addParticle(new Particle(texture));
  }
}
